import { applyModelOps, designShowsCustomPages, emptyModelDoc, linkFieldsOf, linkRef, ModelProblem, or, parseModelDoc, propOf, snake, sql, sqlWithParams, type CmsBinding, type CmsEntity, type CmsRegistry, type ModelContext, type ModelDoc, type ModelNote, type ModelOp } from 'tinyzoo'
import { bindingBlockTypes, bindingFields, bindingMissing, bindingsIn, bindingUses, type BindingMissing } from './cmsBindings'
import { designTypesForModel, modelCountQueries, modelMissingEntriesQuery, modelPlanningBuild, ModelStatementRefused, planModelChange, runModelStatements } from './cmsModelPlan'
import { scrubError } from './cmsScrub'

/**
 * The structure function: the one way a site's own content types change (docs/custom-types-plan.md,
 * sections 4 to 7). The admin's route calls it; a model file and the MCP tools will call it too.
 *
 * One transaction on the site's own pool, as the site's own database user: the lock (two changes of
 * one site take turns), the version check, the facts the operations need, the operations, the
 * guard (the stored content, and the code registered against the site: cmsModelCode.ts), the
 * statements (each checked against the allowed list), the new version and the audit line. After
 * the commit the site's instance is retired, so the next request reads the new model, and the
 * change is announced to the other instances.
 */

/** The advisory lock of a site's structure changes (the others in use: 72_011_001…005, _040, _050, _060). */
export const MODEL_LOCK = 72_011_070
/** The channel of the shared store a change of structure is announced on. */
export const MODEL_CHANNEL = 'model'
/** How long a change (or a registration) waits for another change of the same site to finish. */
export const MODEL_LOCK_WAIT = '10s'
/** How many versions of the model are kept. */
const KEEP_VERSIONS = 200
/** At most this many places per collection in a refusal. */
const PLACES_PER_ENTITY = 5

/** The table of the model's versions, made the first time a site changes its structure (design section 2). */
export const CMS_MODEL_TABLE_SQL = `CREATE TABLE IF NOT EXISTS "cms_model" (
  version    integer PRIMARY KEY,
  doc        jsonb NOT NULL,
  ops        jsonb NOT NULL,
  user_id    uuid,
  created_at timestamptz(3) NOT NULL DEFAULT now()
)`

export interface CmsModelChangeInput {
  /** The version the change was made against (0 before the first change). */
  baseVersion: number
  ops: ModelOp[]
  /** Run everything, statements included, then roll it back: the answer says what would happen. */
  dryRun?: boolean
  /** The server's own sweep (allows `purge`). */
  internal?: boolean
  /** The server's own work of taking in the app's model file at start (`NUXT_CMS_MODEL_FILE=follow`): said in the audit line. */
  via?: 'file'
}

export interface CmsModelChangeResult {
  version: number
  doc: ModelDoc
  notes: ModelNote[]
  /** How many statements ran (or would run, for a dry run). */
  statements: number
  dryRun?: boolean
}

/** A place that shows or links to what a change would take away. */
export interface CmsModelPlace {
  entity: string
  id: string
  title: string
  /** The blocks field (`sections`) for a block, or the link field for a link. */
  field: string | null
  /** The block a place is, or null for a link. `label` is the block definition's label, so a block with no heading can be named. */
  block: { id: string; type: string; heading: string | null; label: unknown } | null
  /** Null: the entry's own row; else the translation's language. */
  locale: string | null
  admin: string
}

/** A place where a block's binding names something the site does not have. */
export interface CmsModelAttention extends CmsModelPlace {
  missing: BindingMissing
}

const quoteIdent = (id: string) => `"${id.replace(/"/g, '""')}"`
const rowsOf = (res: any): any[] => res?.rows ?? res ?? []

/** A refusal a person can act on: `{ code, message, … }` in the answer's `data`. */
function refusal(statusCode: number, code: string, message: string, extra: Record<string, unknown> = {}): Error {
  return createError({ statusCode, statusMessage: message, data: { code, message, ...extra } })
}

class StaleVersion extends Error {
  constructor(readonly current: number) { super('stale') }
}
class DryRun extends Error {
  constructor(readonly result: CmsModelChangeResult) { super('dry run') }
}

// ── the guard: what the stored content says ────────────────────────────────────

/**
 * Entries and globals whose stored content links to any entry of the type `type` (a stored
 * `cms:<type>/…` anywhere `linksTo` looks: link fields and rich text, inside lists, blocks and
 * groups, translations too). At most `perEntity` per collection. Entries of the type itself do not count.
 */
