import { createMcpHandler, McpServer } from '@modelcontextprotocol/server'
import type { CallToolResult, McpHttpHandler } from '@modelcontextprotocol/server'
import { and, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm'
import type { H3Event } from 'h3'
import { z } from 'zod'
import type { SiteDetail, SiteSummary } from '#keeper/types/keeper'
import type { HostBuild, HostDetail, HostSummary } from '#keeper/types/hosts'
import type { SiteLive, TrafficTotals } from '#keeper/types/traffic'
import { megabytes, memoryHigh } from '#keeper/restarts'
import { appMemory, groupByApp } from '#keeper/sharedApp'

/**
 * Keeper's MCP server (server/routes/mcp.ts): the fleet for tools that speak MCP. One
 * server per request (stateless). Reads need any token; writes need a `write` token and go
 * through the same utils as the API routes. A site's status token is never in a result.
 */

const DAY = 86_400_000
const CERT_WARN_DAYS = 21

const INSTRUCTIONS = `Keeper watches every tinyzoo site you look after: uptime every minute (GET /api/health/ready), the site's status every few minutes (GET /api/health/status with the site's NUXT_CMS_STATUS_TOKEN: tinyzoo version, content, sign-ins, errors, and from tinyzoo 1.10 its memory against its container's limit), its visits about hourly when the site counts them (tinyzoo's analytics plugin: daily totals, no personal data) and its TLS certificate twice a day.

Start with fleet_summary for what needs attention. A restart without a deploy is a new instance of the site with the same build: a crash, the host stopping it for its memory, or the host moving it; Keeper cannot tell which, and says what memory was at before when it was near the limit. site_traffic tells how many people visit a site and where they come from, today live included; workspace_traffic adds up all the sites of a workspace (or every workspace). Sites are named by id, name or address in the other tools. Results are compact JSON; fields without a value are left out. Times are ISO 8601 (UTC). "behind" means the site runs an older tinyzoo than the newest release on npm.

Sites live in workspaces (a company, or one client), and inside a workspace in teams (list_workspaces). Every tool answers for all the workspaces you are in; pass \`workspace\` (its name, address slug or id) for one. Owners and admins see every team of their workspace, members and guests only their teams. Guests only read.

Enclosures: one running app can carry the designs of several sites (an enclosure). The Map knows each one's host list (tinyzoo version, designs and their versions), which sites run in it (a site says so in its status, or its address is on the enclosure's list), its builds and which one is live. list_enclosures shows them all with what needs a look; get_enclosure shows one in full. An enclosure is named by its id, its name or its uuid. add_enclosure adds one from its host list (owners and admins, with a write token); otherwise Keeper does not change, build or deploy enclosures through MCP. A site in a shared app (\`app\` in the results) has its own status, token, content, sign-ins, errors and visits, but its memory, restarts and Node.js are the app's: fleet_summary lists a restart or high memory once per app with its sites, and \`appsDown\` when several sites of one app are down together (most likely the app, not each site).

Writes (add_site, update_site, check_site, remove_site) need a write token, and a role that is not guest in the site's workspace.`

// ── result helpers ─────────────────────────────────────────────────────────────

/** Leaves out null, undefined and empty strings, recursively. */
function compact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(compact)
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) {
      if (v === null || v === undefined || v === '') continue
      out[k] = compact(v)
    }
    return out
  }
  return value
}

const ok = (data: unknown): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(compact(data)) }] })
const fail = (message: string): CallToolResult => ({ isError: true, content: [{ type: 'text', text: message }] })

/** Runs a tool, turning thrown errors (createError and others) into a tool error. */
async function run(fn: () => Promise<CallToolResult>): Promise<CallToolResult> {
  try {
    return await fn()
  }
  catch (err: any) {
    return fail(String(err?.statusMessage || err?.message || 'Something went wrong'))
  }
}

const pct = (share: number | null) => (share == null ? null : Math.round(share * 1000) / 10)
const daysUntil = (iso: string | null) => (iso ? Math.floor((Date.parse(iso) - Date.now()) / DAY) : null)

// ── reading the fleet ──────────────────────────────────────────────────────────

/** The workspace named by its name (any case), address slug or id; an error naming the choices otherwise. */
function workspaceRef(access: Access, ref: string | undefined): string | undefined {
  if (!ref?.trim()) return undefined
  const q = ref.trim().toLowerCase()
  const m = access.memberships.find((x) => x.slug === q || x.workspaceId === q) ?? access.memberships.find((x) => x.name.toLowerCase() === q)
  if (!m) throw createError({ statusCode: 404, statusMessage: `No workspace "${ref}". Yours: ${access.memberships.map((x) => x.name).join(', ')}.` })
  return m.slug
}

async function loadFleet(access: Access, workspace?: string) {
  const rows = await loadSites(access, workspaceRef(access, workspace))
  const [uptime, latest, traffic, restarts] = await Promise.all([uptimeFor(rows.map((r) => r.id)), latestKnown(rows), trafficGlances(rows), restartsFor(rows)])
  return { rows, latest, sites: rows.map((r) => summarize(r, uptime.get(r.id), latest, traffic.get(r.id) ?? null, restarts.get(r.id))) }
}

/** One line of a site for lists. */
function siteLine(s: SiteSummary) {
  return {
    id: s.id,
    name: s.name,
    workspace: s.workspace.name,
    team: s.team.name,
    url: s.url,
    env: s.environment === 'staging' ? 'staging' : null,
    state: s.state,
    since: s.stateSince,
    version: s.version,
    behind: s.outdated || null,
    uptime24h: pct(s.uptime24h),
    ms: s.responseMs,
    errors24h: s.errors24h || null,
    certDays: daysUntil(s.certExpiresAt),
    statusError: s.statusError,
    noStatusToken: !s.hasToken || null,
    restarts24h: s.restarts24h || null,
    memPct: s.memory?.percent ?? null,
    // A site in a shared app: its memory and restarts are the app's.
    app: s.app?.id ?? null,
  }
}

