// The Markdown copies of the pages and /llms.txt (nuxt-ai-ready, see server/utils/cmsMarkdownCopies.ts):
//  - a site that may not be indexed (NUXT_SITE_INDEXABLE=false, or not production) says so on them
//    as it does on its pages: `X-Robots-Tag: noindex, nofollow` (or the site's own
//    `robots.robotsDisabledValue`). @nuxtjs/robots does this too unless the site switched its
//    header off (`robots: { header: false }`); this one holds either way;
//  - the admin's pages lose the `<link rel="alternate" type="text/markdown">` nuxt-ai-ready adds to
//    every page: the admin has no Markdown copy.
const MARKDOWN_LINK = /<link\b[^>]*\brel="(?:alternate"[^>]*\btype="text\/markdown|describedby)"[^>]*>/gi

export default defineNitroPlugin((nitro) => {
  const config = useRuntimeConfig() as { app?: { baseURL?: string }; 'nuxt-ai-ready'?: unknown; 'nuxt-robots'?: { robotsDisabledValue?: string } }
  if (!config['nuxt-ai-ready']) return
  const pathOf = (event: { path?: string }) => cmsPathWithoutBase(event.path || '/', config.app?.baseURL)

  nitro.hooks.hook('render:html', (html, { event }) => {
    if (!/^\/admin(?:\/|$)/i.test(pathOf(event))) return
    html.head = html.head.map((chunk) => chunk.replace(MARKDOWN_LINK, ''))
  })

  nitro.hooks.hook('beforeResponse', async (event) => {
    const path = pathOf(event)
    if (!cmsIsAiFile(path) && cmsMarkdownRoute(path) !== 'markdown') return
    // Set up by nuxt-site-config's middleware on nearly every request. Its helpers are typed for h3 2's event.
    const e = event as any
    if (!event.context._initedSiteConfig) await initRequestSiteConfig(e, getNitroOrigin(e), getRouteRules(event) as any)
    if (getSiteIndexable(event)) return
    setResponseHeader(event, 'X-Robots-Tag', config['nuxt-robots']?.robotsDisabledValue || 'noindex, nofollow')
  })
})
