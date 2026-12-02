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
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, resolve, sep } from 'node:path'
import { camelOf, cmsDecryptDirectorySecret, cmsEncryptDirectorySecret, cmsNormalHost, cmsPublicFromEnv, cmsSiteConfigFromEnv, envPart, envValue } from '../server/utils/cmsSite'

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

// envPart, camelOf and envValue live in cmsSite.ts (the shared app reads a site's environment with them too).
export { camelOf, envPart, envValue }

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
const SECRET_PATHS = new Set(['auth.setupToken', 'auth.account.clientSecret', 'status.token', 'content.token', 'webhooks.secret', 'webhooks.urls', 'storage.s3.accessKeyId', 'storage.s3.secretAccessKey'])

/**
 * Apply `fn` to every secret of a config (a copy of it): a text, or each text of a list
 * (`webhooks.urls`, whose addresses may carry a token). Anything else is left as it is.
 */
function mapSecrets(config: Record<string, any>, fn: (value: string) => string): Record<string, any> {
  const copy = structuredClone(config)
  for (const path of SECRET_PATHS) {
    const parts = path.split('.')
    let at: any = copy
    for (const part of parts.slice(0, -1)) at = at && typeof at === 'object' ? at[part] : undefined
    const last = parts.at(-1)!
    if (!at || typeof at !== 'object') continue
    if (typeof at[last] === 'string') at[last] = fn(at[last])
    else if (Array.isArray(at[last])) at[last] = at[last].map((v: unknown) => (typeof v === 'string' ? fn(v) : v))
  }
  return copy
}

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

  const { config, used: usedConfig } = cmsSiteConfigFromEnv(env)
  const used = new Set<string>([...CARRIED, ...usedConfig])
  if (!config.status?.token) problems.push('the env file has no NUXT_CMS_STATUS_TOKEN: without it the site has no status in the shared app (Keeper reads it)')
  if (config.storage?.driver !== 's3' && !config.storage?.local?.dir) problems.push('the env file names no place for the site\'s files: NUXT_CMS_STORAGE_LOCAL_DIR (or NUXT_CMS_STORAGE_DRIVER=s3 with its NUXT_CMS_STORAGE_S3_* settings). In a shared app a site has no default folder')

  const fromEnv = cmsPublicFromEnv(env)
  for (const name of fromEnv.used) used.add(name)
  let publicSettings: Record<string, unknown> = fromEnv.public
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

/**
 * Settings of the shared app's own process that a site running alone must not get: where the
 * site directory is (and the key of it), and a database (the site's own comes from its row).
 */
export const leftOutOfProcessEnv = (name: string): boolean => name.startsWith('NUXT_CMS_TENANCY_') || name === 'DATABASE_URL' || name === 'NUXT_CMS_DATABASE_URL'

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
  const shared = Object.entries(processEnv).filter(([k]) => !leftOutOfProcessEnv(k) && !lines.some((l) => l.startsWith(`${k}=`)))
  if (shared.length) {
    lines.push('', '# From the shared app\'s environment (one value for all its sites there):')
    for (const [k, v] of shared) lines.push(envLine(k, v))
  }
  return lines.join('\n') + '\n'
}

