/** What the graph says about a collection that can hold the home page (`home` of an entity, src/entity.ts). */
export interface CmsHomeGraph {
  /** The field holding the address part ('slug'). */
  key: string
  /** The home page's address part ('home'). */
  slug: string
  /** Its address per filled-in template: { '/home': '/', '/en/home': '/en' }. */
  addresses: Record<string, string>
}

/**
 * An address template of the graph (`previewPaths`, prefix included) filled in from an entry's
 * values ('/blog/:slug' → '/blog/hello'), or null when a part is empty. The home page's comes
 * out as the website has it, '/' (or '/en'), never '/home': the rule is the server's
 * (`sitePath`), handed over as `home.addresses`.
 */
export function cmsFillAddress(template: string | null | undefined, values: Record<string, any>, home?: CmsHomeGraph | null): string | null {
  if (!template) return null
  let ok = true
  const out = template.replace(/:(\w+)/g, (_m: string, k: string) => {
    const v = values[k]
    if (v === undefined || v === null || v === '') ok = false
    return encodeURIComponent(String(v ?? ''))
  })
  if (!ok) return null
  return home?.addresses[out] ?? out
}
