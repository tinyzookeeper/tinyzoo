import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'
import { fieldsOn, pluginIsOn, pluginNitroApp, piecesOn, pluginsConfigOn } from '../../packages/cms/shared/plugin-sites'

function fakeApp() {
  const calls: string[] = []
  const hooks = {
    registered: [] as Array<[string, (...a: any[]) => any]>,
    hook(name: string, fn: (...a: any[]) => any) { this.registered.push([name, fn]); return () => {} },
    hookOnce(name: string, fn: (...a: any[]) => any) { this.registered.push([name, fn]) },
    addHooks(all: Record<string, (...a: any[]) => any>) { for (const [k, f] of Object.entries(all)) this.registered.push([k, f]) },
    beforeEach(fn: (...a: any[]) => any) { this.registered.push(['beforeEach', fn]) },
    afterEach(fn: (...a: any[]) => any) { this.registered.push(['afterEach', fn]) },
    callHook(name: string) { calls.push(name) },
  }
  return { app: { hooks, other: 7 }, hooks, calls }
}

describe('pluginIsOn / piecesOn / fieldsOn', () => {
  it('everything is on when the list is null or missing', () => {
    expect(pluginIsOn(null, 'a')).toBe(true)
    expect(pluginIsOn(undefined, 'a')).toBe(true)
    expect(piecesOn([{ plugin: 'a' }, { plugin: 'b' }], null)).toHaveLength(2)
    const f = { x: { plugin: 'a' } }
    expect(fieldsOn(f, null)).toBe(f)
  })
  it('keeps the pieces of the plugins the site has', () => {
    expect(pluginIsOn(['a'], 'b')).toBe(false)
    expect(piecesOn([{ plugin: 'a', n: 1 }, { plugin: 'b', n: 2 }], ['b'])).toEqual([{ plugin: 'b', n: 2 }])
    expect(piecesOn([{ plugin: 'a' }], [])).toEqual([])
    expect(fieldsOn({ x: { plugin: 'a' }, y: { plugin: 'b' } }, ['b'])).toEqual({ y: { plugin: 'b' } })
    expect(fieldsOn(undefined, ['a'])).toBeUndefined()
  })
})

