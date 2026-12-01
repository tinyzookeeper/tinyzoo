/**
 * Moving a site into a shared app (an enclosure): the row of the site directory made from the
 * site's own environment, and the checks that decide whether it may move in (experimental,
 * docs/enclosures-plan.md 10.12). One place for both writers of a site directory:
 *
 *  - `tinyzoo host add-site` / `remove-site` (./host-sites.ts) write the JSON file;
 *  - the account app (cloud/) writes the table in Postgres, through `tinyzoo/host-move`.
 *
 * `checkMoveIn` runs every check and says what passed, what to know and what stops the move:
 * the id and the host names are free, the shared app's build carries the site's design, the
 * site's database is exactly what that build expects (nothing pending, nothing it does not know,
 * nothing out of order, no upgrade step of a newer tinyzoo), the files' folder is there, and the
 * row has what a site in a shared app needs. Nothing here prints or returns a secret in plain
 * text: `maskedRow` is the row as it may be shown.
 *
 * Loaded by the account app's server too: no import of tinyzoo's config loading or its CLI
 * helpers (./db.ts), only node:*, `pg` (when a database is read) and the directory's own helpers.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { cmsDecryptDirectorySecret, cmsEncryptDirectorySecret, cmsNormalHost, cmsSiteSettingPaths } from '../server/utils/cmsSite'

export class HostSitesError extends Error {
  /** 2 when the command was used wrongly, 1 when a check stopped it. */
  code: number
  constructor(message: string, code = 1) {
    super(message)
    this.name = 'HostSitesError'
    this.code = code
  }
}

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

/**
 * What the site's own database user may do, as the shared app needs it at every start: tinyzoo's
 * migration step runs `CREATE SCHEMA IF NOT EXISTS "drizzle"` and writes its own tables even when
 * nothing is pending, so a user without the CREATE right on the database leaves the site without
 * its API (`tinyzoo status` only reads, and does not notice). Problems; empty when it may.
 */
export async function databaseRights(databaseUrl: string): Promise<string[]> {
  const { default: pg } = await import('pg')
  const client = new pg.Client({ connectionString: databaseUrl, connectionTimeoutMillis: 10_000 })
  await client.connect()
  try {
    const { rows: [r] } = await client.query(`select current_user as who, has_database_privilege(current_database(), 'CREATE') as create_db,
      coalesce(has_table_privilege(to_regclass('drizzle.__drizzle_migrations'), 'INSERT'), true) as migrations,
      coalesce(has_table_privilege(to_regclass('public.cms_upgrades'), 'INSERT'), true) as upgrades`)
    const problems: string[] = []
    if (!r.create_db) problems.push(`the site's database user ${r.who} may not CREATE in its database: tinyzoo's migration step needs it at every start (make the user the database's owner, or grant it CREATE)`)
    if (!r.migrations || !r.upgrades) problems.push(`the site's database user ${r.who} may not write tinyzoo's migration records (drizzle.__drizzle_migrations, cms_upgrades)`)
    return problems
  }
  finally {
    await client.end().catch(() => {})
  }
}

