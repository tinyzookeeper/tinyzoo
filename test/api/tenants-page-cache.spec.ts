import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import { createAuthor, createPost } from '../helpers/fixtures'
import { doc } from '../helpers/api'
import { expectNoSiteErrors, siteClient, siteQuery, startTenants, tenantGet, tenantPost, type Tenants, until } from '../helpers/tenants'

// The page cache of a shared app (docs/enclosures-plan.md 10.19): the pages anonymous visitors ask
// for are kept for a few seconds per site, with Nitro's own cache. What must hold is not the speed
// but the separation: a page is never shown to anyone it was not made for, and an edit shows at once.
//
// `x-tinyzoo-cache` says how a page was served: `hit` (kept), `miss` (rendered, and kept) or `bypass`.
const OPERATOR = 'operator-token-for-the-page-cache-spec'
let t: Tenants
let postId = ''
const HTML = { accept: 'text/html' }
const WORD = { a: 'alfacache', b: 'betacache' }

beforeAll(async () => {
  t = await startTenants('pagecache', { NUXT_CMS_TENANCY_OPERATOR_TOKEN: OPERATOR }, {
    async seed({ admin }) {
      const author = await createAuthor(admin, { name: 'Shared Author' })
      await createPost(admin, { author: author.id, title: 'Shared post', slug: 'shared-post', status: 'published', body: doc('Shared text') })
    },
  })
  for (const [site, word] of [[t.a, WORD.a], [t.b, WORD.b]] as const) {
    const admin = siteClient(site, 'admin')
    expect((await admin.put('/api/cms/_singleton/siteSettings', { siteName: `Site ${word}`, tagline: `Tagline ${word}` })).status).toBe(200)
  }
  postId = (await siteQuery(t.a, `select id from post where slug = 'shared-post'`))[0].id
  // Just after a start the scheduler reports the entries that went live meanwhile, and every report
  // makes a site's kept pages stale (as any change does). Wait until it has had its say: a page of
  // each site is kept twice in a row, a moment apart.
  for (const site of [t.a, t.b]) {
    await until(`${site.id}'s pages to be kept`, async () => {
      await page(site.url, '/kontakt')
      const first = cacheOf(await page(site.url, '/kontakt'))
      await new Promise((r) => setTimeout(r, 1500))
      return [first, cacheOf(await page(site.url, '/kontakt'))]
    }, (seen) => seen.every((x) => x === 'hit'), 30_000)
  }
}, 180_000)
afterAll(async () => {
  try { expectNoSiteErrors(t) }
  finally { await t?.stop() }
})

const page = (base: string, path: string, headers: Record<string, string> = {}, cookie = '') => tenantGet(base, path, cookie, { ...HTML, ...headers })
const cacheOf = (res: { headers: Headers }) => res.headers.get('x-tinyzoo-cache')

