import { sql } from 'drizzle-orm'
import { bigint, bigserial, boolean, customType, date, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import type { HostList } from '../../shared/hostList'
import type { HostActionKind, HostBuildResolved, HostBuildState } from '../../shared/types/hosts'
import type { CmsStatus } from '../../shared/types/status'
import type { TrafficDrop, TrafficItem } from '../../shared/types/traffic'

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date', precision: 3 })
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' })

/**
 * The logos Keeper shows (sites, teams, workspaces), kept by their content: `hash` is the bytes'
 * SHA-256, so the same picture is stored once and its address never changes. A row nothing points
 * at any more is removed when a logo is replaced (logos.ts).
 */
export const logos = pgTable('logos', {
  hash: text('hash').primaryKey(),
  // The picture's type, as Keeper read it from the bytes (image/png, image/svg+xml, …).
  type: text('type').notNull(),
  bytes: bytea('bytes').notNull(),
  // fill: a square icon that covers its tile (a home-screen icon, opaque); pad: a logo on a white tile.
  fit: text('fit').$type<'fill' | 'pad'>().notNull().default('pad'),
  createdAt: ts('created_at').notNull().defaultNow(),
})

/**
 * A workspace (Postyard's model): a company, or one client. It holds teams, a team holds
 * sites. Its people, alert addresses and invitations are its own.
 */
export const workspaces = pgTable('workspaces', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  // The workspace's part of /w/<slug>/t/<team>. Made from the name once and never follows a
  // rename, so links already shared keep working.
  slug: text('slug').notNull(),
  // Who looks after the sites, as guests read it ("looked after by Jagu"); '' = the workspace's name.
  signature: text('signature').notNull().default(''),
  // An uploaded logo (logos.hash); null = the default team's (logos.ts).
  logoHash: text('logo_hash'),
  // Who gets the down/up e-mails; empty = every member.
  alertEmails: jsonb('alert_emails').$type<string[]>().notNull().default([]),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [uniqueIndex('workspaces_slug_unique').on(t.slug)])

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  // Stored lower-cased.
  email: text('email').notNull(),
  name: text('name').notNull().default(''),
  passwordHash: text('password_hash').notNull(),
  // Bumped on a password change or removal: older sessions stop working.
  sessionVersion: integer('session_version').notNull().default(0),
  lastLoginAt: ts('last_login_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [uniqueIndex('users_email_unique').on(t.email)])

/**
 * Who is in a workspace, and as what. owner: everything, the only one who makes or removes
 * owners. admin: the workspace, its teams and people, every site. member: the sites of their
 * teams, and works on them. guest: a client's person, only looks at the sites of their teams.
 */
export const workspaceMembers = pgTable('workspace_members', {
  workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  role: text('role').$type<WorkspaceRole>().notNull().default('member'),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [primaryKey({ name: 'workspace_members_pk', columns: [t.workspaceId, t.userId] }), index('workspace_members_user_idx').on(t.userId)])

export type WorkspaceRole = 'owner' | 'admin' | 'member' | 'guest'

/**
 * A group of sites inside a workspace: a product, or a client's sites. Every workspace has one
 * default team (the one new sites and invitations fall back to). Owners and admins see every
 * team; members and guests only the teams they are on.
 */
export const teams = pgTable('teams', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  // The team's part of /w/<workspace>/t/<slug>: unique in the workspace, made once from the name.
  slug: text('slug').notNull(),
  isDefault: boolean('is_default').notNull().default(false),
  // An uploaded logo (logos.hash); null = its sites' (logos.ts).
  logoHash: text('logo_hash'),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [
  uniqueIndex('teams_workspace_slug_unique').on(t.workspaceId, t.slug),
  uniqueIndex('teams_workspace_name_unique').on(t.workspaceId, sql`lower(${t.name})`),
  // One default team per workspace.
  uniqueIndex('teams_one_default').on(t.workspaceId).where(sql`${t.isDefault}`),
])

/** Who is on a team. A lead changes the team's name and who is on it. */
export const teamMembers = pgTable('team_members', {
  teamId: uuid('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  role: text('role').$type<'lead' | 'member'>().notNull().default('member'),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [primaryKey({ name: 'team_members_pk', columns: [t.teamId, t.userId] }), index('team_members_user_idx').on(t.userId)])

/**
 * An invitation to a workspace (Postyard's `workspace_invitations`): an address, the role and the
 * teams they join. It travels as a link with a token that works for 7 days; only the
 * token's SHA-256 is kept. Accepting makes the account, or adds an existing one to the team.
 * One row per address and workspace: inviting again after an answer replaces it.
 */
export const workspaceInvitations = pgTable('workspace_invitations', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  // Stored lower-cased.
  email: text('email').notNull(),
  role: text('role').$type<WorkspaceRole>().notNull().default('member'),
  // The teams they join. Empty: the workspace's default team (a guest always names teams).
  teamIds: jsonb('team_ids').$type<string[]>().notNull().default([]),
  tokenHash: text('token_hash').notNull(),
  invitedBy: uuid('invited_by').references(() => users.id, { onDelete: 'set null' }),
  // pending, accepted or declined. A pending one past `expiresAt` has expired.
  status: text('status').$type<'pending' | 'accepted' | 'declined'>().notNull().default('pending'),
  expiresAt: ts('expires_at').notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
}, (t) => [
  uniqueIndex('workspace_invitations_token_unique').on(t.tokenHash),
  uniqueIndex('workspace_invitations_workspace_email_unique').on(t.workspaceId, t.email),
  index('workspace_invitations_email_idx').on(t.email),
])

export const sites = pgTable('sites', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  // The team the site belongs to (in the same workspace). A team with sites cannot be deleted.
  teamId: uuid('team_id').notNull().references(() => teams.id, { onDelete: 'restrict' }),
  // The site's origin, no trailing slash (https://example.com).
  url: text('url').notNull(),
  environment: text('environment').$type<'production' | 'staging'>().notNull().default('production'),
  // The site's NUXT_CMS_STATUS_TOKEN, encrypted (AES-GCM with NUXT_KEEPER_SECRET).
  tokenEnc: text('token_enc'),
  repoUrl: text('repo_url').notNull().default(''),
  notes: text('notes').notNull().default(''),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),

  // What the checks found (kept on the row so the overview is one query).
  state: text('state').$type<'up' | 'down' | 'unknown'>().notNull().default('unknown'),
  stateSince: ts('state_since'),
  failStreak: integer('fail_streak').notNull().default(0),
  lastCheckAt: ts('last_check_at'),
  lastResponseMs: integer('last_response_ms'),
  status: jsonb('status').$type<CmsStatus>(),
  statusAt: ts('status_at'),
  statusError: text('status_error'),
  certExpiresAt: ts('cert_expires_at'),
  certCheckedAt: ts('cert_checked_at'),
  certError: text('cert_error'),
  // When the "certificate expires soon" e-mail went out (once per certificate).
  certWarnedFor: ts('cert_warned_for'),
  // The build the site serves (Nuxt's /_nuxt/builds/latest.json): a new one means a deploy,
  // and the status is read again at once instead of at the next round.
  buildId: text('build_id'),
  // Visits (the site's analytics plugin): when Keeper last asked, why it could not read them,
  // the first and the last day the site has totals for.
  trafficCheckedAt: ts('traffic_checked_at'),
  trafficError: text('traffic_error'),
  trafficSince: date('traffic_since'),
  trafficThrough: date('traffic_through'),
  // The drop the team was told about (once per drop); null while visits are as usual.
  trafficDrop: jsonb('traffic_drop').$type<TrafficDrop>(),
  // The site's logo (logos.hash), read from the site itself: its status's brand icon, else the
  // icons its home page names (logos.ts). Where it came from, and when Keeper last looked.
  logoHash: text('logo_hash'),
  logoSource: text('logo_source'),
  logoCheckedAt: ts('logo_checked_at'),
  // The build the site served when its status was last read: a new start of the instance with the
  // same build is a restart without a deploy (site_restarts).
  statusBuildId: text('status_build_id'),
  // When the team was last told the site restarted without a deploy (at most once a day).
  restartAlertedAt: ts('restart_alerted_at'),
}, (t) => [index('sites_workspace_idx').on(t.workspaceId), index('sites_team_idx').on(t.teamId)])

/** One uptime check: GET /api/health/ready. */
export const checks = pgTable('checks', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  siteId: uuid('site_id').notNull().references(() => sites.id, { onDelete: 'cascade' }),
  at: ts('at').notNull().defaultNow(),
  ok: boolean('ok').notNull(),
  code: integer('code'),
  ms: integer('ms'),
  error: text('error'),
}, (t) => [index('checks_site_at_idx').on(t.siteId, t.at)])

/**
 * A site's visits on one day, from its analytics plugin (GET /api/content/_analytics/rollups):
 * totals, and the top pages, sources, countries and devices of the day. No personal data.
 */
export const siteTraffic = pgTable('site_traffic', {
  siteId: uuid('site_id').notNull().references(() => sites.id, { onDelete: 'cascade' }),
  // The site's own day (its time zone).
  day: date('day').notNull(),
  visitors: integer('visitors').notNull().default(0),
  visits: integer('visits').notNull().default(0),
  pageviews: integer('pageviews').notNull().default(0),
  bounces: integer('bounces').notNull().default(0),
  engagedMs: bigint('engaged_ms', { mode: 'number' }).notNull().default(0),
  pages: jsonb('pages').$type<TrafficItem[]>().notNull().default([]),
  sources: jsonb('sources').$type<TrafficItem[]>().notNull().default([]),
  countries: jsonb('countries').$type<TrafficItem[]>().notNull().default([]),
  devices: jsonb('devices').$type<TrafficItem[]>().notNull().default([]),
  fetchedAt: ts('fetched_at').notNull().defaultNow(),
}, (t) => [primaryKey({ name: 'site_traffic_pk', columns: [t.siteId, t.day] })])

/**
 * The site's instance started again although its build had not changed: a crash, the host killing
 * it for its memory, or the host moving it to another machine (Keeper cannot tell them apart).
 * `memoryPeak` and `memoryLimit` are from the status read before it (bytes): the last thing known.
 */
export const siteRestarts = pgTable('site_restarts', {
  id: uuid('id').primaryKey().defaultRandom(),
  siteId: uuid('site_id').notNull().references(() => sites.id, { onDelete: 'cascade' }),
  at: ts('at').notNull(),
  memoryPeak: bigint('memory_peak', { mode: 'number' }),
  memoryLimit: bigint('memory_limit', { mode: 'number' }),
  /** The shared app the site ran in (its status's `host.id`), or null for a site that runs alone: one restart of the app is a row per site. */
  app: text('app'),
  /** This row's restart was e-mailed (a shared app's restart is e-mailed once, for all its sites). */
  alerted: boolean('alerted').notNull().default(false),
}, (t) => [index('site_restarts_site_at_idx').on(t.siteId, t.at), index('site_restarts_app_at_idx').on(t.app, t.at)])

/** A stretch of time a site was down. */
export const incidents = pgTable('incidents', {
  id: uuid('id').primaryKey().defaultRandom(),
  siteId: uuid('site_id').notNull().references(() => sites.id, { onDelete: 'cascade' }),
  startedAt: ts('started_at').notNull(),
  endedAt: ts('ended_at'),
  cause: text('cause').notNull().default(''),
  /** The shared app the site ran in when it went down (its status's `host.id`), or null for a site that runs alone. */
  app: text('app'),
}, (t) => [index('incidents_site_idx').on(t.siteId, t.startedAt), index('incidents_app_idx').on(t.app, t.startedAt)])

/** Small bits of Keeper's own state (the newest tinyzoo release). */
export const state = pgTable('state', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
})

/**
 * Programs that registered themselves to connect over OAuth (RFC 7591). A registration grants
 * nothing: it is a name and the addresses a code may be sent back to. Every connection still
 * goes through a person on the consent page.
 */
export const oauthClients = pgTable('oauth_clients', {
  id: uuid('id').primaryKey().defaultRandom(),
  // What the client calls itself: a claim, shown next to the redirect host (a fact).
  name: text('name').notNull(),
  redirectUris: jsonb('redirect_uris').$type<string[]>().notNull(),
  clientUri: text('client_uri'),
  lastUsedAt: ts('last_used_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
})

/** An authorization waiting for a person to decide on the consent page. */
export const oauthRequests = pgTable('oauth_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  clientId: uuid('client_id').notNull().references(() => oauthClients.id, { onDelete: 'cascade' }),
  redirectUri: text('redirect_uri').notNull(),
  state: text('state'),
  codeChallenge: text('code_challenge').notNull(),
  // The most the client asked for.
  scope: text('scope').$type<'read' | 'write'>().notNull(),
  resource: text('resource'),
  // Set once: a request is decided only once.
  decidedAt: ts('decided_at'),
  expiresAt: ts('expires_at').notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
})

/** A code handed back to the client after consent, exchanged once for tokens. Only its SHA-256 is kept. */
export const oauthCodes = pgTable('oauth_codes', {
  id: uuid('id').primaryKey().defaultRandom(),
  codeHash: text('code_hash').notNull(),
  clientId: uuid('client_id').notNull().references(() => oauthClients.id, { onDelete: 'cascade' }),
  workspaceId: uuid('workspace_id').references(() => workspaces.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  redirectUri: text('redirect_uri').notNull(),
  codeChallenge: text('code_challenge').notNull(),
  resource: text('resource'),
  scope: text('scope').$type<'read' | 'write'>().notNull(),
  name: text('name').notNull(),
  consumedAt: ts('consumed_at'),
  expiresAt: ts('expires_at').notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [uniqueIndex('oauth_codes_hash_unique').on(t.codeHash)])

/**
 * An access token for the API and the MCP server (`Authorization: Bearer kpr_…`). Only its
 * SHA-256 is stored. It acts as the person who made it, while they are in the workspace:
 * removing them ends their tokens too.
 *
 * Two kinds, one table: a token made in Settings (`manual`, shown once, until revoked) and a
 * connection signed in over OAuth (`oauth`): its access token lasts an hour and is replaced
 * with the refresh token, which lasts 60 days from its last use.
 */
export const tokens = pgTable('tokens', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id').references(() => workspaces.id, { onDelete: 'cascade' }),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  // read: looks only; write: may also add, change, check and remove sites.
  scope: text('scope').$type<'read' | 'write'>().notNull().default('read'),
  // SHA-256 of the whole (current access) token, hex.
  hash: text('hash').notNull(),
  // The start of the token (kpr_ab12cd), to tell tokens apart in the list.
  prefix: text('prefix').notNull(),
  origin: text('origin').$type<'manual' | 'oauth'>().notNull().default('manual'),
  // The OAuth client that signed in (null for a token made by hand, or a client since removed).
  clientId: uuid('client_id').references(() => oauthClients.id, { onDelete: 'set null' }),
  accessExpiresAt: ts('access_expires_at'),
  refreshHash: text('refresh_hash'),
  refreshExpiresAt: ts('refresh_expires_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
  lastUsedAt: ts('last_used_at'),
  revokedAt: ts('revoked_at'),
}, (t) => [
  uniqueIndex('tokens_hash_unique').on(t.hash),
  uniqueIndex('tokens_refresh_hash_unique').on(t.refreshHash),
  index('tokens_workspace_idx').on(t.workspaceId),
])

/**
 * An enclosure: one running app that carries several designs, each drawing one or more sites
 * (docs/enclosures-plan.md). `list` is its host list: which designs, at which versions, on which
 * tinyzoo. Keeper only keeps and shows it; it builds and deploys nothing yet.
 */
export const hosts = pgTable('hosts', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  // The list's `id`: what sites name in their status. Unique across Keeper, never changes.
  slug: text('slug').notNull(),
  name: text('name').notNull(),
  notes: text('notes').notNull().default(''),
  list: jsonb('list').$type<HostList>().notNull(),
  listUpdatedAt: ts('list_updated_at'),
  listUpdatedBy: uuid('list_updated_by').references(() => users.id, { onDelete: 'set null' }),
  // The build the enclosure serves now (host_builds.id). No foreign key: host_builds points back
  // at hosts; the code keeps it right.
  liveBuildId: uuid('live_build_id'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
}, (t) => [uniqueIndex('hosts_slug_unique').on(t.slug), index('hosts_workspace_idx').on(t.workspaceId)])

/**
 * A build of an enclosure: recorded by whoever built it (`recorded`), or, with Run later, started
 * on a runner (`runner`). `list` is the list it was built from, `resolved` what actually went in.
 * `number` counts 1, 2, 3 … per enclosure.
 */
export const hostBuilds = pgTable('host_builds', {
  id: uuid('id').primaryKey().defaultRandom(),
  hostId: uuid('host_id').notNull().references(() => hosts.id, { onDelete: 'cascade' }),
  number: integer('number').notNull(),
  list: jsonb('list').$type<HostList>().notNull(),
  resolved: jsonb('resolved').$type<HostBuildResolved>(),
  state: text('state').$type<HostBuildState>().notNull().default('queued'),
  error: text('error'),
  startedAt: ts('started_at'),
  finishedAt: ts('finished_at'),
  // When it last went live.
  deployedAt: ts('deployed_at'),
  startedBy: uuid('started_by').references(() => users.id, { onDelete: 'set null' }),
  source: text('source').$type<'recorded' | 'runner'>().notNull().default('recorded'),
  // Which runner took it, and its own id for the job (both empty for a recorded build).
  runner: text('runner').notNull().default(''),
  runnerRef: text('runner_ref').notNull().default(''),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [uniqueIndex('host_builds_host_number_unique').on(t.hostId, t.number)])

/**
 * An enclosure's own list of addresses: a site Keeper knows is there before (or without) its
 * status saying so. `address` is a host name, lower case. One address lives in one enclosure.
 */
export const hostPlacements = pgTable('host_placements', {
  id: uuid('id').primaryKey().defaultRandom(),
  hostId: uuid('host_id').notNull().references(() => hosts.id, { onDelete: 'cascade' }),
  address: text('address').notNull(),
  design: text('design').notNull(),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [uniqueIndex('host_placements_address_unique').on(t.address)])

/**
 * Every change to an enclosure, with who made it. Kept when the enclosure is deleted (`hostSlug`
 * stays, `hostId` goes null). `detail` holds a few keys of what changed, never a secret.
 */
export const hostActions = pgTable('host_actions', {
  id: uuid('id').primaryKey().defaultRandom(),
  hostId: uuid('host_id').references(() => hosts.id, { onDelete: 'set null' }),
  hostSlug: text('host_slug').notNull(),
  workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  at: ts('at').notNull().defaultNow(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  via: text('via').$type<'session' | 'token'>().notNull(),
  tokenId: uuid('token_id').references(() => tokens.id, { onDelete: 'set null' }),
  action: text('action').$type<HostActionKind>().notNull(),
  detail: jsonb('detail').$type<Record<string, unknown>>().notNull().default({}),
  outcome: text('outcome').$type<'ok' | 'refused' | 'failed'>().notNull().default('ok'),
}, (t) => [index('host_actions_host_at_idx').on(t.hostId, t.at), index('host_actions_workspace_at_idx').on(t.workspaceId, t.at)])
