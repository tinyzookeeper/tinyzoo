/**
 * `tinyzoo host build <list.json> [--out <dir>] [--no-build] [--package-manager pnpm|npm]`
 * `tinyzoo host context <build folder> --out <dir> [--fetch-over <size>] [--s3 <PREFIX>] [--hours <n>]` (cli/host-context.ts)
 * `tinyzoo host build --site [<site dir>] [--tinyzoo <version | file:spec>] [--out <dir>] [--no-build] [--package-manager pnpm|npm]`
 * (experimental, docs/enclosures-plan.md 5.6).
 *
 * `--site` is the shorthand for a site alone in production, which is a shared app with one site: it packs
 * the site as a design (`design pack`), writes a host list of that one design beside the build folder
 * (`<site>/.tinyzoo-host/<id>.host.json`) and builds it. The list can be built again with the plain command,
 * into the same folder (a list in a `.tinyzoo-host` folder builds beside itself).
 *
 * A host list names design packages (made with `tinyzoo design pack`) and, with `templates`, hosted
 * templates from a tinyzoo checkout (each a design that extends the template kit, which says how a
 * template is carried: templates/kit/designs.ts); this writes a generic Nuxt app around them (nuxt.config.ts with `tinyzoo/designs`, cms.config.ts with `defineModels`, a
 * Dockerfile), installs it, builds it, and records what went in (`host-build.json` and the
 * lockfile). Registry tokens are never written: `.npmrc` names environment variables.
 *
 * The parsing and the merging of the designs' options are pure functions (`parseHostList`,
 * `mergeDesignOptions`, `npmrcFor`, `readDesignMeta`, the `render…` functions) and are unit tested.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync, copyFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { createJiti } from 'jiti'
import type { DesignEntry } from '../designs/module'
import { mergeFontOptions } from '../designs/fonts'
import { BUILD_TIME, DESIGN_FORMAT, DESIGN_ID, DesignPackError, designIdOf, installedVersions, packDesign, packageNameOf } from './design-pack'

export class HostError extends Error {
  /** 2 when the command was used wrongly, 1 otherwise. */
  code: number
  constructor(message: string, code = 1) {
    super(message)
    this.name = 'HostError'
    this.code = code
  }
}

export const HOST_USAGE = [
  'usage: tinyzoo host build <list.json> [--out <dir>] [--no-build] [--package-manager pnpm|npm]   (experimental)',
  '       tinyzoo host build --site [<site dir>] [--tinyzoo <version | file:spec>] [--out <dir>] [--no-build] [--package-manager pnpm|npm]',
  '       tinyzoo host context <build folder> --out <dir> [--fetch-over <size>] [--s3 <PREFIX>] [--hours <n>]   (experimental)',
].join('\n')

// ── the list ─────────────────────────────────────────────────────────────────

export interface HostDesign { id: string; package: string; version?: string }
/**
 * Hosted templates carried beside the design packages: `from` is the `templates` folder of a tinyzoo
 * checkout (relative to the list), `designs` the template ids, or "all".
 */
export interface HostTemplates { from: string; designs: string[] | 'all' }
export interface HostList {
  format: 'tinyzoo-host'
  version: 1
  id: string
  tinyzoo: string
  designs: HostDesign[]
  templates?: HostTemplates
  registries?: Record<string, string>
}

