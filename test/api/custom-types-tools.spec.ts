import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client as McpClient, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import pg from 'pg'
import { buildRegistry, type CmsRegistry } from 'tinyzoo'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as playground from '../../playground/cms.config'
import { type BackupSettings, runBackup, runRestore, type StorageSettings } from '../../packages/cms/cli/backup'
import { exportContent, runExport } from '../../packages/cms/cli/export'
import { importContent, runImport } from '../../packages/cms/cli/import'
import { pull, push } from '../../packages/cms/cli/pull'
import { TransferStop } from '../../packages/cms/cli/remote'
import { storageFromSettings } from '../../packages/cms/cli/transfer'
import { Client, PNG_1x1 } from '../helpers/api'
import { createAuthor } from '../helpers/fixtures'
import { scratchDatabase, startServer, type SpawnedServer } from '../helpers/server'
import { playgroundDir, testDatabaseUrl } from '../setup/database'
import { expectNoSiteErrors, filesUnder, siteClient, siteQuery, startTenants, type Tenants, type TenantSite, tenantGet, TENANT_PASSWORD, until } from '../helpers/tenants'

// The tools around a site's own content types (docs/guide/custom-types.md): the public content
// API, the MCP server, `tinyzoo pull | push | export | import` (which refuse a site with custom
// types) and `tinyzoo backup | restore` (which copy them with the rest of the database).
// Site A has `custom_course` (all kinds of fields, one of them hidden afterwards, a removed type);
// site B has `custom_recipe`, and first no types at all.
let t: Tenants
let adminA: Client
let adminB: Client
const DELETE_WAIT_MS = 1500
const text = (label: string) => ({ en: label })
const textField = (key: string, extra: Record<string, unknown> = {}) => ({ key, type: 'text', label: text(key), ...extra })
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const reg: CmsRegistry = buildRegistry(playground)

async function model(c: Client): Promise<any> {
  const res = await c.get('/api/cms/_model')
  if (res.status !== 200) throw new Error(`GET /api/cms/_model: ${res.status} ${JSON.stringify(res.body)}`)
  return res.body
}
async function change(c: Client, ops: unknown[]) {
  for (let round = 0; ; round++) {
    const m = await model(c)
    const res = await c.post('/api/cms/_model', { baseVersion: m.version, ops })
    if (res.status === 409 && res.body?.data?.code === 'stale-version' && round < 4) continue
    return res
  }
}
async function mustChange(c: Client, ops: unknown[]) {
  const res = await change(c, ops)
  if (res.status !== 200) throw new Error(`change ${JSON.stringify(ops).slice(0, 300)}: ${res.status} ${JSON.stringify(res.body)}`)
  return res.body
}
async function makeToken(c: Client, rights: Record<string, unknown>, name: string) {
  const res = await c.post('/api/cms/_auth/tokens', { name, rights: { write: false, publish: false, delete: false, media: false, entities: null, ...rights }, expiresInDays: null })
  if (res.status !== 201) throw new Error(`token: ${res.status} ${JSON.stringify(res.body)}`)
  return res.body as { value: string; token: { id: string } }
}
async function purge(c: Client, what: { types?: string[]; fields?: { type: string; key: string }[] }) {
  await sleep(DELETE_WAIT_MS + 300)
  const res = await change(c, [{ op: 'purge', ...what }])
  if (res.status !== 200) throw new Error(`purge: ${res.status} ${JSON.stringify(res.body)}`)
}

const folders: string[] = []
const folder = (prefix: string) => { const dir = mkdtempSync(join(tmpdir(), prefix)); folders.push(dir); return dir }
const pools: pg.Pool[] = []
const poolFor = (url: string) => { const p = new pg.Pool({ connectionString: url, max: 2 }); pools.push(p); return p }
const scratch: { drop: () => Promise<void> }[] = []

beforeAll(async () => {
  t = await startTenants('cttools', {
    NUXT_CMS_CUSTOM_TYPES: 'on',
    CMS_TEST_MODEL_PURGE_EMPTY_MS: '600000',
    CMS_TEST_MODEL_DELETE_WAIT_MS: String(DELETE_WAIT_MS),
  })
  adminA = siteClient(t.a, 'admin')
  adminB = siteClient(t.b, 'admin')
  // A: a type with every kind of field, and no entries yet.
  await mustChange(adminA, [{ op: 'type.add', name: 'custom_course', label: text('Courses'), labelSingular: text('Course'), page: { prefix: 'kurzy' }, publish: true }])
  await mustChange(adminA, [
    { op: 'field.add', type: 'custom_course', field: textField('teacher') },
    { op: 'field.add', type: 'custom_course', field: { key: 'level', type: 'select', label: text('Level'), options: [{ value: 'beginner', label: text('Beginner') }, { value: 'advanced', label: text('Advanced') }] } },
    { op: 'field.add', type: 'custom_course', field: { key: 'hours', type: 'number', label: text('Hours') } },
    { op: 'field.add', type: 'custom_course', field: { key: 'startsAt', type: 'datetime', label: text('Starts at') } },
    { op: 'field.add', type: 'custom_course', field: { key: 'cover', type: 'media', label: text('Cover') } },
    { op: 'field.add', type: 'custom_course', field: { key: 'author', type: 'relation', to: 'author', label: text('Author') } },
    { op: 'field.add', type: 'custom_course', field: textField('secret') },
  ])
}, 240_000)

afterAll(async () => {
  try {
    expectNoSiteErrors(t)
  }
  finally {
    await Promise.all(mcpClients.map((c) => c.close().catch(() => {})))
    await Promise.all(pools.map((p) => p.end().catch(() => {})))
    await t?.stop()
    for (const s of scratch) await s.drop().catch(() => {})
    for (const dir of folders) rmSync(dir, { recursive: true, force: true })
  }
})

// ── tinyzoo pull and tinyzoo push ──────────────────────────────────────────────────────────

