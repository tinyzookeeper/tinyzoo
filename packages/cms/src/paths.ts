import type { LocalesDef } from './locales'

/**
 * An entry's address on the website, with `:field` placeholders: one template
 * ('/blog/:slug'), or one per language when the address itself is translated
 * ({ cs: '/aktuality/:slug', en: '/news/:slug' }). A language left out of the map
 * has no page for this collection.
 *
 * The language prefix (`defineLocales({ prefix })`, e.g. '/en') is added on top.
 */
export type PathTemplate = string | Record<string, string>

/**
 * The address prefix of a language ('/en'), per `defineLocales({ prefix })`.
 *
 * @internal
 */
export function sitePrefix(locales: LocalesDef | null, locale: string | null): string {
  if (!locales || !locale || locales.prefix === 'none') return ''
  if (locales.prefix === 'except-default' && locale === locales.default) return ''
  return `/${locale}`
}

/**
 * The template for one language (null: that language has no page).
 *
 * @internal
 */
export function pathTemplateFor(template: PathTemplate | undefined | null, locale: string | null, locales: LocalesDef | null): string | null {
  if (!template) return null
  if (typeof template === 'string') return template
  return template[locale ?? locales?.default ?? ''] ?? null
}

/**
 * Placeholder keys of a template ('/blog/:slug' → ['slug']); for a map, of every language's.
 *
 * @internal
 */
export function pathTemplateKeys(template: PathTemplate | undefined | null): string[] {
  if (!template) return []
  const all = typeof template === 'string' ? [template] : Object.values(template)
  return [...new Set(all.flatMap((t) => [...t.matchAll(/:(\w+)/g)].map((m) => m[1]!)))]
}

/**
 * A template filled in from a row ('/blog/:slug' → '/blog/hello'), or null when a part is
 * empty. A part can be a list of address parts (a page tree: ['o-nas', 'tym']): each is
 * escaped and they are joined with '/' ('/o-nas/tym').
 *
 * @internal
 */
export function fillPathTemplate(template: string, row: Record<string, any>): string | null {
  let ok = true
  const out = template.replace(/:(\w+)/g, (_m, key: string) => {
    const v = row[key]
    if (Array.isArray(v)) {
      if (!v.length || v.some((x) => x === null || x === undefined || x === '')) ok = false
      return v.map((x) => encodeURIComponent(String(x ?? ''))).join('/')
    }
    if (v === null || v === undefined || v === '') ok = false
    return encodeURIComponent(String(v ?? ''))
  })
  return ok ? out : null
}

/**
 * The full address of a row in one language (prefix included), or null. This is the one
 * place addresses are put together: a page tree passes its address parts as a list
 * (`{ slug: ['o-nas', 'tym'] }`, see src/tree.ts) and gets the nested address.
 *
 * @internal
 */
export function sitePath(locales: LocalesDef | null, template: PathTemplate | undefined | null, locale: string | null, row: Record<string, any>): string | null {
  const t = pathTemplateFor(template, locale, locales)
  if (!t) return null
  const prefix = sitePrefix(locales, locale)
  if (isHomeEntry(template, locales, row)) return prefix || '/'
  const filled = fillPathTemplate(t, row)
  return filled === null ? null : prefix + filled
}

/**
 * The address part of the home page. Designs show the page with this address part at '/'
 * (`useCmsPage('home')` on the index page, and '/home' redirects there): it is a name the
 * entry is found by, not an address of its own.
 *
 * @internal
 */
export const HOME_SLUG = 'home'

/**
 * The field that holds the address part of a collection that can hold the home page: one whose
 * address in the default language is the address part alone ('/:slug', the pages), else null.
 *
 * @internal
 */
export function homeSlugKey(template: PathTemplate | undefined | null, locales: LocalesDef | null): string | null {
  const t = pathTemplateFor(template, locales?.default ?? null, locales)
  return t?.match(/^\/:(\w+)$/)?.[1] ?? null
}

/**
 * Is this row the home page? THE rule: in a collection at '/:slug' (`homeSlugKey`), the entry
 * whose address part is 'home' (in a page tree: at the top, no parent) is the website's front
 * page. `sitePath` then gives '/', and in another language its prefix ('/en'), whatever the
 * template says: never '/home' or '/en/home', addresses the website only redirects from.
 *
 * @internal
 */
export function isHomeEntry(template: PathTemplate | undefined | null, locales: LocalesDef | null, row: Record<string, any>): boolean {
  const key = homeSlugKey(template, locales)
  if (!key) return false
  const v = row[key]
  return v === HOME_SLUG || (Array.isArray(v) && v.length === 1 && v[0] === HOME_SLUG)
}

/**
 * The home page's address per filled-in template, for the admin, which fills in the templates
 * of `prefixedTemplates` itself: { '/home': '/', '/en/pages/home': '/en' }. Made by `sitePath`, so
 * the admin follows the same rule. Null when the collection cannot hold the home page.
 *
 * @internal
 */
export function homeAddresses(template: PathTemplate | undefined | null, locales: LocalesDef | null): Record<string, string> | null {
  const key = homeSlugKey(template, locales)
  if (!key) return null
  const out: Record<string, string> = {}
  for (const l of locales ? locales.locales : [null]) {
    const t = pathTemplateFor(template, l, locales)
    const filled = t ? fillPathTemplate(t, { [key]: HOME_SLUG }) : null
    const real = sitePath(locales, template, l, { [key]: HOME_SLUG })
    if (filled !== null && real) out[sitePrefix(locales, l) + filled] = real
  }
  return out
}

/**
 * Per-language templates with the prefix already in front, for the admin's preview:
 * { cs: '/aktuality/:slug', en: '/en/news/:slug' }; without languages, { '': '/blog/:slug' }.
 *
 * @internal
 */
export function prefixedTemplates(template: PathTemplate | undefined | null, locales: LocalesDef | null): Record<string, string> | null {
  if (!template) return null
  if (!locales) return typeof template === 'string' ? { '': template } : null
  const out: Record<string, string> = {}
  for (const l of locales.locales) {
    const t = pathTemplateFor(template, l, locales)
    if (t) out[l] = sitePrefix(locales, l) + t
  }
  return out
}

/** Configuration errors of a template: a map needs languages, and only known ones. */
export function pathTemplateProblem(template: PathTemplate | undefined | null, locales: LocalesDef | null): string | null {
  if (!template || typeof template === 'string') return null
  if (!locales) return 'has an address per language, but no languages are defined (defineLocales)'
  const unknown = Object.keys(template).filter((l) => !locales.locales.includes(l))
  if (unknown.length) return `has an address for unknown language${unknown.length > 1 ? 's' : ''} ${unknown.join(', ')}`
  if (!template[locales.default]) return `needs an address for the default language "${locales.default}"`
  for (const t of Object.values(template)) if (typeof t !== 'string' || !t.startsWith('/')) return `has an address that does not start with "/" (${String(t)})`
  return null
}
