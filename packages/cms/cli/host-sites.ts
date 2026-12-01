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
 * these commands write the JSON file.
 *
 * The parts that decide (env ↔ row, the plan of a change, reading `tinyzoo status`) are pure
 * functions and unit tested (test/unit/host-sites.spec.ts).
 */
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { parseEnv } from 'node:util'
import { cmsDecryptDirectorySecret, cmsEncryptDirectorySecret, cmsNormalHost, cmsSiteSettingPaths } from '../server/utils/cmsSite'
import { describeDatabase, errorText, withDatabase } from './db'

export class HostSitesError extends Error {
  /** 2 when the command was used wrongly, 1 when a check stopped it. */
  code: number
  constructor(message: string, code = 1) {
    super(message)
    this.name = 'HostSitesError'
    this.code = code
  }
}

export const ADD_SITE_USAGE = 'usage: tinyzoo host add-site <sites.json> --build <app dir> --env <file> --id <id> [--design <id>] [--host <name>]… [--also-host <name>]… [--public-url <url>] [--public <json>] [--allow-migrate] [--dry-run]   (experimental)'
export const REMOVE_SITE_USAGE = 'usage: tinyzoo host remove-site <sites.json> --id <id> [--env-out <file>] [--process-env <file>] [--site <dir>] [--keep-row] [--moved-to <url>] [--force] [--dry-run]   (experimental)'

// ── the environment ↔ the row ───────────────────────────────────────────────

/** A row of the site directory, as the JSON file holds it (cmsSite.ts parseSite reads it). */
export interface DirectoryRow {
  id: string
  hosts: string[]
  alsoHosts?: string[]
  publicUrl: string
  state?: 'active' | 'paused' | 'read-only' | 'moved'
  movedTo?: string
  databaseUrl: string
  secret: string
  model?: string
  config?: Record<string, any>
  public?: Record<string, unknown>
}

/** `storage.s3.accessKeyId` → `STORAGE_S3_ACCESS_KEY_ID` (how Nuxt maps runtime config to the environment). */
export function envPart(path: string): string {
  return path.split('.').map((part) => part.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase()).join('_')
}

/** `SITE_URL` → `siteUrl`. */
export function camelOf(snake: string): string {
  return snake.toLowerCase().replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase())
}

/** A value from the environment as Nuxt reads it: JSON, a number or true/false when it is one, else the text. */
export function envValue(text: string): unknown {
  const t = text.trim()
  if (t === 'true') return true
  if (t === 'false') return false
  if (/^-?\d+(\.\d+)?$/.test(t) && String(Number(t)) === t) return Number(t)
  if ((t.startsWith('{') && t.endsWith('}')) || (t.startsWith('[') && t.endsWith(']'))) {
    try { return JSON.parse(t) } catch { /* text */ }
  }
  return text
}

/** Back into the environment: text as it is, anything else as JSON. */
export function envText(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value)
}

/** One line of an env file, quoted when it needs to be (parseEnv reads it back unchanged). */
export function envLine(name: string, value: string): string {
  if (/^[\w@%+=:,./-]*$/.test(value)) return `${name}=${value}`
  if (value.includes('\n')) throw new HostSitesError(`${name} holds a line break: write it into the environment by hand`)
  if (!value.includes("'")) return `${name}='${value}'`
  if (!value.includes('"') && !value.includes('\\')) return `${name}="${value}"`
  throw new HostSitesError(`${name} holds both kinds of quotes: write it into the environment by hand`)
}

/** Read by the shared app's process, not per site: carried by nobody. Said so, so nothing is lost without a word. */
const IGNORED = new Set(['NODE_ENV', 'PORT', 'HOST', 'NITRO_PORT', 'NITRO_HOST', 'SITE_PG_PORT', 'NUXT_CMS_MIGRATIONS_ON_START'])
const IGNORED_PREFIX = ['SEED_']
/** Process settings the site's row gives instead. */
const CARRIED = new Set(['DATABASE_URL', 'NUXT_CMS_DATABASE_URL', 'NUXT_APP_SECRET', 'NITRO_APP_SECRET', 'NUXT_CMS_PUBLIC_URL'])

/** The config paths that are secrets: encrypted in the row when the directory has a key. */
const SECRET_PATHS = new Set(['auth.setupToken', 'auth.account.clientSecret', 'status.token', 'content.token', 'webhooks.secret', 'storage.s3.secretAccessKey'])

