import { listSites } from '#shared/enclosures'
import { enclosureStore } from '../../../../hosting/enclosures'

// The sites of an enclosure's directory, as they may be shown (passwords and secrets by their length only).
export default defineEventHandler(async (event) => {
  requireOperator(event)
  const app = getRouterParam(event, 'app') ?? ''
  try {
    return { sites: listSites(app, await enclosureStore().all()) }
  }
  catch (err: any) {
    throw fail(400, 'badEnclosure', String(err?.message ?? err))
  }
})
