import { describe, expect, it } from 'vitest'
import {
  inviteAllowsEmail, inviteDays, invitationProblem, invitationState, isOperatorAccount, parseOperatorEmails, parseSignupMode,
} from '../../cloud/shared/invitations'
import { hashInviteToken, looksLikeInviteToken, newInviteToken } from '../../cloud/server/utils/inviteToken'

// The invite-only start of the account service: the mode, the states an invitation passes
// through, and the secret of its link.

describe('NUXT_SIGNUP', () => {
  it('is open unless it says otherwise', () => {
    for (const v of [undefined, null, '', '  ', 'open', 'OPEN', 'anything else']) expect(parseSignupMode(v), String(v)).toBe('open')
  })

  it('knows closed and invite, in any case and with spaces', () => {
    expect(parseSignupMode('closed')).toBe('closed')
    expect(parseSignupMode(' Closed ')).toBe('closed')
    expect(parseSignupMode('invite')).toBe('invite')
    expect(parseSignupMode('INVITE')).toBe('invite')
  })
})

describe('an invitation\'s state', () => {
  const now = new Date('2026-12-04T12:00:00Z')
  const later = new Date('2026-12-10T12:00:00Z')
  const earlier = new Date('2026-12-01T12:00:00Z')

  it('is open until it is used, runs out or is revoked', () => {
    expect(invitationState({ usedAt: null, revokedAt: null, expiresAt: later }, now)).toBe('open')
    expect(invitationState({ usedAt: earlier, revokedAt: null, expiresAt: later }, now)).toBe('used')
    expect(invitationState({ usedAt: null, revokedAt: null, expiresAt: earlier }, now)).toBe('expired')
    expect(invitationState({ usedAt: null, revokedAt: earlier, expiresAt: later }, now)).toBe('revoked')
  })

  it('has run out exactly at its time', () => {
    expect(invitationState({ usedAt: null, revokedAt: null, expiresAt: now }, now)).toBe('expired')
  })

  it('counts a used one as used even after it ran out, and a revoked one as revoked first', () => {
    expect(invitationState({ usedAt: earlier, revokedAt: null, expiresAt: earlier }, now)).toBe('used')
    expect(invitationState({ usedAt: earlier, revokedAt: earlier, expiresAt: later }, now)).toBe('revoked')
  })

  it('gives the person a code, and an unknown or revoked one looks the same', () => {
    expect(invitationProblem('open')).toBeNull()
    expect(invitationProblem('used')).toBe('invite.used')
    expect(invitationProblem('expired')).toBe('invite.expired')
    expect(invitationProblem('revoked')).toBe('invite.invalid')
    expect(invitationProblem('unknown')).toBe('invite.invalid')
  })
})

describe('how long an invitation lasts', () => {
  it('is 14 days by default and between 1 and 60', () => {
    expect(inviteDays(undefined)).toBe(14)
    expect(inviteDays('')).toBe(14)
    expect(inviteDays('abc')).toBe(14)
    expect(inviteDays(7)).toBe(7)
    expect(inviteDays('30')).toBe(30)
    expect(inviteDays(0)).toBe(1)
    expect(inviteDays(-5)).toBe(1)
    expect(inviteDays(400)).toBe(60)
    expect(inviteDays(2.9)).toBe(2)
  })
})

describe('the address of an invitation', () => {
  it('is any address when none is named, else that one in any case', () => {
    expect(inviteAllowsEmail(null, 'a@b.cz')).toBe(true)
    expect(inviteAllowsEmail('Anna@Example.cz', 'anna@example.cz')).toBe(true)
    expect(inviteAllowsEmail('anna@example.cz', ' anna@example.cz ')).toBe(true)
    expect(inviteAllowsEmail('anna@example.cz', 'petr@example.cz')).toBe(false)
  })
})

describe('the operator\'s accounts', () => {
  it('are listed by address, any case, separated by commas', () => {
    expect(parseOperatorEmails(' Owner@Example.cz, second@example.cz ;third@example.cz')).toEqual(['owner@example.cz', 'second@example.cz', 'third@example.cz'])
    expect(parseOperatorEmails('')).toEqual([])
    expect(parseOperatorEmails(undefined)).toEqual([])
  })

  it('count only when the address is listed and confirmed', () => {
    const listed = ['owner@example.cz']
    const when = new Date()
    expect(isOperatorAccount({ email: 'Owner@example.cz', emailVerifiedAt: when }, listed)).toBe(true)
    expect(isOperatorAccount({ email: 'owner@example.cz', emailVerifiedAt: null }, listed)).toBe(false)
    expect(isOperatorAccount({ email: 'other@example.cz', emailVerifiedAt: when }, listed)).toBe(false)
    expect(isOperatorAccount({ email: 'owner@example.cz', emailVerifiedAt: when }, [])).toBe(false)
  })
})

describe('the secret of an invitation link', () => {
  it('is 32 random bytes in base64url, different every time', () => {
    const a = newInviteToken()
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(newInviteToken()).not.toBe(a)
    expect(looksLikeInviteToken(a)).toBe(true)
  })

  it('is stored as its SHA-256 only', () => {
    const secret = newInviteToken()
    const stored = hashInviteToken(secret)
    expect(stored).toMatch(/^[0-9a-f]{64}$/)
    expect(stored).not.toContain(secret)
    expect(hashInviteToken(secret)).toBe(stored)
    expect(hashInviteToken(newInviteToken())).not.toBe(stored)
    expect(hashInviteToken('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })

  it('is recognised by shape before the database is asked', () => {
    for (const bad of ['', 'short', 'x'.repeat(44), `${'a'.repeat(42)}!`, null, undefined, 42, {}]) expect(looksLikeInviteToken(bad), String(bad)).toBe(false)
  })
})
