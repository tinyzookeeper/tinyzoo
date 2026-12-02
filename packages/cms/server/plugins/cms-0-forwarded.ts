import { stripForwardedHost } from '../../shared/forwarded-headers'

// X-Forwarded-Host and Forwarded are client-controlled unless a proxy we trust sets them. tinyzoo's
// own code reads them only with NUXT_CMS_TENANCY_FORWARDED_HOST=true (cmsRequestHost), but modules
// do not ask: nuxt-ai-ready caches /llms.txt under the forwarded origin and @nuxtjs/sitemap keys
// its cache by it, so one request with a made-up header could fill a site's cache with another
// site's page. They are removed before anything of the request runs: the app's handler is
// wrapped (as cms-0-site.ts and cms-0-files.ts do), so it happens before h3's own `onRequest`
// and so before every `request` hook (nuxt-site-config registers one, and reads
// X-Forwarded-Host in it, earlier than a hook of ours could). Single site: its address comes
// from cms.publicUrl / site.url; a deployment whose proxy rewrites Host and has neither sets the flag.
// What the header said is kept as event.context.cmsForwardedHost for the one redirect that may use it (cms-0-hosts).
export default defineNitroPlugin((nitroApp) => {
  const handle = nitroApp.h3App.handler
  nitroApp.h3App.handler = (event: any) => {
    const said = stripForwardedHost(event.node.req.headers, process.env.NUXT_CMS_TENANCY_FORWARDED_HOST === 'true')
    if (said) event.context.cmsForwardedHost = said
    return handle(event)
  }
})
