// Fonts of an enclosure: each design's typefaces are drawn from its own stylesheet.
//
// @nuxt/fonts writes the `@font-face` rules of a `global: true` family into one app-wide stylesheet that
// every page inlines, so a page of one design would carry (and name) the typefaces of all the others.
// A family that is not global is resolved where a stylesheet uses it (`font-family: …`), and its rules
// land in that stylesheet: the design's own. But nuxt-og-image decides which families share images may
// use from `fonts.families` *at its own setup* (it keeps the `global` ones; the rest only when a share-image
// component names them literally, which a Tailwind class does not), so the flag has to be there while the
// modules are set up and gone once they are done: the families stay in og-image's list (it keeps the names it
// read), and @nuxt/fonts, which reads its options when it resolves a family, treats them as ordinary ones.
// Families the tinyzoo layer declares (the admin's typefaces, referenced through variables no
// stylesheet scan can follow) stay global: they are shared.

import { AsyncLocalStorage } from 'node:async_hooks'

/** The part of the Nuxt instance this needs (the whole type lives in Nuxt-only files the type check leaves out). */
interface NuxtLike {
  options: { fonts?: { families?: unknown[] }; _layers?: readonly { config: unknown }[] }
  hook: (name: 'modules:done', fn: () => void) => unknown
}

interface FontFamilyOption { name?: unknown; global?: unknown }

/** A design's own `fonts` options, as its nuxt.config.ts sets them (or only the names of its families). */
export type DesignFontOptions = string[] | { families?: unknown; defaults?: Record<string, unknown>; google?: { experimental?: { variableAxis?: Record<string, unknown> } } & Record<string, unknown> } & Record<string, unknown>

const nameOf = (f: unknown): string | undefined => {
  const n = typeof f === 'string' ? f : (f as FontFamilyOption | undefined)?.name
  return typeof n === 'string' ? n.toLowerCase() : undefined
}

/** The names of the families a design declares. */
export function fontNamesOf(fonts: DesignFontOptions | undefined): string[] {
  if (!fonts) return []
  if (Array.isArray(fonts)) return fonts.filter((n): n is string => typeof n === 'string')
  return (asList(fonts.families) ?? []).map((f) => (typeof f === 'string' ? f : isObj(f) ? f.name : undefined)).filter((n): n is string => typeof n === 'string')
}

/** The families a design owns (its own `fonts.families` names) that are not shared with the layers beneath the app. */
export function designOwnedFamilies(designFonts: (string[] | undefined)[], layerFamilies: string[]): Set<string> {
  const shared = new Set(layerFamilies.map((n) => n.toLowerCase()))
  const own = new Set<string>()
  for (const list of designFonts) for (const n of list ?? []) if (!shared.has(n.toLowerCase())) own.add(n.toLowerCase())
  return own
}

/**
 * The `global` flag of every design-owned family is dropped once the modules are set up (see above).
 *
 * @nuxt/fonts 1.2.1 and later also keep a set of the global family names, made while it is set up, and
 * give a family in it fallback faces only (its `@font-face` rules are meant for the app-wide stylesheet,
 * which the flag's removal leaves empty): so a design's own stylesheet would hold no face of it. While
 * the modules are set up, a lookup of a family by name (`families.filter((f) => f.name === name)`, what
 * @nuxt/fonts does) therefore sees the design-owned families without the flag, as long as the lookup
 * does not depend on the flag itself (nuxt-og-image's `families.filter((f) => f.global)` still finds them).
 * This has to be in place before @nuxt/fonts is set up: the designs module is listed before the
 * modules that bring it.
 */
