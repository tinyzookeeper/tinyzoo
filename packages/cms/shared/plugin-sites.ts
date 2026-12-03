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

/** The build's plugin settings in the public runtime config (module.ts: `runtimeConfig.public.cmsPlugins`). */
export interface PluginsConfig {
  plugins?: { name: string }[]
  navItems?: { plugin: string }[]
  fields?: Record<string, { plugin: string }>
  dashboardWidgets?: { plugin: string }[]
  entityPanels?: { plugin: string }[]
  /** Each plugin's own texts, by plugin name. */
  messages?: Record<string, unknown>
}

/**
 * The plugin settings a page of a site with these plugins carries: the build's, without the pieces and
 * texts of plugins the site does not have (a multi-model build holds every model's). The same object
 * when every plugin is on.
 */
export function pluginsConfigOn<T extends PluginsConfig>(config: T, on: readonly string[]): T {
  const off = (config.plugins ?? []).map((p) => p.name).filter((n) => !on.includes(n))
  if (!off.length) return config
  const keep = <P extends { plugin: string }>(list: P[] | undefined) => list?.filter((p) => !off.includes(p.plugin))
  return {
    ...config,
    plugins: config.plugins?.filter((p) => !off.includes(p.name)),
    navItems: keep(config.navItems),
    fields: config.fields && Object.fromEntries(Object.entries(config.fields).filter(([, f]) => !off.includes(f.plugin))),
    dashboardWidgets: keep(config.dashboardWidgets),
    entityPanels: keep(config.entityPanels),
    messages: config.messages && Object.fromEntries(Object.entries(config.messages).filter(([name]) => !off.includes(name))),
  }
}

/**
 * The Nitro app as a server plugin of a plugin that is not in every model sees it: the hooks it
 * registers are skipped only in the work of a site where `isOn()` is false. Work that belongs to
 * no site (`inSite()` is false: the `close` hook when the server stops, a request no site answered)
 * reaches the handler, which does its own per-site work (analytics' flush writes every site's
 * buffer). A `hookOnce` is used up by the first call that reaches it, not by a site without the
 * plugin. The rest is the app itself.
 */
export function pluginNitroApp<T extends { hooks: any }>(nitroApp: T, isOn: () => boolean, inSite: () => boolean = () => true): T {
  const runs = () => !inSite() || isOn()
  const guard = (fn: (...args: any[]) => any) => function (this: unknown, ...args: any[]) {
    if (!runs()) return
    return fn.apply(this, args)
  }
  const once = (target: any, name: string, fn: (...args: any[]) => any, rest: unknown[]) => {
    let spent = false
    const off: () => void = target.hook(name, function (this: unknown, ...args: any[]) {
      if (spent || !runs()) return
      spent = true
      off?.()
      return fn.apply(this, args)
    }, ...rest)
    return off
  }
  const hooks = new Proxy(nitroApp.hooks, {
    get(target, prop) {
      if (prop === 'hook') return (name: string, fn: (...args: any[]) => any, ...rest: unknown[]) => target.hook(name, guard(fn), ...rest)
      if (prop === 'hookOnce') return (name: string, fn: (...args: any[]) => any, ...rest: unknown[]) => once(target, name, fn, rest)
      if (prop === 'addHooks') return (all: Record<string, (...args: any[]) => any>) => target.addHooks(Object.fromEntries(Object.entries(all).map(([k, f]) => [k, guard(f)])))
      // `beforeEach(fn)` / `afterEach(fn)` run around every hook call of the process: guarded like a hook.
      if (prop === 'beforeEach' || prop === 'afterEach') return (fn: (...args: any[]) => any) => target[prop](guard(fn))
      const value = Reflect.get(target, prop)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
  return new Proxy(nitroApp, { get: (target, prop) => (prop === 'hooks' ? hooks : Reflect.get(target, prop)) })
}
