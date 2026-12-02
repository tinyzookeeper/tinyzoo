// Multi-tenant mode: give every request its site, before any middleware or route runs.
//
// The app's handler is replaced by one that looks the request's host up in the site
// directory and runs the original handler inside that site (cmsSite.ts). Nitro wraps the
// handler the same way for its own `asyncContext` option. Requests the app makes to itself
// (server rendering, the MCP tools) go through the same handler: they already run inside
// their caller's site and keep it.
//
// Single mode: this plugin does nothing, unless the one site is counted (cmsSiteCounted: its own
// content types are on). Then every request runs inside the site's current instance and holds it
// until it has finished, as in multi-tenant mode, so a change of structure can retire it. Nothing
// about hosts or a directory: that stays single mode's.
//
// Routes that need no site: the two health checks (the platform's probes arrive by IP; the
// readiness check answers 404 for a host name that is no site) and the operator's list of
// sites, which asks for the operator's token.
import { pluginsConfigOn } from '../../shared/plugin-sites'
import { cmsDatabaseUnavailable } from '../db/driver'

const SITELESS = new Set(['/api/health/live', '/api/health/ready', '/api/health/sites'])

function answer(event: any, status: number, text: string, headers: Record<string, string> = {}): void {
  const res = event.node.res
  res.statusCode = status
  res.setHeader('content-type', 'text/plain; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value)
  res.end(text)
}

const UNAVAILABLE = 'This website is temporarily unavailable; try again shortly'
const RETRY_AFTER = '30'

/**
 * A site's database that cannot be reached answers 503 with Retry-After, not 500: the error the
 * driver throws (driver.ts) reaches here wrapped by drizzle, and h3 would make it a 500. Only
 * server errors are changed; a 4xx the route chose stays.
 */
function databaseAway(event: any, work: unknown): unknown {
  if (!work || typeof (work as any).then !== 'function') return work
  return (work as Promise<unknown>).catch((err: any) => {
    const status = Number(err?.statusCode ?? err?.status ?? 500)
    if (status < 500 || !cmsDatabaseUnavailable(err)) throw err
    const res = event.node.res
    if (!res.headersSent) {
      res.setHeader('retry-after', RETRY_AFTER)
      res.setHeader('cache-control', 'no-store')
    }
    throw createError({ statusCode: 503, statusMessage: UNAVAILABLE })
  })
}

/** Single mode, counted: the request wrapper without hosts, states or a directory. */
function countSingleSite(nitroApp: any): void {
  const handle = nitroApp.h3App.handler
  nitroApp.h3App.handler = (event: any) => {
    // A request made from inside the site's work (server rendering, the MCP tools) stays in that work's instance.
    if (cmsInSiteWork()) {
      const inner = handle(event)
      cmsHoldSiteUntil(inner)
      return inner
    }
    return runInCmsSite(useCmsSite(), () => {
      const platformWaitUntil = event.context.waitUntil
      event.context.waitUntil = (work: unknown) => { cmsHoldSiteUntil(work); platformWaitUntil?.(work) }
      // A fresh instance (after a change of structure) runs the start-up work again: the search index follows the new model.
      ensureCmsSiteStarted()
      const path = String(event.path || event.node.req.url || '/').split('?')[0]!
      if (path.startsWith('/api/')) return handle(event)
      return cmsSiteReady().then(() => handle(event), (err) => (cmsIsModelLoadError(err)
        ? answer(event, 503, 'This website cannot be shown for a moment; try again shortly', { 'retry-after': '5' })
        : handle(event)))
    })
  }
  // No unloading when the server closes, as single mode never had: the background tasks may still
  // be running, and the process ends the pool by exiting.
}

export default defineNitroPlugin((nitroApp) => {
  if (!cmsIsMultiTenant()) {
    if (cmsSiteCounted()) countSingleSite(nitroApp)
    return
  }
  // The directory refuses a row naming a model the build does not have: it must know them before it reads anything.
  cmsKnowSiteModels(cmsModelNames())
  // A directory in a file is read now: a missing or broken one fails the start, not the
  // first request. One in a database is read in the background; requests wait for the first read.
  const ready = cmsDirectoryReady().then(() => {
    const count = cmsAllSites().length
    console.info(cmsSiteAnswersAnyHost()
      ? '[cms] multi-tenant mode: one site, made from this process\'s environment (no site directory)'
      : `[cms] multi-tenant mode: ${count} site${count === 1 ? '' : 's'} in the directory`)
  })
  if (cmsDirectoryLoaded()) cmsAllSites()

  // The sign-in cookie of one site must not be plantable by a script of another site under
  // the same parent domain: the `__Host-` prefix makes browsers refuse a cookie with a Domain.
  const cookie = sessionCookieName()
  if (!cookie.startsWith('__Host-') && !cmsSiteAnswersAnyHost()) {
    console.warn(`[cms] multi-tenant mode: the session cookie is named "${cookie}". Name it with the __Host- prefix `
      + '(NUXT_SESSION_NAME=__Host-tinyzoo) when the sites share a parent domain, so one site cannot set a cookie for another.')
  }

  const handle = nitroApp.h3App.handler
  const route = (event: any) => {
    const req = event.node.req
    const path = String(event.path || req.url || '/').split('?')[0]!
    const host = cmsRequestHost({ host: req.headers.host, forwarded: req.headers['x-forwarded-host'] })
    const ambient = currentCmsSite()
    if (ambient) {
      // A request made from inside a site's work. It stays in that site; a host that names
      // another site is refused.
      if (host && !cmsSiteOwnsHost(ambient, host) && cmsSiteForHost(host)) {
        return Promise.resolve(answer(event, 421, 'This request belongs to another website'))
      }
      // It counts as work of its site by itself: a page may leave one of its own requests running after it was sent.
      const inner = handle(event)
      cmsHoldSiteUntil(inner)
      return databaseAway(event, inner)
    }
    // The operator's route is the process's own whatever host it is asked on: it lists every site.
    if (path === '/api/health/sites') return handle(event)
    // (the site made from the environment has every host, an empty one too; the others find none for it)
    const found = cmsSiteForHost(host)
    if (!found) {
      // The liveness probe answers for the process under any host. The readiness check only when
      // asked by IP or as localhost (the platform's check): a host name that is no site (one that
      // was removed) is not ready for anything, so a watcher does not show it as up.
      if (path === '/api/health/live' || (SITELESS.has(path) && cmsProcessHost(host))) return handle(event)
      return Promise.resolve(answer(event, 404, 'No website at this address'))
    }
    const { site } = found
    if (site.state === 'moved') {
      const target = site.movedTo + String(req.url || '/')
      return Promise.resolve(answer(event, 308, `Moved to ${target}`, { location: target }))
    }
    if (!found.served) {
      const target = site.publicUrl + String(req.url || '/')
      return Promise.resolve(answer(event, 308, `Moved to ${target}`, { location: target }))
    }
    if (site.state === 'paused') return Promise.resolve(answer(event, 503, 'This website is paused', { 'retry-after': '300' }))
    if (site.state === 'read-only' && !['GET', 'HEAD', 'OPTIONS'].includes(String(req.method || 'GET').toUpperCase())) {
      return Promise.resolve(answer(event, 503, 'This website is read-only for a moment', { 'retry-after': '60' }))
    }
    return runInCmsSite(site, () => {
      event.context.cmsSite = site.id
      event.context.cmsStartedAt = Date.now()
      // For the pages rendered on the server (canonical addresses): app code cannot call server helpers.
      event.context.cmsPublicUrl = site.publicUrl
      // Work left running after the response (event.waitUntil) keeps the site's memory until it has finished.
      const platformWaitUntil = event.context.waitUntil
      event.context.waitUntil = (work: unknown) => { cmsHoldSiteUntil(work); platformWaitUntil?.(work) }
      ensureCmsSiteStarted()
      // The first request of a new site may arrive before its database is migrated: pages wait
      // for that as API requests do (cms-0-migrate-gate), instead of asking for tables that are
      // not there yet, and for the site's own content types. A failed migration is the gate's and
      // the health routes' to report; content types that could not be read answer 503, and the
      // next request tries again.
      if (path.startsWith('/api/')) return databaseAway(event, handle(event))
      // Its database failed a moment ago: a page would wait for nothing and then show a wrong
      // "not found". It answers 503 at once until the database answers again (driver.ts).
      if (cmsSiteDatabaseDown()) return answer(event, 503, UNAVAILABLE, { 'retry-after': RETRY_AFTER })
      return cmsSiteReady().then(() => {
        // The site's plugins, for the pages: the app plugins of a plugin only some models have ask the page's request.
        try { event.context.cmsPlugins = cmsSitePluginNames() }
        catch { /* the registry is not there: the page is drawn without the list */ }
        return databaseAway(event, handle(event))
      }, (err) => (cmsIsModelLoadError(err)
        ? answer(event, 503, 'This website cannot be shown for a moment; try again shortly', { 'retry-after': '5' })
        : databaseAway(event, handle(event))))
    })
  }
  nitroApp.h3App.handler = (event: any) => {
    if (cmsDirectoryLoaded()) return route(event)
    // The directory is still being read from its database: the liveness probe answers, everything else waits.
    const path = String(event.path || event.node.req.url || '/').split('?')[0]!
    if (path === '/api/health/live') return handle(event)
    return ready.then(() => route(event))
  }

  // Start every site in the background once all plugins have registered their start-up
  // work (migrations, search index, setup code), so the first visitor of a site rarely waits.
  setImmediate(() => {
    void ready.then(() => forEachCmsSite(async () => {
      ensureCmsSiteStarted()
      // A failed migration is that site's own state (it answers 503); the sweep goes on.
      await cmsMigrationsReady().catch(() => {})
    }, { concurrency: 10, what: 'start-up', readOnly: true }))
      .catch((err) => console.error('[cms] the start-up sweep failed:', (err as Error)?.message ?? err))
      .then(() => cmsWarmSites(nitroApp))
  })

  // Sites nobody has used for a while give their memory back (NUXT_CMS_TENANCY_IDLE_MINUTES, default 15; 0 = never).
  // The one site made from the environment is the whole app, as a site alone is: it is never unloaded unless asked.
  const idleMinutes = process.env.NUXT_CMS_TENANCY_IDLE_MINUTES === undefined ? (cmsSiteAnswersAnyHost() ? 0 : 15) : Number(process.env.NUXT_CMS_TENANCY_IDLE_MINUTES)
  const idleMs = Number(process.env.CMS_TEST_TENANCY_IDLE_MS) || idleMinutes * 60_000
  let idleTimer: ReturnType<typeof setInterval> | null = null
  if (idleMs > 0) {
    idleTimer = setInterval(() => {
      try { cmsUnloadIdleSites(idleMs) }
      catch (err) { console.error('[cms] unloading idle sites failed:', (err as Error)?.message ?? err) }
    }, Math.max(250, Math.min(60_000, Math.floor(idleMs / 4))))
    idleTimer.unref?.()
  }

  // A page carries the build's plugin settings for the admin (public runtime config): of a plugin only
  // some models have, only the sites that have it get its pieces and texts (shared/plugin-sites.ts).
  nitroApp.hooks.hook('request', (event: any) => {
    const names = event.context.cmsPlugins
    if (!Array.isArray(names)) return
    const pub = useRuntimeConfig(event).public as Record<string, any>
    if (pub.cmsPlugins) pub.cmsPlugins = pluginsConfigOn(pub.cmsPlugins, names)
  })

  // A page whose render met its site's database failing (its loader may have made a "not found"
  // or an empty page of it) is not sent as it is: 503, plain, so neither a visitor nor a search
  // engine takes it for the page.
  nitroApp.hooks.hook('render:response' as any, (response: any, { event }: any) => {
    const status = Number(response?.statusCode ?? 200)
    if (status >= 300 && status < 400) return
    const since = Number(event?.context?.cmsStartedAt)
    if (!cmsSiteDatabaseDown(Number.isFinite(since) ? since : undefined)) return
    response.statusCode = 503
    response.statusMessage = 'Service Unavailable'
    response.body = UNAVAILABLE
    response.headers = { ...response.headers, 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'retry-after': RETRY_AFTER }
  })

  nitroApp.hooks.hook('close', async () => {
    if (idleTimer) clearInterval(idleTimer)
    await unloadAllCmsSites()
  })
})
