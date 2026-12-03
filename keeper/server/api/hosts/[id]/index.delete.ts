import { eq } from 'drizzle-orm'
import { z } from 'zod'

// Delete an enclosure (its builds and address list go with it; the action log stays). Sites that
// name it in their status are then listed as naming an enclosure Keeper does not know.
const input = z.object({ confirm: z.string() })

export default defineEventHandler(async (event) => {
  const me = await requireAccess(event)
  const { host, m } = await enclosureOf(event, me)
  await requireHostChange(me, m, host, 'delete')
  const { confirm } = await readInput(event, input)
  if (confirm !== host.name) throw createError({ statusCode: 422, statusMessage: `To delete it, send confirm: "${host.name}" (the enclosure's exact name)` })
  await useDb().delete(schema.hosts).where(eq(schema.hosts.id, host.id))
  await logHostAction(me, { id: null, slug: host.slug, workspaceId: host.workspaceId }, 'delete', { name: host.name })
  return { ok: true }
})
