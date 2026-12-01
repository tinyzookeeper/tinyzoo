import { describe, expect, it, vi } from 'vitest'
import { designOver } from '../../packages/cms/designs/runtime/merge'

// What keeps one design's code and settings from reaching another site's: the guarded Nitro app
// of a design's server plugin, and the copy of a design's app config that every site gets.
let site: { model: string } | null = null
vi.mock('#imports', () => ({ currentCmsSite: () => site, cmsSiteScoped: () => Object.assign(() => null, { set() {} }), useAppConfig: () => ({}), useRuntimeConfig: () => ({}) }))
vi.mock('#tz-enclosure/server', () => ({ designs: { alpha: { public: { map: { zoom: 12 }, tags: ['a'] } }, beta: {}, gamma: {} } }))

// The file imports Nuxt's virtual modules, which only exist in a build: the root type check must not
// follow it, so the path is not a literal (vitest resolves it with the mocks above).
const statePath = '../../packages/cms/designs/runtime/server/state'
const { designNitroApp } = (await import(/* @vite-ignore */ statePath)) as { designNitroApp: <T extends { hooks: any }>(app: T, design: string | string[], file: string) => T }
const configPath = '../../packages/cms/designs/runtime/server/config'
const { siteRuntimeConfig } = (await import(/* @vite-ignore */ configPath)) as { siteRuntimeConfig: (base: Record<string, any>, site: { model: string; publicUrl: string; public?: Record<string, any> }) => Record<string, any> }

/** A hookable-like app: records what the raw hooks were asked. */
function fakeApp() {
  const registered: Record<string, ((...a: any[]) => any)[]> = {}
  const calls: string[] = []
  const hooks: any = {
    _hooks: registered,
    hook: (n: string, f: any) => { (registered[n] ??= []).push(f) },
    hookOnce: (n: string, f: any) => { (registered[n] ??= []).push(f) },
    addHooks: (all: Record<string, any>) => { for (const [n, f] of Object.entries(all)) (registered[n] ??= []).push(f) },
    beforeEach: (f: any) => { (registered['*before'] ??= []).push(f) },
    afterEach: (f: any) => { (registered['*after'] ??= []).push(f) },
    removeHook: () => calls.push('removeHook'),
    removeHooks: () => calls.push('removeHooks'),
    removeAllHooks: () => calls.push('removeAllHooks'),
    callHook: (n: string) => { calls.push(`callHook ${n}`); return 'called' },
    callHookParallel: (n: string) => calls.push(`parallel ${n}`),
    callHookWith: (_c: any, n: string) => calls.push(`with ${n}`),
  }
  return { app: { hooks, h3App: {}, router: {}, localFetch: () => 'ok' } as any, registered, calls }
}

