// Where the page cache keeps its pages: a storage driver for Nitro's `useStorage()` that holds them
// in this process's memory and nowhere else (the platform's file system is read-only, and a
// memory cap is the point). It is what Nitro's `defineCachedEventHandler` writes to and reads from.
//
//  - Least recently used goes first when a cap is reached: one for the whole process and one per
//    site (the site hash in the key says whose an entry is), so one site filling its share
//    never pushes another site's pages out.
//  - An entry older than `maxAgeMs` is gone, whatever the cache's own freshness says: a page
//    nobody asks for is not kept for hours and then shown.
//  - unstorage hands the driver strings, so a size is the length of the string.
import { pageCacheSiteOfKey } from './cmsPageCacheRules'

export interface PageCacheStoreOptions {
  /** Bytes for all sites together. */
  maxBytes: number
  /** Bytes for one site. */
  maxSiteBytes: number
  /** How long an entry may be kept, from when it was written. */
  maxAgeMs: number
  /** For tests. */
  now?: () => number
}

interface Entry {
  value: string
  bytes: number
  /** Whose it is (the site hash in its key), or '' for a key that names none. */
  site: string
  writtenAt: number
}

export interface PageCacheStore {
  /** The unstorage driver; mount it with `useStorage().mount(base, driver)`. */
  driver: Record<string, unknown>
  /** Entries and bytes per site hash, and the totals. */
  stats(): { total: { entries: number; bytes: number }; bySite: Map<string, { entries: number; bytes: number }> }
  /** Forget every entry of one site (its generation moved on: they can never be asked for again). */
  dropSite(siteHash: string): void
}

export function createPageCacheStore(options: PageCacheStoreOptions): PageCacheStore {
  const now = options.now ?? (() => Date.now())
  // A Map keeps its keys in the order they were added: the first is the least recently used, because a read adds the key again.
  const entries = new Map<string, Entry>()
  const siteBytes = new Map<string, number>()
  let totalBytes = 0
  let sweptAt = now()

  const remove = (key: string): void => {
    const entry = entries.get(key)
    if (!entry) return
    entries.delete(key)
    totalBytes -= entry.bytes
    const left = (siteBytes.get(entry.site) ?? 0) - entry.bytes
    if (left > 0) siteBytes.set(entry.site, left)
    else siteBytes.delete(entry.site)
  }

  const expired = (entry: Entry): boolean => now() - entry.writtenAt > options.maxAgeMs

  /** Drop what is too old. Looking at every entry costs a little, so it is done at most every ten seconds (a count for the operator always does). */
  const sweep = (force = false): void => {
    if (!force && now() - sweptAt < 10_000) return
    sweptAt = now()
    for (const [key, entry] of entries) if (expired(entry)) remove(key)
  }

  const evictFirst = (site?: string): boolean => {
    for (const [key, entry] of entries) {
      if (site !== undefined && entry.site !== site) continue
      remove(key)
      return true
    }
    return false
  }

  const driver = {
    name: 'tinyzoo-page-cache',
    options,
    hasItem(key: string): boolean {
      const entry = entries.get(key)
      return !!entry && !expired(entry)
    },
    getItem(key: string): string | null {
      const entry = entries.get(key)
      if (!entry) return null
      if (expired(entry)) { remove(key); return null }
      entries.delete(key)
      entries.set(key, entry)
      return entry.value
    },
    setItem(key: string, value: unknown): void {
      remove(key)
      sweep()
      const text = typeof value === 'string' ? value : String(value)
      const bytes = text.length
      // A page larger than a whole share is not kept; there would be nothing else left beside it.
      if (bytes > options.maxSiteBytes || bytes > options.maxBytes) return
      const site = pageCacheSiteOfKey(key) ?? ''
      entries.set(key, { value: text, bytes, site, writtenAt: now() })
      totalBytes += bytes
      siteBytes.set(site, (siteBytes.get(site) ?? 0) + bytes)
      while ((siteBytes.get(site) ?? 0) > options.maxSiteBytes && evictFirst(site)) { /* the oldest of this site */ }
      while (totalBytes > options.maxBytes && evictFirst()) { /* the oldest of all */ }
    },
    removeItem(key: string): void { remove(key) },
    getKeys(): string[] { return [...entries.keys()] },
    clear(): void { entries.clear(); siteBytes.clear(); totalBytes = 0 },
    dispose(): void { entries.clear(); siteBytes.clear(); totalBytes = 0 },
  }

  return {
    driver,
    stats() {
      sweep(true)
      const bySite = new Map<string, { entries: number; bytes: number }>()
      for (const entry of entries.values()) {
        const at = bySite.get(entry.site) ?? { entries: 0, bytes: 0 }
        at.entries++
        at.bytes += entry.bytes
        bySite.set(entry.site, at)
      }
      return { total: { entries: entries.size, bytes: totalBytes }, bySite }
    },
    dropSite(siteHash) {
      for (const [key, entry] of entries) if (entry.site === siteHash) remove(key)
    },
  }
}
