// The invite-only start: how the account service decides who may make an account, and what an
// invitation is. Pure checks only; the database and the routes are in server/utils/invitations.ts.

export type SignupMode = 'open' | 'closed' | 'invite'

/** NUXT_SIGNUP: 'closed' (nobody), 'invite' (only with an invitation); anything else, empty included, is open. */
export function parseSignupMode(value: unknown): SignupMode {
  const v = String(value ?? '').trim().toLowerCase()
  return v === 'closed' || v === 'invite' ? v : 'open'
}

export type InvitationState = 'open' | 'used' | 'expired' | 'revoked'

export interface InvitationRow { usedAt: Date | null; revokedAt: Date | null; expiresAt: Date }

/** Where an invitation stands. A revoked one counts as revoked even when it was used or has run out. */
export function invitationState(row: InvitationRow, now: Date = new Date()): InvitationState {
  if (row.revokedAt) return 'revoked'
  if (row.usedAt) return 'used'
  if (row.expiresAt.getTime() <= now.getTime()) return 'expired'
  return 'open'
}

/** The error code a person gets for an invitation that does not work (the page puts it into words). */
export function invitationProblem(state: InvitationState | 'unknown'): 'invite.invalid' | 'invite.used' | 'invite.expired' | null {
  if (state === 'open') return null
  if (state === 'used') return 'invite.used'
  if (state === 'expired') return 'invite.expired'
  return 'invite.invalid'
}

export const INVITE_DAYS_DEFAULT = 14
export const INVITE_DAYS_MAX = 60

/** How many days an invitation lasts: 1 to 60, 14 when nothing sensible was given. */
export function inviteDays(value: unknown): number {
  const n = Number(value)
  if (value === undefined || value === null || value === '' || !Number.isFinite(n)) return INVITE_DAYS_DEFAULT
  return Math.min(INVITE_DAYS_MAX, Math.max(1, Math.floor(n)))
}

/** NUXT_OPERATOR_EMAILS: the addresses (comma-separated, any case) of the accounts that run the platform. */
export function parseOperatorEmails(value: unknown): string[] {
  return String(value ?? '').split(/[,;\s]+/).map((e) => e.trim().toLowerCase()).filter(Boolean)
}

/** Whether an account is an operator: its address is in the list and confirmed. */
export function isOperatorAccount(account: { email: string; emailVerifiedAt: Date | null }, listed: string[]): boolean {
  return !!account.emailVerifiedAt && listed.includes(account.email.trim().toLowerCase())
}

/** Whether the address a person types is the one an invitation names (nothing named: any address). */
export function inviteAllowsEmail(invited: string | null, typed: string): boolean {
  return !invited || invited.trim().toLowerCase() === typed.trim().toLowerCase()
}

/** An invitation as the operator sees it. Never holds the link: that is shown once, when it is made. */
export interface InvitationView {
  id: string
  email: string | null
  note: string | null
  state: InvitationState
  createdAt: string
  expiresAt: string
  usedAt: string | null
  usedByEmail: string | null
}

/** What making an invitation answers: the link is shown once. */
export interface InvitationCreated {
  invitation: { id: string; email: string | null; note: string | null; expiresAt: string }
  url: string
}
