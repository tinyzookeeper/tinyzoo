import { stripForwardedHost } from '../../shared/forwarded-headers'

// X-Forwarded-Host and Forwarded are client-controlled unless a proxy we trust sets them. tinyzoo's
// own code reads them only with NUXT_CMS_TENANCY_FORWARDED_HOST=true (cmsRequestHost), but modules
// do not ask: nuxt-ai-ready caches /llms.txt under the forwarded origin and @nuxtjs/sitemap keys
// its cache by it, so one request with a made-up header could fill a site's cache with another
// site's page. They are removed first thing in each request (the `request` hook runs before any
// middleware or route). Single site: its address comes from cms.publicUrl / site.url; a deployment
// whose proxy rewrites Host and has neither sets the flag. What the header said is kept as
// event.context.cmsForwardedHost for the one redirect that may use it (cms-0-hosts).
export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('request', (event: any) => {
    const said = stripForwardedHost(event.node.req.headers, process.env.NUXT_CMS_TENANCY_FORWARDED_HOST === 'true')
    if (said) event.context.cmsForwardedHost = said
  })
})
