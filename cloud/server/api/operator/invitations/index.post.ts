import { z } from 'zod'

// Make an invitation: for one address (`email`) or anybody, with a note of who it is for, lasting
// `days` (1 to 60, 14 by default). The answer carries the link, shown once.
const input = z.object({ email: emailSchema.nullish(), note: z.string().trim().max(200).nullish(), days: z.number().int().min(1).max(60).optional() })

export default defineEventHandler(async (event) => {
  requireOperator(event)
  await migrationsReady()
  const data = await readInput(event, input)
  setResponseStatus(event, 201)
  return await createInvitation(event, data)
})