export interface RowFromEnv {
  row: DirectoryRow
  /** Variables of the site's environment that the shared app has one value of for all its sites. */
  notCarried: string[]
  /** Variables left out on purpose (the port, the seed's, migrations at start: the shared app's own). */
  ignored: string[]
  problems: string[]
}

/**
 * The site's row, from the environment it runs alone with. `hosts` defaults to the host of its
 * public address; `public` takes NUXT_PUBLIC_* (flat keys; `publicSettings` replaces them).
 */
export function rowFromEnv(input: {
  env: Record<string, string>
  id: string
  design: string
  hosts?: string[]
  alsoHosts?: string[]
  publicUrl?: string
  publicSettings?: Record<string, unknown>
}): RowFromEnv {
  const { env } = input
  const problems: string[] = []
  const databaseUrl = env.NUXT_CMS_DATABASE_URL || env.DATABASE_URL || ''
  if (!/^postgres(ql)?:\/\//.test(databaseUrl)) problems.push('the env file has no DATABASE_URL (or NUXT_CMS_DATABASE_URL) with a postgres:// address')
  const secret = env.NITRO_APP_SECRET || env.NUXT_APP_SECRET || ''
  if (secret.length < 32) problems.push('the env file has no NUXT_APP_SECRET of at least 32 characters (the row\'s `secret` is made from it)')
  const publicUrl = String(input.publicUrl || env.NUXT_CMS_PUBLIC_URL || '').replace(/\/+$/, '')
  if (!/^https?:\/\//.test(publicUrl)) problems.push('the site\'s address is not known: pass --public-url or set NUXT_CMS_PUBLIC_URL in the env file')
  let hosts = (input.hosts ?? []).map(cmsNormalHost).filter(Boolean)
  if (!hosts.length && /^https?:\/\//.test(publicUrl)) hosts = [cmsNormalHost(new URL(publicUrl).host)]
  if (!hosts.length) problems.push('no host name: pass --host')

  const config: Record<string, any> = {}
  const used = new Set<string>(CARRIED)
  for (const path of cmsSiteSettingPaths) {
    if (path === 'publicUrl') continue
    const name = `NUXT_CMS_${envPart(path)}`
    if (env[name] === undefined || env[name] === '') continue
    used.add(name)
    let at = config
    const parts = path.split('.')
    for (const part of parts.slice(0, -1)) at = (at[part] ??= {})
    at[parts.at(-1)!] = envValue(env[name]!)
  }
  if (!config.status?.token) problems.push('the env file has no NUXT_CMS_STATUS_TOKEN: without it the site has no status in the shared app (Keeper reads it)')
  if (config.storage?.driver !== 's3' && !config.storage?.local?.dir) problems.push('the env file names no place for the site\'s files: NUXT_CMS_STORAGE_LOCAL_DIR (or NUXT_CMS_STORAGE_DRIVER=s3 with its NUXT_CMS_STORAGE_S3_* settings). In a shared app a site has no default folder')

  let publicSettings: Record<string, unknown> = {}
  for (const [name, value] of Object.entries(env)) {
    if (!name.startsWith('NUXT_PUBLIC_') || value === '') continue
    used.add(name)
    publicSettings[camelOf(name.slice('NUXT_PUBLIC_'.length))] = envValue(value)
  }
  if (input.publicSettings) publicSettings = { ...input.publicSettings }

  const notCarried: string[] = []
  const ignored: string[] = []
  for (const name of Object.keys(env).sort()) {
    if (used.has(name)) continue
    if (IGNORED.has(name) || IGNORED_PREFIX.some((p) => name.startsWith(p))) ignored.push(name)
    else notCarried.push(name)
  }
  const row: DirectoryRow = {
    id: input.id,
    hosts,
    ...(input.alsoHosts?.length ? { alsoHosts: input.alsoHosts.map(cmsNormalHost).filter(Boolean) } : {}),
    publicUrl,
    databaseUrl,
    secret,
    model: input.design,
    config,
    ...(Object.keys(publicSettings).length ? { public: publicSettings } : {}),
  }
  return { row, notCarried, ignored, problems }
}

/** The environment the site runs alone with, from its row (decrypted). Process settings are the caller's (`processEnv`). */
export function envFromRow(row: DirectoryRow, processEnv: Record<string, string> = {}): string {
  const lines = [
    `# The site "${row.id}" alone, written by \`tinyzoo host remove-site\` from its row of the site directory.`,
    '# Its own settings; the ones a shared app holds for all its sites follow, as that app had them.',
    envLine('DATABASE_URL', row.databaseUrl),
    envLine('NUXT_APP_SECRET', row.secret),
    envLine('NUXT_CMS_PUBLIC_URL', row.publicUrl),
  ]
  const walk = (value: any, path: string[]) => {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      for (const [k, v] of Object.entries(value)) walk(v, [...path, k])
      return
    }
    if (value === undefined || value === null || value === '') return
    lines.push(envLine(`NUXT_CMS_${envPart(path.join('.'))}`, envText(value)))
  }
  walk(row.config ?? {}, [])
  for (const [key, value] of Object.entries(row.public ?? {})) {
    if (value === undefined || value === null) continue
    lines.push(envLine(`NUXT_PUBLIC_${envPart(key)}`, envText(value)))
  }
  const shared = Object.entries(processEnv).filter(([k]) => !lines.some((l) => l.startsWith(`${k}=`)))
  if (shared.length) {
    lines.push('', '# From the shared app\'s environment (one value for all its sites there):')
    for (const [k, v] of shared) lines.push(envLine(k, v))
  }
  return lines.join('\n') + '\n'
}

/** A copy of the row with its secrets as the directory holds them: encrypted with `key` when there is one. */
export function sealRow(row: DirectoryRow, key: string | undefined): DirectoryRow {
  if (!key) return row
  const config = structuredClone(row.config ?? {})
  for (const path of SECRET_PATHS) {
    const parts = path.split('.')
    let at: any = config
    for (const part of parts.slice(0, -1)) at = at?.[part]
    const last = parts.at(-1)!
    if (at && typeof at[last] === 'string' && at[last] && !at[last].startsWith('enc:v1:')) at[last] = cmsEncryptDirectorySecret(at[last], key)
  }
  return { ...row, databaseUrl: cmsEncryptDirectorySecret(row.databaseUrl, key), secret: cmsEncryptDirectorySecret(row.secret, key), config }
}

/** The row with every secret in plain text (`enc:v1:` values decrypted with `key`). */
export function openRow(row: DirectoryRow, key: string | undefined): DirectoryRow {
  const open = (value: unknown): any => {
    if (typeof value === 'string') return cmsDecryptDirectorySecret(value, key ?? '')
    if (Array.isArray(value)) return value.map(open)
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, open(v)]))
    return value
  }
  return { ...row, databaseUrl: open(row.databaseUrl), secret: open(row.secret), config: open(row.config ?? {}) }
}

