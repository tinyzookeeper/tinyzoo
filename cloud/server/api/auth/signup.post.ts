import { and, eq, gt, isNull } from 'drizzle-orm'
import { z } from 'zod'
import { inviteAllowsEmail } from '#shared/invitations'

// A new account, signed in at once. The address is confirmed by a link in an e-mail; in
// development (e-mail only printed) the answer carries the link, to open by hand.
// Where sign-up is by invitation (NUXT_SIGNUP=invite) the body carries the invitation's secret: it is
// used up in the same transaction that makes the account, so a link makes one account. An invitation
// that names an address has already proved it (the link went to that person): the account is
// confirmed at once and no mail is sent.
const input = z.object({
  name: nameSchema, email: emailSchema, password: passwordSchema, locale: localeSchema.default('cs'),
  invite: z.string().max(200).optional(),
})

export default defineEventHandler(async (event) => {
  await migrationsReady()
  const mode = signupMode()
  if (mode === 'closed') throw fail(403, 'signup.closed', 'New accounts are not open yet')
  const data = await readInput(event, input)
  if (tooManyAttempts(`signup:${clientIp(event)}`, 10)) throw fail(429, 'tooMany', 'Too many attempts, try again in a few minutes')
  const db = useDb()

  // The invitation is looked at before anything about the address, so a wrong one never tells whether an account exists.
  let invite: { id: string; email: string | null } | null = null
  if (mode === 'invite') {
    const found = await findInvitation(data.invite)
    const problem = invitationError(found)
    if (problem) throw problem
    if (!inviteAllowsEmail(found!.email, data.email)) throw fail(422, 'invite.otherEmail', 'This invitation is for another e-mail address')
    invite = found!
  }

  const [existing] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, data.email))
  if (existing) throw fail(409, 'email.taken', 'An account with this e-mail already exists')
  const passwordHash = await hashPassword(data.password)
  const confirmed = !!invite?.email
  let userId: string
  try {
    userId = await db.transaction(async (tx) => {
      const [user] = await tx.insert(schema.users).values({
        email: data.email, name: data.name, passwordHash, locale: data.locale, emailVerifiedAt: confirmed ? new Date() : null,
      }).returning({ id: schema.users.id })
      if (invite) {
        // Whoever came first wins: the row is only taken while it is still open. Nobody left: the account is not made.
        const [taken] = await tx.update(schema.invitations).set({ usedAt: new Date(), usedBy: user!.id })
          .where(and(eq(schema.invitations.id, invite.id), isNull(schema.invitations.usedAt), isNull(schema.invitations.revokedAt), gt(schema.invitations.expiresAt, new Date())))
          .returning({ id: schema.invitations.id })
        if (!taken) throw invitationError(await findInvitation(data.invite)) ?? fail(403, 'invite.invalid', 'This invitation is not valid')
      }
      return user!.id
    })
  }
  catch (err: any) {
    if (err?.code === '23505' || err?.cause?.code === '23505') throw fail(409, 'email.taken', 'An account with this e-mail already exists')
    throw err
  }
  await startSession(event, userId)
  const devVerifyUrl = confirmed ? null : await sendVerification(event, { id: userId, ...data })
  setResponseStatus(event, 201)
  return { ok: true, devVerifyUrl }
})
