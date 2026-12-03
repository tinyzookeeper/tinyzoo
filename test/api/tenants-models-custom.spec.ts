import pg from 'pg'
import { Client as McpClient, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Client, PNG_1x1 } from '../helpers/api'
import { expectNoSiteErrors, siteClient, siteQuery, startTenants, type Tenants, type TenantSite, tenantGet, until } from '../helpers/tenants'

// Two sites in one process whose content MODELS differ (A: the playground's own, B: `shop`) and
// that both switch their own content types on (docs/custom-types-plan.md). Both make a type
// called "Courses" (`custom_course`) with different fields and different entries, next to the
// code-first types of their own model. A's design offers the generic blocks, so its courses have
// pages (`/kurzy/…`); B's design (`shop`) does not draw a custom type's pages, so B's courses have
// none (designShowsCustomPages).
//
// What is proven: each site's graph, menu, generated types and API descriptions hold its own
// design's types plus its own custom types and nothing of the other site's; a custom type may
// take the label of a type the other model has, and a page address only the other model uses;
// the address the site's own design uses is refused; a design without the generic blocks makes
// types without pages; every route, search, sitemap, the
// Markdown copies, the MCP server, the media and the databases keep two types of the same name
// apart; and a change on one site leaves the other's instance as it was.
let t: Tenants
let adminA: Client
let adminB: Client
const OPERATOR = 'operator-token-of-the-custom-models-suite'

/** Words that are in one site's content only. */
const WORD = { a: 'kometovnik', b: 'zeppelinova' }
const UUID_NOWHERE = '00000000-0000-4000-8000-000000000000'

const text = (label: string) => ({ en: label })
const get = (site: { url: string }, path: string) => tenantGet(site.url, path)
const graph = async (c: Client) => (await c.get('/api/cms/_graph')).body as any[]
const namesOf = (g: any[]) => g.map((e) => e.name as string).sort()
const customOf = (names: string[]) => names.filter((n) => n.startsWith('custom_'))

async function model(c: Client): Promise<any> {
  const res = await c.get('/api/cms/_model')
  if (res.status !== 200) throw new Error(`GET /api/cms/_model: ${res.status} ${JSON.stringify(res.body)}`)
  return res.body
}

async function change(c: Client, ops: unknown[], extra: Record<string, unknown> = {}) {
  for (let round = 0; ; round++) {
    const m = await model(c)
    const res = await c.post('/api/cms/_model', { baseVersion: m.version, ops, ...extra })
    if (res.status === 409 && res.body?.data?.code === 'stale-version' && round < 4) continue
    return res
  }
}
async function mustChange(c: Client, ops: unknown[]) {
  const res = await change(c, ops)
  if (res.status !== 200) throw new Error(`change ${JSON.stringify(ops).slice(0, 300)}: ${res.status} ${JSON.stringify(res.body)}`)
  return res.body
}
const codeOf = (res: { body: any }) => res.body?.data?.code as string | undefined

async function seen(id: string): Promise<{ id: string; loaded: boolean; loads: number; model: { version: number; types: number } | null }> {
  const res = await tenantGet(t.ipUrl, '/api/health/sites', '', { authorization: `Bearer ${OPERATOR}` })
  if (res.status !== 200) throw new Error(`/api/health/sites: ${res.status} ${res.text}`)
  return res.body.sites.find((s: any) => s.id === id)
}

/** Each site's design collections (the code-first ones), as the graph names them without any custom type. */
const DESIGN = {
  a: ['analytics_settings', 'author', 'consent_settings', 'contactForm', 'events', 'formSettings', 'navigation', 'page', 'post', 'redirect', 'siteSettings', 'tag'],
  b: ['analytics_settings', 'category', 'consent_settings', 'events', 'formSettings', 'orderForm', 'post', 'product', 'tag'],
}

// What each site's "Courses" holds. The field keys are the markers of the other site's data.
const A_ONLY_FIELDS = ['teacher', 'level']
const B_ONLY_FIELDS = ['room', 'price']
let courseA: { id: string; slug: string }
let draftA: { id: string; slug: string }
let courseB: { id: string; slug: string }
let mediaA: { id: string; key: string; url: string }

