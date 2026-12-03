import { eq } from 'drizzle-orm'
// Change an enclosure: its name, its notes, its list. The list's id stays the enclosure's id.
export default defineEventHandler(async (event) => {
  const me = await requireAccess(event)
  const { host, m } = await enclosureOf(event, me)
  await requireHostChange(me, m, host, 'list')
  const data = await readInput(event, hostPatchInput)
  const list = data.list === undefined ? undefined : checkedHostList(data.list)
  if (list && list.id !== host.slug) {
    throw createError({ statusCode: 422, statusMessage: `An enclosure's id never changes (sites name it): keep "${host.slug}"` })
  }
  const now = new Date()
  const listChanged = !!list && !sameHostList(host.list, list)
  await useDb().update(schema.hosts).set({
    ...(data.name !== undefined ? { name: data.name } : {}),
    ...(data.notes !== undefined ? { notes: data.notes } : {}),
    ...(list && listChanged ? { list, listUpdatedAt: now, listUpdatedBy: me.userId } : {}),
    updatedAt: now,
  }).where(eq(schema.hosts.id, host.id))
  const target = { id: host.id, slug: host.slug, workspaceId: host.workspaceId }
  const renamed = data.name !== undefined && data.name !== host.name
  const noted = data.notes !== undefined && data.notes !== host.notes
  if (renamed || noted) await logHostAction(me, target, 'rename', { ...(renamed ? { name: { from: host.name, to: data.name } } : {}), ...(noted ? { notes: true } : {}) })
  if (list && listChanged) await logHostAction(me, target, 'list', diffHostLists(host.list, list))
  return { ok: true }
})
