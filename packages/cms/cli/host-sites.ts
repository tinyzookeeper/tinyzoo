/**
 * `tinyzoo host add-site` and `tinyzoo host remove-site` (experimental, docs/enclosures-plan.md 10.12):
 * move a site that runs alone into a shared app (an enclosure), and back out again.
 *
 * Nothing is copied. The site keeps its database, its files and its addresses; what moves is the
 * place its settings live in. Alone they are the process's environment; in a shared app they are
 * the site's row of the site directory (NUXT_CMS_TENANCY_FILE, a JSON file). `add-site` makes the
 * row from the site's own environment (an env file), after checking that the shared app's build
 * carries the site's design and that the site's database is exactly what that build expects (it
 * would otherwise migrate it on the first request, and the site could not simply go back).
 * `remove-site` writes the row back as an env file the site runs alone with, and takes the row out.
 *
 * Signed-in editors sign in again after each move: alone, the sign-in cookie is sealed with the
 * site's NUXT_APP_SECRET; in a shared app with the app's own secret and a proof made with the
 * row's `secret` (cmsAuth.ts, cmsSessionProof). Nothing else is sealed with the secrets for longer
 * than a sign-in under way (ten minutes): invitations, password resets, access tokens and the
 * assistant's tokens are hashes in the site's database and keep working.
 *
 * The directory in Postgres (NUXT_CMS_TENANCY_DATABASE_URL) is written by the account app only;
 * these commands write the JSON file. Both make the row and check a move in with the same code
 * (./host-move.ts, `checkMoveIn`).
 *
 * The parts that decide (env ↔ row, the plan of a change, reading `tinyzoo status`) are pure
 * functions and unit tested (test/unit/host-sites.spec.ts).
 */
import { chmodSync, closeSync, existsSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseEnv } from 'node:util'
import {
  checkMoveIn, envFromRow, errorText, HostSitesError, judgeSchema, leftOutOfProcessEnv, maskedRow, openRow, rowFromEnv, schemaAsTheSiteSees, sealRow, stepsNewerThan,
  type DirectoryRow,
} from './host-move'

// The row, the checks and the error are in ./host-move.ts (the account app uses them too); kept
// importable from here as before.
export * from './host-move'

export const ADD_SITE_USAGE = 'usage: tinyzoo host add-site <sites.json> --build <app dir> --env <file> --id <id> [--design <id>] [--host <name>]… [--also-host <name>]… [--public-url <url>] [--public <json>] [--allow-migrate] [--dry-run]   (experimental)'
export const REMOVE_SITE_USAGE = 'usage: tinyzoo host remove-site <sites.json> --id <id> [--env-out <file>] [--process-env <file>] [--site <dir>] [--keep-row] [--moved-to <url>] [--force] [--skip-schema-check] [--dry-run]   (experimental)'


// ── the directory file ───────────────────────────────────────────────────────

export interface DirectoryFile {
  file: string
  /** `{ "sites": [...] }` or a bare list, kept as it was. */
  shape: 'object' | 'list'
  /** Everything else the object held (kept). */
  rest: Record<string, unknown>
  rows: DirectoryRow[]
}

export function readDirectoryFile(file: string): DirectoryFile {
  if (!existsSync(file)) return { file, shape: 'object', rest: {}, rows: [] }
  const parsed = JSON.parse(readFileSync(file, 'utf8'))
  if (Array.isArray(parsed)) return { file, shape: 'list', rest: {}, rows: parsed }
  if (!parsed || typeof parsed !== 'object' || (parsed.sites !== undefined && !Array.isArray(parsed.sites))) throw new HostSitesError(`${file} is not a site directory ({ "sites": [ … ] })`)
  const { sites, ...rest } = parsed
  return { file, shape: 'object', rest, rows: sites ?? [] }
}

/**
 * Write the directory in one step (a new file renamed over the old one), so a running app never
 * reads half of it; the old content is kept beside it as `<file>.previous`.
 */
export function writeDirectoryFile(dir: DirectoryFile, rows: DirectoryRow[]): void {
  const body = JSON.stringify(dir.shape === 'list' ? rows : { ...dir.rest, sites: rows }, null, 2) + '\n'
  if (existsSync(dir.file)) writeFileSync(`${dir.file}.previous`, readFileSync(dir.file), { mode: 0o600 })
  const temp = `${dir.file}.${process.pid}.tmp`
  writeFileSync(temp, body, { mode: 0o600 })
  renameSync(temp, dir.file)
}

