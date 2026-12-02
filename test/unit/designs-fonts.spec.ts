import { describe, expect, it } from 'vitest'
import { designFamilies, familiesWithoutFaces, fontFaceProblems, designOwnedFamilies, effectiveFamilies, familiesFor, fontNamesOf, fontsPerDesign, FONTS_PLUGIN, mergeFontOptions, releaseDesignFonts, unionWeights } from '../../packages/cms/designs/fonts'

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

describe('releaseDesignFonts, while the modules are set up', () => {
  const setup = () => {
    const lora = { name: 'Lora', global: true, weights: [400] }
    const manrope = { name: 'Manrope', global: true }
    const families: any[] = [lora, manrope]
    const hooks: Record<string, () => void> = {}
    const nuxt: any = { options: { fonts: { families }, _layers: [{ config: {} }, { config: { fonts: { families: [{ name: 'Manrope' }] } } }] }, hook: (n: string, fn: () => void) => { hooks[n] = fn } }
    releaseDesignFonts(nuxt, [['Lora', 'Manrope']])
    return { families, lora, hooks }
  }

  it('shows a lookup by name the design family without the flag (@nuxt/fonts makes its set of global families from it)', () => {
    const { families, lora } = setup()
    const found = families.filter((f) => f.name === 'Lora')
    expect(found).toEqual([{ name: 'Lora', global: false, weights: [400] }])
    expect(lora.global).toBe(true) // the entry itself is untouched
  })

  it('leaves a lookup that asks for the flag alone (nuxt-og-image), and a family the layers share', () => {
    const { families, lora } = setup()
    expect(families.filter((f) => f.global)).toEqual([lora, families[1]])
    expect(families.filter((f) => f.name === 'Manrope')[0]).toBe(families[1])
  })

  it('is gone with the modules, and the flag with it', () => {
    const { families, lora, hooks } = setup()
    hooks['modules:done']!()
    expect(Object.prototype.hasOwnProperty.call(families, 'filter')).toBe(false)
    expect(lora.global).toBe(false)
    expect(families[1].global).toBe(true)
  })
})

describe('familiesWithoutFaces', () => {
  const face = (family: string) => `@font-face{font-family:${family};src:url(./fonts/a.woff2)format("woff2");font-weight:400}`
  const fallback = (family: string) => `@font-face{font-family:${family} Fallback\\: Arial;src:local("Arial");size-adjust:100%}`

  it('names a family the stylesheet uses with only its fallback faces', () => {
    const css = `${fallback('Lora')}${face('Inter')}h1{font-family:Lora,"Lora Fallback\\: Arial",serif}p{font-family:"Inter"}`
    expect(familiesWithoutFaces(css, ['Lora', 'Inter'])).toEqual(['Lora'])
  })

  it('is fine with the faces, or when the family is not used', () => {
    expect(familiesWithoutFaces(`${face('Lora')}h1{font-family:var(--f);--f:"Lora",serif}`, ['Lora'])).toEqual([])
    expect(familiesWithoutFaces('h1{color:red}', ['Lora'])).toEqual([])
    expect(familiesWithoutFaces(`h1{font-family:"Lora Sans"}`, ['Lora'])).toEqual([])
  })
})

