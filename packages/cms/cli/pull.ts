/**
 * `tinyzoo pull` and `tinyzoo push` — a site's content between environments, through the site
 * itself (server/utils/cmsTransfer.ts): no database address or storage key of the other side is
 * needed, so it works on any host. Sign in once with `tinyzoo login <address>` (cli/remote.ts), or
 * set $TINYZOO_TOKEN.
 *
 *   tinyzoo pull                  make this site's content a copy of the remembered site's
 *   tinyzoo pull --dry-run        only show what would change
 *   tinyzoo pull --only team,faq  only this content (and the files it uses)
 *   tinyzoo push                  fill the remembered site, which has no content yet, with this one's
 *
 * ── pull ────────────────────────────────────────────────────────────────────────
 * A mirror: afterwards this site has exactly the other site's entries, globals, links, media
 * library and site settings, with the same ids (so every later pull lines up by id, even when the
 * two were seeded apart). Accounts, form submissions, saved versions, the audit log and analytics
 * are never copied, and this site's own stay as they are.
 *
 *  1. Refuses to write into a database that is not on this machine (`--allow-remote-target`), or
 *     with NODE_ENV=production: pull is for a developer's copy.
 *  2. Downloads the archive (`tinyzoo export`'s format, without the files) and checks the content
 *     models fit, as `tinyzoo import` does.
 *  3. Shows what changes, per content: added, changed, removed, unchanged. Entries are matched by
 *     id; an entry added and one removed with the same address (or other unique field) are shown
 *     as one, so the first pull after two separate seeds reads as renames, not as everything new.
 *     This matching is for the report only: what is written is the other site's, by id.
 *  4. Lists what was changed here since the last pull (`.tinyzoo/last-pull.json`): the pull
 *     overwrites it.
 *  5. Asks (`--yes` does not; outside a terminal it must be given).
 *  6. Backs this site's content up first (`.tinyzoo/backups/`, the newest 5, with submissions and
 *     saved versions): `tinyzoo import <backup> --replace` puts it back.
 *  7. Downloads the files that are not here yet (by storage key and size: a key is a random uuid
 *     given at upload, so the same key and size is the same file), four at a time. A pull that
 *     stopped half way starts again where it was.
 *  8. Imports with `--replace` in one transaction, and rebuilds the search index. With `--only`,
 *     the entries of that content are updated by id and the ones the site does not have removed
 *     instead (other content here may point at them).
 *
 * ── push ────────────────────────────────────────────────────────────────────────
 * Only into a site that has no content yet (a site going live for the first time): the site checks
 * it, and refuses otherwise. Files first, then the archive; you confirm by typing the site's host.
 */
import { createHash } from 'node:crypto'
import { createWriteStream, existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { CmsEntity, CmsRegistry } from '../src/index'
import { exportContent, loadRegistry } from './export'
import { importContent } from './import'
import { noDatabaseMessage } from './backup'
import { extractTarGz } from './tar'
import {
  ARCHIVE_FILES, canonicalJson, databaseName, describeDatabase, describeSchema, diffSchemas, formatDifferences, hostSettings,
  parseArgs, readJsonl, refuseCustomTypes, storageFromSettings,
  type Entry, type Manifest, type TransferStorage,
} from './transfer'
import { projectFolder, refusalOf, resolveSite, TransferSite, TransferStop } from './remote'

export const LAST_PULL_FILE = 'last-pull.json'
export const BACKUPS_KEPT = 5

export interface TransferIo {
  cwd: string
  env: Record<string, string | undefined>
  log: (line: string) => void
  fetch?: typeof fetch
  /** Whether a person can be asked (a terminal). */
  interactive?: boolean
  /** Ask a question; resolves to the answer typed. */
  ask?: (question: string) => Promise<string>
  /** Loads the registry (default: cms.config.ts of `cwd`). */
  loadRegistry?: (cwd: string) => Promise<CmsRegistry>
}

// ── where a pull may write ─────────────────────────────────────────────────────

/**
 * Why this database must not be pulled into, or null. A pull replaces content: it is meant for a
 * database on this machine (localhost, a socket, a container of docker compose by its service
 * name), never a server somewhere else, which could be production.
 */
export function remoteTargetRefusal(databaseUrl: string, env: Record<string, string | undefined>): string | null {
  if (env.NODE_ENV === 'production') return 'NODE_ENV is production here. tinyzoo pull is for a developer\'s copy of a site'
  let host = ''
  try { host = decodeURIComponent(new URL(databaseUrl).hostname).toLowerCase().replace(/^\[|\]$/g, '') }
  catch { return null }
  const local = !host || host.startsWith('/') || host === 'localhost' || host.endsWith('.localhost') || host === '::1'
    || /^127\.\d+\.\d+\.\d+$/.test(host) || host === 'host.docker.internal'
    // A service of docker compose (`db`, `postgres`): a name without dots is not a server on the internet.
    || !host.includes('.')
  return local ? null : `the database ${describeDatabase(databaseUrl)} is not on this machine`
}

// ── comparing entries ──────────────────────────────────────────────────────────

/** An embedded picture's address follows the storage it is in: leave it out of the comparison (its media id stays). */
function withoutImageAddresses(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutImageAddresses)
  if (!value || typeof value !== 'object') return value
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(value)) out[k] = withoutImageAddresses(v)
  if ((value as any).type === 'image' && out.attrs && typeof (value as any).attrs?.mediaId === 'string') {
    const { src: _src, ...attrs } = out.attrs as Record<string, unknown>
    out.attrs = attrs
  }
  return out
}