describe('tinyzoo pull and push', () => {
  let source: { url: string; drop: () => Promise<void> }
  let target: { url: string; drop: () => Promise<void> }
  let sourceDir: string
  let targetDir: string
  let tokenA: string
  let tokenB: string
  let sourceAuthor: string

  /** pull or push in-process against a site of the test server; the report, what it printed, and the stop. */
  async function run(cmd: typeof pull | typeof push, argv: string[], o: { site: { url: string }; token: string; db: string; dir: string; uploads: string }) {
    const out: string[] = []
    try {
      const report = await (cmd as any)(
        ['--url', o.site.url, '--database-url', o.db, '--uploads', o.uploads, ...argv],
        { cwd: o.dir, env: { TINYZOO_TOKEN: o.token, NODE_ENV: 'test' }, log: (l: string) => out.push(l), interactive: false, loadRegistry: async () => reg },
      )
      return { report, out: out.join('\n'), stop: null as TransferStop | null }
    }
    catch (err) {
      if (err instanceof TransferStop) return { report: null, out: out.join('\n'), stop: err }
      throw err
    }
  }
  const asSource = (site: { url: string }, token: string, cmd: typeof pull | typeof push, argv: string[]) =>
    run(cmd, argv, { site, token, db: source.url, dir: sourceDir, uploads: join(sourceDir, '.cms-uploads') })
  const asTarget = (site: { url: string }, token: string, argv: string[]) =>
    run(pull, argv, { site, token, db: target.url, dir: targetDir, uploads: join(targetDir, '.cms-uploads') })
  const count = async (url: string, table: string) => Number((await poolFor(url).query(`select count(*)::int as n from ${table}`)).rows[0].n)
  const targetState = async () => JSON.stringify({
    authors: (await poolFor(target.url).query('select id, name from author order by id')).rows,
    media: await count(target.url, 'cms_media'),
    files: filesUnder(join(targetDir, '.cms-uploads')),
    dot: existsSync(join(targetDir, '.tinyzoo')),
  })

  beforeAll(async () => {
    source = await scratchDatabase('cttpush')
    target = await scratchDatabase('cttpull')
    scratch.push(source, target)
    sourceDir = folder('ctt-source-')
    targetDir = folder('ctt-target-')
    tokenA = (await makeToken(adminA, { transfer: true }, 'cli A')).value
    tokenB = (await makeToken(adminB, { transfer: true }, 'cli B')).value
    // The developer's own copy that is pushed: two authors and a picture.
    const src = poolFor(source.url)
    sourceAuthor = (await src.query(`insert into author (id, name, email, created_at, updated_at) values (gen_random_uuid(), 'Pushed author', 'pushed@example.com', now(), now()) returning id`)).rows[0].id
    await src.query(`insert into author (id, name, email, created_at, updated_at) values (gen_random_uuid(), 'Second pushed', 'second@example.com', now(), now())`)
    await src.query(`insert into cms_media (url, key, mime, size) values ('/u/dot', '2026/12/9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d.png', 'image/png', $1)`, [PNG_1x1.length])
    mkdirSync(join(sourceDir, '.cms-uploads/2026/12'), { recursive: true })
    writeFileSync(join(sourceDir, '.cms-uploads/2026/12/9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d.png'), PNG_1x1)
  }, 120_000)

  it('pushes into a site that has the switch on but no custom types, and a pull from it brings the content back', async () => {
    // B has the switch on, no custom types, and no table of model versions.
    expect((await siteQuery(t.b, `select to_regclass('public.cms_model') as t`))[0].t).toBeNull()
    const pushed = await asSource(t.b, tokenB, push, ['--yes'])
    expect(pushed.stop?.message, pushed.out).toBeUndefined()
    expect(pushed.out).toMatch(/pushed \d+ entries and 1 media/)
    expect((await siteQuery(t.b, 'select name from author order by name')).map((r) => r.name)).toEqual(['Pushed author', 'Second pushed'])
    const pulled = await asTarget(t.b, tokenB, ['--yes'])
    expect(pulled.stop?.message, pulled.out).toBeUndefined()
    expect((await poolFor(target.url).query('select id, name from author order by name')).rows).toEqual(expect.arrayContaining([{ id: sourceAuthor, name: 'Pushed author' }]))
    expect(readdirSync(join(targetDir, '.cms-uploads/2026/12'))).toEqual(['9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d.png'])
  }, 60_000)

  it('refuses a pull from a site with custom types, in words, and writes nothing locally', async () => {
    await mustChange(adminB, [{ op: 'type.add', name: 'custom_tmp', label: text('Temporary'), labelSingular: text('Temporary') }])
    expect((await adminB.post('/api/cms/custom_tmp', { title: 'Held' })).status).toBe(201)
    const before = await targetState()
    const r = await asTarget(t.b, tokenB, ['--yes'])
    expect(r.stop, r.out).not.toBeNull()
    expect(r.stop!.code).toBe(1)
    expect(r.stop!.message).toContain('has content types of its own (custom_tmp)')
    expect(r.stop!.message).toContain('tinyzoo backup and tinyzoo restore')
    expect(r.stop!.message).toContain('Nothing was changed')
    expect(await targetState()).toBe(before)
  }, 60_000)

  it('refuses a pull from a site whose custom type is only removed (it still holds content), and after deleting it for good pulls as before', async () => {
    await mustChange(adminB, [{ op: 'type.remove', type: 'custom_tmp' }])
    const hidden = await asTarget(t.b, tokenB, ['--yes'])
    expect(hidden.stop?.message ?? hidden.out).toContain('custom_tmp')
    await purge(adminB, { types: ['custom_tmp'] })
    expect((await model(adminB)).doc.types).toEqual([])
    const pulled = await asTarget(t.b, tokenB, ['--yes'])
    expect(pulled.stop?.message, pulled.out).toBeUndefined()
  }, 60_000)

  it('refuses a push into a site with custom types and no content yet, and leaves no file or row there', async () => {
    const filesBefore = filesUnder(t.a.uploadsDir)
    const entriesBefore = (await siteQuery(t.a, 'select (select count(*)::int from author) as authors, (select count(*)::int from cms_media) as media, (select count(*)::int from custom_course) as courses'))[0]
    const r = await asSource(t.a, tokenA, push, ['--yes'])
    expect(r.stop, r.out).not.toBeNull()
    expect(r.stop!.code).toBe(1)
    expect(r.stop!.message).toContain('has content types of its own (custom_course)')
    expect(r.stop!.message).toContain('Nothing was changed')
    expect((await siteQuery(t.a, 'select (select count(*)::int from author) as authors, (select count(*)::int from cms_media) as media, (select count(*)::int from custom_course) as courses'))[0]).toEqual(entriesBefore)
    // A pushed file travels before the archive: a refused push must not leave it in the site's storage.
    expect(filesUnder(t.a.uploadsDir), 'files the refused push left in the site\'s storage').toEqual(filesBefore)
    // The same refusal says so with --dry-run first? A dry run sends nothing at all.
    const dry = await asSource(t.a, tokenA, push, ['--dry-run'])
    expect(dry.stop, dry.out).toBeNull()
  }, 60_000)

  it('refuses a pull from a site with custom types and no content, writing nothing locally', async () => {
    const before = await targetState()
    const r = await asTarget(t.a, tokenA, ['--yes'])
    expect(r.stop, r.out).not.toBeNull()
    expect(r.stop!.message).toContain('has content types of its own (custom_course)')
    expect(await targetState()).toBe(before)
    // In a folder that has never seen a pull, the refusal leaves only the git-ignored folder: no backup, no record of a pull, no files.
    const fresh = folder('ctt-fresh-')
    const again = await run(pull, ['--yes'], { site: t.a, token: tokenA, db: target.url, dir: fresh, uploads: join(fresh, '.cms-uploads') })
    expect(again.stop?.message).toContain('has content types of its own')
    expect(readdirSync(fresh)).toEqual(['.tinyzoo'])
    expect(readdirSync(join(fresh, '.tinyzoo'))).toEqual(['.gitignore'])
    const dry = await asTarget(t.a, tokenA, ['--dry-run'])
    expect(dry.stop?.message).toContain('has content types of its own')
  })

  it('refuses to pull into a local database that has custom types of its own, before asking the site', async () => {
    const local = await scratchDatabase('cttlocal')
    scratch.push(local)
    const p = poolFor(local.url)
    await p.query('create table cms_model (version int primary key, doc jsonb not null, ops jsonb, user_id uuid, created_at timestamptz default now())')
    await p.query(`insert into cms_model (version, doc) values (1, $1)`, [JSON.stringify({ types: [{ name: 'custom_here', fields: [] }] })])
    const dir = folder('ctt-local-')
    const r = await run(pull, ['--yes'], { site: t.b, token: tokenB, db: local.url, dir, uploads: join(dir, '.cms-uploads') })
    expect(r.stop?.message).toContain('The site you import into has content types of its own (custom_here)')
    expect(existsSync(join(dir, '.tinyzoo'))).toBe(false)
    expect((await p.query('select count(*)::int as n from author')).rows[0].n).toBe(0)
  })
})

