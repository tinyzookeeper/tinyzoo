// Sites that run in one shared app (an enclosure: one process serving several sites, picked by
// the host name). Each site's status is its own (its token, content, sign-ins, errors, visits),
// but the process is shared: its start, its memory and whether it answers at all belong to the
// app. Keeper therefore shows a restart, high memory or an outage of the app once, with the
// sites it touches, not once per site. Pure functions: the monitor, the API, the MCP tools, the
// pages and the unit tests call them.
import type { CmsStatus } from './types/status'
import type { MemoryGlance } from './restarts'

/** The shared app a site runs in, as its status says. */
export interface SharedApp {
  /** The enclosure's id (its host list's `id`); `process:<id>` for an app that names none. */
  id: string
  /** How many sites the app serves (its whole site directory, not only the ones Keeper watches); null from a tinyzoo that does not say. */
  sites: number | null
}

/**
 * The shared app a site's status says it runs in, or null for a site that runs alone: no `host`
 * (single mode, an older tinyzoo), or an app that serves this one site only.
 */
export function sharedAppOf(status: Pick<CmsStatus, 'host' | 'instance'> | null | undefined): SharedApp | null {
  const host = status?.host
  if (!host) return null
  const sites = typeof host.sites === 'number' ? host.sites : null
  if (sites !== null && sites < 2) return null
  const id = host.id || (status?.instance?.id ? `process:${status.instance.id}` : '')
  return id ? { id, sites } : null
}

/**
 * Items grouped by the shared app they run in, in the order first seen: a group for every app
 * with at least `min` items, and every other item (no app, or too few of its app) on its own
 * (`app: null`).
 */
export function groupByApp<T>(items: T[], appOf: (item: T) => string | null | undefined, min = 2): { app: string | null; items: T[] }[] {
  const byApp = new Map<string, T[]>()
  for (const item of items) {
    const app = appOf(item)
    if (!app) continue
    const list = byApp.get(app) ?? []
    list.push(item)
    byApp.set(app, list)
  }
  const out: { app: string | null; items: T[] }[] = []
  const done = new Set<string>()
  for (const item of items) {
    const app = appOf(item)
    const list = app ? byApp.get(app)! : null
    if (app && list && list.length >= min) {
      if (done.has(app)) continue
      done.add(app)
      out.push({ app, items: list })
    }
    else {
      out.push({ app: null, items: [item] })
    }
  }
  return out
}

/** "a, b and c", "a, b, c and 2 more" (at most `max` names). */
export function namesLine(names: string[], max = 4): string {
  if (names.length <= 1) return names[0] ?? ''
  if (names.length <= max) return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
  return `${names.slice(0, max).join(', ')} and ${names.length - max} more`
}

/** How an app is named in words: "the shared app clients" ("the shared app" for one without an id of its own). */
export function appLabel(id: string): string {
  return id.startsWith('process:') ? 'the shared app' : `the shared app ${id}`
}

/** "5 sites" with the app's own count when it says more than Keeper watches ("3 of its 5 sites"). */
export function appSitesLine(watched: number, total: number | null): string {
  if (total && total > watched) return `${watched} of its ${total} sites`
  return `${watched} site${watched === 1 ? '' : 's'}`
}

/**
 * One app's memory from what its sites last reported: every site of the app reports the same
 * process (or one of its replicas), read at different moments. The fullest reading counts: the
 * one closest to the limit, else the largest.
 */
export function appMemory(readings: (MemoryGlance | null | undefined)[]): MemoryGlance | null {
  let best: MemoryGlance | null = null
  for (const m of readings) {
    if (!m) continue
    if (!best) { best = m; continue }
    const a = m.percent ?? -1, b = best.percent ?? -1
    if (a > b || (a === b && Math.max(m.rss, m.peak ?? 0) > Math.max(best.rss, best.peak ?? 0))) best = m
  }
  return best
}

/** A restart of a shared app Keeper wrote down for one of its sites: when the app started, the site's workspace, and whether this row was e-mailed. */
export interface AppRestartRow {
  at: Date | string
  workspaceId: string
  alerted: boolean
}

const DAY_MS = 86_400_000

/**
 * Is a shared app's restart, just seen by a site of `workspaceId`, e-mailed to that workspace now?
 * Each workspace hears of each restart once (from the first of its sites to see it), and at most
 * once a day per app: a client whose sites share an app with other clients' hears of it even when
 * another workspace was told today. `rows`: the app's restarts written down so far (any workspace).
 */
export function appRestartAlertDue(rows: AppRestartRow[], seen: { workspaceId: string; startedAt: Date | string; now: Date | string }): boolean {
  const started = new Date(seen.startedAt).getTime()
  const now = new Date(seen.now).getTime()
  const mine = rows.filter((r) => r.workspaceId === seen.workspaceId)
  // This restart was written down for another site of the workspace already (same start, within a second).
  if (mine.some((r) => Math.abs(new Date(r.at).getTime() - started) < 1_000)) return false
  // The workspace was told of a restart of the app within the last day.
  return !mine.some((r) => r.alerted && now - new Date(r.at).getTime() < DAY_MS)
}
