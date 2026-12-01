import { describe, expect, it } from 'vitest'
import { memoryGlance, restartedWithoutDeploy } from '../../keeper/shared/restarts'
import { appLabel, appMemory, appSitesLine, groupByApp, namesLine, sharedAppOf } from '../../keeper/shared/sharedApp'

// Sites that run in one shared app (an enclosure): Keeper shows the app's restart, memory and
// outage once, with its sites (keeper/shared/sharedApp.ts).

const MB = 1024 * 1024
const instance = { startedAt: '2026-12-01T10:00:00.000Z', id: '6f1c0b0e-1a2b-4c3d-8e9f-0a1b2c3d4e5f' }

describe('sharedAppOf', () => {
  it('names the enclosure a site in multi mode reports, with how many sites it serves', () => {
    expect(sharedAppOf({ instance, host: { id: 'clients', design: 'alpha', sites: 5 } })).toEqual({ id: 'clients', sites: 5 })
  })

  it('is null for a site that runs alone: no host, an older status, or an app of one site', () => {
    expect(sharedAppOf({ instance })).toBeNull()
    expect(sharedAppOf(null)).toBeNull()
    expect(sharedAppOf({ instance, host: { id: 'clients', design: 'alpha', sites: 1 } })).toBeNull()
  })

  it('keeps an app from an older tinyzoo that does not say its site count', () => {
    expect(sharedAppOf({ instance, host: { id: 'clients', design: 'alpha' } })).toEqual({ id: 'clients', sites: null })
  })

  it('falls back to the process for an app without an id of its own', () => {
    expect(sharedAppOf({ instance, host: { id: '', design: 'alpha', sites: 3 } })).toEqual({ id: `process:${instance.id}`, sites: 3 })
    expect(sharedAppOf({ instance: { startedAt: instance.startedAt }, host: { id: '', design: 'alpha', sites: 3 } })).toBeNull()
  })
})

describe('groupByApp', () => {
  const sites = [
    { name: 'a', app: 'clients' },
    { name: 'solo', app: null },
    { name: 'b', app: 'clients' },
    { name: 'c', app: 'other' },
    { name: 'd', app: 'clients' },
  ]

  it('puts the sites of one app together, in the order first seen, and leaves the rest one by one', () => {
    const groups = groupByApp(sites, (s) => s.app)
    expect(groups.map((g) => [g.app, g.items.map((s) => s.name)])).toEqual([
      ['clients', ['a', 'b', 'd']],
      [null, ['solo']],
      // One site of an app is not grouped: it may be that site alone (its own database down).
      [null, ['c']],
    ])
  })

  it('groups even one site of an app when asked (a restart or memory is the app\'s anyway)', () => {
    expect(groupByApp(sites, (s) => s.app, 1).map((g) => g.app)).toEqual(['clients', null, 'other'])
  })
})

describe('words', () => {
  it('names a few sites, then counts the rest', () => {
    expect(namesLine(['a'])).toBe('a')
    expect(namesLine(['a', 'b'])).toBe('a and b')
    expect(namesLine(['a', 'b', 'c', 'd'])).toBe('a, b, c and d')
    expect(namesLine(['a', 'b', 'c', 'd', 'e', 'f'])).toBe('a, b, c, d and 2 more')
  })

  it('says the app and how many of its sites Keeper watches', () => {
    expect(appLabel('clients')).toBe('the shared app clients')
    expect(appLabel('process:x')).toBe('the shared app')
    expect(appSitesLine(5, 5)).toBe('5 sites')
    expect(appSitesLine(3, 5)).toBe('3 of its 5 sites')
    expect(appSitesLine(1, null)).toBe('1 site')
  })
})

describe('appMemory', () => {
  it('takes the fullest reading of the app\'s sites (they read the same process at different moments)', () => {
    const early = memoryGlance({ rss: 300 * MB, limit: 1024 * MB, peak: 400 * MB })
    const late = memoryGlance({ rss: 820 * MB, limit: 1024 * MB, peak: 850 * MB })
    expect(appMemory([early, null, late])).toBe(late)
    expect(appMemory([late, early])!.percent).toBe(83)
  })

  it('without a limit, the largest', () => {
    const a = memoryGlance({ rss: 200 * MB, limit: null, peak: null })
    const b = memoryGlance({ rss: 260 * MB, limit: null, peak: null })
    expect(appMemory([a, b])).toBe(b)
    expect(appMemory([])).toBeNull()
  })
})

describe('one restart of a shared app', () => {
  it('is a restart without a deploy for each of its sites, at the same moment (the monitor writes it down once)', () => {
    const before = { startedAt: '2026-12-01T09:00:00.000Z', build: 'b1', at: '2026-12-01T09:55:00.000Z' }
    const after = { startedAt: '2026-12-01T10:00:00.000Z', build: 'b1' }
    const sites = ['a', 'b', 'c'].map(() => restartedWithoutDeploy(before, after))
    expect(sites).toEqual([true, true, true])
  })
})