// ── tinyzoo export and tinyzoo import ───────────────────────────────────────────────────────

describe('tinyzoo export and import on a site with custom types', () => {
  it('both refuse in words, before writing the archive or touching the database', async () => {
    const dir = folder('ctt-export-')
    const archive = join(dir, 'site.tar.gz')
    const message = (n: string) => `has content types of its own (${n}), which tinyzoo`
    const storage = storageFromSettings({ driver: 'local' } as any, { dir: t.a.uploadsDir, cwd: dir })
    const exported = await exportContent({ reg, databaseUrl: t.a.databaseUrl, storage, file: archive }).catch((e) => e as Error)
    expect(exported).toBeInstanceOf(Error)
    expect((exported as Error).message).toContain(message('custom_course'))
    expect((exported as Error).message).toContain('tinyzoo backup and tinyzoo restore')
    expect((exported as Error).message).toContain('Nothing was changed')
    expect(existsSync(archive)).toBe(false)

    // The commands themselves (what the shell runs), with the site's database named on the line.
    await expect(runExport([archive, '--database-url', t.a.databaseUrl, '--no-media'], playgroundDir)).rejects.toThrow(message('custom_course'))
    expect(existsSync(archive)).toBe(false)

    // An archive of a site without custom types (B has none left) cannot be imported into A.
    const fromB = join(dir, 'b.tar.gz')
    await exportContent({ reg, databaseUrl: t.b.databaseUrl, media: false, storageIdentity: null, file: fromB })
    const authorsBefore = (await siteQuery(t.a, 'select count(*)::int n from author'))[0].n
    const imported = await importContent({ reg, databaseUrl: t.a.databaseUrl, storage, file: fromB, mode: 'merge' }).catch((e) => e as Error)
    expect(imported).toBeInstanceOf(Error)
    expect((imported as Error).message).toMatch(/^The site you import into has content types of its own \(custom_course\), which tinyzoo import does not carry\./)
    await expect(runImport([fromB, '--database-url', t.a.databaseUrl, '--merge', '--yes'], playgroundDir)).rejects.toThrow(/has content types of its own \(custom_course\)/)
    expect((await siteQuery(t.a, 'select count(*)::int n from author'))[0].n).toBe(authorsBefore)
    // B, whose types are gone, exports and imports as before.
    expect(existsSync(fromB)).toBe(true)
  }, 60_000)
})

// ── data of the content API, MCP and backup ─────────────────────────────────────────────────

const WORD = 'kometovnik'
const entries: Record<string, { id: string; slug: string }> = {}
let authorId: string
let mediaId: string
let recipe: { id: string; slug: string }

async function make(c: Client, type: string, body: Record<string, unknown>) {
  const res = await c.post(`/api/cms/${type}`, body)
  if (res.status !== 201) throw new Error(`make ${type} ${JSON.stringify(body).slice(0, 200)}: ${res.status} ${JSON.stringify(res.body)}`)
  return { id: res.body.row.id as string, slug: res.body.row.slug as string }
}

describe('the data', () => {
  it('has courses with every kind of field, a hidden field with values, a removed type, a picture, and a recipe on B', async () => {
    authorId = (await createAuthor(adminA, { name: 'Autor kurzu' })).id
    const up = await adminA.upload('/api/cms/_media', { name: 'cover.png', type: 'image/png', data: PNG_1x1 })
    expect(up.status, JSON.stringify(up.body)).toBe(201)
    mediaId = up.body.row?.id ?? up.body.id
    entries.python = await make(adminA, 'custom_course', { title: `Python ${WORD}`, slug: 'python', teacher: 'Ada', level: 'beginner', hours: 10, startsAt: '2026-09-01T10:00:00Z', cover: mediaId, author: authorId, secret: 'S-python', status: 'published' })
    entries.java = await make(adminA, 'custom_course', { title: 'Java', slug: 'java', teacher: 'Bob', level: 'advanced', hours: 40, startsAt: '2026-10-15T10:00:00Z', secret: 'S-java', status: 'published' })
    entries.rust = await make(adminA, 'custom_course', { title: 'Rust', slug: 'rust', teacher: 'Ada', level: 'advanced', hours: 25, startsAt: '2026-11-20T10:00:00Z', secret: 'S-rust', status: 'published' })
    entries.draft = await make(adminA, 'custom_course', { title: 'Koncept', slug: 'koncept', teacher: 'Cyril', level: 'beginner', hours: 5, secret: 'S-draft', status: 'draft' })
    // The secret field is hidden: the column and its values stay.
    await mustChange(adminA, [{ op: 'field.remove', type: 'custom_course', key: 'secret' }])
    // A removed type that holds content.
    await mustChange(adminA, [{ op: 'type.add', name: 'custom_old', label: text('Old things'), labelSingular: text('Old thing') }])
    await mustChange(adminA, [{ op: 'field.add', type: 'custom_old', field: textField('memo') }])
    entries.old = await make(adminA, 'custom_old', { title: 'Kept for later', memo: 'old memo' })
    await mustChange(adminA, [{ op: 'type.remove', type: 'custom_old' }])
    // B: a recipe.
    await mustChange(adminB, [{ op: 'type.add', name: 'custom_recipe', label: text('Recipes'), labelSingular: text('Recipe'), page: { prefix: 'recepty' }, publish: true }])
    await mustChange(adminB, [{ op: 'field.add', type: 'custom_recipe', field: { key: 'minutes', type: 'number', label: text('Minutes') } }])
    recipe = await make(adminB, 'custom_recipe', { title: 'Polévka', slug: 'polevka', minutes: 20, status: 'published' })
    expect((await siteQuery(t.a, `select secret from custom_course where slug = 'python'`))[0].secret).toBe('S-python')
  }, 60_000)
})

// ── the content API ─────────────────────────────────────────────────────────────────────────

