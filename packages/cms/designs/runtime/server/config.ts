// The settings a design's server code reads, per site (tinyzoo's designs module, experimental).
// In a design's own server files `useRuntimeConfig()` and `useAppConfig()` are these: the site's
// public settings (the design's defaults, then the site's row, `public`) and its address, and the
// design's app.config. With an event they are the request's, which server/plugin.ts has made the
// same. Outside any site (a plugin when the process starts) they are the process's own.
import { cmsSiteScoped, currentCmsSite, useAppConfig as nitroAppConfig, useRuntimeConfig as nitroRuntimeConfig } from '#imports'
import { designs } from '#tz-enclosure/server'
import { designOver } from '../merge'

type Obj = Record<string, any>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)

/** `over` laid over `base`, deeply (objects merge, everything else replaces). Returns a new object. */
export function layOver(base: Obj, over: Obj): Obj {
  const out: Obj = { ...base }
  for (const [k, v] of Object.entries(over)) out[k] = isObj(v) && isObj(out[k]) ? layOver(out[k], v) : v
  return out
}

/** The site's settings over a copy of the process's: what a design's code reads. */
export function siteRuntimeConfig(base: Obj, site: { model: string; publicUrl: string; public?: Obj }): Obj {
  const d = designs[site.model]
  return {
    ...base,
    // Copies of the design's and the row's values: a site's code that changes its settings must not
    // change them for the other sites of the same design.
    public: layOver(layOver(base.public ?? {}, structuredClone(d?.public ?? {})), structuredClone(site.public ?? {})),
    cms: { ...(base.cms ?? {}), publicUrl: site.publicUrl },
  }
}

const perSite = cmsSiteScoped<Obj | null>(() => null)
const appPerSite = cmsSiteScoped<Obj | null>(() => null)

export function useRuntimeConfig(event?: any): any {
  if (event) return nitroRuntimeConfig(event)
  const site = currentCmsSite()
  if (!site) return nitroRuntimeConfig()
  let config = perSite()
  if (!config) {
    config = siteRuntimeConfig(nitroRuntimeConfig() as Obj, site as any)
    perSite.set(config)
  }
  return config
}

export function useAppConfig(event?: any): any {
  if (event) return nitroAppConfig(event)
  const site = currentCmsSite()
  if (!site) return nitroAppConfig()
  let config = appPerSite()
  if (!config) {
    config = designOver(designs[site.model]?.appConfig ?? {}, nitroAppConfig() as Obj)
    appPerSite.set(config)
  }
  return config
}