/** The row as it may be printed: passwords and secrets shown by their length only. */
export function maskedRow(row: DirectoryRow): DirectoryRow {
  const hide = (v: string) => (v.startsWith('enc:v1:') ? 'enc:v1:…' : `…(${v.length} characters)`)
  const config = structuredClone(row.config ?? {})
  for (const path of SECRET_PATHS) {
    const parts = path.split('.')
    let at: any = config
    for (const part of parts.slice(0, -1)) at = at?.[part]
    const last = parts.at(-1)!
    if (at && typeof at[last] === 'string') at[last] = hide(at[last])
  }
  // postgres://user:password@host… → postgres://user:***@host…
  const databaseUrl = row.databaseUrl.startsWith('enc:v1:') ? hide(row.databaseUrl) : row.databaseUrl.replace(/^(\w+:\/\/[^:/@]+:)[^@]*@/, '$1***@')
  return { ...row, databaseUrl, secret: hide(row.secret), config }
}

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

/** What stops a row from joining the directory: an id or a host another row has. */
export function directoryConflicts(rows: DirectoryRow[], row: DirectoryRow): string[] {
  const problems: string[] = []
  if (rows.some((r) => r.id === row.id)) problems.push(`the directory has a site "${row.id}" already`)
  const mine = [...row.hosts, ...(row.alsoHosts ?? [])].map(cmsNormalHost)
  for (const other of rows) {
    if (other.id === row.id) continue
    for (const host of [...(other.hosts ?? []), ...(other.alsoHosts ?? [])].map(cmsNormalHost)) {
      if (mine.includes(host)) problems.push(`the host ${host} is the site "${other.id}"'s`)
    }
  }
  return problems
}