const VERSION = /^[\^~]?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/
const PACKAGE_NAME = /^(?:@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/
const SCOPE = /^@[a-z0-9~-][a-z0-9._~-]*$/

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

function checkKeys(where: string, value: Record<string, unknown>, allowed: string[], problems: string[]) {
  for (const key of Object.keys(value)) if (!allowed.includes(key)) problems.push(`${where}: unknown key "${key}" (known: ${allowed.join(', ')})`)
}

/** Parse and validate a host list (the JSON text or the parsed value). All problems are reported at once. */
export function parseHostList(input: string | unknown): HostList {
  let value: unknown = input
  if (typeof input === 'string') {
    try { value = JSON.parse(input) }
    catch (err: any) { throw new HostError(`The host list is not valid JSON: ${err?.message ?? err}`) }
  }
  if (!isObject(value)) throw new HostError('The host list must be a JSON object.')
  const problems: string[] = []
  checkKeys('list', value, ['format', 'version', 'id', 'tinyzoo', 'designs', 'templates', 'registries'], problems)
  if (value.format !== 'tinyzoo-host') problems.push(`format: must be "tinyzoo-host" (got ${JSON.stringify(value.format)})`)
  if (value.version !== 1) problems.push(`version: must be 1 (got ${JSON.stringify(value.version)})`)
  if (typeof value.id !== 'string' || !DESIGN_ID.test(value.id)) problems.push('id: must be 1-40 characters of a-z, 0-9 and -, starting with a letter')
  if (typeof value.tinyzoo !== 'string' || !(VERSION.test(value.tinyzoo) || /^file:.+/.test(value.tinyzoo))) problems.push('tinyzoo: must be a version (1.18.0) or a file: spec (file:../packs/tinyzoo-1.18.0.tgz)')

  let templates: HostTemplates | undefined
  if (value.templates !== undefined) {
    const t = value.templates
    if (!isObject(t)) problems.push('templates: must be an object { from, designs }')
    else {
      checkKeys('templates', t, ['from', 'designs'], problems)
      if (typeof t.from !== 'string' || !t.from) problems.push('templates.from: must be the path of a tinyzoo checkout\'s templates folder')
      const ids = t.designs
      if (ids !== 'all' && !(Array.isArray(ids) && ids.length && ids.every((x) => typeof x === 'string' && DESIGN_ID.test(x)))) problems.push('templates.designs: must be "all" or a list of template ids')
      else if (Array.isArray(ids) && new Set(ids).size !== ids.length) problems.push('templates.designs: a template is listed twice')
      if (typeof t.from === 'string' && t.from && (ids === 'all' || Array.isArray(ids))) templates = { from: t.from, designs: ids === 'all' ? 'all' : [...(ids as string[])] }
    }
  }

  const designs: HostDesign[] = []
  if (!Array.isArray(value.designs) || (!value.designs.length && !templates)) problems.push('designs: must be a list with at least one design (or empty, with templates)')
  const ids = new Set<string>()
  if (Array.isArray(value.designs)) {
    const packages = new Set<string>()
    value.designs.forEach((d, i) => {
      const where = `designs[${i}]`
      if (!isObject(d)) { problems.push(`${where}: must be an object { id, package, version? }`); return }
      checkKeys(where, d, ['id', 'package', 'version'], problems)
      if (typeof d.id !== 'string' || !DESIGN_ID.test(d.id)) problems.push(`${where}.id: must be 1-40 characters of a-z, 0-9 and -, starting with a letter`)
      else if (d.id === 'default') problems.push(`${where}.id: "default" is the host's own model and cannot be a design id`)
      else if (ids.has(d.id)) problems.push(`${where}.id: "${d.id}" is listed twice`)
      else ids.add(d.id)
      const pkg = d.package
      if (typeof pkg !== 'string' || !pkg) problems.push(`${where}.package: must be a package name or a file: spec`)
      else {
        if (packages.has(pkg)) problems.push(`${where}.package: "${pkg}" is listed twice`)
        packages.add(pkg)
        if (pkg.startsWith('file:')) {
          if (pkg.length === 5) problems.push(`${where}.package: the file: spec has no path`)
          if (d.version !== undefined) problems.push(`${where}.version: not allowed with a file: package`)
        }
        else {
          if (!PACKAGE_NAME.test(pkg)) problems.push(`${where}.package: "${pkg}" is not a package name or a file: spec`)
          if (typeof d.version !== 'string' || !VERSION.test(d.version)) problems.push(`${where}.version: a package from a registry needs a version (1.4.0)`)
        }
      }
      if (typeof d.id === 'string' && typeof pkg === 'string') designs.push({ id: d.id, package: pkg, ...(typeof d.version === 'string' ? { version: d.version } : {}) })
    })
    for (const id of Array.isArray(templates?.designs) ? templates.designs : []) if (ids.has(id)) problems.push(`templates.designs: "${id}" is also the id of a design package`)
  }

  let registries: Record<string, string> | undefined
  if (value.registries !== undefined) {
    if (!isObject(value.registries)) problems.push('registries: must be an object { "@scope": "https://registry.example.com/" }')
    else {
      registries = {}
      const vars = new Map<string, string>()
      for (const [scope, url] of Object.entries(value.registries)) {
        if (!SCOPE.test(scope)) { problems.push(`registries: "${scope}" is not a scope like "@acme"`); continue }
        let parsed: URL | undefined
        try { parsed = typeof url === 'string' ? new URL(url) : undefined } catch { /* reported below */ }
        if (!parsed || !/^https?:$/.test(parsed.protocol)) { problems.push(`registries.${scope}: must be an http(s) address`); continue }
        if (parsed.username || parsed.password || parsed.search) { problems.push(`registries.${scope}: no credentials or query in the address; the token comes from $${tokenVariable(scope)}`); continue }
        const variable = tokenVariable(scope)
        if (vars.has(variable)) problems.push(`registries.${scope}: its token variable $${variable} is the same as that of ${vars.get(variable)}`)
        vars.set(variable, scope)
        registries[scope] = url as string
      }
    }
  }
  if (problems.length) throw new HostError(`The host list is not valid:\n${problems.map((p) => `  - ${p}`).join('\n')}`)
  return { format: 'tinyzoo-host', version: 1, id: value.id as string, tinyzoo: value.tinyzoo as string, designs, ...(templates ? { templates } : {}), ...(registries && Object.keys(registries).length ? { registries } : {}) }
}

/** `@my-org` is `TINYZOO_TOKEN_MY_ORG`. */
export function tokenVariable(scope: string): string {
  return `TINYZOO_TOKEN_${scope.replace(/^@/, '').replace(/[^A-Za-z0-9]/g, '_').toUpperCase()}`
}

/**
 * The `.npmrc` of the build: the registry of each scope and the line that reads its token from
 * the environment. npm and pnpm expand `${VAR}` themselves; the value is never in the file.
 */
export function npmrcFor(registries: Record<string, string> | undefined): string {
  const lines = ['# Written by `tinyzoo host build`. Tokens come from the environment, never from this file.']
  const authed = new Set<string>()
  for (const [scope, url] of Object.entries(registries ?? {})) {
    const withSlash = url.endsWith('/') ? url : `${url}/`
    lines.push(`${scope}:registry=${withSlash}`)
    const bare = withSlash.replace(/^https?:/, '')
    if (!authed.has(bare)) { authed.add(bare); lines.push(`${bare}:_authToken=\${${tokenVariable(scope)}}`) }
  }
  return `${lines.join('\n')}\n`
}

// ── a design package's `tinyzoo` field ───────────────────────────────────────

export interface DesignInput {
  id: string
  modules: string[]
  nuxt: Record<string, any>
  peerDependencies?: Record<string, string>
  dependencies?: Record<string, string>
  /** The exact versions the design was built and checked with. */
  checkedWith?: Record<string, string>
  /** The versions the site forced deep in its tree (its overrides); the app forces them too. */
  overrides?: Record<string, string>
  /** What its entry of the designs module has besides what the options give (a template: its folder, the kit's layer, its stylesheets); paths relative to the app. */
  entry?: Partial<DesignEntry>
}

/** The `tinyzoo` field of an installed design package, checked against the list. */
export function readDesignMeta(pkg: Record<string, any>, expectedId: string, label = pkg?.name): DesignInput {
  const meta = pkg?.tinyzoo
  if (!isObject(meta) || meta.format !== DESIGN_FORMAT) throw new HostError(`${label} is not a design package: its package.json has no "tinyzoo" field of format "${DESIGN_FORMAT}" (make it with \`tinyzoo design pack\`).`)
  if (meta.version !== 1) throw new HostError(`${label}: design package format version ${JSON.stringify(meta.version)} is not known to this tinyzoo (1 is).`)
  if (meta.design !== expectedId) throw new HostError(`${label} is the design "${String(meta.design)}", but the list names it "${expectedId}".`)
  return {
    id: expectedId,
    modules: Array.isArray(meta.modules) ? meta.modules.filter((m): m is string => typeof m === 'string') : [],
    nuxt: isObject(meta.nuxt) ? meta.nuxt : {},
    peerDependencies: isObject(pkg.peerDependencies) ? (pkg.peerDependencies as Record<string, string>) : {},
    dependencies: isObject(pkg.dependencies) ? (pkg.dependencies as Record<string, string>) : {},
    checkedWith: isObject(meta.checkedWith) ? (meta.checkedWith as Record<string, string>) : {},
    overrides: isObject(meta.overrides) ? Object.fromEntries(Object.entries(meta.overrides).filter(([, v]) => typeof v === 'string')) as Record<string, string> : {},
  }
}

// ── merging the designs' options ─────────────────────────────────────────────

/** The parts `@nuxtjs/seo` brings itself. */
export const SEO_PARTS = ['nuxt-site-config', 'nuxt-seo-utils', 'nuxt-schema-org', 'nuxt-og-image', '@nuxtjs/sitemap', '@nuxtjs/robots', 'nuxt-link-checker']

export interface MergedOptions {
  modules: string[]
  /** The nuxt.config.ts keys the designs' options make (without `extends`, `modules`, `compatibilityDate`, `devtools`). */
  options: Record<string, any>
  designs: DesignEntry[]
  warnings: string[]
}

const stable = (v: unknown): string => JSON.stringify(v, (_k, x) => (isObject(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x))
const same = (a: unknown, b: unknown) => stable(a) === stable(b)
const union = <T>(lists: (T[] | undefined)[]): T[] => {
  const seen = new Set<string>()
  const out: T[] = []
  for (const list of lists) for (const item of list ?? []) { const k = String(item); if (!seen.has(k)) { seen.add(k); out.push(item) } }
  return out
}
const asList = (v: unknown): any[] | undefined => (v === undefined ? undefined : Array.isArray(v) ? v : [v])

interface Source<T = any> { id: string; value: T }
const setBy = (sources: Source[], key: string): Source[] => sources.filter((s) => isObject(s.value) && s.value[key] !== undefined).map((s) => ({ id: s.id, value: (s.value as any)[key] }))

/** Several designs set the same thing: equal values are fine, objects merge key by key, otherwise the first design wins and the host says so. */
function mergeLoose(path: string, sources: Source[], warnings: string[]): any {
  if (sources.length === 1) return sources[0]!.value
  if (sources.every((s) => isObject(s.value))) {
    const out: Record<string, any> = {}
    for (const key of union(sources.map((s) => Object.keys(s.value)))) out[key] = mergeLoose(`${path}.${key}`, setBy(sources, key), warnings)
    return out
  }
  const first = sources[0]!
  const others = sources.filter((s) => !same(s.value, first.value))
  if (others.length) warnings.push(`${path} is set differently by ${[first, ...others].map((s) => `"${s.id}"`).join(' and ')}; "${first.id}" is used.`)
  return first.value
}

/** A key every design that sets it must set to the same value. */
function mergeEqual(path: string, sources: Source[]): any {
  const first = sources[0]!
  const other = sources.find((s) => !same(s.value, first.value))
  if (other) throw new HostError(`${path} must be the same in every design that sets it, but "${first.id}" and "${other.id}" differ (${stable(first.value)} / ${stable(other.value)}).`)
  return first.value
}

/** Like mergeEqual, key by key: a design that leaves a key out does not clash with one that sets it (the key is then used by all). */
function mergeEqualKeys(path: string, sources: Source[]): Record<string, any> {
  const out: Record<string, any> = {}
  for (const key of union(sources.map((s) => (isObject(s.value) ? Object.keys(s.value) : [])))) out[key] = mergeEqual(`${path}.${key}`, setBy(sources, key))
  return out
}

/**
 * A setting the build holds once for every design, so every design must have it the same: a key one design
 * sets and another leaves out counts as different (the one that leaves it out would get the other's value).
 * Objects are compared key by key so the message names the key.
 */
function mergeSame(path: string, all: Source[]): any {
  const defined = all.filter((s) => s.value !== undefined)
  if (defined.every((s) => isObject(s.value)) && defined.length) {
    const out: Record<string, any> = {}
    for (const key of union(defined.map((s) => Object.keys(s.value)))) {
      const v = mergeSame(`${path}.${key}`, all.map((s) => ({ id: s.id, value: isObject(s.value) ? s.value[key] : undefined })))
      if (v !== undefined) out[key] = v
    }
    return out
  }
  const first = all[0]!
  const other = all.find((s) => !same(s.value, first.value))
  if (other) {
    const show = (v: unknown) => (v === undefined ? 'not set' : stable(v))
    throw new HostError(`${path} must be the same in every design of one build (it is applied to all their sites), but "${first.id}" has it ${show(first.value)} and "${other.id}" has it ${show(other.value)}.`)
  }
  return first.value
}

function fontNames(fonts: unknown): string[] {
  if (!isObject(fonts)) return []
  return (asList(fonts.families) ?? []).map((f) => (typeof f === 'string' ? f : isObject(f) ? f.name : undefined)).filter((n): n is string => typeof n === 'string')
}

/** The colour names Nuxt UI v4 gives CSS variables to when `ui.theme.colors` is not set (`neutral` is always there on top). */
const NUXT_UI_DEFAULT_COLORS = ['primary', 'secondary', 'success', 'info', 'warning', 'error']

function mergeIcon(sources: Source[], designRoots: string[], designCount: number, warnings: string[]): Record<string, any> {
  const clientBundles = setBy(sources, 'clientBundle')
  const serverBundles = setBy(sources, 'serverBundle')
  const rest = sources.map((s) => ({ id: s.id, value: Object.fromEntries(Object.entries(s.value ?? {}).filter(([k]) => k !== 'clientBundle' && k !== 'serverBundle' && k !== 'mode')) })).filter((s) => Object.keys(s.value).length)
  const out: Record<string, any> = rest.length ? mergeLoose('icon', rest, warnings) : {}
  // `mode` is build-wide; mergeDesignOptions warns when designs differ, the first design that sets it is used.
  const mode = setBy(sources, 'mode')[0]
  if (mode) out.mode = mode.value
  const client: Record<string, any> = {}
  const clientRest = clientBundles.map((s) => ({ id: s.id, value: Object.fromEntries(Object.entries(s.value).filter(([k]) => !['icons', 'sizeLimitKb', 'scan'].includes(k))) })).filter((s) => Object.keys(s.value).length)
  if (clientRest.length) Object.assign(client, mergeLoose('icon.clientBundle', clientRest, warnings))
  const icons = union(clientBundles.map((s) => asList(s.value.icons)))
  if (icons.length) client.icons = icons
  const limits = clientBundles.map((s) => s.value.sizeLimitKb).filter((n): n is number => typeof n === 'number')
  if (limits.length) client.sizeLimitKb = Math.max(...limits)
  client.scan = { globInclude: designRoots.map((root) => `${root}/**/*.{vue,jsx,tsx,md,mdc,mdx}`) }
  out.clientBundle = client
  // The server's bundle answers for icons a page names that no client bundle holds (a template's come
  // from its content). A design that turns it off brings its icons in its client bundle and still works
  // with it on (its icons are then served by the site, never by the icon API); turning it off for the
  // build would send another design's icons to the icon API. So it is off only when every design turns it off.
  if (serverBundles.length === designCount && serverBundles.every((s) => s.value === false)) out.serverBundle = false
  else {
    const on = serverBundles.filter((s) => s.value !== false)
    if (on.length) out.serverBundle = mergeLoose('icon.serverBundle', on, warnings)
  }
  return out
}

/**
 * What one build holds of the designs' options (docs/enclosures-plan.md 5.6): the modules, the
 * options of each module merged (conflicts that cannot be settled are errors, the rest warnings),
 * and the `tinyzooDesigns` option the module reads.
 */
export function mergeDesignOptions(designs: DesignInput[], host: { id: string; build?: string }): MergedOptions {
  if (!designs.length) throw new HostError('There are no designs to merge.')
  const warnings: string[] = []
  const nuxts: Source[] = designs.map((d) => ({ id: d.id, value: d.nuxt }))
  const pick = (key: string) => setBy(nuxts, key)

  let modules = union(designs.map((d) => d.modules)).filter((m) => m !== 'tinyzoo/designs')
  if (modules.includes('@nuxtjs/seo')) modules = modules.filter((m) => !SEO_PARTS.includes(m))
  modules = ['tinyzoo/designs', ...modules]
  const has = (name: string) => modules.includes(name)

  const options: Record<string, any> = {}
  const fonts = pick('fonts')
  if (fonts.length) options.fonts = mergeFontOptions(fonts, warnings)
  const rootOf = (d: DesignInput) => d.entry?.root ?? `designs/${d.id}`
  const icon = pick('icon')
  // `icon.mode` ('css' | 'svg') is build-wide; a design that sets none has the module's default.
  const modes = designs.map((d) => ({ id: d.id, mode: isObject(d.nuxt.icon) ? d.nuxt.icon.mode : undefined }))
  if (new Set(modes.map((m) => m.mode)).size > 1) {
    const label = (m: { id: string; mode: unknown }) => `"${m.id}" has ${m.mode === undefined ? 'none (the module default)' : stable(m.mode)}`
    const used = modes.find((m) => m.mode !== undefined)
    warnings.push(`icon.mode is set differently by ${modes.map(label).join(' and ')}; ${used ? `${stable(used.mode)} (of "${used.id}")` : 'the module default'} is used for the whole build.`)
  }
  if (icon.length || has('@nuxt/icon') || has('@nuxt/ui')) options.icon = mergeIcon(icon, [...new Set(designs.flatMap((d) => [rootOf(d), ...(d.entry?.layers ?? [])]))], designs.length, warnings)

  const og = pick('ogImage')
  if (og.length) {
    const subsets = union(og.map((s) => asList(s.value.fontSubsets)))
    const defaults = og.filter((s) => s.value.defaults !== undefined).map((s) => ({ id: s.id, value: s.value.defaults }))
    const rest = mergeSame('ogImage', designs.map((d) => ({ id: d.id, value: isObject(d.nuxt.ogImage) ? Object.fromEntries(Object.entries(d.nuxt.ogImage).filter(([k]) => k !== 'fontSubsets' && k !== 'defaults')) : d.nuxt.ogImage })))
    options.ogImage = { ...(isObject(rest) ? rest : {}), ...(subsets.length ? { fontSubsets: subsets } : {}), ...(defaults.length ? { defaults: mergeEqualKeys('ogImage.defaults', defaults) } : {}) }
  }

  const color = pick('colorMode')
  if (color.length) {
    // The default mode (`preference`) is each design's own at run time (a design that sets none gets the
    // module's default, as alone), so the build holds none; the rest must agree.
    const rest = (v: any) => Object.fromEntries(Object.entries(v ?? {}).filter(([k]) => k !== 'preference'))
    if (Object.keys(rest(color[0]!.value)).length) options.colorMode = rest(color[0]!.value)
    const other = color.find((s) => !same(rest(s.value), rest(color[0]!.value)))
    if (other) warnings.push(`colorMode is set differently by "${color[0]!.id}" and "${other.id}" (beyond its preference, which each design keeps); "${color[0]!.id}" is used.`)
  }
  // What one build holds once cannot differ between its designs. Per key: `ui.theme.colors` is a list of
  // colour names (a union grants nothing site-specific); robots' rules are applied per request from the
  // design's own `disallow` (below); the rest must be identical in every design, or the build stops.
  const all = (key: string, pickFrom: (nuxt: Record<string, any>) => unknown = (n) => n[key]): Source[] => designs.map((d) => ({ id: d.id, value: pickFrom(d.nuxt) }))
  // A design that sets no `ui.theme.colors` has Nuxt UI's default list, so the union starts from it for that design.
  const colors = union(designs.map((d) => (d.nuxt.ui?.theme?.colors === undefined ? NUXT_UI_DEFAULT_COLORS : asList(d.nuxt.ui.theme.colors))))
  const colorsDiffer = designs.some((d) => d.nuxt.ui?.theme?.colors !== undefined)
  // `ui.fonts` only says whether Nuxt UI installs @nuxt/fonts for the build; a design that turns it off
  // brings its own font setup, which still works with it on. So it is off only when every design turns it off.
  const ui = mergeSame('ui', all('ui', (n) => (isObject(n.ui) ? { ...Object.fromEntries(Object.entries(n.ui).filter(([k]) => k !== 'fonts')), ...(isObject(n.ui.theme) ? { theme: Object.fromEntries(Object.entries(n.ui.theme).filter(([k]) => k !== 'colors')) } : {}) } : n.ui)))
  const uiOut: Record<string, any> = isObject(ui) ? { ...ui } : {}
  if (colorsDiffer && colors.length) uiOut.theme = { ...(isObject(uiOut.theme) ? uiOut.theme : {}), colors }
  if (designs.length && designs.every((d) => d.nuxt.ui?.fonts === false)) uiOut.fonts = false
  if (Object.keys(uiOut).length) options.ui = uiOut
  for (const key of ['sitemap', 'schemaOrg', 'seo', 'image']) {
    const v = mergeSame(key, all(key))
    if (v !== undefined) options[key] = v
  }
  // robots: each design's rules (`disallow`) are applied per request (the build holds them together); everything else the module is given (`header`, `sitemap`, …) is read once by the module, not per site, so it must be the same.
  const robotsOf = (n: Record<string, any>) => (isObject(n.robots) ? n.robots : {})
  // `sitemap` lists paths on the site's own address, so the build lists them all (an absolute address
  // would name one site on every site's robots.txt: refused). `header` and `robotsDisabledValue` only say
  // how a site that is not to be indexed is marked (whether a site is indexed comes from the site, not its design).
  const PER_SITE_ROBOTS = ['disallow', 'sitemap', 'header', 'robotsDisabledValue']
  const robotsRest = mergeSame('robots', all('robots', (n) => (isObject(n.robots) ? Object.fromEntries(Object.entries(n.robots).filter(([k]) => !PER_SITE_ROBOTS.includes(k))) : n.robots)))
  const disallow = union(designs.map((d) => asList(robotsOf(d.nuxt).disallow)))
  const sitemaps = union(designs.map((d) => asList(robotsOf(d.nuxt).sitemap)))
  for (const d of designs) {
    for (const path of asList(robotsOf(d.nuxt).sitemap) ?? []) if (typeof path !== 'string' || !path.startsWith('/')) throw new HostError(`robots.sitemap of "${d.id}" names ${stable(path)}; in an enclosure it must be a path on the site's own address (like /sitemap.xml).`)
  }
  // `header` and `robotsDisabledValue` are kept when every design sets the same (a build of one design, a site
  // alone, always does); otherwise every site gets the module's default, and the build says so.
  const robotsMarks: Record<string, unknown> = {}
  for (const key of ['header', 'robotsDisabledValue']) {
    const values = designs.map((d) => robotsOf(d.nuxt)[key])
    if (values.every((v) => v === undefined)) continue
    if (values.every((v) => v !== undefined && stable(v) === stable(values[0]))) robotsMarks[key] = values[0]
    else for (const d of designs) if (robotsOf(d.nuxt)[key] !== undefined) warnings.push(`robots.${key} of "${d.id}" is not used in an enclosure whose designs do not all set the same: every site gets the module's default.`)
  }
  if ((isObject(robotsRest) && Object.keys(robotsRest).length) || disallow.length || sitemaps.length || Object.keys(robotsMarks).length) options.robots = { ...(isObject(robotsRest) ? robotsRest : {}), ...robotsMarks, ...(sitemaps.length ? { sitemap: sitemaps } : {}), ...(disallow.length ? { disallow } : {}) }

  const cms = pick('cms')
  if (cms.length) {
    const merged: Record<string, any> = {}
    for (const key of union(cms.map((s) => (isObject(s.value) ? Object.keys(s.value) : [])))) merged[key] = mergeEqual(`cms.${key}`, setBy(cms, key))
    options.cms = merged
  }
  // linkChecker and skewProtection act at build time or in development and grant nothing site-specific: off when any design
  // turns it off (`false` or `{ enabled: false }`); otherwise every design must set the same.
  const off = (v: unknown) => v === false || (isObject(v) && v.enabled === false)
  for (const key of ['linkChecker', 'skewProtection']) {
    const s = pick(key)
    if (s.some((x) => off(x.value))) options[key] = false
    else if (s.length) options[key] = mergeSame(key, all(key))
  }

  const transpile = union(designs.map((d) => asList(d.nuxt.build?.transpile)))
  if (transpile.length) options.build = { transpile }
  // runtimeConfig.public is not in the build at all: each design's values reach its own sites only (the design's entry below,
  // laid over the process's settings and under the site's row, per request), so the page of one site never carries another's.

  const entries: DesignEntry[] = designs.map((d) => ({
    id: d.id,
    root: rootOf(d),
    ...(d.nuxt.css !== undefined ? { css: asList(d.nuxt.css) as string[] } : {}),
    ...(d.nuxt.app?.head !== undefined ? { head: d.nuxt.app.head } : {}),
    ...(d.nuxt.site !== undefined ? { site: d.nuxt.site } : {}),
    // The typefaces the design itself declares, as it declares them: drawn from its own stylesheets, with
    // its own weights, styles and source even where another design names the same family (designs/fonts.ts).
    ...(fontNames(d.nuxt.fonts).length ? { fonts: d.nuxt.fonts } : {}),
    ...(d.nuxt.runtimeConfig?.public !== undefined ? { public: d.nuxt.runtimeConfig.public } : {}),
    // robots.txt is made per request, so each design keeps its own list (the merged one above is only the build's).
    ...(asList(d.nuxt.robots?.disallow) ? { robotsDisallow: asList(d.nuxt.robots.disallow) as string[] } : {}),
    // The default colour mode is each design's own (the page's colour-mode script gets it per site).
    ...(typeof d.nuxt.colorMode?.preference === 'string' ? { colorMode: { preference: d.nuxt.colorMode.preference } } : {}),
    // The modules its own build lists: what some add to every page reaches only its sites (designs/modules.ts).
    modules: d.modules,
    ...d.entry,
  }))
  options.tinyzooDesigns = { host: { id: host.id, ...(host.build ? { build: host.build } : {}) }, designs: entries }
  return { modules, options, designs: entries, warnings }
}

// ── the files of the app ─────────────────────────────────────────────────────

export const COMPATIBILITY_DATE = '2026-11-01'

export function renderNuxtConfig(merged: MergedOptions): string {
  // No server source maps: they cost about a quarter of the build's memory (5.1 → 3.9 GB for one site) and a sixth of its time.
  const config = { extends: ['tinyzoo/layer'], modules: merged.modules, compatibilityDate: COMPATIBILITY_DATE, devtools: { enabled: false }, sourcemap: { server: false, client: false }, ...merged.options }
  return `// Written by \`tinyzoo host build\` (experimental). Change the host list, not this file.\nexport default defineNuxtConfig(${JSON.stringify(config, null, 2)})\n`
}

/** The app's cms.config.ts: each design's content model under its id (`designs` ids, or `{ id, root }` with the design's folder relative to the app). */
export function renderCmsConfig(designs: (string | { id: string; root: string })[]): string {
  const all = designs.map((d) => (typeof d === 'string' ? { id: d, root: `designs/${d}` } : d))
  return [
    '// Written by `tinyzoo host build` (experimental). Change the host list, not this file.',
    "import { defineModels } from 'tinyzoo'",
    ...all.map((d, i) => `import * as d_${i} from './${d.root}/cms.config'`),
    '',
    'export const models = defineModels({',
    ...all.map((d, i) => `  ${JSON.stringify(d.id)}: { config: d_${i}, migrations: '${d.root}/server/db/migrations' },`),
    '})',
    '',
  ].join('\n')
}

export type HostPackageManager = 'pnpm' | 'npm'

/** The dependencies of the app: tinyzoo, the designs, and what the designs ask for. First range wins. */
export function mergeDependencies(designs: DesignInput[], base: Record<string, string>, warnings: string[]): Record<string, string> {
  const out: Record<string, string> = { ...base }
  const from: Record<string, string> = {}
  for (const d of designs) {
    for (const [name, range] of [...Object.entries(d.peerDependencies ?? {}), ...Object.entries(d.dependencies ?? {})]) {
      if (name === 'tinyzoo' || name in base) continue
      if (!(name in out)) { out[name] = range; from[name] = d.id }
      else if (out[name] !== range) warnings.push(`${name}: "${d.id}" asks for ${range}, "${from[name]}" for ${out[name]}; ${out[name]} is used.`)
    }
  }
  // The exact version every design that names a package was checked with, when they agree: the enclosure runs what the sites ran.
  for (const name of Object.keys(out)) {
    if (name in base) continue
    const naming = designs.filter((d) => name in (d.peerDependencies ?? {}) || name in (d.dependencies ?? {}))
    const versions = new Set(naming.map((d) => d.checkedWith?.[name]))
    if (versions.size === 1 && [...versions][0]) out[name] = [...versions][0]!
    else if (naming.length > 1 && naming.some((d) => d.checkedWith?.[name])) warnings.push(`${name}: the designs were checked with different versions (${naming.map((d) => `${d.id} ${d.checkedWith?.[name] ?? '?'}`).join(', ')}); the range ${out[name]} is used.`)
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)))
}