/** What an entry holds, as a hash: its fields, translations and links; not its times or the ids of its translations. */
export function entryHash(entry: Entry): string {
  const translations = [...(entry.translations ?? [])]
    .map((t) => ({ locale: t.locale, fields: t.fields, publish: t.publish ?? null }))
    .sort((a, b) => a.locale.localeCompare(b.locale))
  return createHash('sha256').update(canonicalJson(withoutImageAddresses({ fields: entry.fields, translations, relations: entry.relations ?? {} }))).digest('hex').slice(0, 32)
}

/** The field that names an entry on the website: the address (`content.slug`), else the one unique field. Null for a global. */
export function naturalKeyField(e: CmsEntity): string | null {
  if (e.singleton) return null
  const slug = e.content?.slug
  if (slug && e.fields[slug] && !e.tree) return slug
  const unique = Object.entries(e.fields).filter(([, f]: [string, any]) => f?.isUnique || f?.spec?.unique).map(([k]) => k)
  if (unique.length === 1) return unique[0]!
  return slug && e.fields[slug] ? slug : null
}

function textOf(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number') return String(value)
  if (value && typeof value === 'object') {
    // Rich text: its words.
    const words: string[] = []
    const walk = (n: any) => { if (typeof n?.text === 'string') words.push(n.text); if (Array.isArray(n?.content)) n.content.forEach(walk) }
    walk(value)
    return words.join(' ')
  }
  return ''
}

/** A short name for an entry in the report: its title, else its key, else its id. */
export function entryLabel(e: CmsEntity, entry: Entry): string {
  const key = naturalKeyField(e)
  const title = textOf(entry.fields?.[e.titleField]).trim() || (key ? textOf(entry.fields?.[key]).trim() : '')
  const label = title || entry.id
  return label.length > 60 ? `${label.slice(0, 57)}…` : label
}

export interface EntrySummary { id: string; hash: string; key: string | null; label: string }

export interface EntityChanges {
  entity: string
  global: boolean
  added: EntrySummary[]
  removed: EntrySummary[]
  /** `before` is this site's entry; `byKey`: matched by the natural key, the ids differ. */
  changed: { before: EntrySummary; after: EntrySummary; byKey: boolean }[]
  unchanged: number
}