export function releaseDesignFonts(nuxt: NuxtLike, designFonts: (DesignFontOptions | undefined)[]): void {
  const own = () => designOwnedFamilies(designFonts.map((f) => fontNamesOf(f)), layerFamilyNames(nuxt))
  const early = nuxt.options?.fonts?.families
  let mask: Function | undefined
  if (Array.isArray(early)) {
    const owned = own()
    const unflagged = (f: unknown) => {
      const n = nameOf(f)
      return n && owned.has(n) && (f as FontFamilyOption).global === true && typeof f === 'object' ? { ...(f as object), global: false } : f
    }
    const filter = Array.prototype.filter
    mask = function (this: unknown[], pred: (v: unknown, i: number, a: unknown[]) => unknown, thisArg?: unknown) {
      const real = filter.call(this, pred, thisArg)
      const view = Array.prototype.map.call(this, unflagged) as unknown[]
      if (!view.some((f, i) => f !== this[i])) return real
      const masked = filter.call(view, pred, thisArg)
      // The same families with and without the flag: a lookup by name.
      const sameFamilies = masked.length === real.length && masked.every((f, i) => nameOf(f) === nameOf(real[i]))
      return sameFamilies ? masked : real
    }
    Object.defineProperty(early, 'filter', { configurable: true, writable: true, value: mask })
  }
  nuxt.hook('modules:done', () => {
    const families = nuxt.options.fonts?.families
    if (Array.isArray(early) && (early as { filter?: unknown }).filter === mask) delete (early as { filter?: unknown }).filter
    if (!Array.isArray(families)) return
    const owned = own()
    for (const f of families as FontFamilyOption[]) {
      const n = nameOf(f)
      if (n && owned.has(n) && f.global === true && typeof f === 'object') f.global = false
    }
  })
}

/** The families the layers beneath the app declare (tinyzoo's layer: the admin's typefaces), lower case. */
function layerFamilyNames(nuxt: NuxtLike): string[] {
  // The first layer is the app itself; the rest (tinyzoo's layer, extended layers) are shared.
  return (nuxt.options._layers ?? []).slice(1)
    .flatMap((l) => ((l.config as { fonts?: { families?: unknown[] } }).fonts?.families ?? []).map(nameOf))
    .filter((n): n is string => !!n)
}

// ── each design's own typefaces ──
//
// @nuxt/fonts holds one list of families for the whole build and looks a family up by its name each
// time a stylesheet uses it. With one merged entry per name, a family two designs declare differently
// (static 400, 500, 600 in one, variable 400 to 900 in another) would reach both as the union. So while
// @nuxt/fonts works on a stylesheet, its list shows the families of the design that stylesheet belongs
// to, exactly as that design declares them (its own weights, styles, subsets, provider or files, its
// Google axes); a family the design does not declare is not there, as in the design's own build.
// A stylesheet several designs share (the templates' one, a layer's component) or none owns (the app's
// own, tinyzoo's) sees the merged list; if it uses a family those designs declare differently, the
// build stops: the faces cannot be right for all of them.

type Fam = Record<string, any>
const LIST_KEYS = ['weights', 'styles', 'subsets'] as const

/** A family's Google variable axes as its own provider options (unifont takes these before the provider's). */
function withAxes(family: Fam, axes: unknown): Fam {
  if (!isObj(axes)) return family
  const po = isObj(family.providerOptions) ? family.providerOptions : {}
  const google = isObj(po.google) ? po.google : {}
  const experimental = isObj(google.experimental) ? google.experimental : {}
  return { ...family, providerOptions: { ...po, google: { ...google, experimental: { ...experimental, variableAxis: axes } } } }
}

/**
 * One design's families as @nuxt/fonts entries: its defaults' weights, styles and subsets on each
 * family that names none, its Google variable axes as the family's own provider options, not global
 * and not preloaded (an enclosure preloads no design's faces: they would be on every site's pages).
 */
