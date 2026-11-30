/**
 * The app config the server reads (`cms.admin` for the admin's theme and the export's names),
 * for the current site (experimental, for enclosures: `tinyzoo/designs`).
 *
 * In an enclosure each design brings its own `app.config.ts`. The designs module registers it
 * at start by the name of the content model the design is (`cmsSetModelAppConfig`), and
 * `cmsAppConfig()` lays the current site's model's values over Nitro's `useAppConfig()`:
 * objects merge, anything else replaces. Without a registration, and in single mode, it is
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

/** `over` laid over `base` deeply, as a new object. */
function layer(base: Record<string, any>, over: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = { ...base }
  for (const [key, value] of Object.entries(over)) out[key] = isPlain(value) && isPlain(out[key]) ? layer(out[key], value) : value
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
