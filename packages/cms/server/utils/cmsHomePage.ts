import { HOME_SLUG, homeSlugKey, isHomeEntry } from 'tinyzoo'
import type { CmsEntity, CmsRegistry } from 'tinyzoo'

// The home page: the page whose address part is 'home' (src/paths.ts, `isHomeEntry`). Every
// design loads it by that name for '/' (`useCmsPage('home')`), so its address part is fixed:
// renamed, or moved under another page, the website's front page would be gone. These checks
// refuse that (422). Another page taking the name is refused already: by the unique address part,
// or in a page tree by the address check ('/' is taken).

/** The field holding the address part of a collection that can hold the home page (the pages), else null. */
export function homeSlugField(reg: CmsRegistry, e: CmsEntity): string | null {
  if (e.singleton || !e.content?.path) return null
  const key = homeSlugKey(e.content.path, reg.locales)
  return key && (e.table as any)[key] ? key : null
}

/** Is this stored row (column properties, as selected) the home page? In a page tree: at the top. */
export function isHomeRow(reg: CmsRegistry, e: CmsEntity, row: Record<string, any> | null | undefined): boolean {
  const key = homeSlugField(reg, e)
  if (!key || !row) return false
  if (e.tree && (row[e.tree.parent + 'Id'] ?? null) !== null) return false
  return isHomeEntry(e.content!.path, reg.locales, { [key]: row[key] })
}

function refuse(path: string, message: string): never {
  throw createError({ statusCode: 422, statusMessage: 'Validation failed', data: [{ code: 'home_address', path: [path], message }] })
}

const KEEP = 'This is the home page of the website: its address is / and its address part stays "' + HOME_SLUG + '" (the website finds the page by it)'

/** A save of the entry (`values`: column properties to write) that would rename the home page or move it under another page. */
export function assertHomeAddressKept(reg: CmsRegistry, e: CmsEntity, old: Record<string, any>, values: Record<string, any>): void {
  if (!isHomeRow(reg, e, old)) return
  const key = homeSlugField(reg, e)!
  if (key in values && values[key] !== HOME_SLUG) refuse(key, KEEP)
  if (e.tree) {
    const parent = e.tree.parent + 'Id'
    if (parent in values && (values[parent] ?? null) !== null) assertHomeStaysOnTop(reg, e, old, values[parent])
  }
}

/** A page tree: the home page stays at the top (under another page it would be at /<parent>/home, and '/' would be empty). */
export function assertHomeStaysOnTop(reg: CmsRegistry, e: CmsEntity, row: Record<string, any>, parent: string | null): void {
  if (!e.tree || parent === null || !isHomeRow(reg, e, row)) return
  refuse(e.tree.parent, 'This is the home page of the website: it stays at the top, under no other page')
}

/**
 * A translation (`data`: the translated fields as written; null or missing = the default language's) of the
 * home page with an address part of its own: it stays 'home' (or empty), so its address stays the prefix ('/en').
 */
export function assertHomeTranslationAddress(reg: CmsRegistry, e: CmsEntity, base: Record<string, any>, data: Record<string, unknown>): void {
  const key = homeSlugField(reg, e)
  if (!key || !e.localized.includes(key) || !(key in data)) return
  const written = data[key]
  if (written === null || written === undefined || written === '' || written === HOME_SLUG) return
  if (isHomeRow(reg, e, base)) refuse(key, KEEP)
}
