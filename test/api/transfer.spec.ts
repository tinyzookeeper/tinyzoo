import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import pg from 'pg'
import { buildRegistry, type CmsRegistry } from 'tinyzoo'
import * as playground from '../../playground/cms.config'
import { pull, push, remoteTargetRefusal } from '../../packages/cms/cli/pull'
import { login, TransferStop } from '../../packages/cms/cli/remote'
import { PNG_1x1, doc, signIn, testDb, truncateAll, type Client } from '../helpers/api'
import { createAuthor, createPost } from '../helpers/fixtures'
import { scratchDatabase, startServer, type SpawnedServer } from '../helpers/server'

// `tinyzoo pull`, `push` and `login` against the built playground (server/utils/cmsTransfer.ts,
// cli/pull.ts, cli/remote.ts). The shared test server is "production"; a scratch database with an
// uploads folder is the developer's copy, seeded apart from it (other ids, one author with the
// same e-mail address). A second server on an empty database receives a push.
//
// Proven: only an administrator's token with the right `transfer` copies the site; pull --dry-run
// reports the changes (the author with the same address as one entry, with other ids) and writes
// nothing; pull mirrors the site (the same ids, the picture's file downloaded, settings carried,
// the local-only entry gone, a backup made); a second pull downloads no file and changes nothing;
// an edit made locally since is listed; a database elsewhere is refused before anything is asked;
// push is refused into a site with content and fills an empty one; `tinyzoo login` signs in
// through the connect page, which only an administrator can allow.

const reg: CmsRegistry = buildRegistry(playground)
const base = () => inject('baseURL') as string
const db = testDb()
let admin: Client
let editor: Client
let transferToken: string
let local: { url: string; drop: () => Promise<void> }
let localDb: pg.Pool
const folders: string[] = []
const folder = (prefix = 'pull-') => { const dir = mkdtempSync(join(tmpdir(), prefix)); folders.push(dir); return dir }
let cwd: string
let uploads: string

async function makeToken(c: Client, rights: Record<string, unknown>, name = 'cli') {
  const res = await c.post('/api/cms/_auth/tokens', { name, rights: { write: false, publish: false, delete: false, media: false, entities: null, ...rights }, expiresInDays: null })
  if (res.status !== 201) throw new Error(`token: ${res.status} ${JSON.stringify(res.body)}`)
  return res.body as { value: string; token: { rights: Record<string, unknown> } }
}

/** Runs pull or push in-process against the test server; answers the report, what it printed, and the stop. */
async function run(cmd: typeof pull | typeof push, argv: string[], opts: { token?: string; url?: string; dir?: string; databaseUrl?: string } = {}) {
  const out: string[] = []
  try {
    const report = await (cmd as any)(
      ['--url', opts.url ?? base(), '--database-url', opts.databaseUrl ?? local.url, '--uploads', uploads, ...argv],
      { cwd: opts.dir ?? cwd, env: { TINYZOO_TOKEN: opts.token ?? transferToken, NODE_ENV: 'test' }, log: (l: string) => out.push(l), interactive: false, loadRegistry: async () => reg },
    )
    return { report, out: out.join('\n'), stop: null as TransferStop | null }
  }
  catch (err) {
    if (err instanceof TransferStop) return { report: null, out: out.join('\n'), stop: err }
    throw err
  }
}

let prodAuthor: any
let sameMail: any
let prodPost: any
let mediaId: string
let localOnlyId: string