describe('the same path on two hosts', () => {
  it('answers each site\'s own page, on a miss and on a hit', async () => {
    const [a1, b1] = [await page(t.a.url, '/blog'), await page(t.b.url, '/blog')]
    expect([a1.status, b1.status]).toEqual([200, 200])
    expect(cacheOf(a1)).toBe('miss')
    expect(cacheOf(b1)).toBe('miss')
    expect(a1.text).toContain(`Site ${WORD.a}`)
    expect(a1.text).not.toContain(WORD.b)
    expect(b1.text).toContain(`Site ${WORD.b}`)
    expect(b1.text).not.toContain(WORD.a)
    // Again: kept, and still each its own.
    const [a2, b2] = [await page(t.a.url, '/blog'), await page(t.b.url, '/blog')]
    expect([cacheOf(a2), cacheOf(b2)]).toEqual(['hit', 'hit'])
    expect(a2.text).toBe(a1.text)
    expect(b2.text).toBe(b1.text)
    expect(a2.text).not.toContain(WORD.b)
    expect(b2.text).not.toContain(WORD.a)
  })

  it('a host name of the site that is not its own (an alias) is not served the other\'s page either', async () => {
    const alias = `http://www.site-a.localhost:${t.port}`
    await page(t.a.url, '/blog')
    const res = await page(alias, '/blog')
    // The alias is sent to the site's own address; it never gets a kept page of the main host.
    expect(res.status).toBe(308)
    expect(res.headers.get('location')).toBe(`${t.a.url}/blog`)
    expect(res.text).not.toContain('Tagline')
  })

  it('the visitor sees the page as it was before: its headers, no internal header, no s-maxage, an etag and a 304', async () => {
    await page(t.a.url, '/blog')
    const kept = await page(t.a.url, '/blog')
    expect(cacheOf(kept)).toBe('hit')
    expect(kept.headers.get('content-type')).toMatch(/text\/html/)
    expect(kept.headers.get('x-request-id')).toBeTruthy()
    expect([...(kept.headers as unknown as Map<string, string>).keys()].filter((h) => h.startsWith('x-tinyzoo') && h !== 'x-tinyzoo-cache')).toEqual([])
    expect(kept.headers.get('cache-control') ?? '').not.toMatch(/s-maxage|stale-while-revalidate|public/)
    const etag = kept.headers.get('etag')
    expect(etag).toBeTruthy()
    expect(kept.headers.get('last-modified')).toBeTruthy()
    const again = await page(t.a.url, '/blog', { 'if-none-match': etag! })
    expect(again.status).toBe(304)
    expect(again.text).toBe('')
    // The same page, just after the first render.
    expect((await page(t.a.url, '/blog', { 'if-none-match': 'W/"something-else"' })).status).toBe(200)
  })

  it('a HEAD request is answered too, and a tracking parameter does not make another page', async () => {
    await page(t.a.url, '/kontakt')
    const tracked = await page(t.a.url, '/kontakt?utm_source=news&fbclid=abc&gclid=1')
    expect(cacheOf(tracked)).toBe('hit')
    const head = await fetch(`${t.a.url}/kontakt`, { method: 'HEAD', headers: HTML })
    expect(head.status).toBe(200)
    expect(head.headers.get('x-tinyzoo-cache')).toMatch(/^(hit|miss)$/)
  })

  it('a consent cookie and a measuring cookie do not stop a page from being kept', async () => {
    await page(t.a.url, '/kontakt')
    const res = await page(t.a.url, '/kontakt', {}, 'tz_consent=1.q8Kf2mZ0Ls9xWc4RbT7nYe.3.2026-11-19.analytics:1|marketing:0; _ga=GA1.1.1; _ga_ABC=GS1.1.2; _fbp=fb.1.2')
    expect(cacheOf(res)).toBe('hit')
  })
})

describe('an edit shows at once', () => {
  it('a save through the admin API shows on the site\'s next request, and the other site\'s kept page stays', async () => {
    const path = '/blog/shared-post'
    await page(t.a.url, path)
    await page(t.b.url, path)
    expect(cacheOf(await page(t.a.url, path))).toBe('hit')
    expect(cacheOf(await page(t.b.url, path))).toBe('hit')

    const saved = await siteClient(t.a, 'admin').patch(`/api/cms/post/${postId}`, { title: 'Shared post edited on A' })
    expect(saved.status).toBe(200)
    // Straight away, not after the time a page stays fresh.
    const a = await page(t.a.url, path)
    expect(a.text).toContain('Shared post edited on A')
    expect(cacheOf(a)).toBe('miss')
    expect(cacheOf(await page(t.a.url, path))).toBe('hit')
    const b = await page(t.b.url, path)
    expect(cacheOf(b)).toBe('hit')
    expect(b.text).not.toContain('edited on A')
  })

  it('a write that does not go through the content (the site\'s settings) shows at once too', async () => {
    await page(t.b.url, '/blog')
    expect(cacheOf(await page(t.b.url, '/blog'))).toBe('hit')
    expect((await siteClient(t.b, 'admin').put('/api/cms/_singleton/siteSettings', { siteName: `Site ${WORD.b} renamed`, tagline: `Tagline ${WORD.b}` })).status).toBe(200)
    const res = await page(t.b.url, '/blog')
    expect(res.text).toContain(`Site ${WORD.b} renamed`)
    expect(cacheOf(res)).toBe('miss')
    // A's pages were not touched by it.
    expect(cacheOf(await page(t.a.url, '/blog'))).not.toBe('bypass')
  })
})