/** The designs' overrides, for the whole app. First one wins; a design that forces another version is named in the warnings. */
export function mergeOverrides(designs: DesignInput[], warnings: string[]): Record<string, string> {
  const out: Record<string, string> = {}
  const from: Record<string, string> = {}
  for (const d of designs) {
    for (const [name, range] of Object.entries(d.overrides ?? {})) {
      if (!(name in out)) { out[name] = range; from[name] = d.id }
      else if (out[name] !== range) warnings.push(`override ${name}: "${d.id}" forces ${range}, "${from[name]}" ${out[name]}; ${out[name]} is used, so "${d.id}" builds with another version than it was checked with.`)
    }
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)))
}

/** The share-image renderers the designs' components/OgImage files name (`Hero.satori.vue` → satori). */
export function shareImageRenderers(designDirs: string[]): string[] {
  const found = new Set<string>()
  for (const dir of designDirs) {
    const og = join(dir, 'app', 'components', 'OgImage')
    if (!existsSync(og)) continue
    for (const f of readdirSync(og)) {
      const m = /\.(satori|takumi|browser)\.vue$/.exec(f)
      if (m) found.add(m[1]!)
    }
  }
  return [...found].sort()
}

/** The site's own pnpm lockfile, as a design package carries it. */
export const DESIGN_LOCK = 'design-lock.yaml'

