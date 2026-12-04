import { z } from 'zod'

// Make an invitation, for the owner signed in as an account. The answer carries the link; it is not kept anywhere.
const input = z.object({ email: emailSchema.nullish(), note: z.string().trim().max(200).nullish(), days: z.number().int().min(1).max(60).optional() })

export default defineEventHandler(async (event) => {
  await requireOperatorAccount(event)
  const data = await readInput(event, input)
  setResponseStatus(event, 201)
  return await createInvitation(event, data)
})
