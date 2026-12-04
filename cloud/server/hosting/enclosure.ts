import { randomBytes } from 'node:crypto'
import { existsSync, rmSync, statSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { eq } from 'drizzle-orm'
import pg from 'pg'
import { AwsClient } from 'aws4fetch'
import { siteHostSuffix } from '../../shared/address'
import { decryptSiteRow, encryptSiteRow } from '../../shared/directorySecret'
import {
  enclosureDatabaseName, enclosureDatabasePrefix, enclosureId, enclosurePattern, enclosureS3, enclosureS3Prefix, enclosureServes, enclosureSiteRow, enclosureSiteUrl,
  enclosureStorageKind, type EnclosureS3Settings, type EnclosureStorage,
} from '../../shared/enclosureHosting'
import { keyOfEnclosure, type EnclosureStore } from '../../shared/enclosures'
import { planById } from '../../shared/plans'
import { assertSiteId, assertTemplateId, passwordOfDatabaseUrl, sharedDatabaseUrl, sharedReaderRole, sharedReaderUrl, sqlLiteral, type SharedSiteRow } from '../../shared/sharedHosting'
import { quoteIdent } from '../../shared/slug'
import { appOf, modelOf, type TemplateDef } from '../../shared/templates'
import { cloudCustomTypes } from './apps'
import { enclosureConfig, enclosureStore } from './enclosures'
import { findRoot, keptOf, NOTHING_KEPT, type Kept } from './shared'
import { HostingError, type HostedSite, type HostingDriver, type OnStep, type Provisioned, type SiteSpec } from './types'

// The enclosure driver: a pilot website is made INSIDE a shared app that is already running
// somewhere else (the one app, templates/app, on Pushbase, in tinyzoo's multi-tenant mode).
// The cloud starts no process here. A new site is:
//  - a Postgres role and an empty database owned by it, on the server of NUXT_HOSTING_ENCLOSURE_DATABASE_URL
//    (not the cloud's own server), both named `<prefix>_<the site's id>`;
//  - a place for its uploads: a prefix of its own in one shared bucket, or (the local e2e, the
//    app on the same machine) a folder;
//  - its row in the table `tenant_sites` of that server's admin database. The shared app reads
//    the table with a role that may read it and nothing else, and serves the site within a second.
//
// The driver keeps no files and no process, so there is nothing to lose between runs: what
// the site needs is found again from the cloud's own database (its secrets, its state and plan),
// the directory row, and a comment on the site's database that says whose it is.
//
// The pilot has no domains of its own, no export and no move: the driver has no `access` and
// no `removeData`, and the account pages then show the site as not operable.

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

interface Config {
  enclosure: string
  root: string
  databaseUrl: string
  databasePrefix: string
  publicPattern: string | null
  internalPattern: string | null
  storage: 's3' | 'local'
  s3: EnclosureS3Settings | null
  dataDir: string
  directoryKey: string
}

function config(): Config {
  const c = ((useRuntimeConfig().hosting as any)?.enclosure ?? {}) as Record<string, any>
  const s3 = enclosureS3(c.s3)
  const root = c.root ? resolve(String(c.root)) : findRoot(process.cwd())
  return {
    enclosure: enclosureId(c.id),
    root,
    databaseUrl: String(c.databaseUrl ?? '').trim(),
    databasePrefix: enclosureDatabasePrefix(c.databasePrefix),
    publicPattern: enclosurePattern(c.publicUrl),
    internalPattern: enclosurePattern(c.internalUrl),
    storage: enclosureStorageKind(c.storage, s3),
    s3,
    dataDir: c.dataDir ? resolve(String(c.dataDir)) : join(root, 'cloud', '.data', 'enclosure'),
    directoryKey: enclosureConfig().directoryKey,
  }
}

/** The repository's root as the enclosure driver is told (NUXT_HOSTING_ENCLOSURE_ROOT), for the seed of a site it made. */
export const enclosureRoot = (): string => config().root

/** The id of the enclosure the driver makes sites in (NUXT_HOSTING_ENCLOSURE_ID): the templates that are served are those of the app with this id. */
export const enclosureOfDriver = (): string => enclosureId(((useRuntimeConfig().hosting as any)?.enclosure ?? {}).id)

/** What follows a site's slug in its public address, as the wizard shows it; empty while the pattern is not set. */
export function enclosureHostSuffix(): string {
  const pattern = config().publicPattern
  return pattern ? siteHostSuffix(pattern) : ''
}

/** The settings a site cannot be made without, or a clear word on what is missing. */
function ready(c: Config): { databaseUrl: string; publicPattern: string; directoryKey: string } {
  if (!c.databaseUrl) throw new HostingError('start_failed', 'set NUXT_HOSTING_ENCLOSURE_DATABASE_URL: a Postgres user that may create databases and roles')
  if (!c.publicPattern) throw new HostingError('start_failed', 'set NUXT_HOSTING_ENCLOSURE_PUBLIC_URL to the sites\' address with {slug} in its host (https://{slug}.tinyzoo.site)')
  if (c.directoryKey.length < 32) throw new HostingError('start_failed', 'the site directory in Postgres needs a key: set NUXT_HOSTING_SHARED_DIRECTORY_KEY (32 or more characters)')
  return { databaseUrl: c.databaseUrl, publicPattern: c.publicPattern, directoryKey: c.directoryKey }
}

// ── the server the sites live on ────────────────────────────────────────────────

let pool: pg.Pool | undefined
let poolUrl = ''
/** The driver's own pool: the sites' databases and the directory table are on this server, not the cloud's. */
function adminPool(): pg.Pool {
  const url = config().databaseUrl
  if (!url) throw new HostingError('database_failed', 'set NUXT_HOSTING_ENCLOSURE_DATABASE_URL: a Postgres user that may create databases and roles')
  if (pool && poolUrl === url) return pool
  pool = new pg.Pool({ connectionString: url, max: 5 })
  // An idle connection the server closed must not take the process down.
  pool.on('error', () => {})
  poolUrl = url
  return pool
}

const DIRECTORY_TABLE = `create table if not exists tenant_sites (
  id text primary key not null,
  template text not null,
  row jsonb not null,
  updated_at timestamp with time zone default now() not null
)`

// Once per run of the cloud app: the table the shared app reads exists, and the admin user's
// own database closes to everybody but its owner (a new role may otherwise connect to any
// database of the server; the reader is let in by name).
let prepared: Promise<void> | undefined
function prepareDirectory(): Promise<void> {
  if (prepared) return prepared
  const work = (async () => {
    const pool = adminPool()
    await pool.query(DIRECTORY_TABLE)
    await pool.query('create index if not exists tenant_sites_template_idx on tenant_sites using btree (template)')
    const { rows } = await pool.query<{ name: string }>('select current_database() as name')
    await pool.query(`revoke connect on database ${quoteIdent(rows[0]!.name)} from public`)
  })()
  prepared = work
  // A failure is tried again with the next site.
  work.catch(() => { if (prepared === work) prepared = undefined })
  return work
}

const store = (): EnclosureStore => enclosureStore({ pool: adminPool, assertId: assertTemplateId })

/** What is written on a site's database and role: whose they are. */
const markerOf = (siteId: string) => `tinyzoo-cloud site ${siteId}`

/**
 * The site's database user and its database: empty, owned by that user, closed to everybody
 * else, and marked with a comment that names the site. What exists under the name is the
 * site's own (and is kept, its user's password set again) only when that comment says so; a
 * name that is taken by anything else is refused.
 */
async function createDatabase(siteId: string, name: string, password: string): Promise<void> {
  const ident = quoteIdent(name)
  const marker = sqlLiteral(markerOf(siteId))
  // A role takes no parameters: the password goes in as a literal.
  const rights = `login password ${sqlLiteral(password)} nosuperuser nocreatedb nocreaterole`
  let found = ''
  try {
    await prepareDirectory()
    const pool = adminPool()
    const role = !!(await pool.query('select 1 from pg_roles where rolname = $1', [name])).rowCount
    const owned = await ownership(siteId, name)
    const own = owned.db ? owned.dbIsSite : role ? owned.roleIsSite : true
    if (!own) found = [role ? 'a user' : '', owned.db ? 'a database' : ''].filter(Boolean).join(' and ')
    else {
      // The role and its comment in one transaction: a create cut off between them would leave a
      // role no retry could tell as this site's.
      const client = await pool.connect()
      try {
        await client.query('begin')
        await client.query(`${role ? 'alter' : 'create'} role ${ident} ${rights}`)
        await client.query(`comment on role ${ident} is ${marker}`)
        await client.query('commit')
      }
      catch (err) {
        await client.query('rollback').catch(() => {})
        throw err
      }
      finally {
        client.release()
      }
      const db = owned.db
      // The admin user is no superuser (a Pushbase admin link: CREATEDB and CREATEROLE). From
      // Postgres 16 on, it may only make a database owned by a role it can SET ROLE to, and only
      // drop a database it is a member of the owner of: it makes itself a member of the site's role.
      await pool.query(`grant ${ident} to current_user`)
      if (!db) await pool.query(`create database ${ident} owner ${ident}`)
      await pool.query(`comment on database ${ident} is ${marker}`)
      await pool.query(`revoke connect on database ${ident} from public`)
    }
  }
  catch (err: any) {
    throw new HostingError('database_failed', String(err?.message ?? err))
  }
  if (found) throw new HostingError('database_failed', `the name ${name} is taken (${found}) by something that is not this site's`)
}

/**
 * Whose the database and the role of a name are. A database is the site's when its comment names
 * the site, or when it has no comment (a create cut off before the comment) and its owner is the
 * role of the same name that is marked as the site's.
 */
async function ownership(siteId: string, name: string): Promise<{ db: boolean; dbIsSite: boolean; role: boolean; roleIsSite: boolean }> {
  const pool = adminPool()
  const { rows: [rl] } = await pool.query<{ comment: string | null }>('select shobj_description(oid, \'pg_authid\') as comment from pg_roles where rolname = $1', [name])
  const { rows: [db] } = await pool.query<{ comment: string | null; owner: string }>('select shobj_description(oid, \'pg_database\') as comment, pg_get_userbyid(datdba) as owner from pg_database where datname = $1', [name])
  const roleIsSite = !!rl && rl.comment === markerOf(siteId)
  const dbIsSite = !!db && (db.comment === markerOf(siteId) || (db.comment === null && db.owner === name && roleIsSite))
  return { db: !!db, dbIsSite, role: !!rl, roleIsSite }
}

/** Drop the site's database and role, only what is marked as this site's: a name held by anything else is left alone. */
async function dropDatabase(siteId: string, name: string): Promise<void> {
  const ident = quoteIdent(name)
  const owned = await ownership(siteId, name)
  if (owned.db && !owned.dbIsSite) throw new HostingError('database_failed', `the database ${name} is not this site's: it is left as it is`)
  if (owned.role && !owned.roleIsSite) throw new HostingError('database_failed', `the user ${name} is not this site's: it is left as it is`)
  if (owned.db) await adminPool().query(`drop database if exists ${ident} with (force)`)
  if (owned.role) await adminPool().query(`drop role if exists ${ident}`)
}

// ── what a site answers ─────────────────────────────────────────────────────────

/** A site answers on its own host name, with its database migrated. */
async function siteAnswers(url: string): Promise<boolean> {
  try {
    const res = await fetch(`${url}/api/health/ready`, { signal: AbortSignal.timeout(3000), redirect: 'manual', headers: { accept: 'application/json' } })
    if (res.status !== 200) return false
    const body = await res.json().catch(() => null) as { ok?: boolean; migrations?: string } | null
    return body?.ok === true && body.migrations === 'done'
  }
  catch {
    return false
  }
}

/** The status the site's ready check answers now, or null when nothing answers. */
async function readyStatus(url: string): Promise<number | null> {
  try {
    const res = await fetch(`${url}/api/health/ready`, { signal: AbortSignal.timeout(3000), redirect: 'manual', headers: { accept: 'application/json' } })
    return res.status
  }
  catch {
    return null
  }
}

/** The site's status route takes this site's token: what answers at the address is this site, not another one that holds the name. */
async function isThisSite(url: string, statusToken: string): Promise<number | null> {
  try {
    const res = await fetch(`${url}/api/health/status`, { signal: AbortSignal.timeout(3000), redirect: 'manual', headers: { accept: 'application/json', authorization: `Bearer ${statusToken}` } })
    return res.status
  }
  catch {
    return null
  }
}

async function waitUntilAnswers(url: string, siteId: string, timeoutMs: number, statusToken: string): Promise<void> {
  const until = Date.now() + timeoutMs
  let last: number | null = null
  for (;;) {
    if (await siteAnswers(url)) {
      const status = await isThisSite(url, statusToken)
      if (status === 200) return
      // Ready, but its status refuses this site's token: another site answers at this address
      // (a name live under the sites' domain that is missing from NUXT_RESERVED_SLUGS).
      if (status === 401 || status === 403) {
        throw new HostingError('start_failed', `another site answers at ${url}: its status refuses ${siteId}'s token. Add the name to NUXT_RESERVED_SLUGS.`)
      }
    }
    last = await readyStatus(url)
    if (Date.now() > until) {
      throw new HostingError('start_timeout', `the shared app did not serve ${siteId} at ${url} within ${Math.round(timeoutMs / 1000)} s (its ready check answered ${last ?? 'nothing'}). `
        + 'Is the app running, does NUXT_HOSTING_ENCLOSURE_PUBLIC_URL (or _INTERNAL_URL) lead to it, and does it read this directory (NUXT_CMS_TENANCY_*)?')
    }
    await sleep(500)
  }
}

/** A site the row sends away (paused, moved): the app answers something other than ready. Not an error when it does not show in time: the row is written. */
async function waitUntilNotServed(url: string, timeoutMs: number): Promise<void> {
  const until = Date.now() + timeoutMs
  while (Date.now() < until) {
    if (!(await siteAnswers(url))) return
    await sleep(300)
  }
}

/** Gone from the app: its ready check answers 404 (no site has this host name). */
async function waitUntilGone(url: string, timeoutMs: number): Promise<void> {
  const until = Date.now() + timeoutMs
  while (Date.now() < until) {
    if (await readyStatus(url) === 404) return
    await sleep(300)
  }
}

// ── the site's row ──────────────────────────────────────────────────────────────

function storageOf(c: Config, siteId: string): EnclosureStorage {
  return c.storage === 's3'
    ? { kind: 's3', settings: c.s3!, prefix: enclosureS3Prefix(siteId) }
    : { kind: 'local', dir: join(c.dataDir, assertSiteId(siteId), 'uploads') }
}

/** The address the cloud itself reaches a site at: the internal pattern when there is one, else the public one. */
const internalUrlOf = (c: Config, slug: string): string => enclosureSiteUrl(c.internalPattern ?? c.publicPattern!, slug)

/** The e-mail of the site's owner, where the messages of its contact forms go. */
async function ownerEmail(siteId: string): Promise<string | null> {
  try {
    const [row] = await useDb().select({ email: schema.users.email }).from(schema.sites)
      .innerJoin(schema.users, eq(schema.users.id, schema.sites.ownerId)).where(eq(schema.sites.id, siteId))
    return row?.email ?? null
  }
  catch {
    return null
  }
}

function rowOf(c: Config, site: SiteSpec, password: string, kept: Kept, notifyTo: string | null): SharedSiteRow {
  const name = enclosureDatabaseName(site.siteId, c.databasePrefix)
  return enclosureSiteRow({
    siteId: site.siteId, slug: site.slug, publicUrl: enclosureSiteUrl(c.publicPattern!, site.slug), env: site.env,
    databaseUrl: sharedDatabaseUrl(c.databaseUrl, name, password),
    storage: storageOf(c, site.siteId),
    state: kept.state, movedTo: kept.movedTo,
    limits: planById(kept.plan).storage,
    model: modelOf(site.template),
    // With CLOUD_CUSTOM_TYPES=on, the one app's sites get their plan's limits for types of their own.
    customTypes: cloudCustomTypes() && appOf(site.template)?.models ? planById(kept.plan).customTypes : null,
    notifyTo,
  })
}

/** The row the directory holds for a site, in plain text; null when there is none (or it cannot be opened with this key). */
async function storedRow(c: Config, siteId: string): Promise<SharedSiteRow | null> {
  const found = (await store().all()).find((s) => s.id === siteId && s.app === c.enclosure)
  if (!found) return null
  try { return decryptSiteRow(found.row as unknown as SharedSiteRow, keyOfEnclosure(c.directoryKey, c.enclosure)) }
  catch { return null }
}

/** Put a site's row into the directory unless the same row is already there. Resolves to whether anything was written. */
async function putRow(c: Config, row: SharedSiteRow): Promise<boolean> {
  const key = keyOfEnclosure(c.directoryKey, c.enclosure)
  return store().turn(c.enclosure, async (all, write) => {
    // Two rows with one host name stop the app from taking the directory at all (every site
    // would keep the old list, and none would start after a restart): refused here.
    const hosts = new Set([...row.hosts, ...(row.alsoHosts ?? [])])
    const clash = all.find((s) => s.id !== row.id && [...((s.row as any)?.hosts ?? []), ...((s.row as any)?.alsoHosts ?? [])].some((h: string) => hosts.has(h)))
    if (clash) throw new HostingError('start_failed', `the host ${row.hosts[0]} is already in the directory for another site (${clash.id})`)
    // Under the directory's lock: a site being removed (or gone) gets no row back, so a
    // refresh that runs beside a removal cannot leave a row behind.
    const [kept] = await useDb().select({ status: schema.sites.status }).from(schema.sites).where(eq(schema.sites.id, row.id))
    if (!kept || kept.status === 'removing' || kept.status === 'removed') throw new HostingError('start_failed', `the site ${row.id} is being removed: its row is not written`)
    const found = all.find((s) => s.id === row.id)
    if (found && found.app === c.enclosure) {
      try { if (JSON.stringify(decryptSiteRow(found.row as unknown as SharedSiteRow, key)) === JSON.stringify(row)) return false }
      catch { /* sealed with another key: written again */ }
    }
    await write.put(row.id, encryptSiteRow(row, key) as unknown as Record<string, unknown>)
    return true
  })
}

const refuseTemplate = (c: Config, template: TemplateDef): void => {
  if (!enclosureServes(template, c.enclosure)) {
    throw new HostingError('template_not_built', `template "${template.id}" is not one the enclosure "${c.enclosure}" serves (its app is ${appOf(template)?.id ?? 'none'})`)
  }
}

/** The password of the site's database user: what the cloud keeps, else what its row holds. */
async function passwordOf(c: Config, site: HostedSite): Promise<string> {
  const password = decryptSecret(typeof site.state?.databasePassword === 'string' ? site.state.databasePassword : null)
    ?? passwordOfDatabaseUrl((await storedRow(c, site.siteId))?.databaseUrl)
  if (!password) throw new HostingError('start_failed', `the database password of ${site.slug} is not known`)
  return password
}

/**
 * Bring a site in line with what the cloud keeps about it: its row is as it should be
 * (written again when it is not), and the site answers as the row says. Returns the row.
 */
async function bring(site: HostedSite, timeoutMs: number): Promise<SharedSiteRow> {
  const c = config()
  ready(c)
  refuseTemplate(c, site.template)
  await prepareDirectory().catch((err) => { throw new HostingError('start_failed', String(err?.message ?? err)) })
  const kept = (await keptOf([site.siteId])).get(site.siteId) ?? NOTHING_KEPT
  const row = rowOf(c, site, await passwordOf(c, site), kept, await ownerEmail(site.siteId))
  const written = await putRow(c, row).catch((err) => { throw new HostingError('start_failed', String(err?.message ?? err)) })
  const url = internalUrlOf(c, site.slug)
  if (!row.state || row.state === 'read-only') await waitUntilAnswers(url, site.siteId, timeoutMs, row.config.status.token)
  else if (written) await waitUntilNotServed(url, 10_000)
  return row
}

// ── the bucket ──────────────────────────────────────────────────────────────────

const xmlText = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, '\'').replace(/&amp;/g, '&')
const objectPath = (key: string) => key.split('/').map(encodeURIComponent).join('/')

