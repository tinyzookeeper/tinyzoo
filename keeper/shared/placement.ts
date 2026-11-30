// Which site runs in which enclosure. Two sources say it: the site's own status (`host`) and the
// enclosure's list of addresses in Keeper. Pure functions: the API, the MCP tools and the unit
// tests call them.

export type PlacementProblem = 'design-missing' | 'elsewhere' | 'design-differs' | 'not-watched'

/** The host name of a site's URL, lower case, without port; '' when not a URL. */
export function addressOf(url: string): string {
  try {
    const host = new URL(url).hostname.toLowerCase()
    return host.endsWith('.') ? host.slice(0, -1) : host
  } catch {
    return ''
  }
}

/**
 * What someone typed (`example.com`, `https://example.com/x`, `EXAMPLE.com.`, `example.com:8080`)
 * as a host name: lower case, no port, no trailing dot. null when it is not a public host name:
 * spaces, empty labels, labels over 63 characters, or no dot at all (`localhost`, `foo`).
 */
export function normalizeAddress(input: string): string | null {
  let text = String(input ?? '').trim()
  if (!text || /\s/.test(text)) return null
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    try {
      text = new URL(text).hostname
    } catch {
      return null
    }
  } else {
    text = text.split(/[/?#]/)[0] ?? ''
    text = text.replace(/:\d*$/, '')
  }
  text = text.toLowerCase()
  if (text.endsWith('.')) text = text.slice(0, -1)
  if (!text || text.length > 253 || !text.includes('.')) return null
  const labels = text.split('.')
  for (const label of labels) {
    if (!label || label.length > 63) return null
    if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(label)) return null
  }
  return text
}

export interface PlacementSite {
  id: string
  url: string
  visible: boolean
  host: { id: string; design: string } | null
}

export interface PlacementHost {
  id: string
  /** What sites name in their status. */
  slug: string
  designIds: string[]
}

/** A row of an enclosure's list of addresses. */
export interface PlacementEntry {
  id: string
  hostId: string
  address: string
  design: string
}

export interface Placement {
  hostId: string
  siteId: string | null
  visible: boolean
  address: string
  design: string | null
  by: ('status' | 'list')[]
  placementId: string | null
  reportedHost: string | null
  problems: PlacementProblem[]
}

/**
 * Put sites in enclosures. 1: each entry finds the site at its address (the first by id); no site
 * is 'not-watched', a site naming another enclosure is 'elsewhere', one naming this enclosure also
 * counts by 'status' and is 'design-differs' when its design is another one. 2: a site whose
 * status names an enclosure and that no entry placed there is placed by 'status'. 3: a design the
 * enclosure's list does not have is 'design-missing'. 4: a site naming an enclosure Keeper does
 * not know is `unknown`. 5: sorted by enclosure, then address.
 */
export function placeSites(
  hosts: PlacementHost[],
  sites: PlacementSite[],
  entries: PlacementEntry[],
): { placements: Placement[]; unknown: { siteId: string; visible: boolean; host: string; design: string }[] } {
  const hostById = new Map(hosts.map((h) => [h.id, h]))
  const hostBySlug = new Map(hosts.map((h) => [h.slug, h]))
  const byAddress = new Map<string, PlacementSite>()
  for (const site of [...sites].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    const address = addressOf(site.url)
    if (address && !byAddress.has(address)) byAddress.set(address, site)
  }

  const placements: Placement[] = []
  const placed = new Set<string>() // `${hostId} ${siteId}` placed by an entry

  for (const entry of entries) {
    const host = hostById.get(entry.hostId)
    if (!host) continue
    const site = byAddress.get(entry.address) ?? null
    const placement: Placement = {
      hostId: host.id,
      siteId: site?.id ?? null,
      visible: site?.visible ?? true,
      address: entry.address,
      design: entry.design,
      by: ['list'],
      placementId: entry.id,
      reportedHost: site?.host?.id ?? null,
      problems: [],
    }
    if (!site) {
      placement.problems.push('not-watched')
    } else if (site.host) {
      if (site.host.id !== host.slug) {
        placement.problems.push('elsewhere')
      } else {
        placement.by.push('status')
        placed.add(`${host.id} ${site.id}`)
        if (site.host.design !== entry.design) {
          placement.problems.push('design-differs')
          placement.design = site.host.design
        }
      }
    }
    placements.push(placement)
  }

  const unknown: { siteId: string; visible: boolean; host: string; design: string }[] = []
  for (const site of sites) {
    if (!site.host) continue
    const host = hostBySlug.get(site.host.id)
    if (!host) {
      unknown.push({ siteId: site.id, visible: site.visible, host: site.host.id, design: site.host.design })
      continue
    }
    if (placed.has(`${host.id} ${site.id}`)) continue
    placements.push({
      hostId: host.id,
      siteId: site.id,
      visible: site.visible,
      address: addressOf(site.url),
      design: site.host.design,
      by: ['status'],
      placementId: null,
      reportedHost: site.host.id,
      problems: [],
    })
  }

  for (const p of placements) {
    const host = hostById.get(p.hostId)
    if (host && p.design !== null && !host.designIds.includes(p.design)) p.problems.push('design-missing')
  }

  placements.sort((a, b) => (a.hostId < b.hostId ? -1 : a.hostId > b.hostId ? 1 : a.address < b.address ? -1 : a.address > b.address ? 1 : 0))
  return { placements, unknown }
}