/** What a pull changes in one content: the archive's entries against this site's. */
export function compareEntries(e: CmsEntity, incoming: EntrySummary[], here: EntrySummary[]): EntityChanges {
  const out: EntityChanges = { entity: e.name, global: !!e.singleton, added: [], removed: [], changed: [], unchanged: 0 }
  // A global has one row: whatever its id, it is the same global.
  if (e.singleton) {
    const [a] = incoming
    const [b] = here
    if (a && b) { if (a.hash === b.hash) out.unchanged++; else out.changed.push({ before: b, after: a, byKey: a.id !== b.id }) }
    else if (a) out.added.push(a)
    else if (b) out.removed.push(b)
    return out
  }
  const mine = new Map(here.map((x) => [x.id, x]))
  const theirs = new Set(incoming.map((x) => x.id))
  const added: EntrySummary[] = []
  for (const a of incoming) {
    const b = mine.get(a.id)
    if (!b) added.push(a)
    else if (a.hash === b.hash) out.unchanged++
    else out.changed.push({ before: b, after: a, byKey: false })
  }
  const removed = here.filter((x) => !theirs.has(x.id))
  // The same address on both sides with different ids (seeded apart): one entry, for the report.
  const count = (list: EntrySummary[]) => {
    const m = new Map<string, number>()
    for (const x of list) if (x.key) m.set(x.key, (m.get(x.key) ?? 0) + 1)
    return m
  }
  const addedKeys = count(added)
  const removedKeys = count(removed)
  const pairs = new Map<string, EntrySummary>()
  for (const r of removed) if (r.key && addedKeys.get(r.key) === 1 && removedKeys.get(r.key) === 1) pairs.set(r.key, r)
  for (const a of added) {
    const r = a.key ? pairs.get(a.key) : undefined
    if (r) out.changed.push({ before: r, after: a, byKey: true })
    else out.added.push(a)
  }
  const paired = new Set([...pairs.values()].map((r) => r.id))
  out.removed = removed.filter((r) => !paired.has(r.id))
  return out
}

// ── reading archives ───────────────────────────────────────────────────────────

/** Every entry of an extracted archive, per content this site has. */
async function summariesOf(dir: string, reg: CmsRegistry, manifest: Manifest): Promise<Map<string, EntrySummary[]>> {
  const out = new Map<string, EntrySummary[]>()
  for (const m of manifest.entities) {
    const e = reg.byName.get(m.name)
    if (!e) continue
    const list: EntrySummary[] = []
    const key = naturalKeyField(e)
    const add = (entry: Entry) => list.push({ id: entry.id, hash: entryHash(entry), key: key ? textOf(entry.fields?.[key]) || null : null, label: entryLabel(e, entry) })
    if (e.singleton) {
      const path = join(dir, ARCHIVE_FILES.global(e.name))
      if (existsSync(path)) { const g = JSON.parse(await readFile(path, 'utf8')); if (g?.entry) add(g.entry) }
    }
    else {
      const path = join(dir, ARCHIVE_FILES.content(e.name))
      if (existsSync(path)) for await (const entry of readJsonl<Entry>(path)) add(entry)
    }
    out.set(e.name, list)
  }
  return out
}

async function readManifestIn(dir: string): Promise<Manifest> {
  try { return JSON.parse(await readFile(join(dir, ARCHIVE_FILES.manifest), 'utf8')) as Manifest }
  catch { throw new TransferStop('The site sent something that is not a tinyzoo content archive.') }
}

async function mediaRowsOf(dir: string): Promise<{ id: string; key: string; mime: string; size: number; name: string | null }[]> {
  const path = join(dir, ARCHIVE_FILES.media)
  const out: { id: string; key: string; mime: string; size: number; name: string | null }[] = []
  if (existsSync(path)) for await (const m of readJsonl<any>(path)) out.push({ id: m.id, key: m.key, mime: m.mime, size: Number(m.size), name: m.name ?? null })
  return out
}

/** Run `fn` over `items` with at most `limit` in flight. */
async function mapLimit<T>(items: T[], limit: number, fn: (item: T, index: number) => Promise<void>): Promise<void> {
  let next = 0
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; await fn(items[i]!, i) }
  }))
}

// ── the last pull ──────────────────────────────────────────────────────────────

export interface LastPull { site: string; at: string; entries: Record<string, string> }

async function readLastPull(dir: string, site: string): Promise<LastPull | null> {
  try {
    const data = JSON.parse(await readFile(join(dir, LAST_PULL_FILE), 'utf8')) as LastPull
    return data?.site === site && data.entries && typeof data.entries === 'object' ? data : null
  }
  catch { return null }
}

/** What was changed here since the last pull: entries changed, and entries made here that the site does not have. */
export function localChanges(here: Map<string, EntrySummary[]>, incoming: Map<string, EntrySummary[]>, last: LastPull | null): { changed: string[]; made: string[] } {
  const out = { changed: [] as string[], made: [] as string[] }
  if (!last) return out
  for (const [entity, list] of here) {
    const theirs = new Set((incoming.get(entity) ?? []).map((x) => x.id))
    for (const x of list) {
      const was = last.entries[`${entity}/${x.id}`]
      if (was && was !== x.hash) out.changed.push(`${entity}: ${x.label}`)
      else if (!was && !theirs.has(x.id)) out.made.push(`${entity}: ${x.label}`)
    }
  }
  return out
}

