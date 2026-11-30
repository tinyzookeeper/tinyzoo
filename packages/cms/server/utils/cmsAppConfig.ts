/**
 * The app config the server reads (`cms.admin` for the admin's theme and the export's names),
 * for the current site (experimental, for enclosures: `tinyzoo/designs`).
 *
 * In an enclosure each design brings its own `app.config.ts`. The designs module registers it
 * at start by the name of the content model the design is (`cmsSetModelAppConfig`), and
 * `cmsAppConfig()` lays the current site's model's values over Nitro's `useAppConfig()` the way
 * Nuxt merges a site's app.config over its layers'. Without a registration, and in single mode, it is
 * `useAppConfig()` itself.
 */

/** The app config of each content model, by model name: set at start, the same for every site. */
const registered = cmsProcessWide(new Map<string, Record<string, unknown>>(), 'the app config of each design, registered at start by the designs module')

/** The merged config of the current site (made on first read). */
const merged = cmsSiteScoped(() => null as { model: string; value: Record<string, any> } | null)

/** Register the app config a content model's design brings. Called at start by the designs module's server plugin. */
export function cmsSetModelAppConfig(model: string, config: Record<string, unknown>): void {
  registered.set(model, config)
}

const isPlain = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype

/**
 * `own` over `base` as Nuxt merges a site's app.config over its layers' (defu): `own` wins, a value
 * it leaves out (undefined or null) comes from `base`, objects merge, arrays are `own`'s items then
 * `base`'s. So a design's site reads the app config it has in its own build.
 */
function layer(base: Record<string, any>, own: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = { ...base }
  for (const [key, value] of Object.entries(own)) {
    if (value === undefined || value === null) continue
    const had = out[key]
    if (Array.isArray(value) && Array.isArray(had)) out[key] = [...value, ...had]
    else if (isPlain(value) && isPlain(had)) out[key] = layer(had, value)
    else out[key] = value
  }
  return out
}

/** Nitro's app config with the current site's model's registered config laid over it. */
export function cmsAppConfig(): Record<string, any> {
  const base = useAppConfig() as Record<string, any>
  if (!cmsIsMultiTenant() || !registered.size) return base
  const model = useCmsSite().model
  const own = registered.get(model)
  if (!own) return base
  const cached = merged()
  if (cached && cached.model === model) return cached.value
  const value = layer(base, own)
  merged.set({ model, value })
  return value
}
