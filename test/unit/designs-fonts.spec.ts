import { describe, expect, it } from 'vitest'
import { designOwnedFamilies, mergeFontOptions, releaseDesignFonts, unionWeights } from '../../packages/cms/designs/fonts'

describe('designOwnedFamilies', () => {
  it('names what the designs declare, without what the layers beneath the app declare', () => {
    const own = designOwnedFamilies([['Lora', 'Inter'], undefined, ['lora', 'Hanken Grotesk']], ['inter'])
    expect([...own].sort()).toEqual(['hanken grotesk', 'lora'])
  })
})

describe('releaseDesignFonts', () => {
  const fakeNuxt = (families: unknown[], layers: unknown[][]) => {
    const hooks: Record<string, () => void> = {}
    const nuxt = {
      options: { fonts: { families }, _layers: [{ config: {} }, ...layers.map((f) => ({ config: { fonts: { families: f } } }))] },
      hook: (name: string, fn: () => void) => { hooks[name] = fn },
    }
    return { nuxt: nuxt as any, hooks }
  }

  it('waits for the modules, then drops `global` of the design families only', () => {
    const lora = { name: 'Lora', global: true }
    const inter = { name: 'Inter', global: true }
    const quiet = { name: 'Quiet', weights: [400] }
    const { nuxt, hooks } = fakeNuxt([lora, inter, quiet, 'Plain'], [[{ name: 'Inter', global: true }]])
    releaseDesignFonts(nuxt, [['Lora', 'Inter', 'Quiet', 'Plain']])
    expect(lora.global).toBe(true)
    hooks['modules:done']!()
    expect(lora.global).toBe(false)
    expect(inter.global).toBe(true)
    expect(quiet).toEqual({ name: 'Quiet', weights: [400] })
  })

  it('leaves a family no design names alone, and copes without a font list', () => {
    const shared = { name: 'Manrope', global: true }
    const { nuxt, hooks } = fakeNuxt([shared], [])
    releaseDesignFonts(nuxt, [['Lora'], undefined])
    hooks['modules:done']!()
    expect(shared.global).toBe(true)
    const none = { options: { _layers: [] }, hook: (_n: string, fn: () => void) => fn() }
    expect(() => releaseDesignFonts(none as any, [['Lora']])).not.toThrow()
  })
})

describe('unionWeights', () => {
  it('is the sorted union of static weights', () => {
    expect(unionWeights([400, 500], [400, 500, 700])).toEqual([400, 500, 700])
    expect(unionWeights([700, 400], [500])).toEqual([400, 500, 700])
    expect(unionWeights(['400', 700], [400])).toEqual([400, 700])
  })
  it('is one range over all when either is a range', () => {
    expect(unionWeights(['300 500'], ['300 500'])).toEqual(['300 500'])
    expect(unionWeights([400], ['400 900'])).toEqual(['400 900'])
    expect(unionWeights(['300 500'], [200, 700])).toEqual(['200 700'])
  })
})