export const BUILD_SCRIPT_ALLOWED = ['esbuild', '@parcel/watcher', 'sharp', 'vue-demi']

export function renderAppPackageJson(input: { id: string; dependencies: Record<string, string>; packageManager: HostPackageManager; pnpmVersion?: string; overrides?: Record<string, string> }, warnings: string[] = []): string {
  const overrides = input.overrides ?? {}
  const pkg: Record<string, unknown> = {
    name: `tinyzoo-host-${input.id}`,
    private: true,
    type: 'module',
    scripts: { build: 'nuxt build', start: 'node .output/server/index.mjs' },
    dependencies: input.dependencies,
  }
  if (input.packageManager === 'pnpm') {
    pkg.pnpm = { onlyBuiltDependencies: BUILD_SCRIPT_ALLOWED, ...(Object.keys(overrides).length ? { overrides } : {}) }
    if (input.pnpmVersion) pkg.packageManager = `pnpm@${input.pnpmVersion}`
  }
  else {
    // npm reads a plain `name: version`; pnpm's `parent>child` and `name@range` selectors it does not.
    const plain = Object.fromEntries(Object.entries(overrides).filter(([name]) => /^(@[^/@]+\/)?[^/@>]+$/.test(name)))
    for (const name of Object.keys(overrides)) if (!(name in plain)) warnings.push(`override ${name}: npm cannot read this selector; build with pnpm to keep it.`)
    if (Object.keys(plain).length) pkg.overrides = plain
  }
  return `${JSON.stringify(pkg, null, 2)}\n`
}

