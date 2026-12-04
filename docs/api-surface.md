# The public API

This page lists what tinyzoo promises not to break. Check it before you depend on something, or before you upgrade.

- Since **1.0**, everything on this page follows [semantic versioning](https://semver.org). A breaking change waits for 2.0.
- Anything removed was deprecated for at least one minor release first ([how](../CONTRIBUTING.md#deprecations)).

## Covered

| Frozen surface | Where |
|---|---|
| [The config API](#the-config-api-tinyzoo): `defineEntity`, `f.*`, blocks, presets, seeds, plugins | `tinyzoo`, [`tinyzoo/forms`](#forms-tinyzooforms), [`tinyzoo/analytics`](#analytics-tinyzooanalytics), [`tinyzoo/consent`](#cookie-consent-tinyzooconsent) |
| [The Nuxt layer and its options](#the-nuxt-layer-and-the-cms-options) and [environment variables](#environment-variables) | `tinyzoo/layer`, `tinyzoo/module`, `nuxt.config`, `NUXT_CMS_*` |
| [The content API](#the-content-api-http) (HTTP) and [the client](#the-client-tinyzooclient) | `/api/content/*`, `@tinyzoo/client` |
| **Experimental**, may change in a minor: [`tinyzoo/designs`](#designs-tinyzoodesigns), a Nuxt module that carries several custom sites as designs in one build (an enclosure) | `tinyzoo/designs`; a site's `public` settings in its directory row |
| [The media and logo addresses](#media-and-logo-addresses) stored in content and emails | `/api/cms/_media/raw/<key>`, `/api/cms/_media/img/<id>/<width>.webp`, `/api/cms/_brand/<file>` |
| [The frontend kit](#the-frontend-kit): `<CmsBlocks>`, `<CmsImage>`, `<CmsContent>`, `<CmsNav>`, `<CmsHighlight>`, `<CmsForm>`, `<CmsConsent>`, `useCmsSeo()`, `useCmsSearch()`, `useCmsUiLocale()`, `useCmsEditing()`, `useCmsEditingLabel()`, `useCmsEditingWords()`, `useCmsEditingTry()`, `cmsField()`, `useConsent()` | `Cms*` components and composables of the layer and its plugins |
| [The webhook](#the-webhook) and [the Nitro hooks](#the-nitro-hooks) | `cms:*` |
| [The server helpers for plugins](#server-helpers-for-plugins): `useCms()` and `requireCmsUser(event)` | a plugin's server routes |
| [External sign-in](#external-sign-in): what the host sets with `auth.mode: 'external'` | `event.context.cmsUser` |
| [The CLI](#the-cli) | `tinyzoo <command>` |
| [The admin's extension points](#the-admins-extension-points) | `cms.fields` in `app.config.ts` |

## Not covered

Anything that is not on this page is internal. For example:

- The admin's own components (the other `Cms*` components). [The frontend kit](#the-frontend-kit) lists the ones a website uses.
- The server's other utilities (`audit`, `parseOr422`, `rateLimit`, `clientIp`, `sendCmsMail` and the rest). Only [the two helpers for plugins](#server-helpers-for-plugins) are covered.
- The admin's API (`/api/cms/**`), apart from the three [media and logo addresses](#media-and-logo-addresses) (and the experimental routes of a site's own content types listed with the content API, which may change with the feature).
- Anything marked `@internal`.
- The SQL tables and their column names. tinyzoo migrates them for you, and [upgrading.md](upgrading.md) lists the steps. An entity's `table` object is frozen for reading (see [Types](#types)). tinyzoo's own `cms_*` tables only gain things within 1.x, so a site can skip minor releases ([upgrading](upgrading.md#skipping-minor-versions)).
- The driver under `useCms().db` (today node-postgres, `db.$client`). See [server helpers](#server-helpers-for-plugins).
- The text the CLI prints. Its commands, flags and exit codes are covered.
- How the admin looks.
- Performance, and the numbers listed as [tuning](#numbers-promised-and-numbers-tuned).

These can change in any minor release, and the changeset always says so.

The names themselves will not change: `cms.config.ts`, `NUXT_CMS_*`, `cms_*`, `Cms*` and the `cms` key of `nuxt.config`.

## How it is guarded

Every surface above is written down as a golden file in `test/contracts/`.

- A test fails, with the lines that differ, when the code no longer produces the file.
- `pnpm contracts:update` accepts the change.
- The reviewer reads that diff, and the changeset says whether it breaks sites ([CONTRIBUTING.md](../CONTRIBUTING.md#contracts)).

| Golden file | What it holds |
|---|---|
| `api-tinyzoo.txt`, `api-tinyzoo-forms.txt`, `api-tinyzoo-analytics.txt`, `api-tinyzoo-consent.txt`, `api-tinyzoo-module.txt`, `api-client.txt` | the exported declarations of each entry point (what is `@internal` is listed by name only) |
| `module-options.json` | the options of the `cms` key with their defaults, and the environment variables that follow |
| `nitro-hooks.d.ts` | the Nitro hooks with their argument types, and what tinyzoo adds to nuxt-auth-utils' `User` and `UserSession` |
| `server-helpers.d.ts` | `useCms()` and `requireCmsUser(event)` with their types |
| `cli-usage.txt` | the commands and flags of `tinyzoo` |
| `webhook.json` | the headers and body of a publish webhook |
| `content-routes.txt` | the routes of the content API |
| `layer-config.json` | what `extends: ['tinyzoo/layer']` sets up |
| `openapi.playground.json`, `client-types.playground.ts` | the content API of the playground |
| `frontend-kit.txt` | the props, emits, slots and signatures of the frontend kit |
| `surface.client-types.ts`, `surface.openapi.json`, `surface.admin-graph.json` | the content API, client types and admin graph of `test/contracts/surface/cms.config.ts`, a config that uses every field and option (a role of the site's own, a field with `.access()`, per-language publishing among them) |

`test/unit/surface-types.spec.ts` asserts the inferred `Row`, `Insert` and `Update` types, the role references and the client's types of that same config. A type regression fails `pnpm typecheck`.

`test/unit/api-surface.spec.ts` also checks that this page names every public export, command, flag, route, hook and variable.

## What a minor release may add

A minor release adds things. Code that reads what tinyzoo sends must expect them.

**New keys.** In the content API's answers, the site status (`CmsStatus`), the webhook's body, the hooks' arguments (`CmsChange`, `CmsSitemapEntry`, `CmsErrorReport`), the forms' answers and what `useCms()` returns. Ignore keys you do not know.

**New members of the unions you receive.** For example:

- the change types (`CmsChangeType`, the webhook's `type` and `x-cms-event`);
- a form's `status` (today `new`, `read`, `done`);
- `CmsErrorReport.source` (today `request`, `task`, `webhook`);
- the built-in roles (`CmsRole`, `CmsRoleBase`);
- the field kinds (`FieldKind`);
- the accents (`CmsAccentPreset`);
- rich text's node and mark types ([rich text](#rich-text)).

Handle a value you do not know. A `switch` over one needs a `default`. An exhaustive check (`const unreachable: never = value`) fails to compile on the next minor.

**New routes and parameters that start with `_`.** For example `/api/content/_x` or `?_x=`. That is why such names are tinyzoo's ([names tinyzoo keeps](#names-tinyzoo-keeps)).

**New hooks, CLI commands and flags, `cms` options and variables.**

**New picture widths** for [`/api/cms/_media/img/<id>/<width>.webp`](#media-and-logo-addresses). The list only grows.

**New parts in the webhook's signature header** ([the webhook](#the-webhook)).

## Numbers promised and numbers tuned

Some numbers in these pages are part of the contract. Others are tuning: a minor release may change them, and its changelog says so.

| Promised | Value |
|---|---|
| a list's page size | default 20, at most 100 (`limit`) |
| the website search's `limit` | default 10, 1 to 50 |
| header names | `x-cms-event`, `x-cms-delivery`, `x-cms-signature` (`CMS_WEBHOOK_HEADERS`); `x-api-key` and `Authorization: Bearer` for the content token |
| the webhook's signature scheme | HMAC-SHA256 of `<t>.<raw body>`, hex, in a `v1=` part ([the webhook](#the-webhook)) |
| picture widths | 320, 640, 960, 1280 and 1920 are always there; more may be added |

| Tuning | Today |
|---|---|
| the website search's rate limit | 120 searches a minute per visitor |
| a form's rate limits | 30 attempts and 8 accepted messages per visitor and form, in 10 minutes |
| webhook delivery | up to 3 attempts, after 1 s and 5 s; 5 s to answer |
| the content API's `Cache-Control` | `s-maxage=300` (set your own with `cms.content.cacheControl`) |
| how deep a list pages | the offset stops at 10,000 items |
| the `cms:sitemap` hook | runs at most once a minute |
| the website search's query | the first 100 characters are read |

---

## The config API: `tinyzoo`

Import these in `cms.config.ts` and in code that uses the config's types. Anything exported from `tinyzoo` that is not named here is tagged `@internal` in its source. The server, the admin and the CLI share it through the same entry point.

### Definitions

| Export | What it is |
|---|---|
| `defineEntity(name, def)` | a collection: fields, admin, access, content API, publishing. Returns an `Entity` whose fields are typed end to end |
| `defineSingleton(name, def)` | a global with one record (site settings, a home page) |
| `defineBlock(def)` | one type of block for `f.blocks()`: label, fields, `version` and `upgrade` |
| `defineLocales(def)` | the content languages: default, list, labels, address prefix |
| `defineAdminMenu(menu)` | the admin's menu: the rows beside Home, the groups and their order, what sits behind "Settings", the order of the forms ([the menu](guide/admin.md#the-menu)) |
| `defineRoles(roles)` | the site's own roles, each extending `editor` or `author`: per-collection operations, `publish`, `media` ([roles](guide/roles.md)) |
| `defineModels(models)` | **experimental**, may change in a minor: the content models one build carries (`CmsModelDef`: `config` and the `migrations` folder; `defineModels` returns `CmsModels`), for multi-tenant mode, where each site's directory row names its `model`. Without it, `cms.config.ts` is the one model |
| `customTypeBlocks()` | **experimental**, may change in a minor: the two page blocks that show the entries of a content type the site made for itself (`custom_entries`, a list; `custom_chosen`, entries picked by hand). Spread it into the blocks of `definePages`: `blocks: { hero, ...customTypeBlocks() }`. Blocks are stored in one column, so it needs no migration |
| `customTypeCard()` | **experimental**, may change in a minor: the field of a page block that shows the entries of one content type the site made for itself with a card a person designs. It holds which type, the order and how many at most (`CmsBinding` with `type`, `order`, `limit`); the card is the block's own list of small blocks (`f.blocks()`), each naming the field it shows with `customTypeFieldRef()`. A field of a page block itself, one per block. Without `NUXT_CMS_CUSTOM_TYPES=on` the admin leaves the block out. `customTypeCard({ starter, groups })` (`CustomCardOptions`) tells the admin, in the design's own block names, the card it designs from a type's fields when a person adds the section (`starter`: in order, a block type, what it starts with, `'title'` or kinds, and fixed values, a text by language as `CustomCardValue`; `CustomCardStep`) and the groups it offers when adding to the card (`groups`: a block type, its name and icon, its values, and the values of a block added after the first; `CustomCardGroup`). `heading` names the section block's own plain text field (not a setting, not a link) that takes the type's name when the section is added from the type in the admin's *Your content*. A step or group naming a block the card's list does not have, or a field that block does not have, and a `heading` that is no plain text field of the block, do not load |
| `customTypeFieldRef({ takes })` | **experimental**, may change in a minor: the field of a small block of a card that names the field of the bound type it shows. Stored as a text: the field's key, `slug` for the entry's own page, empty for none. `takes` lists the kinds it shows (`CustomFieldKind`): the admin offers only the type's fields of those kinds, and the server refuses a new reference to a field the type does not have or whose kind it does not take, with the path; a reference stored before the type changed is kept, so the page stays saveable. A field of a block inside a block that holds `customTypeCard()`, or of a block of a list inside one of those; anywhere else the config does not load. When the type editor says where a field or a type is used, and which blocks name something the site does not have, it counts these references too. `customTypeFieldRef({ takes, own, only })` (`CustomFieldRefOptions`) also names the block's own text, offered as *Own text* when no field is named, and per kind the block's fields that matter only for that kind (a text after a number, the form of a date): the admin shows them only then |
| `customFieldKind(field)` | **experimental**, may change in a minor: the kind of a field of a site's own type as a block sees it (`CustomFieldKind`: `text`, `longText`, `richText`, `number`, `date`, `choice`, `yesNo`, `picture`, `gallery`, `file`, `link`, `email`, `color`, `relation`, and `page` for the entry's own page), or null. It reads `type`, `long` and `format` (`CustomFieldShape`), so it takes a field of the model or one field of `GET /api/content/_types`, which also gives each field its `kind`. `CUSTOM_FIELD_KINDS` lists the kinds, `CUSTOM_PAGE_FIELD` is the key of the entry's own page (`slug`) |
| `definePages(opts)` | the ready-made pages collection (blocks, SEO, preview, optionally a tree) |
| `defineNavigation(opts)` | site menus as one global (`/api/content/_global/navigation`) |
| `defineRedirects(opts)` | the redirects collection |
| `seo(opts)` | `metaTitle`, `metaDescription` and `ogImage` fields to spread into an entity |
| `linkBlock()` | the block of one menu link (`defineNavigation` uses it) |
| `defineSeed(run)` | the site's demo content, for `tinyzoo seed` ([seeding](guide/seeding.md)) |
| `defineCmsPlugin(def)` | a plugin: collections, tables, admin pages, server routes, app plugins, home widgets, editor panels, hooks, upgrade steps ([plugins](plugins.md)) |
| `pluginFile(base, relative)` | the absolute path of a file next to a plugin's module, for its `serverHandlers` and `adminPages` |

A config exports its entities, globals, `locales`, `roles`, the pages, navigation and redirects presets, and `plugins`. The module finds them by what they are.

### Fields: `f`

`f` is the closed catalogue of field types. Each factory returns a `FieldDescriptor`. Row, Insert and Update types are inferred from them.

| Factory | Options | Row type |
|---|---|---|
| `f.text(o)` | `required`, `format: 'email' \| 'url' \| 'path' \| 'link'`, `multiline`, `max` | `string` |
| `f.slug(o)` | `from` (the field it follows), `unique` | `string` |
| `f.number(o)` | `int` (default true; `false` is a decimal), `min`, `max` | `number`, or `string` for a decimal (see below) |
| `f.boolean(o)` | `default`, `mustBeTrue`, `needsPrevious`, `confirmOff` | `boolean` |
| `f.datetime(o)` | `default: 'now'`, `allDay` | `Date` (a `Date` or an ISO string on insert) |
| `f.select(o)` | `options` (a tuple), `default`, `labels`, `icons`, `optionsBy` (`{ field, options }`: what the admin offers by another choice of the form), `swatches` (hex colours per option), `segments` (two to four options drawn as one row of segments) | the union of the options |
| `f.richtext()` | | `RichTextDoc` |
| `f.blocks(blocks, { max })` | an object of `defineBlock()`s; `max`: at most this many blocks (the server refuses more, the admin offers no "add" once full) | `BlocksValue` (typed, discriminated by `type`) |
| `f.list(o)` | `fields`, `max`, `itemLabel`, `itemType`, `version`, `upgrade` | `CmsListValue` (items with a stable `id`) |
| `f.group(o)` | `fields` | an object of the group's fields |
| `f.media(o)` | `accept` | `<key>Id: string` (a picture from the media library) |
| `f.file(o)` | `accept` (default `application/pdf`) | `<key>Id: string` |
| `f.gallery(o)` | `accept`, `max` | `CmsGalleryValue` |
| `f.color(o)` | `required` | `string` (`#rrggbb`) |
| `f.relation(o)` | `to` (a function returning the entity), `kind: 'many-to-one' \| 'one-to-many' \| 'many-to-many'`, `required`, `onDelete`, `inverseOf`, `through` | `<key>Id: string` for many-to-one; none for the other two |

**Decimals.** With `int: false` the column is `numeric`, so a select and the content API give a string such as `"19.99"`. An `Insert` or `Update` takes `number \| string`. Read the value with `Number(row.price)`.

Every `FieldDescriptor` has these methods. Each returns a descriptor of the same kind, except where the type changes:

| Method | Effect |
|---|---|
| `.optional()` | nullable in the database and the API, omittable on insert |
| `.unique()` | a unique index |
| `.localized()` | one value per content language (text, slug, rich text, blocks, group; needs `defineLocales`) |
| `.withDefault(value)` | a default, omittable on insert |
| `.label(text)`, `.help(text)` | the admin's label and help, a string or one per admin language (`LocalizedText`) |
| `.position('main' \| 'sidebar')` | where the writing editor puts it |
| `.icon(name)` | the icon of the control (any Iconify name) |
| `.group(label)` | a named, collapsible group in the editor |
| `.setting()` | a setting of its block, not its content: the admin's form of a block shows it after the content, under "Layout" |
| `.access({ read, edit })` | which roles read and which edit the field in the admin (`CmsFieldAccess`; role references from `defineRoles` or built-in names) |

A plugin or admin code may read these properties: `type`, `isRequired`, `isUnique`, `isOptional`, `isLocalized`, `default`, `ui`, `meta`, `relation`, `blocks`, `fields`.

The column description (`spec`, `dbDefault`) and `zod()` are internal.

### What an entity takes

`defineEntity(name, def)` with `def` an `EntityDef`:

| Option | What it does |
|---|---|
| `label`, `labelSingular`, `description`, `icon` | how the admin names it |
| `titleField` | the field that names an entry |
| `fields` | the `f.*` fields |
| `live` | every write is live at once (redirects) |
| `admin.list` | `columns`, `searchable`, `orderField` (arranged by dragging), `layout` (`CmsListLayout`) |
| `admin.editor` | `'write' \| 'form' \| 'preview'` (`CmsEditorLayout`) |
| `admin.preview`, `admin.tabs`, `admin.sections` | the preview address of a global, form tabs, form sections (`CmsFormSection`) |
| `access` | row-level rules per `read`, `create`, `update`, `delete`: a function of `{ user, table }` returning a drizzle condition; `user` is a `CmsAccessUser` |
| `content` | the public content API (`ContentConfig`): `public`, `published`, `slug`, `path`, `populate`, `hidden`, `search` |
| `publish` | the workflow (`PublishConfig`): `field`, `publishedValue`, `draftValue`, `dateField`, `schedule`, `preview`, `perLocale` (each language published on its own) |
| `tree` | entries under each other: `parent`, `order`, `maxDepth` (`TreeConfig`) |

`definePages`, `defineNavigation` and `defineRedirects` take `name`, `label`, `localized` and the like, as listed in their declarations (`api-tinyzoo.txt`).

### Names tinyzoo keeps

`defineEntity`, `defineSingleton` and `defineCmsPlugin` stop with an error on each of these.

**Field names** start with a letter, then letters, digits and `_`. Names that start with `_` are tinyzoo's: for future query parameters, keys on items and columns.

- Every entity: `id`, `createdAt`, `updatedAt`, `createdBy`, `updatedBy`, `parentId`, `locale`, `locales`, `path`, `paths`, `breadcrumbs` and `preview`.
- A public collection, also: `page`, `limit`, `sort`, `dir` and `q`. They are parameters of the list. A global has no list, so its fields may use these names.
- A translated field of an entity with `publish.perLocale`, also: `published`, `publishedAt` and `firstLiveAt`.

**Entity names** start with a letter, then letters, digits and `_`. These are taken: `media`, `graph`, `login`, `setup`, `forgot`, `reset`, `invite`, `team`, `account`, `p`, `email`, `privacy`, and any name that starts with `cms`, in any case (`cmsPage`, `CmsPage`).

**A plugin** names its entities like itself, or `<plugin>_…` ([plugins](plugins.md#entities)). A route it serves on the content API (`contentPath`) starts with `_<plugin>`. The forms plugin's `_form` is the one exception.

**The client.** The client's own methods never collide with a collection's name; see [the client](#the-client-tinyzooclient).

### Query helpers

`alias`, `and`, `asc`, `desc`, `eq`, `gt`, `gte`, `ilike`, `inArray`, `isNotNull`, `isNull`, `lt`, `lte`, `ne`, `not`, `notInArray`, `or` and `sql` are drizzle's own. They are re-exported for access rules and plugin routes.

**Drizzle's types follow drizzle-orm.** The names above and what they do are frozen. Their TypeScript types come from `drizzle-orm`, which is still 0.x. The same goes for the columns of an entity's [`table`](#types) and the `db` of [`useCms()`](#server-helpers-for-plugins). When tinyzoo moves to a new drizzle major (while drizzle is 0.x, a new minor), its changelog says so, with an **Upgrade** section for the code that has to change.

### Types

| Group | Exports |
|---|---|
| Data shapes | `Row`, `Insert`, `Update` (of an entity), `Entity`, `EntityDef`, `ContentConfig`, `PublishConfig`, `TreeConfig`, `CmsEditorLayout`, `CmsListLayout`, `CmsFormSection` |
| Fields | `FieldDescriptor`, `AnyFieldDescriptor`, `FieldKind`, `FieldUi`, `Nullable`, `Defaulted`, `OnDelete`, `RelationKind`, `RelationSpec` |
| Values | `RichTextDoc`, `CmsBlock`, `BlockDef`, `BlockValue`, `BlocksValue`, `GroupValue`, `CmsListValue`, `CmsGalleryValue`, `CmsBinding` (what `customTypeBlocks()`'s blocks store in `source`, and `customTypeCard()` in its field), `CustomFieldKind`, `CustomFieldShape` (experimental: the kinds of `customFieldKind`), `CustomCardOptions`, `CustomCardStep`, `CustomCardGroup`, `CustomCardValue`, `CustomFieldRefOptions` (experimental: the options of `customTypeCard()` and `customTypeFieldRef()`) |
| Languages and text | `LocalesDef`, `LocalizedText`, `PathTemplate` |
| The admin's menu | `CmsAdminMenuInput` (what `defineAdminMenu` takes), `CmsAdminMenuDef` (what it returns), `CmsAdminMenuItem` (one row), `CmsAdminMenuBuiltin` (`'@forms'`, `'@media'`, `'@team'`, `'@privacy'`, `'@about'`) |
| Users and roles | `CmsAccessUser` (what an `access` rule is given: `id`, `email`, `name`, `role`, `base`, `locale`, and what an external sign-in adds as `unknown`), `CmsRole` (`'admin' \| 'editor' \| 'author'`), `CmsRoleBase`, `CmsRoleDef`, `CmsRoleRef`, `CmsRoleInput`, `CmsRoles`, `CmsEntityOp`, `CmsMediaAccess`, `CmsFieldAccess` |
| Seeds | `SeedDefinition`, `SeedContext`, `SeedEntry`, `SeedInsert`, `SeedWriteOptions`, `SeedGlobalOptions`, `SeedUploadOptions`, `SeedLink`, `SeedLinkOptions`, `SeedRich`, `SeedRichNode` |
| Plugins | `CmsPlugin`, `CmsPluginDef`, `CmsPluginHandler`, `CmsPluginAdminPage`, `CmsPluginNavItem`, `CmsPluginAppPlugin`, `CmsDashboardWidget`, `CmsEntityPanel`, `CmsPluginHooks`, `CmsPluginUpgradeStep`, `CmsFieldRenderer`, `CmsGraphExtension`, `CmsRetentionContext`, `CmsHttpMethod`, `CmsRouteAccess`, `CmsEntity`, `CmsRegistry`, `UpgradeStep`, `UpgradeContext`, `SqlRunner`, `StepOutcome` |
| Hooks and webhooks | `CmsChange`, `CmsChangeType`, `CmsSitemapEntry`, `CmsErrorReport`, `CmsWebhookPayload`, `CMS_WEBHOOK_HEADERS` |
| Site status | `CmsStatus`, `CmsStatusCollection`, `CmsStatusAnalytics`, `CmsStatusBrand`, `CmsStatusMemory`, `CmsStatusHost` (the answer of `/api/health/status`); `host` (`{ id, design, build?, sites }`) is present in multi-tenant mode only, where `instance` is the shared app's process |
| Admin extension points | `CmsAdminField`, `CmsFieldEditProps`, `CmsFieldCellProps` |
| Admin branding (`cms.admin`) | `CmsAccent` (a built-in accent or a hex), `CmsAccentPreset` (`'mono' \| 'indigo' \| 'blue' \| 'violet' \| 'emerald'`), `CmsAdminLogo` (`full`, `mark`, `fullDark`, `markDark`) |
| Frontend kit | `CmsImageProps`, `CmsImageMedia`, `CmsBlocksProps`, `CmsBlockProps`, `CmsContentProps`, `CmsContentNode`, `CmsNavProps`, `CmsNavLink`, `CmsHighlightProps`, `CmsFormProps`, `CmsConsentProps`, `CmsConsentChoice`, `CmsConsentApi`, `CmsConsentTexts`, `CmsConsentCategory`, `CmsConsentService`, `CmsReadonlyRef`, `CmsSearchItem`, `CmsSearchResult` |

**`Entity` or `CmsEntity`?** They are two views of the same thing.

- `Entity<F>` is what `defineEntity`, `defineSingleton`, `defineForm` and the presets return, typed from its fields. Write this one in a site's code. The guides use it.
- `CmsEntity` is the same entity with its fields erased. It is what a plugin's hooks and routes receive, and what the registry lists. It appears only in the plugin documentation.

An `Entity` is assignable to a `CmsEntity`, not the other way round.

`CmsEntity` and `CmsRegistry` are what a plugin's hooks receive:

- the erased entity: its name, fields, `table`, `content`, `publish` and so on;
- the registry: `entities`, `byName`, `locales`, `plugins` and `pluginOf`.

**`table` is frozen for reading.** Access rules (`{ user, table }`), `content.published` and plugin queries use it. What is promised:

- one column per field, under the field's key in the config; a relation's column is `<field>Id`;
- tinyzoo's own columns `id`, `createdAt`, `updatedAt`, `createdBy` and `updatedBy`.

Use these with the [query helpers](#query-helpers) to read. What is not promised: the SQL names of the tables and columns, the translations' table, and writing to the table yourself. tinyzoo migrates those with an upgrade step.

The columns are drizzle's `PgColumn`s. Their names are frozen; their TypeScript types come from `drizzle-orm` and follow it ([query helpers](#query-helpers)).

`insertSchema` and `updateSchema` (zod) and the other generated pieces are internal. They follow zod's own versions.

---

## Forms: `tinyzoo/forms`

The forms plugin ([plugins](plugins.md#forms)).

| Export | What it is |
|---|---|
| `formsPlugin()` | the plugin to register: `export const plugins = [formsPlugin()]` |
| `defineForm(name, opts)` | a website form and its messages as a collection (`FormOptions`). It returns `Entity<F & { status: FormStatusField }>`, so `Row<typeof ContactForm>` has the form's typed fields and the state `status` (`'new' \| 'read' \| 'done'`) |
| `defineFormSettings(opts)` | the global that holds the recipients of the notifications |
| `FormOptions` | the options of `defineForm`: `label`, `fields`, `submitLabel`, `successMessage`, `notify`, `retentionDays`, `access` |
| `FormStatusField` | the type of the `status` field every form gets |

The plugin also brings:

- `<CmsForm name="…" />` ([the frontend kit](#the-frontend-kit)), with the props `name` and `locale`, the event `sent` and the slot `success`;
- `GET` / `POST /api/content/_form/:name`.

## Designs: `tinyzoo/designs`

**Experimental**, may change in a minor ([enclosures plan](enclosures-plan.md)). A Nuxt module (`modules: ['tinyzoo/designs']`) that builds several custom sites, each a design, into one app, so one process serves them in multi-tenant mode. Not part of the frozen surface; it has no golden file. A site's directory row may carry `public`, a plain object with the site's own `runtimeConfig.public` values, and `<CmsBlocks>` reads an optional `tinyzoo:blocks-design` provided name prefix.

## Analytics: `tinyzoo/analytics`

The analytics plugin ([analytics](analytics.md)).

| Export | What it is |
|---|---|
| `analyticsPlugin(options)` | the plugin to register: `export const plugins = [analyticsPlugin()]` |
| `AnalyticsOptions` | its options: `mode`, `keepRawDays`, `access`, `respectDoNotTrack`, `excludePaths`, `countryHeaders`, `geoipFile`, `timeZone` |
| `AnalyticsMode` | `'cookieless'`, `'consent'` or `'strict'` ([cookie banner](analytics.md#cookie-banner)) |
| `dailyRollups(db, from, to, dimensions?)` | the daily totals of a range of days, as `DailyRollup` rows (`day`, `dimension`, `value`, `visitors`, `visits`, `pageviews`, `bounces`, `engagedMs`). Nothing in them identifies a visitor |
| `DailyRollup` | one of those rows |
| `AnalyticsRollups`, `AnalyticsRollupDay`, `AnalyticsRollupItem` | the answer of `GET /api/content/_analytics/rollups`, the daily totals for a fleet monitor: format `tinyzoo-analytics-rollups`, version 1, frozen like the status ([analytics](analytics.md#for-a-fleet-monitor)) |
| `AnalyticsLive`, `AnalyticsLiveTotals`, `AnalyticsLiveHour` | the answer of `GET /api/content/_analytics/live`, today's visits so far for a fleet monitor: format `tinyzoo-analytics-live`, version 1, frozen like the status ([analytics](analytics.md#today-so-far)) |

The plugin also brings `POST /api/content/_analytics/e`, where the website's pages send their visits, `GET /api/content/_analytics/rollups`, where a fleet monitor reads the daily totals with the status token, and `GET /api/content/_analytics/live`, where it reads today's visits so far with the same token. Its tables (`analytics_events`, `analytics_daily`) are exported for the server's own code, but their columns are not frozen: a minor release may change them, with a migration.

## Cookie consent: `tinyzoo/consent`

The consent plugin ([consent](consent.md)).

| Export | What it is |
|---|---|
| `consentPlugin(options)` | the plugin to register: `export const plugins = [consentPlugin()]` |
| `ConsentOptions` | its options: `categories`, `services`, `cookieDays`, `keepLogDays`, `localized`, `access` |
| `ConsentCategoryDef` | a category of the site's own: `key`, `label`, `description` |
| `ConsentServiceDef` | a service behind a category, in `services`: `name`, `provider`, `purpose`, `cookies`, `duration`, `privacyUrl` |

The plugin also brings:

- `<CmsConsent />` and `useConsent()` ([the frontend kit](#the-frontend-kit));
- `GET /api/content/_consent/config` and `POST /api/content/_consent/choice`;
- the cookie `tz_consent` ([consent](consent.md#the-cookie)). Read the choice with `useConsent()`: the cookie's value starts with a format number of its own, and a minor release may add a new format.

Its table `consent_log` is exported for the server's own code; its columns are not frozen.

## The Nuxt layer and the `cms` options

| Entry | What it is |
|---|---|
| `tinyzoo/layer` | the Nuxt layer: `extends: ['tinyzoo/layer']` brings `/admin`, the `Cms*` components (registered globally), the server and its module |
| `tinyzoo/module` | the module (build-time wiring), registered by the layer; its options are the `cms` key of `nuxt.config` (`CmsModuleOptions`) |

`layer-config.json` lists what the layer sets: the admin's stylesheet, WebSocket support, the 14-day session (`runtimeConfig.session.maxAge`) and the admin's fonts.

### `cms` in `nuxt.config.ts`

Every option reaches the runtime config as `cms.<option>`. Every runtime value can be set from the environment without a rebuild: `cms.storage.s3.bucket` is `NUXT_CMS_STORAGE_S3_BUCKET`. The defaults are in `module-options.json`.

| Option | Env | What it is |
|---|---|---|
| `config` | | path of the config, relative to the site (`cms.config.ts`; build time) |
| `migrations.dir`, `migrations.onStart` | `NUXT_CMS_MIGRATIONS_ON_START` | the migrations bundled into the build; apply them when the server starts |
| `redirectHosts` | `NUXT_CMS_REDIRECT_HOSTS` | host names the site used to be reached at: a page asked for on one of them is redirected (301) to `publicUrl`; the API still answers there |
| `publicUrl` | `NUXT_CMS_PUBLIC_URL` | the public address of the site (links and the logo in emails, the sitemap, and the OpenAPI server address unless `content.publicUrl` says otherwise) |
| `auth.mode`, `auth.trustedProxies`, `auth.ipHeader` | `NUXT_CMS_AUTH_MODE`, `NUXT_CMS_AUTH_TRUSTED_PROXIES`, `NUXT_CMS_AUTH_IP_HEADER` | `builtin` or `external` sign-in; proxies in front of the app; the client-IP header |
| | `NUXT_CMS_AUTH_SETUP_TOKEN` | the code first-run setup asks for. It is an environment variable only, on purpose: it is a secret, and an option would write it into the build and into `nuxt.config.ts`, which is committed |
| `auth.account.issuer`, `auth.account.clientId`, `auth.account.clientSecret` | `NUXT_CMS_AUTH_ACCOUNT_ISSUER`, `NUXT_CMS_AUTH_ACCOUNT_CLIENT_ID`, `NUXT_CMS_AUTH_ACCOUNT_CLIENT_SECRET` | experimental, may change in a minor: sign-in with the tinyzoo account next to the password ([guide](guide/admin.md#signing-in-with-the-tinyzoo-account-experimental)). The account service's address and the client id and secret it gave this site; on only when all three are set. Set the secret in the environment |
| `mail.transport`, `mail.from` (a bare address shows the site's name as the sender; a name of its own stays), `mail.smtp.*`, `mail.file.dir` | `NUXT_CMS_MAIL_TRANSPORT`, `NUXT_CMS_MAIL_FROM`, `NUXT_CMS_MAIL_SMTP_HOST`, `NUXT_CMS_MAIL_SMTP_PORT`, `NUXT_CMS_MAIL_SMTP_SECURE`, `NUXT_CMS_MAIL_SMTP_USER`, `NUXT_CMS_MAIL_SMTP_PASS`, `NUXT_CMS_MAIL_FILE_DIR` | `log`, `file` or `smtp` |
| `storage.driver`, `storage.local.dir`, `storage.local.publicBase` | `NUXT_CMS_STORAGE_DRIVER`, `NUXT_CMS_STORAGE_LOCAL_DIR`, `NUXT_CMS_STORAGE_LOCAL_PUBLIC_BASE` | `local`, `s3` or `r2`; the local upload folder |
| `storage.s3.endpoint`, `.region`, `.bucket`, `.accessKeyId`, `.secretAccessKey`, `.publicBaseUrl`, `.delivery`, `.prefix` | `NUXT_CMS_STORAGE_S3_ENDPOINT`, `NUXT_CMS_STORAGE_S3_REGION`, `NUXT_CMS_STORAGE_S3_BUCKET`, `NUXT_CMS_STORAGE_S3_ACCESS_KEY_ID`, `NUXT_CMS_STORAGE_S3_SECRET_ACCESS_KEY`, `NUXT_CMS_STORAGE_S3_PUBLIC_BASE_URL`, `NUXT_CMS_STORAGE_S3_DELIVERY`, `NUXT_CMS_STORAGE_S3_PREFIX` | the S3-compatible store; `delivery` is `public`, `proxy` or `redirect`; `prefix` is the site's own place in a shared bucket (objects are `<prefix>/<key>`; the keys in the database do not change) |
| `storage.maxSizeMb`, `storage.maxBytes`, `storage.maxBytesPerUser`, `storage.uploadRatePerMin` | `NUXT_CMS_STORAGE_MAX_SIZE_MB`, `NUXT_CMS_STORAGE_MAX_BYTES`, `NUXT_CMS_STORAGE_MAX_BYTES_PER_USER`, `NUXT_CMS_STORAGE_UPLOAD_RATE_PER_MIN` | upload limits: the largest file, how much the whole site may store (0 = no limit; sizes of the media files, not their smaller copies), a quota per person, uploads per minute |
| `redis.url`, `redis.prefix` | `NUXT_CMS_REDIS_URL`, `NUXT_CMS_REDIS_PREFIX` | state shared by several instances (`REDIS_URL` too) |
| `pageCache` | `NUXT_CMS_PAGE_CACHE` | **experimental**: the page cache of a shared app ([the plan](enclosures-plan.md), 10.19). Unset: pages that anonymous visitors ask for are kept for a few seconds per site in a shared app, and not kept for a site alone. `false` or `off`: no site keeps any, whatever its row says. `true` or `on`: a site alone keeps them too. A site's own row of the site directory may carry `config.pageCache`: `false` takes that site out, `{ "maxAge": <seconds> }` sets how long it keeps a page fresh. `tinyzoo host add-site` carries it from the site's `NUXT_CMS_PAGE_CACHE`. Every page answer then says `x-tinyzoo-cache: hit`, `miss` or `bypass` (a `304` carries none) |
| `pageCacheMaxAge` | `NUXT_CMS_PAGE_CACHE_MAX_AGE` | how many seconds a kept page is served as fresh (10); then one render refreshes it while visitors still get the kept page. A site's row may set its own |
| `pageCacheMb`, `pageCacheSiteMb` | `NUXT_CMS_PAGE_CACHE_MB`, `NUXT_CMS_PAGE_CACHE_SITE_MB` | the memory the page cache may use in MB: for the whole process (64) and for one site (16). The least recently used pages go first; a page is dropped after ten minutes whatever its use |
| `scheduler.cron` | | how often scheduled entries are checked, as a cron expression. Build time (see below) |
| `retention.cron` | | when the daily retention task runs, as a cron expression (default `17 3 * * *`). Build time (see below) |
| `retention.auditDays` | `NUXT_CMS_RETENTION_AUDIT_DAYS` | how long audit entries are kept |
| `revisions.keep` | `NUXT_CMS_REVISIONS_KEEP` | versions kept per entry and language (0 = off) |
| `webhooks.urls`, `webhooks.secret` | `NUXT_CMS_WEBHOOKS_URLS`, `NUXT_CMS_WEBHOOKS_SECRET` | [the webhook](#the-webhook) |
| `sitemap.paths` | `NUXT_CMS_SITEMAP_PATHS` | addresses that are not entries but belong in `/sitemap.xml` |
| `forms.notifyTo`, `forms.turnstileSecret`, `forms.turnstileSiteKey` | `NUXT_CMS_FORMS_NOTIFY_TO`, `NUXT_CMS_FORMS_TURNSTILE_SECRET`, `NUXT_PUBLIC_CMS_TURNSTILE_SITE_KEY` | the forms plugin's recipients and Turnstile. `notifyTo` is an address or a list, and the variable is one comma-separated string |
| `demo.email`, `demo.password` | `NUXT_PUBLIC_CMS_DEMO_EMAIL`, `NUXT_PUBLIC_CMS_DEMO_PASSWORD` | a public demo admin |
| `status.token` | `NUXT_CMS_STATUS_TOKEN` | turns on `/api/health/status` and is the token it asks for |
| `mcp.enabled` (or `mcp: false`) | `NUXT_CMS_MCP_ENABLED` | the MCP server at `/api/mcp` and the access tokens (on by default) |
| `images.static` | | copies of the pictures in `public/` made at build, and tinyzoo's provider as `@nuxt/image`'s default (on by default; [Pictures in public/](guide/media.md#pictures-in-public-for-nuxtimage)). Build time |
| `content.token`, `content.cacheControl`, `content.publicUrl`, `content.docs` | `NUXT_CMS_CONTENT_TOKEN`, `NUXT_CMS_CONTENT_CACHE_CONTROL`, `NUXT_CMS_CONTENT_PUBLIC_URL`, `NUXT_CMS_CONTENT_DOCS` | the content API: a token, the cache header, the OpenAPI server address (`publicUrl` when empty), the interactive reference |

**Build-time options.** `scheduler.cron`, `retention.cron` and `images.static` are written into the build. They have no `NUXT_CMS_*` variable, and a change needs a rebuild.

## Environment variables

The `NUXT_CMS_*` and `NUXT_PUBLIC_CMS_*` variables above, and:

| Variable | What it is |
|---|---|
| `DATABASE_URL` | the Postgres connection (`NUXT_CMS_DATABASE_URL` wins). The server does not start without one |
| `NUXT_APP_SECRET` | Nuxt's app secret, at least 32 characters. The sign-in cookie is sealed with a key derived from it (see below) |
| `REDIS_URL` | Redis, when `NUXT_CMS_REDIS_URL` is not set |
| `NUXT_SITE_URL`, `NUXT_SITE_INDEXABLE` | Nuxt SEO's site configuration (the sitemap's address; keeping a copy out of search engines: `noindex` on its pages, their Markdown copies and `/llms.txt`) |
| `NUXT_SESSION_MAX_AGE` | the admin session's lifetime in seconds (default 14 days) |
| `CMS_ALLOW_REQUEST_ORIGIN` | `1` lets the admin write links in emails (invites, password resets) from the address of the request. It applies when `cms.publicUrl` is not set, in production too (see below) |
| `TINYZOO_DEPRECATIONS` | `1` prints deprecation warnings under `NODE_ENV=test`, `0` silences them |
| `TINYZOO_PG_DUMP`, `TINYZOO_PG_RESTORE`, `TINYZOO_PSQL` | the `pg_dump`, `pg_restore` and `psql` that `tinyzoo backup` and `restore` run |
| `SEED_URL`, `SEED_EMAIL`, `SEED_PASSWORD`, `SEED_NAME`, `SEED_SETUP_CODE` | the defaults of `tinyzoo seed`'s flags |
| `NUXT_CMS_CUSTOM_TYPES` | **experimental**, in multi-tenant mode or for a single-site app: `on` lets each site make content types of its own in the admin, each a table in the site's own database. In a single-site app the one site's requests are then counted, so a change of structure gives the site fresh memory while the requests under way finish with the old one; its limits are the defaults. A multi-tenant site's directory row may switch them off for that site or set its limits: `config.customTypes` with `enabled` (`false` switches them off), `types`, `fields`, `options` (whole numbers from 0 to 200; the defaults are 12, 30 and 30; removed types and fields do not count, and an administrator deletes them for good by hand). Read from the environment, not at build time. Without it nothing of the feature runs. Not part of what 1.0 freezes: it may change with the feature |
| `NUXT_CMS_MODEL_FILE` | **experimental**, a single-site app with `NUXT_CMS_CUSTOM_TYPES=on`: what the server does at start with the app's own `cms.model.json`, which the build carries when the file is beside `cms.config.ts`. Unset: it registers the file, so a change of structure that takes away what the app's code reads is refused. `follow`: it first adds to the database what the file has and the database lacks, and never removes or changes anything. `off`: it ignores the file. A file that cannot be read is logged and ignored; nothing here stops the server. In multi-tenant mode a build's own model file is ignored. Not part of what 1.0 freezes: it may change with the feature |
| `NUXT_CMS_BUILDER` | **experimental**: `on` lets an editor select, move, duplicate, delete and add a page's blocks in the preview beside the form. Read from the environment, not at build time. Without it nothing of it runs. In the preview with it on, `<CmsBlocks>` marks each block's root element (each of them, for a component with several) with `data-cms-block`, `data-cms-block-type` and `data-cms-block-list`, and never outside the preview; the blocks inside a block's lists too, so the editor goes down level by level. A block whose component draws no element gets a placeholder with its name there, marked the same way, so it can be selected. `useCmsEditing()` says when it is on, `useCmsEditingLabel()` gives a block type's name in the admin's language, `useCmsEditingWords()` the five words of a card's placeholders, `useCmsEditingTry()` the field the admin's panel tries on a block of a card's design, which a site's card draws in every card until the try ends. A plain text of a block is typed right in the page: the page finds the element that shows it by comparing its text with the block's values, and a click on a rich text or a picture so found brings that field into view in the panel. An element bound with `cmsField()` gets `data-cms-field` (and `data-cms-item`) there, only then, and the mark wins over what the page finds; `cmsField('off')` keeps an element and all inside it out. In the preview with it on, the page also keeps what it loads through the content API in the browser and asks it with `?preview`, so an entry of a collection or a global's values that a block shows is found and can be edited beside the page; the entry's editor is the admin's own page at `?embed=builder`, which may then be framed by the admin's own origin. A plain text of such an entry is typed in the page, and a value that is no plain text (a number, a date, a choice, a rich text, several values one element shows together) is changed in a box the admin draws over the preview with the field's own control; these changes wait in the page's editor and its one save stores them through the entries' own update routes. Not part of what 1.0 freezes: it may change with the feature |
| `NUXT_CMS_MODEL_CODE` | **experimental**, with `NUXT_CMS_MODEL_FILE`: the name the app's own model file is registered under (default `app`; 1 to 40 characters of `a-z`, `0-9` and `-`). Not part of what 1.0 freezes: it may change with the feature |

Not part of the surface: the test-only `CMS_TEST_*` variables.

### Details

**`NUXT_APP_SECRET`**

- The server does not start without it, nor with the example value of the starter's `.env.example`.
- `NUXT_SESSION_PASSWORD` is not read (removed in 0.6). When only it is set, the message says to rename it.

**`CMS_ALLOW_REQUEST_ORIGIN`**

- Keep it out of any site that has a public address. The request's `Host` is chosen by whoever makes it, so a forged one would put an attacker's domain in a reset link.
- It is read when the link is written, not at build time.
- It stays an environment variable under this name, on purpose. It is an escape hatch for a deploy without a public address, such as an internal tool behind a trusted proxy. It is not a setting, so it is not a `cms` option and not a `NUXT_CMS_*` variable, which would suggest a normal choice.

---

## The content API (HTTP)

The content API is public and read-only. It is the only HTTP API a site's frontend is promised ([guide](guide/content-api.md)). Its OpenAPI document is `/api/openapi.json`, and the routes are in `content-routes.txt`.

| Route | What it returns |
|---|---|
| `GET /api/content/:entity` | the published items of a collection: `{ items, total, page, limit }`. Query: `page`, `limit` (at most 100), `sort`, `dir` (`asc` \| `desc`), `q` (title search), `locale`, `<field>=` (exact), `<dateField>.from=` and `.to=` |
| `GET /api/content/:entity/:slug` | one published item by slug (or id): `{ item }`; `404` for a draft. In a page tree the address, from the top down |
| `GET /api/content/_tree/:entity` | a page tree's published pages, nested, for navigation: `{ items }` |
| `GET /api/content/_global/:name` | a global: `{ item }` (`null` before its first save) |
| `GET /api/content/_search` | the website search: `?q=`, `?locale=`, `?limit=` (1 to 50), `?entity=a,b` |
| `GET /api/content/_sitemap` | the site's public addresses as `{ entries }` (`CmsSitemapEntry`) |
| `GET /api/content/_types` | **experimental**, like `/api/health/sites`: the content types a site made for itself (custom types, with `NUXT_CMS_CUSTOM_TYPES=on`) as `{ types }`: each with its labels, address, order and visible fields (type, the `kind` a block sees it as, label, choices). `{ types: [] }` for every other site. Not part of what 1.0 freezes: it may change with the feature |
| `GET`, `POST /api/content/_form/:name` | a website form's definition and its submission (`tinyzoo/forms`) |
| `POST /api/content/_analytics/e` | a page view, or the time one was looked at, from the website's pages (`tinyzoo/analytics`). Always `202` with no body |
| `GET /api/content/_analytics/rollups` | the daily totals of `?from=` to `?to=` (at most 400 days) for a tool that watches many sites (`AnalyticsRollups`, `tinyzoo/analytics`). Guarded like `/api/health/status`: `404` until `cms.status.token` is set, then that token. See [analytics](analytics.md#for-a-fleet-monitor) |
| `GET /api/content/_analytics/live` | today's visits so far for the same tool: who is on the site now (the last five minutes), today's totals, hours and top lists, and yesterday up to the same time (`AnalyticsLive`, `tinyzoo/analytics`). Guarded like the rollups. See [analytics](analytics.md#today-so-far) |
| `GET /api/content/_consent/config` | the cookie banner's texts and categories (each with its services and cookies) in a language (`?locale=`), the version of the texts and `cookieDays` (`tinyzoo/consent`) |
| `POST /api/content/_consent/choice` | a visitor's choice (`{ id?, choice, version }`): logged, and the cookie `tz_consent` set. `{ id, action, version, cookie }` (`tinyzoo/consent`) |
| `GET /api/openapi.json` | the OpenAPI 3.1 document of all of the above |
| `GET /api/openapi` | the interactive reference (off in production unless `cms.content.docs`) |
| `GET /api/content-types.ts` | the generated client types (what `tinyzoo client` writes) |
| `GET /api/health/live`, `GET /api/health/ready` | liveness and readiness (`{ ok }`, `503` when not) |
| `GET /api/health/status` | a summary of the site for a tool that watches many sites (`CmsStatus`). `404` until `cms.status.token` is set; then it asks for that token (`x-api-key` or `Authorization: Bearer`). See [deploying](deploying.md#site-status) |
| `GET /api/health/sites` | **experimental**, multi-tenant mode only: every site of the process as the process sees it, for whoever runs the service. `404` unless `NUXT_CMS_TENANCY_OPERATOR_TOKEN` is set; then it asks for that token (`Authorization: Bearer`). Each site's row says, among the rest, how many times the process has loaded the site (`loads`) and, for a loaded site with its own content types (`NUXT_CMS_CUSTOM_TYPES=on`), the version it serves (`model: { version, types }`, else `null`). Also `pageCache`: the site's page cache hits, misses and bypasses since the process started, and the pages (`entries`) and bytes it keeps now. Not part of what 1.0 freezes: it may change with the mode |
| `POST /api/mcp` | the MCP server: tools that read and edit the content, for a person's access token (`Authorization: Bearer tzp_…`, made by hand or by signing in). Built-in sign-in only; `404` with `cms.mcp: false`. Tools and their names are kept within 1.x; a minor may add tools and keys. See [the MCP server](guide/mcp.md) |
| `GET /.well-known/oauth-protected-resource`, `GET /.well-known/oauth-authorization-server` (each also with `/api/mcp` after it) | the MCP server's OAuth discovery documents (RFC 9728, RFC 8414) |
| `POST /api/mcp/oauth/register`, `GET /api/mcp/oauth/authorize`, `POST /api/mcp/oauth/token`, `POST /api/mcp/oauth/revoke` | signing in to the MCP server: registration (RFC 7591), the authorization code flow with PKCE (S256), refresh, revocation (RFC 7009). See [signing in](guide/mcp.md#signing-in-oauth) |
| `GET /api/cms/_model/file`, `POST /api/cms/_model/fit`, `POST /api/cms/_model`, `GET /api/cms/_model/code`, `PUT /api/cms/_model/code/<name>`, `DELETE /api/cms/_model/code/<name>` | **experimental**, with `NUXT_CMS_CUSTOM_TYPES=on`: a site's own content types for a developer's tools (`tinyzoo model …`). The model file now or at `?version=N`; whether a model file fits the site (`{ version, fits, breaks }`); a change of structure (`{ baseVersion, ops, dryRun? }`); the code registered against the site, registering a model file under a name and removing it. An administrator signed in, or a personal access token (`Authorization: Bearer tzp_…`) with the right `model` ("Content types"), which only an administrator can give and which works only while that person is one; such a token never deletes for good (`purge`). `404` when the feature is off for the site. Not part of what 1.0 freezes: they may change with the feature |
| `GET /api/cms/_transfer`, `GET /api/cms/_transfer/archive`, `GET /api/cms/_transfer/media/<id>`, `PUT /api/cms/_transfer/media?key=<key>`, `POST /api/cms/_transfer/archive` | copying a site for `tinyzoo pull` and `push`: what the site runs and whether it has content (`{ tinyzoo, empty, content, by }`); its content as an archive of `tinyzoo export` without the files (`?only=a,b`); one media file as stored; and, only while the site has no content, a file under a key tinyzoo makes, then an archive to import. An administrator signed in, or a personal access token with the right `transfer` ("Copy the site"), which only an administrator can give and which works only while that person is one; `tinyzoo login` gets one over OAuth with the scope `tinyzoo:transfer`. With `_model`, these are the only routes under `/api/cms` that take a token |

When `cms.content.token` is set, requests carry the token as `x-api-key` or `Authorization: Bearer`.

The shape of each item follows from the config. `surface.openapi.json` and `surface.client-types.ts` show it for a config that uses every field.

Names of the form `/api/content/_x` belong to tinyzoo, which is why an entity name cannot start with `_` ([names tinyzoo keeps](#names-tinyzoo-keeps)).

### Beside the website's pages

| Address | What it is |
|---|---|
| `GET /sitemap.xml` | the sitemap (`@nuxtjs/sitemap`, [guide](guide/content-api.md#the-sitemap)) |
| `GET /robots.txt` | `@nuxtjs/robots`, with `Disallow: /admin` by default and the admin's choice about AI robots, unless the site serves its own |
| `GET /api/cms/_robots`, `PUT /api/cms/_robots` | the admin's choice about AI robots (`{ choice: 'all' \| 'training' \| 'none' }`), administrators only |
| `GET /<page>.md`, `GET /index.md` | the page as Markdown, made from its HTML (`nuxt-ai-ready`, [guide](guide/content-api.md#markdown-for-ai-tools)). None for `/admin`, `/api` and the addresses under `/_`: `/admin.md` is a `404` |
| `GET /llms.txt` | the pages of the sitemap with the addresses of their copies |

A page's own address answers with Markdown (a `307` to its `.md` address) only when the request's `Accept` names `text/markdown` with a `q` above 0 and ranks it at least as high as `text/html` (`text/*` or `*/*` when `text/html` is not named; a tie goes to the one named first, and `text/markdown` wins a tie with a wildcard). A request with `Sec-Fetch-Dest: document` always gets the page. `text/plain` never counts as Markdown. Each page's answer has `Vary: Accept` and a `Link` header naming its copy (`rel="alternate"; type="text/markdown"`) and `/llms.txt` (`rel="describedby"`). `aiReady: false` in `nuxt.config.ts` turns the copies, `/llms.txt` and the links off.

### Errors

What is promised of an error: its **status code** and its **`message`**, a short text that says what went wrong.

- Decide on the status. Show or log the `message`.
- A form's `422` also has `data`: a list with one entry per refused field. Each entry has at least a `path`, which starts with the field's key, and a `message` in the visitor's language.
- The rest of the body (`statusMessage`, `error`, `url`, `stack` and the like) is the framework's, Nitro's. It may change with it.

### Media and logo addresses

These three live under `/api/cms`, but their addresses are stored in content or sent in emails. So they are frozen, like the content API:

| Route | What it serves |
|---|---|
| `GET /api/cms/_media/raw/<key>` | an uploaded file. A file's `url` in the content API and a picture in rich text point here (unless the bucket is public) |
| `GET /api/cms/_media/img/<id>/<width>.webp` | a smaller copy of a picture. `<width>` is 320, 480, 640, 750, 828, 960, 1080, 1280, 1440, 1920 or 2560; the list only grows |
| `GET /api/cms/_brand/<file>` | the logo's PNG versions (`full-email.png`, `mark-32.png`, `mark-180.png`, `mark-192.png`, `mark-512.png`) and `admin.webmanifest`. Emails already sent point here. The list only grows |

Everything else under `/api/cms/**` is internal.

### Rich text

A rich-text field comes as the editor's JSON: a ProseMirror document, `{ type: 'doc', content: [...] }`.

The node and mark names it uses today are frozen, with the attributes in brackets:

- nodes: `doc`, `paragraph`, `text`, `heading` (`level`), `bulletList`, `orderedList` (`start`), `listItem`, `blockquote`, `codeBlock` (`language`), `horizontalRule`, `hardBreak`, `image` (`src`, `alt`, `title`, `width`, `height`, `mediaId`);
- marks: `bold`, `italic`, `underline`, `strike`, `code`, `link` (`href`, `target`, `rel`, `class`, `title`).

A minor release may add a node or mark type. A renderer of your own must cope: draw an unknown node's children (or its text), or skip it; draw an unknown mark's text without it. `<CmsContent>` does that already.

A node or mark is renamed only in a major release.

### All-day dates

An all-day `f.datetime({ allDay: true })` is stored as midnight in `cms.admin.timeZone`. That is `Europe/Prague` unless the site sets another zone.

- The content API sends it as an ISO date-time in UTC: midnight in Prague is `2026-07-14T22:00:00.000Z` in summer.
- A frontend in another zone must format it in the admin's zone, or it shows the day before. For example `toLocaleDateString('cs', { timeZone: 'Europe/Prague' })`.
- The default zone stays `Europe/Prague` for all of 1.x.

## The client: `@tinyzoo/client`

A dependency-free, strictly typed client. The schema types come from the generated bindings (`tinyzoo client`).

| Export | What it is |
|---|---|
| `createCmsClient<Schema, Globals>(options)` | the untyped runtime: a client with no knowledge of a site, typed only as far as the schema it is given. It offers `cms.<collection>.list()`, `.get()`, `.tree()`, `cms.global()`, `cms.search()`, `cms.openapi()` and `cms.collection(name)` |
| `CmsError` | thrown for any non-2xx answer: `status`, `statusText`, `url`, `body` |
| `cmsMenuTree(links)` | nests a menu's links (`sub` goes under the link above) |
| `ClientOptions` | `baseUrl`, `token`, `headers`, `fetch` |
| `CmsClient`, `Collection`, `CollectionSpec`, `AnyContentSchema` | the client's type and what the generated schema must satisfy |
| `ListParams`, `ListResponse`, `GetOptions`, `TreeOptions`, `CmsTreeNode` | parameters and answers of list, get and tree |
| `SearchParams`, `SearchItem`, `SearchResponse` | the website search |
| `CmsMenuLink`, `CmsMenuItem` | a menu link and a top-level link with its dropdown |

The generated `cms-content.ts` exports `createClient(options)`, the item and filter types of every collection and
global, `ContentSchema` and `GlobalSchema`.

**`createClient` and `createCmsClient` are not two names for one thing.**

- `createClient` is generated for your site and typed: every collection, field, sort key and filter of the config. It is what a site calls. It is `createCmsClient<ContentSchema, GlobalSchema>` and nothing else.
- `createCmsClient` is the untyped runtime the package exports. Use it for tooling with no generated file, or for wrapping.

Neither has an alias: the package keeps its `Cms` prefix, and the generated file is the site's own. Both are frozen under their names ([the guide](guide/content-api.md#typed-clients--openapi)).

The types of the client keep the names they have (`CmsClient`, `CmsError` next to `ClientOptions`, `ListParams`, `Collection` and so on). There are no aliases, and what the generated file imports does not change.

**The client's own methods never collide with a collection's name.** The client's members are `collection`, `global`, `openapi` and `search`. Any member added after 1.0 starts with `$` (as in `cms.$health()`), which no collection name can. A collection named like one of the four is reached with `cms.collection('search')`.

## The webhook

Every change visible on the website is `POST`ed as JSON to `cms.webhooks.urls`. It is signed with `cms.webhooks.secret`, and nothing is sent unsigned in production.

The body is `CmsWebhookPayload`: a `CmsChange` without `by`, plus `delivery`.

| Body key | |
|---|---|
| `delivery` | unique per change and the same on every retry: deduplicate on it |
| `type` | `entry.created`, `entry.updated`, `entry.deleted`, `entry.published`, `entry.unpublished`, `translation.updated`, `translation.deleted`, `global.updated` |
| `entity`, `id`, `locale` | what changed; `locale` is the language of a translation change, otherwise `null` |
| `public` | whether the change can be seen on the website |
| `paths` | the website addresses to purge, old and new |
| `globals` | public globals that read differently now (left out when none) |
| `moved` | addresses that changed with a write (a page tree), `[{ id, locale, from, to }]` (left out when none) |
| `version`, `at` | the entry's `updatedAt` after the change (`null` when deleted); when |

Headers (`CMS_WEBHOOK_HEADERS`):

- `x-cms-event`: the change type.
- `x-cms-delivery`: the delivery id again.
- `x-cms-signature`: `t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">`.

The signature header is a list of `key=value` parts, split by commas. A minor release may send more than one `v1=`, or parts of a new kind. A receiver accepts the request when any `v1=` matches, and ignores parts it does not know ([the example](deploying.md#verifying-in-a-nuxt-site)).

Delivery makes up to three attempts, after 1 s and 5 s. A `4xx` other than `408` and `429` is final. The timing is [tuning](#numbers-promised-and-numbers-tuned). Details: [deploying](deploying.md#publish-webhooks).

## The Nitro hooks

Subscribe in a server plugin with `nitro.hooks.hook('cms:change', (change) => …)`. The types are in `nitro-hooks.d.ts`.

| Hook | Argument | When |
|---|---|---|
| `cms:change` | `CmsChange` | a content change was saved, on the instance that saved it |
| `cms:sitemap` | `CmsSitemapEntry[]` | the sitemap is being built: push the addresses that are not entries (at most once a minute, a [tuned](#numbers-promised-and-numbers-tuned) number) |
| `cms:error` | `CmsErrorReport` | a server error (a 5xx request, a failed task, a webhook that gave up), after the response |

## Server helpers for plugins

A plugin's server route (`serverHandlers`, [plugins](plugins.md#writing-a-handler)) can call these two without an import. `server-helpers.d.ts` holds their types.

| Helper | What is promised |
|---|---|
| `useCms()` | returns at least `{ db, reg }`. `db` is the site's drizzle database for Postgres, with the entities' tables in its schema. `reg` is the `CmsRegistry`: `entities`, `byName`, `locales`, `plugins` and `pluginOf`. More keys may be added in a minor release |
| `requireCmsUser(event)` | returns the signed-in person: `{ id, role, email?, name?, locale? }` (`CmsUser`). Throws 401 when nobody is signed in, and 403 (`data.code: 'role-removed'`) when the person's role is no longer in the config |

`db`'s whole API is drizzle's own, and its type comes from `drizzle-orm` and follows it ([query helpers](#query-helpers)). The driver under it is not promised. Today it is node-postgres, and `db.$client` is its `Pool`. Use drizzle's API, not `$client` ([platform and dependencies](stability.md#platform-and-dependencies)).

Every other helper of the server (`audit`, `parseOr422`, `rateLimit`, `clientIp`, `sendCmsMail` and the rest) is internal: a plugin can use it, but it can change in a minor release.

## External sign-in

With `cms.auth.mode: 'external'` (`NUXT_CMS_AUTH_MODE=external`), your app signs people in, not tinyzoo. What your app has to set is frozen.

- Set `event.context.cmsUser` on each request of a signed-in person, before tinyzoo's handlers run: in a server middleware. It matters for `/api/**` and `/admin`. Without it, the request is signed out.
- Its shape is `CmsUser`, the same that `requireCmsUser(event)` returns:

| Key | Type | What it is |
|---|---|---|
| `id` | `string`, required | who it is. Stored as `createdBy` and `updatedBy` when it is a UUID; another id leaves them empty |
| `role` | `string`, required | a built-in role or one from `defineRoles` ([external sign-in and roles](guide/roles.md#external-sign-in)) |
| `email` | `string`, optional | an `access` rule gets `''` when it is missing |
| `name` | `string`, optional | an `access` rule gets `''` when it is missing |
| `locale` | `string \| null`, optional | an `access` rule gets `null` when it is missing |

Anything else you put on it reaches an `access` rule's `user` as `unknown` (`CmsAccessUser`).

Shared editing needs the built-in sign-in, and is off with an external one.

### nuxt-auth-utils' `User` type

tinyzoo's module adds to nuxt-auth-utils' types (`declare module '#auth-utils'`, in `nitro-hooks.d.ts`):

- `User` gets `id`, `email`, `name`, `role` and `locale`. The built-in sign-in writes these five.
- `UserSession` gets a `cms` key, which is tinyzoo's own bookkeeping.

These are covered only as far as tinyzoo's own fields go. The five `User` fields keep their names and types in 1.x. `UserSession.cms` is internal: do not read or write it.

A site's own nuxt-auth-utils fields (a member's plan, an OAuth id) are its own. Declare them in your own `declare module '#auth-utils'`, next to tinyzoo's five, and do not give those five another type.

## The CLI

Run `tinyzoo <command>` from the root of the website. `tinyzoo help` prints the list below, and the golden file is `cli-usage.txt`.

| Command | Flags |
|---|---|
| `tinyzoo init <dir>` | `--languages <a,b>`, `--presets <a,b\|none>`, `--demo`, `--no-demo`, `--package-manager <pm>` |
| `tinyzoo generate` | `--allow-drop`, `--allow-risky` |
| `tinyzoo up` | |
| `tinyzoo status` | |
| `tinyzoo upgrade` | `--allow-drop`, `--allow-risky` |
| `tinyzoo client [out]` | `--stdout`, `--check`, `--model <file>`, `--no-model` |
| `tinyzoo openapi [out]` | `--stdout`, `--model <file>`, `--no-model` |
| `tinyzoo content:migrate` | `--dry-run`, `--batch <n>` |
| `tinyzoo links:convert` | `--dry-run`, `--batch <n>` |
| `tinyzoo export <file.tar.gz>` | `--only a,b`, `--no-media`, `--with-revisions`, `--with-submissions`, `--force` |
| `tinyzoo import <file.tar.gz>` | `--replace`, `--merge`, `--allow-mismatch`, `--dry-run`, `--yes`, `--no-search-index` |
| `tinyzoo backup [file]` | |
| `tinyzoo restore <file>` | `--yes`, `--force` |
| `tinyzoo seed [file]` | `--url <url>`, `--email <email>`, `--name <name>`, `--setup-code <code>`, `--wait <sec>`, `--dry-run`, `--reset`, `--yes`, `--verbose` |
| `tinyzoo model pull` | `--url <address>`, `--file <path>`, `--force`, `--types <file>` |
| `tinyzoo model push` | `--url <address>`, `--file <path>`, `--dry-run`, `--yes` |
| `tinyzoo model check` | `--url <address>`, `--file <path>`, `--offline`, `--strict` |
| `tinyzoo model register` | `--url <address>`, `--file <path>`, `--name <name>`, `--remove` |
| `tinyzoo login <address>` | `--no-browser` |
| `tinyzoo logout [address]` | |
| `tinyzoo pull` | `--url <address>`, `--only a,b`, `--dry-run`, `--yes`, `--allow-mismatch`, `--allow-remote-target` |
| `tinyzoo push` | `--url <address>`, `--dry-run`, `--yes` |
| `tinyzoo design pack` | `--id <id>`, `--version <v>`, `--out <dir>` |
| `tinyzoo host build <list.json>` | `--site [<dir>]`, `--tinyzoo <v>`, `--out <dir>`, `--no-build`, `--package-manager <pm>` |
| `tinyzoo host context <build folder>` | `--out <dir>`, `--fetch-over <size>`, `--s3 <PREFIX>`, `--hours <n>` |
| `tinyzoo host add-site` | `<sites.json>`, `--build <dir>`, `--env <file>`, `--id <id>`, `--design <id>`, `--host <name>`, `--also-host <name>`, `--public-url <url>`, `--public <json>`, `--allow-migrate`, `--dry-run` |
| `tinyzoo host remove-site` | `<sites.json>`, `--id <id>`, `--env-out <file>`, `--process-env <file>`, `--site <dir>`, `--keep-row`, `--moved-to <url>`, `--force`, `--skip-schema-check`, `--dry-run` |

`tinyzoo client` and `tinyzoo openapi` read `cms.model.json` when it is in the folder: the site's own content types in it are in the output beside the types of `cms.config.ts`. Without the file the output is what it was before. `tinyzoo client --check` writes nothing and exits 1 when the generated file on disk differs from what it would write.

`tinyzoo pull` makes the content of the site in this folder a copy of another site's (entries, globals, links, the media library with its files, the site settings; never accounts, form submissions, saved versions or analytics), through that site's `/api/cms/_transfer` routes: no database address or storage key of the other side is needed. It shows what changes first, backs this site up into `.tinyzoo/backups/`, downloads only the files that are not here yet, and refuses a database that is not on this machine (`--allow-remote-target`). `tinyzoo push` fills a site that has no content yet with this one; the site refuses it otherwise. Both sign in with `tinyzoo login <address>` (OAuth in the browser; the sign-in is kept in `~/.config/tinyzoo/credentials.json`, or `TINYZOO_CREDENTIALS`, and the address in `.tinyzoo/site.json`), or take `TINYZOO_TOKEN`: an access token with the right "Copy the site". The address is `--url`, else `TINYZOO_URL`, else the one `tinyzoo login` remembered. See [pull and push](guide/content-transfer.md#pull-and-push).

`tinyzoo model` reads and changes a site's own content types through the model file `cms.model.json`. The token is the environment variable `TINYZOO_TOKEN`: an access token with the right "Content types". The site's address is `--url`, else `TINYZOO_MODEL_URL`, else the address the file came from. `pull --types` reads the content API, and sends `TINYZOO_CONTENT_TOKEN` when the site has a content token.

`tinyzoo design pack` and `tinyzoo host build` are **experimental**, may change in a minor (enclosures: several custom sites as designs in one shared app, see [the plan](enclosures-plan.md)). `design pack` is run in a custom site's root folder. It reads `nuxt.config.ts` and carries only what a design can bring (`extends: ['tinyzoo/layer']`, `modules` as names, `css`, `app.head`, `runtimeConfig.public`, `site`, `fonts`, `icon`, `ogImage`, `colorMode`, `ui`, `linkChecker`, `skewProtection`, `sitemap`, `robots`, `schemaOrg`, `seo`, `image`, `build.transpile`, `cms`); functions, `hooks`, `nitro`, `vite`, `routeRules`, `experimental`, `vue`, `components`, `imports`, `pages`, `ssr`, other `runtimeConfig` keys and unknown keys stop it with the key and the reason. It stages `app/`, `server/`, `public/`, `cms.config.ts`, `nuxt.config.ts`, the README and a rewritten `package.json` (framework packages as peers, a `tinyzoo` field with the design id and what was carried) in a temporary folder, runs `npm pack` there and prints the tarball's path; nothing is written into the site except the tarball in `--out`. The id is `--id`, else `tinyzoo.design` in package.json, else the package name without scope and a trailing `-web`. The version is `--version`, else package.json's, else `0.0.0-<time of packing>`. The package also carries the site's lockfile (`design-lock.yaml`, which a first `host build` starts from) and, in `tinyzoo.checkedWith`, the exact versions the site was built with.

`tinyzoo host build <list.json>` reads a host list (`{ "format": "tinyzoo-host", "version": 1, "id", "tinyzoo", "designs": [{ "id", "package", "version"? }], "registries"? }`; `package` is a package name with a `version`, or a `file:` spec relative to the list; `tinyzoo` is a version or a `file:` spec) and writes an app around the designs into `--out` (default `.tinyzoo-host/<id>` next to the list): `package.json`, `nuxt.config.ts` (`tinyzoo/designs` and the designs' modules with their merged options), `cms.config.ts` (`defineModels`), a `Dockerfile`, `.npmrc`. It installs, runs `nuxt build` (not with `--no-build`) and writes `host-build.json` with the exact versions and `host-build.lock.yaml` (`host-build.lock.json` with npm); the next build starts from that lockfile. Registries are named by URL; their tokens are read from the environment of the builder, `TINYZOO_TOKEN_<SCOPE>` (`@acme` is `TINYZOO_TOKEN_ACME`), and `.npmrc` only names the variable. The build folder is a Docker build context, but `designs/` is not part of what is sent: `.dockerignore` leaves the root `designs` out, and the Dockerfile makes it again after the install with `host-designs.mjs` (plain Node, written by the build: each design id with its package name; it copies the installed package's real folder without any `node_modules`, as the build did).

`tinyzoo host context <build folder> --out <dir>` is **experimental** too. It writes the small folder to deploy from a finished build (not one made with `--no-build`): `package.json`, the lockfile, `.npmrc`, `Dockerfile`, `.dockerignore`, `nuxt.config.ts`, `cms.config.ts`, `tsconfig.json`, `app/`, `templates/` and `packages/` when present, `host-build.json`, `host-build.lock.*`, `host-designs.mjs` and `packs/`; never `node_modules`, `.nuxt`, `.output`, `designs/` or `.env*`. `--out` must be empty or an earlier context (it has `host-context.json`, and is then replaced whole), and outside the build folder. It prints the context's size and warns above 100 MB, naming the biggest packs. With `--fetch-over <size>` (`50MB`, `1GB`; KB, MB and GB count 1024) each pack at or above that size is not carried: it is uploaded to a bucket, at `packs/<sha256>/<file name>` (not again when the object is there), and the Dockerfile downloads it after `COPY packs` and before the install (`host-fetch.mjs`, with the sha256 checked here and by the lockfile's integrity at the install). The bucket is named by environment variables with the prefix `--s3` (default `TZ_BUILD_S3`): `<PREFIX>_ENDPOINT`, `_BUCKET`, `_ACCESS_KEY_ID`, `_SECRET_ACCESS_KEY`, and `_REGION` (default `us-east-1`) and `_FORCE_PATH_STYLE` (path style unless `false`), the names a storage link made with `--key <PREFIX>` sets. The address in the Dockerfile is signed (SigV4) for `--hours` (default 24, at most 168, the longest an S3 signed address lives); a download that fails stops the build and says to make the context again. The links expire by design: a host's build has no environment or secrets to read a bucket with, and the objects stay private, so a signed address is all the build can have. Make the context right before each deploy; the addresses are in the context's Dockerfile (build stage only, not in the image), so keep a context out of version control.

`tinyzoo host build --site [<site dir>]` is the shorthand for one site alone: a shared app with one site, a host list of one. It packs the site (the folder, default the current one) as a design, writes the list `<site>/.tinyzoo-host/<id>.host.json` (the design's tarball is beside it, in `<id>.design/`) and builds it into `<site>/.tinyzoo-host/<id>` (`--out` names another folder). The build's tinyzoo is the one installed in the site (`node_modules/tinyzoo`), or `--tinyzoo` (a version, or `file:<tarball>` for one not yet released); the list is built again with `tinyzoo host build <list> --out <folder>`. The folder is a Docker build context. It prints a note when the site's `.gitignore` does not list `.tinyzoo-host`.

`tinyzoo host add-site <sites.json>` and `tinyzoo host remove-site <sites.json>` are **experimental** too: they move a site that runs alone into a shared app and back out ([the plan](enclosures-plan.md), 10.12). Nothing is copied: the site keeps its database, files and addresses. `add-site` makes the site's row of the site directory (a JSON file, the shared app's `NUXT_CMS_TENANCY_FILE`) from the environment the site runs alone with (`--env`: `DATABASE_URL`, `NUXT_APP_SECRET` as the row's `secret`, `NUXT_CMS_PUBLIC_URL`, every per-site `NUXT_CMS_*` setting, `NUXT_PUBLIC_*` as `public`), names every other variable it did not carry, and writes the row only when the checks pass: the id and hosts are free, the host build (`--build`) carries the design, the files' folder is there, and the database is exactly what the build's own tinyzoo expects (nothing pending, nothing it does not know, no upgrade step of a newer tinyzoo; `--allow-migrate` lets the shared app migrate it). `remove-site` writes the row back as an env file (`--env-out`, mode 600; `--process-env` adds the shared app's own settings), checks the database against the site's own build (`--site`; without it, or when the database does not fit, the row stays unless `--skip-schema-check`), never copies the shared app's directory and database settings (`NUXT_CMS_TENANCY_*`, `DATABASE_URL`) from `--process-env`, and takes the row out (`--keep-row`: not yet; `--moved-to`: keep it as moved). With `NUXT_CMS_TENANCY_KEY` set, the row's secrets are written encrypted and read back with it. The directory file is replaced whole, the old one kept as `<sites.json>.previous`. Signed-in editors sign in again after either move.

Exit codes:

- `0`: success.
- `1`: a failure, or, for `status`, something pending. For `model`: something needs a person (the site refused a change, the file does not fit the site).
- `2`: for `status`, the database could not be read. For `model`: the command was used wrongly (an unknown flag, no address, no token, `push` without a terminal and without `--yes`).

What the CLI prints is not covered: its wording can change in any release. A script reads the exit code.

## The admin's extension points

You can change how a field type looks in the admin without touching the package. Register the name of a global Vue component for a field type in `app.config.ts`, and ship the component ([guide](guide/admin.md#extensibility--the-field--view-registry)).

```ts
export default defineAppConfig({
  cms: { fields: { select: { edit: 'MySegmentedSelect' }, color: { edit: 'ColorPicker', cell: 'ColorSwatch' } } },
})
```

| Point | What is promised |
|---|---|
| `cms.fields[type].edit`, `.cell` | the registry: a field type (`text`, `slug`, `number`, `boolean`, `datetime`, `select`, `richtext`, `blocks`, `group`, `media`, `gallery`, `relation`) to a component name. A plugin's `fields` (`CmsFieldRenderer`) feed it, and the site's own entry wins. Components are resolved by name at run time, so they must be global (`components/global/`) |
| `CmsField`, `CmsCell` | the two dispatchers that resolve it: host entry, then a plugin's, then the field's own `ui` hint, then `CmsFieldText` / `CmsCellText` |
| The default components | `CmsFieldText`, `CmsFieldSlug`, `CmsFieldNumber`, `CmsFieldBoolean`, `CmsFieldDate`, `CmsFieldSelect`, `CmsFieldRichText`, `CmsFieldBlocks`, `CmsFieldGroup`, `CmsFieldMedia`, `CmsFieldGallery`, `CmsFieldColor`, `CmsFieldRelationOne`, `CmsFieldRelationMany`, and `CmsCellText`, `CmsCellCode`, `CmsCellNumber`, `CmsCellBoolean`, `CmsCellDate`, `CmsCellBadge`, `CmsCellExcerpt`, `CmsCellBlocks`, `CmsCellGroup`, `CmsCellThumb`, `CmsCellGallery`, `CmsCellColor`, `CmsCellRelation`. These names are what `field.ui` carries (`surface.admin-graph.json`), and you can use them as renderers by name |
| Props of an editor | `CmsFieldEditProps`: `field` (a `CmsAdminField`), `entity`, `id`, `readOnly` and `v-model`. Every renderer the registry resolves gets `readOnly`, built-in ones too. It means the person may see the value but not change it: their role may only read the field (`field.readOnly`), or the whole entry is read-only for them |
| Props of a cell | `CmsFieldCellProps`: `field`, `row`, `entity` |
| `cms.admin` | the admin's `name`, `siteUrl`, `accent` (`CmsAccent`: a built-in accent, `CmsAccentPreset`, or a hex), `logo` (`CmsAdminLogo`), `signature` (boolean, default `true`), `animals` (boolean, default `true`), `locales`, `defaultLocale` and `timeZone` ([the admin guide](guide/admin.md#what-you-can-brand)). The server resolves name, accent, logos, signature and animals into the theme the admin reads (`GET /api/cms/_theme`, internal) |

The rest of the admin (the other `Cms*` components, the pages, `/api/cms/**`) is internal.

## The frontend kit

These are the components and composables every website draws its content with ([guide](guide/content-api.md#the-frontend-kit)). They are frozen like the config API: a prop, a slot, an event or a returned key is added in a minor release, and removed or changed only in a major one.

Their props are the interfaces of `tinyzoo` named below. `frontend-kit.txt` holds each one's props, emits, slots and signature.

| Component | Props | Slots, events |
|---|---|---|
| `<CmsBlocks>` | `CmsBlocksProps`: `blocks` (a `f.blocks()` value, or `null`), `prefix` (default `'Block'`) | none. Draws each block with the site's global component named `<prefix><Type>` (`hero` → `<BlockHero>`), given `block` and `index` (`CmsBlockProps`); a block with no component is skipped |
| `<CmsImage>` | `CmsImageProps`: `media` (`CmsImageMedia`: `url`, `id`, `alt`, `width`, `height`, `mime`, `focal`; or `null`), `eager`, `sizes`, `alt` | none. Renders one `<img>` (nothing when there is no `media`) |
| `<CmsContent>` | `CmsContentProps`: `doc` (a rich-text value, or `null`) | none. Renders a `div.cms-content` with sanitised HTML |
| `<CmsNav>` | `CmsNavProps`: `links` (`CmsNavLink`: `id`, `label`, `url`, `newTab`, `sub`; or `null`) | none. Renders a `nav.cms-nav` with nested lists |
| `<CmsHighlight>` | `CmsHighlightProps`: `text`, `ranges` (`[start, end)` pairs, or `null`) | none. Renders a `span` with `<mark>` around each range |
| `<CmsForm>` (`tinyzoo/forms`) | `CmsFormProps`: `name`, `locale` | event `sent`; slot `success` (replaces the form after sending) |
| `<CmsConsent>` (`tinyzoo/consent`) | `CmsConsentProps`: `locale`, `unstyled` | slots `default`, `banner`, `actions`, `settings`, `category`, `settings-actions`, each given the whole `useConsent()` (`category` also `category`). The ready-made cookie banner and its settings dialog, built on `useConsent()`, themed with `--cms-consent-*` variables ([consent](consent.md#slots-of-cmsconsent)) |

| Composable | Takes | Returns |
|---|---|---|
| `useCmsSeo(item, options)` | an item or a getter of one, and `{ siteName, titleField, descriptionField, imageField, fallback, defaultLocale, path, ogLocales }` | `{ title, description, image, canonical }` (computed values); sets the page's head |
| `useCmsSearch(query, options)` | a query (ref or getter) and `{ locale, limit, entities }` | a promise of `{ items, total, searched, pending, error }`; `items` are `CmsSearchItem`s |
| `useCmsUiLocale()` | nothing | a computed locale for `<UApp :locale>`: Nuxt UI's words in the admin's language on `/admin` pages, `undefined` elsewhere |
| `useCmsEditing()` | nothing | **experimental**: a computed `true` while an editor works on the page in the admin's preview with `NUXT_CMS_BUILDER=on`; `false` on the live site, on the server and in a preview without it. For a placeholder of an empty block that only an editor sees |
| `cmsField(field, item?)` | a field of the block (`'heading'`), and for a field of an item of the block's own list (`f.list()`) that the component draws itself, the item's id | **experimental**: the attributes that mark an element as showing that field, to bind in the template (`v-bind="cmsField('heading')"`): `data-cms-field` (and `data-cms-item`) while an editor works on the page in the admin's preview with `NUXT_CMS_BUILDER=on`; `{}` on the live site, on the server and in a preview without it, so the page's HTML stays as it was. The block is the nearest block around the element. A plain text (`f.text()`) so marked is typed right in the page; a click on a marked rich text, picture or link brings that field into view in the panel. Needed only where the page does not find a field by its text (an empty one, one the component changes before drawing it, one text in two fields); `cmsField('off')` keeps the element and all inside it out |
| `useCmsEditingLabel(type)` | a block type (a string, a ref or a getter) | **experimental**: a computed string, the type's name in the admin's language while an editor works on the page in the preview with `NUXT_CMS_BUILDER=on` (`Nadpis` for `heading` in a Czech admin); `''` on the live site, on the server, in a preview without it, and for a type the page's blocks do not have. For the words of a placeholder that only an editor sees |
| `useCmsEditingTry()` | nothing | **experimental**: a computed that is `null`, or `{ section, block, key, value }` while the admin's panel points at a field a card's block could show, with `NUXT_CMS_BUILDER=on`: block `block` of the section `section` is to be drawn with `key` = `value` in every card at once, without a change to the content. `null` on the live site, on the server, in a preview without it, and when nothing is tried. A site's own card applies it to that block before reading it |
| `useCmsEditingWords()` | nothing | **experimental**: a computed object with the words of a card's placeholders in the admin's language while an editor works on the page in the preview with `NUXT_CMS_BUILDER=on`: `chooseField`, `emptyCard`, `sampleCard` (strings) and `fieldMissing(name)`, `fieldUnfit(name)` (functions that put the name in: `Pole Cena chybí`). Every string is `''` and both functions return `''` on the live site, on the server, in a preview without it, and for a word the admin did not send |
| `useConsent()` (`tinyzoo/consent`) | nothing | `CmsConsentApi`: `{ choice, decided, ready, granted, onChange, bannerVisible, settingsOpen, open, close, texts, categories, draft, set, acceptAll, rejectAll, save, saving, error }` ([reference](consent.md#useconsent-reference)) |

Every other `Cms*` component and `useCms*` composable (`CmsPage`, `CmsField`, `CmsEmptyState`, `CmsStatusBadge`, `useCmsI18n` and so on) is the admin's own and internal. That includes the ones a plugin's admin page uses ([plugins](plugins.md#admin-pages-and-navigation)). They can change in any minor release.

## Deprecated

Nothing is deprecated right now. When something is, it is listed here with the release that removes it, and a warning at start or build says so (`cmsDeprecated`, [CONTRIBUTING.md](../CONTRIBUTING.md#deprecations)).

Removed from the public API in 1.0 ([upgrading](upgrading.md#from-07-to-10)):

| What | Use instead |
|---|---|
| `cms.databaseUrl` | `DATABASE_URL` or `NUXT_CMS_DATABASE_URL` in the environment |
| `FormOptions` imported from `tinyzoo` | `import type { FormOptions } from 'tinyzoo/forms'` |
| a field named `page`, `limit`, `sort`, `dir` or `q` in a public collection | another name (now an error) |
| `defineEntity(name, { singleton: true })` | `defineSingleton(name, { … })` |
| the variables `CMS_SCHEDULER_CRON` and `CMS_RETENTION_CRON` | the `cms.scheduler.cron` and `cms.retention.cron` options |
| the search helpers `searchTerms`, `matchEntry`, `highlightRanges`, `SEARCH_MAX_QUERY` and `SearchMatch` as public API | nothing: they are internal again since 1.0 (still exported from `tinyzoo`, but not covered). `useCmsSearch()` and `<CmsHighlight>` stay |

Removed in 0.6: `NUXT_SESSION_PASSWORD` as a stand-in for `NUXT_APP_SECRET`
([upgrading](upgrading.md#from-05-to-06)).
