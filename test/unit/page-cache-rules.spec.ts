import { describe, expect, it } from 'vitest'
import { pageCacheKey, pageCacheSiteHash, pageCacheSiteOfKey, pageCacheSkip, resolvePageCache, type PageCacheRequest } from '../../packages/cms/server/utils/cmsPageCacheRules'

// The page cache keeps what an anonymous visitor gets. Every rule here leans one way: a request
// that might be anything else (a cookie nobody knows, a query that may change the page) is not
// served from it. These are the rules as a table; test/api/tenants-page-cache.spec.ts runs them
// against a real server.

const request = (over: Partial<PageCacheRequest> & { cookie?: string; authorization?: string; headers?: PageCacheRequest['headers'] } = {}): PageCacheRequest => {
  const { cookie, authorization, headers, ...rest } = over
  return { method: 'GET', path: '/blog', query: '', headers: { host: 'site-a.test', ...(cookie ? { cookie } : {}), ...(authorization ? { authorization } : {}), ...headers }, ...rest }
}

describe('who is served from the page cache', () => {
  it('an anonymous GET or HEAD of a page', () => {
    expect(pageCacheSkip(request())).toBeNull()
    expect(pageCacheSkip(request({ method: 'HEAD' }))).toBeNull()
    expect(pageCacheSkip(request({ path: '/' }))).toBeNull()
    expect(pageCacheSkip(request({ path: '/blog/hello-world' }))).toBeNull()
    expect(pageCacheSkip(request({ path: '/en/about/' }))).toBeNull()
  })

  it.each([
    ['POST'], ['PUT'], ['PATCH'], ['DELETE'], ['OPTIONS'],
  ])('%s is never', (method) => {
    expect(pageCacheSkip(request({ method }))).toBe('method')
  })

  it.each([
    ['/admin'], ['/admin/'], ['/admin/content/post'], ['/ADMIN/login'],
    ['/api'], ['/api/'], ['/api/content/post'], ['/api/cms/_auth/me'],
    ['/_nuxt/entry.js'], ['/__nuxt_error'], ['/__nuxt_island/x.json'], ['/_ipx/w_300/a.png'], ['/_tz/x'],
    ['/.well-known/security.txt'], ['/about.md'],
  ])('the path %s is never', (path) => {
    expect(pageCacheSkip(request({ path }))).toBe('path')
  })

  it('a path that only starts like one of those is a page', () => {
    for (const path of ['/administration', '/apiary', '/adminer', '/blog/admin', '/nuxt', '/.wellknown']) expect(pageCacheSkip(request({ path })), path).toBeNull()
  })

  it('a request with an authorization header is never', () => {
    expect(pageCacheSkip(request({ authorization: 'Bearer abc' }))).toBe('authorization')
    expect(pageCacheSkip(request({ authorization: 'Basic abc' }))).toBe('authorization')
  })

  it('the request nuxt-ai-ready makes for a page\'s HTML is never', () => {
    expect(pageCacheSkip(request({ headers: { 'x-ai-ready-internal': '1' } }))).toBe('internal-request')
  })

  describe('cookies', () => {
    it('none, or only the ones no render reads', () => {
      for (const cookie of [
        '',
        'tz_consent=1.q8Kf2mZ0Ls9xWc4RbT7nYe.3.2026-11-19.analytics:1|marketing:0',
        '_ga=GA1.1.1; _ga_ABC123XYZ=GS1.1.2; _gid=GA1.1.3; _gcl_au=1.1.4; _fbp=fb.1.5; _fbc=fb.1.6',
        'tz_consent=1.x; _ga=GA1.1.1',
      ]) expect(pageCacheSkip(request({ cookie })), cookie).toBeNull()
    })

    it('any other cookie, the sign-in cookie and a design\'s own included, is never', () => {
      for (const cookie of [
        'nuxt-session=abc',
        '__Host-tinyzoo=abc',
        'look=dark',
        'unknown=1',
        // One unknown among harmless ones is enough.
        'tz_consent=1.x; look=dark',
        '_ga=GA1.1.1; session=1',
        // Close to a harmless name is not it.
        'tz_consent2=1', '_gax=1', '_ga2=1', 'x_ga=1', '_gclid=1', '_gcl=1', '_g=1',
      ]) expect(pageCacheSkip(request({ cookie })), cookie).toBe('cookie')
    })

    it('a cookie with no value, and spaces around the name, are read as a cookie', () => {
      expect(pageCacheSkip(request({ cookie: 'look' }))).toBe('cookie')
      expect(pageCacheSkip(request({ cookie: '_ga=1;  look=dark' }))).toBe('cookie')
      expect(pageCacheSkip(request({ cookie: ' _ga=1 ;tz_consent=1' }))).toBeNull()
    })
  })

  describe('the query', () => {
    it('none, an empty one, and tracking parameters only', () => {
      for (const query of [
        '', '&',
        'utm_source=news&utm_medium=mail&utm_campaign=x&utm_term=a&utm_content=b', 'UTM_SOURCE=x',
        'fbclid=abc', 'gclid=abc', 'gbraid=abc', 'wbraid=abc', 'msclkid=abc', 'mc_cid=a&mc_eid=b', '_ga=2.1', '_gl=1*abc', 'igshid=a', 'ttclid=a', 'yclid=a',
        'utm_source=x&fbclid=y&gclid=z', 'utm_source', 'utm_source=',
      ]) expect(pageCacheSkip(request({ query })), query).toBeNull()
    })

    it('anything else is never: a preview, the builder\'s frame, a page number, a search', () => {
      for (const query of ['preview', 'preview=1', 'embed=builder', 'page=2', 'q=cake', 'utm_source=x&page=2', 'page=2&utm_source=x', 'x=1', 'utmsource=x', 'fbclid2=1', 'ref=newsletter']) {
        expect(pageCacheSkip(request({ query })), query).toBe('query')
      }
    })

    it('an encoded name is read as the name it spells', () => {
      expect(pageCacheSkip(request({ query: 'utm%5Fsource=x' }))).toBeNull()
      expect(pageCacheSkip(request({ query: 'pa%67e=2' }))).toBe('query')
    })
  })

  it('names the first rule that holds', () => {
    expect(pageCacheSkip(request({ method: 'POST', path: '/admin', cookie: 'x=1', query: 'a=1' }))).toBe('method')
    expect(pageCacheSkip(request({ path: '/admin', cookie: 'x=1', query: 'a=1' }))).toBe('path')
  })
})

