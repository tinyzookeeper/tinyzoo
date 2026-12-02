import { createHash, timingSafeEqual } from 'node:crypto'
import type { H3Event } from 'h3'

// The operator's routes (/api/operator/**): for whoever runs the platform, never for an account.
// They prove themselves with NUXT_OPERATOR_TOKEN as a bearer token; without that setting they
// do not exist (404). No cookie is read, so the cookie's guard (middleware/csrf.ts) has nothing
// to protect here; the JSON rule still holds. Failed tries are counted by the client address
// (40 a minute); a request with the right token is never counted or refused.

const digest = (value: string) => createHash('sha256').update(value, 'utf8').digest()

export function requireOperator(event: H3Event): void {
  const token = String(useRuntimeConfig().operatorToken || '')
  if (token.length < 32) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  const said = (getRequestHeader(event, 'authorization') || '').replace(/^Bearer\s+/i, '')
  // The right token always gets in: only failed tries fill the limit, so nobody can lock the operator out by guessing from the same address.
  if (said && timingSafeEqual(digest(said), digest(token))) return
  const key = `operator:${clientIp(event)}`
  const limited = isLimited(key, 40, 60_000)
  noteFailure(key)
  if (limited) throw fail(429, 'tooMany', 'Too many attempts, try again later')
  throw fail(401, 'operatorOnly', 'The operator\'s token is missing or wrong')
}
