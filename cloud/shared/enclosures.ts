// Sites in an enclosure: a shared app built with `tinyzoo host build` from the designs of custom
// sites (docs/enclosures-plan.md), whose process reads its site directory from the cloud's own
// table `tenant_sites` (the column `template` holds the enclosure's id). The account app is the
// only writer of that table; this file decides what it writes. The Postgres side is
// server/hosting/enclosures.ts, the operator's routes server/api/operator/enclosures.
//
// A site moves in from the environment it runs alone with, exactly as `tinyzoo host add-site`
// moves it into a JSON directory: the row and every check are tinyzoo's own (`tinyzoo/host-move`,
// packages/cms/cli/host-move.ts), not a copy. The checks: the id and the host names are no other
// site's in the whole table (every app's rows: one host leads to one process), the enclosure's
// build carries the site's design, the site's database is exactly what that build expects, the
// files' folder is there. A dry run is the default: the operator reads the result, then asks again.
//
// Each enclosure's rows are encrypted with a key of its own, made from the directory key and the
// enclosure's id: the reader of one enclosure sees the other rows of the table (hosts, ids) but
// cannot open their secrets, and the template apps' processes keep the directory key itself.
//
// Server only (node:crypto, node:fs, child processes through tinyzoo's checks).
import { createHmac } from 'node:crypto'
import { join, resolve, sep } from 'node:path'
import { checkMoveIn, directoryConflicts, maskedRow, openRow, rowFromEnv, sealRow, type DirectoryRow, type MoveInReaders } from 'tinyzoo/host-move'
import { assertTemplateId } from './sharedHosting'
import { APPS } from './templates'

/** A row of `tenant_sites` as it is stored: the app (or enclosure) it belongs to, and its row (secrets encrypted, hosts in plain text). */
export interface StoredSite { id: string; app: string; row: Record<string, unknown> }

export interface EnclosureWrite {
  /** Store `row` as it is (already sealed) under `id`, for this enclosure. Never takes over a row of another app. */
  put(id: string, row: Record<string, unknown>): Promise<void>
  remove(id: string): Promise<void>
}

export interface EnclosureStore {
  /** Every row of the table, of every app. */
  all(): Promise<StoredSite[]>
  /** One turn, one writer per enclosure: the table read again, then the writes, all or none. */
  turn<T>(enclosure: string, fn: (all: StoredSite[], write: EnclosureWrite) => Promise<T>): Promise<T>
}

/** An enclosure's id: an app id (it names the reader's role too), and not one of the cloud's own apps. */
export function assertEnclosureId(id: string): string {
  assertTemplateId(id)
  if (APPS.some((a) => a.id === id)) throw new Error(`"${id}" is one of the cloud's own apps, not an enclosure`)
  return id
}

/** The key an enclosure's rows are encrypted with: made from the directory key and its id (HMAC-SHA-256), never the directory key itself. */
export function enclosureDirectoryKey(directoryKey: string, enclosure: string): string {
  return keyOfEnclosure(directoryKey, assertEnclosureId(enclosure))
}

/**
 * The same key for an id that is checked as an app id only: the pilot's shared app is the one app
 * (`templates`), which `assertEnclosureId` keeps out of the move-in enclosures. For any other id
 * the two give the same key.
 */
export function keyOfEnclosure(directoryKey: string, id: string): string {
  if (directoryKey.length < 32) throw new Error('The directory key must be at least 32 characters')
  return `tze1-${createHmac('sha256', directoryKey).update(`enclosure:${assertTemplateId(id)}`).digest('base64url')}`
}

/** The enclosure's build: `<builds folder>/<id>`, the folder `tinyzoo host build` wrote (its host-build.json, its node_modules). */
export function enclosureBuildDir(buildsDir: string, enclosure: string): string {
  if (!buildsDir) throw new Error('The account app is not told where the enclosures\' builds are: set NUXT_HOSTING_ENCLOSURES_BUILDS')
  const base = resolve(buildsDir)
  const dir = join(base, assertEnclosureId(enclosure))
  if (!dir.startsWith(base + sep)) throw new Error(`refusing a folder outside ${base}`)
  return dir
}

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [])

