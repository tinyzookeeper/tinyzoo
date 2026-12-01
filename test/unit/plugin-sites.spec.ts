import { describe, expect, it } from 'vitest'
import { fieldsOn, pluginIsOn, pluginNitroApp, piecesOn } from '../../packages/cms/shared/plugin-sites'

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
