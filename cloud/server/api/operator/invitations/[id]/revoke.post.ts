// Take back an invitation that has not been used.
export default defineEventHandler(async (event) => {
  requireOperator(event)
  await migrationsReady()
  await revokeInvitation(getRouterParam(event, 'id') ?? '')
  return { ok: true }
})