// ── the checks ───────────────────────────────────────────────────────────────

export interface BuildInfo {
  tinyzoo: string
  /** Where the design's files are in the build (its migrations, its cms.config.ts). */
  designDir: string
  designVersion?: string
  builtAt?: string
}

/** The shared app's build carries the design: its record names it, and its folder is there. */
export function checkBuild(buildDir: string, design: string): BuildInfo {
  const recordFile = join(buildDir, 'host-build.json')
  if (!existsSync(recordFile)) throw new HostSitesError(`${buildDir} is not a host build (no host-build.json): pass the folder \`tinyzoo host build\` wrote`)
  const record = JSON.parse(readFileSync(recordFile, 'utf8'))
  if (record.built !== true) throw new HostSitesError(`the host build in ${buildDir} was written but not built (host-build.json says built: false)`)
  const entry = (record.designs ?? []).find((d: any) => d.id === design)
  const template = (record.templates?.designs ?? []).includes(design)
  if (!entry && !template) {
    const have = [...(record.designs ?? []).map((d: any) => d.id), ...(record.templates?.designs ?? [])]
    throw new HostSitesError(`the shared app's build does not carry the design "${design}" (it carries: ${have.join(', ') || 'nothing'}). Add it to the host list and build again`)
  }
  const designDir = join(buildDir, template && !entry ? 'templates' : 'designs', design)
  if (!existsSync(designDir)) throw new HostSitesError(`the build's record names "${design}" but ${designDir} is not there`)
  return { tinyzoo: String(record.tinyzoo ?? ''), designDir, designVersion: entry?.version, builtAt: record.builtAt }
}

/** What `tinyzoo status` printed, as numbers. */
export interface SchemaState {
  exit: number
  applied: number
  pending: number
  stepsApplied: number
  stepsPending: number
  unknown: number
  outOfOrder: boolean
  empty: boolean
  text: string
}

export function readStatusOutput(text: string, exit: number): SchemaState {
  const num = (re: RegExp, at = 1) => Number(text.match(re)?.[at] ?? 0)
  return {
    exit,
    applied: num(/Migrations: (\d+) applied/),
    pending: num(/Migrations: \d+ applied, (\d+) pending/),
    stepsApplied: num(/Upgrade steps: (\d+) applied/),
    stepsPending: num(/Upgrade steps: \d+ applied, (\d+) pending/),
    unknown: num(/the database has (\d+) migrations? this code does not know/),
    outOfOrder: /Out of order/.test(text),
    empty: /\(empty database\)/.test(text),
    text,
  }
}

/**
 * The database seen by the shared app's own tinyzoo, with the design's migrations as the build
 * carries them: `tinyzoo status` of the build, run in the design's folder.
 */
export function schemaAsTheBuildSees(buildDir: string, designDir: string, databaseUrl: string): SchemaState {
  const bin = join(buildDir, 'node_modules', '.bin')
  const cli = join(buildDir, 'node_modules', 'tinyzoo', 'cli', 'index.ts')
  if (!existsSync(cli)) throw new HostSitesError(`the build has no tinyzoo of its own (${cli}): build it again`)
  const env: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL: databaseUrl, PATH: `${bin}:${process.env.PATH ?? ''}` }
  delete env.NUXT_CMS_DATABASE_URL
  // The app's tsconfig.json extends Nuxt's, whose path aliases tsx cannot use without a baseUrl:
  // tinyzoo's command line needs none of them, so it runs with an empty one.
  const neutral = mkdtempSync(join(tmpdir(), 'tinyzoo-status-'))
  writeFileSync(join(neutral, 'tsconfig.json'), '{}\n')
  const res = spawnSync(join(bin, 'tsx'), ['--tsconfig', join(neutral, 'tsconfig.json'), cli, 'status'], { cwd: designDir, env, encoding: 'utf8' })
  rmSync(neutral, { recursive: true, force: true })
  if (res.error) throw new HostSitesError(`could not run the build's tinyzoo: ${res.error.message}`)
  return readStatusOutput(`${res.stdout ?? ''}${res.stderr ?? ''}`, res.status ?? 2)
}

/** The same, from a site's own folder (its own tinyzoo, its own migrations): for the way out. */
export function schemaAsTheSiteSees(siteDir: string, databaseUrl: string): SchemaState {
  return schemaAsTheBuildSees(siteDir, siteDir, databaseUrl)
}