describe('fontFaceProblems', () => {
  it('says which design, stylesheet and family, and which stylesheet is not in the output', () => {
    const out = fontFaceProblems([
      { designs: ['a'], source: 'designs/a/main.css', built: '_nuxt/main.1.css', css: 'h1{font-family:Lora}', families: ['Lora'] },
      { designs: ['b'], source: 'designs/b/main.css', built: '_nuxt/main.2.css', css: undefined, families: ['Lora'] },
      { designs: ['c'], source: 'designs/c/main.css', built: undefined, css: undefined, families: [] },
      { designs: ['d'], source: 'designs/d/main.css', built: '_nuxt/main.4.css', css: '@font-face{font-family:Lora;src:url(x)}h1{font-family:Lora}', families: ['Lora'] },
    ])
    expect(out).toHaveLength(3)
    expect(out[0]).toContain('design "a"')
    expect(out[0]).toContain('"Lora"')
    expect(out[1]).toContain('_nuxt/main.2.css')
    expect(out[1]).toContain('not in the build')
    expect(out[2]).toContain('(no file)')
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
    expect(fam(out, 'Archivo')).not.toHaveProperty('providerOptions')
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

describe('designFamilies', () => {
  it('is one design\'s families as it declares them: its defaults on each, its axes on the family, not global, not preloaded', () => {
    const out = designFamilies({
      defaults: { styles: ['normal'], subsets: ['latin', 'latin-ext'] },
      families: [
        { name: 'Schibsted Grotesk', provider: 'google', weights: [400, 500, 600], global: true, preload: true },
        { name: 'Bricolage Grotesque', weights: ['400 800'], subsets: ['latin'] },
        'Plain',
      ],
      google: { experimental: { variableAxis: { 'Bricolage Grotesque': { wdth: [['75', '100']] } } } },
    })
    expect(out).toEqual([
      { name: 'Schibsted Grotesk', provider: 'google', weights: [400, 500, 600], styles: ['normal'], subsets: ['latin', 'latin-ext'], global: false },
      { name: 'Bricolage Grotesque', weights: ['400 800'], styles: ['normal'], subsets: ['latin'], global: false, providerOptions: { google: { experimental: { variableAxis: { wdth: [['75', '100']] } } } } },
      { name: 'Plain', styles: ['normal'], subsets: ['latin', 'latin-ext'], global: false },
    ])
  })

  it('has nothing for names only, or for no fonts', () => {
    expect(designFamilies(['Lora'])).toEqual([])
    expect(designFamilies(undefined)).toEqual([])
    expect(fontNamesOf(['Lora'])).toEqual(['Lora'])
    expect(fontNamesOf({ families: ['Lora', { name: 'Inter' }, { weights: [400] }] })).toEqual(['Lora', 'Inter'])
  })
})

describe('effectiveFamilies', () => {
  const axes = (v: unknown) => ({ google: { experimental: { variableAxis: v } } })
  const provider = { Bricolage: { wdth: [['75', '125']] }, Archivo: { wdth: [['62', '125']] } }

  it('keeps the provider\'s request where the design wants the provider\'s axes, or none and the provider has none', () => {
    const out = effectiveFamilies([{ name: 'Archivo', providerOptions: axes({ wdth: [['62', '125']] }) }, { name: 'Lora', weights: [400] }], provider)
    expect(out).toEqual([{ name: 'Archivo' }, { name: 'Lora', weights: [400] }])
  })

  it('gives a family its own axes where they differ, and none where the provider has some and the design none', () => {
    const out = effectiveFamilies([{ name: 'Archivo', providerOptions: axes({ wdth: [['62', '100']] }) }, { name: 'Bricolage', weights: [600, 800] }], provider)
    expect(out[0]!.providerOptions).toEqual(axes({ wdth: [['62', '100']] }))
    expect(out[1]).toEqual({ name: 'Bricolage', weights: [600, 800], providerOptions: axes({}) })
  })
})

describe('familiesFor', () => {
  const a = { name: 'Hanken Grotesk', weights: [400, 500], global: false }
  const b = { name: 'Hanken Grotesk', weights: ['400 700'], global: false }
  const merged = [{ name: 'Hanken Grotesk', weights: ['400 700'] }, { name: 'Inter', weights: [400], global: true }, { name: 'Lora', weights: [400] }]
  const own = new Map([
    ['a', new Map([['Hanken Grotesk', [a]]])],
    ['b', new Map([['Hanken Grotesk', [b]], ['Lora', [{ name: 'Lora', weights: [400], global: false }]]])],
  ])
  const names = (list: unknown[]) => list.map((f: any) => `${f.name}:${JSON.stringify(f.weights)}`)

  it('gives a design\'s stylesheet its own entries, and none for a family only others declare', () => {
    const view = familiesFor(merged, own, ['a'])
    expect(names(view.list).sort()).toEqual(['Hanken Grotesk:[400,500]', 'Inter:[400]'])
    expect(view.ambiguous.size).toBe(0)
    expect(names(familiesFor(merged, own, ['b']).list).sort()).toEqual(['Hanken Grotesk:["400 700"]', 'Inter:[400]', 'Lora:[400]'])
  })

  it('marks a family that a shared stylesheet\'s designs declare differently, and is fine where they agree', () => {
    const view = familiesFor(merged, own, ['a', 'b'])
    expect([...view.ambiguous]).toEqual([['Hanken Grotesk', ['a', 'b']]])
    expect(names(view.list)).toContain('Lora:[400]')
    expect([...familiesFor(merged, own, []).ambiguous.keys()]).toEqual(['Hanken Grotesk'])
    const same = new Map([['a', new Map([['Lora', [{ name: 'Lora', weights: [400], global: false }]]])], ['b', own.get('b')!]])
    expect(familiesFor(merged, same, ['a', 'b']).ambiguous.has('Lora')).toBe(false)
  })
})

describe('fontsPerDesign', () => {
  const setup = (designFonts: Record<string, any>, designsOfFile: (file: string) => string[], blind = false) => {
    const hooks: Record<string, ((...args: any[]) => any)[]> = {}
    const families: any[] = mergeFontOptions(Object.entries(designFonts).map(([id, value]) => ({ id, value })), []).families
    const nuxt = {
      options: { fonts: { families }, _layers: [{ config: {} }, { config: { fonts: { families: [{ name: 'Inter', global: true }] } } }], _installedModules: [{ meta: { name: '@nuxt/fonts' } }] },
      hook: (name: string, fn: (...args: any[]) => any) => { (hooks[name] ??= []).push(fn) },
    }
    fontsPerDesign(nuxt as any, designFonts, designsOfFile)
    for (const fn of hooks['modules:done'] ?? []) fn()
    // @nuxt/fonts' plugin as unplugin hands it to Vite: it looks a family up in its list while it works on a stylesheet.
    const seen: any[] = []
    const plugin: any = {
      name: FONTS_PLUGIN,
      transform: { filter: {}, handler: async (_code: string, _id: string) => { if (!blind) seen.push(families.filter((f: any) => f.name === 'Hanken Grotesk')) } },
      generateBundle: { handler: async () => { seen.push(families.filter((f: any) => f.name === 'Hanken Grotesk')) } },
    }
    for (const fn of hooks['vite:extend'] ?? []) fn({ config: { plugins: [[plugin]] } })
    return { plugin, seen, families, done: () => { for (const fn of hooks['build:done'] ?? []) fn() } }
  }
  const fonts = {
    a: { families: [{ name: 'Hanken Grotesk', weights: [400, 500] }] },
    b: { families: [{ name: 'Hanken Grotesk', weights: ['400 700'] }] },
  }
  const owner = (file: string) => (file.startsWith('/a/') ? ['a'] : file.startsWith('/b/') ? ['b'] : file === '/shared.css' ? ['a', 'b'] : [])

  it('looks a family up in the settings of the design whose stylesheet it is', async () => {
    const { plugin, seen, families, done } = setup(fonts, owner)
    await plugin.transform.handler('h1 { font-family: "Hanken Grotesk" }', '/a/app/assets/css/main.css?transform-only')
    await plugin.transform.handler('h1 { font-family: "Hanken Grotesk" }', '\0/b/app/components/X.vue?vue&type=style&index=0&lang.css')
    expect(seen.map((l) => l.map((f: any) => f.weights))).toEqual([[[400, 500]], [['400 700']]])
    // Outside @nuxt/fonts' pass the list is the build's.
    expect(families.filter((f: any) => f.name === 'Hanken Grotesk').map((f: any) => f.weights)).toEqual([['400 700']])
    expect(() => done()).not.toThrow()
  })

  it('stops the build when a stylesheet no single design owns uses a family its designs declare differently', async () => {
    const { plugin } = setup(fonts, owner)
    await expect(plugin.transform.handler('h1 { font-family: "Hanken Grotesk" }', '/shared.css')).rejects.toThrow(/"Hanken Grotesk" is declared differently by "a", "b", and \/shared.css uses it/)
    await expect(plugin.generateBundle.handler({}, {})).rejects.toThrow(/output/)
  })

  it('stops the build when @nuxt/fonts did not look anything up in the list it was given, or has no stylesheet pass', async () => {
    const { plugin, done } = setup(fonts, owner, true)
    await plugin.transform.handler('h1 { font-family: "Hanken Grotesk" }', '/a/main.css')
    expect(() => done()).toThrow(/does not read the list/)
    const hooks: Record<string, ((...args: any[]) => any)[]> = {}
    const nuxt = { options: { fonts: { families: [] }, _layers: [], _installedModules: [{ meta: { name: '@nuxt/fonts' } }] }, hook: (n: string, fn: any) => { (hooks[n] ??= []).push(fn) } }
    fontsPerDesign(nuxt as any, fonts, owner)
    for (const fn of hooks['modules:done']!) fn()
    for (const fn of hooks['vite:extend']!) fn({ config: { plugins: [] } })
    expect(() => hooks['build:done']![0]!()).toThrow(/is not in the build/)
  })
})
