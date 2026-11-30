// Which design a piece of server work belongs to (tinyzoo's designs module, experimental): the
// design of its site, which is the site's content model. Every request runs inside its site
// (tinyzoo's server/plugins/cms-0-site.ts), and so do the site's background runs.
import { currentCmsSite } from '#imports'
import { designs } from '#tz-enclosure/server'

/** The design of the current site, or '' (no site, or a site of a model that is not one of the designs). */
export function currentDesignOfSite(): string {
  const site = currentCmsSite()
  return site && Object.hasOwn(designs, site.model) ? site.model : ''
}

/** The design of a request (kept on it), or of the current work when there is no request. */
export function enclosureDesignOf(event?: { context?: Record<string, any> } | null): string {
  if (typeof event?.context?.siteDesign === 'string') return event.context.siteDesign
  const id = currentDesignOfSite()
  if (event?.context) event.context.siteDesign = id
  return id
}

/**
 * The Nitro app as a design's server plugin sees it: the hooks it registers run only in the work
 * of the design's sites. What would act for every site of the process (the app's own router and
 * request handler) is refused when the plugin starts, with the file and the reason.
 */
export function designNitroApp<T extends { hooks: any }>(nitroApp: T, design: string, file: string): T {
  const guard = (fn: (...args: any[]) => any) => function (this: unknown, ...args: any[]) {
    if (currentDesignOfSite() !== design) return
    return fn.apply(this, args)
  }
  const hooks = new Proxy(nitroApp.hooks, {
    get(target, prop) {
      if (prop === 'hook' || prop === 'hookOnce') return (name: string, fn: (...args: any[]) => any, ...rest: unknown[]) => target[prop](name, guard(fn), ...rest)
      if (prop === 'addHooks') return (all: Record<string, (...args: any[]) => any>) => target.addHooks(Object.fromEntries(Object.entries(all).map(([k, f]) => [k, guard(f)])))
      const value = Reflect.get(target, prop)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
  return new Proxy(nitroApp, {
    get(target, prop) {
      if (prop === 'hooks') return hooks
      if (prop === 'h3App' || prop === 'router') {
        throw new Error(`[tinyzoo] design "${design}": ${file} uses nitroApp.${String(prop)}, which an enclosure does not carry (it would act for every site of the process); use server/middleware or server/api`)
      }
      return Reflect.get(target, prop)
    },
  })
}