export async function linksToType(db: any, reg: CmsRegistry, type: string, perEntity = PLACES_PER_ENTITY): Promise<CmsModelPlace[]> {
  const prefix = linkRef(type, '').toLowerCase()
  const has = (col: any) => sql`strpos(lower(cast(${col} as text)), ${prefix}) > 0`
  const out: CmsModelPlace[] = []
  for (const e of reg.entities) {
    if (e.name === type) continue
    const keys = linkFieldsOf(e.fields as any).map(([k]) => k)
    if (!keys.length) continue
    const own = e.table as any
    const titleCol = own[e.titleField] ?? own.id
    const found = new Map<string, CmsModelPlace>()
    const add = (id: string, title: unknown, locale: string | null, field: string | null) => {
      const key = `${id}:${locale ?? ''}`
      if (found.has(key) || found.size >= perEntity) return
      found.set(key, { entity: e.name, id, title: e.singleton || title == null ? '' : String(title), field, block: null, locale, admin: e.singleton ? `/admin/${e.name}` : `/admin/${e.name}/${id}` })
    }
    const rows: any[] = await db.select({ id: own.id, title: titleCol }).from(own).where(or(...keys.map((k) => has(own[k])))).limit(perEntity)
    for (const r of rows) {
      let field: string | null = keys.length === 1 ? keys[0]! : null
      if (field === null) {
        for (const k of keys) {
          const [hit] = await db.select({ id: own.id }).from(own).where(sql`${own.id} = ${r.id} and ${has(own[k])}`).limit(1)
          if (hit) { field = k; break }
        }
      }
      add(r.id, r.title, null, field)
    }
    const t = e.localesTable as any
    const tkeys = keys.filter((k) => e.localized.includes(k) && t?.[k])
    if (t && tkeys.length && found.size < perEntity) {
      const hits: any[] = await db.select({ parentId: t.parentId, locale: t.locale }).from(t).where(or(...tkeys.map((k) => has(t[k])))).limit(perEntity)
      for (const h of hits) {
        const [parent] = await db.select({ id: own.id, title: titleCol }).from(own).where(sql`${own.id} = ${h.parentId}`)
        if (parent) add(parent.id, parent.title, h.locale, tkeys.length === 1 ? tkeys[0]! : null)
      }
    }
    out.push(...found.values())
  }
  return out
}

/** A binding found in the stored blocks of an entry (or of one of its translations). */
interface BindingHit {
  entity: CmsEntity
  id: string
  title: string
  /** The blocks field. */
  field: string
  /** Null: the entry's own row; else the translation's language. */
  locale: string | null
  block: { id: string; type: string; heading: string | null; label: unknown }
  binding: CmsBinding
  /** A card's binding: the fields its blocks show. */
  refs: string[]
}

const adminPath = (e: CmsEntity, id: string) => (e.singleton ? `/admin/${e.name}` : `/admin/${e.name}/${id}`)

function placeOf(h: BindingHit): CmsModelPlace {
  return { entity: h.entity.name, id: h.id, title: h.title, field: h.field, block: h.block, locale: h.locale, admin: adminPath(h.entity, h.id) }
}

/**
 * The first `perEntity` hits of each collection, and at most `total` of all, as places.
 * Hits come in registry order, so the first ones of a collection are kept.
 */
function placesOf(hits: BindingHit[], perEntity: number, total: number): CmsModelPlace[] {
  const seen = new Map<string, number>()
  const out: CmsModelPlace[] = []
  for (const h of hits) {
    if (out.length >= total) break
    const n = seen.get(h.entity.name) ?? 0
    if (n >= perEntity) continue
    seen.set(h.entity.name, n + 1)
    out.push(placeOf(h))
  }
  return out
}

/**
 * Every binding of a block in the stored pages that `match` accepts (with `refs`, the fields a card's
 * blocks show, at both levels): in each blocks field of each collection (top level of the entity),
 * on the entry's own row and on its translations. Only the
 * rows that hold a block with a binding are read (`@>` on the stored blocks), and their blocks are
 * walked here. Table and column names come from the registry's table objects; the block types
 * are passed as parameters.
 */
