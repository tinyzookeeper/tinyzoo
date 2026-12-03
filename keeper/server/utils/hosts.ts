import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'
import type { H3Event } from 'h3'
import { z } from 'zod'
import { parseHostList, HOST_ID_RE } from '#keeper/hostList'
import type { HostList } from '#keeper/hostList'
import { logoRef } from '#keeper/logo'
import { placeSites } from '#keeper/placement'
import { memoryGlance } from '#keeper/restarts'
import { appMemory, sharedAppOf } from '#keeper/sharedApp'
import type { Placement } from '#keeper/placement'
import type { AloneSite, HostAction, HostActionKind, HostBuild, HostBuildResolved, HostDetail, HostDesignLine, HostSummary, MapResponse, PlacedSite } from '#keeper/types/hosts'

/**
 * Enclosures ("hosts" in code): loading what a person sees, building the Map from it, the build
 * lines and the action log. The API routes (server/api/hosts) and the MCP tools both go through
 * here. Guests see no enclosures. Matching sites to enclosures runs over every site in Keeper;
 * a site this person does not see is only counted.
 */

/** An enclosure with its workspace. */
export type HostRow = typeof schema.hosts.$inferSelect & { workspace: { id: string; slug: string; name: string } }

const isoOf = (d: Date | null | undefined) => (d ? d.toISOString() : null)
const UUID_RE = /^[0-9a-f-]{36}$/i

// ── Who sees which enclosures ──────────────────────────────────────────────────────────

/** The workspaces whose enclosures this person sees: all where they are not a guest, or the one named (404 when not theirs). */
export function hostScope(access: Pick<Access, 'memberships'>, workspace?: string): Membership[] {
  const mine = access.memberships.filter((m) => m.role !== 'guest')
  if (!workspace) return mine
  const m = membershipOf(access, workspace)
  return m.role === 'guest' ? [] : [m]
}

/** Whether this request may change the enclosures of a workspace: an owner or admin, and a write token when it is a token. */
export const canManageHosts = (access: Pick<Access, 'scope'>, m: Pick<Membership, 'role'>) => isManager(m) && access.scope === 'write'

/** Enclosures with their workspace, filtered by `where`, by name. */
export async function selectHosts(where: SQL | undefined): Promise<HostRow[]> {
  const rows = await useDb().select({
    host: schema.hosts,
    workspace: { id: schema.workspaces.id, slug: schema.workspaces.slug, name: schema.workspaces.name },
  })
    .from(schema.hosts)
    .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.hosts.workspaceId))
    .where(where)
    .orderBy(sql`lower(${schema.hosts.name})`)
  return rows.map((r) => ({ ...r.host, workspace: r.workspace }))
}

/** The enclosures of these workspaces. */
export async function visibleHosts(scope: Membership[]): Promise<HostRow[]> {
  if (!scope.length) return []
  return selectHosts(inArray(schema.hosts.workspaceId, scope.map((m) => m.workspaceId)))
}

/**
 * The enclosure named by the address (`/api/hosts/:id`) or by `ref`: its id or its slug. 404 when
 * it is not one this person sees (an enclosure of a workspace they are not in, or only a guest in,
 * does not exist for them). Answers with my place in its workspace.
 */
export async function enclosureOf(source: H3Event | string, access: Pick<Access, 'memberships'>): Promise<{ host: HostRow; m: Membership }> {
  const ref = (typeof source === 'string' ? source : getRouterParam(source, 'id') ?? '').trim()
  const missing = () => createError({ statusCode: 404, statusMessage: 'No such enclosure' })
  if (!ref) throw missing()
  const [host] = await selectHosts(UUID_RE.test(ref) ? eq(schema.hosts.id, ref.toLowerCase()) : eq(schema.hosts.slug, ref.toLowerCase()))
  const m = host ? access.memberships.find((x) => x.workspaceId === host.workspaceId) : undefined
  if (!host || !m || m.role === 'guest') throw missing()
  return { host, m }
}

// ── The action log ─────────────────────────────────────────────────────────────────────

/** Write one line of an enclosure's action log. `hostId` is null for an enclosure just deleted. */
export async function logHostAction(
  access: Pick<Access, 'userId' | 'via' | 'tokenId'>,
  host: { id: string | null; slug: string; workspaceId: string },
  action: HostActionKind,
  detail: Record<string, unknown> = {},
  outcome: 'ok' | 'refused' | 'failed' = 'ok',
): Promise<void> {
  await useDb().insert(schema.hostActions).values({
    hostId: host.id, hostSlug: host.slug, workspaceId: host.workspaceId,
    userId: access.userId, via: access.via, tokenId: access.tokenId,
    action, detail, outcome,
  })
}

