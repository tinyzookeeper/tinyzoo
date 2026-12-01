// A plugin that only some content models of a multi-model build have (experimental) acts only on
// the sites of those models. Pure, so the server, the app and the tests share it. "Which plugins a
// site has" is a list of names, or null where every plugin of the build is on (a single-model build).

/** The state key the server's answer is kept under, so the browser gets it in the page's payload. */
export const PLUGINS_ON_STATE = 'cms-plugins-on'

/** Whether the plugin is on for a site with these plugins (null: all are). */
export function pluginIsOn(on: readonly string[] | null | undefined, plugin: string): boolean {
  return !on || on.includes(plugin)
}

/** What the site's plugins bring (nav items, widgets, panels…): the pieces of plugins that are on. */
export function piecesOn<T extends { plugin: string }>(pieces: readonly T[], on: readonly string[] | null | undefined): T[] {
  return on ? pieces.filter((p) => on.includes(p.plugin)) : [...pieces]
}

/** Field renderers by field type, without those of plugins that are off. */
export function fieldsOn<T extends { plugin: string }>(fields: Record<string, T> | undefined, on: readonly string[] | null | undefined): Record<string, T> | undefined {
  if (!fields || !on) return fields
  return Object.fromEntries(Object.entries(fields).filter(([, f]) => on.includes(f.plugin)))
}

/**
 * The Nitro app as a server plugin of a plugin that is not in every model sees it: the hooks it
 * registers run only in the work of sites where `isOn()` is true. The rest is the app itself.
 */
export function pluginNitroApp<T extends { hooks: any }>(nitroApp: T, isOn: () => boolean): T {
  const guard = (fn: (...args: any[]) => any) => function (this: unknown, ...args: any[]) {
    if (!isOn()) return
    return fn.apply(this, args)
  }
  const hooks = new Proxy(nitroApp.hooks, {
    get(target, prop) {
      if (prop === 'hook' || prop === 'hookOnce') return (name: string, fn: (...args: any[]) => any, ...rest: unknown[]) => target[prop](name, guard(fn), ...rest)
      if (prop === 'addHooks') return (all: Record<string, (...args: any[]) => any>) => target.addHooks(Object.fromEntries(Object.entries(all).map(([k, f]) => [k, guard(f)])))
      // `beforeEach(fn)` / `afterEach(fn)` run around every hook call of the process: guarded like a hook.
      if (prop === 'beforeEach' || prop === 'afterEach') return (fn: (...args: any[]) => any) => target[prop](guard(fn))
      const value = Reflect.get(target, prop)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
  return new Proxy(nitroApp, { get: (target, prop) => (prop === 'hooks' ? hooks : Reflect.get(target, prop)) })
}