async function findBindings(db: any, reg: CmsRegistry, match: (binding: CmsBinding, refs: string[]) => boolean): Promise<BindingHit[]> {
  const out: BindingHit[] = []
  for (const e of reg.entities) {
    const own = e.table as any
    const titleCol = own[e.titleField] ?? own.id
    for (const [key, fld] of Object.entries(e.fields)) {
      if (fld.type !== 'blocks' || !fld.blocks) continue
      const types = bindingBlockTypes(fld.blocks)
      if (!types.size) continue
      const column = (table: any) => table?.[propOf(key, fld)]
      const holds = (col: any) => or(...[...types.keys()].map((type) => sql`${col} @> ${JSON.stringify([{ type }])}::jsonb`))
      const collect = (id: string, title: unknown, locale: string | null, value: unknown) => {
        let stored = value
        if (typeof stored === 'string') { try { stored = JSON.parse(stored) } catch { stored = null } }
        for (const found of bindingsIn(stored, types, fld.blocks)) {
          if (!match(found.binding, found.refs)) continue
          const label = fld.blocks![found.block.type]?.label ?? null
          out.push({ entity: e, id, title: e.singleton || title == null ? '' : String(title), field: key, locale, block: { ...found.block, label }, binding: found.binding, refs: found.refs })
        }
      }
      if (column(own)) {
        const rows: any[] = await db.select({ id: own.id, title: titleCol, value: column(own) }).from(own).where(holds(column(own)))
        for (const r of rows) collect(r.id, r.title, null, r.value)
      }
      const t = e.localesTable as any
      if (t && e.localized.includes(key) && column(t)) {
        const rows: any[] = await db.select({ parentId: t.parentId, locale: t.locale, value: column(t) }).from(t).where(holds(column(t)))
        const parents = new Map<string, unknown>()
        const ids = [...new Set(rows.map((r) => r.parentId as string))]
        if (ids.length) {
          const found: any[] = await db.select({ id: own.id, title: titleCol }).from(own).where(sql`${own.id} in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})`)
          for (const p of found) parents.set(p.id, p.title)
        }
        for (const r of rows) if (parents.has(r.parentId)) collect(r.parentId, parents.get(r.parentId), r.locale, r.value)
      }
    }
  }
  return out
}

/**
 * Where a block shows a field or a type, or orders by it: the blocks of the pages whose binding
 * names `type` (and, with `field`, shows it or orders by it, or a card's block shows it). `field` null: the type itself. At
 * most `perEntity` places per collection, and `total` in all.
 */
export async function blocksShowing(db: any, reg: CmsRegistry, type: string, field: string | null, perEntity = PLACES_PER_ENTITY, total = Infinity): Promise<CmsModelPlace[]> {
  return placesOf(await findBindings(db, reg, (b, refs) => bindingUses(b, type, field, refs)), perEntity, total)
}

/** The blocks whose binding names a type or a field the site does not have, each with what is missing. At most `limit`. */
export async function cmsModelAttention(limit = 50): Promise<CmsModelAttention[]> {
  const doc = cmsLoadedCustomPart()?.doc ?? null
  const { db, reg } = useCms()
  const out: CmsModelAttention[] = []
  for (const h of await findBindings(db, reg, (b, refs) => bindingMissing(b, doc, refs) !== null)) {
    if (out.length >= limit) break
    out.push({ ...placeOf(h), missing: bindingMissing(h.binding, doc, h.refs)! })
  }
  return out
}

/** The guard's checks against stored content, for the operations that take something away. */
async function placesInUse(db: any, reg: CmsRegistry, ops: ModelOp[]): Promise<{ op: number; places: CmsModelPlace[]; what: string }[]> {
  const out: { op: number; places: CmsModelPlace[]; what: string }[] = []
  for (const [i, op] of (ops as any[]).entries()) {
    if (op?.op === 'type.remove') {
      const places = [...await blocksShowing(db, reg, op.type, null), ...await linksToType(db, reg, op.type)]
      if (places.length) out.push({ op: i, places, what: 'type' })
    }
    else if (op?.op === 'field.remove') {
      const places = await blocksShowing(db, reg, op.type, op.key)
      if (places.length) out.push({ op: i, places, what: 'field' })
    }
  }
  return out
}