export function designFamilies(fonts: DesignFontOptions | undefined): Fam[] {
  if (!fonts || Array.isArray(fonts)) return []
  const defaults = isObj(fonts.defaults) ? fonts.defaults : {}
  const axes = isObj(fonts.google?.experimental?.variableAxis) ? fonts.google!.experimental!.variableAxis! : {}
  return (asList(fonts.families) ?? []).flatMap((raw) => {
    const fam: Fam | null = typeof raw === 'string' ? { name: raw } : isObj(raw) ? { ...raw } : null
    if (!fam || typeof fam.name !== 'string') return []
    for (const k of LIST_KEYS) if (fam[k] === undefined && defaults[k] !== undefined) fam[k] = defaults[k]
    delete fam.preload
    fam.global = false
    return [withAxes(fam, axes[fam.name])]
  })
}

/**
 * A design's entries as @nuxt/fonts gets them in a build whose Google provider has `providerAxes`
 * (the union of the designs' axes, which the provider keeps: Google's answers are cached per provider
 * setting, so it must not change). A family whose axes the provider already has as the design wants
 * them keeps no axes of its own (the same request as before); one whose axes differ, or that has
 * none while the provider has some, gets its own (`{}`: none).
 */
export function effectiveFamilies(entries: Fam[], providerAxes: Record<string, unknown> | undefined): Fam[] {
  return entries.map((f) => {
    const own = f.providerOptions?.google?.experimental?.variableAxis
    const provider = providerAxes?.[f.name]
    if (stable(own ?? null) !== stable(provider ?? null)) return withAxes(f, own ?? {})
    if (own === undefined) return f
    const { variableAxis: _a, ...experimental } = f.providerOptions.google.experimental
    const google = { ...f.providerOptions.google, experimental }
    if (!Object.keys(experimental).length) delete google.experimental
    const providerOptions = { ...f.providerOptions, google }
    if (!Object.keys(google).length) delete providerOptions.google
    const out: Fam = { ...f, providerOptions }
    if (!Object.keys(providerOptions).length) delete out.providerOptions
    return out
  })
}

/** What one design asks of a family, comparable between designs (`global` and `preload` are the build's business). */
const settingsKey = (entries: Fam[]): string => stable(entries.map(({ global: _g, preload: _p, ...rest }) => rest))

/** The part of the Nuxt instance `fontsPerDesign` needs. */
interface FontsNuxtLike extends NuxtLike {
  hook: (name: any, fn: (...args: any[]) => any) => unknown
}

/** Where @nuxt/fonts' stylesheet pass is (its Vite plugin's name). */
export const FONTS_PLUGIN = 'nuxt:fonts:font-family-injection'

/**
 * The list @nuxt/fonts reads while it works on a stylesheet of the designs `ids` (none: a stylesheet
 * no design owns): see above. `merged` is the build's list. Returns the entries to look a family up in,
 * and throws (with `where`) when the stylesheet uses a family its designs declare differently.
 */
export function familiesFor(
  merged: readonly unknown[],
  own: ReadonlyMap<string, ReadonlyMap<string, Fam[]>>,
  ids: readonly string[],
  providerAxes?: Record<string, unknown>,
): { list: unknown[]; ambiguous: Map<string, string[]> } {
  const declaredBy = new Map<string, Map<string, Fam[]>>() // family name → design → its entries
  for (const [id, families] of own) for (const [name, entries] of families) {
    let m = declaredBy.get(name)
    if (!m) declaredBy.set(name, m = new Map())
    m.set(id, entries)
  }
  const ambiguous = new Map<string, string[]>()
  const list: unknown[] = merged.filter((f) => {
    const n = typeof f === 'string' ? f : (f as Fam)?.name
    return typeof n !== 'string' || !declaredBy.has(n)
  })
  for (const [name, by] of declaredBy) {
    // A stylesheet of one design: its own entries, or none (the design does not declare the family).
    // Of several or none: the entries of the designs it belongs to (all of them when none), if they agree.
    const mine = ids.length ? [...by].filter(([id]) => ids.includes(id)) : [...by]
    if (!mine.length) continue
    const keys = new Set(mine.map(([, e]) => settingsKey(e)))
    if (keys.size > 1) {
      ambiguous.set(name, mine.map(([id]) => id))
      list.push(...merged.filter((f) => (f as Fam)?.name === name))
      continue
    }
    list.push(...effectiveFamilies(mine[0]![1], providerAxes))
  }
  return { list, ambiguous }
}

