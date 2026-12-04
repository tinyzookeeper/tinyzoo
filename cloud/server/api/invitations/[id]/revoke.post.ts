// Take back an invitation, for the owner signed in as an account.
export default defineEventHandler(async (event) => {
  await requireOperatorAccount(event)
  await revokeInvitation(getRouterParam(event, 'id') ?? '')
  return { ok: true }
})