/**
 * What a deletion for good leaves behind in tinyzoo's own tables, removed in the same transaction
 * as the structure (ordinary parameterised statements: the allowed list of the planner is only for
 * the site's own tables). Worked out from the two documents, so any way a thing leaves the
 * document is covered: a type that was there and is not, a field of a type that stays.
 *
 * - a deleted type: its revisions, its rows of the search index and its shared-editing documents
 *   (named `<type>/<id>[/<language>]`, with `~unsaved` and `~by` side rows; the prefix is compared
 *   with `left`, as `_` in a LIKE would be a wildcard);
 * - a deleted field: its key (and `<key>__media`) in every stored revision of the type, and the
 *   search index's signature: the field's text sits inside the index's concatenated columns, so the
 *   next instance (this one is retired after the commit) rebuilds the index from the current model.
 *   A rich-text field also: its text in the shared-editing documents of the type's entries
 *   (`forgetCollabFields` in cmsCollab.ts: each such document is stored again without it).
 *
 * The audit log (`model.change` records the deletion; entries' lines carry ids only) and the media
 * rows are not touched.
 */
async function forgetDeleted(before: ModelDoc, after: ModelDoc, exec: (text: string, params?: unknown[]) => Promise<any[]>): Promise<void> {
  let fields = false
  for (const t of before.types) {
    const now = after.types.find((x) => x.name === t.name)
    if (!now) {
      await exec('delete from "cms_revisions" where entity = $1', [t.name])
      await exec('delete from "cms_search" where entity = $1', [t.name])
      await exec('delete from "cms_collab" where left(name, length($1::text)) = $1::text', [t.name + '/'])
      continue
    }
    const text = new Set<string>()
    for (const f of t.fields) {
      if (now.fields.some((x) => x.key === f.key)) continue
      fields = true
      // Only rich text is edited together, so only it sits in working copies (a field's kind never changes).
      if (f.type === 'richtext') text.add(f.key)
      await exec(
        'update "cms_revisions" set data = data - $2::text - $3::text, changed = changed - $2::text where entity = $1 and (jsonb_exists(data, $2::text) or jsonb_exists(data, $3::text) or jsonb_exists(changed, $2::text))',
        [t.name, f.key, f.key + '__media'],
      )
    }
    if (text.size) await forgetCollabFields(t.name, text, exec)
  }
  if (fields) await exec('delete from "cms_state" where key = $1', [CMS_SEARCH_STATE_KEY])
}

/**
 * A rich-text field that was removed and is restored by this change: the working copies made in
 * between have no text for it (`restoreCollabFields` in cmsCollab.ts fills them from the saved
 * entries). A restored type needs nothing: no working copy is made of a removed type's entries.
 */
async function fillRestored(before: ModelDoc, after: ModelDoc, design: Record<string, any>, exec: (text: string, params?: unknown[]) => Promise<any[]>, tx: any): Promise<void> {
  let reg: CmsRegistry | null = null
  for (const t of after.types) {
    const was = before.types.find((x) => x.name === t.name)
    if (!was) continue
    const back = t.fields.filter((f) => f.type === 'richtext' && !f.removedAt && !!was.fields.find((x) => x.key === f.key)?.removedAt).map((f) => f.key)
    if (!back.length) continue
    reg ??= modelPlanningBuild(after, design).reg
    const entity = reg.byName.get(t.name)
    if (entity) await restoreCollabFields(entity, back, exec, tx)
  }
}

// ── what the database answered ────────────────────────────────────────────────

/** The quoted name in a Postgres message (`relation "custom_course" already exists`), when it is one of the site's own. */
function namedObject(message: unknown): string | null {
  const m = /"([^"]{1,80})"/.exec(String(message ?? ''))
  return m && /^[a-z0-9_]+$/.test(m[1]!) ? m[1]! : null
}

/**
 * A failure of the database during a change that a person can understand, as a refusal; null for
 * anything else (logged and answered 500 by the caller). The transaction is rolled back in every
 * case, so nothing of the change is left.
 */
