// A short cache of the pages anonymous visitors ask for, per site, built on Nitro's own
// `defineCachedEventHandler` and storage (docs/enclosures-plan.md 10.19).
//
// Why: all the sites of a shared app share one Node event loop, and one page costs 150 to 180 ms
// of it. A flood of requests for one site's pages would slow every other site. A page kept for a
// few seconds costs one render per page per `maxAge`, however many visitors ask.
//
// How: module.ts puts a wrapper in place of Nuxt's page renderer (production builds). For a
// request that may be served from the cache (cmsPageCacheRules.ts says which), the wrapper asks
// Nitro's cached handler, which keeps the rendered page in the `tz-page-cache` storage (a memory
// store with caps, cmsPageCacheStore.ts) and with `swr` serves a kept page while one render
// refreshes it. Every other request goes to the renderer exactly as it did before.
//
// What a kept render sees: Nitro hands the renderer a request that carries only the headers named
// in `varies` (no cookies, no authorization). That is safe because only requests without any
// cookie a render could read get this far.
import { cmsIsMultiTenant, cmsProcessWide, cmsSettings, cmsSiteScoped, currentCmsSite, onCmsHostsMoved } from './cmsSite'
import { pageCacheKey, pageCacheSiteHash, pageCacheSkip, resolvePageCache, type PageCacheSkip } from './cmsPageCacheRules'
import { createPageCacheStore, type PageCacheStore } from './cmsPageCacheStore'
import { cmsPathWithoutBase } from './cmsMarkdownCopies'

/** The storage mount the cached pages live under. */
export const PAGE_CACHE_BASE = 'tz-page-cache'
/** The header that says how a page was served: `hit`, `miss` or `bypass`. */
export const PAGE_CACHE_HEADER = 'x-tinyzoo-cache'
/** Carries the page's own `cache-control` through the kept entry (Nitro replaces the real one with its `s-maxage`). */
const OWN_CACHE_CONTROL = 'x-tinyzoo-page-cache-control'
/** An entry older than this is dropped by the store, however it was used. */
const KEEP_MS = 10 * 60_000
/** The headers a render may need; everything else a request carries is not seen by a kept render. */
const VARIES = ['host', 'x-forwarded-host', 'x-forwarded-proto']

interface Counts { hits: number; misses: number; bypasses: number }

const shared = cmsProcessWide({
  /** Never reset: a generation, once handed out, is never handed out again (not even to a site loaded anew). */
  counter: 0,
  generations: new Map<string, number>(),
  counts: new Map<string, Counts>(),
  store: undefined as PageCacheStore | undefined,
  /** One cached handler per `maxAge`. */
  handlers: new Map<number, (event: any) => unknown>(),
}, 'the cache keeps pages of every site in one store, apart by the site in each key; its counters are the operator\'s')

// ── generations ────────────────────────────────────────────────────────────────

/** The current generation of a site: part of every key, so an entry of an older one is never asked for again. */
export function cmsPageCacheGeneration(siteId: string): number {
  let generation = shared.generations.get(siteId)
  if (generation === undefined) {
    generation = ++shared.counter
    shared.generations.set(siteId, generation)
  }
  return generation
}

/** The site's content changed (or the site was loaded anew): its kept pages are stale from now on. Called with no id, it is the current site's. */
export function cmsPageCacheBump(siteId?: string): void {
  const id = siteId ?? currentCmsSite()?.id
  if (!id) return
  shared.generations.set(id, ++shared.counter)
  // They can never be asked for again; their memory is free at once.
  shared.store?.dropSite(pageCacheSiteHash(id))
}

/** A site made anew starts on a generation no earlier instance had: read first by the wrapper, before the key is made. */
const siteInstance = cmsSiteScoped(() => {
  const site = currentCmsSite()
  if (site) cmsPageCacheBump(site.id)
  return true
})

// ── what the operator sees ─────────────────────────────────────────────────────

function countsOf(siteId: string): Counts {
  let counts = shared.counts.get(siteId)
  if (!counts) shared.counts.set(siteId, counts = { hits: 0, misses: 0, bypasses: 0 })
  return counts
}

/** Hits, misses, bypasses, kept pages and their bytes for one site, since the process started (kept pages: now). */
export function cmsPageCacheStats(siteId: string): { hits: number; misses: number; bypasses: number; entries: number; bytes: number } {
  const counts = countsOf(siteId)
  const kept = shared.store?.stats().bySite.get(pageCacheSiteHash(siteId))
  return { ...counts, entries: kept?.entries ?? 0, bytes: kept?.bytes ?? 0 }
}

// ── start-up: the store, the invalidation ──────────────────────────────────────

