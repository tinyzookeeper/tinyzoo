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