beforeAll(async () => {
  await truncateAll(db)
  admin = await signIn('admin')
  editor = await signIn('editor')
  transferToken = (await makeToken(admin, { transfer: true })).value

  // Production: two authors, a post with a picture inside, a saved menu arrangement.
  const up = await admin.upload('/api/cms/_media', { name: 'dot.png', type: 'image/png', data: PNG_1x1 })
  expect(up.status, JSON.stringify(up.body)).toBe(201)
  mediaId = up.body.row?.id ?? up.body.id
  const mediaUrl = up.body.row?.url ?? up.body.url
  prodAuthor = await createAuthor(admin, { name: 'Junior Elite', email: 'junior@club.test' })
  sameMail = await createAuthor(admin, { name: 'Seniors', email: 'senior@club.test' })
  prodPost = await createPost(admin, { author: prodAuthor.id, title: 'Season opener', body: doc('Hello', { mediaId, src: mediaUrl }) })
  await db.query(`insert into cms_state (key, value) values ('admin-menu', $1) on conflict (key) do update set value = excluded.value`, [JSON.stringify({ home: ['post'], groups: {}, settings: [] })])

  // The developer's copy, seeded apart: the same e-mail address under another id and name, and an entry only here.
  local = await scratchDatabase('pull')
  localDb = new pg.Pool({ connectionString: local.url, max: 2 })
  await localDb.query(`insert into author (id, name, email, created_at, updated_at) values (gen_random_uuid(), 'Juniors', 'junior@club.test', now(), now())`)
  localOnlyId = (await localDb.query(`insert into author (id, name, email, created_at, updated_at) values (gen_random_uuid(), 'Test person', 'test@local.test', now(), now()) returning id`)).rows[0].id
  cwd = folder()
  uploads = join(cwd, '.cms-uploads')
})

afterAll(async () => {
  await db.query(`delete from cms_state where key = 'admin-menu'`)
  await db.end()
  await localDb?.end()
  await local?.drop()
  for (const f of folders) rmSync(f, { recursive: true, force: true })
})

describe('who may copy the site', () => {
  it('an administrator\'s token with the right; not without it, not an editor\'s, not anonymous', async () => {
    const info = await fetch(`${base()}/api/cms/_transfer`, { headers: { authorization: `Bearer ${transferToken}` } })
    expect(info.status).toBe(200)
    expect(await info.json()).toMatchObject({ empty: false })

    const plain = (await makeToken(admin, {}, 'plain')).value
    const refused = await fetch(`${base()}/api/cms/_transfer/archive`, { headers: { authorization: `Bearer ${plain}` } })
    expect(refused.status).toBe(403)
    expect((await refused.json()).data.code).toBe('token-cannot-transfer')

    // An editor asking for the right gets a token without it.
    const made = await makeToken(editor, { transfer: true }, 'editor')
    expect(made.token.rights.transfer).toBeUndefined()
    const asEditor = await fetch(`${base()}/api/cms/_transfer`, { headers: { authorization: `Bearer ${made.value}` } })
    expect(asEditor.status).toBe(403)

    expect((await fetch(`${base()}/api/cms/_transfer/archive`)).status).toBe(401)
    // The editor's session is not enough either; an administrator's is.
    expect((await editor.get('/api/cms/_transfer')).status).toBe(403)
    expect((await admin.get('/api/cms/_transfer')).status).toBe(200)
  })
})