// ── the report ─────────────────────────────────────────────────────────────────

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`

function listed(items: string[], max = 8): string[] {
  const shown = items.slice(0, max)
  return items.length > max ? [...shown, `… and ${items.length - max} more`] : shown
}

export function describeChanges(changes: EntityChanges[]): string[] {
  const lines: string[] = []
  const pad = Math.max(8, ...changes.map((c) => c.entity.length))
  for (const c of changes) {
    if (c.global) {
      const state = c.changed.length ? 'changed' : c.added.length ? 'new' : c.removed.length ? 'removed (the site has not saved it)' : 'unchanged'
      lines.push(`  ${c.entity.padEnd(pad)}  ${state}`)
      continue
    }
    const parts = [
      c.added.length && `${c.added.length} added`, c.changed.length && `${c.changed.length} changed`,
      c.removed.length && `${c.removed.length} removed`, `${c.unchanged} unchanged`,
    ].filter(Boolean)
    lines.push(`  ${c.entity.padEnd(pad)}  ${parts.join(' · ')}`)
    const sub = (mark: string, text: string) => `  ${''.padEnd(pad)}    ${mark} ${text}`
    for (const t of listed(c.added.map((x) => x.label))) lines.push(sub('+', t))
    for (const t of listed(c.changed.map((x) => (x.before.label !== x.after.label ? `${x.before.label} → ${x.after.label}` : x.after.label) + (x.byKey ? ' (same address, other id)' : '')))) lines.push(sub('~', t))
    for (const t of listed(c.removed.map((x) => x.label))) lines.push(sub('-', t))
  }
  return lines
}

// ── pull ───────────────────────────────────────────────────────────────────────

export interface PullReport {
  dryRun: boolean
  changes: EntityChanges[]
  media: { download: number; bytes: number; present: number }
  local: { changed: string[]; made: string[] }
  backup: string | null
}

async function askLine(io: TransferIo, question: string): Promise<string> {
  if (io.ask) return io.ask(question)
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  try { return await rl.question(question) }
  finally { rl.close() }
}

async function download(site: TransferSite, path: string, file: string): Promise<void> {
  const res = await site.request('GET', path)
  if (!res.ok || !res.body) throw await refusalOf(res, site.origin, site.via)
  await pipeline(Readable.fromWeb(res.body as any), createWriteStream(file, { mode: 0o600 }))
}

/** Keep the newest `keep` backups of `.tinyzoo/backups/`. */
async function pruneBackups(dir: string, keep: number): Promise<void> {
  const files = (await readdir(dir).catch(() => [] as string[])).filter((f) => /^content-.*\.tar\.gz$/.test(f)).sort()
  for (const f of files.slice(0, Math.max(0, files.length - keep))) await rm(join(dir, f), { force: true })
}

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-').replace(/Z$/, '')

export async function pull(argv: string[], io: TransferIo): Promise<PullReport> {
  const args = parseArgs(argv, ['url', 'only', 'database-url', 'uploads'], ['dry-run', 'yes', 'allow-mismatch', 'allow-remote-target'])
  if (args.positional.length) throw new TransferStop('usage: tinyzoo pull [--url <address>] [--only a,b] [--dry-run] [--yes] [--allow-mismatch]', 2)
  const origin = resolveSite(io.cwd, io.env, args.values.url)
  const settings = await hostSettings(io.cwd, io.env)
  const databaseUrl = args.values['database-url'] ?? (settings.databaseUrl || null)
  if (!databaseUrl) throw new TransferStop(noDatabaseMessage(settings))
  const refusal = remoteTargetRefusal(databaseUrl, io.env)
  if (refusal && !args.flags.has('allow-remote-target')) {
    throw new TransferStop(`Not pulling: ${refusal}. A pull replaces the content of the database it writes to. If this really is a copy of your own, pass --allow-remote-target.`)
  }
  const reg = await (io.loadRegistry ?? loadRegistry)(io.cwd)
  const storage = storageFromSettings(settings.storage, { dir: args.values.uploads, cwd: io.cwd })
  await refuseCustomTypes(databaseUrl, 'import').catch((err) => { throw new TransferStop(err.message) })
  const only = args.values.only ? args.values.only.split(',').map((s) => s.trim()).filter(Boolean) : null
  const site = new TransferSite(origin, io.env, io.fetch)
  const dryRun = args.flags.has('dry-run')
  const folder = projectFolder(io.cwd)
  const work = await mkdtemp(join(tmpdir(), 'tinyzoo-pull-'))

  try {
    const info = await site.json<{ tinyzoo: string }>('GET', '/api/cms/_transfer')
    io.log(`Pulling from ${origin} (tinyzoo ${info.tinyzoo}) into ${describeDatabase(databaseUrl)}${only ? `, only ${only.join(', ')}` : ''}`)

    // ── the site's content ────────────────────────────────────────────────────
    const archive = join(work, 'site.tar.gz')
    await download(site, `/api/cms/_transfer/archive${only ? `?only=${encodeURIComponent(only.join(','))}` : ''}`, archive)
    const theirsDir = join(work, 'site')
    await extractTarGz(archive, theirsDir)
    const manifest = await readManifestIn(theirsDir)
    const carried = new Set(manifest.entities.map((x) => x.name))
    const differences = diffSchemas(manifest.schema, describeSchema(reg)).filter((d) => !d.entity || carried.has(d.entity))
    if (differences.length && !args.flags.has('allow-mismatch')) {
      throw new TransferStop(`The site's content model differs from this one (tinyzoo ${manifest.tinyzoo} there):\n${formatDifferences(differences)}\n`
        + 'Bring the code in line (pull the site\'s version of the code, or deploy yours), or pass --allow-mismatch to leave out what does not fit.')
    }

    // ── this site's content (also the backup) ────────────────────────────────
    const mineFile = join(work, 'here.tar.gz')
    await exportContent({ reg, databaseUrl, file: mineFile, media: false, withRevisions: true, withSubmissions: true, storageIdentity: storage.identity })
    const mineDir = join(work, 'here')
    await extractTarGz(mineFile, mineDir)
    const mineManifest = await readManifestIn(mineDir)

    const incoming = await summariesOf(theirsDir, reg, manifest)
    // Only the content the pull replaces: what the archive carries (submissions never are).
    const hereAll = await summariesOf(mineDir, reg, { ...mineManifest, entities: mineManifest.entities.filter((x) => carried.has(x.name)) })
    const changes = [...incoming.keys()].map((name) => compareEntries(reg.byName.get(name)!, incoming.get(name)!, hereAll.get(name) ?? []))
    const last = await readLastPull(folder, origin)
    const local = localChanges(hereAll, incoming, last)

    // ── files ─────────────────────────────────────────────────────────────────
    const rows = await mediaRowsOf(theirsDir)
    const needed: typeof rows = []
    await mapLimit(rows, 8, async (row) => {
      const size = await storage.size(row.key).catch(() => null)
      if (size !== row.size) needed.push(row)
    })
    const bytes = needed.reduce((n, r) => n + r.size, 0)
    const libraryHere = (await mediaRowsOf(mineDir)).length

    // ── the report ────────────────────────────────────────────────────────────
    io.log('')
    for (const line of describeChanges(changes)) io.log(line)
    io.log(`  ${'media'.padEnd(Math.max(8, ...changes.map((c) => c.entity.length)))}  ${rows.length} in the library (${libraryHere} here now)${needed.length ? ` · ${needed.length} files to download (${mb(bytes)})` : ' · every file is here already'}`)
    if (manifest.settings?.keys.length) io.log(`  settings: ${manifest.settings.keys.join(', ')}`)
    if (local.changed.length) {
      io.log('\n  Changed here since the last pull; the pull overwrites it (it is in the backup):')
      for (const t of listed(local.changed, 12)) io.log(`    ${t}`)
    }
    if (local.made.length) {
      io.log('\n  Made here since the last pull and not on the site; the pull removes it (it is in the backup):')
      for (const t of listed(local.made, 12)) io.log(`    ${t}`)
    }
    for (const d of differences) io.log(`  ! ${d.message}`)
    const report: PullReport = { dryRun, changes, media: { download: needed.length, bytes, present: rows.length - needed.length }, local, backup: null }
    if (dryRun) {
      io.log('\n✓ dry run: nothing was changed.')
      return report
    }

    // ── ask ───────────────────────────────────────────────────────────────────
    if (!args.flags.has('yes')) {
      const interactive = io.interactive ?? Boolean(process.stdin.isTTY && process.stdout.isTTY)
      if (!interactive) throw new TransferStop('This is not a terminal to ask in: pass --yes to go ahead (or --dry-run to only look).')
      const answer = await askLine(io, `\nReplace the content of ${describeDatabase(databaseUrl)} with the site's? A backup is made first. [y/N] `)
      if (!/^y(es)?$/i.test(answer.trim())) throw new TransferStop('Stopped: nothing was changed.')
    }

    // ── backup ────────────────────────────────────────────────────────────────
    const backups = join(folder, 'backups')
    await mkdir(backups, { recursive: true })
    const backup = join(backups, `content-${databaseName(databaseUrl) || 'site'}-${stamp()}.tar.gz`)
    await rename(mineFile, backup).catch(async () => { await writeFile(backup, await readFile(mineFile), { mode: 0o600 }) })
    await pruneBackups(backups, BACKUPS_KEPT)
    report.backup = backup
    io.log(`\n  backup: ${backup}`)

    // ── files ─────────────────────────────────────────────────────────────────
    if (needed.length) {
      let done = 0
      let doneBytes = 0
      let shown = Date.now()
      await mapLimit(needed, 4, async (row) => {
        const res = await site.request('GET', `/api/cms/_transfer/media/${row.id}`)
        if (res.status === 404) {
          io.log(`  ! the file of ${row.name ?? row.key} is missing on the site too; skipped`)
          await res.body?.cancel().catch(() => {})
          return
        }
        if (!res.ok) throw await refusalOf(res, origin, site.via)
        const body = Buffer.from(await res.arrayBuffer())
        if (body.length !== row.size) throw new TransferStop(`The file ${row.name ?? row.key} arrived incomplete (${body.length} of ${row.size} bytes). Run tinyzoo pull again: it carries on where it stopped.`)
        await storage.put(row.key, body, row.mime)
        done++
        doneBytes += body.length
        if (Date.now() - shown > 2000 || done === needed.length) {
          shown = Date.now()
          io.log(`  files: ${done} of ${needed.length} (${mb(doneBytes)} of ${mb(bytes)})`)
        }
      })
    }

    // ── import ────────────────────────────────────────────────────────────────
    // Everything: replace. Some content only: update by id and remove what the site does not have
    // (a replace would first delete entries that other content here still points at).
    const imported = await importContent({
      reg, databaseUrl, storage, file: archive, mode: only ? 'merge' : 'replace', prune: !!only, allowMismatch: args.flags.has('allow-mismatch'),
      log: (m) => io.log(m),
    })

    // ── what this pull brought, for the next one ─────────────────────────────
    const afterFile = join(work, 'after.tar.gz')
    await exportContent({ reg, databaseUrl, file: afterFile, media: false, storageIdentity: storage.identity })
    const afterDir = join(work, 'after')
    await extractTarGz(afterFile, afterDir)
    const after = await summariesOf(afterDir, reg, await readManifestIn(afterDir))
    const entries: Record<string, string> = { ...(only && last ? last.entries : {}) }
    for (const [entity, list] of after) {
      if (only && !carried.has(entity)) continue
      for (const k of Object.keys(entries)) if (k.startsWith(`${entity}/`)) delete entries[k]
      for (const x of list) entries[`${entity}/${x.id}`] = x.hash
    }
    await writeFile(join(folder, LAST_PULL_FILE), JSON.stringify({ site: origin, at: new Date().toISOString(), entries } satisfies LastPull, null, 2) + '\n')

    const total = Object.values(imported.entries).reduce((n, x) => n + x.rows, 0)
    io.log(`✓ pulled ${total} entries and ${imported.media.rows} media from ${origin}${needed.length ? ` (${needed.length} files downloaded)` : ''}.`)
    io.log(`  To undo: tinyzoo import ${resolve(backup).replace(resolve(io.cwd) + '/', '')} --replace`)
    return report
  }
  finally {
    await rm(work, { recursive: true, force: true })
  }
}

