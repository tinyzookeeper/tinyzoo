// Make an enclosure from a host list (docs/enclosures-plan.md 5.6). Owners and admins. The list's
// `id` becomes the enclosure's address for good: sites name it in their status.
export default defineEventHandler(async (event) => {
  const me = await requireAccess(event)
  const data = await readInput(event, hostCreateInput)
  const m = membershipOf(me, data.workspace)
  requireHostCreate(me, m)
  const list = checkedHostList(data.list)
  const [row] = await useDb().insert(schema.hosts).values({
    workspaceId: m.workspaceId,
    slug: list.id,
    name: hostNameOr(data.name, list),
    notes: data.notes ?? '',
    list,
    listUpdatedAt: new Date(),
    listUpdatedBy: me.userId,
  }).returning({ id: schema.hosts.id, slug: schema.hosts.slug }).catch((err) => hostIdTaken(err, list.id))
  await logHostAction(me, { id: row!.id, slug: row!.slug, workspaceId: m.workspaceId }, 'create', { designs: list.designs.map((d) => d.id), tinyzoo: list.tinyzoo })
  setResponseStatus(event, 201)
  return { id: row!.id, slug: row!.slug }
})
