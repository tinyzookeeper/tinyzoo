import { and, eq } from 'drizzle-orm'

// Take an address off the enclosure's list. The site itself stays in Keeper.
export default defineEventHandler(async (event) => {
  const me = await requireAccess(event)
  const { host, m } = await enclosureOf(event, me)
  await requireHostChange(me, m, host, 'unplace')
  const pid = getRouterParam(event, 'pid') ?? ''
  const [row] = /^[0-9a-f-]{36}$/i.test(pid)
    ? await useDb().delete(schema.hostPlacements).where(and(eq(schema.hostPlacements.id, pid), eq(schema.hostPlacements.hostId, host.id))).returning()
    : []
  if (!row) throw createError({ statusCode: 404, statusMessage: 'No such address on this enclosure' })
  await useDb().update(schema.hosts).set({ updatedAt: new Date() }).where(eq(schema.hosts.id, host.id))
  await logHostAction(me, { id: host.id, slug: host.slug, workspaceId: host.workspaceId }, 'unplace', { address: row.address, design: row.design })
  return { ok: true }
})
