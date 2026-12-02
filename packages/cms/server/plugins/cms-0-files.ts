// A missing file answers a plain 404 at once; a missing page keeps the site's "not found" page.
//
// Two ways a request for a file that is not there would otherwise draw a whole error page (as
// much work as any page, for nothing anybody reads):
//
// - Under the build's assets (`/_nuxt/…`): Nitro's static handler throws 404, and Nuxt's error
//   handler then draws the error page. The handler of the server is wrapped: that 404 is
//   answered here, before the error handler sees it. (An asset of another design's site, refused
//   by the designs' guard, is answered the same way: as a file that does not exist.)
// - Anywhere else (`/old-logo.png`, `/wp-login.php`): no route takes it and it reaches the page
//   renderer. Its `render:before` hook answers without rendering when the address asks for a file
//   (shared/missing-files.ts). The same hook answers the error page Nuxt asks for after a 404 of
//   a file thrown by some other handler.
//
// In multi mode this plugin's wrapper runs inside the site's (cms-0-site.ts wraps it).
import { CMS_MISSING_FILE, cmsAsksForFile } from '../../shared/missing-files'

function plainMissing(event: any): void {
  const res = event.node.res
  res.statusCode = CMS_MISSING_FILE.status
  for (const [name, value] of Object.entries(CMS_MISSING_FILE.headers)) res.setHeader(name, value)
  res.removeHeader?.('cache-control')
  res.end(event.method === 'HEAD' ? undefined : CMS_MISSING_FILE.text)
}

export default defineNitroPlugin((nitroApp) => {
  const app = (useRuntimeConfig().app ?? {}) as { baseURL?: string; buildAssetsDir?: string }
  // No template literals here: a slash inside one's expression stops Nitro's auto-imports for the whole file.
  const trim = (value: string) => value.replace(/^\/+|\/+$/g, '')
  const baseName = trim(String(app.baseURL || '/'))
  const base = baseName ? '/' + baseName + '/' : '/'
  const assets = base + trim(String(app.buildAssetsDir || '/_nuxt/')) + '/'
  const errorPage = base + '__nuxt_error'

  const handle = nitroApp.h3App.handler
  nitroApp.h3App.handler = (event: any) => {
    const work = handle(event)
    const path = String(event.path || event.node.req.url || '/')
    if (!path.startsWith(assets) || !work || typeof (work as any).then !== 'function') return work
    return (work as Promise<unknown>).catch((err: any) => {
      const status = Number(err?.statusCode ?? err?.status ?? 500)
      if (status !== 404 || event.handled || event.node.res.headersSent) throw err
      plainMissing(event)
    })
  }

  nitroApp.hooks.hook('render:before' as any, (ctx: any) => {
    const event = ctx?.event
    if (!event || ctx.response) return
    const [pathname, search = ''] = String(event.path || '/').split('?')
    let file = cmsAsksForFile(pathname!)
    if (!file && pathname === errorPage) {
      const query = new URLSearchParams(search)
      file = query.get('statusCode') === '404' && cmsAsksForFile(query.get('url') || '')
    }
    if (!file) return
    ctx.response = {
      statusCode: CMS_MISSING_FILE.status,
      statusMessage: 'Not Found',
      body: event.method === 'HEAD' ? '' : CMS_MISSING_FILE.text,
      headers: { ...CMS_MISSING_FILE.headers },
    }
  })
})