/**
 * The workspace's site named by `ref`: its id, its name (any case), or its address (the
 * host is enough). Several matches or none: an error saying which.
 */
async function findSite(access: Access, ref: string, workspace?: string): Promise<SiteRow> {
  const all = await loadSites(access, workspaceRef(access, workspace))
  const q = ref.trim()
  const lower = q.toLowerCase()
  const host = (u: string) => {
    try { return new URL(u).host.toLowerCase() }
    catch { return '' }
  }
  const asUrl = normalizeUrl(q)
  const byId = all.filter((s) => s.id === lower)
  const byName = all.filter((s) => s.name.toLowerCase() === lower)
  const byUrl = all.filter((s) => (asUrl && s.url.toLowerCase() === asUrl.toLowerCase()) || host(s.url) === lower.replace(/^www\./, '') || host(s.url) === lower)
  const matches = byId.length ? byId : byName.length ? byName : byUrl.length ? byUrl : all.filter((s) => s.name.toLowerCase().includes(lower) || host(s.url).includes(lower))
  if (matches.length === 1) return matches[0]!
  if (!matches.length) throw createError({ statusCode: 404, statusMessage: `No site matches "${q}". list_sites shows them all.` })
  throw createError({ statusCode: 409, statusMessage: `"${q}" matches several sites: ${matches.map((s) => `${s.name} (${s.id})`).join(', ')}. Use the id.` })
}

/** The last 24 hours of uptime checks in a few numbers. */
async function checksDay(siteId: string) {
  const rows = await useDb().select({ at: schema.checks.at, ok: schema.checks.ok, ms: schema.checks.ms, code: schema.checks.code, error: schema.checks.error })
    .from(schema.checks)
    .where(and(eq(schema.checks.siteId, siteId), gte(schema.checks.at, sql`now() - interval '24 hours'`)))
    .orderBy(schema.checks.at)
  const times = rows.filter((r) => r.ok && r.ms != null).map((r) => r.ms!).sort((a, b) => a - b)
  const failed = rows.filter((r) => !r.ok)
  const last = failed.at(-1)
  const share = rows.length ? (rows.length - failed.length) / rows.length : null
  return {
    checks: rows.length,
    failed: failed.length,
    uptime: pct(share),
    avgMs: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null,
    p95Ms: times.length ? times[Math.min(times.length - 1, Math.floor(times.length * 0.95))] : null,
    maxMs: times.at(-1) ?? null,
    lastFailure: last ? { at: last.at.toISOString(), code: last.code, error: last.error } : null,
  }
}

/** Everything about one site: the full status, a summary of the day's checks and its incidents. */
async function siteReport(site: SiteRow, access: Access, detail?: SiteDetail) {
  const d = detail ?? await siteDetail(site, access)
  return {
    site: {
      ...siteLine(d),
      env: d.environment,
      latest: d.latest,
      adminUrl: d.adminUrl,
      repoUrl: d.repoUrl,
      notes: d.notes,
      lastCheckAt: d.lastCheckAt,
      uptime30d: pct(d.uptime30d),
      lastEditAt: d.lastEditAt,
      lastSignInAt: d.lastSignInAt,
      statusAt: d.statusAt,
      certExpiresAt: d.certExpiresAt,
      certError: d.certError,
      memory: memoryLine(d),
    },
    restarts24h: d.restarts.map((r) => ({ at: r.at, memoryPeakMb: r.memoryPeak == null ? null : megabytes(r.memoryPeak), memoryLimitMb: r.memoryLimit == null ? null : megabytes(r.memoryLimit), hint: r.hint })),
    traffic: trafficLine(d),
    checks24h: await checksDay(site.id),
    incidents: d.incidents.map((i) => ({ startedAt: i.startedAt, endedAt: i.endedAt, open: !i.endedAt || null, cause: i.cause, app: i.app, alsoDown: i.app ? i.alsoDown : undefined, alsoDownHidden: i.alsoDownHidden || undefined })),
    app: d.app ? { id: d.app.id, sites: d.app.sites, note: 'This site runs in a shared app: its memory, restarts and Node.js are the app\'s, the same for every site in it.' } : null,
    status: d.status,
  }
}

/** Memory in megabytes from the last status (tinyzoo 1.10+), or null. */
function memoryLine(d: SiteSummary) {
  const m = d.memory
  if (!m) return null
  return { rssMb: megabytes(m.rss), peakMb: m.peak == null ? null : megabytes(m.peak), limitMb: m.limit == null ? null : megabytes(m.limit), percent: m.percent }
}

/** A change from `before` to `now` in percent (25 = a quarter more), or null without a before. */
const changePct = (now: number, before: number) => (before ? Math.round(((now - before) * 1000) / before) / 10 : null)

/** Visits in a few numbers for get_site: the last 7 complete days against the 7 before. */
function trafficLine(d: SiteSummary) {
  if (!d.traffic) return d.trafficError ? { error: d.trafficError } : null
  const t = d.traffic
  return {
    through: t.through,
    visitors7d: t.week,
    previous7d: t.previousWeek,
    changePct: changePct(t.week, t.previousWeek),
    visitors30d: t.spark.reduce((a, b) => a + b, 0),
    drop: t.drop ? { since: t.drop.day, perDay: t.drop.perDay, usualPerDay: t.drop.baselinePerDay } : null,
    error: d.trafficError,
  }
}

