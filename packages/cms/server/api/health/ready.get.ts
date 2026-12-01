import { sql } from 'tinyzoo'

// GET /api/health/ready — ready for traffic (readiness): migrations done (when run at
// start) and the database answers. 503 otherwise.
export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  // Multi-tenant mode, asked by IP: the process takes traffic. Asked by a site's host name: that site is ready.
  // `warm` (when the warm start is on): whether it has asked every site once yet (cmsWarm.ts). The process takes traffic either way.
  if (!currentCmsSite()) {
    const warm = cmsWarmState().state
    return warm === 'off' ? { ok: true, sites: cmsAllSites().length } : { ok: true, sites: cmsAllSites().length, warm }
  }
  const migrations = cmsMigrationState()
  if (migrations === 'running' || migrations === 'failed') {
    setResponseStatus(event, 503)
    return { ok: false, migrations }
  }
  try {
    const { db } = useCms()
    await db.execute(sql`select 1`)
    return { ok: true, migrations }
  }
  catch {
    setResponseStatus(event, 503)
    return { ok: false, database: 'unreachable' }
  }
})