describe('the key of a page', () => {
  const key = (siteId: string, generation: number, req: Partial<PageCacheRequest> = {}) => pageCacheKey(siteId, generation, request(req))

  it('has only word characters (Nitro deletes every other one from a custom key)', () => {
    expect(key('site-a', 1)).toMatch(/^\w+$/)
    expect(key('a-site_with.odd/chars', 12345, { path: '/ä/ö?x', headers: { host: 'A:3000', 'x-forwarded-host': 'b.test, c.test' } })).toMatch(/^\w+$/)
  })

  it('differs between two sites asking the same path, and between two host names of one site', () => {
    const same = { path: '/blog', headers: { host: 'x.test' } }
    expect(key('site-a', 1, same)).not.toBe(key('site-b', 1, same))
    expect(key('site-a', 1, { path: '/blog', headers: { host: 'www.a.test' } })).not.toBe(key('site-a', 1, { path: '/blog', headers: { host: 'a.test' } }))
    expect(key('site-a', 1, { headers: { host: 'a.test', 'x-forwarded-host': 'b.test' } })).not.toBe(key('site-a', 1, { headers: { host: 'a.test' } }))
    expect(key('site-a', 1, { headers: { host: 'a.test', 'x-forwarded-proto': 'http' } })).not.toBe(key('site-a', 1, { headers: { host: 'a.test', 'x-forwarded-proto': 'https' } }))
    expect(key('site-a', 1, { path: '/blog' })).not.toBe(key('site-a', 1, { path: '/blog/' }))
    expect(key('site-a', 1, { path: '/blog' })).not.toBe(key('site-a', 1, { path: '/news' }))
  })

  it('is the same for the same request, and for a host spelled in another case', () => {
    expect(key('site-a', 3)).toBe(key('site-a', 3))
    expect(key('site-a', 3, { headers: { host: 'SITE-A.test' } })).toBe(key('site-a', 3))
  })

  it('does not hold the query: it is the path alone that is hashed (tracking parameters are all that gets this far)', () => {
    expect(key('site-a', 1, { query: 'utm_source=x' })).toBe(key('site-a', 1, { query: 'fbclid=y' }))
    expect(key('site-a', 1, { query: 'utm_source=x' })).toBe(key('site-a', 1))
  })

  it('changes when the site\'s generation moves on', () => {
    expect(key('site-a', 1)).not.toBe(key('site-a', 2))
  })

  it('names its site and generation, so the store can tell whose an entry is', () => {
    const k = key('site-a', 7)
    expect(k.startsWith(`t${pageCacheSiteHash('site-a')}g7k`)).toBe(true)
    // As the store sees it: a prefix of the storage's keys, and a suffix.
    expect(pageCacheSiteOfKey(`tinyzoo:pages:${k}.json`)).toBe(pageCacheSiteHash('site-a'))
    expect(pageCacheSiteOfKey(`tinyzoo:pages:${k}.json:HEAD`)).toBe(pageCacheSiteHash('site-a'))
    expect(pageCacheSiteOfKey('something:else')).toBeNull()
    expect(pageCacheSiteHash('site-a')).not.toBe(pageCacheSiteHash('site-b'))
    expect(pageCacheSiteHash('site-a')).toMatch(/^[0-9a-f]{12}$/)
  })
})