describe('the content API', () => {
  const get = (site: { url: string }, path: string, headers: Record<string, string> = {}) => tenantGet(site.url, path, '', headers)
  const slugs = (body: any) => (body.items as any[]).map((i) => i.slug)

  it('lists the published courses and never a draft, with their fields, in the usual shape', async () => {
    const res = await get(t.a, '/api/content/custom_course?sort=title&dir=asc')
    expect(res.status).toBe(200)
    expect(slugs(res.body)).toEqual(['java', 'python', 'rust'])
    expect(res.body).toMatchObject({ total: 3, page: 1, limit: 20 })
    const python = res.body.items.find((i: any) => i.slug === 'python')
    expect(python).toMatchObject({ title: `Python ${WORD}`, teacher: 'Ada', level: 'beginner', hours: 10 })
    expect(new Date(python.startsAt).toISOString()).toBe('2026-09-01T10:00:00.000Z')
  })

  it('serves one course by its address, and a draft is a 404, also with ?preview and no sign-in', async () => {
    const one = await get(t.a, '/api/content/custom_course/python')
    expect(one.status).toBe(200)
    expect(one.body.item).toMatchObject({ slug: 'python', teacher: 'Ada' })
    expect((await get(t.a, '/api/content/custom_course/koncept')).status).toBe(404)
    expect((await get(t.a, '/api/content/custom_course/koncept?preview')).status).toBe(404)
    expect(slugs((await get(t.a, '/api/content/custom_course?preview')).body)).not.toContain('koncept')
    // A signed-in administrator sees it with ?preview, as for every type.
    const withPreview = await tenantGet(t.a.url, '/api/content/custom_course/koncept?preview', t.a.cookies.admin)
    expect(withPreview.status).toBe(200)
  })

  it('filters by a text, a choice and a relation, and by a date range', async () => {
    expect(slugs((await get(t.a, '/api/content/custom_course?teacher=Ada&sort=title&dir=asc')).body)).toEqual(['python', 'rust'])
    expect(slugs((await get(t.a, '/api/content/custom_course?level=advanced&sort=title&dir=asc')).body)).toEqual(['java', 'rust'])
    expect(slugs((await get(t.a, '/api/content/custom_course?teacher=Ada&level=advanced')).body)).toEqual(['rust'])
    expect(slugs((await get(t.a, `/api/content/custom_course?author=${authorId}`)).body)).toEqual(['python'])
    expect(slugs((await get(t.a, '/api/content/custom_course?startsAt.from=2026-10-01&startsAt.to=2026-10-31')).body)).toEqual(['java'])
    expect((await get(t.a, '/api/content/custom_course?startsAt.from=not-a-date')).status).toBe(400)
    expect(slugs((await get(t.a, `/api/content/custom_course?q=${WORD}`)).body)).toEqual(['python'])
  })

  it('sorts by a number, either way, and pages with a limit', async () => {
    expect(slugs((await get(t.a, '/api/content/custom_course?sort=hours&dir=asc')).body)).toEqual(['python', 'rust', 'java'])
    expect(slugs((await get(t.a, '/api/content/custom_course?sort=hours&dir=desc')).body)).toEqual(['java', 'rust', 'python'])
    const first = await get(t.a, '/api/content/custom_course?sort=hours&dir=asc&limit=1')
    const second = await get(t.a, '/api/content/custom_course?sort=hours&dir=asc&limit=1&page=2')
    expect([slugs(first.body), slugs(second.body)]).toEqual([['python'], ['rust']])
    expect(first.body).toMatchObject({ total: 3, limit: 1 })
    expect(slugs((await get(t.a, '/api/content/custom_course?sort=hours&dir=asc&limit=1&page=9')).body)).toEqual([])
  })

  it('never returns a hidden field, and cannot be made to filter or sort by it', async () => {
    const list = await get(t.a, '/api/content/custom_course')
    for (const item of list.body.items) expect(item, item.slug).not.toHaveProperty('secret')
    expect((await get(t.a, '/api/content/custom_course/python')).body.item).not.toHaveProperty('secret')
    // A filter on it is ignored (all three come back), and so is a sort by it (the default order).
    expect(slugs((await get(t.a, '/api/content/custom_course?secret=S-python')).body).sort()).toEqual(['java', 'python', 'rust'])
    expect(slugs((await get(t.a, '/api/content/custom_course?sort=secret&dir=asc')).body)).toEqual(slugs((await get(t.a, '/api/content/custom_course?sort=createdAt&dir=asc')).body))
    expect((await get(t.a, '/api/content/_search?q=S-python')).body.items).toEqual([])
  })

  it('does not serve a removed type, and knows nothing of another site\'s types', async () => {
    expect((await get(t.a, '/api/content/custom_old')).status).toBe(404)
    expect((await get(t.a, `/api/content/custom_old/${entries.old!.id}`)).status).toBe(404)
    expect((await get(t.a, '/api/content/custom_recipe')).status).toBe(404)
    expect((await get(t.a, '/api/content/custom_recipe/polevka')).status).toBe(404)
    expect((await get(t.b, '/api/content/custom_course')).status).toBe(404)
    expect((await get(t.b, '/api/content/custom_course/python')).status).toBe(404)
    expect((await get(t.b, '/api/content/custom_recipe/polevka')).body.item).toMatchObject({ title: 'Polévka', minutes: 20 })
    expect((await get(t.a, '/api/content/custom_nope')).status).toBe(404)
  })

  it('has /api/content/_types list the visible types with their visible fields, per site', async () => {
    const a = (await get(t.a, '/api/content/_types')).body
    expect(a.types.map((x: any) => x.name)).toEqual(['custom_course'])
    const course = a.types[0]
    expect(course).toMatchObject({ name: 'custom_course', label: text('Courses'), labelSingular: text('Course'), path: '/kurzy/:slug', prefix: 'kurzy', publish: true })
    expect(Object.keys(course).sort()).toEqual(['fields', 'label', 'labelSingular', 'name', 'order', 'page', 'path', 'prefix', 'publish', 'titleField'])
    const keys = course.fields.map((f: any) => f.key)
    expect(keys).toEqual(expect.arrayContaining(['teacher', 'level', 'hours', 'startsAt', 'cover', 'author']))
    expect(keys).not.toContain('secret')
    expect(course.fields.find((f: any) => f.key === 'level')).toMatchObject({ type: 'select', options: [{ value: 'beginner', label: text('Beginner') }, { value: 'advanced', label: text('Advanced') }] })
    expect(course.fields.find((f: any) => f.key === 'author')).toMatchObject({ type: 'relation', to: 'author' })
    const b = (await get(t.b, '/api/content/_types')).body
    expect(b.types.map((x: any) => x.name)).toEqual(['custom_recipe'])
    expect(JSON.stringify(b)).not.toContain('custom_course')
  })

  it('protects custom types with the site\'s content token, as it does the others, and the token is the site\'s own', async () => {
    const tokenOf = (id: string) => `content-token-of-${id}-0123456789abcdef`
    const rows = t.rows.map((r: any) => ({ ...r, config: { ...r.config, content: { token: tokenOf(r.id) } } }))
    await t.writeDirectory(rows)
    try {
      await until('the token to be asked for', () => get(t.a, '/api/content/custom_course'), (r) => r.status === 401)
      for (const [site, own, foreign, type, one] of [[t.a, tokenOf('site-a'), tokenOf('site-b'), 'custom_course', 'python'], [t.b, tokenOf('site-b'), tokenOf('site-a'), 'custom_recipe', 'polevka']] as const) {
        for (const path of [`/api/content/${type}`, `/api/content/${type}/${one}`, '/api/content/_types']) {
          expect((await get(site, path)).status, `${site.id} ${path} without a token`).toBe(401)
          expect((await get(site, path, { 'x-api-key': foreign })).status, `${site.id} ${path} with the other site's token`).toBe(401)
          expect((await get(site, path, { 'x-api-key': own })).status, `${site.id} ${path} with its own token`).toBe(200)
          expect((await get(site, path, { authorization: `Bearer ${own}` })).status, `${site.id} ${path} with its token as a bearer`).toBe(200)
        }
      }
      // A draft stays hidden from an ordinary reading even with the token; ?preview with the token shows it.
      expect((await get(t.a, '/api/content/custom_course/koncept', { 'x-api-key': tokenOf('site-a') })).status).toBe(404)
      expect((await get(t.a, '/api/content/custom_course/koncept?preview', { 'x-api-key': tokenOf('site-a') })).status).toBe(200)
      expect((await get(t.a, '/api/content/custom_course/koncept?preview', { 'x-api-key': tokenOf('site-b') })).status).toBe(401)
      expect(slugs((await get(t.a, '/api/content/custom_course', { 'x-api-key': tokenOf('site-a') })).body)).not.toContain('koncept')
    }
    finally {
      await t.writeDirectory(t.rows)
    }
    await until('the content API to be open again', () => get(t.a, '/api/content/custom_course'), (r) => r.status === 200)
    expect((await get(t.b, '/api/content/_types')).status).toBe(200)
  }, 60_000)
})