/**
 * Refuses a change this request may not make (403), writing a 'refused' line when the enclosure is
 * known. A read token or guest is refused by assertWrite; anyone but an owner or admin here.
 */
export async function requireHostChange(access: Access, m: Membership, host: HostRow, action: HostActionKind): Promise<void> {
  try {
    assertWrite(access, m)
    if (!isManager(m)) throw createError({ statusCode: 403, statusMessage: 'Only an owner or admin can change an enclosure' })
  }
  catch (err) {
    await logHostAction(access, host, action, {}, 'refused')
    throw err
  }
}

/** The same check for a new enclosure, where there is nothing to log yet. */
export function requireHostCreate(access: Access, m: Membership): void {
  assertWrite(access, m)
  if (!isManager(m)) throw createError({ statusCode: 403, statusMessage: 'Only an owner or admin can change an enclosure' })
}

// ── The host list ──────────────────────────────────────────────────────────────────────

/** A list someone sent, checked (422 with `path: message` of the first problem). A string is read as JSON. */
export function checkedHostList(input: unknown): HostList {
  const result = parseHostList(input)
  if (result.ok) return result.list
  const first = result.errors[0]
  throw createError({ statusCode: 422, statusMessage: first ? (first.path ? `${first.path}: ${first.message}` : first.message) : 'Not a host list' })
}

/** JSON with sorted keys, to compare two documents whatever order their keys came in. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

export const sameHostList = (a: HostList, b: HostList) => canonical(a) === canonical(b)

/** What changed between two lists, for the action log: tinyzoo from to, designs added, removed, or at another version or package. */
export function diffHostLists(before: HostList, after: HostList): Record<string, unknown> {
  const detail: Record<string, unknown> = {}
  if (before.tinyzoo !== after.tinyzoo) detail.tinyzoo = { from: before.tinyzoo, to: after.tinyzoo }
  const was = new Map(before.designs.map((d) => [d.id, d]))
  const now = new Map(after.designs.map((d) => [d.id, d]))
  const added = after.designs.filter((d) => !was.has(d.id)).map((d) => d.id)
  const removed = before.designs.filter((d) => !now.has(d.id)).map((d) => d.id)
  const changed = after.designs.flatMap((d) => {
    const old = was.get(d.id)
    if (!old || (old.version === d.version && old.package === d.package)) return []
    return [{ id: d.id, from: old.version ?? old.package, to: d.version ?? d.package }]
  })
  if (added.length) detail.added = added
  if (removed.length) detail.removed = removed
  if (changed.length) detail.changed = changed
  if (canonical(before.registries ?? {}) !== canonical(after.registries ?? {})) detail.registries = true
  return detail
}

// ── Builds ─────────────────────────────────────────────────────────────────────────────

type BuildRow = { build: typeof schema.hostBuilds.$inferSelect; name: string | null; email: string | null }

/** A build row as the Map shows it. `liveId` is the enclosure's live build. */
function toHostBuild(r: BuildRow, liveId: string | null): HostBuild {
  const b = r.build
  return {
    id: b.id,
    number: b.number,
    state: b.state,
    error: b.error,
    tinyzoo: b.resolved?.tinyzoo ?? b.list.tinyzoo,
    resolved: b.resolved ?? null,
    startedAt: isoOf(b.startedAt),
    finishedAt: isoOf(b.finishedAt),
    by: r.name || r.email || null,
    source: b.source,
    live: b.id === liveId,
    deployedAt: isoOf(b.deployedAt),
  }
}

const buildSelect = () => useDb().select({ build: schema.hostBuilds, name: schema.users.name, email: schema.users.email })
  .from(schema.hostBuilds)
  .leftJoin(schema.users, eq(schema.users.id, schema.hostBuilds.startedBy))

/** The live build, the newest build, and the list the live one was made from. */
interface BuildPair { live: HostBuild | null; last: HostBuild | null; liveList: HostList | null }