describe('mergeFontOptions', () => {
  const merge = (sources: { id: string; value: unknown }[]) => {
    const warnings: string[] = []
    return { out: mergeFontOptions(sources, warnings) as any, warnings }
  }
  const src = (id: string, value: unknown) => ({ id, value })
  const fam = (out: any, name: string) => out.families.find((f: any) => f.name === name)

  it('lists a family in several designs once, with every weight of them all', () => {
    const { out } = merge([
      src('a', { families: [{ name: 'Inter', weights: [400, 500] }, { name: 'Lora', weights: [400] }] }),
      src('b', { families: [{ name: 'Inter', weights: [700] }] }),
    ])
    expect(out.families.map((f: any) => f.name)).toEqual(['Inter', 'Lora'])
    expect(fam(out, 'Inter').weights).toEqual([400, 500, 700])
  })

  it('puts weight ranges together into one range', () => {
    const { out } = merge([
      src('a', { families: [{ name: 'Newsreader', weights: ['300 500'] }] }),
      src('b', { families: [{ name: 'Newsreader', weights: ['200 400'] }] }),
    ])
    expect(fam(out, 'Newsreader').weights).toEqual(['200 500'])
  })

  // A family that names no styles is fetched in @nuxt/fonts' default ones; asking for only the
  // normal style would fetch other files and draw the letters differently.
  it('names no styles for a family no design names styles for, and the default ones where one design names none', () => {
    const jost = (styles?: string[]) => ({ families: [{ name: 'Jost', weights: [400], ...(styles ? { styles } : {}) }] })
    expect(fam(merge([src('a', jost()), src('b', jost())]).out, 'Jost')).not.toHaveProperty('styles')
    expect(fam(merge([src('a', jost(['normal'])), src('b', jost())]).out, 'Jost').styles).toEqual(['normal', 'italic'])
    expect(fam(merge([src('a', jost(['normal'])), src('b', jost(['normal']))]).out, 'Jost').styles).toEqual(['normal'])
    expect(fam(merge([src('a', jost(['italic'])), src('b', jost(['normal']))]).out, 'Jost').styles).toEqual(['italic', 'normal'])
  })

  it('folds the defaults of a design into its families', () => {
    const { out } = merge([src('a', { defaults: { weights: [400], styles: ['normal'] }, families: ['Inter', { name: 'Lora', weights: [700] }] })])
    expect(fam(out, 'Inter')).toEqual({ name: 'Inter', weights: [400], styles: ['normal'] })
    expect(fam(out, 'Lora')).toEqual({ name: 'Lora', weights: [700], styles: ['normal'] })
  })

  it('keeps the subsets of a family only when every design names them (otherwise the module\'s default)', () => {
    const f = (subsets?: string[]) => ({ families: [{ name: 'Inter', weights: [400], ...(subsets ? { subsets } : {}) }] })
    expect(fam(merge([src('a', f(['latin'])), src('b', f(['latin', 'latin-ext']))]).out, 'Inter').subsets).toEqual(['latin', 'latin-ext'])
    expect(fam(merge([src('a', f(['latin'])), src('b', f())]).out, 'Inter')).not.toHaveProperty('subsets')
  })

  it('makes a family global when any design does, and not global when all say so', () => {
    const f = (global?: boolean) => ({ families: [{ name: 'Inter', weights: [400], ...(global === undefined ? {} : { global }) }] })
    expect(fam(merge([src('a', f(false)), src('b', f(true))]).out, 'Inter').global).toBe(true)
    expect(fam(merge([src('a', f(false)), src('b', f())]).out, 'Inter').global).toBe(false)
    expect(fam(merge([src('a', f()), src('b', f())]).out, 'Inter')).not.toHaveProperty('global')
  })

  it('spans the smallest to the largest value of a Google variable axis, family by family', () => {
    const axes = (range: [string, string], family = 'Archivo') => ({ families: [{ name: family, weights: [400] }], google: { experimental: { variableAxis: { [family]: { wdth: [range] } } } } })
    const { out } = merge([src('a', axes(['62', '100'])), src('b', axes(['75', '125'])), src('c', axes(['6', '72'], 'Newsreader'))])
    expect(out.google.experimental.variableAxis).toEqual({ Archivo: { wdth: [['62', '125']] }, Newsreader: { wdth: [['6', '72']] } })
  })

  it('preloads nothing with several designs, and says which design asked for it', () => {
    const { out, warnings } = merge([
      src('a', { families: [{ name: 'Inter', weights: [400], preload: true }] }),
      src('b', { families: [{ name: 'Lora', weights: [400] }] }),
    ])
    expect(out.defaults.preload).toBe(false)
    expect(fam(out, 'Inter')).not.toHaveProperty('preload')
    expect(warnings.join('\n')).toContain('"a" preloads "Inter"')
  })

  it('leaves a single design\'s preload alone', () => {
    const { out, warnings } = merge([src('a', { families: [{ name: 'Inter', weights: [400], preload: true }] })])
    expect(fam(out, 'Inter').preload).toBe(true)
    expect(out.defaults).toBeUndefined()
    expect(warnings).toEqual([])
  })

  it('warns when a family has a different option in two designs, and uses the first\'s', () => {
    const { out, warnings } = merge([
      src('a', { families: [{ name: 'Inter', weights: [400], provider: 'google' }] }),
      src('b', { families: [{ name: 'Inter', weights: [400], provider: 'bunny' }] }),
    ])
    expect(fam(out, 'Inter').provider).toBe('google')
    expect(warnings.join('\n')).toContain('the family "Inter" has a different `provider` in "b" and "a"')
  })

  it('merges the other options, warning where designs differ', () => {
    const { out, warnings } = merge([
      src('a', { families: [], assets: { prefix: '/f' }, experimental: { x: 1 } }),
      src('b', { families: [], assets: { prefix: '/g' }, experimental: { x: 1 } }),
    ])
    expect(out.experimental).toEqual({ x: 1 })
    expect(out.assets.prefix).toBe('/f')
    expect(warnings.join('\n')).toContain('"a" and "b"')
  })

  it('ignores a design that has no fonts', () => {
    expect(merge([src('a', undefined), src('b', { families: [{ name: 'Inter', weights: [400] }] })]).out.families).toHaveLength(1)
  })
})