/** Delete every object under the site's prefix in the shared bucket. Safe to call again (nothing is left to delete). */
async function deleteObjects(s3: EnclosureS3Settings, prefix: string): Promise<number> {
  // The prefix is a site's id and a slash: never empty, never another site's.
  if (!/^[0-9a-f-]{36}\/$/.test(prefix)) throw new Error(`refusing to delete under ${JSON.stringify(prefix)}`)
  const client = new AwsClient({ accessKeyId: s3.accessKeyId, secretAccessKey: s3.secretAccessKey, region: s3.region, service: 's3' })
  const base = `${s3.endpoint}/${s3.bucket}`
  let after = ''
  let deleted = 0
  for (;;) {
    const query = new URLSearchParams({ 'list-type': '2', prefix, 'max-keys': '1000', ...(after ? { 'start-after': after } : {}) })
    const res = await client.fetch(`${base}?${query}`)
    if (!res.ok) throw new Error(`the bucket refused to list ${prefix}: ${res.status}`)
    const keys = [...(await res.text()).matchAll(/<Key>([\s\S]*?)<\/Key>/g)].map((m) => xmlText(m[1]!))
    if (!keys.length) return deleted
    for (let i = 0; i < keys.length; i += 8) {
      await Promise.all(keys.slice(i, i + 8).map(async (key) => {
        if (!key.startsWith(prefix)) return
        const gone = await client.fetch(`${base}/${objectPath(key)}`, { method: 'DELETE' })
        if (!gone.ok && gone.status !== 404) throw new Error(`the bucket refused to delete ${key}: ${gone.status}`)
        deleted++
      }))
    }
    if (keys.length < 1000) return deleted
    after = keys.at(-1)!
  }
}