/** The live build and the newest build of each enclosure. */
async function liveAndLast(rows: HostRow[]): Promise<Map<string, BuildPair>> {
  const out = new Map(rows.map((h) => [h.id, { live: null as HostBuild | null, last: null as HostBuild | null, liveList: null as HostList | null }]))
  if (!rows.length) return out
  const live = rows.flatMap((h) => (h.liveBuildId ? [h.liveBuildId] : []))
  const [lastRows, liveRows] = await Promise.all([
    buildSelect().where(inArray(schema.hostBuilds.hostId, rows.map((h) => h.id))).orderBy(schema.hostBuilds.hostId, desc(schema.hostBuilds.number)),
    live.length ? buildSelect().where(inArray(schema.hostBuilds.id, live)) : Promise.resolve([] as BuildRow[]),
  ])
  for (const h of rows) {
    const entry = out.get(h.id)!
    const newest = lastRows.find((r) => r.build.hostId === h.id)
    const liveRow = liveRows.find((r) => r.build.id === h.liveBuildId)
    entry.last = newest ? toHostBuild(newest, h.liveBuildId) : null
    entry.live = liveRow ? toHostBuild(liveRow, h.liveBuildId) : null
    entry.liveList = liveRow?.build.list ?? null
  }
  return out
}

/**
 * Record a build made elsewhere, numbered next in its enclosure (the enclosure's row is locked, so
 * two builds recorded at once never share a number). With `live` it becomes the live build.
 */
export async function recordBuild(host: HostRow, access: Pick<Access, 'userId'>, data: {
  state: 'built' | 'failed'
  list: HostList
  resolved?: HostBuildResolved
  startedAt?: Date
  finishedAt?: Date
  error?: string
  live?: boolean
}): Promise<{ id: string; number: number }> {
  const now = new Date()
  return useDb().transaction(async (tx) => {
    await tx.select({ id: schema.hosts.id }).from(schema.hosts).where(eq(schema.hosts.id, host.id)).for('update')
    const [top] = await tx.select({ n: sql<number>`coalesce(max(${schema.hostBuilds.number}), 0)::int` }).from(schema.hostBuilds).where(eq(schema.hostBuilds.hostId, host.id))
    const number = (top?.n ?? 0) + 1
    const [row] = await tx.insert(schema.hostBuilds).values({
      hostId: host.id,
      number,
      list: data.list,
      resolved: data.resolved ?? null,
      state: data.state,
      error: data.error ?? null,
      startedAt: data.startedAt ?? null,
      finishedAt: data.finishedAt ?? now,
      deployedAt: data.live ? now : null,
      startedBy: access.userId,
      source: 'recorded',
    }).returning({ id: schema.hostBuilds.id })
    if (data.live) await tx.update(schema.hosts).set({ liveBuildId: row!.id, updatedAt: now }).where(eq(schema.hosts.id, host.id))
    return { id: row!.id, number }
  })
}

/** Make a built build the live one of its enclosure (the caller has checked it is built). */
export async function markBuildLive(host: HostRow, buildId: string): Promise<void> {
  const now = new Date()
  await useDb().transaction(async (tx) => {
    await tx.update(schema.hostBuilds).set({ deployedAt: now }).where(eq(schema.hostBuilds.id, buildId))
    await tx.update(schema.hosts).set({ liveBuildId: buildId, updatedAt: now }).where(eq(schema.hosts.id, host.id))
  })
}

// ── The Map ────────────────────────────────────────────────────────────────────────────

/** Everything the Map needs, loaded once: the enclosures asked for, every site, where each site sits. */
export interface HostContext {
  access: Pick<Access, 'memberships' | 'scope'>
  scope: Membership[]
  hosts: HostRow[]
  sites: SiteRow[]
  visibleSite: (site: SiteRow) => boolean
  placements: Placement[]
  /** Sites (by id) placed in any enclosure Keeper knows. */
  placedSiteIds: Set<string>
  unknown: { siteId: string; visible: boolean; host: string; design: string }[]
  builds: Map<string, BuildPair>
  latest: string | null
}