/** Upgrade steps the database has run that a newer tinyzoo than `version` brought: the database is ahead of that tinyzoo. */
export async function stepsNewerThan(databaseUrl: string, version: string): Promise<{ id: string; since: string }[]> {
  const { default: pg } = await import('pg')
  const client = new pg.Client({ connectionString: databaseUrl, connectionTimeoutMillis: 10_000 })
  await client.connect()
  try {
    const { rows: [{ has }] } = await client.query(`select to_regclass('cms_upgrades') is not null as has`)
    if (!has) return []
    const { rows } = await client.query<{ id: string; since: string | null }>('select id, since from cms_upgrades order by id')
    return rows.filter((r) => r.since && compareVersions(r.since, version) === 1).map((r) => ({ id: r.id, since: r.since! }))
  }
  finally {
    await client.end().catch(() => {})
  }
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

// ── all the checks of a move in, in one ──────────────────────────────────────────

/** A site's id in a directory (the rule tinyzoo reads rows with, cmsSite.ts). */
export const SITE_ID = /^[a-z0-9][a-z0-9_-]{0,62}$/

/** The message of an error, with a database's code and the parts of an aggregate error. */
export function errorText(err: unknown): string {
  const e = err as any
  const parts = [e?.message, e?.code && `(${e.code})`, ...(Array.isArray(e?.errors) ? e.errors.map((x: any) => x?.message) : [])].filter(Boolean)
  return parts.join(' ') || String(err)
}

/** `host:port/database` of an address: never its user or password. */
export function describeDatabase(url: string): string {
  try {
    const u = new URL(url)
    return `${u.hostname}${u.port ? `:${u.port}` : ''}${u.pathname}`
  }
  catch { return 'the database' }
}

/** What the checks read from outside: replaced in tests, the real ones by default. */
export interface MoveInReaders {
  schema: (buildDir: string, designDir: string, databaseUrl: string) => SchemaState | Promise<SchemaState>
  newerSteps: (databaseUrl: string, version: string) => Promise<{ id: string; since: string }[]>
  rights: (databaseUrl: string) => Promise<string[]>
  files: (dir: string) => { problems: string[]; files: number }
}

export interface MoveInCheck {
  /** What was checked and passed, one line each. */
  passed: string[]
  /** What to know; does not stop the move. */
  notes: string[]
  /** What stops the move. Empty: the row may be written. */
  problems: string[]
  /** The build, when it could be read. */
  build: BuildInfo | null
}

/**
 * Every check of a move in. `made` is the row from the site's environment (`rowFromEnv`),
 * `rows` every row it must not collide with (the whole directory; for the table in Postgres the
 * rows of every app in it). Never throws for a check that fails: it is a problem in the result.
 */
export async function checkMoveIn(
  input: { made: RowFromEnv; rows: Pick<DirectoryRow, 'id' | 'hosts' | 'alsoHosts'>[]; buildDir: string; design: string; allowMigrate?: boolean },
  readers: Partial<MoveInReaders> = {},
): Promise<MoveInCheck> {
  const read: MoveInReaders = { schema: schemaAsTheBuildSees, newerSteps: stepsNewerThan, rights: databaseRights, files: checkLocalFiles, ...readers }
  const { made, design } = input
  const row = made.row
  const out: MoveInCheck = { passed: [], notes: [], problems: [...made.problems], build: null }

  // 1. The row: an id tinyzoo reads, and one that, with the host names, is no other site's.
  if (!SITE_ID.test(row.id)) out.problems.push(`"${row.id}" is not a site id: 1-63 characters of a-z, 0-9, - and _, starting with a letter or digit`)
  out.problems.push(...directoryConflicts(input.rows as DirectoryRow[], row))

  // 2. The build carries the design.
  try {
    out.build = checkBuild(input.buildDir, design)
    out.passed.push(`the build carries the design "${design}"${out.build.designVersion ? ` ${out.build.designVersion}` : ''}, on tinyzoo ${out.build.tinyzoo}${out.build.builtAt ? ` (built ${out.build.builtAt})` : ''}`)
  }
  catch (err) {
    out.problems.push(err instanceof HostSitesError ? err.message : `the build cannot be read: ${errorText(err)}`)
  }

  // 3. The database is what the build expects (only when the build could be read: its own tinyzoo says).
  if (out.build && /^postgres(ql)?:\/\//.test(row.databaseUrl)) {
    try {
      const state = await read.schema(input.buildDir, out.build.designDir, row.databaseUrl)
      let newer: { id: string; since: string }[] = []
      if (state.exit !== 2) newer = await read.newerSteps(row.databaseUrl, out.build.tinyzoo).catch((err) => { out.problems.push(`the database cannot be read: ${errorText(err)}`); return [] })
      const judged = judgeSchema(state, newer, { tinyzoo: out.build.tinyzoo, allowMigrate: !!input.allowMigrate, who: 'the shared app' })
      if (state.exit !== 2) judged.problems.push(...await read.rights(row.databaseUrl).catch((err) => [`the database cannot be read: ${errorText(err)}`]))
      out.problems.push(...judged.problems)
      out.notes.push(...judged.notes)
      if (!judged.problems.length) out.passed.push(`the database ${describeDatabase(row.databaseUrl)}: ${state.applied} migrations and ${state.stepsApplied} upgrade steps applied, ${state.pending + state.stepsPending} pending, none the build does not know`)
    }
    catch (err) {
      out.problems.push(err instanceof HostSitesError ? err.message : `the database cannot be checked: ${errorText(err)}`)
    }
  }

  // 4. The files.
  const storage = row.config?.storage
  const local = storage?.driver !== 's3' ? storage?.local?.dir : undefined
  if (local) {
    const checked = read.files(local)
    out.problems.push(...checked.problems)
    if (!checked.problems.length) out.passed.push(`the files: ${checked.files} in ${local}`)
  }
  else if (storage?.driver === 's3') out.notes.push(`the files are in the bucket ${storage.s3?.bucket ?? '(not named)'}${storage.s3?.prefix ? ` under ${storage.s3.prefix}` : ''}: not checked here`)

  if (made.notCarried.length) out.notes.push(`not carried, the shared app has one value of each for all its sites: ${made.notCarried.join(', ')}. Check that its own environment has what this site needs`)
  if (made.ignored.length) out.notes.push(`left out (the shared app's own): ${made.ignored.join(', ')}`)
  out.notes.push('editors who are signed in sign in again once the site answers from the shared app')
  return out
}