beforeAll(async () => {
  t = await startTenants('ctmodels', { NUXT_CMS_CUSTOM_TYPES: 'on', NUXT_CMS_TENANCY_OPERATOR_TOKEN: OPERATOR }, { models: { b: 'shop' } })
  adminA = siteClient(t.a, 'admin')
  adminB = siteClient(t.b, 'admin')

  // Same name, different fields; pages only where the design draws them (A).
  await mustChange(adminA, [{ op: 'type.add', name: 'custom_course', label: text('Courses'), labelSingular: text('Course'), page: { prefix: 'kurzy' }, publish: true }])
  await mustChange(adminA, [
    { op: 'field.add', type: 'custom_course', field: { key: 'level', type: 'text', label: text('Level') } },
    { op: 'field.add', type: 'custom_course', field: { key: 'teacher', type: 'text', label: text('Teacher') } },
    { op: 'field.add', type: 'custom_course', field: { key: 'cover', type: 'media', label: text('Cover') } },
  ])
  await mustChange(adminB, [{ op: 'type.add', name: 'custom_course', label: text('Courses'), labelSingular: text('Course'), publish: true }])
  await mustChange(adminB, [
    { op: 'field.add', type: 'custom_course', field: { key: 'room', type: 'text', label: text('Room') } },
    { op: 'field.add', type: 'custom_course', field: { key: 'price', type: 'number', label: text('Price') } },
  ])

  // A picture of A's, referenced by A's course.
  const up = await adminA.upload('/api/cms/_media', { name: 'cover-a.png', type: 'image/png', data: PNG_1x1 })
  if (up.status !== 201) throw new Error(`upload on A: ${up.status} ${JSON.stringify(up.body)}`)
  mediaA = up.body

  // The same slug on both sites; made before the sitemap is asked for (it is cached for a while).
  const a = await adminA.post('/api/cms/custom_course', { title: `Kurz ${WORD.a}`, slug: 'python', teacher: 'Ada', level: 'beginner', cover: mediaA.id, status: 'published' })
  if (a.status !== 201) throw new Error(`course on A: ${a.status} ${JSON.stringify(a.body)}`)
  courseA = { id: a.body.row.id, slug: a.body.row.slug }
  const d = await adminA.post('/api/cms/custom_course', { title: `Koncept ${WORD.a}`, slug: 'koncept', teacher: 'Bob', status: 'draft' })
  if (d.status !== 201) throw new Error(`draft on A: ${d.status} ${JSON.stringify(d.body)}`)
  draftA = { id: d.body.row.id, slug: d.body.row.slug }
  const b = await adminB.post('/api/cms/custom_course', { title: `Kurs ${WORD.b}`, room: 'K2', price: 99, status: 'published' })
  if (b.status !== 201) throw new Error(`course on B: ${b.status} ${JSON.stringify(b.body)}`)
  courseB = { id: b.body.row.id, slug: b.body.row.slug }
}, 240_000)

const mcpClients: McpClient[] = []
let ip = 0
afterAll(async () => {
  await Promise.all(mcpClients.map((c) => c.close().catch(() => {})))
  try { expectNoSiteErrors(t) }
  finally { await t?.stop() }
})

describe('the premise', () => {
  it('both sites run their own model with a type called Courses of their own, and a route cannot tell them apart by name', async () => {
    expect(t.rows[1].model).toBe('shop')
    expect((await model(adminA)).doc.types.map((x: any) => x.name)).toEqual(['custom_course'])
    expect((await model(adminB)).doc.types.map((x: any) => x.name)).toEqual(['custom_course'])
    const keys = async (c: Client) => (await graph(c)).find((e) => e.name === 'custom_course').fields.map((f: any) => f.key as string)
    expect(await keys(adminA)).toEqual(expect.arrayContaining(['title', 'slug', 'status', ...A_ONLY_FIELDS, 'cover']))
    // B's courses have no pages, so no address field.
    expect(await keys(adminB)).toEqual(expect.arrayContaining(['title', 'status', ...B_ONLY_FIELDS]))
    expect(await keys(adminB)).not.toContain('slug')
    for (const k of B_ONLY_FIELDS) expect(await keys(adminA)).not.toContain(k)
    for (const k of A_ONLY_FIELDS) expect(await keys(adminB)).not.toContain(k)
  })
})