export function renderDockerfile(pm: HostPackageManager, registries: Record<string, string> | undefined): string {
  const args = Object.keys(registries ?? {}).map((s) => tokenVariable(s))
  const lock = pm === 'pnpm' ? 'pnpm-lock.yaml' : 'package-lock.json'
  const install = pm === 'pnpm' ? 'RUN pnpm install --frozen-lockfile --ignore-workspace' : 'RUN npm ci --no-audit --no-fund'
  const build = pm === 'pnpm' ? 'RUN pnpm exec nuxt build' : 'RUN npx nuxt build'
  return [
    '# Written by `tinyzoo host build` (experimental). Change the host list, not this file.',
    '# The build context is this folder alone: the app, packs/ (every file: tarball of the list) and the lockfile.',
    '# designs/ is not in it (.dockerignore): host-designs.mjs makes it from the installed packages, as the build here did.',
    '# Registry tokens are build arguments of the first stage only (docker build --build-arg NAME): the final image has none.',
    'FROM node:24-slim AS build',
    'WORKDIR /app',
    'ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 CI=1 NODE_OPTIONS=--max-old-space-size=6144',
    ...(pm === 'pnpm' ? ['RUN corepack enable'] : []),
    ...args.map((a) => `ARG ${a}`),
    '# Dependencies first, so a change in a design\'s code reuses the installed layer.',
    `COPY package.json ${lock} .npmrc ./`,
    'COPY packs ./packs',
    install,
    `COPY ${DESIGNS_SCRIPT} ./`,
    `RUN node ${DESIGNS_SCRIPT}`,
    'COPY . .',
    build,
    '',
    'FROM node:24-slim',
    'WORKDIR /app',
    '# Multi-tenant mode is what this image is for; the site directory and the secrets come from the environment.',
    'ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 NUXT_CMS_TENANCY_MODE=multi NUXT_SESSION_NAME=__Host-tinyzoo',
    'COPY --from=build /app/.output ./.output',
    '# What went into this build (the list, the resolved versions): read it with `docker run --rm <image> cat host-build.json`.',
    'COPY --from=build /app/host-build.json ./host-build.json',
    '# Runs as a user without a home and with a read-only file system, as on Pushbase: media go to each site\'s storage,',
    '# uploads are staged in TMPDIR (/tmp), which must be writable.',
    'USER 65532:65532',
    'EXPOSE 3000',
    '# Asked by IP, the health check is the process\'s own (not a site\'s): it answers once the site directory is read.',
    'HEALTHCHECK --interval=10s --timeout=3s --start-period=30s --retries=3 \\',
    `  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health/ready').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]`,
    'CMD ["node", ".output/server/index.mjs"]',
    '',
  ].join('\n')
}

export const GITIGNORE = 'node_modules\n.nuxt\n.output\n.data\n.env*\n'
// (`**/`: Docker matches a bare name at the context's root only, and a template's own folder has its own .env.
// `designs` is the root folder alone, on purpose: the designs are made again in the image, and a carried
// template's folder under templates/ may have a folder of that name, which stays.)
export const DOCKERIGNORE = '**/node_modules\n**/.nuxt\n**/.output\n**/.data\n**/.env*\n**/.git\ndesigns\n'

/**
 * The folder `designs/<id>` of a build is the design's installed package without its node_modules. The Docker
 * build makes it again from the install instead of taking it from the context, which would carry every design
 * twice (as the tarball in packs/ and unpacked). A plain script that needs nothing but Node, so it does not
 * depend on the tinyzoo that is installed in the image.
 */
export const DESIGNS_SCRIPT = 'host-designs.mjs'

export function renderDesignsScript(designs: Record<string, string>): string {
  return [
    '// Written by `tinyzoo host build` (experimental). Makes designs/<id> from the installed design packages,',
    "// the way the build did: the package's real folder without any node_modules, links followed.",
    "import { cpSync, realpathSync, rmSync } from 'node:fs'",
    "import { join, relative, resolve } from 'node:path'",
    '',
    `const designs = ${JSON.stringify(designs, null, 2)}`,
    '',
    'const app = resolve(process.argv[2] ?? process.cwd())',
    "rmSync(join(app, 'designs'), { recursive: true, force: true })",
    'for (const [id, name] of Object.entries(designs)) {',
    '  let from',
    "  try { from = realpathSync(join(app, 'node_modules', name)) }",
    '  catch { console.error(`design "${id}": ${name} is not installed in ${app}/node_modules`); process.exit(1) }',
    "  cpSync(from, join(app, 'designs', id), { recursive: true, dereference: true, filter: (src) => !/(^|[\\\\/])node_modules([\\\\/]|$)/.test(relative(from, src)) })",
    '}',
    '',
  ].join('\n')
}

// ── the lockfile: what was resolved ──────────────────────────────────────────

/** `{ integrity, tarball }` of `name@version` in a pnpm lockfile (text) or an npm one (JSON text); best effort. */
export function lockResolution(lock: string, name: string, version: string): { integrity?: string; resolved?: string } {
  try {
    if (lock.trimStart().startsWith('{')) {
      const entry = (JSON.parse(lock) as any).packages?.[`node_modules/${name}`]
      return { ...(entry?.integrity ? { integrity: entry.integrity } : {}), ...(entry?.resolved ? { resolved: entry.resolved } : {}) }
    }
    const lines = lock.split('\n')
    const clean = (l: string) => l.replace(/['"]/g, '').trim()
    // A package from the registry is `name@1.0.0:`, one from a file `name@file:../x.tgz:` (its version is a line of its block).
    const at = lines.findIndex((l, i) => {
      if (!/^ {2}\S/.test(l) || !clean(l).startsWith(`${name}@`) || clean(l).includes('(') || !clean(l).endsWith(':')) return false
      const block = lines.slice(i + 1, i + 6)
      return clean(l) === `${name}@${version}:` || (block.some((b) => b.trim().startsWith('resolution:')) && block.some((b) => b.trim() === `version: ${version}`))
    })
    if (at < 0) return {}
    const res = lines.slice(at + 1, at + 6).find((l) => l.trim().startsWith('resolution:')) ?? ''
    const integrity = /integrity:\s*([^,}\s]+)/.exec(res)?.[1]
    const tarball = /tarball:\s*([^,}\s]+)/.exec(res)?.[1]
    return { ...(integrity ? { integrity } : {}), ...(tarball ? { resolved: tarball } : {}) }
  }
  catch { return {} }
}