const totalsLine = (t: TrafficTotals) => ({
  visitors: t.visitors,
  visits: t.visits,
  pageviews: t.pageviews,
  bounceRatePct: t.visits ? Math.round((t.bounces * 1000) / t.visits) / 10 : null,
  avgVisitSeconds: t.visits ? Math.round(t.engagedMs / t.visits / 1000) : null,
})

// ── enclosures ─────────────────────────────────────────────────────────────────

/** A build in a few words. */
const buildLine = (b: HostBuild | null) => (b ? { number: b.number, state: b.state, finishedAt: b.finishedAt, deployedAt: b.deployedAt, tinyzoo: b.tinyzoo, error: b.error } : null)

/** An enclosure for lists: its versions, designs, sites, builds and problems. */
function enclosureLine(h: HostSummary) {
  return {
    id: h.slug,
    name: h.name,
    workspace: h.workspace.name,
    tinyzoo: h.tinyzoo,
    liveTinyzoo: h.liveTinyzoo,
    designs: h.designs.map((d) => ({ id: d.id, package: d.package, version: d.version, liveVersion: d.liveVersion, sites: d.sites })),
    sites: h.sites,
    liveBuild: h.liveBuild ? { number: h.liveBuild.number, deployedAt: h.liveBuild.deployedAt, tinyzoo: h.liveBuild.tinyzoo } : null,
    lastBuild: h.lastBuild ? { number: h.lastBuild.number, state: h.lastBuild.state, finishedAt: h.lastBuild.finishedAt } : null,
    problems: h.problems || null,
  }
}

/**
 * The enclosure named by `ref`: its id (slug), its name (any case) or its uuid, among the ones this
 * person sees. Several matches or none: an error saying which.
 */
async function findEnclosure(access: Access, ref: string, workspace?: string): Promise<{ ctx: HostContext; host: HostRow }> {
  const ctx = await loadHostContext(access, workspaceRef(access, workspace))
  const q = ref.trim().toLowerCase()
  const choices = ctx.hosts.map((h) => `${h.name} (${h.slug})`).join(', ') || 'none'
  const matches = ctx.hosts.filter((h) => h.slug === q || h.id === q).length
    ? ctx.hosts.filter((h) => h.slug === q || h.id === q)
    : ctx.hosts.filter((h) => h.name.toLowerCase() === q)
  if (matches.length === 1) return { ctx, host: matches[0]! }
  if (!matches.length) throw createError({ statusCode: 404, statusMessage: `No enclosure "${ref.trim()}". Yours: ${choices}.` })
  throw createError({ statusCode: 409, statusMessage: `"${ref.trim()}" matches several enclosures: ${matches.map((h) => `${h.name} (${h.slug}, ${h.workspace.name})`).join(', ')}. Use the id and \`workspace\`.` })
}

/** One enclosure in full, for get_enclosure. */
function enclosureReport(d: HostDetail) {
  return {
    enclosure: { ...enclosureLine(d), notes: d.notes, listUpdatedAt: d.listUpdatedAt, listUpdatedBy: d.listUpdatedBy },
    list: d.list,
    sites: d.placed.map((p) => ({ name: p.name, url: p.url, address: p.address, state: p.state, version: p.version, design: p.design, by: p.by, problems: p.problems.length ? p.problems : null, hidden: !p.name && p.siteId === null && !p.address ? true : null })),
    builds: d.builds.slice(0, 10).map((b) => ({ ...buildLine(b), live: b.live || null, source: b.source, by: b.by, startedAt: b.startedAt, resolved: b.resolved })),
    actions: d.actions.slice(0, 10).map((a) => ({ at: a.at, who: a.who, via: a.via, action: a.action, detail: a.detail, outcome: a.outcome === 'ok' ? null : a.outcome })),
  }
}

// ── inputs ─────────────────────────────────────────────────────────────────────

/** Today, live, in a few numbers (null when the site does not share it). */
function todayLine(l: SiteLive) {
  if (!l.at) return l.available && l.error ? { error: l.error } : null
  return {
    day: l.day,
    activeNow: l.active,
    visitorsSoFar: l.totals.visitors,
    pageviewsSoFar: l.totals.pageviews,
    visitsSoFar: l.totals.visits,
    yesterdayByNow: l.yesterdaySoFar.visitors,
    changePct: changePct(l.totals.visitors, l.yesterdaySoFar.visitors),
    topPages: l.pages.slice(0, 5).map((p) => ({ path: p.value, title: p.title, visitors: p.visitors })),
    topSources: l.sources.slice(0, 5).map((p) => ({ source: p.value, visitors: p.visitors })),
  }
}

const siteRef = z.string().min(1).max(500).describe('The site: its id, its name, or its address (the host is enough, e.g. example.com).')
const workspaceArg = z.string().max(120).optional().describe('Only this workspace: its name, address slug or id (list_workspaces). Leave out for all of yours.')
const fields = {
  environment: z.enum(['production', 'staging']).optional().describe('production (the default) or staging.'),
  repoUrl: z.string().max(500).optional().describe('Where the code lives, e.g. a GitHub address.'),
  notes: z.string().max(5000).optional().describe('Free notes for the team.'),
}

/** Validate like the API does (siteInput), so a tool takes exactly what the form takes. */
function parseSite<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const parsed = schema.safeParse(data)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    throw createError({ statusCode: 422, statusMessage: issue ? `${issue.path.join('.') || 'input'}: ${issue.message}` : 'Invalid input' })
  }
  return parsed.data
}

// ── the server ─────────────────────────────────────────────────────────────────

/**
 * The team a new site goes to, by names: `team` in `workspace`. A workspace alone means its
 * default team. `client` is the older name for either (a workspace or a team, by name).
 */
