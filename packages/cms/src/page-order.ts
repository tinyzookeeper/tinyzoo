/**
 * The pages list's default order, "by priority": the home page first, then the pages in
 * the order the site's menus show them, then every other page A–Z by title. Pure, so the
 * list API and the tests share it; the API reads the pages and one menu global and asks
 * this file for the order.
 *
 * The menus are found by their shape, not their names: a global (defineSingleton) whose
 * list holds items of type 'link' with an `url` — what `defineNavigation` makes, and what a
 * design's own menu built from `linkBlock()` or `f.list({ itemType: 'link' })` makes too.
 * A menu row links by address ('/kontakt'), so a page is matched by its own address.
 */
import type { CmsEntity } from './entity'

/**
 * The `sort` value of the priority order in the list API and the admin's address.
 *
 * @internal
 */
export const PRIORITY_SORT = 'priority'

/** The slug of the home page. */
const HOME_SLUG = 'home'

/**
 * Whether a collection's list opens in the priority order: the pages of `definePages`
 * (flat ones: a page tree has its own order, and so has a list arranged by hand).
 *
 * @internal
 */
export function hasPriorityOrder(e: Pick<CmsEntity, 'singleton' | 'tree' | 'admin'> & { sitePages?: boolean }): boolean {
  return !!e.sitePages && !e.singleton && !e.tree && !e.admin?.list?.orderField
}

/** Whether a field is a list of menu links: blocks with a 'link' type that has an `url` field. */
function isLinkList(field: any): boolean {
  const link = field?.type === 'blocks' ? field.blocks?.link : undefined
  return !!link?.fields?.url
}

/**
 * The global holding the site's menus and the keys of its menus in their order (main menu
 * first, as defined), or null when the site has none. `navigation` (the preset's name) wins
 * when several globals hold link lists; otherwise the first one defined.
 *
 * @internal
 */
export function findMenuGlobal(entities: readonly CmsEntity[]): { entity: CmsEntity; fields: string[] } | null {
  const found = entities
    .filter((e) => e.singleton)
    .map((e) => ({ entity: e, fields: Object.entries(e.fields).filter(([, fld]) => isLinkList(fld)).map(([key]) => key) }))
    .filter((m) => m.fields.length)
  return found.find((m) => m.entity.name === 'navigation') ?? found[0] ?? null
}

/**
 * A menu row's address as a site path to compare ('/kontakt/' → '/kontakt'), or null for a
 * link elsewhere (https://…, mailto:, an anchor on the same page). A full address on this
 * site is taken by its path when `siteOrigin` names the site.
 *
 * @internal
 */
export function menuLinkPath(url: unknown, siteOrigin?: string | null): string | null {
  if (typeof url !== 'string') return null
  let s = url.trim()
  if (!s) return null
  if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(s)) {
    if (!siteOrigin) return null
    try {
      const u = new URL(s, siteOrigin)
      if (u.origin !== new URL(siteOrigin).origin) return null
      s = u.pathname
    }
    catch { return null }
  }
  if (!s.startsWith('/')) return null
  return normalizePath(s)
}

/** '/O-nas/?x=1#tym' → '/o-nas' (no query, anchor or trailing slash; decoded; lower case). */
function normalizePath(path: string): string {
  let p = path.replace(/[?#].*$/, '')
  try { p = decodeURI(p) }
  catch { /* keep it as written */ }
  p = p.replace(/\/+$/, '')
  return (p || '/').toLowerCase()
}

/**
 * The site paths of a menu global's stored value, in menu order (every menu in turn, each
 * row in its place, the rows under another one included).
 *
 * @internal
 */
export function menuPaths(value: Record<string, unknown> | null | undefined, fields: readonly string[], siteOrigin?: string | null): string[] {
  if (!value) return []
  const out: string[] = []
  for (const key of fields) {
    const items = value[key]
    if (!Array.isArray(items)) continue
    for (const item of items) {
      const p = menuLinkPath((item as any)?.url, siteOrigin)
      if (p !== null) out.push(p)
    }
  }
  return out
}

/**
 * A page as the priority order sees it.
 *
 * @internal
 */
export interface PriorityPage {
  id: string
  title?: string | null
  slug?: string | null
  /** The page's address on the website ('/kontakt'), or null when it has none. */
  path?: string | null
}

/**
 * The ids of `pages` in the priority order: the home page (slug 'home', or the page at '/'),
 * then those the menus link to (first link wins), then the rest A–Z by title in `lang`'s
 * collation (Czech by default: "Č" after "C"), ties by id so the order never wobbles.
 *
 * @internal
 */
export function priorityOrder(pages: readonly PriorityPage[], menu: readonly string[], lang = 'cs'): string[] {
  const rank = new Map<string, number>()
  menu.forEach((p, i) => { if (!rank.has(p)) rank.set(p, i) })
  const collator = new Intl.Collator(lang, { sensitivity: 'base', numeric: true })
  const keyed = pages.map((page) => {
    const path = page.path ? normalizePath(page.path) : null
    const home = page.slug === HOME_SLUG || path === '/'
    const inMenu = path !== null ? rank.get(path) : undefined
    return { page, group: home ? 0 : inMenu !== undefined ? 1 : 2, inMenu: inMenu ?? 0 }
  })
  keyed.sort((a, b) => a.group - b.group
    || a.inMenu - b.inMenu
    || collator.compare(String(a.page.title ?? ''), String(b.page.title ?? ''))
    || (a.page.id < b.page.id ? -1 : a.page.id > b.page.id ? 1 : 0))
  return keyed.map((k) => k.page.id)
}