/** A copy of the row with its secrets as the directory holds them: encrypted with `key` when there is one. */
export function sealRow(row: DirectoryRow, key: string | undefined): DirectoryRow {
  if (!key) return row
  const config = mapSecrets(row.config ?? {}, (v) => (!v || v.startsWith('enc:v1:') ? v : cmsEncryptDirectorySecret(v, key)))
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

const hideValue = (v: unknown): string => (typeof v !== 'string' ? '…' : v.startsWith('enc:v1:') ? 'enc:v1:…' : `…(${v.length} characters)`)

/** A database address without its password: in the userinfo, or in a `password=` / `sslpassword=` setting. A value that does not parse is hidden whole. */
function maskedUrl(value: unknown): string {
  if (typeof value !== 'string') return hideValue(value)
  if (value.startsWith('enc:v1:')) return hideValue(value)
  try {
    const url = new URL(value)
    if (url.password) url.password = '***'
    for (const name of [...url.searchParams.keys()]) if (/password/i.test(name)) url.searchParams.set(name, '***')
    return url.toString()
  }
  catch { return hideValue(value) }
}

/** The row as it may be printed: passwords and secrets shown by their length only. */
export function maskedRow(row: DirectoryRow): DirectoryRow {
  return { ...row, databaseUrl: maskedUrl(row.databaseUrl), secret: hideValue(row.secret), config: mapSecrets(row.config ?? {}, hideValue) }
}

// ── what two rows must not share ─────────────────────────────────────────────

/** `host:port/database` of a postgres address, for comparing: user, password and settings do not matter. null when it is not one. */
export function databasePlace(url: unknown): string | null {
  if (typeof url !== 'string') return null
  try {
    const u = new URL(url)
    if (u.protocol !== 'postgres:' && u.protocol !== 'postgresql:') return null
    const name = decodeURIComponent(u.pathname.replace(/^\//, ''))
    if (!u.hostname || !name) return null
    return `${u.hostname.toLowerCase()}:${u.port || '5432'}/${name}`
  }
  catch { return null }
}

const localFolderOf = (row: Partial<DirectoryRow>): string | null => {
  const storage = row.config?.storage
  const dir = storage?.driver !== 's3' ? storage?.local?.dir : undefined
  return typeof dir === 'string' && dir ? resolve(dir) : null
}

const s3PlaceOf = (row: Partial<DirectoryRow>): { endpoint: string; bucket: string; prefix: string } | null => {
  const storage = row.config?.storage
  const s3 = storage?.driver === 's3' ? storage.s3 : undefined
  if (!s3 || typeof s3.bucket !== 'string' || !s3.bucket) return null
  const endpoint = typeof s3.endpoint === 'string' ? s3.endpoint.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '') : ''
  const prefix = typeof s3.prefix === 'string' ? s3.prefix.split('/').filter(Boolean).join('/') : ''
  return { endpoint, bucket: s3.bucket, prefix }
}

/** The folders of two rows: the same, or one inside the other. */
const foldersOverlap = (a: string, b: string): boolean => a === b || a.startsWith(b.endsWith(sep) ? b : b + sep) || b.startsWith(a.endsWith(sep) ? a : a + sep)
/** Prefixes of one bucket: the same, or one starts the other; an empty prefix is the whole bucket. */
const prefixesOverlap = (a: string, b: string): boolean => !a || !b || a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`)

/**
 * What stops a row from joining the directory: an id or a host another row has, and a database,
 * a files' folder or a place in a bucket that another row has (two sites on one database or one
 * folder would read and delete each other's content). A row is compared with every other row
 * (the one of its own id is its old version, not a rival). Rows whose addresses are sealed
 * (`enc:v1:`) cannot be compared by them: the caller hands over the rows it can open.
 */
export function directoryConflicts(rows: (Partial<DirectoryRow> & { id: string })[], row: DirectoryRow): string[] {
  const problems: string[] = []
  if (rows.some((r) => r.id === row.id)) problems.push(`the directory has a site "${row.id}" already`)
  const mine = [...row.hosts, ...(row.alsoHosts ?? [])].map(cmsNormalHost)
  const myDatabase = databasePlace(row.databaseUrl)
  const myFolder = localFolderOf(row)
  const myBucket = s3PlaceOf(row)
  for (const other of rows) {
    if (other.id === row.id) continue
    for (const host of [...(other.hosts ?? []), ...(other.alsoHosts ?? [])].map(cmsNormalHost)) {
      if (mine.includes(host)) problems.push(`the host ${host} is the site "${other.id}"'s`)
    }
    const theirDatabase = databasePlace(other.databaseUrl)
    if (myDatabase && theirDatabase === myDatabase) problems.push(`the database ${myDatabase} is the site "${other.id}"'s too: two sites on one database would share their content`)
    const theirFolder = localFolderOf(other)
    if (myFolder && theirFolder && foldersOverlap(myFolder, theirFolder)) problems.push(`the files' folder ${myFolder} is the same as, inside or around the site "${other.id}"'s (${theirFolder}): two sites would share their files`)
    const theirBucket = s3PlaceOf(other)
    if (myBucket && theirBucket && myBucket.endpoint === theirBucket.endpoint && myBucket.bucket === theirBucket.bucket && prefixesOverlap(myBucket.prefix, theirBucket.prefix)) {
      problems.push(`the files' place in the bucket ${myBucket.bucket}${myBucket.prefix ? ` under ${myBucket.prefix}` : ''} overlaps the site "${other.id}"'s${theirBucket.prefix ? ` (under ${theirBucket.prefix})` : ' (the whole bucket)'}: two sites would share their files`)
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
  // An exit of 0 or 1 is a database that was read: its output says how many migrations it has. Anything else (a crash, a changed output) is not a pass.
  if (exit !== 2 && !/Migrations: \d+ applied/.test(text)) {
    const last = text.trim().split('\n').at(-1) ?? ''
    return readStatusOutput(`could not read the database's migrations${last ? ` (tinyzoo status said: ${last})` : ''}`, 2)
  }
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

/** How long `tinyzoo status` may take, in milliseconds. */
export const SCHEMA_CHECK_TIMEOUT_MS = 60_000

/** Kill the child and what it started (tsx runs the command in a child of its own): its process group. */
function killGroup(pid: number | undefined): void {
  if (!pid) return
  try { process.kill(-pid, 'SIGKILL') }
  catch { try { process.kill(pid, 'SIGKILL') } catch { /* gone already */ } }
}

const lengthOfTime = (ms: number) => (ms < 1000 ? `${ms} ms` : `${Math.round(ms / 1000)} s`)

/**
 * The database seen by the shared app's own tinyzoo, with the design's migrations as the build
 * carries them: `tinyzoo status` of the build, run in the design's folder. A child process the
 * caller waits for without blocking (the account app serves other requests meanwhile); one that
 * does not finish within `timeoutMs` is killed and the check fails.
 */
export async function schemaAsTheBuildSees(buildDir: string, designDir: string, databaseUrl: string, timeoutMs: number = SCHEMA_CHECK_TIMEOUT_MS): Promise<SchemaState> {
  const bin = join(buildDir, 'node_modules', '.bin')
  const cli = join(buildDir, 'node_modules', 'tinyzoo', 'cli', 'index.ts')
  if (!existsSync(cli)) throw new HostSitesError(`the build has no tinyzoo of its own (${cli}): build it again`)
  const env: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL: databaseUrl, PATH: `${bin}:${process.env.PATH ?? ''}` }
  delete env.NUXT_CMS_DATABASE_URL
  // The app's tsconfig.json extends Nuxt's, whose path aliases tsx cannot use without a baseUrl:
  // tinyzoo's command line needs none of them, so it runs with an empty one.
  const neutral = mkdtempSync(join(tmpdir(), 'tinyzoo-status-'))
  writeFileSync(join(neutral, 'tsconfig.json'), '{}\n')
  try {
    const child = spawn(join(bin, 'tsx'), ['--tsconfig', join(neutral, 'tsconfig.json'), cli, 'status'], { cwd: designDir, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true })
    let text = ''
    child.stdout.setEncoding('utf8').on('data', (d: string) => { text += d })
    child.stderr.setEncoding('utf8').on('data', (d: string) => { text += d })
    const done = await new Promise<{ code: number | null; error?: Error; timedOut: boolean }>((resolveDone) => {
      let timedOut = false
      const timer = setTimeout(() => { timedOut = true; killGroup(child.pid) }, timeoutMs)
      child.once('error', (error) => { clearTimeout(timer); resolveDone({ code: null, error, timedOut }) })
      child.once('close', (code) => { clearTimeout(timer); resolveDone({ code, timedOut }) })
    })
    if (done.timedOut) throw new HostSitesError(`the database check did not finish within ${lengthOfTime(timeoutMs)} (is the database reachable?)`)
    if (done.error) throw new HostSitesError(`could not run the build's tinyzoo: ${done.error.message}`)
    return readStatusOutput(text, done.code ?? 2)
  }
  finally {
    rmSync(neutral, { recursive: true, force: true })
  }
}

/** The same, from a site's own folder (its own tinyzoo, its own migrations): for the way out. */
export function schemaAsTheSiteSees(siteDir: string, databaseUrl: string, timeoutMs?: number): Promise<SchemaState> {
  return schemaAsTheBuildSees(siteDir, siteDir, databaseUrl, timeoutMs)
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
  schema: (buildDir: string, designDir: string, databaseUrl: string, timeoutMs?: number) => SchemaState | Promise<SchemaState>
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
  input: { made: RowFromEnv; rows: (Partial<DirectoryRow> & { id: string })[]; buildDir: string; design: string; allowMigrate?: boolean; timeoutMs?: number },
  readers: Partial<MoveInReaders> = {},
): Promise<MoveInCheck> {
  const read: MoveInReaders = { schema: schemaAsTheBuildSees, newerSteps: stepsNewerThan, rights: databaseRights, files: checkLocalFiles, ...readers }
  const { made, design } = input
  const row = made.row
  const out: MoveInCheck = { passed: [], notes: [], problems: [...made.problems], build: null }

  // 1. The row: an id tinyzoo reads, and one that, with the host names, is no other site's.
  if (!SITE_ID.test(row.id)) out.problems.push(`"${row.id}" is not a site id: 1-63 characters of a-z, 0-9, - and _, starting with a letter or digit`)
  out.problems.push(...directoryConflicts(input.rows, row))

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
      const state = await read.schema(input.buildDir, out.build.designDir, row.databaseUrl, input.timeoutMs)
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