/**
 * Gives each design's stylesheets the typefaces the design declares (see above). `designFonts` are
 * the designs' own `fonts` options by id; `designsOfFile` says which designs a stylesheet (a file
 * path, without its query) belongs to: one, several (a shared one), or none. Throws when the build
 * cannot do it: @nuxt/fonts' stylesheet pass is not there, or it does not read the list this module
 * gives it (a newer @nuxt/fonts that copies its options), while a design's stylesheet names a family.
 */
export function fontsPerDesign(nuxt: FontsNuxtLike, designFonts: Record<string, DesignFontOptions | undefined>, designsOfFile: (file: string) => string[]): void {
  const own = new Map<string, Map<string, Fam[]>>()
  for (const [id, fonts] of Object.entries(designFonts)) {
    const byName = new Map<string, Fam[]>()
    for (const f of designFamilies(fonts)) byName.set(f.name, [...(byName.get(f.name) ?? []), f])
    if (byName.size) own.set(id, byName)
  }
  if (!own.size) return
  const store = new AsyncLocalStorage<{ ids: string[]; where: string }>()
  const views = new Map<string, ReturnType<typeof familiesFor>>()
  let seenInDesign = 0 // lookups @nuxt/fonts made through the design's list
  let designSheets = 0 // design stylesheets that name one of the design's families
  let wrapped = false

  nuxt.hook('modules:done', () => {
    const families = nuxt.options.fonts?.families
    if (!Array.isArray(families)) return
    const layer = new Set(layerFamilyNames(nuxt))
    for (const byName of own.values()) for (const name of [...byName.keys()]) if (layer.has(name.toLowerCase())) byName.delete(name)
    const providerAxes = (nuxt.options.fonts as { google?: { experimental?: { variableAxis?: Record<string, unknown> } } } | undefined)?.google?.experimental?.variableAxis
    const filter = Array.prototype.filter
    // @nuxt/fonts finds a family's settings with `families.filter((f) => f.name === name)`, each time.
    Object.defineProperty(families, 'filter', {
      configurable: true,
      writable: true,
      value(this: unknown[], pred: (v: unknown, i: number, a: unknown[]) => unknown, thisArg?: unknown) {
        const ctx = store.getStore()
        if (!ctx) return filter.call(this, pred, thisArg)
        const key = ctx.ids.join('\0')
        let view = views.get(key)
        if (!view) views.set(key, view = familiesFor(filter.call(this, () => true), own, ctx.ids, providerAxes))
        const found = filter.call(view.list, pred, thisArg)
        for (const f of found) {
          const name = (f as Fam)?.name
          const designs = typeof name === 'string' ? view.ambiguous.get(name) : undefined
          if (designs) {
            throw new Error(`[tinyzoo] the typeface "${name}" is declared differently by ${designs.map((d) => `"${d}"`).join(', ')}, and ${ctx.where} uses it, which is not one design's own stylesheet: its faces cannot be each design's. Give the family the same settings in those designs, or use it only in each design's own stylesheets.`)
          }
        }
        if (ctx.ids.length === 1) seenInDesign++
        return found
      },
    })
    const names = new Map([...own].map(([id, byName]) => [id, [...byName.keys()]]))
    const run = <T>(ids: string[], where: string, fn: () => T): T => store.run({ ids, where }, fn)
    // After @nuxt/fonts has added its plugin (its hook was registered while it was set up).
    nuxt.hook('vite:extend', ({ config }: { config: { plugins?: unknown[] } }) => {
      for (const plugin of (config.plugins ?? []).flat(Infinity) as Fam[]) {
        if (plugin?.name !== FONTS_PLUGIN) continue
        wrapped = true
        const transform = plugin.transform
        const handlerOf = (hook: any) => (typeof hook === 'function' ? hook : hook?.handler)
        const t = handlerOf(transform)
        if (t) {
          const handler = function (this: unknown, code: string, id: string, ...rest: unknown[]) {
            const file = id.replace(/\?.*$/, '').replace(/^\0/, '')
            const ids = designsOfFile(file)
            if (ids.length === 1 && names.get(ids[0]!)?.some((n) => code.includes(n))) designSheets++
            return run(ids, file, () => t.call(this, code, id, ...rest))
          }
          plugin.transform = typeof transform === 'function' ? handler : { ...transform, handler }
        }
        const generate = plugin.generateBundle
        const g = handlerOf(generate)
        if (g) {
          const handler = function (this: unknown, ...args: unknown[]) {
            return run([], 'a stylesheet of the build\'s output', () => g.apply(this, args))
          }
          plugin.generateBundle = typeof generate === 'function' ? handler : { ...generate, handler }
        }
      }
    })
    nuxt.hook('build:done', () => {
      const installed = ((nuxt.options as any)._installedModules ?? []).some((m: any) => m?.meta?.name === '@nuxt/fonts')
      if (!wrapped && installed) throw new Error(`[tinyzoo] the typefaces of each design cannot be given to its stylesheets: @nuxt/fonts' stylesheet pass (${FONTS_PLUGIN}) is not in the build`)
      if (designSheets && !seenInDesign) throw new Error('[tinyzoo] the typefaces of each design cannot be given to its stylesheets: @nuxt/fonts does not read the list of families the designs module gives it (a newer @nuxt/fonts?)')
    })
  })
}