describe('custom types next to the design of each model', () => {
  it('the graph lists the site\'s own design collections plus its own custom types, and nothing of the other design', async () => {
    const a = namesOf(await graph(adminA))
    const b = namesOf(await graph(adminB))
    expect(a).toEqual([...DESIGN.a, 'custom_course'].sort())
    expect(b).toEqual([...DESIGN.b, 'custom_course'].sort())
    for (const n of ['product', 'category', 'orderForm']) expect(a, `A has ${n}`).not.toContain(n)
    for (const n of ['author', 'page', 'navigation', 'redirect', 'contactForm', 'siteSettings']) expect(b, `B has ${n}`).not.toContain(n)
  })

  it('the menu of each site holds its own collections and its own custom type, and the content-types row', async () => {
    const rows = (m: any): string[] => [...m.home, ...m.groups.flatMap((g: any) => g.items), ...m.settings]
    const a = rows((await adminA.get('/api/cms/_menu')).body)
    const b = rows((await adminB.get('/api/cms/_menu')).body)
    for (const [rowsOf, own, other] of [[a, ['author', 'page'], ['product', 'category']], [b, ['product', 'category'], ['author', 'page']]] as const) {
      expect(rowsOf).toContain('custom_course')
      expect(rowsOf).toContain('@model')
      for (const n of own) expect(rowsOf, n).toContain(n)
      for (const n of other) expect(rowsOf, n).not.toContain(n)
      expect(rowsOf.filter((k) => k === 'custom_course')).toHaveLength(1)
    }
  })

  it('the generated types name the site\'s own design types and its own Courses, with its own fields', async () => {
    const ta = (await get(t.a, '/api/content-types.ts')).text
    const tb = (await get(t.b, '/api/content-types.ts')).text
    const iface = (src: string) => /export interface CustomCourse \{[^]*?\n\}/.exec(src)?.[0] ?? ''
    expect(iface(ta)).toContain('teacher')
    expect(iface(ta)).not.toMatch(/room|price/)
    expect(iface(tb)).toContain('room')
    expect(iface(tb)).not.toMatch(/teacher|level/)
    for (const n of ['Author', 'Page', 'Navigation']) { expect(ta).toMatch(new RegExp(`\\b${n}\\b`)); expect(tb).not.toMatch(new RegExp(`\\b${n}\\b`)) }
    for (const n of ['Product', 'Category']) { expect(tb).toMatch(new RegExp(`\\b${n}\\b`)); expect(ta).not.toMatch(new RegExp(`\\b${n}\\b`)) }
    expect(ta).toMatch(/\n {2}custom_course: \{ item:/)
    expect(tb).toMatch(/\n {2}custom_course: \{ item:/)
  })

  it('the OpenAPI description holds the site\'s own design paths and its own Courses schema', async () => {
    const a = (await get(t.a, '/api/openapi.json')).body
    const b = (await get(t.b, '/api/openapi.json')).body
    for (const doc of [a, b]) {
      expect(Object.keys(doc.paths)).toEqual(expect.arrayContaining(['/api/content/custom_course', '/api/content/custom_course/{slug}']))
    }
    const schemaKeys = (doc: any, name: string) => Object.keys(doc.components.schemas[name].properties)
    expect(schemaKeys(a, 'CustomCourse')).toEqual(expect.arrayContaining(['teacher', 'level']))
    expect(schemaKeys(a, 'CustomCourse')).not.toEqual(expect.arrayContaining(['room']))
    expect(schemaKeys(b, 'CustomCourse')).toEqual(expect.arrayContaining(['room', 'price']))
    expect(schemaKeys(b, 'CustomCourse')).not.toEqual(expect.arrayContaining(['teacher']))
    const pa = Object.keys(a.paths).join(' ')
    const pb = Object.keys(b.paths).join(' ')
    expect(pa).toMatch(/\/api\/content\/author/)
    expect(pa).not.toMatch(/\/product|\/category/)
    expect(pb).toMatch(/\/api\/content\/product/)
    expect(pb).not.toMatch(/\/author|\/api\/content\/page|navigation/)
  })

  it('/api/content/_types lists the site\'s own custom types only (the design\'s are code-first and are not in it)', async () => {
    const typesOf = async (site: TenantSite) => (await get(site, '/api/content/_types')).body.types as any[]
    const a = await typesOf(t.a)
    const b = await typesOf(t.b)
    expect(a.map((x) => x.name)).toEqual(['custom_course'])
    expect(b.map((x) => x.name)).toEqual(['custom_course'])
    expect(a[0].fields.map((f: any) => f.key)).toEqual(expect.arrayContaining(A_ONLY_FIELDS))
    expect(b[0].fields.map((f: any) => f.key)).toEqual(expect.arrayContaining(B_ONLY_FIELDS))
    expect(JSON.stringify(a)).not.toMatch(/room|price/)
    expect(JSON.stringify(b)).not.toMatch(/teacher|level|cover/)
    expect(a[0].path).toBe('/kurzy/:slug')
    expect(b[0].path ?? null).toBeNull()
  })

  it('the design\'s own routes still work next to the custom type (a post of each model keeps its own shape)', async () => {
    expect((await adminA.get('/api/cms/author')).status).toBe(200)
    expect((await adminB.get('/api/cms/product')).status).toBe(200)
    expect((await get(t.a, '/api/content/author')).status).toBe(200)
    expect((await get(t.b, '/api/content/product')).status).toBe(200)
    expect((await get(t.a, '/api/content/product')).status).toBe(404)
    expect((await get(t.b, '/api/content/author')).status).toBe(404)
    const post = async (c: Client) => (await graph(c)).find((e) => e.name === 'post').fields.map((f: any) => f.key as string)
    expect(await post(adminA)).toContain('author')
    expect(await post(adminB)).toContain('summary')
  })
})

describe('the same name on both sites: every route answers with the site\'s own type', () => {
  it('lists, reads and exports the site\'s own Courses on the admin routes, and the other site\'s id is 404', async () => {
    const list = async (c: Client) => ((await c.get('/api/cms/custom_course')).body.rows ?? (await c.get('/api/cms/custom_course')).body.items ?? []) as any[]
    const rowsA = await list(adminA)
    const rowsB = await list(adminB)
    expect(rowsA.map((r) => r.id).sort()).toEqual([courseA.id, draftA.id].sort())
    expect(rowsB.map((r) => r.id)).toEqual([courseB.id])
    for (const r of rowsA) expect(r).not.toHaveProperty('room')
    for (const r of rowsB) expect(r).not.toHaveProperty('teacher')

    expect((await adminA.get(`/api/cms/custom_course/${courseA.id}`)).body.row).toMatchObject({ teacher: 'Ada', level: 'beginner' })
    expect((await adminB.get(`/api/cms/custom_course/${courseB.id}`)).body.row).toMatchObject({ room: 'K2', price: 99 })
    // An id of the other site is not an entry here, for reading, changing and deleting.
    expect((await adminB.get(`/api/cms/custom_course/${courseA.id}`)).status).toBe(404)
    expect((await adminB.patch(`/api/cms/custom_course/${courseA.id}`, { title: 'Hijack' })).status).toBe(404)
    expect((await adminB.delete(`/api/cms/custom_course/${courseA.id}`)).status).toBe(404)
    expect((await adminA.get(`/api/cms/custom_course/${courseB.id}`)).status).toBe(404)
    expect((await adminA.delete(`/api/cms/custom_course/${courseB.id}`)).status).toBe(404)
    expect((await siteQuery(t.a, 'select title from custom_course where id = $1', [courseA.id]))[0].title).toBe(`Kurz ${WORD.a}`)

    // Each route that lists or exports names nothing of the other site's fields or words.
    for (const [admin, other] of [[adminA, [...B_ONLY_FIELDS, WORD.b]], [adminB, [...A_ONLY_FIELDS, WORD.a]]] as const) {
      for (const path of ['/api/cms/custom_course', '/api/cms/custom_course/options', '/api/cms/custom_course/_export']) {
        const res = await admin.get(path)
        expect(res.status, path).toBe(200)
        const body = typeof res.body === 'string' ? res.body : JSON.stringify(res.body)
        for (const m of other) expect(body, `${path} names ${m}`).not.toContain(m)
      }
    }
  })

  it('the content API serves each site\'s own entries and shape under the same address, and a draft only to its admin', async () => {
    const a = await get(t.a, '/api/content/custom_course/python')
    // B's courses have no address (its design draws no pages): read by id. A's slug is nothing on B.
    expect((await get(t.b, '/api/content/custom_course/python')).status).toBe(404)
    const b = await get(t.b, `/api/content/custom_course/${courseB.id}`)
    expect(a.status).toBe(200)
    expect(b.status).toBe(200)
    expect(a.body.item).toMatchObject({ title: `Kurz ${WORD.a}`, teacher: 'Ada' })
    expect(a.body.item).not.toHaveProperty('room')
    expect(b.body.item).toMatchObject({ title: `Kurs ${WORD.b}`, room: 'K2', price: 99 })
    expect(b.body.item).not.toHaveProperty('teacher')
    expect((await get(t.a, '/api/content/custom_course')).body.items.map((i: any) => i.slug)).toEqual(['python'])
    expect((await get(t.b, '/api/content/custom_course')).body.items.map((i: any) => i.id)).toEqual([courseB.id])
    expect((await get(t.a, '/api/content/custom_course/koncept')).status).toBe(404)
    expect((await get(t.b, '/api/content/custom_course/koncept')).status).toBe(404)
    // An id of the other site, and a slug only the other site has.
    expect((await get(t.b, `/api/content/custom_course/${courseA.id}`)).status).toBe(404)
    expect((await get(t.a, `/api/content/custom_course/${courseB.id}`)).status).toBe(404)
    expect((await get(t.a, `/api/content/custom_course/${UUID_NOWHERE}`)).status).toBe(404)
    // The tree route.
    for (const site of [t.a, t.b]) expect((await get(site, '/api/content/_tree/custom_course')).status, site.id).toBeLessThan(500)
  })

  it('a session of A is refused by B, with the type A has and B has too', async () => {
    const asA = siteClient(t.b, { cookie: t.a.cookies.admin })
    for (const path of ['/api/cms/_graph', '/api/cms/custom_course', '/api/cms/_model', '/api/cms/_menu', '/api/cms/_search?q=python', '/api/cms/_media']) {
      expect((await asA.get(path)).status, `A's session on B ${path}`).toBe(401)
    }
    expect((await asA.post('/api/cms/custom_course', { title: 'x', slug: 'x' })).status).toBe(401)
    expect((await asA.post('/api/cms/_model', { baseVersion: 1, ops: [] })).status).toBe(401)
    const asB = siteClient(t.a, { cookie: t.b.cookies.admin })
    for (const path of ['/api/cms/_graph', '/api/cms/custom_course', '/api/cms/_model']) expect((await asB.get(path)).status, `B's session on A ${path}`).toBe(401)
    // The roles of the other site: an editor of A is no administrator of B's structure.
    expect((await siteClient(t.b, { cookie: t.a.cookies.editor }).get('/api/cms/custom_course')).status).toBe(401)
  })

  it('the admin search and the site search find each site\'s own course by its own word, never the other\'s, under the same type name', async () => {
    const own = async (site: TenantSite, admin: Client, word: string, id: string, path: string | null) => {
      if (path) {
        const found = await until(`${site.id} site search`, async () => (await get(site, `/api/content/_search?q=${word}`)).body?.items ?? [], (items: any[]) => items.some((i) => i.entity === 'custom_course'), 10_000)
        expect(found.filter((i: any) => i.entity === 'custom_course').map((i: any) => i.path)).toEqual([path])
      }
      const adm = await until(`${site.id} admin search`, async () => (await admin.get(`/api/cms/_search?q=${word}`)).body?.items ?? [], (items: any[]) => items.some((i) => i.entity === 'custom_course'), 10_000)
      expect(adm.filter((i: any) => i.entity === 'custom_course').map((i: any) => i.id)).toContain(id)
    }
    await own(t.a, adminA, WORD.a, courseA.id, '/kurzy/python')
    // B's design draws no page for a course: the admin finds it; the site search, which lists pages, does not.
    await own(t.b, adminB, WORD.b, courseB.id, null)
    expect((await get(t.b, `/api/content/_search?q=${WORD.b}`)).body.items.filter((i: any) => i.entity === 'custom_course')).toEqual([])
    expect((await get(t.a, `/api/content/_search?q=${WORD.b}`)).body.items).toEqual([])
    expect((await get(t.b, `/api/content/_search?q=${WORD.a}`)).body.items).toEqual([])
    expect((await adminA.get(`/api/cms/_search?q=${WORD.b}`)).body.items).toEqual([])
    expect((await adminB.get(`/api/cms/_search?q=${WORD.a}`)).body.items).toEqual([])
    expect((await get(t.a, `/api/content/_search?q=${WORD.b}&entity=custom_course`)).body.items).toEqual([])
    expect((await get(t.b, `/api/content/_search?q=${WORD.a}&entity=custom_course`)).body.items).toEqual([])
    // The admin sees A's draft, the site does not.
    expect((await adminA.get(`/api/cms/_search?q=${WORD.a}`)).body.items.map((i: any) => i.id)).toContain(draftA.id)
    expect((await get(t.a, `/api/content/_search?q=${WORD.a}`)).body.items.map((i: any) => i.id ?? i.slug)).not.toContain(draftA.id)
    // Each index holds its own course.
    const rows = async (site: TenantSite) => (await siteQuery(site, `select record_id from cms_search where entity = 'custom_course' order by record_id`)).map((r) => r.record_id as string)
    const idxA = await rows(t.a)
    const idxB = await rows(t.b)
    expect(idxA).toEqual(expect.arrayContaining([courseA.id]))
    expect(idxA).not.toContain(courseB.id)
    expect(idxB).toEqual([courseB.id])
  })

  it('the sitemap and the Markdown copies of one site name nothing of the other site\'s course', async () => {
    for (let round = 0; round < 2; round++) {
      const a = await get(t.a, '/sitemap.xml')
      const b = await get(t.b, '/sitemap.xml')
      expect(a.status).toBe(200)
      expect(b.status).toBe(200)
      const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!)
      expect(locs(a.text)).toContain(`${t.a.url}/kurzy/python`)
      // B's design draws no page for a course, so its sitemap lists none.
      expect(locs(b.text).filter((l) => l.includes('/kurzy/'))).toEqual([])
      expect(locs(a.text)).not.toContain(`${t.a.url}/kurzy/koncept`)
      for (const loc of locs(a.text)) expect(loc.startsWith(`${t.a.url}/`), loc).toBe(true)
      for (const loc of locs(b.text)) expect(loc.startsWith(`${t.b.url}/`), loc).toBe(true)
      expect(a.text).not.toContain(t.b.host)
      expect(b.text).not.toContain(t.a.host)
      // B (shop) has no pages of A's design.
      expect(a.text).not.toContain('/shop/')
    }
    const entries = async (site: TenantSite) => (await get(site, '/api/content/_sitemap')).body.entries.map((e: any) => e.loc as string)
    expect(await entries(t.a)).toContain('/kurzy/python')
    expect((await entries(t.b)).filter((l: string) => l.startsWith('/kurzy/'))).toEqual([])
    expect(await entries(t.a)).not.toContain('/kurzy/koncept')

    // The entry's page, its Markdown copy and /llms.txt, wherever the app serves them: the same
    // address answers on both sites, and no text of the other site's course is in either.
    for (const path of ['/kurzy/python', '/kurzy/python.md', '/llms.txt', '/llms-full.txt', '/index.md']) {
      const a = await tenantGet(t.a.url, path, '', { accept: 'text/markdown, text/html;q=0.9, */*;q=0.8' })
      const b = await tenantGet(t.b.url, path, '', { accept: 'text/markdown, text/html;q=0.9, */*;q=0.8' })
      expect(a.text, `A ${path}`).not.toMatch(new RegExp(WORD.b))
      expect(b.text, `B ${path}`).not.toMatch(new RegExp(WORD.a))
      expect(a.text, `A ${path}`).not.toContain(t.b.host)
      expect(b.text, `B ${path}`).not.toContain(t.a.host)
    }
  })

  it('has no cross-site entry in the generated types or descriptions even after the other site changes its type', async () => {
    const before = (await get(t.a, '/api/content-types.ts')).text
    await mustChange(adminB, [{ op: 'field.add', type: 'custom_course', field: { key: 'seats', type: 'number', label: text('Seats') } }])
    expect((await adminB.get('/api/cms/_graph')).status).toBe(200)
    expect((await get(t.b, '/api/content-types.ts')).text).toContain('seats')
    const after = (await get(t.a, '/api/content-types.ts')).text
    expect(after).toBe(before)
    expect(after).not.toContain('seats')
    expect(JSON.stringify((await get(t.a, '/api/openapi.json')).body)).not.toContain('seats')
  })
})

describe('MCP', () => {
  const READ = { write: false, publish: false, delete: false, media: false, entities: null }
  const mcpRequest = (site: { url: string }, token: string) => fetch(`${site.url}/api/mcp`, {
    method: 'POST',
    headers: { 'authorization': `Bearer ${token}`, 'content-type': 'application/json', 'accept': 'application/json, text/event-stream', 'x-forwarded-for': `198.19.30.${++ip}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
  })
  async function makeToken(site: TenantSite, name: string) {
    const res = await siteClient(site, 'editor').post('/api/cms/_auth/tokens', { name, rights: READ, expiresInDays: null })
    expect(res.status, JSON.stringify(res.body)).toBe(201)
    return res.body.value as string
  }
  async function connect(site: { url: string }, token: string) {
    const client = new McpClient({ name: 'tinyzoo-tenants', version: '1' })
    await client.connect(new StreamableHTTPClientTransport(new URL(`${site.url}/api/mcp`), { requestInit: { headers: { 'authorization': `Bearer ${token}`, 'x-forwarded-for': `198.19.31.${++ip}` } } }))
    mcpClients.push(client)
    return client
  }
  async function tool(client: McpClient, name: string, args: Record<string, unknown> = {}) {
    const res: any = await client.callTool({ name, arguments: args })
    const body = res.content?.[0]?.text ?? ''
    let json: any = body
    try { json = JSON.parse(body) } catch { /* an error message */ }
    return { error: !!res.isError, body: json, text: body as string }
  }

  it('a token of A is refused by B and the other way round, though both sites have a type of the same name', async () => {
    const a = await makeToken(t.a, 'Models A')
    const b = await makeToken(t.b, 'Models B')
    expect((await mcpRequest(t.a, a)).status).toBe(200)
    expect((await mcpRequest(t.b, b)).status).toBe(200)
    expect((await mcpRequest(t.b, a)).status).toBe(401)
    expect((await mcpRequest(t.a, b)).status).toBe(401)
  })

  it('reads the site\'s own Courses, with its own fields and entries, and an id of the other site is an error', async () => {
    const a = await connect(t.a, await makeToken(t.a, 'Reads A'))
    const b = await connect(t.b, await makeToken(t.b, 'Reads B'))
    const listA = await tool(a, 'list_entries', { collection: 'custom_course', fields: 'all' })
    const listB = await tool(b, 'list_entries', { collection: 'custom_course', fields: 'all' })
    expect(listA.error, listA.text).toBe(false)
    expect(listB.error, listB.text).toBe(false)
    expect(listA.text).toContain('Ada')
    expect(listA.text).not.toMatch(/room|K2|zeppelinova/)
    expect(listB.text).toContain('K2')
    expect(listB.text).not.toMatch(/teacher|Ada|kometovnik/)
    expect((await tool(a, 'get_entry', { collection: 'custom_course', id: courseB.id })).error).toBe(true)
    expect((await tool(b, 'get_entry', { collection: 'custom_course', id: courseA.id })).error).toBe(true)
    expect((await tool(a, 'get_entry', { collection: 'custom_course', id: courseA.id })).error).toBe(false)
    // The other model's type does not exist for the tool.
    expect((await tool(a, 'list_entries', { collection: 'product' })).error).toBe(true)
    expect((await tool(b, 'list_entries', { collection: 'author' })).error).toBe(true)
    // What the tools describe of the site is the site's own.
    const about = async (c: McpClient) => (await tool(c, 'describe_site')).text
    const aboutA = await about(a)
    const aboutB = await about(b)
    expect(aboutA).toContain('custom_course')
    expect(aboutB).toContain('custom_course')
    expect(aboutA).not.toMatch(/\bproduct\b|\broom\b/)
    expect(aboutB).not.toMatch(/\bauthor\b|\bteacher\b/)
  })
})

describe('media', () => {
  const status = async (site: TenantSite, path: string) => (await fetch(site.url + path)).status

  it('a picture uploaded on A and used by A\'s course is not reachable on B by key, by id or by size, and B\'s library does not list it', async () => {
    const row = (await adminA.get(`/api/cms/custom_course/${courseA.id}`)).body.row
    expect(JSON.stringify(row.cover)).toContain(mediaA.id)
    const raw = new URL(mediaA.url, 'http://x').pathname
    expect(await status(t.a, raw)).toBe(200)
    expect(await status(t.b, raw)).toBe(404)
    expect(await status(t.b, `/api/cms/_media/img/${mediaA.id}/480.webp`)).toBe(404)
    expect((await adminB.get(`/api/cms/_media/${mediaA.id}`)).status).toBe(404)
    expect((await adminB.get(`/api/cms/_media/${mediaA.id}/usage`)).status).toBe(404)
    expect(JSON.stringify((await adminB.get('/api/cms/_media')).body)).not.toContain(mediaA.id)
    // The usage of A's picture names A's course (the custom table is looked into); B's database has no such row.
    const usage = await adminA.get(`/api/cms/_media/${mediaA.id}/usage`)
    expect(usage.status).toBe(200)
    expect(JSON.stringify(usage.body)).toContain(courseA.id)
    expect(await siteQuery(t.b, 'select 1 from cms_media where id = $1', [mediaA.id])).toEqual([])
  })

  it('B cannot point its own Courses at A\'s picture id', async () => {
    const bad = await adminB.post('/api/cms/custom_course', { title: 'Cizí obrázek', room: 'X', status: 'draft', cover: mediaA.id })
    // `cover` is not a field of B's Courses: it is refused or ignored, and never stores A's id.
    if (bad.status === 201) expect(JSON.stringify(bad.body.row)).not.toContain(mediaA.id)
    else expect(bad.status).toBeGreaterThanOrEqual(400)
    const stored = await siteQuery(t.b, `select * from custom_course where title = 'Cizí obrázek'`)
    expect(JSON.stringify(stored)).not.toContain(mediaA.id)
    // And after B gets a picture field of its own, A's picture is not a file of B's.
    await mustChange(adminB, [{ op: 'field.add', type: 'custom_course', field: { key: 'cover', type: 'media', label: text('Cover') } }])
    const again = await adminB.post('/api/cms/custom_course', { title: 'Cizí obrázek 2', room: 'X', status: 'draft', cover: mediaA.id })
    expect(again.status, JSON.stringify(again.body)).toBeGreaterThanOrEqual(400)
    expect(again.status).toBeLessThan(500)
  })
})

describe('the databases', () => {
  const asRole = async (as: TenantSite, database: TenantSite) => {
    const url = new URL(as.databaseUrl)
    url.pathname = `/${database.database}`
    const c = new pg.Client({ connectionString: url.toString() })
    try { await c.connect() }
    finally { await c.end().catch(() => {}) }
  }

  it('each site\'s role owns its own custom_* tables, and the other role owns none', async () => {
    for (const [site, other] of [[t.a, t.b], [t.b, t.a]] as const) {
      const owners = await siteQuery(site, `select tablename, tableowner from pg_tables where schemaname = 'public' and tablename like 'custom\\_%'`)
      expect(owners.length).toBeGreaterThan(0)
      for (const r of owners) {
        expect(r.tableowner, `${r.tablename} on ${site.id}`).toBe(site.role)
        expect(r.tableowner).not.toBe(other.role)
      }
    }
  })

  it('site B\'s database role cannot connect to A\'s database, and A\'s not to B\'s', async () => {
    await expect(asRole(t.b, t.a)).rejects.toMatchObject({ code: '42501' })
    await expect(asRole(t.a, t.b)).rejects.toMatchObject({ code: '42501' })
    // Each opens its own (the check above is not a wrong password).
    await expect(asRole(t.a, t.a)).resolves.toBeUndefined()
    await expect(asRole(t.b, t.b)).resolves.toBeUndefined()
  })

  it('each database holds one custom_course of its own shape, and its own versions of the model', async () => {
    const columns = async (site: TenantSite) => (await siteQuery(site, `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'custom_course'`)).map((r) => r.column_name as string)
    const a = await columns(t.a)
    const b = await columns(t.b)
    expect(a).toEqual(expect.arrayContaining(['title', 'teacher', 'level']))
    expect(a).not.toContain('room')
    expect(b).toEqual(expect.arrayContaining(['title', 'room', 'price']))
    expect(b).not.toContain('teacher')
    const docs = async (site: TenantSite) => (await siteQuery(site, 'select doc from cms_model order by version')).map((r) => JSON.stringify(r.doc))
    for (const d of await docs(t.a)) expect(d).not.toMatch(/"room"|"price"/)
    for (const d of await docs(t.b)) expect(d).not.toMatch(/"teacher"|"level"/)
    // The design tables of each model are its own: B has no `author`, A no `product`.
    const tables = async (site: TenantSite) => (await siteQuery(site, `select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'`)).map((r) => r.table_name as string)
    expect(await tables(t.a)).not.toContain('product')
    expect(await tables(t.b)).not.toContain('author')
  })
})

describe('a change on one site leaves the other alone', () => {
  it('keeps B\'s instance when A changes its Courses (the shared message channel names the site), while A has a new one', async () => {
    expect((await get(t.b, '/api/content/custom_course')).status).toBe(200)
    expect((await get(t.a, '/api/content/custom_course')).status).toBe(200)
    const before = { a: await seen('site-a'), b: await seen('site-b') }
    expect(before.a.loaded).toBe(true)
    expect(before.b.loaded).toBe(true)

    await mustChange(adminA, [{ op: 'field.add', type: 'custom_course', field: { key: 'hours', type: 'number', label: text('Hours') } }])
    expect((await get(t.b, '/api/content/custom_course')).status).toBe(200)
    expect((await adminB.get('/api/cms/custom_course')).status).toBe(200)
    const mid = await seen('site-b')
    expect(mid.loads).toBe(before.b.loads)
    expect(mid.loaded).toBe(true)

    const keys = async (c: Client) => (await graph(c)).find((e) => e.name === 'custom_course').fields.map((f: any) => f.key as string)
    expect(await keys(adminA)).toContain('hours')
    const after = { a: await seen('site-a'), b: await seen('site-b') }
    expect(after.b.loads).toBe(before.b.loads)
    expect(after.a.loads).toBe(before.a.loads + 1)
    expect(after.b.model).toEqual(before.b.model)
    expect(after.a.model!.version).toBe(before.a.model!.version + 1)
    expect(await keys(adminB)).not.toContain('hours')
    // The other way: B changes, A keeps its instance.
    const a1 = await seen('site-a')
    await mustChange(adminB, [{ op: 'field.add', type: 'custom_course', field: { key: 'floor', type: 'number', label: text('Floor') } }])
    expect(await keys(adminB)).toContain('floor')
    const a2 = await seen('site-a')
    expect(a2.loads).toBe(a1.loads)
    expect(await keys(adminA)).not.toContain('floor')
  })
})

describe('names and page addresses next to the other model\'s design', () => {
  it('a type labelled like a code-first type of the OTHER model is allowed: its name carries the custom prefix, its table too', async () => {
    // A's design has no `category`, B's has: A may call a type "Category" (custom_category). Both models have `post`: a custom "Post" lives beside it.
    const a = await mustChange(adminA, [{ op: 'type.add', label: text('Category') }])
    expect(a.doc.types.map((x: any) => x.name)).toContain('custom_category')
    const b = await mustChange(adminB, [{ op: 'type.add', label: text('Post') }])
    expect(b.doc.types.map((x: any) => x.name)).toContain('custom_post')
    const tablesOf = async (site: TenantSite) => (await siteQuery(site, `select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'`)).map((r) => r.table_name as string)
    expect(await tablesOf(t.a)).toEqual(expect.arrayContaining(['custom_category', 'post']))
    expect(await tablesOf(t.b)).toEqual(expect.arrayContaining(['custom_post', 'post', 'category']))
    expect(await tablesOf(t.a)).not.toContain('custom_post')

    // Both sit next to the design's own type of the same word: the graph has both, each its own.
    const names = namesOf(await graph(adminB))
    expect(names).toEqual(expect.arrayContaining(['post', 'custom_post', 'category']))
    expect(names).not.toContain('custom_category')
    expect(namesOf(await graph(adminA))).toEqual(expect.arrayContaining(['custom_category', 'post']))
    const postFields = async (c: Client, n: string) => (await graph(c)).find((e) => e.name === n).fields.map((f: any) => f.key as string)
    expect(await postFields(adminB, 'post')).toContain('summary')
    expect(await postFields(adminB, 'custom_post')).not.toContain('summary')
    // The design's routes of the same word are untouched, and the custom one has its own.
    expect((await adminB.post('/api/cms/custom_post', { title: 'Vlastní příspěvek', slug: 'vlastni', status: 'draft' })).status).toBe(201)
    expect((await siteQuery(t.b, 'select count(*)::int n from custom_post'))[0].n).toBe(1)
    expect((await siteQuery(t.b, `select count(*)::int n from post where title = 'Vlastní příspěvek'`))[0].n).toBe(0)
    expect((await get(t.b, '/api/content/post')).status).toBe(200)
    expect((await get(t.b, '/api/content/custom_post')).status).toBe(200)
    // The type is not in the other site at all.
    expect((await adminA.get('/api/cms/custom_post')).status).toBe(404)
    expect((await adminB.get('/api/cms/custom_category')).status).toBe(404)
  })

  it('refuses a page address the site\'s OWN design uses, allows the one only the other model\'s design uses, and makes no pages where the design draws none', async () => {
    // A's design shows posts at /blog/:slug, B's shows products at /shop/:slug.
    const refusedA = await change(adminA, [{ op: 'type.add', label: text('Notes'), page: { prefix: 'blog' } }], { dryRun: true })
    expect(refusedA.status).toBe(422)
    expect(codeOf(refusedA)).toBe('prefix-taken')
    // B's design draws no page for an entry of a custom type: pages are refused there, whatever the address.
    for (const prefix of ['shop', 'blog']) {
      const refusedB = await change(adminB, [{ op: 'type.add', label: text('Notes'), page: { prefix } }], { dryRun: true })
      expect(refusedB.status).toBe(422)
      expect(codeOf(refusedB)).toBe('pages-not-shown')
    }
    // The structure editor tells the admin of each site whether pages are offered.
    expect((await adminA.get('/api/cms/_model')).body.pages).toBe(true)
    expect((await adminB.get('/api/cms/_model')).body.pages).toBe(false)
    // Nothing was made.
    expect((await model(adminA)).doc.types.map((x: any) => x.name)).not.toContain('custom_note')
    expect((await model(adminB)).doc.types.map((x: any) => x.name)).not.toContain('custom_note')

    // The other model's prefix is free here, for real: A may have /shop.
    const okA = await mustChange(adminA, [{ op: 'type.add', name: 'custom_shoppage', label: text('Shop pages'), page: { prefix: 'shop' }, publish: true }])
    expect(okA.doc.types.find((x: any) => x.name === 'custom_shoppage').page.prefix).toBe('shop')
    // And an address a site's OWN custom types use is still refused on that site.
    const again = await change(adminA, [{ op: 'type.add', label: text('More'), page: { prefix: 'kurzy' } }], { dryRun: true })
    expect(codeOf(again)).toBe('prefix-taken')

    // The pages work in their own site: the content route uses the site's own address, the other site knows nothing of them.
    const made = await adminA.post('/api/cms/custom_shoppage', { title: `Stránka ${WORD.a}`, slug: 'o-nas', status: 'published' })
    expect(made.status, JSON.stringify(made.body)).toBe(201)
    const types = (await get(t.a, '/api/content/_types')).body.types as any[]
    expect(types.find((x) => x.name === 'custom_shoppage').path).toBe('/shop/:slug')
    expect((await get(t.b, '/api/content/_types')).body.types.map((x: any) => x.name)).not.toContain('custom_shoppage')
    const locsB = [...(await get(t.b, '/sitemap.xml')).text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!)
    expect(locsB).not.toContain(`${t.b.url}/shop/o-nas`)
  })
})
