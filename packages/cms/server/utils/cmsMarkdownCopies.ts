// A Markdown copy of every page, for AI tools: the rules tinyzoo adds to nuxt-ai-ready (installed
// with tinyzoo, see module.ts). nuxt-ai-ready serves /<page>.md (made from the page's own HTML),
// /llms.txt (from /sitemap.xml) and the `Link` header and `<link rel="alternate">` pointing to
// both. tinyzoo switches off its content negotiation (`aiReady.contentNegotiation: false`): it
// counts `text/plain` as Markdown, so axios' default `Accept: application/json, text/plain, */*`
// got the Markdown, and link previews built on axios found no meta tags. The rule here is strict:
// a page's own address gives Markdown only to a client that names `text/markdown`.
// The middleware that applies it: server/middleware/cms-y-markdown.ts.

interface AcceptEntry { type: string; q: number; at: number }

function acceptEntries(accept: string): AcceptEntry[] {
  const out: AcceptEntry[] = []
  let at = 0
  for (const part of accept.split(',')) {
    const [rawType, ...params] = part.split(';')
    const type = rawType!.trim().toLowerCase()
    if (!type) continue
    let q = 1
    for (const p of params) {
      const [k, v] = p.split('=')
      if (k?.trim().toLowerCase() === 'q') {
        const n = Number(v?.trim())
        q = Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0
      }
    }
    out.push({ type, q, at: at++ })
  }
  return out
}

/**
 * Whether a request at a page's own address gets the page as Markdown: only when its Accept
 * names `text/markdown` (q > 0) and ranks it at or above `text/html`. HTML's rank is that of
 * `text/html` (or `application/xhtml+xml`) when the header names it, else of `text/*` or
 * `*\/*`. On equal ranks the one listed first wins, and a wildcard loses to `text/markdown`
 * named outright. `text/plain` and `*\/*` alone never mean Markdown (axios sends
 * `application/json, text/plain, *\/*`), nor does a browser opening the page (`Sec-Fetch-Dest: document`).
 */
export function cmsPrefersMarkdown(accept: string | null | undefined, secFetchDest?: string | null): boolean {
  if (!accept || secFetchDest === 'document') return false
  const entries = acceptEntries(accept)
  const best = (types: string[]) => entries.filter((e) => types.includes(e.type)).sort((a, b) => b.q - a.q || a.at - b.at)[0]
  const md = best(['text/markdown'])
  if (!md || md.q <= 0) return false
  const html = best(['text/html', 'application/xhtml+xml'])
  if (html) return md.q > html.q || (md.q === html.q && md.at < html.at)
  const wildcard = best(['text/*']) ?? best(['*/*'])
  return !wildcard || md.q >= wildcard.q
}

// nuxt-ai-ready's own reserved space: /api, Nitro's /_* (/_nuxt, /_og, /_tz, /__…) and Vite's /@….
const RESERVED = /^\/(?:api(?:\/|$)|_|@(?:id|fs|vite|react-refresh)(?:\/|$)|\.well-known(?:\/|$))/
// tinyzoo's own pages that are not the website.
const INTERNAL = /^\/admin(?:\/|$)/
const FILE = /\.[a-z][a-z\d]*$/i

/** The address without the app's base URL (`app.baseURL`), lower case kept as asked. */
export function cmsPathWithoutBase(path: string, baseURL: string | undefined): string {
  const base = String(baseURL || '/').replace(/\/+$/, '')
  let p = path.split('?')[0]!.split('#')[0]!
  if (base && p.toLowerCase().startsWith(base.toLowerCase())) p = p.slice(base.length) || '/'
  return p.startsWith('/') ? p : '/' + p
}

/**
 * What an address is to the Markdown copies:
 *  - `page`: a page of the website, which has a Markdown copy at its `.md` address;
 *  - `markdown`: that copy itself (`/about.md`, `/index.md` for `/`);
 *  - `internal-markdown`: a `.md` address of a page that is not the website's (`/admin.md`):
 *    never made, a 404;
 *  - `null`: anything else (the API, files, Nuxt's own routes, the admin's pages).
 */
export function cmsMarkdownRoute(path: string): 'page' | 'markdown' | 'internal-markdown' | null {
  const p = path.replace(/\/+$/, '') || '/'
  if (p.toLowerCase().endsWith('.md')) {
    const page = p.slice(0, -3)
    const target = (page.endsWith('/index') ? page.slice(0, -6) : page) || '/'
    if (INTERNAL.test(target.toLowerCase())) return 'internal-markdown'
    if (RESERVED.test(target) || FILE.test(target.split('/').pop() || '')) return null
    return 'markdown'
  }
  if (RESERVED.test(p) || INTERNAL.test(p.toLowerCase())) return null
  if (FILE.test(p.split('/').pop() || '')) return null
  return 'page'
}

/** A page's Markdown address: `/` → `/index.md`, `/about/` → `/about.md`. */
export function cmsMarkdownPath(path: string): string {
  const p = path.replace(/\/+$/, '') || '/'
  return p === '/' ? '/index.md' : `${p}.md`
}

/** The files for AI tools beside the pages: /llms.txt (and nuxt-ai-ready's /llms/*.txt, /llms-full.txt, /sitemap.md). */
export function cmsIsAiFile(path: string): boolean {
  return /^\/(?:llms(?:-full)?\.txt|llms\/[^/]+\.txt|sitemap\.md)$/i.test(path)
}
