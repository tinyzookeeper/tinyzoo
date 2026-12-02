import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// The operator's routes prove themselves with a bearer token (cloud/server/utils/operator.ts).
// Nitro's helpers are globals in the server; here they are given as small stand-ins.

// Loaded by a computed path: the account app's server files are typed by Nuxt, not by this project.
const operatorFile = '../../cloud/server/utils/operator'
let requireOperator: (event: any) => void
beforeAll(async () => { requireOperator = (await import(/* @vite-ignore */ operatorFile)).requireOperator })

const TOKEN = 'the-operators-token-0123456789abcdef-long'
const IP = '203.0.113.9'

// The limits of cloud/server/utils/auth.ts (failed tries by key, the last 50 kept).
const attempts = new Map<string, number[]>()
const isLimited = (key: string, max: number, windowMs: number) => (attempts.get(key) ?? []).filter((t) => Date.now() - t < windowMs).length >= max
const noteFailure = (key: string) => { attempts.set(key, [...(attempts.get(key) ?? []), Date.now()].slice(-50)) }
const clearAttempts = (key: string) => { attempts.delete(key) }
const fail = (statusCode: number, code: string, message: string) => Object.assign(new Error(message), { statusCode, data: { code } })
const clientIp = (e: any): string => e.ip ?? 'unknown'

const event = (bearer: string | undefined, ip = IP) => ({ bearer, ip }) as any

beforeEach(() => {
  clearAttempts(`operator:${IP}`)
  vi.stubGlobal('useRuntimeConfig', () => ({ operatorToken: TOKEN }))
  vi.stubGlobal('getRequestHeader', (e: any) => (e.bearer === undefined ? undefined : `Bearer ${e.bearer}`))
  vi.stubGlobal('getRequestIP', (e: any) => e.ip)
  vi.stubGlobal('createError', (o: any) => Object.assign(new Error(o.statusMessage), o))
  vi.stubGlobal('fail', fail)
  vi.stubGlobal('clientIp', clientIp)
  vi.stubGlobal('isLimited', isLimited)
  vi.stubGlobal('noteFailure', noteFailure)
  vi.stubGlobal('clearAttempts', clearAttempts)
})
afterEach(() => { vi.unstubAllGlobals() })

const status = (e: any): number | null => { try { requireOperator(e); return null } catch (err: any) { return err.statusCode } }

describe('requireOperator', () => {
  it('is not there without the setting, and refuses a wrong or missing token', () => {
    expect(status(event(TOKEN))).toBeNull()
    expect(status(event('wrong'))).toBe(401)
    expect(status(event(undefined))).toBe(401)
    vi.stubGlobal('useRuntimeConfig', () => ({ operatorToken: '' }))
    expect(status(event(TOKEN))).toBe(404)
  })

  it('lets the operator in with the right token while other people from the same address fail', () => {
    for (let i = 0; i < 200; i++) status(event('guess-' + i))
    expect(status(event('one-more-guess'))).toBe(429)
    expect(status(event(TOKEN))).toBeNull()
  })

  it('is not filled by requests that carry the right token', () => {
    for (let i = 0; i < 500; i++) expect(status(event(TOKEN))).toBeNull()
    expect(status(event('wrong'))).toBe(401)
  })

  it('counts failures by the client address, not by the proxy in front', () => {
    for (let i = 0; i < 200; i++) status(event('guess-' + i, '198.51.100.1'))
    expect(status(event('wrong', '198.51.100.2'))).toBe(401)
    clearAttempts('operator:198.51.100.1')
  })
})