// ── the stylesheets as built: does each family a stylesheet uses have its faces? ──
//
// @nuxt/fonts has changed how it treats stylesheets between versions (1.2.2 renames them, skips some,
// and keeps its own set of global families), and a build that loses a design's typefaces still passes
// every other check. So the built stylesheets are read: one that names a family its design declares,
// outside any `@font-face`, must hold an `@font-face` rule of that family itself (the metric fallback
// faces are named `<family> Fallback: …`, they do not count).

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The families of `families` a built stylesheet uses (outside its `@font-face` rules) without a face of their own. */
export function familiesWithoutFaces(css: string, families: readonly string[]): string[] {
  const faces = css.match(/@font-face\s*\{[^}]*\}/g) ?? []
  const rest = css.replace(/@font-face\s*\{[^}]*\}/g, '')
  return families.filter((name) => {
    const re = escapeRe(name)
    // the whole name between delimiters ('Inter' is not used by 'Inter Tight'); a fallback face's name counts
    const used = new RegExp(`(^|[:,"'])${re}(\\s+Fallback\\\\?:|["',;}!)]|$)`).test(rest)
    const has = faces.some((f) => new RegExp(`font-family:\\s*(["']?)${re}\\1\\s*[;}]`).test(f))
    return used && !has
  })
}

/** The families of a design its stylesheets get faces for: not those the layers beneath the app share, and not those with no provider. */
export function designFaceFamilies(nuxt: NuxtLike, fonts: DesignFontOptions | undefined): string[] {
  const layer = new Set(layerFamilyNames(nuxt))
  return designFamilies(fonts).filter((f) => f.provider !== 'none' && !layer.has(f.name.toLowerCase())).map((f) => f.name)
}

/**
 * What is wrong with a design's built stylesheets, one line each: a stylesheet the page links that is not
 * in the output, or one that uses a family of the design without its `@font-face` rules.
 * `sheets` are the stylesheets of the designs `ids`: the file as the source names it, the file in the
 * output (`built`, undefined when the build emitted none) and its text (undefined when it is not there).
 */
export function fontFaceProblems(sheets: { designs: string[]; source: string; built: string | undefined; css: string | undefined; families: string[] }[]): string[] {
  const out: string[] = []
  for (const s of sheets) {
    const who = s.designs.map((d) => `"${d}"`).join(', ')
    if (s.css === undefined) {
      out.push(`the stylesheet ${s.source} of design ${who} is linked as ${s.built ?? '(no file)'}, which is not in the build's output`)
      continue
    }
    for (const name of familiesWithoutFaces(s.css, s.families)) {
      out.push(`the stylesheet ${s.source} of design ${who} (${s.built}) uses the typeface "${name}" but holds no @font-face rule for it`)
    }
  }
  return out
}

