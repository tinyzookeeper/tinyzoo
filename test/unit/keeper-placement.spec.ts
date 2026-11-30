import { describe, expect, it } from 'vitest'
import { addressOf, normalizeAddress, placeSites } from '../../keeper/shared/placement'
import type { PlacementEntry, PlacementHost, PlacementSite } from '../../keeper/shared/placement'

// Which site runs in which enclosure (keeper/shared/placement.ts).

describe('addressOf', () => {
  it('is the host name, lower case, without port or trailing dot', () => {
    expect(addressOf('https://Example.com/path?x=1')).toBe('example.com')
    expect(addressOf('https://example.com:8443/')).toBe('example.com')
    expect(addressOf('https://example.com./')).toBe('example.com')
    expect(addressOf('https://www.example.com')).toBe('www.example.com')
  })

  it('is empty for what is not a URL', () => {
    expect(addressOf('')).toBe('')
    expect(addressOf('example.com')).toBe('')
    expect(addressOf('nonsense')).toBe('')
  })
})

describe('normalizeAddress', () => {
  it('accepts a bare host, a URL, upper case, a port and a trailing dot', () => {
    expect(normalizeAddress('example.com')).toBe('example.com')
    expect(normalizeAddress('https://example.com/x/y')).toBe('example.com')
    expect(normalizeAddress('EXAMPLE.com.')).toBe('example.com')
    expect(normalizeAddress('example.com:8080')).toBe('example.com')
    expect(normalizeAddress('example.com/path?x#y')).toBe('example.com')
    expect(normalizeAddress('  www.Example.com ')).toBe('www.example.com')
    expect(normalizeAddress('xn--caf-dma.example.com')).toBe('xn--caf-dma.example.com')
  })

  it('refuses what is not a public host name', () => {
    for (const bad of ['', '   ', 'foo', 'localhost', 'exa mple.com', 'example..com', '.example.com', '-a.example.com', 'a_b.example.com', `${'a'.repeat(64)}.com`, 'https://']) {
      expect(normalizeAddress(bad), JSON.stringify(bad)).toBeNull()
    }
    expect(normalizeAddress(`${'a'.repeat(63)}.com`)).toBe(`${'a'.repeat(63)}.com`)
  })
})

const site = (id: string, url: string, host: PlacementSite['host'] = null, visible = true): PlacementSite => ({ id, url, visible, host })
const hosts: PlacementHost[] = [
  { id: 'h1', slug: 'clients', designIds: ['alpha', 'beta'] },
  { id: 'h2', slug: 'others', designIds: ['gamma'] },
]
const entry = (id: string, hostId: string, address: string, design: string): PlacementEntry => ({ id, hostId, address, design })