// ── the MCP server ──────────────────────────────────────────────────────────────────────────

const RIGHTS_ALL = { write: true, publish: true, delete: true, media: true, entities: null }
const mcpClients: McpClient[] = []
let ip = 0
async function connect(site: { url: string }, token: string) {
  const client = new McpClient({ name: 'tinyzoo-ctt', version: '1' })
  await client.connect(new StreamableHTTPClientTransport(new URL(`${site.url}/api/mcp`), { requestInit: { headers: { 'authorization': `Bearer ${token}`, 'x-forwarded-for': `198.19.40.${++ip}` } } }))
  mcpClients.push(client)
  return client
}
async function tool(client: McpClient, name: string, args: Record<string, unknown> = {}) {
  const res: any = await client.callTool({ name, arguments: args })
  const body = res.content?.[0]?.text ?? ''
  let parsed: any = body
  try { parsed = JSON.parse(body) }
  catch { /* an error message */ }
  return { error: !!res.isError, body: parsed, text: String(body) }
}

describe('the MCP tools', () => {
  let a: McpClient
  let b: McpClient
  const area = async (c: McpClient, name: string) => ((await tool(c, 'describe_site')).body.areas as any[]).find((x) => x.name === name)

  beforeAll(async () => {
    a = await connect(t.a, (await makeToken(adminA, RIGHTS_ALL, 'tools A')).value)
    b = await connect(t.b, (await makeToken(adminB, RIGHTS_ALL, 'tools B')).value)
  })

  it('describes a site and a custom type with its visible fields, and not a removed type, a hidden field or another site\'s type', async () => {
    const site = (await tool(a, 'describe_site')).body
    expect(site.areas.map((x: any) => x.name)).toEqual(expect.arrayContaining(['custom_course', 'post', 'author']))
    expect(site.areas.map((x: any) => x.name)).not.toContain('custom_old')
    expect(site.areas.map((x: any) => x.name)).not.toContain('custom_recipe')
    const course = site.areas.find((x: any) => x.name === 'custom_course')
    expect(course).toMatchObject({ kind: 'collection', publish: { field: 'status', published: 'published', draft: 'draft' } })
    expect(Object.keys(course.fields)).toEqual(expect.arrayContaining(['title', 'slug', 'teacher', 'level', 'hours', 'startsAt', 'cover', 'author']))
    expect(Object.keys(course.fields)).not.toContain('secret')
    expect(course.can).toEqual(expect.arrayContaining(['read', 'create', 'update', 'delete']))
    const shape = await tool(a, 'describe_collection', { name: 'custom_course' })
    expect(shape.error, shape.text).toBe(false)
    expect(Object.keys(shape.body.schema.properties)).toEqual(expect.arrayContaining(['title', 'teacher', 'level', 'hours']))
    expect(Object.keys(shape.body.schema.properties)).not.toContain('secret')
    expect(Object.keys(shape.body.fields)).not.toContain('secret')
    expect(JSON.stringify(shape.body.schema.properties.level)).toContain('advanced')
    for (const name of ['custom_old', 'custom_recipe', 'custom_nope']) expect((await tool(a, 'describe_collection', { name })).error, name).toBe(true)
    // B sees its own.
    expect(((await tool(b, 'describe_site')).body.areas as any[]).map((x) => x.name)).toEqual(expect.arrayContaining(['custom_recipe']))
    expect(await area(b, 'custom_course')).toBeUndefined()
  })

  it('lists, filters by state, searches, sorts and reads entries of a custom type, without the hidden field', async () => {
    const all = await tool(a, 'list_entries', { collection: 'custom_course', fields: 'all', sort: 'hours', dir: 'asc' })
    expect(all.error, all.text).toBe(false)
    expect(all.body.entries.map((e: any) => e.slug ?? e.title)).toEqual(expect.arrayContaining(['python', 'java', 'rust', 'koncept']))
    expect(all.body.total).toBe(4)
    expect(all.body.entries[0].hours).toBe(5)
    for (const e of all.body.entries) expect(e, e.slug).not.toHaveProperty('secret')
    const drafts = await tool(a, 'list_entries', { collection: 'custom_course', status: 'draft' })
    expect(drafts.body.entries.map((e: any) => e.id)).toEqual([entries.draft!.id])
    const found = await tool(a, 'list_entries', { collection: 'custom_course', q: WORD })
    expect(found.body.entries.map((e: any) => e.id)).toEqual([entries.python!.id])
    const got = await tool(a, 'get_entry', { collection: 'custom_course', id: entries.python!.id })
    expect(got.error, got.text).toBe(false)
    expect(got.body.entry).toMatchObject({ teacher: 'Ada', level: 'beginner', hours: 10 })
    expect(got.body.entry).not.toHaveProperty('secret')
    expect(JSON.stringify(got.body)).not.toContain('S-python')
    expect(JSON.stringify(all.body)).not.toContain('S-')
  })

  it('creates a draft, edits it, publishes, unpublishes and deletes it, and the website follows each step', async () => {
    const created = await tool(a, 'create_entry', { collection: 'custom_course', data: { title: 'Made by a tool', slug: 'tool-made', teacher: 'Tina', level: 'advanced', hours: 3 } })
    expect(created.error, created.text).toBe(false)
    expect(created.body.created.status).toBe('draft')
    const id = created.body.created.id
    expect((await tenantGet(t.a.url, '/api/content/custom_course/tool-made')).status).toBe(404)
    const updated = await tool(a, 'update_entry', { collection: 'custom_course', id, data: { teacher: 'Tina T.' } })
    expect(updated.error, updated.text).toBe(false)
    const published = await tool(a, 'publish_entry', { collection: 'custom_course', id })
    expect(published.body.published.status).toBe('published')
    const site = await tenantGet(t.a.url, '/api/content/custom_course/tool-made')
    expect(site.status).toBe(200)
    expect(site.body.item).toMatchObject({ teacher: 'Tina T.', level: 'advanced', hours: 3 })
    expect((await tool(a, 'unpublish_entry', { collection: 'custom_course', id })).body.unpublished.status).toBe('draft')
    expect((await tenantGet(t.a.url, '/api/content/custom_course/tool-made')).status).toBe(404)
    const direct = await tool(a, 'create_entry', { collection: 'custom_course', publish: true, data: { title: 'Straight up', slug: 'straight-up', teacher: 'Ula' } })
    expect(direct.body.created.status).toBe('published')
    expect((await tenantGet(t.a.url, '/api/content/custom_course/straight-up')).status).toBe(200)
    expect((await tool(a, 'delete_entry', { collection: 'custom_course', id })).error).toBe(false)
    expect((await tool(a, 'delete_entry', { collection: 'custom_course', id: direct.body.created.id })).error).toBe(false)
    expect((await tool(a, 'get_entry', { collection: 'custom_course', id })).error).toBe(true)
    expect((await siteQuery(t.a, 'select count(*)::int n from custom_course where id = $1', [id]))[0].n).toBe(0)
  })

  it('writes a relation and a picture by id, and refuses an id that is not there', async () => {
    const ok = await tool(a, 'create_entry', { collection: 'custom_course', data: { title: 'With links', slug: 'with-links', author: authorId, cover: mediaId } })
    expect(ok.error, ok.text).toBe(false)
    const row = (await siteQuery(t.a, 'select author_id, cover_id from custom_course where slug = $1', ['with-links']))[0]
    expect(row).toEqual({ author_id: authorId, cover_id: mediaId })
    const nowhere = '00000000-0000-4000-8000-000000000000'
    const bad = await tool(a, 'create_entry', { collection: 'custom_course', data: { title: 'Nowhere', slug: 'nowhere', author: nowhere } })
    expect(bad.error, bad.text).toBe(true)
    expect((await tool(a, 'delete_entry', { collection: 'custom_course', id: ok.body.created.id })).error).toBe(false)
  })

  it('finds a custom entry by a word in the search', async () => {
    const WORD_TOOL = 'quasarvortek'
    const made = await tool(a, 'create_entry', { collection: 'custom_course', publish: true, data: { title: `Searchable ${WORD_TOOL}`, slug: 'searchable', teacher: 'Sam' } })
    expect(made.error, made.text).toBe(false)
    const hits = await until('the search to find the course', async () => (await tool(a, 'search', { q: WORD_TOOL })).body?.results ?? [], (r: any[]) => r.some((x) => x.collection === 'custom_course'), 10_000)
    expect(hits.find((x: any) => x.collection === 'custom_course').id).toBe(made.body.created.id)
    // The hidden field's text is not searchable.
    expect(((await tool(a, 'search', { q: 'S-python' })).body.results as any[]).filter((x) => x.collection === 'custom_course')).toEqual([])
    expect((await tool(a, 'delete_entry', { collection: 'custom_course', id: made.body.created.id })).error).toBe(false)
  })

  it('does not expose or write a hidden field', async () => {
    const before = (await siteQuery(t.a, `select secret from custom_course where slug = 'java'`))[0].secret
    const update = await tool(a, 'update_entry', { collection: 'custom_course', id: entries.java!.id, data: { secret: 'CHANGED' } })
    // The tool says no (an unknown field) or writes nothing; the hidden column must not change either way.
    expect((await siteQuery(t.a, `select secret from custom_course where slug = 'java'`))[0].secret, `update_entry with the hidden field answered: ${update.text.slice(0, 200)}`).toBe(before)
    const create = await tool(a, 'create_entry', { collection: 'custom_course', data: { title: 'Sneaky', slug: 'sneaky', secret: 'SNEAK' } })
    if (!create.error) {
      expect((await siteQuery(t.a, `select secret from custom_course where slug = 'sneaky'`))[0].secret).toBeNull()
      await tool(a, 'delete_entry', { collection: 'custom_course', id: create.body.created.id })
    }
    // A name that is not a field is ignored by the admin's routes (200); a hidden field is treated the same way, never written.
    const unknown = await adminA.patch(`/api/cms/custom_course/${entries.java!.id}`, { nonsense: 'x' })
    const hiddenRoute = await adminA.patch(`/api/cms/custom_course/${entries.java!.id}`, { secret: 'CHANGED' })
    expect(hiddenRoute.status).toBe(unknown.status)
    expect((await siteQuery(t.a, `select secret from custom_course where slug = 'java'`))[0].secret).toBe(before)
  })

  it('answers an invalid value with a tool error, never a crash, and keeps serving', async () => {
    const bad: [string, Record<string, unknown>][] = [
      ['a choice that does not exist', { title: 'X', slug: 'bad-x', level: 'expert' }],
      ['a number that is text', { title: 'X', slug: 'bad-x', hours: 'many' }],
      ['a date that is not one', { title: 'X', slug: 'bad-x', startsAt: 'someday' }],
      ['a missing title', { slug: 'bad-x', teacher: 'No title' }],
      ['a title that is an object', { title: { nested: 1 }, slug: 'bad-x' }],
      ['a relation that is not an id', { title: 'X', slug: 'bad-x', author: 'not-an-id' }],
    ]
    // Without a slug nothing can be made: the controls below make sure the slug is not what refuses these.
    const control = await tool(a, 'create_entry', { collection: 'custom_course', data: { title: 'Control', slug: 'bad-x-control' } })
    expect(control.error, control.text).toBe(false)
    expect((await tool(a, 'delete_entry', { collection: 'custom_course', id: control.body.created.id })).error).toBe(false)
    for (const [what, data] of bad) {
      const res = await tool(a, 'create_entry', { collection: 'custom_course', data })
      expect(res.error, `${what}: ${res.text.slice(0, 200)}`).toBe(true)
      expect(res.text, what).not.toMatch(/internal|ECONN|TypeError|stack/i)
    }
    expect((await tool(a, 'update_entry', { collection: 'custom_course', id: entries.java!.id, data: { level: 'expert' } })).error).toBe(true)
    expect((await tool(a, 'get_entry', { collection: 'custom_course', id: 'not-a-uuid' })).error).toBe(true)
    expect((await tool(a, 'get_entry', { collection: 'custom_course', id: '00000000-0000-4000-8000-000000000000' })).error).toBe(true)
    expect((await tool(a, 'list_entries', { collection: 'custom_course', sort: 'secret' })).error, 'sorting by a hidden field is not a crash').toBe(false)
    expect((await tool(a, 'list_entries', { collection: 'custom_nope' })).error).toBe(true)
    expect((await tool(a, 'list_entries', { collection: 'custom_course' })).error).toBe(false)
    expect((await siteQuery(t.a, `select count(*)::int n from custom_course where title = 'X' or slug like 'bad-x%'`))[0].n).toBe(0)
  })

  it('picks up a change of structure with the next call of the same connection: a field, and a type', async () => {
    expect(Object.keys((await area(a, 'custom_course')).fields)).not.toContain('room')
    await mustChange(adminA, [{ op: 'field.add', type: 'custom_course', field: textField('room') }])
    expect(Object.keys((await area(a, 'custom_course')).fields)).toContain('room')
    const withRoom = await tool(a, 'create_entry', { collection: 'custom_course', data: { title: 'Room', slug: 'room-course', room: 'B12' } })
    expect(withRoom.error, withRoom.text).toBe(false)
    expect((await tool(a, 'get_entry', { collection: 'custom_course', id: withRoom.body.created.id })).body.entry.room).toBe('B12')
    expect(Object.keys((await tool(a, 'describe_collection', { name: 'custom_course' })).body.schema.properties)).toContain('room')
    // Hidden again: the tools no longer know it, and a write naming it is refused.
    await mustChange(adminA, [{ op: 'field.remove', type: 'custom_course', key: 'room' }])
    expect(Object.keys((await area(a, 'custom_course')).fields)).not.toContain('room')
    expect((await tool(a, 'get_entry', { collection: 'custom_course', id: withRoom.body.created.id })).body.entry).not.toHaveProperty('room')
    await tool(a, 'update_entry', { collection: 'custom_course', id: withRoom.body.created.id, data: { room: 'C1' } })
    await mustChange(adminA, [{ op: 'field.restore', type: 'custom_course', key: 'room' }])
    expect((await tool(a, 'get_entry', { collection: 'custom_course', id: withRoom.body.created.id })).body.entry.room, 'a write to the hidden field changed nothing').toBe('B12')
    expect((await tool(a, 'delete_entry', { collection: 'custom_course', id: withRoom.body.created.id })).error).toBe(false)
    // A type made and removed.
    await mustChange(adminA, [{ op: 'type.add', name: 'custom_hall', label: text('Halls'), labelSingular: text('Hall') }])
    expect(await area(a, 'custom_hall')).toMatchObject({ kind: 'collection' })
    const hall = await tool(a, 'create_entry', { collection: 'custom_hall', data: { title: 'Big hall' } })
    expect(hall.error, hall.text).toBe(false)
    expect((await tool(a, 'list_entries', { collection: 'custom_hall' })).body.total).toBe(1)
    await mustChange(adminA, [{ op: 'type.remove', type: 'custom_hall' }])
    expect(await area(a, 'custom_hall')).toBeUndefined()
    expect((await tool(a, 'list_entries', { collection: 'custom_hall' })).error).toBe(true)
    await purge(adminA, { types: ['custom_hall'] })
  }, 60_000)

  it('keeps a token to its site: A\'s token has none of B\'s types, and opens nothing on B', async () => {
    const recipeOnA = await tool(a, 'list_entries', { collection: 'custom_recipe' })
    expect(recipeOnA.error).toBe(true)
    expect((await tool(a, 'get_entry', { collection: 'custom_recipe', id: recipe.id })).error).toBe(true)
    expect((await tool(a, 'create_entry', { collection: 'custom_recipe', data: { title: 'Smuggled' } })).error).toBe(true)
    expect((await tool(b, 'list_entries', { collection: 'custom_course' })).error).toBe(true)
    expect((await tool(b, 'get_entry', { collection: 'custom_course', id: entries.python!.id })).error).toBe(true)
    const own = await tool(b, 'list_entries', { collection: 'custom_recipe' })
    expect(own.body.entries.map((e: any) => e.id)).toEqual([recipe.id])
    // The token of A on B's address.
    const tokenA = (await makeToken(adminA, RIGHTS_ALL, 'second token A')).value
    const onB = await fetch(`${t.b.url}/api/mcp`, { method: 'POST', headers: { 'authorization': `Bearer ${tokenA}`, 'content-type': 'application/json', 'accept': 'application/json, text/event-stream', 'x-forwarded-for': `198.19.41.${++ip}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }) })
    expect(onB.status).toBe(401)
    expect((await siteQuery(t.b, 'select count(*)::int n from cms_model'))[0].n).toBeGreaterThan(0)
    expect((await siteQuery(t.b, `select count(*)::int n from custom_recipe`))[0].n).toBe(1)
  })

  it('takes a token restricted to a custom type, only for types the site has', async () => {
    const res = await adminA.post('/api/cms/_auth/tokens', { name: 'wrong site', rights: { ...RIGHTS_ALL, entities: ['custom_recipe'] }, expiresInDays: null })
    expect(res.status, JSON.stringify(res.body)).toBe(422)
    const only = await connect(t.a, (await makeToken(adminA, { ...RIGHTS_ALL, entities: ['custom_course'] }, 'only courses')).value)
    expect(((await tool(only, 'describe_site')).body.areas as any[]).map((x) => x.name)).toEqual(['custom_course'])
    expect((await tool(only, 'list_entries', { collection: 'author' })).error).toBe(true)
    expect((await tool(only, 'list_entries', { collection: 'custom_course' })).error).toBe(false)
  })

  it('lets a read-only token read a custom type and refuses every write', async () => {
    const ro = await connect(t.a, (await makeToken(adminA, { write: false }, 'read only')).value)
    expect((await tool(ro, 'list_entries', { collection: 'custom_course' })).error).toBe(false)
    expect((await tool(ro, 'create_entry', { collection: 'custom_course', data: { title: 'No' } })).error).toBe(true)
    expect((await tool(ro, 'update_entry', { collection: 'custom_course', id: entries.java!.id, data: { teacher: 'No' } })).error).toBe(true)
    expect((await tool(ro, 'delete_entry', { collection: 'custom_course', id: entries.java!.id })).error).toBe(true)
    expect((await siteQuery(t.a, `select teacher from custom_course where slug = 'java'`))[0].teacher).toBe('Bob')
  })
})

// ── backup and restore ──────────────────────────────────────────────────────────────────────

// Needs pg_dump, pg_restore and psql (or TINYZOO_PG_DUMP / TINYZOO_PG_RESTORE / TINYZOO_PSQL pointing
// at them); skipped where they are missing, as test/api/backup.spec.ts.
const has = (cmd: string) => !spawnSync(cmd, ['--version']).error
const tools = has(process.env.TINYZOO_PG_DUMP || 'pg_dump') && has(process.env.TINYZOO_PG_RESTORE || 'pg_restore') && has(process.env.TINYZOO_PSQL || 'psql')
const skipBackup = !tools && process.env.TINYZOO_REQUIRE_PG_TOOLS !== '1'

describe.skipIf(skipBackup)('backup and restore of a site with custom types', () => {
  let restored: { url: string; drop: () => Promise<void> }
  let server: SpawnedServer
  let copy: Client
  let uploadsBack: string
  let before: { model: any; history: any[]; code: any[]; types: any; python: any; courseRows: any[]; columns: string[] }

  const local = (dir: string): StorageSettings => ({ driver: 'local', localDir: dir, s3: { endpoint: '', region: '', bucket: '', accessKeyId: '', secretAccessKey: '' } })
  const settings = (databaseUrl: string, dir: string): BackupSettings => ({ databaseUrl, storage: local(dir) })
  const rows = async (c: Client) => (await c.get('/api/cms/custom_course?limit=100&sort=title&dir=asc')).body.rows.map((r: any) => ({ id: r.id, title: r.title, teacher: r.teacher, level: r.level, hours: r.hours, status: r.status }))

  beforeAll(async () => {
    // A registration: the app's model file as the site holds it now.
    const file = (await adminA.get('/api/cms/_model/file')).body
    const reg = await adminA.put('/api/cms/_model/code/web', { file })
    expect(reg.status, JSON.stringify(reg.body)).toBe(200)
    const m = await model(adminA)
    before = {
      model: m,
      history: (await adminA.get('/api/cms/_model/history')).body,
      code: (await adminA.get('/api/cms/_model/code')).body.registrations,
      types: (await tenantGet(t.a.url, '/api/content/_types')).body,
      python: (await tenantGet(t.a.url, '/api/content/custom_course/python')).body,
      courseRows: await rows(adminA),
      columns: (await siteQuery(t.a, `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'custom_course' order by column_name`)).map((r) => r.column_name),
    }
  }, 60_000)

  afterAll(async () => {
    await adminA.delete('/api/cms/_model/code/web').catch(() => {})
    await server?.stop()
    await restored?.drop().catch(() => {})
  })

  it('backs a site up and restores it into a fresh database, which a server then serves as the same site', async () => {
    const dir = folder('ctt-backup-')
    const file = join(dir, 'site.tar')
    const manifest = await runBackup(settings(t.a.databaseUrl, t.a.uploadsDir), file, { log: () => {} })
    expect(manifest.media.map((x) => x.mime)).toContain('image/png')
    // A fresh database with nothing in it, not even the migrations.
    const base = new URL(testDatabaseUrl())
    const url = new URL(base)
    url.pathname = `/${base.pathname.replace(/^\//, '')}_cttrestored`
    const name = url.pathname.slice(1)
    const admin = new URL(url); admin.pathname = '/postgres'
    const run = async (sql: string) => { const c = new pg.Client({ connectionString: admin.toString() }); await c.connect(); try { await c.query(sql) } finally { await c.end() } }
    await run(`drop database if exists "${name}" with (force)`)
    await run(`create database "${name}"`)
    restored = { url: url.toString(), drop: () => run(`drop database if exists "${name}" with (force)`) }
    uploadsBack = join(dir, 'restored-uploads')
    await runRestore(settings(restored.url, uploadsBack), file, { yes: true }, { log: () => {} })
    expect(existsSync(join(uploadsBack, manifest.media[0]!.key))).toBe(true)

    server = await startServer(restored.url, { NUXT_CMS_CUSTOM_TYPES: 'on', NUXT_CMS_STORAGE_LOCAL_DIR: uploadsBack, CMS_TEST_MODEL_PURGE_EMPTY_MS: '600000', CMS_TEST_MODEL_DELETE_WAIT_MS: String(DELETE_WAIT_MS) })
    copy = new Client(server.baseURL)
    const login = await copy.post('/api/cms/_auth/login', { email: 'admin@test.local', password: TENANT_PASSWORD })
    expect(login.status, JSON.stringify(login.body)).toBe(200)
  }, 180_000)

  it('serves the same model: its version, its document with what is removed, its history and its registration', async () => {
    const m = await model(copy)
    expect(m.version).toBe(before.model.version)
    expect(m.doc).toEqual(before.model.doc)
    expect(m.problems).toEqual([])
    expect(m.entries).toEqual(before.model.entries)
    const history = (await copy.get('/api/cms/_model/history')).body
    expect(history.map((h: any) => ({ version: h.version, ops: h.ops }))).toEqual(before.history.map((h: any) => ({ version: h.version, ops: h.ops })))
    const code = (await copy.get('/api/cms/_model/code')).body.registrations
    expect(code.map((c: any) => ({ name: c.name, types: c.types, breaks: c.breaks, version: c.version }))).toEqual(before.code.map((c: any) => ({ name: c.name, types: c.types, breaks: c.breaks, version: c.version })))
    // Still held: a change that would take away what the registered file reads is refused.
    const refused = await change(copy, [{ op: 'field.remove', type: 'custom_course', key: 'teacher' }])
    expect(refused.status, JSON.stringify(refused.body)).toBe(409)
    expect(refused.body.data.code).toBe('breaks-code')
  })

  it('has the same tables, entries, content API, types and search', async () => {
    const columns = (await siteQuery({ databaseUrl: restored.url }, `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'custom_course' order by column_name`)).map((r) => r.column_name)
    expect(columns).toEqual(before.columns)
    expect(await rows(copy)).toEqual(before.courseRows)
    expect((await tenantGet(server.baseURL, '/api/content/custom_course/python')).body).toEqual(before.python)
    expect((await tenantGet(server.baseURL, '/api/content/_types')).body).toEqual(before.types)
    expect((await tenantGet(server.baseURL, '/api/content/custom_course/koncept')).status).toBe(404)
    expect((await tenantGet(server.baseURL, '/api/content/custom_course?secret=S-python')).body.items.length).toBe(3)
    const site = await until('the search to find the course', async () => (await tenantGet(server.baseURL, `/api/content/_search?q=${WORD}`)).body?.items ?? [], (items: any[]) => items.some((i) => i.entity === 'custom_course'), 10_000)
    expect(site.filter((i: any) => i.entity === 'custom_course').map((i: any) => i.path)).toEqual(['/kurzy/python'])
  })

  it('keeps the hidden field and the removed type with their values, restorable', async () => {
    const m = await model(copy)
    const secret = m.doc.types.find((x: any) => x.name === 'custom_course').fields.find((f: any) => f.key === 'secret')
    expect(secret.removedAt).toBeTruthy()
    expect(m.doc.types.find((x: any) => x.name === 'custom_old').removedAt).toBeTruthy()
    expect((await siteQuery({ databaseUrl: restored.url }, `select secret from custom_course where slug = 'python'`))[0].secret).toBe('S-python')
    expect((await tenantGet(server.baseURL, '/api/content/custom_old')).status).toBe(404)
    await mustChange(copy, [{ op: 'field.restore', type: 'custom_course', key: 'secret' }, { op: 'type.restore', type: 'custom_old' }])
    expect((await copy.get(`/api/cms/custom_course/${entries.python!.id}`)).body.row.secret).toBe('S-python')
    expect((await copy.get(`/api/cms/custom_old/${entries.old!.id}`)).body.row).toMatchObject({ title: 'Kept for later', memo: 'old memo' })
    // And the restored copy goes on as a site: a change of structure and an entry work.
    const before = (await model(copy)).version
    await mustChange(copy, [{ op: 'field.add', type: 'custom_course', field: textField('afterRestore') }])
    expect((await model(copy)).version).toBe(before + 1)
    const made = await copy.post('/api/cms/custom_course', { title: 'After restore', slug: 'after-restore', afterRestore: 'yes', status: 'published' })
    expect(made.status, JSON.stringify(made.body)).toBe(201)
    expect((await tenantGet(server.baseURL, '/api/content/custom_course/after-restore')).body.item.afterRestore).toBe('yes')
  })

  it('has the picture the course points at, row and file, and the relation to the author', async () => {
    const python = (await copy.get(`/api/cms/custom_course/${entries.python!.id}`)).body.row
    expect(python.author).toBe(authorId)
    const media = (await siteQuery({ databaseUrl: restored.url }, 'select id, key, mime, size, url from cms_media where id = $1', [mediaId]))[0]
    expect(media).toBeTruthy()
    expect(python.cover?.id ?? python.cover).toBe(mediaId)
    expect(readFileSync(join(uploadsBack, media.key)).length).toBe(media.size)
    const served = await fetch(new URL(media.url, server.baseURL))
    expect(served.status).toBe(200)
    expect(Buffer.from(await served.arrayBuffer()).equals(Buffer.from(PNG_1x1))).toBe(true)
  })

  it('left the source site as it was, and the restored server logged no error', async () => {
    expect((await model(adminA)).version).toBe(before.model.version)
    expect(await rows(adminA)).toEqual(before.courseRows)
    expectNoSiteErrors({ server })
  })
})