// ── the command ──────────────────────────────────────────────────────────────

export interface HostIo {
  cwd: string
  env: NodeJS.ProcessEnv
  log: (line: string) => void
}

export interface HostBuildArgs {
  list?: string
  /** `--site`: the site's folder ('' is the current one). */
  site?: string
  /** `--tinyzoo` (with `--site`): a version or a file: spec. */
  tinyzoo?: string
  out?: string
  build: boolean
  packageManager: HostPackageManager
}

export function parseHostArgs(argv: string[]): HostBuildArgs {
  const args: HostBuildArgs = { build: true, packageManager: 'pnpm' }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!
    const value = (name: string) => {
      if (a === name) { const v = argv[++i]; if (!v || v.startsWith('--')) throw new HostError(`${name} needs a value.`, 2); return v }
      return a.slice(name.length + 1)
    }
    if (a === '--out' || a.startsWith('--out=')) args.out = value('--out')
    else if (a === '--site') { const next = argv[i + 1]; args.site = next && !next.startsWith('--') ? (i++, next) : '' }
    else if (a.startsWith('--site=')) args.site = a.slice(7)
    else if (a === '--tinyzoo' || a.startsWith('--tinyzoo=')) args.tinyzoo = value('--tinyzoo')
    else if (a === '--no-build') args.build = false
    else if (a === '--package-manager' || a.startsWith('--package-manager=')) {
      const pm = value('--package-manager')
      if (pm !== 'pnpm' && pm !== 'npm') throw new HostError(`--package-manager is pnpm or npm (got "${pm}").`, 2)
      args.packageManager = pm
    }
    else if (a.startsWith('--')) throw new HostError(`Unknown flag "${a}".\n${HOST_USAGE}`, 2)
    else if (!args.list) args.list = a
    else throw new HostError(`Unexpected argument "${a}".\n${HOST_USAGE}`, 2)
  }
  if (args.site !== undefined && args.list) throw new HostError(`--site and a list are two ways to name what to build, use one.\n${HOST_USAGE}`, 2)
  if (args.tinyzoo !== undefined && args.site === undefined) throw new HostError(`--tinyzoo goes with --site (a list names its tinyzoo itself).\n${HOST_USAGE}`, 2)
  if (args.site === undefined && !args.list) throw new HostError(HOST_USAGE, 2)
  return args
}

/** `tinyzoo host <build>`; returns the exit code. */
export async function hostCommand(argv: string[], io: HostIo): Promise<number> {
  try {
    if (argv[0] === 'context') {
      await (await import('./host-context')).hostContext(argv.slice(1), io)
      return 0
    }
    if (argv[0] !== 'build') throw new HostError(HOST_USAGE, 2)
    const args = parseHostArgs(argv.slice(1))
    await (args.site !== undefined ? hostSite(args, io) : hostBuild(args, io))
    return 0
  }
  catch (e) {
    const err = e instanceof DesignPackError ? new HostError(e.message, e.code) : e
    if (!(err instanceof HostError)) throw err
    console.error(err.message.startsWith('usage:') ? err.message : `✗ ${err.message}`)
    return err.code
  }
}

function run(io: HostIo, cmd: string, args: string[], cwd: string, what: string) {
  io.log(`$ ${cmd} ${args.join(' ')}`)
  const res = spawnSync(cmd, args, { cwd, env: io.env, stdio: 'inherit' })
  if (res.error) throw new HostError(`${what}: could not run ${cmd}: ${res.error.message}`)
  if (res.status !== 0) throw new HostError(`${what} failed (${cmd} exited with ${res.status}).`)
}

const readJson = (file: string) => JSON.parse(readFileSync(file, 'utf8')) as Record<string, any>

/** The package.json of an installed package, from the app's node_modules. */
function installed(out: string, name: string): { dir: string; pkg: Record<string, any> } | undefined {
  const dir = join(out, 'node_modules', name)
  if (!existsSync(join(dir, 'package.json'))) return undefined
  return { dir: realpathSync(dir), pkg: readJson(join(dir, 'package.json')) }
}

/** The `name` of a package from a file: spec (a tarball or a folder), relative to the list's folder. */
function nameOfFileSpec(abs: string): string {
  if (!existsSync(abs)) throw new HostError(`${abs} does not exist.`)
  if (!/\.(tgz|tar\.gz)$/.test(abs)) return String(readJson(join(abs, 'package.json')).name)
  const res = spawnSync('tar', ['-xzOf', abs, 'package/package.json'], { encoding: 'utf8' })
  if (res.status !== 0) throw new HostError(`${abs} is not a package tarball (no package/package.json in it).`)
  return String(JSON.parse(res.stdout).name)
}

function pnpmVersion(): string | undefined {
  const res = spawnSync('pnpm', ['--version'], { encoding: 'utf8' })
  return res.status === 0 ? res.stdout.trim() : undefined
}

// ── templates ────────────────────────────────────────────────────────────────

/** What the template kit (templates/kit/designs.ts) says about carrying a template. */
interface KitApi {
  templateDesign: (id: string, fonts: unknown, templatesDir: string) => DesignEntry
  enclosureFonts: (fonts: unknown) => Record<string, unknown>
  TEMPLATE_MODULES: string[]
  TEMPLATE_TRANSPILE: string[]
}

export const COPY_SKIP = /(^|[\\/])(node_modules|\.nuxt|\.nuxt-types|\.output|\.data|dist|\.git|\.env[^\\/]*)([\\/]|$)/

/**
 * Whether a file of a template's folder (`rel`: its path inside the folder) is copied into a host
 * build. A template's `seed/` is its demo content (texts and photographs): the account app uploads it
 * into a new site, and the running app never reads it, so it stays out of the build (the photographs
 * alone are about 160 MB of the templates, and Pushbase refuses uploads above roughly 150 MB).
 */
export function templateCopies(rel: string): boolean {
  return !COPY_SKIP.test(rel) && rel !== 'tsconfig.json' && !/^seed([\\/]|$)/.test(rel)
}

/**
 * A template's entry with its paths relative to the app (the app can be built on another machine,
 * a Docker build): its folder and the kit's from the app's root, its stylesheets from its own folder.
 */
export function portableEntry(entry: DesignEntry, appDir: string): DesignEntry {
  const root = resolve(appDir, entry.root)
  const fromRoot = (file: string) => (file.startsWith(`${root}/`) && file.startsWith(`${join(root, 'app')}/`) ? `~/${relative(join(root, 'app'), file)}` : `~~/${relative(root, file)}`)
  return {
    ...entry,
    root: relative(appDir, root),
    ...(entry.layers ? { layers: entry.layers.map((l) => relative(appDir, resolve(appDir, l))) } : {}),
    ...(entry.css ? { css: entry.css.map((c) => (c.startsWith('/') ? fromRoot(c) : c)) } : {}),
    ...(entry.stylesheets ? { stylesheets: Object.fromEntries(Object.entries(entry.stylesheets).map(([k, c]) => [k, c.startsWith('/') ? fromRoot(c) : c])) } : {}),
  }
}

/**
 * The templates of a host list: the kit and every template of the checkout copied to `templates/`
 * (the stylesheet the templates share names them all), `@tinyzoo/client` of the checkout to
 * `packages/client`, and one design input per carried template, made by the kit.
 */