const parseVersion = (v: string) => (v.match(/^(\d+)\.(\d+)\.(\d+)/)?.slice(1).map(Number) ?? null) as [number, number, number] | null
/** -1, 0, 1; null when either is not x.y.z. */
export function compareVersions(a: string, b: string): number | null {
  const x = parseVersion(a)
  const y = parseVersion(b)
  if (!x || !y) return null
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i]! < y[i]! ? -1 : 1
  return 0
}

/** Upgrade steps the database has run that a newer tinyzoo than `version` brought: the database is ahead of that tinyzoo. */
export async function stepsNewerThan(databaseUrl: string, version: string): Promise<{ id: string; since: string }[]> {
  return withDatabase(databaseUrl, async ({ run }) => {
    const [{ has }] = await run(`select to_regclass('cms_upgrades') is not null as has`)
    if (!has) return []
    const rows = await run('select id, since from cms_upgrades order by id') as { id: string; since: string | null }[]
    return rows.filter((r) => r.since && compareVersions(r.since, version) === 1).map((r) => ({ id: r.id, since: r.since! }))
  })
}

/** What the schema check concludes: problems stop the move, notes are said. */
export function judgeSchema(state: SchemaState, newer: { id: string; since: string }[], opts: { tinyzoo: string; allowMigrate: boolean; who: string }): { problems: string[]; notes: string[] } {
  const problems: string[] = []
  const notes: string[] = []
  if (state.exit === 2) { problems.push(`the database cannot be read: ${state.text.trim().split('\n').at(-1)}`); return { problems, notes } }
  if (state.unknown) problems.push(`the database has ${state.unknown} migration(s) that ${opts.who} does not know: a newer version of the site ran on it. Build ${opts.who === 'the site' ? 'the site' : 'the shared app'} with that version first`)
  if (state.outOfOrder) problems.push('the database has migrations out of order (`tinyzoo status` in the site says which)')
  if (newer.length) problems.push(`the database was upgraded by a tinyzoo newer than ${opts.who}'s ${opts.tinyzoo}: ${newer.map((s) => `${s.id} (${s.since})`).join(', ')}`)
  const pending = state.pending + state.stepsPending
  if (pending) {
    const what = `${state.pending} migration(s) and ${state.stepsPending} upgrade step(s)`
    if (state.empty) notes.push(`the database is empty: ${opts.who} applies ${what} on the first request (a new site)`)
    else if (opts.allowMigrate) notes.push(`${opts.who} will apply ${what} on the first request (--allow-migrate): the site cannot go back to a build that lacks them`)
    else problems.push(`${opts.who} would change the database on its first request (${what} pending). Bring the site alone to the same version first (deploy it with the design's version and tinyzoo ${opts.tinyzoo}), or pass --allow-migrate`)
  }
  if (state.empty && !opts.allowMigrate) problems.push('the database is empty: is it the right one? Pass --allow-migrate for a new site')
  return { problems, notes }
}

/** The files of a site in a local folder: there, and how many. */
export function checkLocalFiles(dir: string): { problems: string[]; files: number } {
  if (!isAbsolute(dir)) return { problems: [`the files' folder must be an absolute path in a shared app (got ${dir})`], files: 0 }
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return { problems: [`the files' folder ${dir} is not there`], files: 0 }
  let files = 0
  const walk = (d: string, depth: number) => {
    if (depth > 6 || files > 100_000) return
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(join(d, e.name), depth + 1)
      else files++
    }
  }
  walk(dir, 0)
  return { problems: [], files }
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