// ── push ───────────────────────────────────────────────────────────────────────

export interface PushReport { dryRun: boolean; entries: number; files: number; bytes: number }

export async function push(argv: string[], io: TransferIo): Promise<PushReport> {
  const args = parseArgs(argv, ['url', 'database-url', 'uploads'], ['dry-run', 'yes'])
  if (args.positional.length) throw new TransferStop('usage: tinyzoo push [--url <address>] [--dry-run] [--yes]', 2)
  const origin = resolveSite(io.cwd, io.env, args.values.url)
  const settings = await hostSettings(io.cwd, io.env)
  const databaseUrl = args.values['database-url'] ?? (settings.databaseUrl || null)
  if (!databaseUrl) throw new TransferStop(noDatabaseMessage(settings))
  const reg = await (io.loadRegistry ?? loadRegistry)(io.cwd)
  const storage: TransferStorage = storageFromSettings(settings.storage, { dir: args.values.uploads, cwd: io.cwd })
  const site = new TransferSite(origin, io.env, io.fetch)
  const work = await mkdtemp(join(tmpdir(), 'tinyzoo-push-'))
  try {
    const info = await site.json<{ tinyzoo: string; empty: boolean; content: string[] }>('GET', '/api/cms/_transfer')
    if (!info.empty) {
      throw new TransferStop(`${origin} already has content (${info.content.join(', ')}). tinyzoo push only fills a site that has none: people may already be working in this one. To bring its content here instead: tinyzoo pull.`)
    }
    const file = join(work, 'content.tar.gz')
    const { manifest } = await exportContent({ reg, databaseUrl, file, media: false, storageIdentity: storage.identity })
    const dir = join(work, 'content')
    await extractTarGz(file, dir)
    const rows = await mediaRowsOf(dir)
    const entries = manifest.entities.reduce((n, x) => n + x.rows, 0)
    const bytes = rows.reduce((n, r) => n + r.size, 0)
    io.log(`Pushing ${describeDatabase(databaseUrl)} to ${origin} (tinyzoo ${info.tinyzoo}, no content yet):`)
    for (const x of manifest.entities) if (x.rows) io.log(`  ${x.name}: ${x.rows}${x.kind === 'global' ? ' (global)' : ''}`)
    io.log(`  media: ${rows.length} files (${mb(bytes)})`)
    for (const x of manifest.excluded) io.log(`  – left out: ${x.entity}, form submissions`)
    const report: PushReport = { dryRun: args.flags.has('dry-run'), entries, files: rows.length, bytes }
    if (report.dryRun) { io.log('\n✓ dry run: nothing was sent.'); return report }

    if (!args.flags.has('yes')) {
      const interactive = io.interactive ?? Boolean(process.stdin.isTTY && process.stdout.isTTY)
      if (!interactive) throw new TransferStop('This is not a terminal to ask in: pass --yes to go ahead (or --dry-run to only look).')
      const host = new URL(origin).host
      const answer = await askLine(io, `\nThis fills ${origin} with this content. Type the site's address (${host}) to continue: `)
      if (answer.trim().toLowerCase() !== host.toLowerCase()) throw new TransferStop('Stopped: nothing was sent.')
    }

    let sent = 0
    await mapLimit(rows, 4, async (row) => {
      const body = await storage.get(row.key)
      if (!body) { io.log(`  ! the file of ${row.name ?? row.key} is not in this site's storage; skipped`); return }
      const res = await site.request('PUT', `/api/cms/_transfer/media?key=${encodeURIComponent(row.key)}`, { body: new Uint8Array(body), headers: { 'content-type': row.mime } })
      if (!res.ok) throw await refusalOf(res, origin, site.via)
      await res.body?.cancel().catch(() => {})
      sent++
      if (sent % 25 === 0 || sent === rows.length) io.log(`  files: ${sent} of ${rows.length}`)
    })
    const result = await site.json<{ entries: Record<string, { rows: number }>; media: number; warnings: string[] }>('POST', '/api/cms/_transfer/archive', {
      body: new Uint8Array(await readFile(file)), headers: { 'content-type': 'application/gzip' },
    })
    for (const w of result.warnings ?? []) io.log(`  ! ${w}`)
    const total = Object.values(result.entries).reduce((n, x) => n + x.rows, 0)
    io.log(`✓ pushed ${total} entries and ${result.media} media to ${origin}.`)
    return report
  }
  finally {
    await rm(work, { recursive: true, force: true })
  }
}
