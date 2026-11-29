// The Markdown copies of the pages (nuxt-ai-ready, installed with tinyzoo: server/utils/cmsMarkdownCopies.ts
// says what it does and why tinyzoo switches its own negotiation off). Here, for each request:
//  - a page's own address answers with HTML, unless the client asks for Markdown outright
//    (cmsPrefersMarkdown): then it is sent to the page's `.md` address (307, `Vary: Accept`, never
//    kept in a shared cache). The HTML answer says `Vary: Accept` too, because it depends on it;
//  - `/admin.md` and `/admin/….md` are a 404: the admin is not part of the website, and
//    nuxt-ai-ready would otherwise make Markdown of its sign-in page;
//  - the admin's pages lose the `Link` header nuxt-ai-ready put on them (they have no copy).
// Off when nuxt-ai-ready is (`aiReady: false` or `aiReady: { enabled: false }` in nuxt.config).
// After the redirects of other host names and of defineRedirects (cms-0-hosts, cms-redirects).
export default defineEventHandler((event) => {
  const config = useRuntimeConfig(event) as { app?: { baseURL?: string }; 'nuxt-ai-ready'?: unknown }
  if (!config['nuxt-ai-ready']) return
  if (event.method !== 'GET' && event.method !== 'HEAD') return
  // nuxt-ai-ready asking for a page's HTML to make its Markdown: leave that request as it is.
  if (getRequestHeader(event, 'x-ai-ready-internal')) return
  const path = cmsPathWithoutBase(event.path || '/', config.app?.baseURL)
  if (cmsIsAiFile(path)) return
  const route = cmsMarkdownRoute(path)
  if (route === 'internal-markdown') throw createError({ statusCode: 404, statusMessage: 'Not found' })
  if (route === null) {
    if (/^\/admin(?:\/|$)/i.test(path)) {
      removeResponseHeader(event, 'link')
      delete event.context['nuxt-ai-ready:status-aware-link-header']
    }
    return
  }
  if (route !== 'page') return
  const vary = String(getResponseHeader(event, 'vary') || '')
  if (!/(?:^|,)\s*accept\s*(?:,|$)/i.test(vary)) setResponseHeader(event, 'Vary', vary ? `${vary}, Accept` : 'Accept')
  if (!cmsPrefersMarkdown(getRequestHeader(event, 'accept'), getRequestHeader(event, 'sec-fetch-dest'))) return
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  const base = String(config.app?.baseURL || '/').replace(/\/+$/, '')
  return sendRedirect(event, base + cmsMarkdownPath(path), 307)
})
