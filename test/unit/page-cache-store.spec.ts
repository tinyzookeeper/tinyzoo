import { describe, expect, it } from 'vitest'
import { pageCacheKey, pageCacheSiteHash } from '../../packages/cms/server/utils/cmsPageCacheRules'
import { createPageCacheStore } from '../../packages/cms/server/utils/cmsPageCacheStore'

// The memory store the page cache writes to (through Nitro's storage): caps for the whole
// process and for one site, least recently used first, nothing older than ten minutes.

const MIN = 60_000
/** A key the way unstorage hands it to the driver: the storage's own prefix, the cache's key, a suffix. */
const keyOf = (site: string, path: string, generation = 1) => `tinyzoo:pages:${pageCacheKey(site, generation, { path, headers: { host: `${site}.test` } })}.json`
/** A value of `n` characters. */
const page = (n: number) => 'x'.repeat(n)

function store(over: Partial<{ maxBytes: number; maxSiteBytes: number; maxAgeMs: number }> = {}) {
  const clock = { now: 1_000_000 }
  const s = createPageCacheStore({ maxBytes: 1000, maxSiteBytes: 400, maxAgeMs: 10 * MIN, now: () => clock.now, ...over })
  const driver = s.driver as { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void; hasItem(k: string): boolean; getKeys(): string[]; clear(): void }
  return { s, driver, clock }
}