describe('pluginNitroApp', () => {
  it('runs a hook only while the plugin is on for the current work', () => {
    const { app, hooks } = fakeApp()
    let on = false
    const guarded = pluginNitroApp(app, () => on)
    const ran: string[] = []
    guarded.hooks.hook('a', () => { ran.push('a') })
    guarded.hooks.hookOnce('b', () => { ran.push('b') })
    guarded.hooks.addHooks({ c: () => { ran.push('c') } })
    guarded.hooks.beforeEach(() => { ran.push('before') })
    guarded.hooks.afterEach(() => { ran.push('after') })
    expect(hooks.registered.map(([n]) => n)).toEqual(['a', 'b', 'c', 'beforeEach', 'afterEach'])
    for (const [, fn] of hooks.registered) fn()
    expect(ran).toEqual([])
    on = true
    for (const [, fn] of hooks.registered) fn()
    expect(ran).toEqual(['a', 'b', 'c', 'before', 'after'])
  })
  it('lets work that belongs to no site through (the server stopping), so the plugin can do its per-site work', () => {
    const { app, hooks } = fakeApp()
    let on = false
    let inSite = false
    const guarded = pluginNitroApp(app, () => on, () => inSite)
    const ran: string[] = []
    guarded.hooks.hook('close', () => { ran.push('close') })
    guarded.hooks.addHooks({ other: () => { ran.push('other') } })
    // Outside any site: the handler runs, whatever the plugin's state.
    for (const [, fn] of hooks.registered) fn()
    expect(ran).toEqual(['close', 'other'])
    // Inside a site without the plugin: skipped. Inside one with it: runs.
    ran.length = 0
    inSite = true
    for (const [, fn] of hooks.registered) fn()
    expect(ran).toEqual([])
    on = true
    for (const [, fn] of hooks.registered) fn()
    expect(ran).toEqual(['close', 'other'])
  })
  it('a hookOnce is not used up by a site without the plugin', () => {
    const { app, hooks } = fakeApp()
    let on = false
    const guarded = pluginNitroApp(app, () => on)
    let n = 0
    guarded.hooks.hookOnce('x', () => { n++ })
    const fire = () => { for (const [name, fn] of [...hooks.registered]) if (name === 'x') fn() }
    fire()
    expect(n).toBe(0)
    on = true
    fire()
    fire()
    expect(n).toBe(1)
  })
  it('with the real hook table: `close` fired outside a site reaches the handler, and a once is kept for a site that has the plugin', async () => {
    // Nuxt's own copy of hookable (it is not a dependency of the repo).
    const nuxtRequire = createRequire(new URL('../../packages/cms/package.json', import.meta.url))
    const { createHooks } = await import(pathToFileURL(createRequire(nuxtRequire.resolve('nuxt/package.json')).resolve('hookable')).href)
    const nitro = { hooks: createHooks() }
    let site: 'with' | 'without' | null = null
    const guarded = pluginNitroApp(nitro, () => site === 'with', () => site !== null)
    const ran: string[] = []
    guarded.hooks.hook('close', () => { ran.push('close') })
    guarded.hooks.hookOnce('first', () => { ran.push('first') })
    site = 'without'
    await nitro.hooks.callHook('first')
    expect(ran).toEqual([])
    site = 'with'
    await nitro.hooks.callHook('first')
    await nitro.hooks.callHook('first')
    expect(ran).toEqual(['first'])
    site = null
    await nitro.hooks.callHook('close')
    expect(ran).toEqual(['first', 'close'])
  })
  it('passes arguments and the result through, and leaves the rest of the app alone', () => {
    const { app, hooks, calls } = fakeApp()
    const guarded = pluginNitroApp(app, () => true)
    let seen: unknown[] = []
    guarded.hooks.hook('x', (...args: unknown[]) => { seen = args; return 5 })
    expect(hooks.registered[0]![1](1, 2)).toBe(5)
    expect(seen).toEqual([1, 2])
    guarded.hooks.callHook('later')
    expect(calls).toEqual(['later'])
    expect((guarded as any).other).toBe(7)
  })
})

describe('pluginsConfigOn', () => {
  const config = {
    plugins: [{ name: 'consent', version: '1' }, { name: 'stats', version: '1' }],
    navItems: [{ plugin: 'consent', to: '/admin/consent' }, { plugin: 'stats', to: '/admin/stats' }],
    fields: { color: { plugin: 'consent', edit: 'X' }, chart: { plugin: 'stats', edit: 'Y' } },
    dashboardWidgets: [{ plugin: 'stats', component: 'W' }],
    entityPanels: [{ plugin: 'consent', component: 'P' }],
    messages: { consent: { cs: { a: 'b' } }, stats: { cs: { c: 'd' } } },
  }

  it('leaves out the pieces and texts of the plugins a site does not have', () => {
    const mine = pluginsConfigOn(config, ['stats'])
    expect(mine.plugins!.map((p) => p.name)).toEqual(['stats'])
    expect(mine.navItems!.map((i) => i.plugin)).toEqual(['stats'])
    expect(Object.keys(mine.fields!)).toEqual(['chart'])
    expect(mine.dashboardWidgets).toHaveLength(1)
    expect(mine.entityPanels).toEqual([])
    expect(Object.keys(mine.messages!)).toEqual(['stats'])
    expect(pluginsConfigOn(config, []).messages).toEqual({})
  })

  it('is the same object when every plugin is on, and does not change the build\'s', () => {
    expect(pluginsConfigOn(config, ['consent', 'stats'])).toBe(config)
    pluginsConfigOn(config, [])
    expect(Object.keys(config.messages)).toEqual(['consent', 'stats'])
  })
})
