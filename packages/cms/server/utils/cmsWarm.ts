// The warm start of a shared app (multi mode): server/plugins/cms-0-site.ts runs it after the start-up sweep.

/**
 * Warm start (multi mode): after the start-up sweep, every site of the directory is asked once
 * from inside the process, one site at a time, as a watcher and a visitor would ask it: its ready
 * check (its database pool opens), its status (what a fleet monitor reads) and, with `pages`, its
 * home page (its design's code is loaded). So the first check after a restart does not wait for
 * that. NUXT_CMS_TENANCY_WARM: `data` (the default: no pages, cheap with many sites), `pages`
 * (the first visitor does not wait either; about 0.7 s of CPU per site) or `off`. A site that fails here is only skipped: its own requests say what is wrong.
 */
const warm = cmsProcessWide({ state: 'off' as 'off' | 'running' | 'done', ms: 0 }, 'the warm start of the process, for the operator')

/** How the warm start went: for the process's ready check. */
export function cmsWarmState(): { state: 'off' | 'running' | 'done'; ms: number } {
  return { ...warm }
}

export async function cmsWarmSites(nitroApp: any): Promise<void> {
  const how = String(process.env.NUXT_CMS_TENANCY_WARM || 'data').toLowerCase()
  if (how === 'off' || how === 'false' || how === '0') return
  const t0 = Date.now()
  warm.state = 'running'
  for (const site of cmsAllSites()) {
    if (site.state !== 'active' && site.state !== 'read-only') continue
    const host = site.hosts[0] ?? site.alsoHosts[0]
    if (!host) continue
    const ask = async (path: string) => {
      try {
        const res = await nitroApp.localFetch(path, { headers: { host, accept: path === '/' ? 'text/html' : 'application/json' } })
        await res.text()
      }
      catch { /* skipped: the site's own requests say what is wrong */ }
    }
    await ask('/api/health/ready')
    try { await runInCmsSite(site, () => cmsSiteReady().then(() => collectCmsStatus())) }
    catch { /* as above */ }
    if (how !== 'data') await ask('/')
  }
  warm.state = 'done'
  warm.ms = Date.now() - t0
  console.info(`[cms] warm start: ${cmsAllSites().length} site${cmsAllSites().length === 1 ? '' : 's'} in ${warm.ms} ms`)
}
