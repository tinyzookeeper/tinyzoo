// The page cache's rules, as plain functions of a request: who may be served from it, and the
// key an entry is kept under. No Nitro, no site state: server/utils/cmsPageCache.ts adds those
// and test/unit/page-cache-rules.spec.ts checks every rule here.
//
// The cache keeps the page an anonymous visitor gets, so every rule leans the same way: when in
// doubt the request is not served from it and goes to the renderer as it always did.
import { createHash } from 'node:crypto'
import { CONSENT_COOKIE } from '../../consent/core/cookie'

/** A request as the rules see it. `path` has no base URL; `query` is the raw text after `?` (no `?`). */
export interface PageCacheRequest {
  method: string
  path: string
  query: string
  headers: Record<string, string | string[] | undefined>
}

/** Why a request is not served from the cache (the first rule that holds). */
export type PageCacheSkip = 'method' | 'path' | 'authorization' | 'internal-request' | 'cookie' | 'query'

/** Addresses that are not the website's pages: the admin, the API and Nuxt's and the platform's own routes. */
const NEVER_CACHED_PATHS = /^\/(?:admin(?:\/|$)|api(?:\/|$)|_nuxt(?:\/|$)|__nuxt|_ipx(?:\/|$)|_tz(?:\/|$)|\.well-known(?:\/|$))|\.md$/i

/**
 * Cookies that no render of a page reads: tinyzoo's consent cookie (the banner and the analytics
 * tracker read it in the browser) and the ones advertising and measuring tools set. Any other
 * cookie (the sign-in cookie, a design's own, one nobody knows) may change what a page shows, so
 * a request that carries it is never served from the cache.
 */
const HARMLESS_COOKIES = new Set(['_ga', '_gid', '_fbp', '_fbc'])
const HARMLESS_COOKIE_PREFIXES = ['_ga_', '_gcl_']

/** Query parameters that only say where a visitor came from; a page is the same with or without them. */
const TRACKING_PARAMETERS = new Set(['fbclid', 'gclid', 'gbraid', 'wbraid', 'msclkid', 'mc_cid', 'mc_eid', '_ga', '_gl', 'igshid', 'ttclid', 'yclid'])
const TRACKING_PREFIXES = ['utm_']

function header(headers: PageCacheRequest['headers'], name: string): string {
  const value = headers[name]
  return Array.isArray(value) ? value.join(', ') : String(value ?? '')
}

/** The names of the cookies of a `Cookie` header. */
function cookieNames(value: string): string[] {
  return value.split(';').map((part) => part.split('=')[0]!.trim()).filter(Boolean)
}

export function pageCacheCookieIsHarmless(name: string): boolean {
  return name === CONSENT_COOKIE || HARMLESS_COOKIES.has(name) || HARMLESS_COOKIE_PREFIXES.some((p) => name.startsWith(p))
}

export function pageCacheParameterIsTracking(name: string): boolean {
  const lower = name.toLowerCase()
  return TRACKING_PARAMETERS.has(lower) || TRACKING_PREFIXES.some((p) => lower.startsWith(p))
}

/** The name of a query parameter as the text has it (decoded when it can be). */
function parameterName(part: string): string {
  const raw = part.split('=')[0]!
  try { return decodeURIComponent(raw.replace(/\+/g, ' ')) }
  catch { return raw }
}

/** `null` when the request may be served from the cache, else the rule that says it may not. */
export function pageCacheSkip(req: PageCacheRequest): PageCacheSkip | null {
  const method = req.method.toUpperCase()
  if (method !== 'GET' && method !== 'HEAD') return 'method'
  if (NEVER_CACHED_PATHS.test(req.path)) return 'path'
  if (header(req.headers, 'authorization')) return 'authorization'
  // nuxt-ai-ready asking for a page's HTML to make its Markdown copy.
  if (header(req.headers, 'x-ai-ready-internal')) return 'internal-request'
  if (cookieNames(header(req.headers, 'cookie')).some((name) => !pageCacheCookieIsHarmless(name))) return 'cookie'
  if (req.query && req.query.split('&').filter(Boolean).some((part) => !pageCacheParameterIsTracking(parameterName(part)))) return 'query'
  return null
}

/** A short, stable text for a site id, which the keys carry (and the store reads back to tell whose an entry is). */
export function pageCacheSiteHash(siteId: string): string {
  return createHash('sha256').update(siteId).digest('hex').slice(0, 12)
}

/**
 * The key of a page: the site, its generation (a counter that moves on when the site's content
 * changes: the old entries are then never asked for again), and a hash of the host names the
 * request came with and the path, the query left out (only tracking parameters get this far).
 * Only word characters: Nitro deletes every other one from a custom key.
 */
export function pageCacheKey(siteId: string, generation: number, req: Pick<PageCacheRequest, 'path' | 'headers'>): string {
  const parts = ['host', 'x-forwarded-host', 'x-forwarded-proto'].map((name) => header(req.headers, name).toLowerCase())
  const hash = createHash('sha256').update([...parts, req.path].join('\n')).digest('hex').slice(0, 24)
  return `t${pageCacheSiteHash(siteId)}g${generation}k${hash}`
}

/** The site hash inside a key the store was given (`…:t<site hash>g<generation>k<hash>.json`), or null. */
export function pageCacheSiteOfKey(storeKey: string): string | null {
  return /(?:^|:)t([0-9a-f]{12})g\d+k[0-9a-f]+/.exec(storeKey)?.[1] ?? null
}

const word = (value: unknown): unknown => (typeof value === 'string' ? value.trim().toLowerCase() : value)
const isOff = (value: unknown): boolean => value === false || ['false', 'off', '0', 'no'].includes(word(value) as string)
const isOn = (value: unknown): boolean => value === true || ['true', 'on', '1', 'yes'].includes(word(value) as string)

/** Seconds a page is served as fresh: a whole number from 1 to an hour, else `fallback`. */
function seconds(value: unknown, fallback: number): number {
  const n = Number(value)
  return Number.isFinite(n) && n >= 1 ? Math.min(Math.floor(n), 3600) : fallback
}

/**
 * Whether the page cache is on for a site, and for how long it keeps a page fresh.
 *  - `process`: the app's own setting (`runtimeConfig.cms.pageCache`, env NUXT_CMS_PAGE_CACHE).
 *    Unset: on in a shared app (`multi`), off for a site alone. `false`/`off`: off for every site,
 *    whatever a site's row says. `true`/`on`: on for a site alone too.
 *  - `own`: the site's own setting, which is the process's when the row has none: `false` opts the
 *    site out, `{ maxAge: <seconds> }` sets how long it keeps a page fresh.
 */
export function resolvePageCache(input: { own: unknown; process: unknown; multi: boolean; defaultMaxAge: number }): { on: boolean; maxAge: number } {
  const { own, multi } = input
  const fallback = seconds(input.defaultMaxAge, 10)
  if (isOff(input.process) || isOff(own)) return { on: false, maxAge: fallback }
  if (own && typeof own === 'object') return { on: true, maxAge: seconds((own as { maxAge?: unknown }).maxAge, fallback) }
  return { on: multi || isOn(own) || isOn(input.process), maxAge: fallback }
}