export function modelDatabaseRefusal(err: unknown, siteId: string): Error | null {
  const pg = (err as any)?.code ? err as any : (err as any)?.cause
  switch (pg?.code) {
    // A lock not had in time (the structure's, or a table's), or the pool's statement limit while waiting.
    case '55P03':
    case '57014':
      return refusal(503, 'busy', 'The content is being saved or changed right now, so the structure cannot change this moment. Try again in a few seconds')
    // An entry was saved without the field between the count and the statement.
    case '23502':
      return refusal(409, 'has-missing-values', 'Some entries have no value for a field that would be required. Fill them in first')
    // The database has a table or a type of that name already, made outside the content types.
    case '42P07':
    case '42710': {
      const name = namedObject(pg.message)
      console.warn(`[cms] site ${siteId}: a change of the content types met ${name ? `"${name}"` : 'a name'} that its database has already, outside the content types`)
      return refusal(409, 'database-name-taken', `The site's database already has ${name ? `something named "${name}"` : 'a table or type of that name'}, made outside the content types. Pick another name, or ask the developer to remove it`, { name })
    }
    // A new choice used in the same change (Postgres takes a new choice into use only after the change is saved).
    case '55P04':
      return refusal(422, 'new-choice-in-use', 'A choice added in this change cannot be used in the same change. Save the new choice first, then make it the default')
    // The site's own database user may not make or change tables.
    case '42501':
      console.error(`[cms] site ${siteId}: the site's database user may not change its tables (${String(pg.message ?? '').slice(0, 120)}). Content types need the right to create in the schema public, and to own the custom_ tables`)
      return refusal(500, 'database-right', 'The site\'s database does not allow changing its tables, so content types cannot be changed now. The site\'s operator has been told in the server log')
    // A table of a custom type is missing (removed by hand).
    case '42P01': {
      const name = namedObject(pg.message)
      console.error(`[cms] site ${siteId}: the table ${name ? `"${name}"` : ''} of a content type is missing from its database`)
      return refusal(409, 'table-missing', `The table ${name ? `"${name}" ` : ''}of a content type is missing from the site's database. The site's operator has been told in the server log`, { name })
    }
  }
  return null
}

// ── the function ───────────────────────────────────────────────────────────────

/**
 * Change the current site's own content types. Refusals are answers a person can act on: 404
 * (the feature is off for the site), 422 `{ code, message, op, details }` (an operation is not
 * valid, or the planner refuses a statement: `not-allowed` with `reasons`), 409 `stale-version`
 * (the model changed since `baseVersion`; `version` is the current one), 409 `in-use` with
 * `places`, 409 `breaks-code` with `registrations` (code registered against the site reads what
 * the change takes away), 403 `token-cannot-purge`, 503 `busy` (the tables are in use; try again). Anything else is logged and answers 500.
 */
/** `event`: the request that asked (its person is named in the history and the audit log), or null for the server's own work. */
export function cmsChangeModel(event: any, input: CmsModelChangeInput): Promise<CmsModelChangeResult> {
  return changeModel(event, input, false)
}

/**
 * The same, for the site's own load (the later deletion found due before the instance serves):
 * the instance is not retired and nothing is announced, as it has not served the old model.
 * `announce`: the other instances are told all the same (what the app's model file added at start:
 * they may have served the old model).
 */
export function cmsChangeModelBeforeLoad(input: CmsModelChangeInput, opts: { announce?: boolean } = {}): Promise<CmsModelChangeResult> {
  return changeModel(null, input, true, !!opts.announce)
}

