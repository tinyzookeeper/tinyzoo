// Record a build made elsewhere (CI, a laptop): `tinyzoo host build` writes a record of what went
// in, and this tells Keeper. With `live: true` it is also the build the enclosure serves now.
export default defineEventHandler(async (event) => {
  const me = await requireAccess(event)
  const { host, m } = await enclosureOf(event, me)
  await requireHostChange(me, m, host, 'record-build')
  const data = await readInput(event, hostBuildInput)
  if (data.live && data.state !== 'built') throw createError({ statusCode: 422, statusMessage: 'live: Only a built build can be live' })
  const list = data.list === undefined ? host.list : checkedHostList(data.list)
  if (list.id !== host.slug) throw createError({ statusCode: 422, statusMessage: `list: This build is of "${list.id}", not of "${host.slug}"` })
  const build = await recordBuild(host, me, {
    state: data.state,
    list,
    resolved: data.resolved,
    startedAt: data.startedAt ? new Date(data.startedAt) : undefined,
    finishedAt: data.finishedAt ? new Date(data.finishedAt) : undefined,
    error: data.error,
    live: data.live,
  })
  await logHostAction(me, { id: host.id, slug: host.slug, workspaceId: host.workspaceId }, 'record-build', {
    number: build.number, state: data.state, live: !!data.live, tinyzoo: data.resolved?.tinyzoo ?? list.tinyzoo,
  })
  setResponseStatus(event, 201)
  return build
})
