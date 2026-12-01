import { describe, expect, it } from 'vitest'
import { designOwnedFamilies, releaseDesignFonts } from '../../packages/cms/designs/fonts'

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
