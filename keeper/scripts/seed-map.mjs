#!/usr/bin/env node
// Fill a LOCAL Keeper with made-up data to look at the Map: six sites, two enclosures
// ("Client sites" and "Templates"), their lists, addresses, builds and action log.
//
//   pnpm --filter tinyzoo-keeper seed:map                 (into the first workspace)
//   pnpm --filter tinyzoo-keeper seed:map -- --workspace studio
//
// Reads NUXT_DATABASE_URL (or DATABASE_URL) from the environment or keeper/.env. Run it again
// and nothing is added twice (sites are found by address, enclosures by id).
//
// The sites are made up (example.com and friends). Keeper's uptime checks run every minute
// and mark them down after two failed checks, so after about two minutes they all show as
// down, and the Map with them. Look at the Map straight after the seed, or stop Keeper's checks.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const keeperDir = join(dirname(fileURLToPath(import.meta.url)), '..')

function fromEnvFile(name) {
  const file = join(keeperDir, '.env')
  if (!existsSync(file)) return undefined
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m && m[1] === name) return m[2].replace(/^["']|["']$/g, '')
  }
  return undefined
}
const url = process.env.NUXT_DATABASE_URL || process.env.DATABASE_URL || fromEnvFile('NUXT_DATABASE_URL') || fromEnvFile('DATABASE_URL')
if (!url) {
  console.error('No database: set NUXT_DATABASE_URL (or DATABASE_URL), or put it in keeper/.env.')
  process.exit(2)
}
// Made-up sites belong in a database on this machine only, never in a deployed Keeper's.
const dbHost = (() => { try { return new URL(url).hostname } catch { return '' } })()
if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(dbHost)) {
  console.error(`Refusing to seed ${dbHost || 'that database'}: the seed is for a Keeper database on this machine (localhost) only.`)
  process.exit(2)
}
const argAt = process.argv.indexOf('--workspace')
const wantedWorkspace = argAt > -1 ? process.argv[argAt + 1] : null

const ago = (hours) => new Date(Date.now() - hours * 3_600_000)

/** A minimal, valid tinyzoo-status v1 answer. */
function statusOf(site, tinyzoo, host) {
  const at = new Date().toISOString()
  return {
    format: 'tinyzoo-status',
    version: 1,
    at,
    tinyzoo,
    node: 'v22.12.0',
    instance: { startedAt: ago(30).toISOString() },
    site: { publicUrl: site.url, admin: '/admin', auth: 'builtin', locales: null },
    database: { ok: true, migrations: 'done', bytes: 12_000_000 },
    content: { collections: [], lastEditAt: ago(20).toISOString(), untranslated: 0 },
    people: { active: 2, invited: 0, disabled: 0, signedInLast30Days: 2, lastSignInAt: ago(20).toISOString() },
    media: { files: 40, bytes: 80_000_000 },
    webhooks: { urls: 0, signed: false },
    errors: { last24h: { request: 0, task: 0, webhook: 0 }, lastAt: null },
    plugins: [],
    ...(host ? { host } : {}),
  }
}

const SITES = [
  { name: 'Alpha Bakery', url: 'https://alpha.example.com', tinyzoo: '1.18.0', host: { id: 'clients', design: 'alpha' } },
  { name: 'Beta Studio', url: 'https://beta.example.com', tinyzoo: '1.18.0', host: { id: 'clients', design: 'beta' } },
  // Older tinyzoo: it does not say where it runs; the enclosure's list of addresses does.
  { name: 'Gamma Gallery', url: 'https://gamma.example.net', tinyzoo: '1.17.0', host: null },
  { name: 'Delta Dance', url: 'https://delta.example.org', tinyzoo: '1.18.0', host: { id: 'templates', design: 'studio' }, down: true },
  // Names an enclosure Keeper does not know.
  { name: 'Epsilon Notes', url: 'https://epsilon.example.com', tinyzoo: '1.16.0', host: { id: 'old-pilot', design: 'notes' } },
  // Runs alone.
  { name: 'Zeta Garden', url: 'https://zeta.example.org', tinyzoo: '1.18.0', host: null },
]