/** Load the Map's ground for `rows` (enclosures this person sees). Matching uses every enclosure and every site. */
export async function hostContext(access: Pick<Access, 'memberships' | 'scope'>, scope: Membership[], rows: HostRow[]): Promise<HostContext> {
  const db = useDb()
  const [sites, everyHost, entries, builds] = await Promise.all([
    selectSites(undefined),
    db.select({ id: schema.hosts.id, slug: schema.hosts.slug, list: schema.hosts.list }).from(schema.hosts),
    db.select().from(schema.hostPlacements),
    liveAndLast(rows),
  ])
  const teams = new Set(visibleTeamIds(access))
  const visibleSite = (s: SiteRow) => teams.has(s.teamId)
  const { placements, unknown } = placeSites(
    everyHost.map((h) => ({ id: h.id, slug: h.slug, designIds: h.list.designs.map((d) => d.id) })),
    sites.map((s) => ({ id: s.id, url: s.url, visible: visibleSite(s), host: s.status?.host ?? null })),
    entries.map((e) => ({ id: e.id, hostId: e.hostId, address: e.address, design: e.design })),
  )
  const seen = sites.filter(visibleSite)
  return {
    access, scope, hosts: rows, sites, visibleSite, placements,
    placedSiteIds: new Set(placements.flatMap((p) => (p.siteId ? [p.siteId] : []))),
    unknown, builds, latest: await latestKnown(seen),
  }
}

/** The Map of the workspaces in scope (all of mine, or one). */
export async function loadHostContext(access: Pick<Access, 'memberships' | 'scope'>, workspace?: string): Promise<HostContext> {
  const scope = hostScope(access, workspace)
  return hostContext(access, scope, await visibleHosts(scope))
}

/** One site placed in an enclosure, for this person: a site they do not see shows only its design and how it is placed. */
function placedSite(ctx: HostContext, p: Placement): PlacedSite {
  const site = p.siteId ? ctx.sites.find((s) => s.id === p.siteId) : undefined
  const shown = !!site && p.visible
  return {
    siteId: shown ? site!.id : null,
    name: shown ? site!.name : null,
    url: shown ? site!.url : null,
    address: p.visible ? p.address : '',
    design: p.design,
    by: p.by,
    placementId: p.placementId,
    reportedHost: p.reportedHost,
    problems: p.problems,
    state: shown ? site!.state : null,
    version: shown ? (site!.status?.tinyzoo ?? null) : null,
    workspace: shown ? { slug: site!.workspace.slug, name: site!.workspace.name } : null,
    team: shown ? { slug: site!.team.slug, name: site!.team.name } : null,
    logo: shown && site!.logoFit ? logoRef(site!.logoHash, site!.logoFit) : null,
  }
}

/** The design lines of an enclosure: the list's versions, the live build's, and how many sites each draws. */
function designLines(h: HostRow, placed: Placement[], live: HostBuild | null): HostDesignLine[] {
  return h.list.designs.map((d) => {
    const inBuild = live?.resolved?.designs.find((x) => x.id === d.id)?.version
    return {
      id: d.id,
      package: d.package,
      version: d.version ?? null,
      liveVersion: inBuild && inBuild !== d.version ? inBuild : null,
      sites: placed.filter((p) => p.design === d.id).length,
    }
  })
}

/** An enclosure in a few numbers. */
export function summarizeHost(ctx: HostContext, h: HostRow): HostSummary {
  const placed = ctx.placements.filter((p) => p.hostId === h.id)
  const { live, last, liveList } = ctx.builds.get(h.id) ?? { live: null, last: null, liveList: null }
  const sites = placed.filter((p) => p.siteId)
  const states = sites.filter((p) => p.visible).map((p) => ctx.sites.find((s) => s.id === p.siteId)?.state)
  const liveTinyzoo = live && live.tinyzoo !== h.list.tinyzoo ? live.tinyzoo : null
  const m = ctx.access.memberships.find((x) => x.workspaceId === h.workspaceId)
  // The app as its sites report it (every site of it, seen or not: only numbers come out).
  const reports = ctx.sites.filter((s) => s.status?.host?.id === h.slug).map((s) => s.status!)
  const app = reports.length
    ? {
        memory: appMemory(reports.map((r) => memoryGlance(r.instance?.memory))),
        startedAt: reports.map((r) => r.instance?.startedAt).filter((t): t is string => !!t).sort().at(-1) ?? null,
        sites: reports.map((r) => sharedAppOf(r)?.sites ?? r.host?.sites ?? null).find((n) => n != null) ?? null,
      }
    : null
  return {
    id: h.id,
    slug: h.slug,
    name: h.name,
    notes: h.notes,
    workspace: h.workspace,
    tinyzoo: h.list.tinyzoo,
    liveTinyzoo,
    designs: designLines(h, placed, live),
    sites: {
      total: sites.length,
      up: states.filter((s) => s === 'up').length,
      down: states.filter((s) => s === 'down').length,
      hidden: sites.filter((p) => !p.visible).length,
    },
    app,
    problems: placed.reduce((n, p) => n + (p.problems.length ? 1 : 0), 0) + (liveList && !sameHostList(liveList, h.list) ? 1 : 0),
    liveBuild: live,
    lastBuild: last,
    updatedAt: h.updatedAt.toISOString(),
    canManage: !!m && canManageHosts(ctx.access, m),
  }
}

