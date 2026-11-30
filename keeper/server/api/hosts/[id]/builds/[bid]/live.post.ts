import { and, eq } from 'drizzle-orm'

// Mark a built build as the one the enclosure serves now.
export default defineEventHandler(async (event) => {
  const me = await requireAccess(event)
  const { host, m } = await enclosureOf(event, me)
  await requireHostChange(me, m, host, 'mark-live')
  const bid = getRouterParam(event, 'bid') ?? ''
  const [build] = /^[0-9a-f-]{36}$/i.test(bid)
    ? await useDb().select().from(schema.hostBuilds).where(and(eq(schema.hostBuilds.id, bid), eq(schema.hostBuilds.hostId, host.id)))
    : []
  if (!build) throw createError({ statusCode: 404, statusMessage: 'No such build of this enclosure' })
  if (build.state !== 'built') throw createError({ statusCode: 422, statusMessage: 'Only a built build can be live' })
  await markBuildLive(host, build.id)
  await logHostAction(me, { id: host.id, slug: host.slug, workspaceId: host.workspaceId }, 'mark-live', { number: build.number })
  return { ok: true, number: build.number }
})