/** What the conflict check reads of a row: its id, host names, database and files' place (never a secret but the database address). */
type ConflictRow = Partial<DirectoryRow> & { id: string }

/**
 * The rows of the table as the conflict check reads them. A row's database address is sealed
 * (`enc:v1:`), and a sealed address cannot be compared: so the rows of the enclosure being
 * written are opened with its key (`opening`). The rows of every other app are sealed with other
 * keys that this enclosure has no part in: they are compared by id, host names and files' place
 * only, and their databases are left to those apps' own checks.
 */
export const conflictRows = (all: StoredSite[], opening?: { enclosure: string; directoryKey: string }): ConflictRow[] =>
  all.map((s) => {
    let databaseUrl = typeof s.row.databaseUrl === 'string' ? s.row.databaseUrl : undefined
    if (opening && s.app === opening.enclosure && databaseUrl?.startsWith('enc:v1:')) {
      try { databaseUrl = openRow(s.row as unknown as DirectoryRow, enclosureDirectoryKey(opening.directoryKey, opening.enclosure)).databaseUrl }
      catch { /* sealed with another key: left sealed, not compared */ }
    }
    const storage = (s.row.config as Record<string, unknown> | undefined)?.storage
    return { id: s.id, hosts: strings(s.row.hosts), alsoHosts: strings(s.row.alsoHosts), ...(databaseUrl ? { databaseUrl } : {}), ...(storage ? { config: { storage } } : {}) }
  })

export interface PlaceRequest {
  /** The site's id in the directory (a-z, 0-9, - and _). */
  id: string
  /** The design in the enclosure's build; default: the id. */
  design?: string
  /** The environment the site runs alone with (its deployment's variables). */
  env: Record<string, string>
  hosts?: string[]
  alsoHosts?: string[]
  publicUrl?: string
  /** The site's own runtimeConfig.public values; default: its NUXT_PUBLIC_* variables. */
  public?: Record<string, unknown>
  /** Let the enclosure migrate the database on the first request (a new site). Never for a move of a running site. */
  allowMigrate?: boolean
  /** Default true: check and say, write nothing. */
  dryRun?: boolean
}

export interface DirectoryChange {
  ok: boolean
  dryRun: boolean
  written: boolean
  passed: string[]
  notes: string[]
  problems: string[]
  /** The row as it may be shown: passwords and secrets by their length only. */
  row?: DirectoryRow
}

export interface EnclosureContext {
  store: EnclosureStore
  /** The directory key (NUXT_HOSTING_SHARED_DIRECTORY_KEY). */
  directoryKey: string
  /** The enclosure's build (enclosureBuildDir). */
  buildDir: string
  /** What the checks read from outside, replaced in tests. */
  readers?: Partial<MoveInReaders>
}

/**
 * Put a site that runs alone into an enclosure's directory, after every check of
 * `tinyzoo host add-site`. With `dryRun` (the default) nothing is written.
 */
export async function placeSite(enclosure: string, req: PlaceRequest, ctx: EnclosureContext): Promise<DirectoryChange> {
  assertEnclosureId(enclosure)
  const dryRun = req.dryRun !== false
  const design = req.design || req.id
  const made = rowFromEnv({ env: req.env, id: req.id, design, hosts: req.hosts, alsoHosts: req.alsoHosts, publicUrl: req.publicUrl, publicSettings: req.public })
  // The checks speak of the command's flag; here it is a field of the request.
  const said = (lines: string[]) => lines.map((line) => line.replaceAll('--allow-migrate', '`allowMigrate: true`'))
  const done = (checked: { passed: string[]; notes: string[]; problems: string[] }, written: boolean): DirectoryChange =>
    ({ ok: !checked.problems.length, dryRun, written, passed: checked.passed, notes: said(checked.notes), problems: said(checked.problems), row: maskedRow(made.row) })

  if (ctx.directoryKey.length < 32) return done({ passed: [], notes: [], problems: ['the site directory in Postgres needs a key: set NUXT_HOSTING_SHARED_DIRECTORY_KEY (32 or more characters)'] }, false)
  // The checks that take a while (the build's own tinyzoo reads the database) run before the turn…
  const checked = await checkMoveIn({ made, rows: conflictRows(await ctx.store.all(), { enclosure, directoryKey: ctx.directoryKey }), buildDir: ctx.buildDir, design, allowMigrate: req.allowMigrate }, ctx.readers)
  if (checked.problems.length || dryRun) return done(checked, false)
  // …and the id and the host names once more inside it, against the table as it is now.
  return ctx.store.turn(enclosure, async (all, write) => {
    const late = directoryConflicts(conflictRows(all, { enclosure, directoryKey: ctx.directoryKey }), made.row)
    if (late.length) return done({ ...checked, problems: late }, false)
    await write.put(made.row.id, sealRow(made.row, enclosureDirectoryKey(ctx.directoryKey, enclosure)) as unknown as Record<string, unknown>)
    return done({ ...checked, notes: [...checked.notes, 'the enclosure looks at its directory every second (NUXT_CMS_TENANCY_POLL_MS): the site answers there within about a second'] }, true)
  })
}