async function changeModel(event: any, input: CmsModelChangeInput, beforeLoad: boolean, announce = !beforeLoad): Promise<CmsModelChangeResult> {
  const feature = cmsCustomTypes()
  if (!feature.on) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  if (!input || !Number.isInteger(input.baseVersion) || input.baseVersion < 0 || !Array.isArray(input.ops)) {
    throw refusal(422, 'invalid-request', 'A change names the version it was made against (a whole number) and a list of operations')
  }
  // Deleting for good stays a person's act in the admin: a personal access token never does it.
  if (event?.context?.cmsUser?.token && (input.ops as any[]).some((o) => o?.op === 'purge')) {
    throw refusal(403, 'token-cannot-purge', 'An access token cannot delete content types or fields for good. Do that in the admin, signed in')
  }
  const site = useCmsSite()
  const design = cmsDesignModel()
  const loaded = cmsLoadedCustomPart()
  const userId: string | null = event?.context?.cmsUser?.id ?? null
  const { db } = useCms()
  let result: CmsModelChangeResult
  try {
    result = await db.transaction(async (tx: any) => {
      const exec = async (text: string, params: unknown[] = []) => rowsOf(await tx.execute(sqlWithParams(text, params)))
      // Another change of the site holds the lock: wait for it a while, then answer busy (55P03),
      // never until the pool's statement limit cuts the wait (57014) or, without one, for ever.
      await exec(`set local lock_timeout = '${MODEL_LOCK_WAIT}'`)
      await exec(`select pg_advisory_xact_lock(${MODEL_LOCK})`)
      await exec(`set local lock_timeout = '2s'`)
      await exec(CMS_MODEL_TABLE_SQL)
      const [latest] = await exec('select version, doc from "cms_model" order by version desc limit 1')
      const current = latest ? Number(latest.version) : 0
      if (input.baseVersion !== current) throw new StaleVersion(current)
      const before = latest ? parseModelDoc(latest.doc) : emptyModelDoc()

      // The facts the operations need, counted here, under the lock.
      const planned = modelPlanningBuild(before, design.config)
      const counts: Required<NonNullable<ModelContext['counts']>> = { entries: {}, values: {}, missing: {} }
      // A type this call makes, named by the caller: it has no entries yet.
      for (const op of input.ops as any[]) if (op?.op === 'type.add' && typeof op.name === 'string' && !before.types.some((t) => t.name === op.name)) counts.entries[op.name] = 0
      for (const q of modelCountQueries(planned.entities, input.ops)) {
        const [row] = await exec(q.text)
        counts[q.kind][q.key] = Number(row?.n ?? 0)
      }
      const ctx: ModelContext = { design: designTypesForModel(design.reg), limits: feature.limits, now: new Date(), counts, internal: !!input.internal, pages: designShowsCustomPages(design.reg), ...cmsModelPurgeTimes() }
      let applied: ReturnType<typeof applyModelOps>
      try {
        applied = applyModelOps(before, input.ops, ctx)
      }
      catch (err) {
        // A field that cannot be required yet: name the first entries without a value, so they can be filled in.
        if (err instanceof ModelProblem && err.code === 'has-missing-values') {
          const op = (input.ops as any[])[err.op]
          const t = before.types.find((x) => x.name === op?.type)
          const q = t && typeof op?.key === 'string' ? modelMissingEntriesQuery(planned.entities, t.name, op.key, t.titleField) : null
          if (q) throw new ModelProblem(err.code, err.message, err.op, { ...err.details, entries: (await exec(q)).map((row: any) => ({ id: String(row.id), title: row.title ?? null })) })
        }
        throw err
      }

      // The guard: what the stored content shows or links to.
      const inUse = await placesInUse(tx, planned.reg, input.ops)
      if (inUse.length) {
        const first = inUse[0]!
        const message = first.what === 'type'
          ? 'This content type is still in use: blocks on pages show its entries, or content links to them. Change those first'
          : 'This field is still shown or used to order a list on the website, by the blocks listed here. Change those blocks first'
        throw refusal(409, 'in-use', message, { op: first.op, places: inUse.flatMap((u) => u.places) })
      }

      // Code registered against the site (cmsModelCode.ts): only what this change would newly take away refuses it.
      const broken = await cmsRegistrationsBrokenBy(exec, before, applied.doc, design.config)
      if (broken.length) {
        throw refusal(409, 'breaks-code', 'Code that runs against this site reads what this change would take away. Update that code first, or remove its registration', { registrations: broken })
      }

      const plan = planModelChange(before, applied.doc, design.config, input.ops)
      if (plan.refused.length) throw refusal(422, 'not-allowed', 'This change cannot be made to the database', { reasons: plan.refused })
      await runModelStatements((text) => exec(text), plan.statements)
      await forgetDeleted(before, applied.doc, exec)
      await fillRestored(before, applied.doc, design.config, exec, tx)

      const version = current + 1
      await exec('insert into "cms_model" (version, doc, ops, user_id) values ($1, $2::jsonb, $3::jsonb, $4)', [version, JSON.stringify(applied.doc), JSON.stringify(input.ops), userId])
      await exec('delete from "cms_model" where version <= $1', [version - KEEP_VERSIONS])
      await audit(event, 'model.change', { meta: { version, ops: summary(input.ops), statements: plan.statements.length, ...(input.internal ? { internal: true } : {}), ...(input.via === 'file' ? { via: 'file' } : {}) } }, tx)
      const out: CmsModelChangeResult = { version, doc: applied.doc, notes: applied.notes, statements: plan.statements.length }
      if (input.dryRun) throw new DryRun({ ...out, dryRun: true })
      return out
    })
  }
  catch (err) {
    if (err instanceof DryRun) return err.result
    if (err instanceof StaleVersion) {
      // This instance missed a change made elsewhere: it serves an older model. The next request reads the new one.
      if (!beforeLoad && loaded && err.current > loaded.version) cmsRetireCurrentSite()
      throw refusal(409, 'stale-version', 'The content types were changed in the meantime. Reload and try again', { version: err.current })
    }
    if (err instanceof ModelProblem) throw refusal(422, err.code, err.message, { op: err.op, details: err.details ?? null })
    if (err instanceof ModelStatementRefused) throw refusal(422, 'not-allowed', 'This change needs a statement that is not allowed here', { reasons: [err.reason] })
    if ((err as any)?.statusCode) throw err
    const known = modelDatabaseRefusal(err, site.id)
    if (known) throw known
    console.error(`[cms] site ${site.id}: a change of the content types failed`, scrubError(err))
    throw createError({ statusCode: 500, statusMessage: 'The content types could not be changed' })
  }

  // Requests under way finish with the model they started with; the next one reads the new model.
  if (!beforeLoad) cmsRetireCurrentSite()
  if (announce) {
    // The message names its site now: by the time the store answers, this work's instance may be gone.
    const message = channelMessage({ origin: instanceId(), version: result.version })
    const announced = useCmsStore()
      .then((store) => store.publish(MODEL_CHANNEL, message))
      .catch((err) => console.error('[cms] could not announce a change of the content types', scrubError(err)))
    if (typeof event?.waitUntil === 'function') event.waitUntil(announced)
  }
  return result
}