describe('what is not served from the cache', () => {
  it('goes to the renderer as before, and says bypass', async () => {
    await page(t.a.url, '/blog')
    const cases: [string, string, () => Promise<{ headers: Headers }>][] = [
      ['the session cookie', 'bypass', () => page(t.a.url, '/blog', {}, t.a.cookies.editor)],
      ['an unknown cookie', 'bypass', () => page(t.a.url, '/blog', {}, 'look=dark')],
      ['an unknown cookie among harmless ones', 'bypass', () => page(t.a.url, '/blog', {}, 'tz_consent=1.x; _ga=1.2; look=dark')],
      ['?preview', 'bypass', () => page(t.a.url, '/blog?preview=1')],
      ['another query', 'bypass', () => page(t.a.url, '/blog?page=2')],
      ['the builder\'s frame', 'bypass', () => page(t.a.url, '/blog?embed=builder')],
      ['the admin', 'bypass', () => page(t.a.url, '/admin/login')],
      ['an authorization header', 'bypass', () => page(t.a.url, '/blog', { authorization: 'Bearer nothing' })],
      ['nuxt-ai-ready asking for HTML', 'bypass', () => page(t.a.url, '/blog', { 'x-ai-ready-internal': '1' })],
      ['a POST', 'bypass', () => fetch(`${t.a.url}/blog`, { method: 'POST', headers: { ...HTML, origin: t.a.url, 'content-type': 'application/json' }, body: '{}' })],
    ]
    for (const [what, expected, run] of cases) expect((await run()).headers.get('x-tinyzoo-cache'), what).toBe(expected)
  })

  it('a signed-in editor\'s page is never kept, and an anonymous visitor never gets it', async () => {
    // The playground's home page says who is looking at it.
    const editor = await page(t.a.url, '/', {}, t.a.cookies.editor)
    expect(cacheOf(editor)).toBe('bypass')
    expect(editor.text).toContain('Open dashboard')
    const visitor = await page(t.a.url, '/')
    expect(visitor.text).toContain('Sign in')
    expect(visitor.text).not.toContain('Open dashboard')
    expect(cacheOf(visitor)).toBe('miss')
    // And the other way round: a kept page of visitors is not the editor's.
    expect(cacheOf(await page(t.a.url, '/'))).toBe('hit')
    const editorAgain = await page(t.a.url, '/', {}, t.a.cookies.editor)
    expect(cacheOf(editorAgain)).toBe('bypass')
    expect(editorAgain.text).toContain('Open dashboard')
    // The same on the other site, with A's session cookie (which opens nothing there).
    const other = await page(t.b.url, '/', {}, t.a.cookies.editor)
    expect(cacheOf(other)).toBe('bypass')
    expect(other.text).not.toContain('Open dashboard')
  })

  it('a page that sets a cookie is not kept, and the visitor still gets the cookie every time', async () => {
    const first = await page(t.a.url, '/set-cookie')
    const second = await page(t.a.url, '/set-cookie')
    expect(first.status).toBe(200)
    expect(first.headers.getSetCookie().join(';')).toContain('pg_seen=')
    expect(second.headers.getSetCookie().join(';')).toContain('pg_seen=')
    expect(cacheOf(second)).toBe('miss')
  })

  it('an error page is not kept', async () => {
    const first = await page(t.a.url, '/no-such-page-here')
    expect(first.status).toBe(404)
    expect(cacheOf(await page(t.a.url, '/no-such-page-here'))).toBe('miss')
  })
})