export interface TakeOutRequest {
  id: string
  /** Mark the site moved to this address (its visitors are sent there) instead of taking its row out. */
  movedTo?: string
  /** Default true. */
  dryRun?: boolean
}

/**
 * Take a site out of an enclosure's directory, or mark it moved. The site's environment for
 * running alone is not handed out here: it is the deployment kept since the move (checklist,
 * plan 10.12), or `tinyzoo host remove-site` on a copy of the row.
 */
export async function takeSiteOut(enclosure: string, req: TakeOutRequest, ctx: Pick<EnclosureContext, 'store'>): Promise<DirectoryChange> {
  assertEnclosureId(enclosure)
  const dryRun = req.dryRun !== false
  const movedTo = req.movedTo?.replace(/\/+$/, '')
  const result = (problems: string[], notes: string[], written: boolean, row?: Record<string, unknown>): DirectoryChange =>
    ({ ok: !problems.length, dryRun, written, passed: [], notes, problems, ...(row ? { row: maskedRow(row as unknown as DirectoryRow) } : {}) })
  if (movedTo !== undefined && !/^https?:\/\/[^\s/]+/.test(movedTo)) return result(['movedTo must be an address (http:// or https://)'], [], false)

  const plan = (all: StoredSite[]) => {
    const found = all.find((s) => s.id === req.id)
    if (!found) return { problems: [`the directory has no site "${req.id}"`] }
    if (found.app !== enclosure) return { problems: [`the site "${req.id}" is a site of "${found.app}", not of this enclosure`] }
    const notes = movedTo
      ? [`the enclosure sends the site's visitors to ${movedTo} within about a second`]
      : ['the enclosure answers 404 for the site\'s host names within about a second: point them at the site\'s own deployment first']
    return { problems: [] as string[], found, notes }
  }
  if (dryRun) {
    const p = plan(await ctx.store.all())
    return result(p.problems, p.notes ?? [], false, p.found?.row)
  }
  return ctx.store.turn(enclosure, async (all, write) => {
    const p = plan(all)
    if (p.problems.length || !p.found) return result(p.problems, [], false)
    if (movedTo) await write.put(req.id, { ...p.found.row, state: 'moved', movedTo })
    else await write.remove(req.id)
    return result([], p.notes, true, p.found.row)
  })
}

/** An enclosure's rows as they may be shown. */
export const listSites = (enclosure: string, all: StoredSite[]): DirectoryRow[] =>
  all.filter((s) => s.app === assertEnclosureId(enclosure)).map((s) => maskedRow(s.row as unknown as DirectoryRow))

/**
 * Before the cloud writes rows of one of its own apps: what stands in the way of each written
 * row, given the app's rows after the change and the rows of every other app in the table.
 * Empty when nothing does. (A row of another app under the same id would otherwise be taken
 * over by the write, and a host name twice in one directory stops the process reading it.)
 */
export function rowsInTheWay(written: DirectoryRow[], appRows: ConflictRow[], otherApps: StoredSite[] = []): string[] {
  const others = conflictRows(otherApps)
  return written.flatMap((row) => directoryConflicts([...others, ...appRows.filter((r) => r.id !== row.id)], row))
}