export async function addSite(argv: string[], io: HostSitesIo): Promise<void> {
  const flags = parseFlags(argv, ['--build', '--env', '--id', '--design', '--host', '--also-host', '--public-url', '--public'], ['--allow-migrate', '--dry-run'], ADD_SITE_USAGE)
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
  const problems = [...made.problems]
  const notes: string[] = []

  // 1. The directory: the id and the hosts are free.
  const dir = readDirectoryFile(file)
  problems.push(...directoryConflicts(dir.rows, made.row))
  const key = directoryKeyFor(dir.rows, io.env)

  // 2. The build carries the design.
  const info = checkBuild(resolve(io.cwd, build), design)
  say(`  ✓ the build carries the design "${design}"${info.designVersion ? ` ${info.designVersion}` : ''}, on tinyzoo ${info.tinyzoo}${info.builtAt ? ` (built ${info.builtAt})` : ''}`)

  // 3. The database is what the build expects.
  if (made.row.databaseUrl) {
    say(`  … the database ${describeDatabase(made.row.databaseUrl)}, as the build's tinyzoo sees it`)
    const state = schemaAsTheBuildSees(resolve(io.cwd, build), info.designDir, made.row.databaseUrl)
    let newer: { id: string; since: string }[] = []
    if (state.exit !== 2) newer = await stepsNewerThan(made.row.databaseUrl, info.tinyzoo).catch((err) => { problems.push(`the database cannot be read: ${errorText(err)}`); return [] })
    const judged = judgeSchema(state, newer, { tinyzoo: info.tinyzoo, allowMigrate: flags.switches.has('--allow-migrate'), who: 'the shared app' })
    problems.push(...judged.problems)
    notes.push(...judged.notes)
    if (!judged.problems.length) say(`  ✓ the database: ${state.applied} migrations and ${state.stepsApplied} upgrade steps applied, ${state.pending + state.stepsPending} pending, none the build does not know`)
  }

  // 4. The files.
  const local = made.row.config?.storage?.driver !== 's3' ? made.row.config?.storage?.local?.dir : undefined
  if (local) {
    const checked = checkLocalFiles(local)
    problems.push(...checked.problems)
    if (!checked.problems.length) say(`  ✓ the files: ${checked.files} in ${local}`)
  }
  else if (made.row.config?.storage?.driver === 's3') notes.push(`the files are in the bucket ${made.row.config.storage.s3?.bucket ?? '(not named)'}${made.row.config.storage.s3?.prefix ? ` under ${made.row.config.storage.s3.prefix}` : ''}: not checked here`)

  if (made.notCarried.length) notes.push(`not carried, the shared app has one value of each for all its sites: ${made.notCarried.join(', ')}. Check that its own environment has what this site needs`)
  if (made.ignored.length) notes.push(`left out (the shared app's own): ${made.ignored.join(', ')}`)
  notes.push('editors who are signed in sign in again once the site answers from the shared app')

  say('', 'The row:', JSON.stringify(maskedRow(made.row), null, 2).replace(/^/gm, '  '))
  for (const n of notes) say(`  ! ${n}`)
  if (problems.length) throw new HostSitesError(`the site cannot move in yet:\n${problems.map((p) => `  - ${p}`).join('\n')}`)
  if (dryRun) { say('', `✓ the checks pass; without --dry-run the row is added to ${file}`); return }
  writeDirectoryFile(dir, [...dir.rows, sealRow(made.row, key)])
  say('', `✓ added "${id}" to ${file}${key ? ' (its secrets encrypted)' : ''}. A running shared app reads it within a second.`)
  say(`  Next: point ${made.row.hosts.join(', ')} at the shared app, then stop the site's own process.`)
}

export async function removeSite(argv: string[], io: HostSitesIo): Promise<void> {
  const flags = parseFlags(argv, ['--id', '--env-out', '--site', '--moved-to', '--process-env'], ['--keep-row', '--force', '--dry-run'], REMOVE_SITE_USAGE)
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

  // The site's own build, if given: the database is what it expects.
  const siteDir = one(flags, '--site')
  if (siteDir) {
    const abs = resolve(io.cwd, siteDir)
    const own = JSON.parse(readFileSync(join(abs, 'node_modules', 'tinyzoo', 'package.json'), 'utf8')).version as string
    const state = schemaAsTheSiteSees(abs, row.databaseUrl)
    const newer = state.exit === 2 ? [] : await stepsNewerThan(row.databaseUrl, own)
    const judged = judgeSchema(state, newer, { tinyzoo: own, allowMigrate: false, who: 'the site' })
    problems.push(...judged.problems)
    for (const n of judged.notes) say(`  ! ${n}`)
    if (!judged.problems.length) say(`  ✓ the database fits the site's own build (tinyzoo ${own}): ${state.applied} migrations, nothing pending or unknown`)
  }
  else say('  ! the site\'s own folder was not given (--site): its database is not checked against its own build')

  const processEnv = one(flags, '--process-env')
  const env = envFromRow(row, processEnv ? readEnvFile(resolve(io.cwd, processEnv)) : {})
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