// ── several designs' `fonts` options in one ──

type Obj = Record<string, any>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const stable = (v: unknown): string => JSON.stringify(v, (_k, x) => (isObj(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x))
const asList = (v: unknown): unknown[] | undefined => (v === undefined ? undefined : Array.isArray(v) ? v : [v])
const unionOf = <T>(a: T[], b: T[]): T[] => {
  const seen = new Set(a.map(String))
  return [...a, ...b.filter((x) => !seen.has(String(x)) && seen.add(String(x)))]
}

const rangeOf = (w: number | string): [number, number] => {
  const [from, to = from] = String(w).trim().split(/\s+/).map(Number)
  return [from!, to!]
}

/** Every weight two settings of one family ask for: the sorted union of static weights, or one range over all when either is a range (`'300 500'`). */
export function unionWeights(a: (number | string)[], b: (number | string)[]): (number | string)[] {
  const all = [...a, ...b]
  if (all.some((w) => /\s/.test(String(w).trim()))) {
    const ranges = all.map(rangeOf)
    return [`${Math.min(...ranges.map((r) => r[0]))} ${Math.max(...ranges.map((r) => r[1]))}`]
  }
  return [...new Set(all.map(Number))].sort((x, y) => x - y)
}

// What @nuxt/fonts asks for when a family names no styles (fontless's own default): a family that
// names none in every design keeps naming none, so it is fetched exactly as before.
const DEFAULT_STYLES = ['normal', 'italic']

/** One family's axes from several designs: each axis from the smallest to the largest value any of them asks for. */
function unionAxes(a: Record<string, [string, string][]>, b: Record<string, [string, string][]>): Record<string, [string, string][]> {
  const out: Record<string, [string, string][]> = { ...a }
  for (const [axis, ranges] of Object.entries(b)) {
    const all = [...(out[axis] ?? []), ...ranges].flat().map(Number)
    out[axis] = [[String(Math.min(...all)), String(Math.max(...all))]]
  }
  return out
}

/**
 * Several designs' `fonts` options as one (@nuxt/fonts has one setting per family name). A family
 * in several designs gets every weight (`unionWeights`), style and subset any of them asks for: a
 * design that names no styles or subsets asks for the module's default, so the union keeps it (no
 * styles: normal and italic; no subsets: the module's default list, so the family names none). Each
 * Google variable axis spans every design's range. A preloaded
 * face would be preloaded on every site's pages: with several designs it is not preloaded. Other
 * options: equal values are fine, otherwise the first design's is used and a warning says so.
 *
 * This is the build's list, what a stylesheet no single design owns sees; each design's own
 * stylesheets get the design's own settings (`fontsPerDesign`).
 */
export function mergeFontOptions(sources: { id: string; value: unknown }[], warnings: string[]): Obj {
  const families = new Map<string, { id: string; family: Obj }>()
  const axes: Record<string, Record<string, [string, string][]>> = {}
  const rest: { id: string; value: Obj }[] = []
  const LISTS = ['weights', 'styles', 'subsets'] as const
  for (const { id, value } of sources) {
    if (!isObj(value)) continue
    const defaults = isObj(value.defaults) ? value.defaults : {}
    for (const raw of asList(value.families) ?? []) {
      const fam: Obj = typeof raw === 'string' ? { name: raw } : { ...(raw as Obj) }
      if (typeof fam.name !== 'string') continue
      if (fam.preload && sources.length > 1) {
        delete fam.preload
        warnings.push(`fonts: "${id}" preloads "${fam.name}"; an enclosure would preload it on every site's pages, so it is not preloaded.`)
      }
      for (const k of LISTS) if (fam[k] === undefined && defaults[k] !== undefined) fam[k] = defaults[k]
      const have = families.get(fam.name)
      if (!have) { families.set(fam.name, { id, family: fam }); continue }
      const h = have.family
      if (fam.weights !== undefined || h.weights !== undefined) h.weights = unionWeights((asList(h.weights) ?? []) as (number | string)[], (asList(fam.weights) ?? []) as (number | string)[])
      if (fam.styles !== undefined || h.styles !== undefined) h.styles = unionOf((asList(h.styles) ?? DEFAULT_STYLES) as string[], (asList(fam.styles) ?? DEFAULT_STYLES) as string[])
      if (fam.subsets === undefined || h.subsets === undefined) delete h.subsets
      else h.subsets = unionOf(asList(h.subsets) as string[], asList(fam.subsets) as string[])
      if (fam.global || h.global) h.global = true
      else if (fam.global === false || h.global === false) h.global = false
      for (const k of Object.keys(fam)) {
        if (k === 'name' || (LISTS as readonly string[]).includes(k) || k === 'global') continue
        if (h[k] === undefined) h[k] = fam[k]
        else if (stable(h[k]) !== stable(fam[k])) warnings.push(`fonts: the family "${fam.name}" has a different \`${k}\` in "${id}" and "${have.id}"; "${have.id}" is used.`)
      }
    }
    const variable = value.google?.experimental?.variableAxis
    if (isObj(variable)) for (const [family, a] of Object.entries(variable)) if (isObj(a)) axes[family] = unionAxes(axes[family] ?? {}, a as Record<string, [string, string][]>)
    const others: Obj = Object.fromEntries(Object.entries(value).filter(([k]) => k !== 'families' && k !== 'defaults' && k !== 'google'))
    const ownDefaults = Object.fromEntries(Object.entries(defaults).filter(([k]) => !(LISTS as readonly string[]).includes(k)))
    if (Object.keys(ownDefaults).length) others.defaults = ownDefaults
    const google = isObj(value.google) ? { ...value.google, experimental: isObj(value.google.experimental) ? Object.fromEntries(Object.entries(value.google.experimental).filter(([k]) => k !== 'variableAxis')) : value.google.experimental } : undefined
    if (google && isObj(google.experimental) && !Object.keys(google.experimental).length) delete google.experimental
    if (google && Object.keys(google).length) others.google = google
    if (Object.keys(others).length) rest.push({ id, value: others })
  }
  const out: Obj = rest.length ? mergeFirst('fonts', rest, warnings) : {}
  if (Object.keys(axes).length) out.google = { ...(isObj(out.google) ? out.google : {}), experimental: { ...(isObj(out.google?.experimental) ? out.google.experimental : {}), variableAxis: axes } }
  if (sources.length > 1) out.defaults = { ...(isObj(out.defaults) ? out.defaults : {}), preload: false }
  return { ...out, families: [...families.values()].map((f) => f.family) }
}

/** Objects merge key by key; elsewhere equal values are fine and the first design's value is used, with a warning, when they differ. */
function mergeFirst(path: string, sources: { id: string; value: unknown }[], warnings: string[]): any {
  if (sources.length === 1) return sources[0]!.value
  if (sources.every((s) => isObj(s.value))) {
    const out: Obj = {}
    const keys = [...new Set(sources.flatMap((s) => Object.keys(s.value as Obj)))]
    for (const key of keys) out[key] = mergeFirst(`${path}.${key}`, sources.filter((s) => (s.value as Obj)[key] !== undefined).map((s) => ({ id: s.id, value: (s.value as Obj)[key] })), warnings)
    return out
  }
  const first = sources[0]!
  const others = sources.filter((s) => stable(s.value) !== stable(first.value))
  if (others.length) warnings.push(`${path} is set differently by ${[first, ...others].map((s) => `"${s.id}"`).join(' and ')}; "${first.id}" is used.`)
  return first.value
}
