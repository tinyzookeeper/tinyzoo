import type { MapResponse } from '#keeper/types/hosts'

// The Map: the enclosures of every workspace I work in (not as a guest), or ?workspace=<slug>,
// and the sites of mine that are in none.
export default defineEventHandler(async (event): Promise<MapResponse> => {
  const me = await requireAccess(event)
  const q = getQuery(event)
  return buildMap(await loadHostContext(me, typeof q.workspace === 'string' ? q.workspace : undefined))
})
