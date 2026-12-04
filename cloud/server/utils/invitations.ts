import { and, desc, eq, isNull } from 'drizzle-orm'
import type { H3Event } from 'h3'
import type { Me } from './auth'
import { type InvitationCreated, type InvitationState, type InvitationView, invitationProblem, invitationState, inviteDays, isOperatorAccount } from '#shared/invitations'

// The invite-only start (NUXT_SIGNUP=invite): the operator makes links, each lets one person make
// an account. One service for the operator's routes (/api/operator/invitations, a bearer token) and
// for the owner signed in as an account (/api/invitations); the sign-up route uses the lookups.

/** Make an invitation. The link carries the secret and is shown once: only its hash is kept. */
export async function createInvitation(event: H3Event, input: { email?: string | null; note?: string | null; days?: unknown }): Promise<InvitationCreated> {
  const secret = newInviteToken()
  const expiresAt = new Date(Date.now() + inviteDays(input.days) * 24 * 60 * 60_000)
  const [row] = await useDb().insert(schema.invitations).values({
    tokenHash: hashInviteToken(secret),
    email: input.email || null,
    note: input.note || null,
    expiresAt,
  }).returning({ id: schema.invitations.id, email: schema.invitations.email, note: schema.invitations.note, expiresAt: schema.invitations.expiresAt })
  return {
    invitation: { id: row!.id, email: row!.email, note: row!.note, expiresAt: row!.expiresAt.toISOString() },
    url: `${publicUrl(event)}/signup?invite=${secret}`,
  }
}

/** Every invitation, newest first, without its secret. */
export async function listInvitations(): Promise<InvitationView[]> {
  const rows = await useDb().select({
    id: schema.invitations.id, email: schema.invitations.email, note: schema.invitations.note, createdAt: schema.invitations.createdAt,
    expiresAt: schema.invitations.expiresAt, usedAt: schema.invitations.usedAt, revokedAt: schema.invitations.revokedAt, usedByEmail: schema.users.email,
  }).from(schema.invitations).leftJoin(schema.users, eq(schema.users.id, schema.invitations.usedBy)).orderBy(desc(schema.invitations.createdAt)).limit(500)
  return rows.map((r) => ({
    id: r.id, email: r.email, note: r.note, state: invitationState(r),
    createdAt: r.createdAt.toISOString(), expiresAt: r.expiresAt.toISOString(), usedAt: r.usedAt?.toISOString() ?? null, usedByEmail: r.usedByEmail,
  }))
}

/** Take back an invitation that has not been used. A used one stays as it is (the account exists); an unknown id is 404. */
export async function revokeInvitation(id: string): Promise<void> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw fail(404, 'invite.invalid', 'No such invitation')
  const db = useDb()
  const [row] = await db.update(schema.invitations).set({ revokedAt: new Date() })
    .where(and(eq(schema.invitations.id, id), isNull(schema.invitations.usedAt), isNull(schema.invitations.revokedAt))).returning({ id: schema.invitations.id })
  if (row) return
  const [known] = await db.select({ id: schema.invitations.id }).from(schema.invitations).where(eq(schema.invitations.id, id))
  if (!known) throw fail(404, 'invite.invalid', 'No such invitation')
}

/** The invitation a link secret belongs to and where it stands; null when it is unknown. */
export async function findInvitation(secret: unknown): Promise<{ id: string; email: string | null; state: InvitationState } | null> {
  if (!looksLikeInviteToken(secret)) return null
  const [row] = await useDb().select({
    id: schema.invitations.id, email: schema.invitations.email, usedAt: schema.invitations.usedAt, revokedAt: schema.invitations.revokedAt, expiresAt: schema.invitations.expiresAt,
  }).from(schema.invitations).where(eq(schema.invitations.tokenHash, hashInviteToken(secret)))
  return row ? { id: row.id, email: row.email, state: invitationState(row) } : null
}

/** The refusal for an invitation that does not work (unknown and revoked look the same), or nothing when it works. */
export function invitationError(found: { state: InvitationState } | null) {
  const code = invitationProblem(found ? found.state : 'unknown')
  if (!code) return null
  return fail(403, code, code === 'invite.used' ? 'This invitation was already used' : code === 'invite.expired' ? 'This invitation has expired' : 'This invitation is not valid')
}

/** The signed-in account when it is one of NUXT_OPERATOR_EMAILS with a confirmed address; else 403. */
export async function requireOperatorAccount(event: H3Event): Promise<Me> {
  const me = await requireUser(event)
  if (!isOperatorAccount(me, operatorEmails())) throw fail(403, 'operatorOnly', 'Only the operator may do this')
  return me
}

export function isOperatorMe(me: Me): boolean {
  return isOperatorAccount(me, operatorEmails())
}

/** Whether this account came in through an invitation. */
export async function cameByInvitation(userId: string): Promise<boolean> {
  const [row] = await useDb().select({ id: schema.invitations.id }).from(schema.invitations).where(eq(schema.invitations.usedBy, userId)).limit(1)
  return !!row
}

/** Websites are made by accounts that came in through an invitation, and by the operator, where sign-up is by invitation. 403 for anybody else. */
export async function requireMaySiteInInviteMode(me: Me): Promise<void> {
  if (signupMode() !== 'invite') return
  if (isOperatorMe(me) || await cameByInvitation(me.id)) return
  throw fail(403, 'sites.inviteOnly', 'Websites are made by invitation for now')
}