const number = (value: unknown, fallback: number): number => {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

/** Mount the store and watch for what makes pages stale (the Nitro plugin calls this once). */
export function cmsPageCacheSetup(nitroApp: any): void {
  const cms = (useRuntimeConfig().cms ?? {}) as Record<string, unknown>
  const mb = 1024 * 1024
  shared.store = createPageCacheStore({
    maxBytes: Math.floor(number(cms.pageCacheMb, 64) * mb),
    maxSiteBytes: Math.floor(number(cms.pageCacheSiteMb, 16) * mb),
    maxAgeMs: KEEP_MS,
  })
  useStorage().mount(PAGE_CACHE_BASE, shared.store.driver as any)

  // A host name that now belongs to another site: nothing kept under the old answer may be shown for it.
  onCmsHostsMoved(() => { for (const id of [...shared.generations.keys()]) cmsPageCacheBump(id) })

  // A write through the API that does not go through the content's changes (a replaced picture, the
  // site's settings, an import, `tinyzoo push`) can change a page too. The response may be sent before
  // the second hook runs, so the first one does it when it can.
  const base = String((useRuntimeConfig().app as { baseURL?: string } | undefined)?.baseURL || '/')
  const afterWrite = (event: any): void => {
    if (event.context?.cmsPageCacheBumped) return
    const method = String(event.method || 'GET').toUpperCase()
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return
    const path = cmsPathWithoutBase(String(event.path || '/'), base)
    // A sign-in or sign-out changes no page.
    if (!path.startsWith('/api/cms/') || path.startsWith('/api/cms/_auth/')) return
    if (Number(event.node?.res?.statusCode ?? 200) >= 400) return
    const id = event.context?.cmsSite ?? currentCmsSite()?.id
    if (!id) return
    event.context.cmsPageCacheBumped = true
    cmsPageCacheBump(String(id))
  }
  nitroApp.hooks.hook('beforeResponse', afterWrite)
  nitroApp.hooks.hook('afterResponse', afterWrite)
}

// ── the renderer ───────────────────────────────────────────────────────────────

/** The reason this request is not served from the cache, or what it is served with. */
function decide(event: any): { site: { id: string }; maxAge: number; path: string } | PageCacheSkip | 'site' | 'off' | 'route-rules' {
  const site = currentCmsSite()
  if (!site || (site.state !== 'active' && site.state !== 'read-only')) return 'site'
  const cms = (useRuntimeConfig().cms ?? {}) as Record<string, unknown>
  const setting = resolvePageCache({
    own: cmsSettings().pageCache,
    process: cms.pageCache,
    multi: cmsIsMultiTenant(),
    defaultMaxAge: number(cms.pageCacheMaxAge, 10),
  })
  if (!setting.on) return 'off'
  const url = String(event.path || '/')
  const path = cmsPathWithoutBase(url, (useRuntimeConfig().app as { baseURL?: string } | undefined)?.baseURL)
  const skip = pageCacheSkip({ method: String(event.method || 'GET'), path, query: url.split('#')[0]!.split('?').slice(1).join('?'), headers: event.node.req.headers })
  if (skip) return skip
  // A route rule `cache: false` lets one site take a path out of the cache.
  if ((getRouteRules(event) as { cache?: unknown }).cache === false) return 'route-rules'
  return { site, maxAge: setting.maxAge, path }
}

/**
 * Nuxt's page renderer, wrapped (module.ts puts this in its place in a production build).
 * `original` is the renderer itself.
 */
export function cmsPageCacheRenderer(original: (event: any) => unknown): (event: any) => unknown {
  // What Nitro keeps: the page as the renderer made it. Its own `cache-control` is carried in a header of
  // ours, because Nitro swaps the real one for `s-maxage=…` (which would tell a CDN in front to keep HTML).
  const render = async (event: any) => {
    const body = await original(event)
    const own = event.node.res.getHeader('cache-control')
    if (own !== undefined) event.node.res.setHeader(OWN_CACHE_CONTROL, String(own))
    // A page that is not text (a stream) cannot be kept as text: Nitro keeps nothing marked so.
    if (typeof body !== 'string') event.node.res.setHeader('cache-control', 'no-store')
    // Set when the render is done, so a kept page served while it is refreshed still counts as a hit.
    event.context.cmsPageCacheRendered = true
    return body
  }
  const cachedFor = (maxAge: number): ((event: any) => unknown) => {
    let handler = shared.handlers.get(maxAge)
    if (!handler) {
      handler = defineCachedEventHandler(render, {
        base: PAGE_CACHE_BASE,
        group: 'tinyzoo',
        name: 'pages',
        swr: true,
        maxAge,
        varies: VARIES,
        getKey: (event: any) => event.context.cmsPageCacheKey,
      }) as (event: any) => unknown
      shared.handlers.set(maxAge, handler)
    }
    return handler
  }

  return defineEventHandler(async (event) => {
    const decision = decide(event)
    if (typeof decision === 'string') {
      const site = currentCmsSite()
      if (site) countsOf(site.id).bypasses++
      setResponseHeader(event, PAGE_CACHE_HEADER, 'bypass')
      return original(event)
    }
    const { site, maxAge, path } = decision
    siteInstance()
    event.context.cmsPageCacheKey = pageCacheKey(site.id, cmsPageCacheGeneration(site.id), { path, headers: event.node.req.headers })
    event.context.cmsPageCacheRendered = false
    // While Nitro answers it writes its own `cache-control` (`public, max-age=…`, then the entry's
    // `s-maxage=…`). The page keeps the one its renderer set, or none: those writes are dropped here.
    const res = event.node.res as any
    res.setHeader = (name: string, value: unknown) => (String(name).toLowerCase() === 'cache-control' ? res : Object.getPrototypeOf(res).setHeader.call(res, name, value))
    let body: unknown
    try { body = await cachedFor(maxAge)(event) }
    catch (err) {
      // The renderer threw (Nuxt does for a page that is not found): it was rendered for this request, and nothing is kept of it.
      delete res.setHeader
      countsOf(site.id).misses++
      if (!res.headersSent) res.setHeader(PAGE_CACHE_HEADER, 'miss')
      throw err
    }
    finally { delete res.setHeader }
    // A 304: Nitro has answered already (no body, the headers it set are sent).
    if (res.headersSent || res.writableEnded) return body
    const rendered = event.context.cmsPageCacheRendered === true
    countsOf(site.id)[rendered ? 'misses' : 'hits']++
    res.setHeader(PAGE_CACHE_HEADER, rendered ? 'miss' : 'hit')
    const own = res.getHeader(OWN_CACHE_CONTROL)
    res.removeHeader(OWN_CACHE_CONTROL)
    if (own !== undefined) res.setHeader('cache-control', own)
    return body
  })
}