// ── the reader ──────────────────────────────────────────────────────────────────

/**
 * What the shared app needs to read its directory: the address of a role that may read
 * `tenant_sites` on the driver's server and nothing else, the enclosure's id, and the key of
 * its rows. Made the first time; asked again, its password changes only with `rotate` (a
 * process that runs keeps its open connection; give it the new address before its next start).
 */
export async function enclosureReaderEnv(opts: { rotate?: boolean } = {}): Promise<{ env: Record<string, string>; made: boolean } | { refused: string }> {
  const c = config()
  if (!c.databaseUrl) return { refused: 'set NUXT_HOSTING_ENCLOSURE_DATABASE_URL: a Postgres user that may create databases and roles' }
  if (c.directoryKey.length < 32) return { refused: 'the site directory in Postgres needs a key: set NUXT_HOSTING_SHARED_DIRECTORY_KEY (32 or more characters)' }
  const role = sharedReaderRole(c.enclosure, c.databasePrefix)
  const ident = quoteIdent(role)
  await prepareDirectory()
  const pool = adminPool()
  const exists = !!(await pool.query('select 1 from pg_roles where rolname = $1', [role])).rowCount
  if (exists && !opts.rotate) return { refused: `the enclosure has its reader (${role}) already: pass rotate to give it a new password` }
  const password = randomBytes(24).toString('base64url')
  const { rows: [db] } = await pool.query<{ name: string }>('select current_database() as name')
  // A role takes no parameters: the password goes in as a literal.
  await pool.query(`${exists ? 'alter' : 'create'} role ${ident} login password ${sqlLiteral(password)} nosuperuser nocreatedb nocreaterole noreplication`)
  // The admin user's own database is closed to everybody else: the reader is let in by name.
  await pool.query(`grant connect on database ${quoteIdent(db!.name)} to ${ident}`)
  await pool.query(`grant select on table tenant_sites to ${ident}`)
  return {
    made: !exists,
    env: {
      NUXT_CMS_TENANCY_DATABASE_URL: sharedReaderUrl(c.databaseUrl, db!.name, role, password),
      NUXT_CMS_TENANCY_TEMPLATE: c.enclosure,
      NUXT_CMS_TENANCY_KEY: keyOfEnclosure(c.directoryKey, c.enclosure),
    },
  }
}