describe('designNitroApp', () => {
  it('runs a hook, beforeEach and afterEach only in work of its own design', () => {
    const { app, registered } = fakeApp()
    const guarded = designNitroApp(app, 'alpha', 'p.ts')
    const ran: string[] = []
    guarded.hooks.hook('x', () => ran.push('hook'))
    guarded.hooks.beforeEach(() => ran.push('before'))
    guarded.hooks.afterEach(() => ran.push('after'))
    const fire = () => Object.values(registered).flat().forEach((f) => f())
    site = { model: 'beta' }
    fire()
    expect(ran).toEqual([])
    site = null
    fire()
    expect(ran).toEqual([])
    site = { model: 'alpha' }
    fire()
    expect(ran.sort()).toEqual(['after', 'before', 'hook'])
  })
  it('runs a hook of a layer\'s plugin in the work of any of the designs that extend it, and in no other', () => {
    const { app, registered } = fakeApp()
    const guarded = designNitroApp(app, ['alpha', 'gamma'], 'p.ts')
    const ran: string[] = []
    guarded.hooks.hook('x', () => ran.push('hook'))
    const fire = () => Object.values(registered).flat().forEach((f) => f())
    for (const model of ['beta', '']) { site = model ? { model } : null; fire() }
    expect(ran).toEqual([])
    for (const model of ['alpha', 'gamma']) { site = { model }; fire() }
    expect(ran).toEqual(['hook', 'hook'])
  })
  it('names every design when it refuses, and lets a hook be called from any of their sites', () => {
    const { app, calls } = fakeApp()
    const guarded = designNitroApp(app, ['alpha', 'gamma'], 'layer/plugins/p.ts')
    expect(() => guarded.hooks.removeHook).toThrow(/design "alpha, gamma": layer\/plugins\/p\.ts uses nitroApp\.hooks\./)
    site = { model: 'beta' }
    expect(() => guarded.hooks.callHook('close')).toThrow(/design "alpha, gamma"/)
    site = { model: 'gamma' }
    expect(guarded.hooks.callHook('mine')).toBe('called')
    expect(calls).toEqual(['callHook mine'])
  })
  it('refuses to remove hooks or to read the hook table, naming the design and the file', () => {
    const { app, calls } = fakeApp()
    const guarded = designNitroApp(app, 'alpha', 'server/plugins/p.ts')
    for (const name of ['removeHook', 'removeHooks', 'removeAllHooks', '_hooks']) {
      expect(() => (guarded.hooks as any)[name]).toThrow(/design "alpha": server\/plugins\/p\.ts uses nitroApp\.hooks\./)
    }
    expect(calls).toEqual([])
  })
  it('lets a hook be called only from the work of a site of the design', () => {
    const { app, calls } = fakeApp()
    const guarded = designNitroApp(app, 'alpha', 'p.ts')
    site = null
    expect(() => guarded.hooks.callHook('close')).toThrow(/outside the work of its sites/)
    site = { model: 'beta' }
    expect(() => guarded.hooks.callHookParallel('close')).toThrow(/design "alpha"/)
    expect(() => guarded.hooks.callHookWith(() => 1, 'close')).toThrow(/design "alpha"/)
    expect(calls).toEqual([])
    site = { model: 'alpha' }
    expect(guarded.hooks.callHook('mine')).toBe('called')
    expect(calls).toEqual(['callHook mine'])
  })
  it('still refuses the router and the request handler, and replacing anything on the app', () => {
    const guarded = designNitroApp(fakeApp().app, 'alpha', 'p.ts')
    expect(() => guarded.h3App).toThrow(/nitroApp\.h3App/)
    expect(() => (guarded as any).router).toThrow(/nitroApp\.router/)
    expect(() => { (guarded as any).localFetch = () => 1 }).toThrow(/nitroApp\.localFetch/)
    expect((guarded as any).localFetch()).toBe('ok')
  })
})

describe('designOver', () => {
  it('lays the design over the shared values as before', () => {
    expect(designOver({ ui: { colors: { primary: 'red' } }, list: ['a'], gone: null }, { ui: { colors: { neutral: 'zinc' } }, list: ['b'], gone: 1 }))
      .toEqual({ ui: { colors: { primary: 'red', neutral: 'zinc' } }, list: ['a', 'b'], gone: 1 })
  })
  it('gives every site its own copy: a change on one site does not show on another, on the design or on the shared config', () => {
    const defaults = { ui: { colors: { primary: 'red' } }, nav: [{ label: 'Home' }], social: { links: ['x'] } }
    const shared = { ui: { icons: { a: 1 } }, flags: { beta: false } }
    const one = designOver(defaults, shared)
    const two = designOver(defaults, shared)
    one.ui.colors.primary = 'blue'
    one.nav[0].label = 'Changed'
    one.nav.push({ label: 'Extra' })
    one.social.links.push('y')
    one.ui.icons.a = 2
    one.flags.beta = true
    expect(two).toEqual({ ui: { colors: { primary: 'red' }, icons: { a: 1 } }, nav: [{ label: 'Home' }], social: { links: ['x'] }, flags: { beta: false } })
    expect(defaults).toEqual({ ui: { colors: { primary: 'red' } }, nav: [{ label: 'Home' }], social: { links: ['x'] } })
    expect(shared).toEqual({ ui: { icons: { a: 1 } }, flags: { beta: false } })
  })
  it('gives every site its own copy of its design\'s public settings, and none of another design\'s', () => {
    const base = { public: { shared: true } }
    const one = siteRuntimeConfig(base, { model: 'alpha', publicUrl: 'https://one.example' })
    const two = siteRuntimeConfig(base, { model: 'alpha', publicUrl: 'https://two.example', public: { tags: ['b'] } })
    const other = siteRuntimeConfig(base, { model: 'beta', publicUrl: 'https://three.example' })
    one.public.map.zoom = 3
    one.public.tags.push('changed')
    expect(two.public).toEqual({ shared: true, map: { zoom: 12 }, tags: ['b'] })
    expect(siteRuntimeConfig(base, { model: 'alpha', publicUrl: 'https://four.example' }).public).toEqual({ shared: true, map: { zoom: 12 }, tags: ['a'] })
    expect(other.public).toEqual({ shared: true })
    expect(other.cms.publicUrl).toBe('https://three.example')
  })
})
