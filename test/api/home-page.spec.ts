import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { anonymous, type Client, hooksMark, type ReceivedHook, signIn, testDb, truncateAll, waitForHooks } from '../helpers/api'

// The home page: the page whose address part is 'home' (designs load useCmsPage('home') for '/', and
// /home redirects there). Its address is '/' everywhere tinyzoo gives one (in English '/en', the
// prefix, whatever the English template says), and its address part and place stay as they are.
// The playground's pages are a tree, cs + en, the English template '/pages/:slug'.
const db = testDb()
let admin: Client
beforeAll(async () => {
  admin = await signIn('admin')
})
beforeEach(() => truncateAll(db))
afterAll(() => db.end())

const visitor = anonymous()

async function page(title: string, slug: string, parent: string | null = null) {
  const res = await admin.post('/api/cms/page', { title, slug, parent, status: 'published', sections: [] })
  if (res.status !== 201) throw new Error(`page ${slug}: ${res.status} ${JSON.stringify(res.body)}`)
  return res.body.row as { id: string; slug: string }
}
const translate = (id: string, json: Record<string, unknown>) => admin.request('PATCH', `/api/cms/page/${id}?locale=en`, { json })

describe('the home page\'s address', () => {
  it('is / (and /en) in the content API, the tree, the sitemap, the link picker and the search', async () => {
    const home = await page('Úvod', 'home')
    expect((await translate(home.id, { title: 'Welcome' })).status).toBe(200)
    await page('Kontakt', 'kontakt')

    const item = (await visitor.get('/api/content/page/home')).body.item
    expect(item).toMatchObject({ id: home.id, path: '/', paths: { cs: '/', en: '/en' } })
    expect((await visitor.get('/api/content/page/home?locale=en')).body.item).toMatchObject({ path: '/en' })

    const rows = (await admin.get('/api/cms/page/_tree')).body.rows
    expect(rows.find((r: any) => r.id === home.id).paths).toEqual({ cs: '/', en: '/en' })

    const sitemap = (await visitor.get('/api/content/_sitemap')).body.entries.map((e: any) => e.loc)
    expect(sitemap).toEqual(expect.arrayContaining(['/', '/en', '/kontakt']))
    expect(sitemap.filter((l: string) => l.includes('home'))).toEqual([])

    const links = (await admin.get('/api/cms/_links?q=home')).body.items
    expect(links.find((l: any) => l.id === home.id)).toMatchObject({ path: '/' })
    expect((await admin.get('/api/cms/_links?q=Welcome&locale=en')).body.items.find((l: any) => l.id === home.id)).toMatchObject({ path: '/en' })

    const found = (await visitor.get('/api/content/_search?q=Úvod')).body.items
    expect(found.find((i: any) => i.id === home.id)).toMatchObject({ path: '/' })
  })

  it('is what a change of the home page reports, so whatever keeps / is told it changed', async () => {
    const home = await page('Úvod', 'home')
    const mark = hooksMark()
    expect((await admin.patch(`/api/cms/page/${home.id}`, { title: 'Úvodní stránka' })).status).toBe(200)
    const ok = (h: ReceivedHook[]) => h.find((x) => x.path === '/ok' && x.json.type === 'entry.updated' && x.json.id === home.id)
    const change = ok(await waitForHooks(mark, (h) => !!ok(h)))!.json
    // Before, '/home': a cache or CDN purged by these addresses kept the old '/'.
    expect(change.paths).toEqual(['/'])
  })

  it('leaves the pages below it where the tree puts them (/home/…)', async () => {
    const home = await page('Úvod', 'home')
    const sub = await page('Novinky', 'novinky', home.id)
    expect((await visitor.get('/api/content/page/' + encodeURIComponent('home/novinky'))).body.item).toMatchObject({ id: sub.id, path: '/home/novinky' })
  })
})

describe('the home page\'s address part', () => {
  it('cannot be renamed: a clear 422, and a save that keeps it goes through', async () => {
    const home = await page('Úvod', 'home')
    const res = await admin.patch(`/api/cms/page/${home.id}`, { slug: 'uvod' })
    expect(res.status).toBe(422)
    expect(res.body.data[0]).toMatchObject({ code: 'home_address', path: ['slug'] })
    expect(res.body.data[0].message).toContain('home page')
    expect((await admin.patch(`/api/cms/page/${home.id}`, { slug: 'home', title: 'Domů' })).status).toBe(200)
    expect((await db.query('select slug, title from page where id = $1', [home.id])).rows[0]).toEqual({ slug: 'home', title: 'Domů' })
  })

  it('stays at the top of the tree, saved or moved', async () => {
    const home = await page('Úvod', 'home')
    const about = await page('O nás', 'o-nas')
    const save = await admin.patch(`/api/cms/page/${home.id}`, { parent: about.id })
    expect(save.status).toBe(422)
    expect(save.body.data[0]).toMatchObject({ code: 'home_address', path: ['parent'] })
    const move = await admin.post('/api/cms/page/_move', { id: home.id, parent: about.id })
    expect(move.status).toBe(422)
    expect(move.body.data[0]).toMatchObject({ code: 'home_address' })
    // Its place among the pages at the top can change.
    expect((await admin.post('/api/cms/page/_move', { id: home.id, parent: null, index: 1 })).status).toBe(200)
  })

  it('is home in English too: a translation may leave it empty or say home, nothing else', async () => {
    const home = await page('Úvod', 'home')
    const own = await translate(home.id, { title: 'Welcome', slug: 'welcome' })
    expect(own.status).toBe(422)
    expect(own.body.data[0]).toMatchObject({ code: 'home_address', path: ['slug'] })
    expect((await translate(home.id, { title: 'Welcome', slug: 'home' })).status).toBe(200)
    expect((await translate(home.id, { title: 'Welcome', slug: '' })).status).toBe(200)
  })

  it('is not taken by another page at the top, in any language; below another page it is just a name', async () => {
    const home = await page('Úvod', 'home')
    expect((await translate(home.id, { title: 'Welcome' })).status).toBe(200)
    const about = await page('O nás', 'o-nas')
    // Czech: the address '/' is the home page's (the tree's own check: taken).
    const second = await admin.post('/api/cms/page', { title: 'Druhý úvod', slug: 'home', parent: null, sections: [] })
    expect(second.status).toBe(409)
    expect(second.body.data[0]).toMatchObject({ code: 'unique', address: '/' })
    // English: another page named home would be at /en, the home page's English address (taken).
    const taken = await translate(about.id, { title: 'About', slug: 'home' })
    expect(taken.status).toBe(409)
    expect(taken.body.data[0]).toMatchObject({ code: 'unique', locale: 'en', address: '/en' })
    // Below another page, 'home' is an ordinary address part.
    const below = await admin.post('/api/cms/page', { title: 'Domov', slug: 'home', parent: about.id, status: 'published', sections: [] })
    expect(below.status).toBe(201)
    expect((await admin.patch(`/api/cms/page/${below.body.row.id}`, { slug: 'domov' })).status).toBe(200)
  })

  it('can be given to a page when the site has no home page yet', async () => {
    const start = await page('Začátek', 'zacatek')
    expect((await admin.patch(`/api/cms/page/${start.id}`, { slug: 'home' })).status).toBe(200)
    expect((await visitor.get('/api/content/page/home')).body.item).toMatchObject({ id: start.id, path: '/' })
  })
})