async function templateInputs(list: HostList, listDir: string, out: string): Promise<{ inputs: DesignInput[]; ids: string[]; from: string; commit?: string }> {
  const from = resolve(listDir, list.templates!.from)
  const kit = join(from, 'kit')
  if (!existsSync(join(kit, 'designs.ts'))) throw new HostError(`${from} is not the templates folder of a tinyzoo checkout (it has no kit/designs.ts).`)
  // (a template is a folder with looks and a content model; the kit has looks only)
  const all = readdirSync(from).filter((n) => n !== 'kit' && existsSync(join(from, n, 'looks.ts')) && existsSync(join(from, n, 'cms.config.ts'))).sort()
  const ids = list.templates!.designs === 'all' ? all : list.templates!.designs
  for (const id of ids) if (!all.includes(id)) throw new HostError(`templates.designs: ${from} has no template "${id}" (it has: ${all.join(', ')}).`)
  rmSync(join(out, 'templates'), { recursive: true, force: true })
  // (not a template's own tsconfig.json: it names the .nuxt folder of the template's own build, which the copy does not have; not its seed/ either, see templateCopies)
  for (const name of ['kit', ...all]) cpSync(join(from, name), join(out, 'templates', name), { recursive: true, filter: (src) => templateCopies(relative(join(from, name), src)) })
  const client = join(from, '..', 'packages', 'client')
  rmSync(join(out, 'packages'), { recursive: true, force: true })
  if (existsSync(join(client, 'package.json'))) cpSync(client, join(out, 'packages', 'client'), { recursive: true, filter: (src) => !COPY_SKIP.test(relative(client, src)) })

  const jiti = createJiti(join(out, 'templates', 'kit', 'designs.ts'), { interopDefault: true, moduleCache: false, fsCache: false })
  const api = await jiti.import<KitApi>(join(out, 'templates', 'kit', 'designs.ts'))
  const kitPkg = readJson(join(kit, 'package.json'))
  const workspace = (deps: Record<string, string>, root: string): Record<string, string> => Object.fromEntries(Object.entries(deps).flatMap(([name, range]) => {
    if (!range.startsWith('workspace:')) return [[name, range]]
    if (name === 'tinyzoo') return [[name, range]]
    if (name === kitPkg.name) return [[name, 'link:./templates/kit']]
    if (name === '@tinyzoo/client' && existsSync(join(out, 'packages', 'client'))) return [[name, 'link:./packages/client']]
    throw new HostError(`${root}: "${name}" is a workspace package the host cannot install (${range}).`)
  }))
  const inputs: DesignInput[] = []
  for (const id of ids) {
    const root = join(from, id)
    const pkg = readJson(join(root, 'package.json'))
    const mod = await jiti.import<{ default?: unknown }>(join(out, 'templates', id, 'fonts.ts'))
    const fonts = mod?.default ?? mod
    const deps = {
      ...workspace(kitPkg.dependencies ?? {}, kit),
      ...workspace(pkg.dependencies ?? {}, root),
      // (TypeScript too: Vue reads imported prop types with it. Left to the peer ranges of Nuxt UI, a first build with no lockfile takes the newest TypeScript, which Vue cannot use yet.)
      ...Object.fromEntries(Object.entries((pkg.devDependencies ?? {}) as Record<string, string>).filter(([name]) => BUILD_TIME.test(name))),
    }
    const checkedWith = { ...installedVersions(kit, Object.keys(kitPkg.dependencies ?? {})), ...installedVersions(root, Object.keys(deps)) }
    for (const [name, range] of Object.entries(deps)) if (range.startsWith('link:') || name === 'tinyzoo') delete checkedWith[name]
    inputs.push({
      id,
      modules: [...api.TEMPLATE_MODULES, `${kitPkg.name}/module`],
      nuxt: { fonts: api.enclosureFonts(fonts), build: { transpile: api.TEMPLATE_TRANSPILE } },
      dependencies: deps,
      checkedWith,
      entry: portableEntry(api.templateDesign(id, fonts, join(out, 'templates')), out),
    })
  }
  const git = spawnSync('git', ['-C', from, 'rev-parse', 'HEAD'], { encoding: 'utf8' })
  return { inputs, ids, from, ...(git.status === 0 ? { commit: git.stdout.trim() } : {}) }
}

export async function hostBuild(args: HostBuildArgs, io: HostIo): Promise<void> {
  const listFile = resolve(io.cwd, args.list!)
  if (!existsSync(listFile)) throw new HostError(`${listFile} does not exist.`)
  const list = parseHostList(readFileSync(listFile, 'utf8'))
  const listDir = dirname(listFile)
  // A list that already sits in a `.tinyzoo-host` folder (the one `--site` writes) builds beside itself.
  const out = resolve(io.cwd, args.out ?? (listDir.split(/[\\/]/).at(-1) === '.tinyzoo-host' ? join(listDir, list.id) : join(listDir, '.tinyzoo-host', list.id)))
  const pm = args.packageManager
  // The build empties some folders of `out` (app/components, packages, designs, templates) and rewrites its package.json:
  // only a folder of an earlier host build (or the build's own `.tinyzoo-host` folder) is meant for that.
  if (existsSync(out) && readdirSync(out).length && !existsSync(join(out, 'host-build.json')) && dirname(out).split(/[\\/]/).at(-1) !== '.tinyzoo-host') {
    throw new HostError(`${out} has files and is not a folder of an earlier host build (it has no host-build.json): the build would delete and overwrite what is in it. Use an empty or new folder for --out.`)
  }
  const warnings: string[] = []
  io.log(`host "${list.id}" (experimental): ${list.designs.length} design${list.designs.length === 1 ? '' : 's'}${list.templates ? `, templates ${list.templates.designs === 'all' ? '(all)' : list.templates.designs.join(', ')}` : ''} -> ${out}`)

  // A file: package is copied into the app's packs/, so the folder alone is a complete build context (a Dockerfile's).
  const specOf = (spec: string) => {
    if (!spec.startsWith('file:')) return { spec, abs: undefined }
    const from = resolve(listDir, spec.slice(5))
    if (!existsSync(from)) throw new HostError(`${spec} does not exist (${from}).`)
    const abs = join(out, 'packs', basename(from))
    if (resolve(from) !== abs) copyFileSync(from, abs)
    return { spec: `file:packs/${basename(from)}`, abs }
  }
  for (const scope of Object.keys(list.registries ?? {})) {
    if (!io.env[tokenVariable(scope)]) warnings.push(`$${tokenVariable(scope)} is not set: installing from ${scope}'s registry will fail if it needs a token.`)
  }

  // 1. the folder, .npmrc and the last lockfile
  mkdirSync(out, { recursive: true })
  rmSync(join(out, 'designs'), { recursive: true, force: true })
  // packs/ holds this build's tarballs only; one the list still names that already sits there is kept.
  const listed = new Set([list.tinyzoo, ...list.designs.map((d) => d.package)].filter((p) => p.startsWith('file:')).map((p) => basename(p.slice(5))))
  if (existsSync(join(out, 'packs'))) for (const f of readdirSync(join(out, 'packs'))) if (!listed.has(f)) rmSync(join(out, 'packs', f), { force: true })
  mkdirSync(join(out, 'packs'), { recursive: true })
  writeFileSync(join(out, '.npmrc'), npmrcFor(list.registries))
  const lockName = pm === 'pnpm' ? 'pnpm-lock.yaml' : 'package-lock.json'
  const recordName = pm === 'pnpm' ? 'host-build.lock.yaml' : 'host-build.lock.json'
  const fromRecord = existsSync(join(out, recordName))
  if (fromRecord) { copyFileSync(join(out, recordName), join(out, lockName)); io.log(`starting from ${recordName}`) }

  // 2. the design packages alone, to read what they say
  const designDeps: Record<string, string> = {}
  const designNames = new Map<string, string>()
  for (const d of list.designs) {
    const { spec, abs } = specOf(d.package)
    const name = abs ? nameOfFileSpec(abs) : d.package
    designNames.set(d.id, name)
    designDeps[name] = abs ? spec : d.version!
  }
  const installArgs = pm === 'pnpm'
    ? ['install', '--ignore-workspace', '--no-frozen-lockfile', '--ignore-scripts', '--config.auto-install-peers=false', '--config.strict-peer-dependencies=false']
    : ['install', '--no-audit', '--no-fund', '--ignore-scripts', '--legacy-peer-deps']
  writeFileSync(join(out, 'package.json'), `${JSON.stringify({ name: `tinyzoo-host-${list.id}`, private: true, dependencies: designDeps }, null, 2)}\n`)
  if (list.designs.length) run(io, pm, installArgs, out, 'Installing the designs')

  const inputs: DesignInput[] = []
  for (const d of list.designs) {
    const name = designNames.get(d.id)!
    const found = installed(out, name)
    if (!found) throw new HostError(`${name} was not installed.`)
    inputs.push(readDesignMeta(found.pkg, d.id, `${name}@${found.pkg.version}`))
    // 3. the design's own folder, without its node_modules
    cpSync(found.dir, join(out, 'designs', d.id), { recursive: true, dereference: true, filter: (from) => !/(^|[\\/])node_modules([\\/]|$)/.test(relative(found.dir, from)) })
  }

  writeFileSync(join(out, DESIGNS_SCRIPT), renderDesignsScript(Object.fromEntries(list.designs.map((d) => [d.id, designNames.get(d.id)!]))))

  // 3b. the templates (from a tinyzoo checkout), each a design that extends the template kit
  const templates = list.templates ? await templateInputs(list, listDir, out) : undefined
  if (templates) inputs.push(...templates.inputs)

  // 4. the app
  const tz = specOf(list.tinyzoo)
  const merged = mergeDesignOptions(inputs, { id: list.id, build: new Date().toISOString().replace(/\D/g, '').slice(0, 14) })
  warnings.push(...merged.warnings)
  const dependencies = mergeDependencies(inputs, { tinyzoo: tz.abs ? tz.spec : list.tinyzoo, ...designDeps }, warnings)
  writeFileSync(join(out, 'package.json'), renderAppPackageJson({ id: list.id, dependencies, packageManager: pm, pnpmVersion: pm === 'pnpm' ? pnpmVersion() : undefined, overrides: mergeOverrides(inputs, warnings) }, warnings))
  writeFileSync(join(out, 'nuxt.config.ts'), renderNuxtConfig(merged))
  writeFileSync(join(out, 'cms.config.ts'), renderCmsConfig(merged.designs.map((d) => ({ id: d.id, root: d.root }))))
  mkdirSync(join(out, 'app'), { recursive: true })
  writeFileSync(join(out, 'app', '.gitkeep'), '')
  // nuxt-og-image bundles the renderers of the share-image components it finds in the app's own folders
  // when it starts, before the designs' components are known: the app declares each renderer the designs use.
  rmSync(join(out, 'app', 'components'), { recursive: true, force: true })
  for (const renderer of shareImageRenderers(list.designs.map((d) => join(out, 'designs', d.id)))) {
    const name = `TinyzooHost${renderer[0]!.toUpperCase()}${renderer.slice(1)}`
    mkdirSync(join(out, 'app', 'components', 'OgImage'), { recursive: true })
    writeFileSync(join(out, 'app', 'components', 'OgImage', `${name}.${renderer}.vue`), `<!-- Written by \`tinyzoo host build\`: tells nuxt-og-image that the designs use the ${renderer} renderer. -->\n<template><div /></template>\n`)
  }
  writeFileSync(join(out, 'tsconfig.json'), '{\n  "extends": "./.nuxt/tsconfig.json"\n}\n')
  writeFileSync(join(out, 'Dockerfile'), renderDockerfile(pm, list.registries))
  writeFileSync(join(out, '.gitignore'), GITIGNORE)
  writeFileSync(join(out, '.dockerignore'), DOCKERIGNORE)

  // A first build starts from the lockfile of the first design that brings one (the versions its site was built and checked with):
  // only what the other designs and the app add is resolved anew.
  if (!fromRecord && pm === 'pnpm') {
    const seed = list.designs.map((d) => join(out, 'designs', d.id, DESIGN_LOCK)).find((f) => existsSync(f))
    if (seed) { copyFileSync(seed, join(out, lockName)); io.log(`starting from the lockfile of design "${seed.split('/').at(-2)}"`) }
  }

  // 5. install everything
  run(io, pm, pm === 'pnpm' ? ['install', '--ignore-workspace', '--no-frozen-lockfile'] : ['install', '--no-audit', '--no-fund'], out, 'Installing')

  // 6. build
  let durationMs: number | null = null
  if (args.build) {
    const nuxt = join(out, 'node_modules', '.bin', 'nuxt')
    if (!existsSync(nuxt)) throw new HostError('nuxt is not installed in the host (no node_modules/.bin/nuxt): the designs need it as a peer dependency.')
    const started = Date.now()
    run(io, nuxt, ['build'], out, 'The build (a design that cannot be built together with the others stops it; nothing is deployed)')
    durationMs = Date.now() - started
  }

  // 7. the record
  const lockText = existsSync(join(out, lockName)) ? readFileSync(join(out, lockName), 'utf8') : ''
  const version = (name: string) => installed(out, name)?.pkg.version as string | undefined
  const record = {
    format: 'tinyzoo-host-build',
    version: 1,
    list,
    builtAt: new Date().toISOString(),
    built: args.build,
    durationMs,
    tinyzoo: version('tinyzoo') ?? null,
    nuxt: version('nuxt') ?? null,
    designs: list.designs.map((d) => {
      const name = designNames.get(d.id)!
      const v = version(name) ?? d.version ?? null
      return { id: d.id, package: name, version: v, ...(v ? lockResolution(lockText, name, v) : {}) }
    }),
    ...(templates ? { templates: { from: relative(listDir, templates.from) || '.', ...(templates.commit ? { commit: templates.commit } : {}), designs: templates.ids } } : {}),
    modules: Object.fromEntries(merged.modules.filter((m) => m !== 'tinyzoo/designs').map((m) => [packageNameOf(m), version(packageNameOf(m)) ?? null])),
    lockfile: recordName,
  }
  writeFileSync(join(out, 'host-build.json'), `${JSON.stringify(record, null, 2)}\n`)
  if (lockText) writeFileSync(join(out, recordName), lockText)
  for (const w of warnings) io.log(`! ${w}`)
  io.log(`✓ ${args.build ? `built in ${((durationMs ?? 0) / 1000).toFixed(1)} s` : 'written (not built)'}: ${join(out, 'host-build.json')}`)
}