export interface LockOptions {
  /** How long to wait for another run to finish (ms). */
  waitMs?: number
  /** A lock older than this is cleared even if its process looks alive (ms). */
  staleMs?: number
}

function processIsGone(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return true
  try { process.kill(pid, 0); return false }
  catch (err) { return (err as NodeJS.ErrnoException).code === 'ESRCH' }
}

/**
 * Hold `<file>.lock` while a run reads, checks and writes the directory, so two runs at once do
 * not each write a copy that lacks the other's row. The lock holds the process id and the time;
 * one whose process is gone, or which is older than `staleMs`, is cleared. Returns the release.
 */
export async function lockDirectoryFile(file: string, options: LockOptions = {}): Promise<() => void> {
  const lock = `${file}.lock`
  const waitMs = options.waitMs ?? 30_000
  const staleMs = options.staleMs ?? 10 * 60_000
  const started = Date.now()
  for (;;) {
    try {
      const fd = openSync(lock, 'wx', 0o600)
      try { writeFileSync(fd, JSON.stringify({ pid: process.pid, at: Date.now() })) }
      finally { closeSync(fd) }
      return () => { rmSync(lock, { force: true }) }
    }
    catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err
    }
    let holder: { pid?: number; at?: number } = {}
    try { holder = JSON.parse(readFileSync(lock, 'utf8')) } catch { /* being written, or gone: look again */ }
    const stale = holder.pid !== undefined && (processIsGone(holder.pid) || Date.now() - Number(holder.at ?? 0) > staleMs)
    if (stale) { rmSync(lock, { force: true }); continue }
    if (Date.now() - started > waitMs) throw new HostSitesError(`${lock} is held by another run (process ${holder.pid ?? '?'}); wait for it, or delete the file if no run is going`)
    await new Promise((r) => setTimeout(r, 50))
  }
}


// ── the commands ─────────────────────────────────────────────────────────────

export interface HostSitesIo {
  cwd: string
  env: NodeJS.ProcessEnv
  log: (line: string) => void
}

interface Flags { positional: string[]; values: Map<string, string[]>; switches: Set<string> }

function parseFlags(argv: string[], valued: string[], switches: string[], usage: string): Flags {
  const out: Flags = { positional: [], values: new Map(), switches: new Set() }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!
    const eq = a.indexOf('=')
    const name = a.startsWith('--') && eq > 0 ? a.slice(0, eq) : a
    if (valued.includes(name)) {
      const v = eq > 0 && a.startsWith('--') ? a.slice(eq + 1) : argv[++i]
      if (!v || v.startsWith('--')) throw new HostSitesError(`${name} needs a value.\n${usage}`, 2)
      out.values.set(name, [...(out.values.get(name) ?? []), v])
    }
    else if (switches.includes(a)) out.switches.add(a)
    else if (a.startsWith('--')) throw new HostSitesError(`Unknown flag "${a}".\n${usage}`, 2)
    else out.positional.push(a)
  }
  if (out.positional.length !== 1) throw new HostSitesError(usage, 2)
  return out
}

const one = (flags: Flags, name: string) => flags.values.get(name)?.at(-1)
const many = (flags: Flags, name: string) => (flags.values.get(name) ?? []).flatMap((v) => v.split(',')).map((v) => v.trim()).filter(Boolean)

function readEnvFile(file: string): Record<string, string> {
  if (!existsSync(file)) throw new HostSitesError(`no env file ${file}`)
  return parseEnv(readFileSync(file, 'utf8')) as Record<string, string>
}

/** The directory's key, and a refusal to write plain secrets next to encrypted ones. */
function directoryKeyFor(rows: DirectoryRow[], env: NodeJS.ProcessEnv): string | undefined {
  const key = String(env.NUXT_CMS_TENANCY_KEY || '') || undefined
  if (!key && rows.some((r) => String(r.secret ?? '').startsWith('enc:v1:'))) throw new HostSitesError('the directory holds encrypted rows: set NUXT_CMS_TENANCY_KEY (the shared app\'s) to write it')
  return key
}

const ADD_SITE_VALUED = ['--build', '--env', '--id', '--design', '--host', '--also-host', '--public-url', '--public']
const ADD_SITE_SWITCHES = ['--allow-migrate', '--dry-run']
const REMOVE_SITE_VALUED = ['--id', '--env-out', '--site', '--moved-to', '--process-env']
const REMOVE_SITE_SWITCHES = ['--keep-row', '--force', '--skip-schema-check', '--dry-run']

