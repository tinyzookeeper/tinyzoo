import { z } from 'zod'
import { takeSiteOut } from '#shared/enclosures'
import { enclosureStore } from '../../../../../../hosting/enclosures'

// Take a site out of an enclosure's directory (the enclosure answers 404 for its hosts), or mark it
// moved to another address. A dry run unless `dryRun: false`.
const input = z.object({ movedTo: z.string().max(300).optional(), dryRun: z.boolean().optional() })

export default defineEventHandler(async (event) => {
  requireOperator(event)
  const app = getRouterParam(event, 'app') ?? ''
  const id = getRouterParam(event, 'id') ?? ''
  const body = await readInput(event, input)
  try {
    const result = await takeSiteOut(app, { id, ...body }, { store: enclosureStore() })
    if (!result.ok) setResponseStatus(event, 422)
    return result
  }
  catch (err: any) {
    throw fail(400, 'badEnclosure', String(err?.message ?? err))
  }
})