// ── the driver ──────────────────────────────────────────────────────────────────

export function enclosureDriver(): HostingDriver {
  return {
    name: 'enclosure',

    async provision(spec: SiteSpec, onStep: OnStep): Promise<Provisioned> {
      const c = config()
      ready(c)
      refuseTemplate(c, spec.template)
      const name = enclosureDatabaseName(spec.siteId, c.databasePrefix)

      await onStep('database', 'running')
      await prepareDirectory().catch((err) => { throw new HostingError('database_failed', String(err?.message ?? err)) })
      // The password the directory already holds for this site stays (its row does not change,
      // so a site that runs is not disturbed); otherwise a new one.
      const password = passwordOfDatabaseUrl((await storedRow(c, spec.siteId).catch(() => null))?.databaseUrl) ?? randomBytes(24).toString('base64url')
      await createDatabase(spec.siteId, name, password)
      await onStep('database', 'done')

      await onStep('start', 'running')
      const kept = (await keptOf([spec.siteId])).get(spec.siteId) ?? NOTHING_KEPT
      const row = rowOf(c, spec, password, kept, await ownerEmail(spec.siteId))
      await putRow(c, row).catch((err) => { throw new HostingError('start_failed', String(err?.message ?? err)) })
      const internalUrl = internalUrlOf(c, spec.slug)
      await waitUntilAnswers(internalUrl, spec.siteId, 120_000, row.config.status.token)
      await onStep('start', 'done')
      const storage = storageOf(c, spec.siteId)
      return {
        publicUrl: row.publicUrl,
        internalUrl,
        state: {
          enclosure: c.enclosure, template: spec.template.id, database: name, role: name, databasePassword: encryptSecret(password),
          storage: storage.kind === 's3' ? { kind: 's3', prefix: storage.prefix } : { kind: 'local', dir: storage.dir },
        },
      }
    },

    async ensureRunning(site: HostedSite): Promise<void> {
      await bring(site, 60_000)
    },

    async refresh(site: HostedSite): Promise<{ publicUrl: string }> {
      // The pilot has no domains of its own: the address is always the pattern's.
      return { publicUrl: (await bring(site, 60_000)).publicUrl }
    },

    async remove(site: HostedSite): Promise<void> {
      const c = config()
      if (!c.databaseUrl) throw new HostingError('database_failed', 'set NUXT_HOSTING_ENCLOSURE_DATABASE_URL: a Postgres user that may create databases and roles')
      const removed = await store().turn(c.enclosure, async (all, write) => {
        if (!all.some((s) => s.id === site.siteId && s.app === c.enclosure)) return false
        await write.remove(site.siteId)
        return true
      })
      if (removed) {
        // Wait until the app no longer serves the site, and give it a moment to close the site's database connections.
        if (c.publicPattern) await waitUntilGone(internalUrlOf(c, site.slug), 10_000)
        await sleep(1000)
      }
      await dropDatabase(site.siteId, enclosureDatabaseName(site.siteId, c.databasePrefix))
      // What the site's state says it used, else what is set now.
      const kind = (site.state?.storage as { kind?: string } | undefined)?.kind ?? c.storage
      if (kind === 's3') {
        if (!c.s3) throw new HostingError('start_failed', 'the site\'s files are in a bucket, but no bucket is set (NUXT_HOSTING_ENCLOSURE_S3_*)')
        await deleteObjects(c.s3, enclosureS3Prefix(site.siteId))
      }
      else {
        const dir = join(c.dataDir, assertSiteId(site.siteId))
        if (dir.startsWith(c.dataDir + sep) && existsSync(dir) && statSync(dir).isDirectory()) rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
      }
    },

    async describe(site: HostedSite) {
      const c = config()
      if (!c.publicPattern) return { running: false }
      return { running: await siteAnswers(site.internalUrl ?? internalUrlOf(c, site.slug)) }
    },
  }
}
