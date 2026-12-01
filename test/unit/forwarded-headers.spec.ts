import { describe, expect, it } from 'vitest'
import { stripForwardedHost } from '../../packages/cms/shared/forwarded-headers'

// A client-sent X-Forwarded-Host must never reach code that trusts it (module caches keyed by origin).
describe('stripForwardedHost', () => {
  it('removes both headers when the proxy is not trusted, and says what was sent', () => {
    const headers: Record<string, unknown> = { host: 'a.example', 'x-forwarded-host': 'b.example, c.example', forwarded: 'host=b.example;proto=https', accept: '*/*' }
    expect(stripForwardedHost(headers, false)).toBe('b.example')
    expect(headers).toEqual({ host: 'a.example', accept: '*/*' })
  })
  it('keeps them when the deployment trusts its proxy', () => {
    const headers: Record<string, unknown> = { host: 'internal', 'x-forwarded-host': 'a.example' }
    expect(stripForwardedHost(headers, true)).toBe('a.example')
    expect(headers['x-forwarded-host']).toBe('a.example')
  })
  it('handles a missing header and an array value', () => {
    expect(stripForwardedHost({ host: 'a' }, false)).toBe('')
    const headers: Record<string, unknown> = { 'x-forwarded-host': ['b.example', 'c.example'] }
    expect(stripForwardedHost(headers, false)).toBe('b.example')
    expect(headers).toEqual({})
  })
  it('lets the host header decide afterwards (what a third-party cache then sees)', () => {
    const headers: Record<string, unknown> = { host: 'a.example', 'x-forwarded-host': 'b.example' }
    stripForwardedHost(headers, false)
    expect(String(headers['x-forwarded-host'] || headers.host)).toBe('a.example')
  })
})
