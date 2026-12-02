import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Client } from '../helpers/api'
import { scratchDatabase, type SpawnedServer, startServer } from '../helpers/server'

// A multi-tenant process with no site directory: one site, made from the environment a site alone
// runs with (DATABASE_URL, NUXT_APP_SECRET, NUXT_CMS_*), answering under every host name.
const STATUS_TOKEN = 'status-token-of-the-environment-site-0123456789'
const person = { name: 'Ada Admin', email: 'ada@example.com', password: 'correct horse battery' }

let db: Awaited<ReturnType<typeof scratchDatabase>>
let server: SpawnedServer
let port: number
let uploads: string
beforeAll(async () => {
  db = await scratchDatabase('envsite')
  uploads = mkdtempSync(join(tmpdir(), 'tz-envsite-'))
  server = await startServer(db.url, {
    NUXT_CMS_TENANCY_MODE: 'multi', NUXT_CMS_TENANCY_FILE: '', NUXT_CMS_TENANCY_DATABASE_URL: '', NUXT_CMS_TENANCY_WARM: 'off',
    NUXT_CMS_STATUS_TOKEN: STATUS_TOKEN, NUXT_CMS_AUTH_SETUP_TOKEN: 'setup-code-of-the-environment-site',
    NUXT_CMS_STORAGE_LOCAL_DIR: uploads,
  })
  port = Number(new URL(server.baseURL).port)
}, 120_000)
afterAll(async () => {
  await server?.stop()
  rmSync(uploads, { recursive: true, force: true })
  await db?.drop()
})

describe('one site made from the environment', () => {
  it('answers under any host name and by IP: pages and the API', async () => {
    for (const base of [`http://one.localhost:${port}`, `http://two.localhost:${port}`, server.baseURL]) {
      const c = new Client(base)
      expect((await c.get('/', { accept: 'text/html' })).status, base).toBe(200)
      expect((await c.get('/api/cms/_auth/status')).body.mode, base).toBe('builtin')
      expect((await c.get('/api/content/post')).status, base).toBe(200)
    }
  })

  it('signs in', async () => {
    const one = new Client(`http://one.localhost:${port}`)
    const made = await one.post('/api/cms/_auth/setup', { ...person, token: 'setup-code-of-the-environment-site' })
    expect(made.status).toBe(201)
    // The session belongs to the site, whatever host it was made on.
    const two = new Client(`http://two.localhost:${port}`)
    const login = await two.post('/api/cms/_auth/login', { email: person.email, password: person.password })
    expect(login.status).toBe(200)
    expect((await two.get('/api/cms/_auth/me')).body.user.email).toBe(person.email)
  })

  it('has its status, and a ready check by IP that answers for the site', async () => {
    const status = await new Client(`http://two.localhost:${port}`).get('/api/health/status', { 'x-api-key': STATUS_TOKEN })
    expect(status.status).toBe(200)
    expect(status.body.site.publicUrl).toBe(server.baseURL)
    expect(status.body.host).toMatchObject({ design: 'default', sites: 1 })
    const ready = await new Client(server.baseURL).get('/api/health/ready')
    expect(ready.status).toBe(200)
    expect(ready.body).toMatchObject({ ok: true, migrations: 'done' })
    expect(ready.body.sites).toBeUndefined()
  })
})

describe('an old address of the site made from the environment (NUXT_CMS_REDIRECT_HOSTS)', () => {
  let moved: SpawnedServer
  let movedDb: Awaited<ReturnType<typeof scratchDatabase>>
  let movedPort: number
  const PUBLIC = 'https://new.example.test'
  beforeAll(async () => {
    movedDb = await scratchDatabase('envsite_moved')
    moved = await startServer(movedDb.url, {
      NUXT_CMS_TENANCY_MODE: 'multi', NUXT_CMS_TENANCY_FILE: '', NUXT_CMS_TENANCY_DATABASE_URL: '', NUXT_CMS_TENANCY_WARM: 'off',
      NUXT_CMS_PUBLIC_URL: PUBLIC, NUXT_CMS_REDIRECT_HOSTS: 'old.localhost',
    })
    movedPort = Number(new URL(moved.baseURL).port)
  }, 120_000)
  afterAll(async () => {
    await moved?.stop()
    await movedDb?.drop()
  })

  it('sends its pages to the public address for good, keeping the path and the query (GET and HEAD)', async () => {
    const old = new Client(`http://old.localhost:${movedPort}`)
    for (const path of ['/', '/some/page?x=1&y=2']) {
      const res = await old.get(path, { accept: 'text/html' })
      expect(res.status, path).toBe(301)
      expect(res.headers.get('location'), path).toBe(PUBLIC + path)
    }
    const head = await old.request('HEAD', '/some/page?x=1', { headers: { accept: 'text/html' } })
    expect(head.status).toBe(301)
    expect(head.headers.get('location')).toBe(PUBLIC + '/some/page?x=1')
  })

  it('leaves the API, the well-known documents, build assets and writes where they are', async () => {
    const old = new Client(`http://old.localhost:${movedPort}`)
    for (const path of ['/api/health/live', '/api/cms/_auth/status', '/.well-known/oauth-authorization-server', '/_nuxt/x.js']) {
      expect((await old.get(path)).status, path).not.toBe(301)
    }
    expect((await old.get('/api/cms/_auth/status')).body.mode).toBe('builtin')
    expect((await old.request('POST', '/api/mcp', { json: {} })).status, 'a POST is not redirected').not.toBe(301)
  })

  it('answers the public host itself, and any other host, as the site', async () => {
    expect((await new Client(moved.baseURL).get('/', { accept: 'text/html' })).status).toBe(200)
    expect((await new Client(`http://other.localhost:${movedPort}`).get('/', { accept: 'text/html' })).status).toBe(200)
  })
})

describe('a start without a database address', () => {
  it('fails and names both choices', async () => {
    await expect(startServer('', { NUXT_CMS_TENANCY_MODE: 'multi', NUXT_CMS_TENANCY_FILE: '', NUXT_CMS_TENANCY_DATABASE_URL: '', DATABASE_URL: '', NUXT_CMS_DATABASE_URL: '' }))
      .rejects.toThrow(/DATABASE_URL.*for one site, or NUXT_CMS_TENANCY_FILE \/ NUXT_CMS_TENANCY_DATABASE_URL for a directory/s)
  }, 60_000)
})