describe('whether the cache is on for a site, and how long it keeps a page fresh', () => {
  const on = (own: unknown, process: unknown, multi: boolean, defaultMaxAge = 10) => resolvePageCache({ own, process, multi, defaultMaxAge })

  it('unset: on in a shared app, off for a site alone', () => {
    expect(on('', '', true)).toEqual({ on: true, maxAge: 10 })
    expect(on(undefined, undefined, true).on).toBe(true)
    expect(on('', '', false).on).toBe(false)
    expect(on('auto', '', false).on).toBe(false)
  })

  it('on or true: also for a site alone', () => {
    for (const v of [true, 'true', 'on', 'ON', '1', ' yes ']) {
      expect(on(v, v, false).on, String(v)).toBe(true)
    }
  })

  it('off or false at the process: off for every site, whatever its row says', () => {
    for (const v of [false, 'false', 'off', 'OFF', '0', 'no']) {
      expect(on(v, v, true).on, String(v)).toBe(false)
      expect(on({ maxAge: 5 }, v, true).on, `${String(v)} with a row of its own`).toBe(false)
      expect(on(true, v, true).on).toBe(false)
    }
  })

  it('a site\'s row can take the site out, and can set its own time', () => {
    expect(on(false, '', true).on).toBe(false)
    expect(on(false, true, true).on).toBe(false)
    expect(on({ maxAge: 30 }, '', true)).toEqual({ on: true, maxAge: 30 })
    expect(on({ maxAge: 30 }, '', false)).toEqual({ on: true, maxAge: 30 })
    expect(on({}, '', true)).toEqual({ on: true, maxAge: 10 })
  })

  it('a time that is not a whole number of seconds from 1 to an hour is the default or the nearest', () => {
    expect(on({ maxAge: 0 }, '', true).maxAge).toBe(10)
    expect(on({ maxAge: -3 }, '', true).maxAge).toBe(10)
    expect(on({ maxAge: 'soon' }, '', true).maxAge).toBe(10)
    expect(on({ maxAge: 2.7 }, '', true).maxAge).toBe(2)
    expect(on({ maxAge: 99999 }, '', true).maxAge).toBe(3600)
    expect(on('', '', true, 20).maxAge).toBe(20)
    expect(on('', '', true, 0).maxAge).toBe(10)
  })
})