// ── one site ─────────────────────────────────────────────────────────────────

/** Where a site's host build goes: `<site>/.tinyzoo-host`. */
export const SITE_HOST_FOLDER = '.tinyzoo-host'

/** The host list of one site: its design package and the tinyzoo that builds it. */
export function siteHostList(id: string, tinyzoo: string, designPackage: string): HostList {
  return { format: 'tinyzoo-host', version: 1, id, tinyzoo, designs: [{ id, package: designPackage }] }
}

/**
 * The tinyzoo a site's own build uses, for its one-site list: a `file:` tarball the site's package.json
 * names (a build before a release, whose version number is the released one's) as an absolute spec;
 * otherwise the installed version.
 */
export function siteTinyzooSpec(pkg: Record<string, any>, site: string, installedVersion: string): string {
  const spec = String(pkg?.dependencies?.tinyzoo ?? pkg?.devDependencies?.tinyzoo ?? '')
  if (spec.startsWith('file:')) return `file:${resolve(site, spec.slice(5))}`
  return installedVersion
}

/** Does this .gitignore keep `.tinyzoo-host` out of git? (A line naming the folder, with or without slashes, or `.tinyzoo-host*`.) */
export function gitignoreLists(text: string | undefined): boolean {
  return (text ?? '').split(/\r?\n/).some((l) => /^\/?\.tinyzoo-host\*?\/?$/.test(l.trim()))
}

/**
 * `tinyzoo host build --site`: pack the site as a design, write the one-design list, build it.
 * The tinyzoo of the build is the one installed in the site (this CLI too), unless `--tinyzoo` names another.
 */
export async function hostSite(args: HostBuildArgs, io: HostIo): Promise<void> {
  const site = resolve(io.cwd, args.site || '.')
  const pkgFile = join(site, 'package.json')
  if (!existsSync(pkgFile)) throw new HostError(`No package.json in ${site}: --site is a site's root folder.`)
  const id = designIdOf(readJson(pkgFile))

  let tinyzoo = args.tinyzoo
  if (tinyzoo?.startsWith('file:')) tinyzoo = `file:${resolve(io.cwd, tinyzoo.slice(5))}`
  if (!tinyzoo) {
    const own = join(site, 'node_modules', 'tinyzoo', 'package.json')
    if (!existsSync(own)) throw new HostError(`tinyzoo is not installed in ${site} (no node_modules/tinyzoo): install the site, or pass --tinyzoo <version | file:spec>.`)
    tinyzoo = siteTinyzooSpec(readJson(pkgFile), site, String(readJson(own).version))
  }

  const base = join(site, SITE_HOST_FOLDER)
  const packs = join(base, `${id}.design`)
  rmSync(packs, { recursive: true, force: true })
  const tarball = await packDesign({ out: packs }, { cwd: site, env: io.env, log: io.log })
  const listFile = join(base, `${id}.host.json`)
  const list = siteHostList(id, tinyzoo, `file:${relative(base, tarball)}`)
  parseHostList(list)
  writeFileSync(listFile, `${JSON.stringify(list, null, 2)}\n`)
  io.log(`host list: ${listFile} (tinyzoo ${tinyzoo})`)
  if (!gitignoreLists(existsSync(join(site, '.gitignore')) ? readFileSync(join(site, '.gitignore'), 'utf8') : undefined)) {
    io.log(`note: ${SITE_HOST_FOLDER} is not in the site's .gitignore: add it, so the build folder and the tarball stay out of git.`)
  }
  await hostBuild({ ...args, list: listFile, out: args.out ?? join(base, id) }, io)
}
