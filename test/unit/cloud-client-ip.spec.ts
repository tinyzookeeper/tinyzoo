import { describe, expect, it } from 'vitest'
import { pickClientIp } from '../../cloud/shared/clientIp'

describe('the account app reads the visitor address the gateway added', () => {
  it('takes the rightmost entry behind one proxy, whatever the client put before it', () => {
    expect(pickClientIp('203.0.113.9', '10.0.0.2', 1)).toBe('203.0.113.9')
    // A client that sends its own header cannot pick the address a limit counts.
    expect(pickClientIp('1.1.1.1, 203.0.113.9', '10.0.0.2', 1)).toBe('203.0.113.9')
    expect(pickClientIp('1.1.1.1, 2.2.2.2, 203.0.113.9', '10.0.0.2', 1)).toBe('203.0.113.9')
  })

  it('counts more proxies from the right, and uses the socket with none or without the header', () => {
    expect(pickClientIp('1.1.1.1, 203.0.113.9, 10.0.0.7', '10.0.0.2', 2)).toBe('203.0.113.9')
    expect(pickClientIp('1.1.1.1', '10.0.0.2', 0)).toBe('10.0.0.2')
    expect(pickClientIp(undefined, '10.0.0.2', 1)).toBe('10.0.0.2')
    expect(pickClientIp(undefined, undefined, 1)).toBe('unknown')
  })
})
