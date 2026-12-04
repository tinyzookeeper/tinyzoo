// The invite-only hosted pilot for real, locally: the account app with NUXT_SIGNUP=invite and
// the `enclosure` hosting driver, which makes a website INSIDE an already running shared app (the
// one app of the templates, in tinyzoo's multi-tenant mode, reading its site directory from
// Postgres through a read-only role), exactly as the pilot runs on Pushbase.
//
//   pnpm --filter tinyzoo-cloud templates:build photographer wedding   # once: the one app, with these two designs
//   pnpm --filter tinyzoo-cloud e2e:enclosure [--keep]
//
// It starts two Docker containers of its own, `tz-pilot-e2e-pg` (Postgres 16, superuser cms/cms,
// 127.0.0.1:55490) and `tz-pilot-e2e-s3` (MinIO, 127.0.0.1:55491, the bucket `tz-pilot-e2e`), a cloud
// app of its own (port 3297 or the next free one, its own build folder, database tz_cloud_pilot_e2e in
// the container) and the one app's built server as its own process (port 4590 or the next free one),
// started the way production starts it, with the environment `POST /api/operator/hosting/reader`
// gives. The sites' databases and the site directory live on the container's server, reached only
// through `tzh_admin`: a plain login with CREATEDB and CREATEROLE and a database of its own, like a
// Pushbase admin link, so the run also proves the driver needs no superuser (Postgres 16). Nothing
// of the developer's is touched: the script refuses any address on port 5434 (the shared
// development Postgres). Unless --keep, it removes exactly its two containers (by name) at the end,
// and stops only the processes it started (their process groups), also when a check fails.
// E2E_ENCLOSURE_PG_PORT, E2E_ENCLOSURE_S3_PORT, E2E_ENCLOSURE_PORT (the one app), E2E_ENCLOSURE_CLOUD_PORT
// and E2E_ENCLOSURE_S3_IMAGE (the MinIO image; by default minio/minio, quay.io/minio/minio or
// bitnamilegacy/minio, whichever is on this machine or can be pulled) can be set.
//
// What it proves:
//  1. invitations: sign-up without a link, with a wrong, an expired, a revoked or a used one, or with
//     an e-mail the link is not for, is refused with the code the sign-up page puts into words; an
//     invitation for an address confirms that address at once, an open one does not; the invitation
//     list is for the operator account only; the sign-up page in a browser shows the e-mail of the
//     link read-only, and the invite-only message without one;
//  2. two people make a Photographer and a Wedding website at the same moment; both get ready (a
//     database and a role each, a row of the directory, the template's demo content, the owner invited);
//  3. a visitor sees each site at its own address; the owner signs in to its admin, edits a page, the
//     visitor sees it (the page cache, miss then hit), the builder is on, a picture is stored in the
//     bucket under the site's prefix and served on the site's host; a contact form sends mail to the
//     owner, from the forms address, replying to the visitor, naming the site;
//  4. nothing crosses: pages, pictures, sessions, status tokens, bucket prefixes, the directory (every
//     secret in it encrypted) and the database roles are each site's own, and the reader sees no site's database;
//  5. the owner deletes a site: its address is 404, the other site keeps answering, its database, role,
//     bucket prefix and directory row are gone.
import { execFile, spawn } from 'node:child_process'
import { createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, openSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { AwsClient } from 'aws4fetch'
import pg from 'pg'

const run = promisify(execFile)
const argv = process.argv.slice(2)
const keep = argv.includes('--keep')

// ── the script's own ports, containers and names; never the developer's Postgres (5434) ──

const PG_PORT = Number(process.env.E2E_ENCLOSURE_PG_PORT) || 55490
const S3_PORT = Number(process.env.E2E_ENCLOSURE_S3_PORT) || 55491
const PG_NAME = 'tz-pilot-e2e-pg'
const S3_NAME = 'tz-pilot-e2e-s3'
const BUCKET = 'tz-pilot-e2e'
const S3_KEY = { id: 'tzpilote2e', secret: randomBytes(18).toString('hex') }
const DB = 'tz_cloud_pilot_e2e'
const ADMIN = { user: 'tzh_admin', password: randomBytes(18).toString('hex') }
const ADMIN_URL = `postgres://${ADMIN.user}:${ADMIN.password}@127.0.0.1:${PG_PORT}/${ADMIN.user}`
const SUPER_URL = `postgres://cms:cms@127.0.0.1:${PG_PORT}/postgres`
const CLOUD_DB_URL = `postgres://cms:cms@127.0.0.1:${PG_PORT}/${DB}`
const S3_URL = `http://127.0.0.1:${S3_PORT}`
const refuse5434 = (what, value) => {
  const found = [...String(value).matchAll(/:(\d{2,5})(?=[/?\s]|$)/g)].some((m) => m[1] === '5434')
  if (found) { console.error(`Refusing to run: ${what} points at port 5434 (the shared development Postgres).`); process.exit(2) }
}
refuse5434('the Postgres of this run', SUPER_URL)
refuse5434('CLOUD_PG_URL', process.env.CLOUD_PG_URL ?? '')
if (PG_PORT === 5434 || S3_PORT === 5434) { console.error('Refusing to run: port 5434 is the shared development Postgres.'); process.exit(2) }
// Everything lib.mjs reads from the environment points at the script's own container (its default is 5434).
process.env.CLOUD_PG_URL = SUPER_URL
const { appEntries, cloudDir, freePortFrom, log, missingDesigns, open, repoRoot, sleep, startCloud, waitFor } = await import('./lib.mjs')

let cloudBase = 'http://cloud.invalid'
const preview = join(cloudDir, '.preview')
const logFile = join(preview, 'e2e-enclosure-cloud.log')
const appLogFile = join(preview, 'e2e-enclosure-app.log')
const stamp = Date.now().toString(36).slice(-5)
const startedAt = Date.now()
const results = []
const measures = {}
const redact = (text) => String(text).replace(/postgres:\/\/[^\s"']+/g, 'postgres://…').replace(/\b[A-Za-z0-9_-]{40,}\b/g, '…')

/** `go`: a failure is counted and the run goes on. */
function check(name, ok, detail = '', { go = false } = {}) {
  results.push({ name, ok: !!ok, detail: ok ? '' : redact(detail) })
  log(ok ? '  ✓' : '  ✗', name, detail && !ok ? `— ${redact(detail)}` : '')
  if (!ok && !go) throw new Error(`failed: ${name}${detail ? ` (${redact(detail)})` : ''}`)
}

if (!existsSync(appEntries.templates)) {
  console.error(`The one app is not built (${appEntries.templates}).\nRun: pnpm --filter tinyzoo-cloud templates:build photographer wedding`)
  process.exit(2)
}
const lacking = missingDesigns(['photographer', 'wedding'])
if (lacking.length) {
  console.error(`The one app was built without: ${lacking.join(', ')}.\nRun: pnpm --filter tinyzoo-cloud templates:build photographer wedding`)
  process.exit(2)
}

// ── a small client that keeps its cookies (the cloud's API, a site's admin API) ──

// Sign-ups and invitation checks are limited to ten tries per address in ten minutes (every try counts), so each
// client of the script is a visitor of its own: the cloud reads the address from X-Forwarded-For.
let visitors = 0
class Http {
  constructor(base) { this.base = base.replace(/\/+$/, ''); this.cookies = new Map(); this.ip = `10.77.${Math.floor(visitors / 250)}.${(visitors++ % 250) + 1}` }
  get cookie() { return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ') }
  /** `cookie`: send this one instead of the client's own (another site's session, say). `bearer`: an Authorization header. */
  async request(method, path, { json, form, cookie, bearer, headers: extra = {} } = {}) {
    const headers = { accept: 'application/json', origin: this.base, ...(this.base.startsWith(cloudBase) ? { 'x-forwarded-for': this.ip } : {}), ...extra }
    const sent = cookie ?? this.cookie
    if (sent) headers.cookie = sent
    if (bearer) headers.authorization = `Bearer ${bearer}`
    let body
    if (json !== undefined) { headers['content-type'] = 'application/json'; body = JSON.stringify(json) }
    if (form) body = form
    const res = await fetch(this.base + path, { method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(60_000) })
    if (cookie === undefined) for (const c of res.headers.getSetCookie()) { const [pair] = c.split(';'); const at = pair.indexOf('='); this.cookies.set(pair.slice(0, at), pair.slice(at + 1)) }
    const bytes = Buffer.from(await res.arrayBuffer())
    const text = bytes.toString('utf8')
    let parsed = null
    try { parsed = text ? JSON.parse(text) : null } catch { /* not JSON */ }
    return { status: res.status, body: parsed, text, bytes, headers: res.headers }
  }
  get(path, opts) { return this.request('GET', path, opts) }
  post(path, json, opts) { return this.request('POST', path, { json, ...opts }) }
}

/** The error code of a cloud answer (`{ data: { code } }`). */
const codeOf = (res) => res.body?.data?.code ?? res.body?.code ?? null

// ── Postgres ──

async function query(url, text, params = []) {
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 8000 })
  await client.connect()
  try { return (await client.query(text, params)).rows }
  finally { await client.end().catch(() => {}) }
}
/** What Postgres answers to a connection that should be refused: its error code, or 'allowed'. */
async function refusal(url, text = 'select 1') {
  try { await query(url, text); return 'allowed' }
  catch (err) { return String(err.code ?? err.message) }
}
const onDatabase = (url, name) => { const u = new URL(url); u.pathname = `/${name}`; return u.toString() }
const asUser = (url, user, password) => { const u = new URL(url); u.username = user; u.password = password; return u.toString() }

// ── the directory's secrets: `enc:v1:` + base64url(iv 12 | tag 16 | ciphertext), AES-256-GCM (shared/directorySecret.ts) ──

const DIRECTORY_KEY = randomBytes(24).toString('hex')
const rowKey = (enclosure) => `tze1-${createHmac('sha256', DIRECTORY_KEY).update(`enclosure:${enclosure}`).digest('base64url')}`
function decrypt(value) {
  if (typeof value !== 'string' || !value.startsWith('enc:v1:')) return value
  const raw = Buffer.from(value.slice(7), 'base64url')
  const d = createDecipheriv('aes-256-gcm', createHash('sha256').update(rowKey('templates'), 'utf8').digest(), raw.subarray(0, 12))
  d.setAuthTag(raw.subarray(12, 28))
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8')
}
const openRow = (row) => ({
  ...row, databaseUrl: decrypt(row.databaseUrl), secret: decrypt(row.secret),
  config: { ...row.config, auth: { ...row.config.auth, setupToken: decrypt(row.config.auth.setupToken) }, status: { token: decrypt(row.config.status.token) } },
})
const directory = () => query(ADMIN_URL, 'select id, template, row, updated_at from tenant_sites order by id')

// ── the bucket (aws4fetch, path style) ──

const s3 = new AwsClient({ accessKeyId: S3_KEY.id, secretAccessKey: S3_KEY.secret, region: 'us-east-1', service: 's3' })
async function bucketKeys(prefix = '') {
  const keys = []
  let after = ''
  for (;;) {
    const q = new URLSearchParams({ 'list-type': '2', ...(prefix ? { prefix } : {}), ...(after ? { 'start-after': after } : {}) })
    const res = await s3.fetch(`${S3_URL}/${BUCKET}?${q}`)
    if (!res.ok) throw new Error(`the bucket refused to list: ${res.status}`)
    const found = [...(await res.text()).matchAll(/<Key>([\s\S]*?)<\/Key>/g)].map((m) => m[1])
    keys.push(...found)
    if (found.length < 1000) return keys
    after = found.at(-1)
  }
}

// ── Docker: only the two containers of this script, by exact name ──

const docker = (...args) => run('docker', args, { maxBuffer: 16 * 1024 * 1024 })
const hasImage = (image) => docker('image', 'inspect', image).then(() => true, () => false)
async function removeContainer(name) {
  if (name !== PG_NAME && name !== S3_NAME) throw new Error(`refusing to touch container ${name}`)
  await docker('rm', '-f', '-v', name).catch(() => {})
}
async function minioImage() {
  const candidates = [process.env.E2E_ENCLOSURE_S3_IMAGE, 'minio/minio', 'quay.io/minio/minio', 'bitnamilegacy/minio:2025.7.23'].filter(Boolean)
  for (const image of candidates) if (await hasImage(image)) return image
  for (const image of candidates) { try { await docker('pull', image); return image } catch { /* the next one */ } }
  throw new Error(`no MinIO image: tried ${candidates.join(', ')} (set E2E_ENCLOSURE_S3_IMAGE)`)
}

// ── what this run started, to stop it (the script's own processes, by process group) ──

let cloud = null
let appChild = null
let cleaned = false
async function stopApp() {
  if (!appChild) return
  const { pid } = appChild
  appChild = null
  try { process.kill(-pid, 'SIGTERM') } catch { /* gone */ }
  for (let i = 0; i < 40; i++) { try { process.kill(-pid, 0) } catch { return } await sleep(250) }
  try { process.kill(-pid, 'SIGKILL') } catch { /* gone */ }
}
async function cleanUp() {
  if (cleaned) return
  cleaned = true
  if (cloud) await cloud.stop().catch(() => {})
  await stopApp().catch(() => {})
  if (keep) { log(`--keep: the containers ${PG_NAME} (127.0.0.1:${PG_PORT}) and ${S3_NAME} (127.0.0.1:${S3_PORT}) stay; remove them with docker rm -f -v`); return }
  await removeContainer(PG_NAME)
  await removeContainer(S3_NAME)
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => { void cleanUp().finally(() => process.exit(130)) })

const PNG = Buffer.concat([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'), Buffer.from(`e2e-enclosure-${stamp}`)])
const page = async (url, path = '/', headers = {}) => {
  const res = await fetch(url + path, { signal: AbortSignal.timeout(30_000), redirect: 'manual', headers: { accept: 'text/html', ...headers } })
  return { status: res.status, text: await res.text(), headers: res.headers }
}
const readyOf = async (url) => {
  try {
    const res = await fetch(`${url}/api/health/ready`, { signal: AbortSignal.timeout(4000), redirect: 'manual' })
    return { status: res.status, body: res.status === 200 ? await res.json() : null }
  }
  catch { return { status: null, body: null } }
}

async function main() {
  mkdirSync(preview, { recursive: true })
  for (const f of [logFile, appLogFile]) if (existsSync(f)) rmSync(f)

  // ── 0 · own infrastructure ──
  log('0 · a Postgres and a MinIO of the script\'s own (Docker)')
  await removeContainer(PG_NAME)
  await removeContainer(S3_NAME)
  await docker('run', '-d', '--name', PG_NAME, '-e', 'POSTGRES_USER=cms', '-e', 'POSTGRES_PASSWORD=cms', '-p', `127.0.0.1:${PG_PORT}:5432`, 'postgres:16-alpine')
  const image = await minioImage()
  const bitnami = image.includes('bitnami')
  await docker('run', '-d', '--name', S3_NAME, '-p', `127.0.0.1:${S3_PORT}:9000`,
    '-e', `MINIO_ROOT_USER=${S3_KEY.id}`, '-e', `MINIO_ROOT_PASSWORD=${S3_KEY.secret}`,
    image, ...(bitnami ? [] : ['server', '/data']))
  await waitFor(async () => { try { await query(SUPER_URL, 'select 1'); return true } catch { return false } }, { timeout: 60_000, every: 500, what: 'Postgres to start' })
  await waitFor(async () => { try { return (await s3.fetch(`${S3_URL}/`)).ok } catch { return false } }, { timeout: 60_000, every: 500, what: 'MinIO to start' })
  const made = await s3.fetch(`${S3_URL}/${BUCKET}`, { method: 'PUT' })
  check('the bucket is made', made.ok, `${made.status}`)
  const version = (await query(SUPER_URL, 'show server_version'))[0].server_version
  await query(SUPER_URL, `create database "${DB}"`)
  await query(SUPER_URL, `create role ${ADMIN.user} login createdb createrole password '${ADMIN.password}'`)
  await query(SUPER_URL, `create database ${ADMIN.user} owner ${ADMIN.user}`)
  const facts = (await query(SUPER_URL, 'select rolsuper, rolcreatedb, rolcreaterole from pg_roles where rolname = $1', [ADMIN.user]))[0]
  check('the admin link is a plain login (CREATEDB, CREATEROLE), on Postgres 16, with a database of its own', !facts.rolsuper && facts.rolcreatedb && facts.rolcreaterole && version.startsWith('16.'), `${version} ${JSON.stringify(facts)}`)
  for (const url of [ADMIN_URL, CLOUD_DB_URL, S3_URL]) refuse5434('an address of this run', url)

  // ── the cloud, and the one app ──
  log('0 · the cloud app (invite-only, enclosure driver)')
  const operatorToken = randomBytes(20).toString('hex')
  const operatorEmail = `operator-${stamp}@example.com`
  const appPort = await freePortFrom(Number(process.env.E2E_ENCLOSURE_PORT) || 4590)
  const cloudPort = await freePortFrom(Number(process.env.E2E_ENCLOSURE_CLOUD_PORT) || 3297)
  const cloudEnv = {
    CLOUD_PG_URL: SUPER_URL,
    NUXT_DATABASE_URL: CLOUD_DB_URL,
    NUXT_HOSTING_DRIVER: 'enclosure',
    NUXT_SIGNUP: 'invite',
    NUXT_OPERATOR_TOKEN: operatorToken,
    NUXT_OPERATOR_EMAILS: operatorEmail,
    NUXT_REQUIRE_VERIFIED_EMAIL: 'true',
    NUXT_MAIL_TRANSPORT: 'log',
    NUXT_MAIL_FROM: 'tinyzoo <no-reply@notify.tinyzoo.dev>',
    NUXT_HOSTING_SHARED_DIRECTORY_KEY: DIRECTORY_KEY,
    NUXT_HOSTING_ENCLOSURE_DATABASE_URL: ADMIN_URL,
    NUXT_HOSTING_ENCLOSURE_PUBLIC_URL: `http://{slug}.localhost:${appPort}`,
    NUXT_HOSTING_ENCLOSURE_S3_ENDPOINT: S3_URL,
    NUXT_HOSTING_ENCLOSURE_S3_BUCKET: BUCKET,
    NUXT_HOSTING_ENCLOSURE_S3_REGION: 'us-east-1',
    NUXT_HOSTING_ENCLOSURE_S3_ACCESS_KEY_ID: S3_KEY.id,
    NUXT_HOSTING_ENCLOSURE_S3_SECRET_ACCESS_KEY: S3_KEY.secret,
    NUXT_HOSTING_ENCLOSURE_S3_FORCE_PATH_STYLE: 'true',
    CLOUD_CUSTOM_TYPES: 'on',
    CLOUD_BUILD_DIR: '.nuxt-scripts-enclosure',
  }
  cloud = await startCloud({ port: cloudPort, logFile, env: cloudEnv })
  if (!readFileSync(logFile, 'utf8').includes(`Local:    http://localhost:${cloudPort}/`)) throw new Error(`the cloud app did not start on port ${cloudPort}: ${logFile}`)
  log(`cloud app up at ${cloud.url}`)
  cloudBase = cloud.url
  const api = new Http(cloud.url)
  const operator = new Http(cloud.url)

  // The one app: the environment the operator route gives, as production starts it.
  const reader = await api.post('/api/operator/hosting/reader', {}, { bearer: operatorToken })
  check('the operator asks for the reader\'s environment (a bearer token): 200, three settings', reader.status === 200 && reader.body?.made === true && Object.keys(reader.body.env).length === 3, `${reader.status} ${redact(reader.text.slice(0, 200))}`)
  check('without the token the route is refused (401), and with a wrong one too', (await api.post('/api/operator/hosting/reader', {})).status === 401 && (await api.post('/api/operator/hosting/reader', {}, { bearer: 'x'.repeat(40) })).status === 401)
  const again = await api.post('/api/operator/hosting/reader', {}, { bearer: operatorToken })
  check('asked again the reader is not given a new password (409) unless rotated', again.status === 409 && codeOf(again) === 'readerExists', `${again.status} ${again.text.slice(0, 160)}`)
  const out = openSync(appLogFile, 'a', 0o600)
  appChild = spawn(process.execPath, [appEntries.templates], {
    cwd: join(repoRoot, 'templates/app'), detached: true, stdio: ['ignore', out, out],
    env: {
      PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(appPort),
      NUXT_CMS_TENANCY_MODE: 'multi', ...reader.body.env,
      NUXT_APP_SECRET: randomBytes(24).toString('hex'), NUXT_CMS_TENANCY_OPERATOR_TOKEN: randomBytes(20).toString('hex'),
      NUXT_CMS_MIGRATIONS_ON_START: 'true', NUXT_CMS_BUILDER: 'on', NUXT_CMS_CUSTOM_TYPES: 'on',
      NUXT_CMS_MAIL_TRANSPORT: 'log', NUXT_CMS_MAIL_FROM: 'tinyzoo <no-reply@forms.tinyzoo.dev>',
    },
  })
  appChild.unref()
  let appExited = false
  appChild.on('exit', () => { appExited = true })
  await waitFor(async () => {
    if (appExited) throw new Error(`the one app exited while starting; see ${appLogFile}`)
    return (await readyOf(`http://127.0.0.1:${appPort}`)).status !== null
  }, { timeout: 120_000, every: 400, what: 'the one app to answer' })
  log(`the one app up on ${appPort} (pid ${appChild.pid})`)

  // ── 1 · invitations ──
  log('1 · invitations')
  const emailA = `anna-${stamp}@example.com`
  const emailB = `boris-${stamp}@example.com`
  const emailOpen = `cecil-${stamp}@example.com`
  const passwords = { A: 'dlouhe-heslo-anny-1', B: 'dlouhe-heslo-borise-1', O: 'dlouhe-heslo-operatora-1', C: 'dlouhe-heslo-cecila-1' }
  const invite = async (body) => {
    const res = await api.post('/api/operator/invitations', body, { bearer: operatorToken })
    if (res.status !== 201) throw new Error(`an invitation was not made: ${res.status} ${res.text.slice(0, 200)}`)
    return { id: res.body.invitation.id, token: new URL(res.body.url).searchParams.get('invite'), url: res.body.url }
  }
  const [invA, invB, invO, invOpen, invExpired, invRevoked] = [
    await invite({ email: emailA, note: 'Anna' }), await invite({ email: emailB, note: 'Boris' }), await invite({ email: operatorEmail, note: 'operator' }),
    await invite({ note: 'open' }), await invite({ note: 'to expire' }), await invite({ note: 'to revoke' }),
  ]
  check('the operator makes invitations, the link points at the sign-up page of the cloud', [invA, invB, invOpen].every((i) => i.url.startsWith(`${cloud.url}/signup?invite=`) && i.token.length >= 30), invA.url.slice(0, 60))
  await query(CLOUD_DB_URL, 'update invitations set expires_at = now() - interval \'1 day\' where id = $1', [invExpired.id])
  const revoked = await api.post(`/api/operator/invitations/${invRevoked.id}/revoke`, {}, { bearer: operatorToken })
  check('the operator revokes one (200)', revoked.status === 200 || revoked.status === 204, `${revoked.status} ${revoked.text.slice(0, 100)}`)
  const listed = await api.get('/api/operator/invitations', { bearer: operatorToken })
  const states = Object.fromEntries((listed.body?.invitations ?? []).map((i) => [i.id, i.state]))
  check('the operator\'s list shows their states, and never a link', states[invA.id] === 'open' && states[invExpired.id] === 'expired' && states[invRevoked.id] === 'revoked' && !listed.text.includes(invA.token), JSON.stringify(states))
  check('the operator\'s list is closed without the token (401)', (await api.get('/api/operator/invitations')).status === 401)

  const anon = () => new Http(cloud.url)
  const signup = (client, email, name, invite, password = 'dlouhe-heslo-testu-1') => client.post('/api/auth/signup', { name, email, password, ...(invite ? { invite } : {}) })
  const noInvite = await signup(anon(), `nikdo-${stamp}@example.com`, 'Nikdo', undefined)
  check('sign-up without an invitation is refused (403, invite.invalid)', noInvite.status === 403 && codeOf(noInvite) === 'invite.invalid', `${noInvite.status} ${noInvite.text.slice(0, 160)}`)
  const bad = await signup(anon(), `nikdo-${stamp}@example.com`, 'Nikdo', 'x'.repeat(43))
  check('a link that does not exist: invite.invalid', bad.status === 403 && codeOf(bad) === 'invite.invalid', `${bad.status} ${bad.text.slice(0, 160)}`)
  const exp = await signup(anon(), `nikdo-${stamp}@example.com`, 'Nikdo', invExpired.token)
  check('an expired one: invite.expired', exp.status === 403 && codeOf(exp) === 'invite.expired', `${exp.status} ${exp.text.slice(0, 160)}`)
  const rev = await signup(anon(), `nikdo-${stamp}@example.com`, 'Nikdo', invRevoked.token)
  check('a revoked one: invite.invalid (it looks like one that does not exist)', rev.status === 403 && codeOf(rev) === 'invite.invalid', `${rev.status} ${rev.text.slice(0, 160)}`)
  const other = await signup(anon(), emailB, 'Boris', invA.token)
  check('a link for another e-mail address is refused (422, invite.otherEmail), and A\'s link stays open', other.status === 422 && codeOf(other) === 'invite.otherEmail' && (await anon().get(`/api/invitations/check?token=${invA.token}`)).status === 200, `${other.status} ${other.text.slice(0, 160)}`)

  const check1 = await anon().get(`/api/invitations/check?token=${invB.token}`)
  check('GET /api/invitations/check: an open link names its address', check1.status === 200 && check1.body?.email === emailB, `${check1.status} ${check1.text}`)
  const checks = await Promise.all([invExpired, invRevoked, { token: 'y'.repeat(43) }].map(async (i) => { const r = await anon().get(`/api/invitations/check?token=${i.token}`); return `${r.status} ${codeOf(r)}` }))
  check('and the others answer with their states (expired, revoked and unknown: 403)', checks.join('|') === '403 invite.expired|403 invite.invalid|403 invite.invalid', checks.join('|'))

  const hammer = anon()
  const tries = []
  for (let i = 0; i < 12; i++) tries.push((await hammer.get(`/api/invitations/check?token=${'z'.repeat(43)}`)).status)
  check('guessing links is limited: the eleventh try from one address is 429', tries.slice(0, 10).every((s) => s === 403) && tries[10] === 429, tries.join(' '))

  // One browser look at the sign-up page, before B uses the link.
  const { chromium } = await import('playwright')
  const browser = await chromium.launch({ headless: true })
  try {
    const context = await browser.newContext({ locale: 'en-US', baseURL: cloud.url })
    const tab = await context.newPage()
    await open(tab, `${cloud.url}/signup?invite=${invB.token}`)
    const field = tab.locator('form input[type="email"]')
    check('the browser: the link\'s sign-up page shows the form with the invited e-mail, read-only', (await field.inputValue()) === emailB && (await field.getAttribute('readonly')) !== null, await field.inputValue().catch(() => ''))
    await open(tab, `${cloud.url}/signup`)
    check('the browser: the sign-up page without a link shows the invite-only message and no form', (await tab.locator('[data-signup-invite-only]').count()) === 1 && (await tab.locator('form input[type="email"]').count()) === 0)
    await context.close()
  }
  finally { await browser.close().catch(() => {}) }

  const A = { email: emailA, name: 'Anna Nováková', client: new Http(cloud.url) }
  const B = { email: emailB, name: 'Boris Dvořák', client: new Http(cloud.url) }
  const O = { email: operatorEmail, name: 'Olga Provozní', client: new Http(cloud.url) }
  const C = { email: emailOpen, name: 'Cecil Otevřený', client: new Http(cloud.url) }
  const verifiedAt = async (who) => (await who.client.get('/api/account')).body?.user?.emailVerified
  for (const [who, inv, pw] of [[A, invA, passwords.A], [B, invB, passwords.B], [O, invO, passwords.O]]) {
    const res = await signup(who.client, who.email, who.name, inv.token, pw)
    check(`${who.name} signs up with the invitation for their address (201)`, res.status === 201 && res.body?.devVerifyUrl === null, `${res.status} ${res.text.slice(0, 160)}`)
    check(`${who.name}'s e-mail is confirmed at once (the account view says so)`, (await verifiedAt(who)) === true)
  }
  const reuse = await signup(anon(), emailA, 'Anna', invA.token)
  check('reusing A\'s link: invite.used', reuse.status === 403 && codeOf(reuse) === 'invite.used', `${reuse.status} ${reuse.text.slice(0, 160)}`)
  check('and the check says the same', codeOf(await anon().get(`/api/invitations/check?token=${invA.token}`)) === 'invite.used')
  const openRes = await signup(C.client, emailOpen, C.name, invOpen.token, passwords.C)
  check('the open invitation works for any address (201), and the address is NOT confirmed', openRes.status === 201 && typeof openRes.body?.devVerifyUrl === 'string' && (await verifiedAt(C)) === false, `${openRes.status} ${openRes.text.slice(0, 160)}`)
  const second = await signup(anon(), `dalsi-${stamp}@example.com`, 'Další', invOpen.token)
  check('and only once', second.status === 403 && codeOf(second) === 'invite.used', `${second.status} ${second.text.slice(0, 160)}`)

  const mine = await O.client.get('/api/invitations')
  const usedBy = Object.fromEntries((mine.body?.invitations ?? []).map((i) => [i.id, i.usedByEmail]))
  check('the operator account (a confirmed address in NUXT_OPERATOR_EMAILS) lists the invitations, with who used them', mine.status === 200 && usedBy[invA.id] === emailA && usedBy[invOpen.id] === emailOpen && usedBy[invB.id] === emailB, `${mine.status} ${mine.text.slice(0, 160)}`)
  const madeByOperator = await O.client.post('/api/invitations', { note: 'from the page', days: 3 })
  check('and makes one itself (201, a link)', madeByOperator.status === 201 && String(madeByOperator.body?.url).includes('/signup?invite='), `${madeByOperator.status} ${madeByOperator.text.slice(0, 160)}`)
  const denied = await Promise.all([A.client.get('/api/invitations'), C.client.get('/api/invitations'), anon().get('/api/invitations'), A.client.post('/api/invitations', {})])
  check('an account that is not the operator gets 403 (signed out: 401)', denied[0].status === 403 && denied[1].status === 403 && denied[2].status === 401 && denied[3].status === 403, denied.map((r) => r.status).join(' '))

  // ── 2 · two sites at once ──
  log('2 · A makes a Photographer site and B a Wedding site at the same moment')
  const wanted = {
    A: { name: 'Atelier Lumen', slug: `lumen-${stamp}`, template: 'photographer', look: 'negativ' },
    B: { name: 'Anna a Petr', slug: `anna-petr-${stamp}`, template: 'wedding', look: 'vecer' },
  }
  const t0 = Date.now()
  const [madeA, madeB] = await Promise.all([A.client.post('/api/sites', wanted.A), B.client.post('/api/sites', wanted.B)])
  check('both sites are accepted (201)', madeA.status === 201 && madeB.status === 201, `${madeA.status} ${madeA.text.slice(0, 200)} | ${madeB.status} ${madeB.text.slice(0, 200)}`)
  const untilReady = (who, id, what) => waitFor(async () => {
    const now = (await who.client.get(`/api/sites/${id}`)).body?.site
    if (now?.status === 'failed') throw new Error(`${what} failed: ${JSON.stringify(now.steps)} ${now.errorDetail ?? now.error ?? ''}`)
    return now?.status === 'ready' ? now : null
  }, { timeout: 240_000, every: 1000, what: `${what} to be ready` })
  const [readyA, readyB] = await Promise.all([untilReady(A, madeA.body.site.id, 'A\'s site'), untilReady(B, madeB.body.site.id, 'B\'s site')])
  measures.sitesMs = Date.now() - t0
  check(`both sites are ready (${(measures.sitesMs / 1000).toFixed(1)} s from the request)`, readyA.status === 'ready' && readyB.status === 'ready')
  const siteA = { id: readyA.id, ...wanted.A, url: readyA.publicUrl, inviteUrl: readyA.inviteUrl }
  const siteB = { id: readyB.id, ...wanted.B, url: readyB.publicUrl, inviteUrl: readyB.inviteUrl }
  check('each is at its own address of the pattern', siteA.url === `http://${siteA.slug}.localhost:${appPort}` && siteB.url === `http://${siteB.slug}.localhost:${appPort}`, `${siteA.url} ${siteB.url}`)
  check('each owner has the invitation of the site\'s admin', [siteA, siteB].every((s) => String(s.inviteUrl).startsWith(`${s.url}/admin/invite/`)), `${siteA.inviteUrl} ${siteB.inviteUrl}`)

  // ── 3 · live, edited, a picture, the contact form ──
  log('3 · a visitor sees each site; the owner edits a page and uploads a picture; a visitor writes to the owner')
  const [homeA, homeB] = [await page(siteA.url), await page(siteB.url)]
  check('both home pages answer 200 with the site\'s own name (and not the other\'s)', homeA.status === 200 && homeA.text.includes(siteA.name) && !homeA.text.includes(siteB.name) && homeB.status === 200 && homeB.text.includes(siteB.name) && !homeB.text.includes(siteA.name), `${homeA.status} ${homeB.status}`)
  const htmlTag = (text) => /<html\b[^>]*>/.exec(text)?.[0] ?? ''
  check('each in its own design', htmlTag(homeA.text).includes('data-design="photographer"') && htmlTag(homeB.text).includes('data-design="wedding"'), `${htmlTag(homeA.text)} | ${htmlTag(homeB.text)}`)

  const enter = async (site, who, password) => {
    const client = new Http(site.url)
    const token = String(site.inviteUrl ?? '').split('/').pop()
    const res = await client.post('/api/cms/_auth/accept', { token, name: who.name, password })
    if (res.status !== 200) throw new Error(`the invitation of ${site.slug} was not accepted: ${res.status} ${res.text.slice(0, 300)}`)
    return client
  }
  const adminA = await enter(siteA, A, 'heslo-do-administrace-a1')
  const adminB = await enter(siteB, B, 'heslo-do-administrace-b1')
  const me = await adminA.get('/api/cms/_auth/me')
  check('the owner is in the site\'s admin with the e-mail of their account', me.status === 200 && me.body?.user?.email === emailA, `${me.status} ${me.text.slice(0, 160)}`)
  const menu = await adminA.get('/api/cms/_menu')
  const menuB = await adminB.get('/api/cms/_menu')
  check('the builder is on for the site (the admin\'s menu says so)', menu.status === 200 && menu.body?.builder === true && menuB.body?.builder === true, `${menu.status} ${menu.text.slice(0, 160)}`)

  await editHomePage({ adminA, siteA, page })

  const form = new FormData()
  form.append('file', new Blob([PNG], { type: 'image/png' }), `e2e-${stamp}.png`)
  const uploaded = await adminA.request('POST', '/api/cms/_media', { form })
  const media = uploaded.body?.media ?? uploaded.body?.row ?? uploaded.body
  check('a picture is uploaded through A\'s admin API', uploaded.status >= 200 && uploaded.status < 300 && typeof media?.url === 'string', `${uploaded.status} ${uploaded.text.slice(0, 300)}`)
  const filePath = new URL(media.url, siteA.url).pathname
  const fileA = await new Http(siteA.url).get(filePath)
  check('A\'s host serves it, byte for byte', fileA.status === 200 && fileA.bytes.equals(PNG), `${fileA.status} ${fileA.bytes.length}`)
  const rowA0 = (await directory()).find((r) => r.id === siteA.id)
  const rowB0 = (await directory()).find((r) => r.id === siteB.id)
  const fileName = String(media.key ?? filePath).split('/').pop()
  const allKeys = await bucketKeys()
  const holding = allKeys.filter((k) => k.endsWith(`/${fileName}`) || k.endsWith(fileName))
  check('in the bucket it lies under A\'s prefix only', holding.length >= 1 && holding.every((k) => k.startsWith(`${siteA.id}/`)), holding.join(' '))

  const contact = await new Http(siteA.url).post('/api/content/_form/enquiry', { name: 'Eva Návštěvnice', email: `eva-${stamp}@example.com`, kind: 'wedding', date: '12. 6. 2027', message: 'Dobrý den, mám zájem o focení.' })
  check('a visitor sends the contact form of A\'s site (201)', contact.status === 201, `${contact.status} ${contact.text.slice(0, 200)}`)
  const mailLine = await waitFor(() => readFileSync(appLogFile, 'utf8').split('\n').find((l) => l.includes('[cms] email to') && l.includes(`reply-to eva-${stamp}@example.com`)), { timeout: 15_000, what: 'the form mail in the one app\'s log' })
  check('the one app\'s log has the mail: to the owner, from the forms address, replying to the visitor, naming the site', mailLine.includes(`email to ${emailA} `) && mailLine.includes('from tinyzoo <no-reply@forms.tinyzoo.dev>') && mailLine.includes(siteA.name), mailLine.slice(0, 300))

  // ── 4 · nothing crosses ──
  log('4 · nothing of one site is on the other')
  const [crossPage, crossFile] = [await page(siteB.url, '/'), await new Http(siteB.url).get(filePath)]
  check('A\'s picture address is 404 on B\'s host, and B\'s home page has none of A\'s text', crossFile.status === 404 && !crossPage.text.includes(siteA.name))
  const [bOnA, aOnB] = [await page(siteA.url, '/svatba-test-neexistuje'), await page(siteB.url, '/galerie')]
  check('a page of one site\'s template is not found on the other\'s (404)', bOnA.status === 404 && aOnB.status === 404, `${bOnA.status} ${aOnB.status}`)
  const mediaB = await adminB.request('POST', '/api/cms/_media', { form: (() => { const f = new FormData(); f.append('file', new Blob([Buffer.concat([PNG, Buffer.from('-b')])], { type: 'image/png' }), `e2e-b-${stamp}.png`); return f })() })
  const mediaBody = mediaB.body?.media ?? mediaB.body?.row ?? mediaB.body
  const pathB = new URL(mediaBody.url, siteB.url).pathname
  check('B uploads a picture too; it is B\'s host only', mediaB.status < 300 && (await new Http(siteB.url).get(pathB)).status === 200 && (await new Http(siteA.url).get(pathB)).status === 404)
  const keysAfter = await bucketKeys()
  const ofA = keysAfter.filter((k) => k.startsWith(`${siteA.id}/`)), ofB = keysAfter.filter((k) => k.startsWith(`${siteB.id}/`))
  check('MinIO: every object is under A\'s or B\'s prefix, none at the root, each site has its own', keysAfter.length === ofA.length + ofB.length && ofA.length > 0 && ofB.length > 0 && keysAfter.every((k) => k.includes('/')), keysAfter.join(' '))
  const stolen = await Promise.all(['/api/cms/_auth/me', '/api/cms/_users', '/api/cms/_menu'].map(async (p) => (await new Http(siteB.url).get(p, { cookie: adminA.cookie })).status))
  check('A\'s admin session is refused on B (401 on an admin API)', stolen.every((s) => s === 401) && (await new Http(siteA.url).get('/api/cms/_auth/me', { cookie: adminB.cookie })).status === 401, stolen.join(' '))
  check('and each own session works on its own site', (await adminA.get('/api/cms/_auth/me')).status === 200 && (await adminB.get('/api/cms/_auth/me')).status === 200)

  const rows = await directory()
  const [openA, openB] = [openRow(rowA0.row), openRow(rowB0.row)]
  const statusOf = (url, token) => fetch(`${url}/api/health/status`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) }).then(async (res) => ({ status: res.status, body: await res.json().catch(() => null) }))
  const [stA, stB, stCross, stCrossB] = [await statusOf(siteA.url, openA.config.status.token), await statusOf(siteB.url, openB.config.status.token), await statusOf(siteB.url, openA.config.status.token), await statusOf(siteA.url, openB.config.status.token)]
  check('A\'s status token opens A\'s status (its own id) and is refused on B (401), and B\'s likewise', stA.status === 200 && stCross.status === 401 && stB.status === 200 && stCrossB.status === 401 && [stA, stB].every((s) => JSON.stringify(s.body).includes('"people"')), `${stA.status} ${stCross.status} ${stB.status} ${stCrossB.status}`)
  const own = (s) => JSON.stringify(s.body?.site ?? s.body ?? {})
  const collections = (s) => (s.body?.content?.collections ?? []).map((c) => c.name)
  check('each status shows its own site\'s content: Photographer\'s albums and no gifts on A, Wedding\'s gifts and no albums on B', collections(stA).includes('album') && !collections(stA).includes('gift') && collections(stB).includes('gift') && !collections(stB).includes('album'), `${collections(stA).length} ${collections(stB).length}`)
  check('neither status holds the other site\'s id or host', !own(stA).includes(siteB.id) && !own(stA).includes(siteB.slug) && !own(stB).includes(siteA.id) && !own(stB).includes(siteA.slug), own(stA).slice(0, 120))

  check('the directory holds two rows, A\'s and B\'s', rows.length === 2 && rows.map((r) => r.id).sort().join() === [siteA.id, siteB.id].sort().join() && rows.every((r) => r.template === 'templates'), rows.map((r) => `${r.id} ${r.template}`).join(' | '))
  const secrets = [openA, openB].flatMap((r) => [new URL(r.databaseUrl).password, r.secret, r.config.auth.setupToken, r.config.status.token])
  const rowText = rows.map((r) => JSON.stringify(r.row)).join('\n')
  check('every secret in the rows is encrypted: no database address, password, token or bucket key in plain text', secrets.length === 8 && secrets.every((x) => x.length >= 20 && !rowText.includes(x)) && !/postgres(ql)?:\/\//.test(rowText) && !rowText.includes(S3_KEY.secret) && !rowText.includes(S3_KEY.id) && rowText.includes('enc:v1:'), 'a secret is in plain text')
  check('the rows hold the bucket and each site\'s own prefix', [rowA0, rowB0].every((r, i) => r.row.config.storage.driver === 's3' && r.row.config.storage.s3.prefix === `${[siteA, siteB][i].id}/` && r.row.config.storage.s3.bucket === BUCKET) && rowA0.row.config.forms?.notifyTo === emailA, JSON.stringify(rowA0.row.config.storage).slice(0, 200))

  const [dbA, dbB] = [new URL(openA.databaseUrl).pathname.slice(1), new URL(openB.databaseUrl).pathname.slice(1)]
  check('each site\'s database and role are named by its id, on the container, and each role reads its own database', dbA === `tzh_${siteA.id.replace(/-/g, '_')}` && dbB === `tzh_${siteB.id.replace(/-/g, '_')}` && (await query(openA.databaseUrl, 'select current_user as u, (select count(*)::int from cms_users) as n'))[0].u === dbA && (await query(openB.databaseUrl, 'select count(*)::int as n from cms_users'))[0].n >= 1, `${dbA} ${dbB}`)
  const readerUrl = reader.body.env.NUXT_CMS_TENANCY_DATABASE_URL
  const refused = [await refusal(onDatabase(readerUrl, dbA)), await refusal(onDatabase(readerUrl, dbB)), await refusal(onDatabase(openA.databaseUrl, dbB)), await refusal(onDatabase(openB.databaseUrl, dbA)), await refusal(onDatabase(openA.databaseUrl, ADMIN.user)), await refusal(onDatabase(openB.databaseUrl, ADMIN.user))]
  check('the reader and each site\'s role are refused on the other databases, and on tzh_admin (6 connections, all 42501; the cloud\'s own database is on this server only because the run has one, so it is not asked)', refused.every((c) => c === '42501'), refused.join(' '))
  check('the reader reads the directory and nothing else; it cannot write', (await query(readerUrl, 'select count(*)::int as n from tenant_sites'))[0].n === 2 && (await refusal(readerUrl, 'delete from tenant_sites')) === '42501' && (await refusal(readerUrl, 'select * from pg_authid')) === '42501')
  const afacts = await query(SUPER_URL, 'select d.datname as name, r.rolname as owner, r.rolsuper, r.rolcreatedb, r.rolcreaterole, has_database_privilege(\'public\', d.datname, \'connect\') as open from pg_database d join pg_roles r on r.oid = d.datdba where d.datname = any($1)', [[dbA, dbB]])
  check('each site database is owned by its own plain role and closed to everybody else', afacts.length === 2 && afacts.every((f) => f.owner === f.name && !f.rolsuper && !f.rolcreatedb && !f.rolcreaterole && f.open === false), JSON.stringify(afacts))

  // ── 5 · delete A ──
  log('5 · A\'s owner deletes the site through the cloud')
  const badConfirm = await A.client.post(`/api/sites/${siteA.id}/remove`, { confirm: 'nope' })
  check('the removal asks for the address typed out (422 otherwise)', badConfirm.status === 422, `${badConfirm.status}`)
  const rowsBefore = JSON.stringify((await directory()).find((r) => r.id === siteB.id))
  const t1 = Date.now()
  const removal = await A.client.post(`/api/sites/${siteA.id}/remove`, { confirm: siteA.slug })
  check('the removal is accepted', removal.status === 200, `${removal.status} ${removal.text.slice(0, 200)}`)
  const state = await waitFor(async () => {
    const now = await query(CLOUD_DB_URL, 'select status, error from sites where id = $1', [siteA.id])
    return now[0]?.status === 'removed' || now[0]?.error ? now : null
  }, { timeout: 90_000, what: 'A\'s site to be removed' })
  measures.removeMs = Date.now() - t1
  check(`the cloud marks it removed, without an error (${(measures.removeMs / 1000).toFixed(1)} s)`, state[0]?.status === 'removed' && !state[0].error, JSON.stringify(state))
  const gone = await page(siteA.url)
  check('A\'s host answers 404 now', gone.status === 404, `${gone.status}`)
  const stillB = await page(siteB.url)
  check('B keeps answering with its content and its session', stillB.status === 200 && stillB.text.includes(siteB.name) && (await adminB.get('/api/cms/_auth/me')).status === 200)
  const left = await query(SUPER_URL, 'select (select count(*)::int from pg_database where datname = $1) as db, (select count(*)::int from pg_roles where rolname = $1) as role', [dbA])
  check('A\'s database and role are gone', left[0].db === 0 && left[0].role === 0, JSON.stringify(left))
  const leftB = await query(SUPER_URL, 'select count(*)::int as n from pg_database where datname = $1', [dbB])
  check('and B\'s are still there', leftB[0].n === 1)
  const [keysA, keysB] = [await bucketKeys(`${siteA.id}/`), await bucketKeys(`${siteB.id}/`)]
  check('A\'s prefix in the bucket is empty, and every file of B is still there', keysA.length === 0 && ofB.every((k) => keysB.includes(k)), `A ${keysA.length}, B ${keysB.length} of ${ofB.length}`)
  const rowsAfter = await directory()
  check('A\'s row is gone from the directory, B\'s is exactly as it was', rowsAfter.length === 1 && rowsAfter[0].id === siteB.id && JSON.stringify(rowsAfter[0]) === rowsBefore, rowsAfter.map((r) => r.id).join())
  check('the cloud no longer shows the site to its owner', (await A.client.get(`/api/sites/${siteA.id}`)).status === 404)
  check('the leak checks of the one app\'s log: no password or token printed', ![...secrets, S3_KEY.secret, ADMIN.password, operatorToken].some((s) => readFileSync(appLogFile, 'utf8').includes(s) || readFileSync(logFile, 'utf8').includes(s)))
}

/**
 * The owner edits A's home page through the admin API; the visitor sees the new text, after the
 * page cache (x-tinyzoo-cache) has served the old one.
 */
async function editHomePage({ adminA, siteA, page }) {
  const first = await page(siteA.url)
  const second = await page(siteA.url)
  check('the visitor\'s page is cached: a miss, then a hit (x-tinyzoo-cache)', ['miss', 'hit', 'bypass'].includes(first.headers.get('x-tinyzoo-cache')) && second.headers.get('x-tinyzoo-cache') === 'hit', `${first.headers.get('x-tinyzoo-cache')} ${second.headers.get('x-tinyzoo-cache')}`)
  const list = await adminA.get('/api/cms/page')
  const home = list.body?.rows?.find((r) => r.slug === 'home')
  check('the home page is in A\'s admin (a page with sections, its hero first)', list.status === 200 && home?.sections?.[0]?.type === 'hero', `${list.status} ${list.text.slice(0, 160)}`)
  const heading = `Nový nadpis ${stamp}`
  check('before the edit the visitor does not see the new heading', !second.text.includes(heading))
  const sections = home.sections.map((s, i) => (i === 0 ? { ...s, heading } : s))
  const saved = await adminA.request('PATCH', `/api/cms/page/${home.id}`, { json: { sections } })
  check('the owner saves the page through the admin API (200)', saved.status === 200, `${saved.status} ${saved.text.slice(0, 300)}`)
  const seen = await waitFor(async () => { const p = await page(siteA.url); return p.text.includes(heading) ? p : null }, { timeout: 20_000, every: 300, what: 'the visitor to see the new heading' })
  const again = await page(siteA.url)
  check('the visitor sees the new text at once (a fresh render, then a hit again)', seen.status === 200 && again.text.includes(heading) && again.headers.get('x-tinyzoo-cache') === 'hit', `${seen.headers.get('x-tinyzoo-cache')} ${again.headers.get('x-tinyzoo-cache')}`)
}

let failed = false
try {
  await main()
}
catch (err) {
  failed = true
  console.error('\n✗', redact(err?.stack ?? err))
  if (!results.some((r) => !r.ok)) results.push({ name: 'the run itself', ok: false, detail: redact(err?.message ?? err) })
}
finally {
  await cleanUp().catch((err) => console.error('clean-up:', redact(err?.message ?? err)))
}

console.log('\n── summary ──')
for (const r of results) console.log(`${r.ok ? '✓' : '✗'} ${r.name}${r.ok ? '' : ` — ${r.detail}`}`)
const bad = results.filter((r) => !r.ok)
console.log(`\n${results.length - bad.length}/${results.length} checks passed; sites ready in ${((measures.sitesMs ?? 0) / 1000).toFixed(1)} s, removal ${((measures.removeMs ?? 0) / 1000).toFixed(1)} s, total ${((Date.now() - startedAt) / 1000).toFixed(0)} s`)
process.exit(failed || bad.length ? 1 : 0)