describe('tinyzoo pull', () => {
  it('refuses a database that is not on this machine, before asking the site anything', async () => {
    expect(remoteTargetRefusal('postgres://u:p@db.example.com:5432/site', {})).toMatch(/not on this machine/)
    expect(remoteTargetRefusal('postgres://u:p@localhost:5432/site', {})).toBeNull()
    expect(remoteTargetRefusal('postgres://u:p@db:5432/site', {})).toBeNull()
    expect(remoteTargetRefusal('postgres://u:p@localhost:5432/site', { NODE_ENV: 'production' })).toMatch(/production/)
    const r = await run(pull, ['--dry-run'], { databaseUrl: 'postgres://u:p@db.example.com:5432/site' })
    expect(r.stop?.message).toMatch(/not on this machine/)
  })

  it('--dry-run shows what changes, the same address as one entry, and writes nothing', async () => {
    const r = await run(pull, ['--dry-run'])
    expect(r.stop, r.out).toBeNull()
    const authors = r.report.changes.find((c: any) => c.entity === 'author')
    expect(authors.changed).toEqual([expect.objectContaining({ byKey: true, before: expect.objectContaining({ label: 'Juniors' }), after: expect.objectContaining({ label: 'Junior Elite' }) })])
    expect(authors.added.map((x: any) => x.label)).toEqual(['Seniors'])
    expect(authors.removed.map((x: any) => x.label)).toEqual(['Test person'])
    expect(r.out).toContain('Juniors → Junior Elite (same address, other id)')
    expect(r.report.media).toMatchObject({ download: 1 })
    expect((await localDb.query('select count(*)::int as n from author')).rows[0].n).toBe(2)
    expect(existsSync(join(cwd, '.tinyzoo/backups'))).toBe(false)
  })

  it('outside a terminal it needs --yes', async () => {
    const r = await run(pull, [])
    expect(r.stop?.message).toMatch(/--yes/)
  })

  it('mirrors the site: its ids, the picture\'s file, its settings; the local-only entry goes; a backup first', async () => {
    const r = await run(pull, ['--yes'])
    expect(r.stop, r.out).toBeNull()
    const authors = (await localDb.query('select id, name from author order by name')).rows
    expect(authors).toEqual([{ id: prodAuthor.id, name: 'Junior Elite' }, { id: sameMail.id, name: 'Seniors' }])
    expect((await localDb.query('select count(*)::int as n from author where id = $1', [localOnlyId])).rows[0].n).toBe(0)
    const post = (await localDb.query('select id, title from post')).rows
    expect(post).toEqual([{ id: prodPost.id, title: 'Season opener' }])
    const media = (await localDb.query('select key, size from cms_media where id = $1', [mediaId])).rows[0]
    expect(readFileSync(join(uploads, media.key)).length).toBe(media.size)
    const menu = (await localDb.query(`select value from cms_state where key = 'admin-menu'`)).rows[0]?.value
    expect(menu).toEqual({ home: ['post'], groups: {}, settings: [] })
    const backups = readdirSync(join(cwd, '.tinyzoo/backups'))
    expect(backups).toHaveLength(1)
    expect(r.out).toContain('To undo: tinyzoo import .tinyzoo/backups/')
    expect(JSON.parse(readFileSync(join(cwd, '.tinyzoo/last-pull.json'), 'utf8'))).toMatchObject({ site: base() })
    expect(readFileSync(join(cwd, '.tinyzoo/.gitignore'), 'utf8')).toContain('*')
  })

  it('a second pull downloads no file and changes nothing', async () => {
    const r = await run(pull, ['--dry-run'])
    expect(r.stop, r.out).toBeNull()
    expect(r.report.media.download).toBe(0)
    for (const c of r.report.changes) expect([c.entity, c.added.length + c.changed.length + c.removed.length]).toEqual([c.entity, 0])
    expect(r.report.local).toEqual({ changed: [], made: [] })
  })

  it('lists what was changed here since the last pull', async () => {
    await localDb.query(`update author set name = 'Renamed here' where id = $1`, [sameMail.id])
    await localDb.query(`insert into author (id, name, email, created_at, updated_at) values (gen_random_uuid(), 'Made here', 'made@local.test', now(), now())`)
    const r = await run(pull, ['--dry-run'])
    expect(r.report.local.changed).toEqual(['author: Renamed here'])
    expect(r.report.local.made).toEqual(['author: Made here'])
    expect(r.out).toContain('the pull overwrites it')
  })

  it('--only pulls just that content', async () => {
    const r = await run(pull, ['--only', 'author', '--yes'])
    expect(r.stop, r.out).toBeNull()
    expect(r.report.changes.map((c: any) => c.entity)).toEqual(['author'])
    expect((await localDb.query('select name from author order by name')).rows.map((x) => x.name)).toEqual(['Junior Elite', 'Seniors'])
  })
})