describe('turning it off', () => {
  it('a site\'s row with config.pageCache: false takes that site out, and only that site', async () => {
    const rows = t.rows.map((r) => (r.id === 'site-a' ? { ...r, config: { ...r.config, pageCache: false } } : r))
    await t.writeDirectory(rows)
    try {
      await until('site A to be served without the cache', () => page(t.a.url, '/blog'), (r) => cacheOf(r) === 'bypass')
      expect(cacheOf(await page(t.a.url, '/blog'))).toBe('bypass')
      await page(t.b.url, '/blog')
      expect(cacheOf(await page(t.b.url, '/blog'))).toBe('hit')
    }
    finally { await t.writeDirectory(t.rows) }
    // The row without it: kept again (and from a new site instance, so from a fresh page).
    await until('site A to be kept again', () => page(t.a.url, '/blog'), (r) => cacheOf(r) === 'hit' || cacheOf(r) === 'miss')
    expect(cacheOf(await page(t.a.url, '/blog'))).toBe('hit')
  })

  it('NUXT_CMS_PAGE_CACHE=off turns it off for every site', async () => {
    const off = await t.startInstance({ NUXT_CMS_PAGE_CACHE: 'off' })
    for (const host of ['site-a.localhost', 'site-b.localhost']) {
      const url = `http://${host}:${off.port}`
      for (let i = 0; i < 2; i++) {
        const res = await page(url, '/blog')
        expect(res.status).toBe(200)
        expect(cacheOf(res), `${host} ${i}`).toBe('bypass')
      }
    }
    // A row that asks for it does not turn it on again.
    await t.writeDirectory(t.rows.map((r) => ({ ...r, config: { ...r.config, pageCache: { maxAge: 30 } } })))
    try {
      await new Promise((r) => setTimeout(r, 1000))
      expect(cacheOf(await page(`http://site-a.localhost:${off.port}`, '/blog'))).toBe('bypass')
    }
    finally { await t.writeDirectory(t.rows) }
  })
})

describe('what the operator sees', () => {
  it('counts hits, misses and bypasses per site, with what is kept now', async () => {
    const before = await tenantGet(t.a.url, '/api/health/sites', '', { authorization: `Bearer ${OPERATOR}` })
    expect(before.status).toBe(200)
    const row = (body: any, id: string) => body.sites.find((s: any) => s.id === id).pageCache
    expect(Object.keys(row(before.body, 'site-a')).sort()).toEqual(['bypasses', 'bytes', 'entries', 'hits', 'misses'])
    await page(t.b.url, '/kontakt')
    await page(t.b.url, '/kontakt')
    await page(t.b.url, '/kontakt', {}, 'look=dark')
    const after = await tenantGet(t.a.url, '/api/health/sites', '', { authorization: `Bearer ${OPERATOR}` })
    const [x, y] = [row(before.body, 'site-b'), row(after.body, 'site-b')]
    expect(y.hits + y.misses).toBeGreaterThanOrEqual(x.hits + x.misses + 2)
    expect(y.hits).toBeGreaterThan(x.hits)
    expect(y.bypasses).toBe(x.bypasses + 1)
    expect(y.entries).toBeGreaterThan(0)
    expect(y.bytes).toBeGreaterThan(1000)
  })
})

describe('a site alone', () => {
  it('has no page cache unless it asks for it', async () => {
    const base = inject('baseURL')
    for (let i = 0; i < 2; i++) {
      const res = await page(base, '/blog')
      expect(res.status).toBe(200)
      expect(cacheOf(res)).toBe('bypass')
    }
    // (A POST, to be sure that nothing in single mode changed for writes.)
    expect((await tenantPost(base, '/api/cms/_auth/login', { email: 'nobody@test.local', password: 'wrong password here' })).status).toBe(401)
  })
})
