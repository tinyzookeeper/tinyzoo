// The invitations, for the operator (bearer token): their state, never their links.
export default defineEventHandler(async (event) => {
  requireOperator(event)
  await migrationsReady()
  return { invitations: await listInvitations() }
})