describe('tinyzoo push', () => {
  let empty: { url: string; drop: () => Promise<void> }
  let server: SpawnedServer
  let emptyToken: string

  beforeAll(async () => {
    empty = await scratchDatabase('push')
    server = await startServer(empty.url, { NUXT_CMS_AUTH_SETUP_TOKEN: 'push-setup-code', NUXT_CMS_STORAGE_LOCAL_DIR: folder('push-up-') })
    const setup = await fetch(`${server.baseURL}/api/cms/_auth/setup`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Owner', email: 'owner@push.test', password: 'a long enough password', token: 'push-setup-code' }) })
    expect(setup.status, await setup.clone().text()).toBe(201)
    const cookie = setup.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
    const made = await fetch(`${server.baseURL}/api/cms/_auth/tokens`, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ name: 'cli', rights: { write: false, publish: false, delete: false, media: false, entities: null, transfer: true }, expiresInDays: null }) })
    expect(made.status).toBe(201)
    emptyToken = (await made.json()).value
  }, 120_000)

  afterAll(async () => {
    await server?.stop()
    await empty?.drop()
  })

  it('is refused into a site that has content', async () => {
    const r = await run(push, ['--yes'])
    expect(r.stop?.message).toMatch(/already has content/)
  })

  it('fills a site that has none, files first', async () => {
    const r = await run(push, ['--yes'], { url: server.baseURL, token: emptyToken })
    expect(r.stop, r.out).toBeNull()
    expect(r.out).toMatch(/pushed \d+ entries and 1 media/)
    const pushed = new pg.Pool({ connectionString: empty.url, max: 1 })
    try {
      expect((await pushed.query('select name from author order by name')).rows.map((x) => x.name)).toEqual(['Junior Elite', 'Seniors'])
      const file = await fetch(`${server.baseURL}/api/cms/_transfer/media/${mediaId}`, { headers: { authorization: `Bearer ${emptyToken}` } })
      expect(file.status).toBe(200)
      expect((await file.arrayBuffer()).byteLength).toBe(PNG_1x1.length)
    }
    finally { await pushed.end() }
    // Now it has content: a second push is refused.
    const again = await run(push, ['--yes'], { url: server.baseURL, token: emptyToken })
    expect(again.stop?.message).toMatch(/already has content/)
  })
})

describe('tinyzoo login', () => {
  /** Plays the person in the browser: opens the address, and allows (or declines) on the connect page as `who`. */
  const browserAs = (who: Client, approve = true) => async (url: string) => {
    const start = await fetch(url, { redirect: 'manual' })
    const consent = new URL(start.headers.get('location')!, base())
    const id = consent.searchParams.get('request')!
    const shown = await who.get(`/api/cms/_auth/oauth/${id}`)
    expect(shown.body).toMatchObject({ transfer: true })
    const decided = await who.post(`/api/cms/_auth/oauth/${id}`, { approve, rights: { write: false, publish: false, delete: false, media: false, entities: null, transfer: true } })
    if (decided.status !== 200) return decided
    await fetch(decided.body.redirectTo)
    return decided
  }

  it('signs in through the connect page; the token copies the site and nothing else', async () => {
    const dir = folder('login-')
    const env = { TINYZOO_CREDENTIALS: join(dir, 'credentials.json') }
    const out: string[] = []
    let opened: Promise<unknown> = Promise.resolve()
    await login([base()], { cwd: dir, env, log: (l) => out.push(l), open: (url) => { opened = browserAs(admin)(url) }, timeoutMs: 20_000 })
    await opened
    expect(out.join('\n')).toContain('✓ Signed in')
    expect(JSON.parse(readFileSync(join(dir, '.tinyzoo/site.json'), 'utf8'))).toEqual({ url: base() })
    const saved = JSON.parse(readFileSync(env.TINYZOO_CREDENTIALS, 'utf8')).sites[base()]
    const info = await fetch(`${base()}/api/cms/_transfer`, { headers: { authorization: `Bearer ${saved.accessToken}` } })
    expect(info.status).toBe(200)
    // The connection is listed on the account page with that right alone.
    const list = await admin.get('/api/cms/_auth/tokens')
    const connection = list.body.tokens.find((x: any) => x.origin === 'oauth' && x.client === 'tinyzoo CLI')
    expect(connection.rights).toEqual({ write: false, publish: false, delete: false, media: false, entities: null, transfer: true })
  })

  it('an editor cannot allow it', async () => {
    const dir = folder('login-')
    let decided: any
    const attempt = login([base()], {
      cwd: dir, env: { TINYZOO_CREDENTIALS: join(dir, 'c.json') }, log: () => {}, timeoutMs: 3000,
      open: (url) => { void browserAs(editor)(url).then((d) => { decided = d }) },
    })
    await expect(attempt).rejects.toThrow(/Nobody answered|Not signed in/)
    expect(decided?.status).toBe(403)
  })
})
