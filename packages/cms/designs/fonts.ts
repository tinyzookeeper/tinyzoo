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

/** The part of the Nuxt instance this needs (the whole type lives in Nuxt-only files the type check leaves out). */
interface NuxtLike {
  options: { fonts?: { families?: unknown[] }; _layers?: readonly { config: unknown }[] }
  hook: (name: 'modules:done', fn: () => void) => unknown
}

interface FontFamilyOption { name?: unknown; global?: unknown }

const nameOf = (f: unknown): string | undefined => {
  const n = typeof f === 'string' ? f : (f as FontFamilyOption | undefined)?.name
  return typeof n === 'string' ? n.toLowerCase() : undefined
}

/** The families a design owns (its own `fonts.families` names) that are not shared with the layers beneath the app. */
export function designOwnedFamilies(designFonts: (string[] | undefined)[], layerFamilies: string[]): Set<string> {
  const shared = new Set(layerFamilies.map((n) => n.toLowerCase()))
  const own = new Set<string>()
  for (const list of designFonts) for (const n of list ?? []) if (!shared.has(n.toLowerCase())) own.add(n.toLowerCase())
  return own
}

/** The `global` flag of every design-owned family is dropped once the modules are set up (see above). */
export function releaseDesignFonts(nuxt: NuxtLike, designFonts: (string[] | undefined)[]): void {
  nuxt.hook('modules:done', () => {
    const families = nuxt.options.fonts?.families
    if (!Array.isArray(families)) return
    // The first layer is the app itself; the rest (tinyzoo's layer, extended layers) are shared.
    const layerFamilies = (nuxt.options._layers ?? []).slice(1)
      .flatMap((l) => ((l.config as { fonts?: { families?: unknown[] } }).fonts?.families ?? []).map(nameOf))
      .filter((n): n is string => !!n)
    const own = designOwnedFamilies(designFonts, layerFamilies)
    for (const f of families as FontFamilyOption[]) {
      const n = nameOf(f)
      if (n && own.has(n) && f.global === true && typeof f === 'object') f.global = false
    }
  })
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
 * Google variable axis spans every design's range. A preloaded face would be preloaded on every
 * site's pages: with several designs it is not preloaded. Other options: equal values are fine,
 * otherwise the first design's is used and a warning says so.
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
