// Which design a piece of server work belongs to (tinyzoo's designs module, experimental): the
// design of its site, which is the site's content model. Every request runs inside its site
// (tinyzoo's server/plugins/cms-0-site.ts), and so do the site's background runs.
import { currentCmsSite } from '#imports'
import { designs } from '#tz-enclosure/server'
import { pluginNitroApp } from '../../../shared/plugin-sites'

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
 * of the design's sites (a layer's plugin: of the sites of the designs that extend the layer). What
 * would act for every site of the process (the app's own router and request handler) is refused
 * when the plugin starts, with the file and the reason.
 */
export function designNitroApp<T extends { hooks: any }>(nitroApp: T, designs: string | string[], file: string): T {
  const mine = new Set(typeof designs === 'string' ? [designs] : designs)
  const design = [...mine].join(', ')
  const ours = () => mine.has(currentDesignOfSite())
  const guard = (fn: (...args: any[]) => any) => function (this: unknown, ...args: any[]) {
    if (!ours()) return
    return fn.apply(this, args)
  }
  const refuse = (what: string, why: string) => new Error(`[tinyzoo] design "${design}": ${file} uses ${what}, which an enclosure does not carry (${why})`)
  // Hooks of the process that other sites' code (and tinyzoo's) have registered must stay.
  const REMOVERS = new Set(['removeHook', 'removeHooks', 'removeAllHooks', 'clearHook'])
  // Running hooks is for the design's own site work: a call at start-up or from another site's work would run every site's hooks.
  const CALLERS = new Set(['callHook', 'callHookParallel', 'callHookWith'])
  const hooks = new Proxy(nitroApp.hooks, {
    get(target, prop) {
      if (prop === 'hook' || prop === 'hookOnce') return (name: string, fn: (...args: any[]) => any, ...rest: unknown[]) => target[prop](name, guard(fn), ...rest)
      if (prop === 'addHooks') return (all: Record<string, (...args: any[]) => any>) => target.addHooks(Object.fromEntries(Object.entries(all).map(([k, f]) => [k, guard(f)])))
      // `beforeEach(fn)` / `afterEach(fn)` run around every hook call of the process: guarded like a hook.
      if (prop === 'beforeEach' || prop === 'afterEach') return (fn: (...args: any[]) => any) => target[prop](guard(fn))
      if (typeof prop === 'string' && REMOVERS.has(prop)) {
        throw refuse(`nitroApp.hooks.${prop}`, 'it would remove hooks of other sites; a hook of the design ends itself by checking its own state')
      }
      if (typeof prop === 'string' && CALLERS.has(prop)) {
        return (...args: any[]) => {
          if (!ours()) throw refuse(`nitroApp.hooks.${prop}("${String(args[0])}") outside the work of its sites`, 'it would run the hooks of every site')
          return (target as any)[prop](...args)
        }
      }
      // The hook table itself (hookable's `_hooks`, `_before`, `_after`, `_deprecatedHooks`) is the process's.
      if (typeof prop === 'string' && prop.startsWith('_')) throw refuse(`nitroApp.hooks.${prop}`, 'it is the process\'s own hook table')
      const value = Reflect.get(target, prop)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
  return new Proxy(nitroApp, {
    get(target, prop) {
      if (prop === 'hooks') return hooks
      if (prop === 'h3App' || prop === 'router' || prop === '_h3App') {
        throw new Error(`[tinyzoo] design "${design}": ${file} uses nitroApp.${String(prop)}, which an enclosure does not carry (it would act for every site of the process); use server/middleware or server/api`)
      }
      return Reflect.get(target, prop)
    },
    set(_target, prop) {
      throw refuse(`nitroApp.${String(prop)} = …`, 'it would replace what every site uses')
    },
  })
}

/**
 * The Nitro app as a Nitro plugin of a Nuxt module that only some designs list sees it (designs/modules.ts):
 * the hooks it registers run only in the work of those designs' sites. Unlike a design's own plugin, a
 * module's may use the rest of the app as it does in any build.
 */
export function designsNitroApp<T extends { hooks: any }>(nitroApp: T, ids: readonly string[]): T {
  return pluginNitroApp(nitroApp, () => ids.includes(currentDesignOfSite()), () => !!currentCmsSite())
}