/** Run the whole read-check-write under the directory's lock (a dry run writes nothing, so takes none). */
async function locked(flags: Flags, io: HostSitesIo, run: () => Promise<void>): Promise<void> {
  if (flags.switches.has('--dry-run')) return run()
  const release = await lockDirectoryFile(resolve(io.cwd, flags.positional[0]!))
  try { await run() }
  finally { release() }
}

export async function addSite(argv: string[], io: HostSitesIo): Promise<void> {
  const flags = parseFlags(argv, ADD_SITE_VALUED, ADD_SITE_SWITCHES, ADD_SITE_USAGE)
  await locked(flags, io, () => addSiteUnlocked(flags, io))
}

async function addSiteUnlocked(flags: Flags, io: HostSitesIo): Promise<void> {
  const file = resolve(io.cwd, flags.positional[0]!)
  const build = one(flags, '--build')
  const envFile = one(flags, '--env')
  const id = one(flags, '--id')
  if (!build || !envFile || !id) throw new HostSitesError(ADD_SITE_USAGE, 2)
  const design = one(flags, '--design') ?? id
  const dryRun = flags.switches.has('--dry-run')
  let publicSettings: Record<string, unknown> | undefined
  const publicJson = one(flags, '--public')
  if (publicJson) {
    try { publicSettings = JSON.parse(publicJson) } catch { throw new HostSitesError('--public must be a JSON object', 2) }
    if (!publicSettings || typeof publicSettings !== 'object' || Array.isArray(publicSettings)) throw new HostSitesError('--public must be a JSON object', 2)
  }

  const say = (...lines: string[]) => { for (const line of lines) io.log(line) }
  say(`${dryRun ? 'Dry run: nothing is written. ' : ''}Moving the site "${id}" into the shared app of ${resolve(io.cwd, build)}`)
  const made = rowFromEnv({ env: readEnvFile(resolve(io.cwd, envFile)), id, design, hosts: many(flags, '--host'), alsoHosts: many(flags, '--also-host'), publicUrl: one(flags, '--public-url'), publicSettings })

  const dir = readDirectoryFile(file)
  const key = directoryKeyFor(dir.rows, io.env)
  const checked = await checkMoveIn({ made, rows: dir.rows, buildDir: resolve(io.cwd, build), design, allowMigrate: flags.switches.has('--allow-migrate') })
  for (const line of checked.passed) say(`  ✓ ${line}`)
  const { problems, notes } = checked

  say('', 'The row:', JSON.stringify(maskedRow(made.row), null, 2).replace(/^/gm, '  '))
  for (const n of notes) say(`  ! ${n}`)
  if (problems.length) throw new HostSitesError(`the site cannot move in yet:\n${problems.map((p) => `  - ${p}`).join('\n')}`)
  if (dryRun) { say('', `✓ the checks pass; without --dry-run the row is added to ${file}`); return }
  writeDirectoryFile(dir, [...dir.rows, sealRow(made.row, key)])
  say('', `✓ added "${id}" to ${file}${key ? ' (its secrets encrypted)' : ''}. A running shared app reads it within a second.`)
  say(`  Next: point ${made.row.hosts.join(', ')} at the shared app, then stop the site's own process.`)
}

export async function removeSite(argv: string[], io: HostSitesIo): Promise<void> {
  const flags = parseFlags(argv, REMOVE_SITE_VALUED, REMOVE_SITE_SWITCHES, REMOVE_SITE_USAGE)
  await locked(flags, io, () => removeSiteUnlocked(flags, io))
}

