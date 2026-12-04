import { createHash, randomBytes } from 'node:crypto'

// The secret of an invitation link: 32 random bytes, base64url. The database keeps its SHA-256 only.

/** A new secret for an invitation link. */
export const newInviteToken = (): string => randomBytes(32).toString('base64url')

/** What is stored for a secret. */
export const hashInviteToken = (secret: string): string => createHash('sha256').update(secret).digest('hex')

/** Whether a text could be a secret made by newInviteToken (the right alphabet and length): a cheap look before the database is asked. */
export const looksLikeInviteToken = (secret: unknown): secret is string => typeof secret === 'string' && /^[A-Za-z0-9_-]{43}$/.test(secret)
