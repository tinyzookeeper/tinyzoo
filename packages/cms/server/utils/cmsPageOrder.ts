import { findMenuGlobal, menuPaths, pathTemplateKeys, priorityOrder, sitePath, type CmsEntity, type CmsRegistry } from 'tinyzoo'

/** More pages than a site has: the priority order reads them all (a few short columns each). */
const MAX_PAGES = 5000

/**
 * The ids of the pages matching `where`, in the priority order (src/page-order.ts): the
 * home page, the pages in the order of the site's menu, the rest A–Z. Two reads: the
 * pages' titles and addresses, and the menu global's links. A site without a menu gets
 * the home page first and the rest A–Z.
 */
export async function cmsPriorityIds(db: any, reg: CmsRegistry, e: CmsEntity, where: unknown, hidden: Set<string>, siteOrigin: string | null): Promise<string[]> {
  const t = e.table as Record<string, any>
  const template = e.publish?.preview ?? e.admin?.preview ?? null
  const slugKey = e.content?.slug ?? 'slug'
  // The address parts and the title, unless this person may not read them (the order would tell).
  const keys = [...new Set([e.titleField, slugKey, ...pathTemplateKeys(template)])].filter((k) => t[k] && !hidden.has(k))
  const cols: Record<string, any> = { id: t.id }
  for (const k of keys) cols[k] = t[k]
  const pages: Record<string, any>[] = await db.select(cols).from(e.table).where(where).limit(MAX_PAGES)

  const menu = findMenuGlobal(reg.entities)
  let links: string[] = []
  if (menu) {
    const mt = menu.entity.table as Record<string, any>
    const menuCols: Record<string, any> = {}
    for (const k of menu.fields) menuCols[k] = mt[k]
    const [value] = await db.select(menuCols).from(menu.entity.table).orderBy(mt.createdAt).limit(1)
    links = menuPaths(value, menu.fields, siteOrigin)
  }

  const lang = reg.locales?.default ?? null
  return priorityOrder(pages.map((p) => ({
    id: p.id,
    title: p[e.titleField] ?? null,
    slug: p[slugKey] ?? null,
    path: template ? sitePath(reg.locales, template, lang, p) : null,
  })), links, lang ?? 'cs')
}