const CLIENTS = {
  format: 'tinyzoo-host',
  version: 1,
  id: 'clients',
  tinyzoo: '1.19.0',
  designs: [
    { id: 'alpha', package: '@acme/alpha-web', version: '1.4.0' },
    { id: 'beta', package: 'file:../packs/beta-web-2.1.0.tgz', version: '2.1.0' },
    { id: 'gamma', package: '@acme/gamma-web', version: '2.3.1' },
  ],
  registries: { '@acme': 'https://registry.example.com/npm/' },
}
const TEMPLATES = {
  format: 'tinyzoo-host',
  version: 1,
  id: 'templates',
  tinyzoo: '1.18.0',
  designs: [
    { id: 'studio', package: '@acme/studio-template', version: '0.9.0' },
    { id: 'shop', package: 'https://packs.example.com/shop-template-0.4.0.tgz', version: '0.4.0' },
  ],
}

const client = new pg.Client({ connectionString: url })
await client.connect()
const q = async (text, params = []) => (await client.query(text, params)).rows
const made = { sites: 0, hosts: 0, placements: 0 }

try {
  const [ws] = wantedWorkspace
    ? await q('select id, slug, name from workspaces where slug = $1', [wantedWorkspace])
    : await q('select id, slug, name from workspaces order by created_at limit 1')
  if (!ws) throw new Error(wantedWorkspace ? `No workspace "${wantedWorkspace}".` : 'No workspace yet: open Keeper and make the first account.')
  const [team] = await q('select id from teams where workspace_id = $1 order by is_default desc, created_at limit 1', [ws.id])
  const [owner] = await q("select user_id from workspace_members where workspace_id = $1 order by (role = 'owner') desc, created_at limit 1", [ws.id])
  const userId = owner?.user_id ?? null

  // Sites, found by address.
  const siteIds = {}
  for (const s of SITES) {
    const [found] = await q('select id from sites where workspace_id = $1 and url = $2', [ws.id, s.url])
    if (found) { siteIds[s.url] = found.id; continue }
    const [row] = await q(
      `insert into sites (workspace_id, team_id, name, url, state, state_since, last_check_at, last_response_ms, status, status_at)
       values ($1, $2, $3, $4, $5, $6, now(), $7, $8, now()) returning id`,
      [ws.id, team.id, s.name, s.url, s.down ? 'down' : 'up', ago(s.down ? 3 : 200), s.down ? null : 180, JSON.stringify(statusOf(s, s.tinyzoo, s.host))],
    )
    siteIds[s.url] = row.id
    made.sites++
  }

  // Enclosures, found by id (unique across Keeper). Their builds and log come with them.
  async function enclosure(name, notes, list, builds, actions, placements) {
    const [exists] = await q('select id from hosts where slug = $1', [list.id])
    if (exists) return
    const [host] = await q(
      'insert into hosts (workspace_id, slug, name, notes, list, list_updated_at, list_updated_by) values ($1, $2, $3, $4, $5, $6, $7) returning id',
      [ws.id, list.id, name, notes, JSON.stringify(list), ago(5), userId],
    )
    let liveId = null
    for (const b of builds) {
      const [row] = await q(
        `insert into host_builds (host_id, number, list, resolved, state, error, started_at, finished_at, deployed_at, started_by, source)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'recorded') returning id`,
        [host.id, b.number, JSON.stringify(b.list ?? list), b.resolved ? JSON.stringify(b.resolved) : null, b.state, b.error ?? null,
          ago(b.hoursAgo + 0.1), ago(b.hoursAgo), b.live ? ago(b.hoursAgo - 0.05) : null, userId],
      )
      if (b.live) liveId = row.id
    }
    if (liveId) await q('update hosts set live_build_id = $1 where id = $2', [liveId, host.id])
    for (const p of placements) {
      const [taken] = await q('select 1 from host_placements where address = $1', [p.address])
      if (taken) continue
      await q('insert into host_placements (host_id, address, design, created_by) values ($1, $2, $3, $4)', [host.id, p.address, p.design, userId])
      made.placements++
    }
    for (const a of actions) {
      await q(
        'insert into host_actions (host_id, host_slug, workspace_id, at, user_id, via, action, detail, outcome) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
        [host.id, list.id, ws.id, ago(a.hoursAgo), userId, a.via ?? 'session', a.action, JSON.stringify(a.detail ?? {}), a.outcome ?? 'ok'],
      )
    }
    made.hosts++
  }

  const resolvedClients = (tinyzoo, alpha) => ({ tinyzoo, designs: [
    { id: 'alpha', package: '@acme/alpha-web', version: alpha },
    { id: 'beta', package: 'file:../packs/beta-web-2.1.0.tgz', version: '2.1.0' },
    { id: 'gamma', package: '@acme/gamma-web', version: '2.3.1' },
  ] })

  await enclosure('Client sites', 'Small sites of our clients, on one shared app.', CLIENTS, [
    { number: 1, state: 'built', hoursAgo: 96, resolved: resolvedClients('1.17.0', '1.3.0') },
    { number: 2, state: 'failed', hoursAgo: 52, error: 'Could not fetch @acme/gamma-web@2.3.1: the registry answered 404.' },
    { number: 3, state: 'built', live: true, hoursAgo: 30, resolved: resolvedClients('1.18.0', '1.3.2') },
  ], [
    { action: 'create', hoursAgo: 100, detail: { designs: ['alpha', 'beta'], tinyzoo: '1.17.0' } },
    { action: 'record-build', hoursAgo: 96, detail: { number: 1, state: 'built', live: true, tinyzoo: '1.17.0' } },
    { action: 'place', hoursAgo: 80, detail: { address: 'gamma.example.net', design: 'gamma' } },
    { action: 'record-build', hoursAgo: 52, via: 'token', detail: { number: 2, state: 'failed', live: false, tinyzoo: '1.18.0' } },
    { action: 'record-build', hoursAgo: 30, via: 'token', detail: { number: 3, state: 'built', live: true, tinyzoo: '1.18.0' } },
    { action: 'list', hoursAgo: 5, detail: { tinyzoo: { from: '1.18.0', to: '1.19.0' }, changed: [{ id: 'alpha', from: '1.3.2', to: '1.4.0' }] } },
    { action: 'unplace', hoursAgo: 4, outcome: 'refused', detail: { address: 'beta.example.com' } },
  ], [
    { address: 'gamma.example.net', design: 'gamma' },
    { address: 'alpha.example.com', design: 'alpha' },
    // Keeper does not watch this address.
    { address: 'unwatched.example.com', design: 'alpha' },
    // A design that is not on the list.
    { address: 'poster.example.net', design: 'poster' },
  ])

  await enclosure('Templates', '', TEMPLATES, [
    { number: 1, state: 'built', live: true, hoursAgo: 70, resolved: { tinyzoo: '1.18.0', designs: [
      { id: 'studio', package: '@acme/studio-template', version: '0.9.0' },
      { id: 'shop', package: 'https://packs.example.com/shop-template-0.4.0.tgz', version: '0.4.0' },
    ] } },
  ], [
    { action: 'create', hoursAgo: 72, detail: { designs: ['studio', 'shop'], tinyzoo: '1.18.0' } },
    { action: 'record-build', hoursAgo: 70, detail: { number: 1, state: 'built', live: true, tinyzoo: '1.18.0' } },
  ], [{ address: 'delta.example.org', design: 'studio' }])

  console.log(`Seeded workspace "${ws.name}" (${ws.slug}): ${made.sites} sites, ${made.hosts} enclosures, ${made.placements} addresses added.`)
  console.log('Open /w/' + ws.slug + '/t/all/map')
  console.log('')
  console.log('Note: Keeper checks these made-up sites every minute and marks them down after two minutes.')
}
finally {
  await client.end()
}
