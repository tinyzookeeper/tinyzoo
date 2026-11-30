import type { HostDetail } from '#keeper/types/hosts'

// One enclosure in full, by id or slug. 404 when it is not one I see.
export default defineEventHandler(async (event): Promise<HostDetail> => {
  const me = await requireAccess(event)
  const { host, m } = await enclosureOf(event, me)
  return hostDetail(await hostContext(me, [m], [host]), host)
})