/** A short line per operation for the audit log: what it was and what it named (a purge: the types and fields it deleted). */
function summary(ops: ModelOp[]): { op: string; type?: string; key?: string; types?: string[]; fields?: string[] }[] {
  const text = (v: unknown, n: number) => String(v ?? '').slice(0, n)
  return (ops as any[]).slice(0, 50).map((o) => {
    if (o?.op === 'purge') {
      return {
        op: 'purge',
        ...(Array.isArray(o.types) ? { types: o.types.slice(0, 20).map((n: unknown) => text(n, 40)) } : {}),
        ...(Array.isArray(o.fields) ? { fields: o.fields.slice(0, 20).map((r: any) => text(r?.type, 40) + '.' + text(r?.key, 40)) } : {}),
      }
    }
    return {
      op: text(o?.op, 20),
      ...(typeof o?.type === 'string' ? { type: o.type.slice(0, 40) } : typeof o?.name === 'string' ? { type: o.name.slice(0, 40) } : {}),
      ...(typeof o?.key === 'string' ? { key: o.key.slice(0, 40) } : typeof o?.field?.key === 'string' ? { key: o.field.key.slice(0, 40) } : {}),
    }
  })
}

// ── other instances ────────────────────────────────────────────────────────────

const unknownSite = cmsProcessWide({ at: 0 }, 'a log throttle: one line a minute about messages for unknown sites')

/**
 * A change of structure announced by another instance (`model` channel; this handler runs with
 * no site). The site it names, when this process has it loaded with an older model, is retired:
 * its next request reads the new one. Messages of this process, and for sites it does not know, are dropped.
 */
export function cmsModelMessage(msg: any): void {
  if (!msg || typeof msg !== 'object' || msg.origin === instanceId()) return
  const version = Number(msg.version)
  if (!Number.isInteger(version) || version < 1) return
  const id = channelSiteId(msg)
  const site = id ? cmsSiteById(id) : null
  if (!site) {
    if (Date.now() - unknownSite.at > 60_000) {
      unknownSite.at = Date.now()
      console.warn(`[cms] dropped a change of content types for a site this instance does not know: ${String(id).slice(0, 80)}`)
    }
    return
  }
  // Looked at only if the site is loaded here; looking never loads it.
  const seen = cmsPeekInSite(site, () => ({ state: cmsCustomPartState(), version: cmsLoadedCustomPart()?.version ?? null }))
  if (!seen || seen.state === 'idle') return
  if (seen.state === 'loaded' && seen.version !== null && seen.version >= version) return
  cmsRetireSite(site.id)
}

// ── what the admin's routes read ───────────────────────────────────────────────

/** 404 unless the feature is on for the current site: the routes do not exist for a site without it. */
export function requireCustomTypes(): { on: true; limits: ModelContext['limits'] } {
  const feature = cmsCustomTypes()
  if (!feature.on) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  return { on: true, limits: feature.limits }
}

