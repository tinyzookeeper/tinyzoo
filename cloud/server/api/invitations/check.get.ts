// Whether an invitation link still works, before its person fills in the sign-up form: the
// address it names (so the form can show it), or why it does not work. Counted like sign-ups.
export default defineEventHandler(async (event) => {
  await migrationsReady()
  if (tooManyAttempts(`signup:${clientIp(event)}`, 10)) throw fail(429, 'tooMany', 'Too many attempts, try again in a few minutes')
  const found = await findInvitation(getQuery(event).token)
  const problem = invitationError(found)
  if (problem) throw problem
  return { ok: true as const, email: found!.email }
})
