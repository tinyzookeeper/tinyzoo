import { boolean, getTableConfig, type PgColumn, pgEnum, type PgTable, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { z } from 'zod'
import { buildColumn, camel, snake } from './fields'
import { checkFieldRefPlaces } from './blocks'
import { cmsMedia, cmsMediaSizes } from './media'
import { cmsAccessTokens, cmsAudit, cmsOauthClients, cmsOauthCodes, cmsOauthRequests, cmsCollab, cmsRevisions, cmsSearch, cmsState, cmsTokens, cmsUsers } from './system'
import type { LocalesDef } from './locales'
import { checkAdminMenu, isAdminMenu, type CmsAdminMenuDef } from './menu'
import { checkRoles, isRolesExport, rolesDefOf, type CmsAccessUser, type CmsRolesDef } from './roles'
import { HOME_SLUG, homeAddresses, homeSlugKey, pathTemplateProblem, pathTemplateKeys, prefixedTemplates, type PathTemplate } from './paths'
import { hasPriorityOrder } from './page-order'
import { TREE_DEFAULT_MAX_DEPTH, TREE_MAX_DEPTH_LIMIT, type TreeConfig } from './tree'
import type { CmsAdminField } from './admin'
import type { AnyFieldDescriptor, FieldDescriptor } from './descriptor'
import type { LocalizedText } from './i18n'
import { collectPlugins, pluginEntities, type CmsPlugin, type CmsPluginRequirement } from './plugin'
import { docsUrl } from './docs'

// ── type-level inference helpers ────────────────────────────────────────────────
type Prettify<T> = { [K in keyof T]: T[K] } & {}
type KindOf<D> = D extends FieldDescriptor<infer K> ? K : never

/** DB-column property key for a field: scalars keep the key, FKs become `${K}Id`, virtual relations drop. */
type ColumnKey<K extends string, D> = KindOf<D>['col'] extends 'none' ? never
  : KindOf<D>['col'] extends 'fk' ? `${K}Id`
  : K

/** A selected row: system columns + each owned column at its DB key. */
type RowFields<F> = Prettify<
  { id: string; createdAt: Date; updatedAt: Date; createdBy: string | null; updatedBy: string | null } &
  { [K in keyof F & string as ColumnKey<K, F[K]>]: KindOf<F[K]>['out'] }
>

type Included<D> = [KindOf<D>['in']] extends [never] ? false : true   // false for one-to-many
/** Insert payload (API keys, not DB keys): required vs optional split by `optionalIn`. */
type InsertFields<F> = Prettify<
  { [K in keyof F & string as Included<F[K]> extends true ? (KindOf<F[K]>['optionalIn'] extends true ? never : K) : never]: KindOf<F[K]>['in'] } &
  { [K in keyof F & string as Included<F[K]> extends true ? (KindOf<F[K]>['optionalIn'] extends true ? K : never) : never]?: KindOf<F[K]>['in'] }
>

/** The entity's drizzle table, typed enough for `eq()` + key autocomplete in access rules. */
type TableColumns<F> = Prettify<
  { id: PgColumn; createdAt: PgColumn; updatedAt: PgColumn; createdBy: PgColumn; updatedBy: PgColumn } &
  { [K in keyof F & string as ColumnKey<K, F[K]>]: PgColumn }
>

/** Headless content-delivery config — drives the public `/api/content/*` API. */
export interface ContentConfig<F extends Record<string, AnyFieldDescriptor>> {
  /** Expose this entity through the public content API. Default: false. */
  public?: boolean
  /**
   * Drizzle condition (against the entity's own table) that an item must satisfy
   * to be delivered publicly, e.g. `(t) => eq(t.status, 'published')`. Omit to make
   * every row public (reference data such as tags/categories).
   */
  published?: (table: TableColumns<F>) => unknown
  /** Field used to look a single item up by, e.g. 'slug'. Falls back to id. */
  slug?: keyof F & string
  /**
   * The item's address on the website, e.g. '/blog/:slug' (`:field` placeholders),
   * or one per language when the address is translated:
   * { cs: '/aktuality/:slug', en: '/news/:slug' }. Used for the sitemap, webhooks and
   * cache purging (with a language prefix per `defineLocales`).
   */
  path?: PathTemplate
  /** Relation/media field keys to resolve into the response. Default: all of them. */
  populate?: (keyof F & string)[]
  /**
   * Denylist of field keys to omit from the public response — applied to this entity
   * AND when it is populated as another entity's relation. Every sensitive scalar on a
   * publicly-readable/populatable entity must be listed here.
   */
  hidden?: (keyof F & string)[]
  /**
   * The website search (`/api/content/_search`) covers every public collection with a
   * `path`: its title, text, rich text and the text inside blocks. `false` leaves the
   * collection out; `{ fields }` matches only those fields (and the title).
   */
  search?: false | { fields?: (keyof F & string)[] }
}

/** Drives the admin publish/unpublish workflow + draft preview. */
export interface PublishConfig<F extends Record<string, AnyFieldDescriptor>> {
  /** The status field toggled by publish/unpublish (e.g. 'status'). */
  field: keyof F & string
  /** Value meaning "live". */
  publishedValue: string
  /** Value meaning "draft". */
  draftValue: string
  /**
   * Optional datetime field stamped with now() on publish. A date in the future
   * schedules the entry: it goes live at that moment (see `schedule`).
   */
  dateField?: keyof F & string
  /**
   * Treat a future `dateField` as "scheduled": live only from that moment on (the
   * content API, sitemap and webhooks all follow it). Default true when there is a
   * `dateField`.
   */
  schedule?: boolean
  /**
   * Frontend preview path template with `:field` placeholders, e.g. '/blog/:slug',
   * or one per language ({ cs: '/aktuality/:slug', en: '/news/:slug' }). The admin
   * opens it (language prefix added) with `?preview` so an editor can see a draft.
   */
  preview?: PathTemplate
  /**
   * Publish each language on its own. Without it (the default) the status and the
   * publish date on the entry hold for every language. With it a translation can have its
   * own state and schedule: until someone publishes or unpublishes a language it follows
   * the default language, so switching it on changes nothing on the website. A language
   * that is a draft is not there: 404 for the item, left out of lists, the sitemap,
   * `hreflang` and search. Needs `.localized()` fields; not for page trees.
   */
  perLocale?: boolean
}

export interface EntityDef<F extends Record<string, AnyFieldDescriptor>> {
  /** Plural name shown in the admin ("Posts"). One string, or one per admin locale. */
  label: LocalizedText
  /** Singular name for buttons and messages ("New post"). Defaults to `label`. */
  labelSingular?: LocalizedText
  /** One or two sentences on what this content is for — shown in the admin's lists and empty states. */
  description?: LocalizedText
  /** Iconify name for the admin navigation, e.g. 'i-lucide-newspaper'. */
  icon?: string
  titleField: keyof F & string
  fields: F
  /**
   * Every write takes effect on the website at once (e.g. redirects). People who may
   * not publish (authors) cannot write such content.
   */
  live?: boolean
  admin?: {
    list?: {
      columns: (keyof F & string)[]
      searchable?: (keyof F & string)[]
      /**
       * A number field holding a manual order: the list can then be arranged by
       * dragging, and the content API returns this order unless asked to sort.
       */
      orderField?: keyof F & string
      /**
       * How the list looks. Default: chosen from the content — `grid` when the first
       * column is a picture and there is no text body (albums, logos), `dated` (Upcoming / Past) when there are no drafts and a
       * date column, otherwise `table`.
       */
      layout?: CmsListLayout
    }
    /**
     * How the editor is arranged. Default: chosen from the content — `write` for a
     * rich-text body with a page on the website, `preview` for pages built from blocks
     * (and globals with a `preview` address), otherwise `form`.
     */
    editor?: CmsEditorLayout
    /**
     * Where a global (defineSingleton) shows on the website, e.g. '/' for the home
     * page: the editor then shows it beside the form. Entries use `publish.preview`.
     */
    preview?: PathTemplate
    /**
     * Tabs for a long form: each lists the fields it shows in the main column
     * (fields in no tab go into the first). The side panel is not tabbed.
     */
    tabs?: { label: LocalizedText; fields: (keyof F & string)[] }[]
    /**
     * How the form is grouped: each section is a heading (best as a plain question,
     * "When?", "Where?") over the fields it lists, in order. Fields in no section
     * follow in sections of their own kind. Unset = grouped by kind of field (dates,
     * pictures, links, related entries) once a form has enough fields to need it.
     * Long forms (four sections or more) get a section menu beside them.
     */
    sections?: CmsFormSection<keyof F & string>[]
  }
  access?: Partial<Record<'read' | 'create' | 'update' | 'delete', (ctx: { user: CmsAccessUser; table: TableColumns<F> }) => unknown>>
  content?: ContentConfig<F>
  publish?: PublishConfig<F>
  /**
   * Entries that sit under each other (a page tree): `parent` is a many-to-one relation to
   * the entity itself, `order` a whole-number field with the position among siblings. The
   * website address becomes the chain of address parts (`content.slug`) from the top down
   * ('/o-nas/tym'), unique per language; moving an entry moves everything below it and
   * leaves redirects; deleting an entry that has children is refused. `definePages({ tree:
   * true })` sets all of this up.
   */
  tree?: { parent: keyof F & string; order: keyof F & string; maxDepth?: number }
}

/** A titled group of fields in the admin form (see `admin.sections`). */
export interface CmsFormSection<K extends string = string> {
  label: LocalizedText
  /** An Iconify icon for the heading, e.g. `i-lucide-calendar`. */
  icon?: string
  /** One sentence under the heading: what the fields are for or where they show. */
  description?: LocalizedText
  fields: K[]
  /** Lay short fields (single-line text, numbers, choices) two to a row on wide screens. */
  columns?: 1 | 2
}

/** The editor's arrangement: one calm writing column, a form with a properties panel, or the form beside the live page. */
export type CmsEditorLayout = 'write' | 'form' | 'preview'
/** The list's look: rows, picture cards, Upcoming / Past by date, or an indented tree. */
export type CmsListLayout = 'table' | 'grid' | 'dated' | 'tree'

/** The precisely-typed entity returned by defineEntity. */
export interface Entity<F extends Record<string, AnyFieldDescriptor> = Record<string, AnyFieldDescriptor>> {
  __cms: 'entity'
  name: string
  label: LocalizedText
  labelSingular?: LocalizedText
  description?: LocalizedText
  icon?: string
  titleField: keyof F & string
  /**
   * The entry table's columns, for access rules, `content.published` and plugin queries. Frozen for
   * reading: one column per field under its config key (a relation's as `<field>Id`), plus `id`,
   * `createdAt`, `updatedAt`, `createdBy` and `updatedBy`. The SQL names behind them are not frozen.
   */
  table: TableColumns<F>
  /**
   * Translations of the `.localized()` fields (`<name>_locales`), or undefined.
   *
   * @internal
   */
  localesTable?: any
  /** Keys of the `.localized()` fields. */
  localized: string[]
  fields: F
  /** @internal */
  enums: EntityEnum[]
  /**
   * The zod schema that validates a new entry. Not frozen: it follows zod's own major versions.
   *
   * @internal
   */
  insertSchema: z.ZodType<InsertFields<F>>
  /**
   * The zod schema that validates a change. Not frozen: it follows zod's own major versions.
   *
   * @internal
   */
  updateSchema: z.ZodType<Partial<InsertFields<F>>>
  singleton?: boolean
  admin?: EntityDef<F>['admin']
  access?: EntityDef<F>['access']
  content?: EntityDef<F>['content']
  publish?: EntityDef<F>['publish']
  /** Set when the entries form a tree (see `EntityDef.tree`); `maxDepth` is filled in. */
  tree?: TreeConfig
}

/** Public data-shape helpers — `Row<typeof Post>`, `Insert<typeof Post>`, `Update<typeof Post>`. */
export type Row<E> = E extends Entity<infer F> ? RowFields<F> : never
export type Insert<E> = E extends Entity<infer F> ? InsertFields<F> : never
export type Update<E> = E extends Entity<infer F> ? Partial<InsertFields<F>> : never

/** Runtime-facing (erased) entity view used by the registry/server. */
export interface CmsEntity {
  __cms: 'entity'
  name: string
  label: LocalizedText
  labelSingular?: LocalizedText
  description?: LocalizedText
  icon?: string
  titleField: string
  table: any
  /** @internal */
  localesTable?: any
  localized: string[]
  fields: Record<string, FieldDescriptor>
  /** @internal */
  enums: EntityEnum[]
  /** @internal */
  insertSchema: z.ZodTypeAny
  /** @internal */
  updateSchema: z.ZodTypeAny
  singleton?: boolean
  admin?: {
    list?: { columns: string[]; searchable?: string[]; orderField?: string; layout?: CmsListLayout }
    editor?: CmsEditorLayout
    preview?: PathTemplate
    tabs?: { label: LocalizedText; fields: string[] }[]
    sections?: CmsFormSection[]
  }
  access?: Record<string, (ctx: { user: CmsAccessUser; table: any }) => unknown>
  content?: {
    public?: boolean
    published?: (table: any) => unknown
    slug?: string
    path?: PathTemplate
    populate?: string[]
    hidden?: string[]
    search?: false | { fields?: string[] }
  }
  publish?: { field: string; publishedValue: string; draftValue: string; dateField?: string; schedule?: boolean; preview?: PathTemplate; perLocale?: boolean }
  live?: boolean
  tree?: TreeConfig
  /**
   * Set by built-in presets (e.g. 'redirects') so the runtime can find them.
   *
   * @internal
   */
  preset?: string
  /**
   * Set by `definePages`: the website's pages, whose list opens in the priority order
   * (home page, the menu's order, then A–Z; see src/page-order.ts).
   *
   * @internal
   */
  sitePages?: boolean
  /**
   * Set by a plugin's helpers (`defineForm`): the plugin this entity cannot work without.
   *
   * @internal
   */
  requiresPlugin?: CmsPluginRequirement
}

interface EntityEnum { key: string; varName: string; enumName: string; values: readonly string[] }

/** A translated column: same type, nullable, no default, uniqueness handled per locale. */
export function translationSpec(spec: import('./descriptor').ColumnSpec): import('./descriptor').ColumnSpec {
  return { ...spec, notNull: false, unique: false, default: undefined, reference: undefined }
}

/**
 * DB column property name for a field (FKs become `${key}Id`).
 *
 * @internal
 */
export function propOf(key: string, fld: FieldDescriptor): string {
  return fld.spec?.nameSuffix === '_id' ? key + 'Id' : key
}

/**
 * Field names the CMS uses itself: system columns, and keys tinyzoo writes onto items
 * (`locale`, `locales`, `paths` of a translated collection; `path`, `breadcrumbs` of a page
 * tree; `preview` is a parameter of the content API). Names starting with "_" are tinyzoo's too.
 *
 * @internal
 */
export const RESERVED_FIELD_NAMES: ReadonlySet<string> = new Set(['id', 'createdAt', 'updatedAt', 'createdBy', 'updatedBy', 'parentId', 'locale', 'locales', 'path', 'paths', 'breadcrumbs', 'preview'])
/** A field key, like an entity name: a letter first, then letters, digits and "_". */
const FIELD_KEY = /^[A-Za-z][A-Za-z0-9_]*$/

/**
 * Query parameters of the content API's list (`/api/content/:entity?page=…`): a field of that name cannot be filtered by.
 *
 * @internal
 */
export const LIST_PARAMS: readonly string[] = ['page', 'limit', 'sort', 'dir', 'q']
/** The columns of `<entity>_locales` that hold a language's own publish state (`publish.perLocale`). */
export const PUBLISH_STATE_COLUMNS = ['published', 'publishedAt', 'firstLiveAt']

/**
 * Entity names the CMS uses internally (admin pages, API routes); user entities may not take them.
 * Names starting with "_" or "cms" (any case) are tinyzoo's too: "cms" names its own tables (`cms_*`)
 * and schema names (`Cms*`).
 */
const RESERVED_ENTITY_NAMES = new Set(['media', 'graph', 'login', 'setup', 'forgot', 'reset', 'invite', 'team', 'account', 'email', 'privacy', 'p'])

export function defineEntity<F extends Record<string, AnyFieldDescriptor>>(
  name: string,
  def: EntityDef<F>,
): Entity<F> {
  // `singleton: true` was removed in 1.0 (deprecated in 0.6): a config that still sets it would
  // otherwise make a collection of its global, with a list and a new table.
  if ((def as { singleton?: unknown }).singleton) {
    throw new Error(`defineEntity('${name}', { singleton: true }) was removed in 1.0: write defineSingleton('${name}', { … }) with the same options. See "From 0.7 to 1.0": ${docsUrl('from07to10')}`)
  }
  return buildEntity(name, def, false)
}

/**
 * What `defineEntity` and `defineSingleton` build on.
 */
function buildEntity<F extends Record<string, AnyFieldDescriptor>>(
  name: string,
  def: EntityDef<F>,
  singleton: boolean,
): Entity<F> {
  // Reserve `_`-prefixed names and built-ins so an entity can never shadow the
  // internal API routes (/api/cms/_media, /api/cms/_graph).
  if (typeof name === 'string' && (name.startsWith('_') || /^cms/i.test(name) || RESERVED_ENTITY_NAMES.has(name))) {
    throw new Error(
      `Invalid entity name "${name}": names starting with "_" or "cms" (any case), and `
      + `{${[...RESERVED_ENTITY_NAMES].join(', ')}}, are reserved by the CMS. `
      + `A rename is a migration: see "Renaming an entity": ${docsUrl('renamingEntity')}`,
    )
  }
  // The name becomes a database table, a URL address and a name in the generated schema.ts:
  // a space or a dash there is a syntax error in that file, found only when it is compiled.
  if (typeof name !== 'string' || !/^[A-Za-z][A-Za-z0-9_]*$/.test(name)) {
    throw new Error(
      `Invalid entity name "${name}": use letters, digits and underscores, starting with a letter, without spaces or dashes `
      + '(for example "blogPost" or "blog_post"). The name becomes a database table, an address in the API and a name in the generated schema; the label shown in the admin is separate.',
    )
  }
  const fields = def.fields as unknown as Record<string, FieldDescriptor>
  for (const [key, fld] of Object.entries(fields)) {
    if (fld.type === 'binding') {
      throw new Error(`Field "${key}" in "${name}" has type "binding": a binding is a field of a block only (made by customTypeBlocks()), not of a collection or a global.`)
    }
    if (key.startsWith('_')) {
      throw new Error(`Field "${key}" in "${name}": names starting with "_" are reserved by the CMS. Rename the field; a rename is a migration: see "Renaming a field": ${docsUrl('renamingField')}`)
    }
    if (!FIELD_KEY.test(key)) {
      throw new Error(`Invalid field name "${key}" in "${name}": use letters, digits and underscores, starting with a letter, without spaces or dashes (for example "coverImage" or "cover_image"). The name becomes a database column and a key in the API; the label shown in the admin is separate.`)
    }
    if (RESERVED_FIELD_NAMES.has(key)) {
      throw new Error(`Field "${key}" in "${name}" is reserved by the CMS (${[...RESERVED_FIELD_NAMES].join(', ')}, and names starting with "_"). Rename the field; a rename is a migration: see "Renaming a field": ${docsUrl('renamingField')}`)
    }
  }
  // A reference to a field of a content type stands only inside a block that shows a card.
  checkFieldRefPlaces(name, def.fields as unknown as Record<string, AnyFieldDescriptor>)
  // Only a collection has a list. A global (`defineSingleton`) is read whole at `/api/content/_global/:name`,
  // which takes none of these parameters, so its fields may use the names.
  if (def.content?.public && !singleton) {
    for (const key of Object.keys(fields).filter((k) => LIST_PARAMS.includes(k))) {
      throw new Error(`The field "${key}" of the public collection "${name}" has the name of a parameter of the content API's list (?${key}=). Rename the field (${LIST_PARAMS.join(', ')} cannot be field names of a public collection). A rename is a migration: see "Renaming a field": ${docsUrl('renamingField')}`)
    }
  }
  if (def.publish?.perLocale) {
    const localizedKeys = Object.entries(fields).filter(([, f]) => f.isLocalized).map(([k]) => k)
    if (!localizedKeys.length) {
      throw new Error(`publish.perLocale of "${name}" needs at least one field marked .localized(): without translations there is no language to publish on its own.`)
    }
    if (def.tree) {
      throw new Error(`publish.perLocale of "${name}" is not available for a page tree yet: the pages under a page follow its state, which would then differ per language.`)
    }
    for (const key of localizedKeys) {
      if (PUBLISH_STATE_COLUMNS.includes(key)) throw new Error(`A localized field of "${name}" cannot be called "${key}" with publish.perLocale: the translation table keeps each language's state in a column of that name.`)
    }
  }
  const orderField = def.admin?.list?.orderField as string | undefined
  if (orderField && (fields[orderField]?.type !== 'number' || fields[orderField]?.spec?.base.kind !== 'integer')) {
    throw new Error(`admin.list.orderField of "${name}" must be a whole-number field ("${orderField}" is not).`)
  }
  // A choice whose options follow another field (`f.select({ optionsBy })`): that field is a choice of this form.
  for (const [key, fld] of Object.entries(fields)) {
    const by = (fld.meta?.optionsBy as { field: string; options: Record<string, unknown> } | undefined)
    if (!by) continue
    const other = fields[by.field]
    if (by.field === key || other?.type !== 'select') throw new Error(`optionsBy of "${key}" in "${name}" must name another choice (f.select) of "${name}" ("${by.field}" is not).`)
    const unknown = Object.keys(by.options).find((v) => !(other.meta?.options as string[]).includes(v))
    if (unknown !== undefined) throw new Error(`optionsBy of "${key}" in "${name}" lists "${unknown}", which is not an option of "${by.field}".`)
  }
  const sectioned = new Set<string>()
  for (const section of def.admin?.sections ?? []) {
    for (const key of section.fields as string[]) {
      if (!fields[key]) throw new Error(`admin.sections of "${name}" lists "${key}", which is not a field.`)
      if (sectioned.has(key)) throw new Error(`admin.sections of "${name}" lists "${key}" twice.`)
      sectioned.add(key)
    }
  }

  let tree: TreeConfig | undefined
  if (def.tree) {
    const { parent, order } = def.tree as { parent: string; order: string; maxDepth?: number }
    const maxDepth = def.tree.maxDepth ?? TREE_DEFAULT_MAX_DEPTH
    if (fields[parent]?.relation?.kind !== 'many-to-one') throw new Error(`tree.parent of "${name}" must be a many-to-one relation ("${parent}" is not).`)
    if (fields[order]?.type !== 'number' || fields[order]?.spec?.base.kind !== 'integer') throw new Error(`tree.order of "${name}" must be a whole-number field ("${order}" is not).`)
    if (!Number.isInteger(maxDepth) || maxDepth < 2 || maxDepth > TREE_MAX_DEPTH_LIMIT) throw new Error(`tree.maxDepth of "${name}" must be a whole number from 2 to ${TREE_MAX_DEPTH_LIMIT}.`)
    const slug = def.content?.slug as string | undefined
    if (!slug || fields[slug]?.type !== 'slug') throw new Error(`"${name}" is a tree, so content.slug must name a slug field.`)
    if (fields[slug]!.isUnique) throw new Error(`The slug of "${name}" is part of a nested address, so it cannot be unique on its own: leave out unique (the address is checked instead).`)
    if (!def.content?.path || !pathTemplateKeys(def.content.path).includes(slug)) throw new Error(`"${name}" is a tree, so content.path must contain :${slug}.`)
    tree = { parent, order, maxDepth }
  }

  // 1) pgEnums for select fields
  const enums: EntityEnum[] = []
  const enumInstances: Record<string, any> = {}
  for (const [key, fld] of Object.entries(fields)) {
    if (fld.spec?.base.kind === 'enum') {
      // SQL name snake_case; the TS variable name stays camelCase of the entity name.
      const enumName = `${snake(name)}_${snake(key)}`
      enumInstances[key] = pgEnum(enumName, [...fld.spec.base.values] as [string, ...string[]])
      enums.push({ key, varName: camel(`${name}_${snake(key)}`), enumName, values: fld.spec.base.values })
    }
  }

  // 2) live columns (the InferSelectModel anchor)
  const columns: Record<string, any> = { id: uuid('id').primaryKey().defaultRandom() }
  for (const [key, fld] of Object.entries(fields)) {
    if (!fld.spec) continue
    const dbName = snake(key) + (fld.spec.nameSuffix ?? '')
    const refTarget = fld.spec.reference
      ? (fld.spec.reference.target === 'media'
          ? () => cmsMedia.id
          : () => (fld.relation!.to() as CmsEntity).table.id)
      : undefined
    columns[propOf(key, fld)] = buildColumn(fld.spec, dbName, { enumInstance: enumInstances[key], refTarget })
  }
  columns.createdAt = timestamp('created_at', { withTimezone: true, mode: 'date', precision: 3 }).notNull().defaultNow()
  columns.updatedAt = timestamp('updated_at', { withTimezone: true, mode: 'date', precision: 3 }).notNull().defaultNow()
  // Who created / last changed the row (a CMS user id; no FK so external auth works too).
  columns.createdBy = uuid('created_by')
  columns.updatedBy = uuid('updated_by')
  const table = pgTable(snake(name), columns)

  // Translations: one row per (entry, language) holding the localized fields.
  // Nullable — an empty translation falls back to the default language.
  const localized = Object.entries(fields).filter(([, f]) => f.isLocalized).map(([k]) => k)
  let localesTable: any
  if (localized.length) {
    const lcols: Record<string, any> = {
      id: uuid('id').primaryKey().defaultRandom(),
      parentId: uuid('parent_id').notNull().references(() => (table as any).id, { onDelete: 'cascade' }),
      locale: text('locale').notNull(),
    }
    for (const key of localized) {
      const fld = fields[key]!
      lcols[key] = buildColumn(translationSpec(fld.spec!), snake(key))
    }
    // Per-language publishing: this language's own state, `null` while it follows the
    // default language (see PUBLISH_STATE_COLUMNS). `firstLiveAt`: when the language was first on
    // the website in its own right; null while it never was (a draft then is a translation being
    // worked on, which visitors do not see).
    if (def.publish?.perLocale) {
      lcols.published = boolean('published')
      lcols.publishedAt = timestamp('published_at', { withTimezone: true, mode: 'date', precision: 3 })
      lcols.firstLiveAt = timestamp('first_live_at', { withTimezone: true, mode: 'date', precision: 3 })
    }
    lcols.createdAt = timestamp('created_at', { withTimezone: true, mode: 'date', precision: 3 }).notNull().defaultNow()
    lcols.updatedAt = timestamp('updated_at', { withTimezone: true, mode: 'date', precision: 3 }).notNull().defaultNow()
    const uniqueLocalized = localized.filter((k) => fields[k]!.isUnique)
    const localesName = `${snake(name)}_locales`
    localesTable = pgTable(localesName, lcols, (t: any) => [
      uniqueIndex(`${localesName}_parent_locale_unique`).on(t.parentId, t.locale),
      ...uniqueLocalized.map((k) => uniqueIndex(`${localesName}_${snake(k)}_unique`).on(t.locale, t[k])),
    ])
  }

  // 3) validation — create and update built separately (update carries no defaults)
  const createShape: Record<string, z.ZodTypeAny> = {}
  const updateShape: Record<string, z.ZodTypeAny> = {}
  for (const [key, fld] of Object.entries(fields)) {
    if (fld.relation?.kind === 'one-to-many') continue
    createShape[key] = fld.zod('create')
    updateShape[key] = fld.zod('update')
  }

  return {
    __cms: 'entity',
    name, label: def.label, titleField: def.titleField, localesTable, localized,
    labelSingular: def.labelSingular, description: def.description, icon: def.icon,
    table, admin: def.admin, access: def.access, content: def.content, fields: def.fields,
    singleton: singleton || undefined, publish: def.publish, live: def.live, tree,
    enums,
    insertSchema: z.object(createShape),
    updateSchema: z.object(updateShape),
  } as unknown as Entity<F>
}

/** Define a single-row global (Settings, Homepage). One editable record, no list. */
export function defineSingleton<F extends Record<string, AnyFieldDescriptor>>(
  name: string,
  def: Omit<EntityDef<F>, 'admin'> & { admin?: Pick<NonNullable<EntityDef<F>['admin']>, 'editor' | 'preview' | 'tabs' | 'sections'> },
): Entity<F> {
  return buildEntity(name, def as EntityDef<F>, true)
}

// ── registry: junctions + serializable graph, memoized per config module ────────
/** @internal */
export interface Junction {
  /** Schema key and TS export name (camelCase entity names); not the SQL table name. */
  name: string
  /** The SQL table name: snake_case, or the relation's `through` exactly as given. */
  tableName: string
  table: any
  ownerEntity: string
  targetEntity: string
  ownerCol: string
  targetCol: string
  fieldKey: string
}

export interface CmsRegistry {
  entities: CmsEntity[]
  byName: Map<string, CmsEntity>
  /** @internal */
  junctions: Junction[]
  /** @internal */
  junctionByOwnerField: Map<string, Junction>
  /** @internal */
  schema: Record<string, any>
  /** @internal */
  graph: any[]
  /** Content languages (defineLocales), or null when content is single-language. */
  locales: LocalesDef | null
  /**
   * The admin's menu as the site laid it out (`export const menu = defineAdminMenu(…)`), or null.
   *
   * @internal
   */
  menu: CmsAdminMenuDef | null
  /**
   * The site's own roles (`export const roles = defineRoles(…)`), or null: only admin, editor and author.
   *
   * @internal
   */
  roles: CmsRolesDef | null
  /** @internal */
  cmsMedia: typeof cmsMedia
  /** @internal */
  cmsUsers: typeof cmsUsers
  /** @internal */
  cmsTokens: typeof cmsTokens
  /** @internal */
  cmsAccessTokens: typeof cmsAccessTokens
  /** @internal */
  cmsOauthClients: typeof cmsOauthClients
  /** @internal */
  cmsOauthRequests: typeof cmsOauthRequests
  /** @internal */
  cmsOauthCodes: typeof cmsOauthCodes
  /** @internal */
  cmsAudit: typeof cmsAudit
  /** @internal */
  cmsCollab: typeof cmsCollab
  /** @internal */
  cmsRevisions: typeof cmsRevisions
  /** @internal */
  cmsState: typeof cmsState
  /** @internal */
  cmsSearch: typeof cmsSearch
  /** @internal */
  cmsMediaSizes: typeof cmsMediaSizes
  /** Registered plugins (`export const plugins = [...]`), in order. */
  plugins: CmsPlugin[]
  /** Entity name → the plugin that owns it (only entities a plugin brought). */
  pluginOf: Map<string, string>
  /**
   * The tables plugins keep besides entries (`tables` of `defineCmsPlugin`), by SQL name:
   * `reg.pluginTables.get('analytics_events')`. They are in `schema` too, under the name
   * schema.ts gives them (`analyticsEvents`).
   */
  pluginTables: Map<string, PgTable>
}

const _regCache = new WeakMap<object, CmsRegistry>()
// Keyed by the two entity tables (then the table name), not by the name alone: two content models of
// one build may each have a relation table of the same name, and each needs foreign keys to its own tables.
const _junctionCache = new WeakMap<object, WeakMap<object, Map<string, any>>>()

function isEntity(v: any): v is CmsEntity {
  return v && typeof v === 'object' && v.__cms === 'entity'
}

/**
 * Every table, translation table, junction and choice field is a name in the generated schema.ts
 * (camelCase) and in the database (snake_case; a table and an enum type share names in Postgres).
 * Two equal ones only failed later, in drizzle-kit ("Multiple exports with the same name"):
 * an entity `courseSignup` and the choice field `signup` of `course`, say. Refused here instead.
 */
function checkSchemaNames(entities: CmsEntity[], junctions: Junction[], plugins: CmsPlugin[]): void {
  const byTs = new Map<string, { what: string; sql: string }>()
  const bySql = new Map<string, { what: string; ts: string }>()
  const add = (ts: string, sql: string, what: string) => {
    const other = byTs.get(ts) ?? (bySql.has(sql) ? { what: bySql.get(sql)!.what, sql } : undefined)
    if (other) {
      const name = byTs.has(ts) ? `"${ts}" in the generated schema.ts${other.sql === sql ? ` (${sql} in the database)` : ''}` : `"${sql}" in the database`
      throw new Error(
        `Two parts of the content model would have the same name, ${name}: ${other.what} and ${what}. `
        + 'drizzle-kit cannot make a migration with both. Rename one of them. A choice field is named after its entity and its key, '
        + 'so a new key for the field (`signup` → `signupKind`) is usually the easy way. '
        + `Renaming an entity is a migration: see "Renaming an entity": ${docsUrl('renamingEntity')}`,
      )
    }
    byTs.set(ts, { what, sql })
    bySql.set(sql, { what, ts })
  }
  for (const [ts, sql] of [['cmsMedia', 'cms_media'], ['cmsUsers', 'cms_users'], ['cmsTokens', 'cms_tokens'], ['cmsAccessTokens', 'cms_access_tokens'], ['cmsOauthClients', 'cms_oauth_clients'], ['cmsOauthRequests', 'cms_oauth_requests'], ['cmsOauthCodes', 'cms_oauth_codes'], ['cmsAudit', 'cms_audit'], ['cmsCollab', 'cms_collab'], ['cmsRevisions', 'cms_revisions'], ['cmsState', 'cms_state'], ['cmsSearch', 'cms_search'], ['cmsMediaSizes', 'cms_media_sizes']] as const) {
    add(ts, sql, `tinyzoo's own table ${sql}`)
  }
  for (const e of entities) add(camel(e.name), snake(e.name), `the table of "${e.name}"`)
  for (const e of entities) if (e.localesTable) add(`${camel(e.name)}Locales`, `${snake(e.name)}_locales`, `the translations of "${e.name}"`)
  // Both sides of a many-to-many may name the same junction: one table.
  const seen = new Set<string>()
  for (const j of junctions) {
    if (seen.has(j.tableName)) continue
    seen.add(j.tableName)
    add(camel(j.name), j.tableName, `the relation "${j.fieldKey}" of "${j.ownerEntity}"`)
  }
  for (const e of entities) for (const en of e.enums) add(en.varName, en.enumName, `the choices of the field "${en.key}" of "${e.name}"`)
  for (const p of plugins) {
    for (const t of p.tables) {
      const sql = getTableConfig(t).name
      add(camel(sql), sql, `the table ${sql} of the plugin "${p.name}"`)
    }
  }
}

/** A plugin's entry panels name collections of this site: refuse a name that is none, at build and at start. */
function checkEntityPanels(plugins: CmsPlugin[], byName: Map<string, CmsEntity>): void {
  for (const p of plugins) {
    for (const panel of p.entityPanels ?? []) {
      for (const name of panel.entities ?? []) {
        const e = byName.get(name)
        if (!e) throw new Error(`Plugin "${p.name}": entityPanels "${panel.component}" names the collection "${name}", which the site does not have.`)
        if (e.singleton) throw new Error(`Plugin "${p.name}": entityPanels "${panel.component}" names "${name}", a singleton; panels are shown in the editor of a collection's entries.`)
      }
    }
  }
}

/** @internal */
export function buildRegistry(config: Record<string, any>): CmsRegistry {
  const cached = _regCache.get(config)
  if (cached) return cached

  // Sorted by name: a module namespace's key order depends on who loaded it (Node
  // sorts exports alphabetically, Vite/Rollup may keep declaration order), and
  // every generated artifact (schema.ts, typed client, OpenAPI) must not.
  const plugins = collectPlugins(config)
  const siteEntities = Object.values(config).filter(isEntity)
  const pluginOf = new Map<string, string>()
  for (const p of plugins) for (const e of pluginEntities([p])) pluginOf.set(e.name, p.name)
  const taken = new Set(siteEntities.map((e) => e.name))
  for (const e of pluginEntities(plugins)) {
    if (taken.has(e.name)) throw new Error(`The entity "${e.name}" of the plugin "${pluginOf.get(e.name)}" is also defined by the site (or another plugin).`)
    taken.add(e.name)
  }
  const entities = [...siteEntities, ...pluginEntities(plugins)].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  const byName = new Map(entities.map((e) => [e.name, e]))

  const junctions: Junction[] = []
  const junctionByOwnerField = new Map<string, Junction>()
  for (const e of entities) {
    for (const [key, fld] of Object.entries(e.fields)) {
      if (fld.relation?.kind !== 'many-to-many') continue
      const target = fld.relation.to() as CmsEntity
      const pair = [e.name, target.name].sort()
      const jname = fld.relation.through ?? `${pair[0]}_to_${pair[1]}`
      const jtableName = fld.relation.through ?? `${snake(pair[0]!)}_to_${snake(pair[1]!)}`
      const ownerCol = `${e.name}Id`
      const targetCol = `${target.name}Id`
      const [first, second] = e.name <= target.name ? [e, target] : [target, e]
      let byFirst = _junctionCache.get(first.table)
      if (!byFirst) _junctionCache.set(first.table, byFirst = new WeakMap())
      let byName = byFirst.get(second.table)
      if (!byName) byFirst.set(second.table, byName = new Map())
      let jtable = byName.get(jtableName)
      if (!jtable) {
        jtable = pgTable(jtableName, {
          [ownerCol]: uuid(`${snake(e.name)}_id`).notNull().references(() => e.table.id, { onDelete: 'cascade' }),
          [targetCol]: uuid(`${snake(target.name)}_id`).notNull().references(() => target.table.id, { onDelete: 'cascade' }),
        }, (t: any) => [primaryKey({ columns: [t[ownerCol], t[targetCol]] })])
        byName.set(jtableName, jtable)
      }
      const j: Junction = { name: jname, tableName: jtableName, table: jtable, ownerEntity: e.name, targetEntity: target.name, ownerCol, targetCol, fieldKey: key }
      junctions.push(j)
      junctionByOwnerField.set(`${e.name}.${key}`, j)
    }
  }

  checkSchemaNames(entities, junctions, plugins)
  checkEntityPanels(plugins, byName)

  const locales = (Object.values(config).find((v: any) => v && v.__cms === 'locales') as LocalesDef | undefined) ?? null
  const withLocalized = entities.filter((e) => e.localized?.length)
  if (withLocalized.length && !locales) {
    throw new Error(`${withLocalized.map((e) => e.name).join(', ')} ha${withLocalized.length > 1 ? 've' : 's'} localized fields, but no languages are defined. Export \`locales = defineLocales({ default: 'cs', locales: ['cs', 'en'] })\` from cms.config.ts.`)
  }

  const rolesExports = Object.values(config).filter(isRolesExport)
  if (rolesExports.length > 1) throw new Error('cms.config.ts exports more than one `defineRoles(…)`: a site has one set of roles.')
  const roles = rolesExports.length ? rolesDefOf(rolesExports[0]) : null
  checkRoles(roles, entities as any, (e: CmsEntity) => (e.content?.path ? pathTemplateKeys(e.content.path) : []))

  const menuExports = Object.values(config).filter(isAdminMenu)
  if (menuExports.length > 1) throw new Error('cms.config.ts exports more than one `defineAdminMenu(…)`: the admin has one menu.')
  const menu = menuExports[0] ?? null
  if (menu) checkAdminMenu(menu, entities as any)

  for (const e of entities) {
    if (e.tree && (e.fields[e.tree.parent]!.relation!.to() as CmsEntity).name !== e.name) {
      throw new Error(`tree.parent of "${e.name}" must point at "${e.name}" itself.`)
    }
  }

  for (const e of entities) {
    for (const [what, t] of [['content.path', e.content?.path], ['publish.preview', e.publish?.preview], ['admin.preview', e.admin?.preview]] as const) {
      const problem = pathTemplateProblem(t, locales)
      if (problem) throw new Error(`${what} of "${e.name}" ${problem}.`)
    }
  }

  const schema: Record<string, any> = { cmsMedia, cmsMediaSizes, cmsUsers, cmsTokens, cmsAccessTokens, cmsOauthClients, cmsOauthRequests, cmsOauthCodes, cmsAudit, cmsCollab, cmsRevisions, cmsState, cmsSearch }
  for (const e of entities) schema[e.name] = e.table
  for (const e of entities) if (e.localesTable) schema[`${e.name}_locales`] = e.localesTable
  for (const j of junctions) schema[j.name] = j.table
  const pluginTables = new Map<string, PgTable>()
  for (const p of plugins) {
    for (const t of p.tables) {
      const sql = getTableConfig(t).name
      pluginTables.set(sql, t)
      schema[camel(sql)] = t
    }
  }

  const graph = entities.map((e) => withPlugins(entityGraph(e, locales), e, plugins, pluginOf))
  const reg: CmsRegistry = { entities, byName, junctions, junctionByOwnerField, schema, graph, locales, menu, roles, cmsMedia, cmsUsers, cmsTokens, cmsAccessTokens, cmsOauthClients, cmsOauthRequests, cmsOauthCodes, cmsAudit, cmsCollab, cmsRevisions, cmsState, cmsSearch, cmsMediaSizes, plugins, pluginOf, pluginTables }
  _regCache.set(config, reg)
  return reg
}

/**
 * The editor's arrangement, from what the content is (the developer can say otherwise
 * with `admin.editor`): the layout is the point → `preview`; a text to write → `write`;
 * facts to fill in → `form`.
 *
 * @internal
 */
export function editorLayout(e: CmsEntity): CmsEditorLayout {
  if (e.admin?.editor) return e.admin.editor
  const page = !!(e.publish?.preview ?? e.admin?.preview)
  const types = Object.values(e.fields).filter((f) => !f.meta?.group).map((f) => f.type)
  if (page && (e.singleton || types.includes('blocks'))) return 'preview'
  if (page && types.includes('richtext')) return 'write'
  return 'form'
}

/**
 * The list's look, from what the content is (or `admin.list.layout`).
 *
 * @internal
 */
export function listLayout(e: CmsEntity): CmsListLayout {
  if (e.admin?.list?.layout) return e.admin.list.layout
  if (e.tree) return 'tree'
  const columns = e.admin?.list?.columns ?? Object.keys(e.fields).slice(0, 4)
  // The picture is the content (albums, logos): it leads the list and there is no text body.
  const hasBody = Object.values(e.fields).some((f) => f.type === 'richtext' && !f.meta?.group)
  if (e.fields[columns[0] ?? '']?.type === 'media' && !hasBody) return 'grid'
  if (!e.publish && columns.some((k) => e.fields[k]?.type === 'datetime')) return 'dated'
  return 'table'
}

/**
 * The address an entry is previewed at: the one its design names, or for a global the website shows (on the
 * public content API) and that names none, the home page, where the header and footer show most settings (round 2
 * of user testing, decided by the owner). A global the website never shows (who gets the form's emails) has none.
 *
 * @internal
 */
export function previewTemplate(e: CmsEntity): PathTemplate | null {
  const named = e.publish?.preview ?? e.admin?.preview
  if (named) return named
  return e.singleton && e.content?.public ? '/' : null
}

/** The home page in the graph (src/paths.ts): for a collection that can hold it, its field, its name and its addresses. */
function homeGraph(e: CmsEntity, locales: LocalesDef | null): { key: string; slug: string; addresses: Record<string, string> } | null {
  const key = !e.singleton && e.content?.public ? homeSlugKey(e.content.path, locales) : null
  if (!key) return null
  return { key, slug: HOME_SLUG, addresses: homeAddresses(previewTemplate(e), locales) ?? {} }
}

/** The graph entry with what plugins add to it (their `graph` functions) and the owner, if a plugin brought it. */
function withPlugins<G extends { adminCreate: boolean; notices: any[]; plugin: string | null }>(g: G, e: CmsEntity, plugins: CmsPlugin[], pluginOf: Map<string, string>): G {
  const out = { ...g, plugin: pluginOf.get(e.name) ?? null }
  for (const p of plugins) {
    const ext = p.graph?.(e)
    if (!ext) continue
    if (ext.create === false) out.adminCreate = false
    if (ext.notices?.length) out.notices = [...out.notices, ...ext.notices]
  }
  return out
}

function entityGraph(e: CmsEntity, locales: LocalesDef | null) {
  return {
    name: e.name,
    // Content languages, for entities with localized fields (drives the editor's switcher).
    locales: e.localized?.length && locales ? { default: locales.default, all: locales.locales, labels: locales.labels } : null,
    label: e.label,
    labelSingular: e.labelSingular ?? e.label,
    description: e.description ?? null,
    icon: e.icon ?? (e.singleton ? 'i-lucide-settings-2' : 'i-lucide-folder'),
    titleField: e.titleField,
    // A ready-made kind (pages, redirects, form…) the admin may treat specially.
    preset: (e as any).preset ?? null,
    // Plugins can turn the "New …" button off and add notes under the list (see `graph` of a plugin).
    adminCreate: true,
    notices: [] as { icon?: string; key: string; params?: Record<string, string | number> }[],
    plugin: null as string | null,
    singleton: !!e.singleton,
    // On the public content API (/api/content/…): the editor in the preview loads what the site may show.
    content: !!e.content?.public,
    publish: e.publish,
    // The preview address per language, prefix included ({ cs: '/aktuality/:slug', en: '/en/news/:slug' }).
    previewPaths: prefixedTemplates(previewTemplate(e), locales),
    // The home page (src/paths.ts): which field names it, the name, and its address per filled-in
    // preview template ({ '/home': '/', '/en/home': '/en' }), so the admin shows '/', never '/home'.
    home: homeGraph(e, locales),
    editor: editorLayout(e),
    listLayout: listLayout(e),
    listColumns: e.admin?.list?.columns ?? Object.keys(e.fields).slice(0, 4),
    searchable: e.admin?.list?.searchable ?? [],
    orderField: e.admin?.list?.orderField ?? null,
    // The website's pages open in the priority order (home page, the menu's order, then A–Z).
    priorityOrder: hasPriorityOrder(e),
    // Entries under each other (a page tree): which fields hold the parent and the position.
    tree: e.tree ?? null,
    tabs: e.admin?.tabs ?? null,
    sections: e.admin?.sections ?? null,
    fields: Object.entries(e.fields).map(([key, fld]): CmsAdminField => ({
      key,
      type: fld.type,
      optional: fld.isOptional,
      localized: !!fld.isLocalized,
      required: fld.isRequired,
      unique: fld.isUnique,
      // What a new entry starts with in the admin (select defaults, switches).
      default: fld.default ?? null,
      ui: fld.ui,
      meta: fld.meta,
      relation: fld.relation
        ? { to: (fld.relation.to() as CmsEntity).name, kind: fld.relation.kind, required: !!fld.relation.required }
        : undefined,
    })),
  }
}
