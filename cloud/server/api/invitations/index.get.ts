// The invitations, for the owner signed in as an account (NUXT_OPERATOR_EMAILS).
export default defineEventHandler(async (event) => {
  await requireOperatorAccount(event)
  return { invitations: await listInvitations() }
})