describe('placeSites', () => {
  it('rule 1: an entry finds its site by address', () => {
    const r = placeSites(hosts, [site('s1', 'https://alpha.example.com/')], [entry('e1', 'h1', 'alpha.example.com', 'alpha')])
    expect(r.unknown).toEqual([])
    expect(r.placements).toEqual([
      {
        hostId: 'h1', siteId: 's1', visible: true, address: 'alpha.example.com', design: 'alpha',
        by: ['list'], placementId: 'e1', reportedHost: null, problems: [],
      },
    ])
  })

  it('rule 1: no site is not-watched, and counts as visible', () => {
    const r = placeSites(hosts, [], [entry('e1', 'h1', 'alpha.example.com', 'alpha')])
    expect(r.placements[0]).toMatchObject({ siteId: null, visible: true, by: ['list'], problems: ['not-watched'] })
  })

  it('rule 1: the first site by id wins when several share an address', () => {
    const r = placeSites(hosts, [site('s2', 'https://alpha.example.com'), site('s1', 'https://alpha.example.com/en')], [entry('e1', 'h1', 'alpha.example.com', 'alpha')])
    expect(r.placements[0]!.siteId).toBe('s1')
  })

  it('rule 1: a site naming another enclosure is elsewhere', () => {
    const r = placeSites(hosts, [site('s1', 'https://alpha.example.com', { id: 'others', design: 'gamma' })], [entry('e1', 'h1', 'alpha.example.com', 'alpha')])
    expect(r.placements).toHaveLength(2)
    const mine = r.placements.find((p) => p.hostId === 'h1')!
    expect(mine).toMatchObject({ by: ['list'], problems: ['elsewhere'], reportedHost: 'others', design: 'alpha' })
    // the site's own word places it in the other enclosure too
    expect(r.placements.find((p) => p.hostId === 'h2')).toMatchObject({ by: ['status'], design: 'gamma', problems: [] })
  })

  it('rule 1: a site naming this enclosure counts by list and status; a different design is design-differs', () => {
    const same = placeSites(hosts, [site('s1', 'https://alpha.example.com', { id: 'clients', design: 'alpha' })], [entry('e1', 'h1', 'alpha.example.com', 'alpha')])
    expect(same.placements).toEqual([expect.objectContaining({ by: ['list', 'status'], problems: [], placementId: 'e1', reportedHost: 'clients' })])
    const differs = placeSites(hosts, [site('s1', 'https://alpha.example.com', { id: 'clients', design: 'beta' })], [entry('e1', 'h1', 'alpha.example.com', 'alpha')])
    expect(differs.placements).toEqual([expect.objectContaining({ by: ['list', 'status'], design: 'beta', problems: ['design-differs'] })])
  })

  it('rule 2: a site naming an enclosure is placed by status alone', () => {
    const r = placeSites(hosts, [site('s1', 'https://beta.example.com', { id: 'clients', design: 'beta' })], [])
    expect(r.placements).toEqual([
      { hostId: 'h1', siteId: 's1', visible: true, address: 'beta.example.com', design: 'beta', by: ['status'], placementId: null, reportedHost: 'clients', problems: [] },
    ])
  })

  it('keeps hidden sites placed, with visible false', () => {
    const r = placeSites(hosts, [site('s1', 'https://beta.example.com', { id: 'clients', design: 'beta' }, false), site('s2', 'https://alpha.example.com', null, false)], [entry('e1', 'h1', 'alpha.example.com', 'alpha')])
    expect(r.placements.map((p) => [p.siteId, p.visible])).toEqual([['s2', false], ['s1', false]])
  })

  it('rule 3: a design the list does not have is design-missing', () => {
    const r = placeSites(hosts, [site('s1', 'https://beta.example.com', { id: 'clients', design: 'zeta' })], [entry('e1', 'h1', 'alpha.example.com', 'omega')])
    expect(r.placements.map((p) => p.problems)).toEqual([['not-watched', 'design-missing'], ['design-missing']])
  })

  it('rule 4: a site naming an unknown enclosure is unknown, not placed', () => {
    const r = placeSites(hosts, [site('s1', 'https://beta.example.com', { id: 'ghost', design: 'beta' }, false)], [])
    expect(r.placements).toEqual([])
    expect(r.unknown).toEqual([{ siteId: 's1', visible: false, host: 'ghost', design: 'beta' }])
  })

  it('rule 5: sorted by enclosure, then address', () => {
    const sites = [
      site('s1', 'https://c.example.com', { id: 'others', design: 'gamma' }),
      site('s2', 'https://b.example.com', { id: 'clients', design: 'alpha' }),
    ]
    const entries = [entry('e1', 'h1', 'a.example.com', 'alpha'), entry('e2', 'h2', 'a.example.com', 'gamma')]
    const r = placeSites(hosts, sites, entries)
    expect(r.placements.map((p) => `${p.hostId}:${p.address}`)).toEqual(['h1:a.example.com', 'h1:b.example.com', 'h2:a.example.com', 'h2:c.example.com'])
  })

  it('works with nothing at all', () => {
    expect(placeSites([], [], [])).toEqual({ placements: [], unknown: [] })
  })
})