/** How many entries each custom type of the document has (hidden types too: their tables are there until the later deletion). */
export async function countModelEntries(doc: ModelDoc | null): Promise<Record<string, number>> {
  const out: Record<string, number> = {}
  if (!doc?.types.length) return out
  const { db } = useCms()
  // A table removed by hand is left out (the admin then shows no count), instead of failing the whole screen.
  const names = doc.types.map((t) => snake(t.name))
  const present = new Set(rowsOf(await db.execute(sql`select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = current_schema() and c.relkind in ('r', 'p') and c.relname in (${sql.join(names.map((n) => sql`${n}`), sql`, `)})`)).map((r) => r.name as string))
  for (const t of doc.types) {
    if (!present.has(snake(t.name))) {
      console.error(`[cms] site ${useCmsSite().id}: the table "${snake(t.name)}" of the content type ${t.name} is missing from its database`)
      continue
    }
    const [row] = rowsOf(await db.execute(sql.raw(`select count(*)::int as n from ${quoteIdent(snake(t.name))}`)))
    out[t.name] = Number(row?.n ?? 0)
  }
  return out
}

/** The most places `cmsModelUsage` lists of each kind. */
const USAGE_PLACES = 50

/**
 * Where a custom type, or one of its fields, is shown or linked to now (what removing it would
 * meet), and how much content it holds (what deleting it for good would take). Hidden types and
 * fields are found too. With a field: `{ places, values }` (the blocks that show it or order by
 * it; the entries that hold a value of it, null when that cannot be counted, as for a translated
 * field). Without: `{ places, fields, entries }` (the blocks that show the type and the content
 * that links to it, up to 50 of each; for each field some block of the type uses, the number of
 * different entries with such a block; the rows of the type's table).
 */
export async function cmsModelUsage(type: string, field: string | null): Promise<{ places: CmsModelPlace[]; fields?: Record<string, number>; entries?: number; values?: number | null }> {
  const part = cmsLoadedCustomPart()
  const t = part?.doc?.types.find((x) => x.name === type)
  if (!t) throw createError({ statusCode: 404, statusMessage: 'No such content type' })
  if (field !== null && !t.fields.some((f) => f.key === field)) throw createError({ statusCode: 404, statusMessage: 'No such field' })
  const { db } = useCms()
  const planned = modelPlanningBuild(part!.doc!, cmsDesignModel().config)
  const { reg } = planned
  const count = async (kind: 'entries' | 'values', key: string): Promise<number | null> => {
    const ops = field === null ? [{ op: 'purge', types: [type] }] : [{ op: 'purge', fields: [{ type, key: field }] }]
    const q = modelCountQueries(planned.entities, ops as ModelOp[]).find((x) => x.kind === kind && x.key === key)
    if (!q) return null
    const [row] = rowsOf(await db.execute(sql.raw(q.text)))
    return Number(row?.n ?? 0)
  }
  if (field !== null) return { places: await blocksShowing(db, reg, type, field, USAGE_PLACES, USAGE_PLACES), values: await count('values', `${type}.${field}`) }
  const hits = await findBindings(db, reg, (b) => b.type === type)
  const entries = new Map<string, Set<string>>()
  for (const h of hits) {
    for (const key of bindingFields(h.binding, h.refs)) {
      if (!entries.has(key)) entries.set(key, new Set())
      entries.get(key)!.add(`${h.entity.name}:${h.id}`)
    }
  }
  const fields: Record<string, number> = {}
  for (const [key, set] of entries) fields[key] = set.size
  return { places: [...placesOf(hits, USAGE_PLACES, USAGE_PLACES), ...await linksToType(db, reg, type, USAGE_PLACES)], fields, entries: (await count('entries', type)) ?? 0 }
}

/** The newest versions of the site's model: who changed it, when, and how (the documents themselves are left out). */
export async function cmsModelHistory(limit = 50): Promise<{ version: number; at: string; by: { id: string; name: string } | null; ops: unknown }[]> {
  const { db, reg } = useCms()
  const [exists] = rowsOf(await db.execute(sql`select to_regclass('public.cms_model') as t`))
  if (!exists?.t) return []
  const rows = rowsOf(await db.execute(sql`select version, created_at, user_id, ops from "cms_model" order by version desc limit ${limit}`))
  const ids = [...new Set(rows.map((r) => r.user_id).filter((id): id is string => typeof id === 'string'))]
  const names = new Map<string, string>()
  if (ids.length) {
    const u = reg.cmsUsers as any
    const people: any[] = await db.select({ id: u.id, name: u.name, email: u.email }).from(u).where(sql`${u.id} in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})`)
    for (const p of people) names.set(p.id, displayName(p.name, p.email) || '')
  }
  return rows.map((r) => ({
    version: Number(r.version),
    at: new Date(r.created_at).toISOString(),
    by: typeof r.user_id === 'string' ? { id: r.user_id, name: names.get(r.user_id) ?? '' } : null,
    ops: r.ops,
  }))
}