/** The Map: every enclosure in scope, and the sites that are in none. */
export function buildMap(ctx: HostContext): MapResponse {
  const scopeIds = new Set(ctx.scope.map((m) => m.workspaceId))
  const alone: AloneSite[] = ctx.sites
    .filter((s) => scopeIds.has(s.workspaceId) && ctx.visibleSite(s) && !ctx.placedSiteIds.has(s.id))
    .map((s) => ({
      id: s.id, name: s.name, url: s.url, state: s.state,
      workspace: { slug: s.workspace.slug, name: s.workspace.name },
      team: { slug: s.team.slug, name: s.team.name },
      reportedHost: s.status?.host?.id ?? null,
    }))
  return { hosts: ctx.hosts.map((h) => summarizeHost(ctx, h)), alone, latest: ctx.latest }
}

/** An enclosure in full: its list, the sites in it, the last builds and actions. */
export async function hostDetail(ctx: HostContext, h: HostRow): Promise<HostDetail> {
  const db = useDb()
  const [builds, actions, [by]] = await Promise.all([
    buildSelect().where(eq(schema.hostBuilds.hostId, h.id)).orderBy(desc(schema.hostBuilds.number)).limit(20),
    db.select({ action: schema.hostActions, name: schema.users.name, email: schema.users.email }).from(schema.hostActions)
      .leftJoin(schema.users, eq(schema.users.id, schema.hostActions.userId))
      .where(eq(schema.hostActions.hostId, h.id)).orderBy(desc(schema.hostActions.at)).limit(30),
    h.listUpdatedBy
      ? db.select({ name: schema.users.name, email: schema.users.email }).from(schema.users).where(eq(schema.users.id, h.listUpdatedBy))
      : Promise.resolve([] as { name: string; email: string }[]),
  ])
  const line = (r: typeof actions[number]): HostAction => ({
    id: r.action.id,
    at: r.action.at.toISOString(),
    who: r.name || r.email || null,
    via: r.action.via,
    action: r.action.action,
    detail: r.action.detail,
    outcome: r.action.outcome,
  })
  return {
    ...summarizeHost(ctx, h),
    list: h.list,
    listUpdatedAt: isoOf(h.listUpdatedAt),
    listUpdatedBy: by ? (by.name || by.email) : null,
    placed: ctx.placements.filter((p) => p.hostId === h.id).map((p) => placedSite(ctx, p)),
    builds: builds.map((r) => toHostBuild(r, h.liveBuildId)),
    actions: actions.map(line),
  }
}

// ── Inputs ─────────────────────────────────────────────────────────────────────────────

export const hostNameInput = z.string().trim().min(1).max(120)
export const hostNotesInput = z.string().max(5000)

export const hostCreateInput = z.object({
  /** The workspace (slug or id) the enclosure belongs to. */
  workspace: z.string().min(1).max(120),
  name: hostNameInput.optional(),
  list: z.unknown(),
  notes: hostNotesInput.optional(),
})

export const hostPatchInput = z.object({
  name: hostNameInput.optional(),
  notes: hostNotesInput.optional(),
  list: z.unknown().optional(),
})

const idString = z.string().regex(HOST_ID_RE, 'Not a design id')
const versionString = z.string().trim().min(1).max(100)

export const hostBuildInput = z.object({
  state: z.enum(['built', 'failed']),
  resolved: z.object({
    tinyzoo: versionString,
    designs: z.array(z.object({ id: idString, package: z.string().min(1).max(500), version: versionString })).max(200),
  }).optional(),
  list: z.unknown().optional(),
  startedAt: z.string().datetime({ offset: true }).optional(),
  finishedAt: z.string().datetime({ offset: true }).optional(),
  error: z.string().max(4000).optional(),
  live: z.boolean().optional(),
})

/** A name for a new enclosure: the one given, else its id. */
export const hostNameOr = (name: string | undefined, list: HostList) => name ?? list.id

/** 409 when the id is taken: another enclosure already has it. */
export function hostIdTaken(err: any, id: string): never {
  if (err?.code === '23505' || err?.cause?.code === '23505') throw createError({ statusCode: 409, statusMessage: `Another enclosure already has the id ${id}` })
  throw err
}