async function teamFor(access: Access, args: { workspace?: string; team?: string; client?: string }): Promise<{ teamId?: string; workspace?: string }> {
  const ws = args.workspace ? workspaceRef(access, args.workspace) : undefined
  const teamName = args.team?.trim().toLowerCase()
  if (!teamName && !args.client?.trim()) return { workspace: ws }
  const pool = ws ? [membershipOf(access, ws)] : access.memberships
  const ids = pool.flatMap((m) => m.teamIds)
  const teams = ids.length
    ? await useDb().select({ id: schema.teams.id, name: schema.teams.name, slug: schema.teams.slug }).from(schema.teams).where(inArray(schema.teams.id, ids))
    : []
  if (teamName) {
    const hit = teams.filter((t) => t.name.toLowerCase() === teamName || t.slug === teamName)
    if (hit.length === 1) return { teamId: hit[0]!.id }
    if (hit.length) throw createError({ statusCode: 409, statusMessage: `Several teams are called "${args.team}": name the workspace too.` })
    throw createError({ statusCode: 404, statusMessage: `No team "${args.team}" you can see. list_workspaces shows them.` })
  }
  const c = args.client!.trim().toLowerCase()
  const byWs = access.memberships.find((m) => m.name.toLowerCase() === c || m.slug === c)
  if (byWs) return { workspace: byWs.slug }
  const hit = teams.filter((t) => t.name.toLowerCase() === c)
  if (hit.length === 1) return { teamId: hit[0]!.id }
  throw createError({ statusCode: 404, statusMessage: `No workspace or team "${args.client}". list_workspaces shows them.` })
}

