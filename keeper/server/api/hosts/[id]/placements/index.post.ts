import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { normalizeAddress } from '#keeper/placement'

// Add an address to the enclosure's list: a site Keeper knows is there, whatever its status says.
// An address lives on one enclosure's list only.
const input = z.object({ address: z.string().min(1).max(500), design: z.string().min(1).max(60) })

export default defineEventHandler(async (event) => {
  const me = await requireAccess(event)
  const { host, m } = await enclosureOf(event, me)
  await requireHostChange(me, m, host, 'place')
  const data = await readInput(event, input)
  const address = normalizeAddress(data.address)
  if (!address) throw createError({ statusCode: 422, statusMessage: 'address: Not a host name (example.com)' })
  if (!host.list.designs.some((d) => d.id === data.design)) {
    throw createError({ statusCode: 422, statusMessage: `design: The list has no design "${data.design}". Its designs: ${host.list.designs.map((d) => d.id).join(', ')}.` })
  }
  const db = useDb()
  const [taken] = await db.select({ hostId: schema.hostPlacements.hostId }).from(schema.hostPlacements).where(eq(schema.hostPlacements.address, address))
  if (taken) {
    // Name the other enclosure only when this person sees it.
    const [other] = await selectHosts(eq(schema.hosts.id, taken.hostId))
    const sees = !!other && me.memberships.some((x) => x.workspaceId === other.workspaceId && x.role !== 'guest')
    throw createError({ statusCode: 409, statusMessage: sees ? `${address} is already on the list of ${other!.name} (${other!.slug})` : `${address} is already on an enclosure's list` })
  }
  const [row] = await db.insert(schema.hostPlacements).values({ hostId: host.id, address, design: data.design, createdBy: me.userId }).returning({ id: schema.hostPlacements.id })
    .catch((err) => {
      if (err?.code !== '23505' && err?.cause?.code !== '23505') throw err
      throw createError({ statusCode: 409, statusMessage: `${address} is already on an enclosure's list` })
    })
  await db.update(schema.hosts).set({ updatedAt: new Date() }).where(eq(schema.hosts.id, host.id))
  await logHostAction(me, { id: host.id, slug: host.slug, workspaceId: host.workspaceId }, 'place', { address, design: data.design })
  setResponseStatus(event, 201)
  return { id: row!.id, address }
})
