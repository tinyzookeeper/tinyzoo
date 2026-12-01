import { createHash, timingSafeEqual } from 'node:crypto'
import type { H3Event } from 'h3'

// The operator's routes (/api/operator/**): for whoever runs the platform, never for an account.
// They prove themselves with NUXT_OPERATOR_TOKEN as a bearer token; without that setting they
// do not exist (404). No cookie is read, so the cookie's guard (middleware/csrf.ts) has nothing
// to protect here; the JSON rule still holds.

const digest = (value: string) => createHash('sha256').update(value, 'utf8').digest()

export function requireOperator(event: H3Event): void {
  const token = String(useRuntimeConfig().operatorToken || '')
  if (token.length < 32) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  const said = (getRequestHeader(event, 'authorization') || '').replace(/^Bearer\s+/i, '')
  if (tooManyAttempts(`operator:${getRequestIP(event) ?? ''}`, 60, 60_000)) throw fail(429, 'tooMany', 'Too many attempts, try again later')
  if (!said || !timingSafeEqual(digest(said), digest(token))) throw fail(401, 'operatorOnly', 'The operator\'s token is missing or wrong')
}