export function createKeeperMcp(event: H3Event, access: Access): McpServer {
  const server = new McpServer({ name: 'keeper', title: 'Keeper', version: '0.10.0' }, { instructions: INSTRUCTIONS })
  const canWrite = () => (access.scope === 'write' ? null : fail('This access token is read-only. Make a write token in Keeper → Settings → Access tokens.'))
  const readOnlyHints = { readOnlyHint: true, openWorldHint: false }

  server.registerTool('fleet_summary', {
    title: 'Fleet summary',
    description: 'What needs attention across all sites, in one call: sites that are down (with the cause), sites behind the newest tinyzoo, TLS certificates expiring within 21 days (or unreadable), sites whose status cannot be read (wrong or missing status token), sites that reported server errors in the last 24 hours, sites whose visitors dropped (the last 7 days under 40 % of the 4 weeks before), sites that restarted without a deploy in the last 24 hours (with what memory was at before, when it was near the limit), and sites whose memory is at 80 % of their container\'s limit or more. Start here.',
    inputSchema: z.object({ workspace: workspaceArg }),
    annotations: readOnlyHints,
  }, ({ workspace }) => run(async () => {
    const { sites, latest } = await loadFleet(access, workspace)
    const open = sites.length
      ? await useDb().select({ siteId: schema.incidents.siteId, startedAt: schema.incidents.startedAt, cause: schema.incidents.cause }).from(schema.incidents)
        .where(and(inArray(schema.incidents.siteId, sites.map((s) => s.id)), isNull(schema.incidents.endedAt)))
      : []
    const cause = new Map(open.map((i) => [i.siteId, i.cause]))
    const ref = (s: SiteSummary) => ({ id: s.id, name: s.name, workspace: s.workspace.name, team: s.team.name })
    const certs = sites.filter((s) => {
      const days = daysUntil(s.certExpiresAt)
      return days != null && days <= CERT_WARN_DAYS
    })
    return ok({
      latest,
      sites: sites.length,
      up: sites.filter((s) => s.state === 'up').length,
      down: sites.filter((s) => s.state === 'down').map((s) => ({ ...ref(s), url: s.url, since: s.stateSince, cause: cause.get(s.id), app: s.app?.id })),
      // Shared apps with several of their sites down at once: the app is down, not each site.
      appsDown: groupByApp(sites.filter((s) => s.state === 'down'), (s) => s.app?.id).filter((g) => g.app).map((g) => ({
        app: g.app, sitesInApp: g.items[0]!.app?.sites ?? undefined, sites: g.items.map((s) => s.name), since: g.items.map((s) => s.stateSince).filter(Boolean).sort()[0], cause: cause.get(g.items[0]!.id),
      })),
      notCheckedYet: sites.filter((s) => s.state === 'unknown').map(ref),
      behind: sites.filter((s) => s.outdated).map((s) => ({ ...ref(s), version: s.version })),
      certificates: certs.map((s) => ({ ...ref(s), expiresAt: s.certExpiresAt, days: daysUntil(s.certExpiresAt) })),
      statusUnreadable: sites.filter((s) => s.statusError || !s.hasToken).map((s) => ({ ...ref(s), error: s.statusError ?? 'No status token set' })),
      serverErrors24h: sites.filter((s) => s.errors24h > 0).map((s) => ({ ...ref(s), errors: s.errors24h })),
      trafficDrops: sites.filter((s) => s.traffic?.drop).map((s) => ({ ...ref(s), since: s.traffic!.drop!.day, perDay: s.traffic!.drop!.perDay, usualPerDay: s.traffic!.drop!.baselinePerDay })),
      // A shared app's restart and memory are listed once for the app, with its sites.
      restarts24h: groupByApp(sites.filter((s) => s.restarts24h > 0), (s) => s.app?.id, 1).map((g) => {
        const s = g.items[0]!
        const line = { restarts: Math.max(...g.items.map((x) => x.restarts24h)), lastAt: s.lastRestart?.at, hint: s.lastRestart?.hint }
        return g.app ? { app: g.app, sites: g.items.map((x) => x.name), ...line } : { ...ref(s), ...line }
      }),
      memoryHigh: groupByApp(sites.filter((s) => memoryHigh(s.memory)), (s) => s.app?.id, 1).map((g) => {
        const s = g.items[0]!
        if (!g.app) return { ...ref(s), ...memoryLine(s) }
        const m = appMemory(g.items.map((x) => x.memory))
        return { app: g.app, sites: g.items.map((x) => x.name), ...memoryLine({ ...s, memory: m }) }
      }),
    })
  }))

  server.registerTool('list_sites', {
    title: 'List sites',
    description: 'Every site with its workspace and team, state, tinyzoo version, uptime over 24 hours (percent), last response time (ms), server errors in 24 hours, days until its certificate expires, any problem reading its status, restarts without a deploy in 24 hours and memory in percent of its limit. Filter by workspace, team and state; "behind" picks sites on an older tinyzoo.',
    inputSchema: z.object({
      workspace: workspaceArg,
      team: z.string().max(120).optional().describe('Only this team\'s sites (any case, part of the name is enough).'),
      client: z.string().max(120).optional().describe('Older name for a workspace or team filter: sites whose workspace or team name contains it.'),
      state: z.enum(['up', 'down', 'unknown', 'behind']).optional().describe('up, down, unknown (not checked yet), or behind (older tinyzoo than the newest).'),
    }),
    annotations: readOnlyHints,
  }, ({ workspace, team, client, state }) => run(async () => {
    const { sites, latest } = await loadFleet(access, workspace)
    const c = client?.trim().toLowerCase()
    const t = team?.trim().toLowerCase()
    const picked = sites
      .filter((s) => !c || s.workspace.name.toLowerCase().includes(c) || s.team.name.toLowerCase().includes(c))
      .filter((s) => !t || s.team.name.toLowerCase().includes(t))
      .filter((s) => !state || (state === 'behind' ? s.outdated : s.state === state))
    return ok({ latest, count: picked.length, sites: picked.map(siteLine) })
  }))

  const listWorkspaces = () => run(async () => {
    const me = await meResponse({ id: access.userId, name: '', email: '' }, access)
    return ok({
      count: me.workspaces.length,
      workspaces: me.workspaces.map((w) => ({
        name: w.name, slug: w.slug, id: w.id, role: w.role, sites: w.sites, down: w.down || null, behind: w.behind || null,
        teams: w.teams.map((t) => ({ name: t.name, slug: t.slug, id: t.id, default: t.isDefault || null, sites: t.sites })),
      })),
    })
  })
  server.registerTool('list_workspaces', {
    title: 'List workspaces',
    description: 'The workspaces you are in (a company, or one client), your role in each, and the teams you see there, each with how many sites it has. Use a workspace\'s name in the other tools\' `workspace`, and a team\'s in add_site / update_site.',
    inputSchema: z.object({}),
    annotations: readOnlyHints,
  }, listWorkspaces)
  server.registerTool('list_clients', {
    title: 'List clients (workspaces)',
    description: 'Older name of list_workspaces: clients are workspaces now. Lists your workspaces and their teams.',
    inputSchema: z.object({}),
    annotations: readOnlyHints,
  }, listWorkspaces)

  server.registerTool('get_site', {
    title: 'Get a site',
    description: 'One site in full: its settings, the whole status the site reports (tinyzoo version, Node, database and migrations, collections with entry counts, accounts and sign-ins, media, webhooks, server errors, plugins), a summary of the last 24 hours of uptime checks (count, failures, uptime, average/p95/max response time, the last failure), its last 20 incidents, and its visits when it counts them (the last 7 complete days against the 7 before, any drop; site_traffic has more).',
    inputSchema: z.object({ site: siteRef, workspace: workspaceArg }),
    annotations: readOnlyHints,
  }, ({ site, workspace }) => run(async () => ok(await siteReport(await findSite(access, site, workspace), access))))

  server.registerTool('list_enclosures', {
    title: 'List enclosures',
    description: 'The Map: every enclosure (one running app that carries the designs of several sites) you see, with its id, name, workspace, the tinyzoo version on its host list and the one live, its designs (package, version on the list, version live, how many sites each draws), its sites (total, up, down, and how many you do not see), its live and last build, and how many problems it has (a site naming another enclosure or a design the list lacks, an address Keeper does not watch, a list that differs from the live build). Also the sites that are in no enclosure (a count and up to 50 names) and sites naming an enclosure Keeper does not know. Guests see none.',
    inputSchema: z.object({ workspace: workspaceArg }),
    annotations: readOnlyHints,
  }, ({ workspace }) => run(async () => {
    const map = buildMap(await loadHostContext(access, workspaceRef(access, workspace)))
    return ok({
      latest: map.latest,
      count: map.hosts.length,
      enclosures: map.hosts.map(enclosureLine),
      alone: { count: map.alone.length, sites: map.alone.slice(0, 50).map((s) => ({ name: s.name, workspace: s.workspace.name, url: s.url })) },
      unknownEnclosures: map.alone.filter((s) => s.reportedHost).map((s) => ({ site: s.name, url: s.url, names: s.reportedHost })),
    })
  }))

  server.registerTool('get_enclosure', {
    title: 'Get an enclosure',
    description: 'One enclosure in full: its summary, its host list (format tinyzoo-host: tinyzoo version, designs with package and version, registries), the sites in it (name, address, state, tinyzoo version, design, how Keeper knows it is there: its status or the enclosure\'s list of addresses, and problems), its last 10 builds (state, tinyzoo version and the versions resolved, which is live) and its last 10 changes (who, what). Name it by its id, its name or its uuid.',
    inputSchema: z.object({
      enclosure: z.string().min(1).max(200).describe('The enclosure: its id (the host list\'s `id`), its name, or its uuid (list_enclosures).'),
      workspace: workspaceArg,
    }),
    annotations: readOnlyHints,
  }, ({ enclosure, workspace }) => run(async () => {
    const { ctx, host } = await findEnclosure(access, enclosure, workspace)
    return ok(enclosureReport(await hostDetail(ctx, host)))
  }))

  server.registerTool('site_traffic', {
    title: 'Site traffic',
    description: 'How many people visit a site, from its analytics plugin (daily totals, no personal data): visitors, visits, pageviews, bounce rate and average visit time over the last `days` complete days, the same for the days just before and the change in percent, visitors per day (oldest first) or per week for long periods, and the top pages (with entry titles), sources, countries and devices. Top lists are added up from each day\'s top 10. A site without the plugin, or on an older tinyzoo, says so. `today` is read live from the site (tinyzoo 1.6+): who is on it right now, today so far against yesterday up to the same time, today\'s top pages and sources.',
    inputSchema: z.object({
      site: siteRef,
      workspace: workspaceArg,
      days: z.number().int().min(7).max(365).optional().describe('How many complete days, ending yesterday (default 30, at most 365).'),
    }),
    annotations: readOnlyHints,
  }, ({ site, workspace, days }) => run(async () => {
    const row = await findSite(access, site, workspace)
    const n = days ?? 30
    const [r, live] = await Promise.all([trafficReport(row, n), siteLive(row)])
    const today = todayLine(live)
    if (!r.through) {
      return ok({
        site: row.name,
        available: r.available,
        today,
        error: r.error,
        note: !r.available ? 'The site does not count visits: its status does not list the analytics plugin (tinyzoo/analytics).' : r.error ? null : 'Keeper has not read this site\'s visits yet; it asks about once an hour.',
      })
    }
    const perDay = r.series.map((p) => p.visitors)
    const weekly = n > 60
    const trend = weekly
      ? Array.from({ length: Math.ceil(perDay.length / 7) }, (_, i) => perDay.slice(Math.max(0, perDay.length - (i + 1) * 7), perDay.length - i * 7).reduce((a, b) => a + b, 0)).reverse()
      : perDay
    return ok({
      site: row.name,
      from: r.series[0]?.day,
      through: r.through,
      countingSince: r.since,
      totals: totalsLine(r.totals),
      previous: totalsLine(r.previous),
      changePct: { visitors: changePct(r.totals.visitors, r.previous.visitors), pageviews: changePct(r.totals.pageviews, r.previous.pageviews) },
      trend: { unit: weekly ? 'visitors per week, the last week last (the first may be shorter)' : 'visitors per day, oldest first', values: trend },
      pages: r.pages.map((p) => ({ path: p.value, title: p.title, visitors: p.visitors, pageviews: p.pageviews })),
      sources: r.sources.map((p) => ({ source: p.value, visitors: p.visitors })),
      countries: r.countries.map((p) => ({ country: p.value, visitors: p.visitors })),
      devices: r.devices.map((p) => ({ device: p.value, visitors: p.visitors })),
      drop: r.drop ? { since: r.drop.day, perDay: r.drop.perDay, usualPerDay: r.drop.baselinePerDay } : null,
      today,
      error: r.error,
    })
  }))

  server.registerTool('workspace_traffic', {
    title: 'Workspace traffic',
    description: 'How many people visit all the sites of a workspace (or one team of it, or every workspace you work in) added up, with a line per site: visitors, visits, pageviews, bounces and time per visit against the period before, and the top pages (with their site), sources, countries and devices across the sites. `period` "today" is read live from the sites: who is on them right now (the last 5 minutes), today so far by hour, against yesterday up to the same time; the sites need tinyzoo 1.6 for it. 7, 30 or 90 are complete days, ending yesterday. Visitors add up per site: one person on two sites counts twice.',
    inputSchema: z.object({
      workspace: workspaceArg,
      team: z.string().max(120).optional().describe('Only this team of the workspace: its address slug (list_workspaces). Leave out for every team.'),
      period: z.enum(['today', '7', '30', '90']).optional().describe('"today" (live), or 7, 30 or 90 complete days ending yesterday (default 30).'),
    }),
    annotations: readOnlyHints,
  }, ({ workspace, team, period }) => run(async () => {
    const ws = workspaceRef(access, workspace)
    let rows = await loadSites(access, ws, ws ? team : undefined)
    if (!ws) {
      const working = new Set(access.memberships.filter((m) => m.role !== 'guest').map((m) => m.workspaceId))
      rows = rows.filter((x) => working.has(x.workspaceId))
    }
    const r = await scopeTraffic(rows, period ?? '30')
    const today = r.period === 'today'
    return ok({
      period: today ? `today (${r.through}), live` : `${r.period} days to ${r.through}`,
      sites: r.sites.length,
      activeNow: r.active,
      totals: totalsLine(r.totals),
      previous: { ...totalsLine(r.previous), is: today ? 'yesterday up to the same time' : `the ${r.period} days before` },
      changePct: { visitors: changePct(r.totals.visitors, r.previous.visitors), pageviews: changePct(r.totals.pageviews, r.previous.pageviews) },
      todaySoFar: r.today ? { visitors: r.today.visitors, pageviews: r.today.pageviews } : null,
      trend: { unit: today ? 'visitors an hour today, from midnight' : 'visitors per day, oldest first', values: r.series.map((p) => p.visitors) },
      perSite: r.sites.map((x) => ({ x, n: x.available && !(today && x.error) })).map(({ x, n }) => ({
        site: x.name,
        workspace: x.workspace.name,
        team: x.team.name,
        counts: x.available || null,
        activeNow: x.active,
        visitors: n ? x.totals.visitors : null,
        before: n ? x.previous.visitors : null,
        changePct: n ? changePct(x.totals.visitors, x.previous.visitors) : null,
        pageviews: n ? x.totals.pageviews : null,
        error: x.error,
      })),
      pages: r.pages.map((p) => ({ site: p.site.name, path: p.value, title: p.title, visitors: p.visitors, pageviews: p.pageviews })),
      sources: r.sources.map((p) => ({ source: p.value, visitors: p.visitors })),
      countries: r.countries.map((p) => ({ country: p.value, visitors: p.visitors })),
      devices: r.devices.map((p) => ({ device: p.value, visitors: p.visitors })),
    })
  }))

  server.registerTool('list_versions', {
    title: 'List versions',
    description: 'Sites grouped by the tinyzoo version they run, newest first, with the newest release and whether each version is behind it. Sites whose version is unknown (no status yet) are listed apart, with the reason.',
    inputSchema: z.object({ workspace: workspaceArg }),
    annotations: readOnlyHints,
  }, ({ workspace }) => run(async () => {
    const { sites, latest } = await loadFleet(access, workspace)
    const groups = new Map<string, SiteSummary[]>()
    for (const s of sites) if (s.version) groups.set(s.version, [...(groups.get(s.version) ?? []), s])
    const versions = [...groups.keys()].sort(compareVersions).reverse()
    return ok({
      latest,
      versions: versions.map((v) => ({
        version: v,
        behind: (latest ? compareVersions(v, latest) < 0 : false) || null,
        sites: groups.get(v)!.map((s) => ({ id: s.id, name: s.name, workspace: s.workspace.name, team: s.team.name })),
      })),
      unknown: sites.filter((s) => !s.version).map((s) => ({ id: s.id, name: s.name, reason: s.statusError ?? (s.hasToken ? 'Status not read yet' : 'No status token set') })),
    })
  }))

  server.registerTool('list_incidents', {
    title: 'List incidents',
    description: 'Stretches of time sites were down, newest first: when each started and ended, how long it lasted (minutes) and the cause the uptime check saw. Open incidents have no end.',
    inputSchema: z.object({
      site: siteRef.optional().describe('Only this site (id, name or address). Leave out for all sites.'),
      workspace: workspaceArg,
      open: z.boolean().optional().describe('true: only incidents still going on.'),
      days: z.number().int().min(1).max(365).optional().describe('How far back, in days (default 30).'),
      limit: z.number().int().min(1).max(200).optional().describe('At most this many (default 50).'),
    }),
    annotations: readOnlyHints,
  }, ({ site, workspace, open, days, limit }) => run(async () => {
    const ws = workspaceRef(access, workspace)
    const one = site ? await findSite(access, site, ws) : null
    const rows = await useDb().select({
      id: schema.incidents.id, siteId: schema.sites.id, name: schema.sites.name,
      startedAt: schema.incidents.startedAt, endedAt: schema.incidents.endedAt, cause: schema.incidents.cause, app: schema.incidents.app,
    })
      .from(schema.incidents)
      .innerJoin(schema.sites, eq(schema.sites.id, schema.incidents.siteId))
      .where(and(
        visibleSites(access),
        ws ? eq(schema.sites.workspaceId, membershipOf(access, ws).workspaceId) : undefined,
        one ? eq(schema.sites.id, one.id) : undefined,
        open ? isNull(schema.incidents.endedAt) : undefined,
        gte(schema.incidents.startedAt, new Date(Date.now() - (days ?? 30) * DAY)),
      ))
      .orderBy(desc(schema.incidents.startedAt))
      .limit(limit ?? 50)
    return ok({
      count: rows.length,
      incidents: rows.map((r) => ({
        site: r.name,
        siteId: r.siteId,
        startedAt: r.startedAt.toISOString(),
        endedAt: r.endedAt?.toISOString(),
        minutes: Math.round(((r.endedAt?.getTime() ?? Date.now()) - r.startedAt.getTime()) / 60_000),
        open: !r.endedAt || null,
        cause: r.cause,
        // The shared app the site ran in: incidents of its sites that start together are one outage of the app.
        app: r.app ?? undefined,
      })),
    })
  }))

  // ── writes ──

  server.registerTool('add_site', {
    title: 'Add a site',
    description: 'Start watching a tinyzoo site. Keeper checks it straight away (uptime, status, certificate) and answers with what it found. The status token is the site\'s NUXT_CMS_STATUS_TOKEN; it is stored encrypted and never shown again. Needs a write token.',
    inputSchema: z.object({
      name: z.string().min(1).max(120).describe('What the team calls the site.'),
      url: z.string().min(1).max(500).describe('The site\'s address, e.g. https://example.com (only the origin is kept).'),
      workspace: z.string().max(120).optional().describe('The workspace it belongs to (name, slug or id). Needed when you can add sites in more than one; without `team` the site goes to the workspace\'s default team.'),
      team: z.string().max(120).optional().describe('The team it belongs to, by name (list_workspaces).'),
      client: z.string().max(120).optional().describe('Older name: a workspace or team, by name.'),
      ...fields,
      statusToken: z.string().max(500).optional().describe('The site\'s NUXT_CMS_STATUS_TOKEN, for its status (version, content, errors). Without it Keeper still checks uptime and the certificate.'),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  }, (args) => run(async () => {
    const denied = canWrite()
    if (denied) return denied
    const { workspace, team, client, statusToken, ...rest } = args
    const where = await teamFor(access, { workspace, team, client })
    const data = parseSite(siteInput, { ...rest, ...where, token: statusToken })
    const [twin] = await useDb().select({ id: schema.sites.id, name: schema.sites.name }).from(schema.sites).where(eq(schema.sites.url, data.url))
    if (twin) {
      // Name it only to someone who may see it.
      const seen = (await selectSites(and(eq(schema.sites.id, twin.id), visibleSites(access)))).length > 0
      return fail(seen ? `${twin.name} already watches ${data.url}. Change it with update_site.` : `Keeper already watches ${data.url} in a workspace you are not in.`)
    }
    const id = await createSite(event, access, data, { wait: true })
    return ok({ added: true, ...(await siteReport((await siteById(id))!, access)) })
  }))

  server.registerTool('add_enclosure', {
    title: 'Add an enclosure',
    description: 'Put an enclosure (one running app that carries the designs of several sites) on the Map, from its host list (format tinyzoo-host, version 1: id, tinyzoo version, designs with id and package). The list\'s `id` is the enclosure\'s address for good: its sites name it in their status, and Keeper matches them to it at once. Only the record: nothing is built or deployed. Owners and admins of the workspace; needs a write token. Answers like get_enclosure.',
    inputSchema: z.object({
      workspace: z.string().min(1).max(120).describe('The workspace it belongs to (name, slug or id, list_workspaces).'),
      list: z.union([z.string(), z.record(z.string(), z.unknown())]).describe('The host list, as JSON text or an object.'),
      name: hostNameInput.optional().describe('What people call it; without one, the list\'s id.'),
      notes: hostNotesInput.optional().describe('Notes for people.'),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, ({ workspace, list: input, name, notes }) => run(async () => {
    const denied = canWrite()
    if (denied) return denied
    const m = membershipOf(access, workspaceRef(access, workspace)!)
    requireHostCreate(access, m)
    const list = checkedHostList(input)
    const [row] = await useDb().insert(schema.hosts).values({
      workspaceId: m.workspaceId,
      slug: list.id,
      name: hostNameOr(name, list),
      notes: notes ?? '',
      list,
      listUpdatedAt: new Date(),
      listUpdatedBy: access.userId,
    }).returning({ id: schema.hosts.id, slug: schema.hosts.slug }).catch((err) => hostIdTaken(err, list.id))
    await logHostAction(access, { id: row!.id, slug: row!.slug, workspaceId: m.workspaceId }, 'create', { designs: list.designs.map((d) => d.id), tinyzoo: list.tinyzoo })
    const { ctx, host } = await findEnclosure(access, row!.id, m.slug)
    return ok({ added: true, ...enclosureReport(await hostDetail(ctx, host)) })
  }))

  server.registerTool('update_site', {
    title: 'Change a site',
    description: 'Change a site\'s name, team (within its workspace), address, environment, notes, repository or status token. Fields left out stay as they are. statusToken "" removes the stored token. A new address or token is checked straight away. Needs a write token.',
    inputSchema: z.object({
      site: siteRef,
      name: z.string().min(1).max(120).optional().describe('A new name.'),
      url: z.string().min(1).max(500).optional().describe('A new address (the checks start over).'),
      team: z.string().max(120).optional().describe('Another team of the site\'s workspace, by name.'),
      ...fields,
      statusToken: z.string().max(500).optional().describe('A new NUXT_CMS_STATUS_TOKEN for the site, or "" to remove it.'),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, ({ site, statusToken, team, ...rest }) => run(async () => {
    const denied = canWrite()
    if (denied) return denied
    const row = await findSite(access, site)
    const moveTo = team ? (await teamFor(access, { workspace: row.workspace.slug, team })).teamId : undefined
    const data = parseSite(siteInput.partial(), { ...rest, ...(moveTo ? { teamId: moveTo } : {}), ...(statusToken !== undefined ? { token: statusToken } : {}) })
    if (!Object.keys(data).length) return fail('Nothing to change: give at least one field.')
    await updateSite(event, access, row, data, { wait: true })
    const fresh = await siteById(row.id)
    return ok({ updated: Object.keys(data).map((k) => (k === 'token' ? 'statusToken' : k === 'teamId' ? 'team' : k)), site: siteLine(summarize(fresh!, (await uptimeFor([row.id])).get(row.id), await latestKnown([fresh!]))) })
  }))

  server.registerTool('check_site', {
    title: 'Check a site now',
    description: 'Run the uptime check and read the status now, instead of waiting for the next round (uptime every minute, status every few minutes). Use it after a deploy to confirm the new tinyzoo version. Answers like get_site. Needs a write token.',
    inputSchema: z.object({ site: siteRef }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, ({ site }) => run(async () => {
    const denied = canWrite()
    if (denied) return denied
    const row = await findSite(access, site)
    writableSite(access, row)
    return ok(await siteReport(row, access, await checkNow(row, access)))
  }))

  server.registerTool('remove_site', {
    title: 'Remove a site',
    description: 'Stop watching a site and delete its checks and incidents. This cannot be undone. Pass the site\'s exact name as confirm. The site itself is not touched. Needs a write token.',
    inputSchema: z.object({
      site: siteRef,
      confirm: z.string().describe('The site\'s exact name, to confirm.'),
    }),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, ({ site, confirm }) => run(async () => {
    const denied = canWrite()
    if (denied) return denied
    const row = await findSite(access, site)
    writableSite(access, row)
    if (confirm !== row.name) return fail(`To remove it, pass confirm: "${row.name}" (the site's exact name).`)
    await removeSite(row)
    return ok({ removed: { id: row.id, name: row.name, url: row.url } })
  }))

  return server
}

let handler: McpHttpHandler | undefined

/** One handler for every request: a fresh server per request, for the request's access (passed as authInfo). */
export function keeperMcpHandler(): McpHttpHandler {
  handler ??= createMcpHandler(({ authInfo }) => {
    const { event, access } = authInfo?.extra as { event: H3Event; access: Access }
    return createKeeperMcp(event, access)
  }, {
    responseMode: 'json',
    onerror: (err) => console.error('[keeper] mcp', err?.message ?? err),
  })
  return handler
}