async function removeSiteUnlocked(flags: Flags, io: HostSitesIo): Promise<void> {
  const file = resolve(io.cwd, flags.positional[0]!)
  const id = one(flags, '--id')
  if (!id) throw new HostSitesError(REMOVE_SITE_USAGE, 2)
  const dryRun = flags.switches.has('--dry-run')
  const keepRow = flags.switches.has('--keep-row')
  const movedTo = one(flags, '--moved-to')?.replace(/\/+$/, '')
  if (movedTo && !/^https?:\/\//.test(movedTo)) throw new HostSitesError('--moved-to is an address (http:// or https://)', 2)
  if (keepRow && movedTo) throw new HostSitesError('--keep-row and --moved-to do not go together', 2)
  const envOut = one(flags, '--env-out')
  const say = (...lines: string[]) => { for (const line of lines) io.log(line) }
  say(`${dryRun ? 'Dry run: nothing is written. ' : ''}Moving the site "${id}" out of ${file}`)

  const dir = readDirectoryFile(file)
  const sealed = dir.rows.find((r) => r.id === id)
  if (!sealed) throw new HostSitesError(`the directory has no site "${id}"`)
  const key = directoryKeyFor(dir.rows, io.env)
  let row: DirectoryRow
  try { row = openRow(sealed, key) }
  catch (err) { throw new HostSitesError(errorText(err)) }
  const problems: string[] = []

  // The site's own build, if given: the database is what it expects. Without it, or when it does
  // not fit, the row stays unless the operator says (--skip-schema-check): the shared app may have
  // migrated the database, and the site alone would then refuse to start on it.
  const skipCheck = flags.switches.has('--skip-schema-check')
  const stop = (reason: string) => { if (skipCheck) say(`  ! ${reason} (--skip-schema-check)`); else problems.push(`${reason}; pass --skip-schema-check to move it out anyway`) }
  const siteDir = one(flags, '--site')
  if (siteDir) {
    const abs = resolve(io.cwd, siteDir)
    const own = JSON.parse(readFileSync(join(abs, 'node_modules', 'tinyzoo', 'package.json'), 'utf8')).version as string
    const state = await schemaAsTheSiteSees(abs, row.databaseUrl)
    const newer = state.exit === 2 ? [] : await stepsNewerThan(row.databaseUrl, own)
    const judged = judgeSchema(state, newer, { tinyzoo: own, allowMigrate: false, who: 'the site' })
    for (const p of judged.problems) stop(p)
    for (const n of judged.notes) say(`  ! ${n}`)
    if (!judged.problems.length) say(`  ✓ the database fits the site's own build (tinyzoo ${own}): ${state.applied} migrations, nothing pending or unknown`)
  }
  else stop('the site\'s own folder was not given (--site): its database was not checked against its own build')

  const processEnv = one(flags, '--process-env')
  const sharedEnv = processEnv ? readEnvFile(resolve(io.cwd, processEnv)) : {}
  const leftOut = Object.keys(sharedEnv).filter(leftOutOfProcessEnv)
  if (leftOut.length) say(`  ! left out of the site's environment (the shared app's directory and database, not the site's): ${leftOut.join(', ')}`)
  const env = envFromRow(row, sharedEnv)
  if (envOut) {
    const out = resolve(io.cwd, envOut)
    if (existsSync(out) && !flags.switches.has('--force')) problems.push(`${out} is there already (--force replaces it)`)
  }
  else say('  ! no --env-out: the site\'s environment is printed below with its secrets hidden, and kept nowhere')
  if (row.alsoHosts?.length) say(`  ! the platform serves it at ${row.alsoHosts.join(', ')} too: give those names to the site's own deployment`)
  say('  ! editors who are signed in sign in again once the site answers from its own process')
  if (problems.length) throw new HostSitesError(`the site cannot move out yet:\n${problems.map((p) => `  - ${p}`).join('\n')}`)

  if (!envOut || dryRun) say('', 'Its environment:', envFromRow(maskedRow(row)).replace(/^/gm, '  '))
  if (dryRun) {
    say(`✓ the checks pass; without --dry-run ${envOut ? `the env file ${envOut} is written` : 'nothing is written'}${keepRow ? '' : movedTo ? ` and the row is marked moved to ${movedTo}` : ' and the row is taken out'}`)
    return
  }
  if (envOut) {
    const out = resolve(io.cwd, envOut)
    writeFileSync(out, env, { mode: 0o600 })
    chmodSync(out, 0o600)
    say(`✓ wrote the site's environment to ${out}`)
  }
  if (keepRow) { say('  The row stays: start the site alone with it, point its hosts at it, then run this again without --keep-row.'); return }
  const next = movedTo
    ? dir.rows.map((r) => (r.id === id ? { ...r, state: 'moved' as const, movedTo } : r))
    : dir.rows.filter((r) => r.id !== id)
  writeDirectoryFile(dir, next)
  say(movedTo ? `✓ "${id}" is marked moved: the shared app sends its visitors to ${movedTo}` : `✓ took "${id}" out of ${file}: the shared app answers 404 for its hosts within a second`)
}

/** `tinyzoo host add-site | remove-site`; returns the exit code. */
export async function hostSitesCommand(argv: string[], io: HostSitesIo): Promise<number> {
  try {
    if (argv[0] === 'add-site') await addSite(argv.slice(1), io)
    else if (argv[0] === 'remove-site') await removeSite(argv.slice(1), io)
    else throw new HostSitesError(`${ADD_SITE_USAGE}\n${REMOVE_SITE_USAGE}`, 2)
    return 0
  }
  catch (err) {
    if (!(err instanceof HostSitesError)) throw err
    console.error(err.message.startsWith('usage:') ? err.message : `✗ ${err.message}`)
    return err.code
  }
}