describe('the page cache store', () => {
  it('keeps what it is given and counts its size in characters', () => {
    const { s, driver } = store()
    driver.setItem(keyOf('a', '/'), page(120))
    driver.setItem(keyOf('a', '/x'), page(80))
    expect(driver.getItem(keyOf('a', '/'))).toBe(page(120))
    expect(driver.hasItem(keyOf('a', '/x'))).toBe(true)
    expect(driver.getItem(keyOf('a', '/missing'))).toBeNull()
    expect(s.stats().total).toEqual({ entries: 2, bytes: 200 })
    expect(s.stats().bySite.get(pageCacheSiteHash('a'))).toEqual({ entries: 2, bytes: 200 })
  })

  it('replaces an entry written again and counts it once', () => {
    const { s, driver } = store()
    driver.setItem(keyOf('a', '/'), page(100))
    driver.setItem(keyOf('a', '/'), page(60))
    expect(s.stats().total).toEqual({ entries: 1, bytes: 60 })
    driver.removeItem(keyOf('a', '/'))
    expect(s.stats().total).toEqual({ entries: 0, bytes: 0 })
  })

  describe('the cap for the whole process', () => {
    it('drops the least recently used entries first', () => {
      const { s, driver } = store({ maxBytes: 300, maxSiteBytes: 300 })
      driver.setItem(keyOf('a', '/1'), page(100))
      driver.setItem(keyOf('b', '/2'), page(100))
      driver.setItem(keyOf('c', '/3'), page(100))
      // Reading /1 makes it the most recently used: the next one dropped is /2.
      expect(driver.getItem(keyOf('a', '/1'))).not.toBeNull()
      driver.setItem(keyOf('d', '/4'), page(100))
      expect(driver.getItem(keyOf('b', '/2'))).toBeNull()
      expect(driver.getItem(keyOf('a', '/1'))).not.toBeNull()
      expect(driver.getItem(keyOf('c', '/3'))).not.toBeNull()
      expect(driver.getItem(keyOf('d', '/4'))).not.toBeNull()
      expect(s.stats().total.bytes).toBe(300)
    })

    it('drops as many as it takes', () => {
      const { s, driver } = store({ maxBytes: 300, maxSiteBytes: 300 })
      for (const n of [1, 2, 3]) driver.setItem(keyOf(`s${n}`, '/'), page(100))
      driver.setItem(keyOf('big', '/'), page(250))
      expect(s.stats().total).toEqual({ entries: 1, bytes: 250 })
    })

    it('never holds more than the cap, whatever is written', () => {
      const { s, driver } = store({ maxBytes: 500, maxSiteBytes: 200 })
      for (let i = 0; i < 200; i++) {
        driver.setItem(keyOf(`s${i % 7}`, `/p${i}`), page(10 + (i * 37) % 90))
        expect(s.stats().total.bytes).toBeLessThanOrEqual(500)
      }
    })
  })

  describe('the cap for one site', () => {
    it('drops that site\'s least recently used entries first', () => {
      const { s, driver } = store({ maxBytes: 10_000, maxSiteBytes: 300 })
      driver.setItem(keyOf('a', '/1'), page(100))
      driver.setItem(keyOf('a', '/2'), page(100))
      driver.setItem(keyOf('a', '/3'), page(100))
      expect(driver.getItem(keyOf('a', '/1'))).not.toBeNull()
      driver.setItem(keyOf('a', '/4'), page(100))
      expect(driver.getItem(keyOf('a', '/2'))).toBeNull()
      expect(driver.getItem(keyOf('a', '/1'))).not.toBeNull()
      expect(s.stats().bySite.get(pageCacheSiteHash('a'))).toEqual({ entries: 3, bytes: 300 })
    })

    it('one site filling its share does not push another\'s entries out', () => {
      const { s, driver } = store({ maxBytes: 1000, maxSiteBytes: 300 })
      driver.setItem(keyOf('b', '/home'), page(100))
      driver.setItem(keyOf('b', '/news'), page(100))
      // Site A writes far more than its share, and more than the rest of the whole cap.
      for (let i = 0; i < 40; i++) driver.setItem(keyOf('a', `/p${i}`), page(100))
      expect(driver.getItem(keyOf('b', '/home'))).toBe(page(100))
      expect(driver.getItem(keyOf('b', '/news'))).toBe(page(100))
      expect(s.stats().bySite.get(pageCacheSiteHash('a'))!.bytes).toBeLessThanOrEqual(300)
      expect(s.stats().bySite.get(pageCacheSiteHash('b'))).toEqual({ entries: 2, bytes: 200 })
    })

    it('a page larger than a site\'s whole share is not kept, and what was there under its key goes', () => {
      const { s, driver } = store({ maxBytes: 1000, maxSiteBytes: 300 })
      driver.setItem(keyOf('a', '/'), page(100))
      driver.setItem(keyOf('a', '/'), page(301))
      expect(driver.getItem(keyOf('a', '/'))).toBeNull()
      expect(s.stats().total).toEqual({ entries: 0, bytes: 0 })
    })
  })

  describe('time', () => {
    it('an entry older than the time it may be kept is gone, though it was read since', () => {
      const { s, driver, clock } = store()
      driver.setItem(keyOf('a', '/'), page(100))
      clock.now += 9 * MIN
      expect(driver.getItem(keyOf('a', '/'))).not.toBeNull()
      clock.now += 2 * MIN
      expect(driver.hasItem(keyOf('a', '/'))).toBe(false)
      expect(driver.getItem(keyOf('a', '/'))).toBeNull()
      expect(s.stats().total).toEqual({ entries: 0, bytes: 0 })
    })

    it('an old entry nobody asks for leaves the count and frees its bytes', () => {
      const { s, driver, clock } = store()
      driver.setItem(keyOf('a', '/old'), page(100))
      clock.now += 11 * MIN
      driver.setItem(keyOf('a', '/new'), page(50))
      expect(s.stats().total).toEqual({ entries: 1, bytes: 50 })
      expect(driver.getKeys()).toEqual([keyOf('a', '/new')])
    })

    it('the age counts from when it was written, not from when it was last read', () => {
      const { driver, clock } = store()
      driver.setItem(keyOf('a', '/'), page(10))
      for (let i = 0; i < 12; i++) {
        clock.now += MIN
        driver.getItem(keyOf('a', '/'))
      }
      expect(driver.getItem(keyOf('a', '/'))).toBeNull()
    })
  })

  it('forgets every entry of one site at once, and no other', () => {
    const { s, driver } = store()
    driver.setItem(keyOf('a', '/1'), page(10))
    driver.setItem(keyOf('a', '/2', 5), page(10))
    driver.setItem(keyOf('b', '/1'), page(10))
    s.dropSite(pageCacheSiteHash('a'))
    expect(s.stats().total).toEqual({ entries: 1, bytes: 10 })
    expect(driver.getItem(keyOf('b', '/1'))).not.toBeNull()
  })

  it('clear empties it', () => {
    const { s, driver } = store()
    driver.setItem(keyOf('a', '/1'), page(10))
    driver.clear()
    expect(s.stats().total).toEqual({ entries: 0, bytes: 0 })
  })
})
