import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { guardOgFontReader, ogFontFilesCode, OG_FONT_FILES, OG_FONT_FILES_ORIGINAL, showShareImagesToOgImage } from '../../packages/cms/designs/og-image'

// Share images in an enclosure: nuxt-og-image must see the designs' share-image folders (or it reads no
// typeface or weight of theirs), and must not ask for another design's font files.

/** Nuxt's hooks as far as these tests need them: hooks run one after another, in the order they were added. */
function fakeNuxt() {
  const hooks = new Map<string, ((...a: any[]) => any)[]>()
  return {
    hook: (name: string, fn: (...a: any[]) => any) => { hooks.set(name, [...(hooks.get(name) ?? []), fn]) },
    async callHook(name: string, ...args: any[]) {
      for (const fn of [...(hooks.get(name) ?? [])]) await fn(...args)
    },
  }
}

/** nuxt-og-image 7's own `components:dirs` hook (registerOgComponentDir): the OgImage folders of every components folder it is told about. */
function ogImageModule(nuxt: ReturnType<typeof fakeNuxt>) {
  const ogComponentPaths: string[] = []
  nuxt.hook('components:dirs', (dirs: ({ path: string } | string)[]) => {
    for (const d of dirs) {
      const root = typeof d === 'string' ? d : d.path
      for (const dir of ['OgImage', 'og-image']) {
        const path = join(root, dir)
        if (existsSync(path) && !ogComponentPaths.includes(path)) ogComponentPaths.push(path)
      }
    }
  })
  return ogComponentPaths
}

function designWithShareImage() {
  const root = mkdtempSync(join(tmpdir(), 'tz-og-design-'))
  const components = join(root, 'app/components')
  mkdirSync(join(components, 'OgImage'), { recursive: true })
  writeFileSync(join(components, 'OgImage/Garage.satori.vue'), '<template><div style="font-family: \'Barlow Condensed\'; font-weight: 800" /></template>\n')
  writeFileSync(join(components, 'BlockHero.vue'), '<template><div /></template>\n')
  return { components, og: join(components, 'OgImage') }
}

describe('showShareImagesToOgImage', () => {
  it('nuxt-og-image does not find a share-image folder registered on its own (why the designs\' pictures had no typefaces)', async () => {
    const nuxt = fakeNuxt()
    const og = ogImageModule(nuxt)
    const d = designWithShareImage()
    // What the designs module registers: the OgImage folder itself, so the design's other components stay out.
    const dirs = [{ path: d.og, island: true }]
    await nuxt.callHook('components:dirs', dirs)
    expect(og).toEqual([])
  })

  it('shows nuxt-og-image each design\'s share-image folder, and Nuxt gets only the folders it had', async () => {
    const nuxt = fakeNuxt()
    const d = designWithShareImage()
    // The designs module is set up first, nuxt-og-image after it.
    showShareImagesToOgImage(nuxt, [d.components])
    const og = ogImageModule(nuxt)
    await nuxt.callHook('modules:done')
    const dirs = [{ path: d.og, island: true }]
    await nuxt.callHook('components:dirs', dirs)
    expect(og).toEqual([d.og])
    // The design's components folder never reaches Nuxt's scan (its BlockHero is not the app's).
    expect(dirs).toEqual([{ path: d.og, island: true }])
  })

  it('adds no hook when no design has share images', () => {
    const nuxt = { hook: vi.fn() }
    showShareImagesToOgImage(nuxt, [])
    expect(nuxt.hook).not.toHaveBeenCalled()
  })
})

describe('guardOgFontReader', () => {
  it('puts the guard in front of nuxt-og-image\'s font reader and keeps the reader under its own name', () => {
    const original = () => 'export { resolve } from "/og/bindings/font-assets/node.js"'
    const virtual: Record<string, unknown> = { [OG_FONT_FILES]: original }
    expect(guardOgFontReader(virtual, '/rt')).toBe(true)
    expect(virtual[OG_FONT_FILES_ORIGINAL]).toBe(original)
    expect((virtual[OG_FONT_FILES] as () => string)()).toBe(ogFontFilesCode('/rt'))
    expect(ogFontFilesCode('/rt')).toContain(`import { resolve as __ogResolve } from ${JSON.stringify(OG_FONT_FILES_ORIGINAL)}`)
    expect(ogFontFilesCode('/rt')).toContain('import { guardOgFontFiles } from "/rt/server/assets"')
    expect(ogFontFilesCode('/rt')).toContain('export const resolve = guardOgFontFiles(__ogResolve)')
  })

  it('does nothing without nuxt-og-image, and wraps the reader once', () => {
    const none: Record<string, unknown> = {}
    expect(guardOgFontReader(none, '/rt')).toBe(false)
    expect(none).toEqual({})
    const virtual: Record<string, unknown> = { [OG_FONT_FILES]: 'export {}' }
    guardOgFontReader(virtual, '/rt')
    const wrapped = virtual[OG_FONT_FILES]
    expect(guardOgFontReader(virtual, '/rt')).toBe(false)
    expect(virtual[OG_FONT_FILES]).toBe(wrapped)
    expect(virtual[OG_FONT_FILES_ORIGINAL]).toBe('export {}')
  })
})

// ── the guard itself, against a built server's table of who may read which file ──
let site: { model: string } | null = null
vi.mock('#imports', () => ({ currentCmsSite: () => site, cmsSiteScoped: () => Object.assign(() => null, { set() {} }), useAppConfig: () => ({}), useRuntimeConfig: () => ({ app: { baseURL: '/', buildAssetsDir: '/_nuxt/' } }) }))
vi.mock('#tz-enclosure/server', () => ({ designs: { alpha: {}, beta: {} } }))
vi.mock('h3', () => ({ createError: (e: unknown) => e, eventHandler: (f: unknown) => f, removeResponseHeader: () => {} }))

describe('guardOgFontFiles', () => {
  it('skips another design\'s font file without asking for it, and reads its own, shared ones and inline fonts', async () => {
    // A built server: .output/server/index.mjs, with the designs' table at .output/designs/_assets.json.
    const out = mkdtempSync(join(tmpdir(), 'tz-og-out-'))
    mkdirSync(join(out, 'server'), { recursive: true })
    mkdirSync(join(out, 'designs'), { recursive: true })
    writeFileSync(join(out, 'designs/_assets.json'), JSON.stringify({ '_nuxt/fonts/alpha.woff2': ['alpha'], '_nuxt/fonts/beta.woff2': ['beta'] }))
    ;(globalThis as any)._importMeta_ = { url: pathToFileURL(join(out, 'server/index.mjs')).href }
    // The file imports Nuxt's virtual modules, which only exist in a build (vitest resolves it with the mocks above).
    const assetsPath = '../../packages/cms/designs/runtime/server/assets'
    const { guardOgFontFiles } = (await import(/* @vite-ignore */ assetsPath)) as { guardOgFontFiles: (read: (e: any, f: any) => Promise<unknown>) => (e: any, f: any) => Promise<unknown> }

    const read = vi.fn(async (_e: any, font: { src?: string, localPath?: string }) => `bytes of ${font.src ?? font.localPath}`)
    const resolve = guardOgFontFiles(read)
    site = { model: 'alpha' }
    const event = () => ({ context: {} })

    expect(await resolve(event(), { family: 'Beta Serif', src: '/_nuxt/fonts/beta.woff2' })).toBeNull()
    expect(await resolve(event(), { family: 'Beta Serif', src: '', localPath: '/_nuxt/fonts/beta.woff2' })).toBeNull()
    expect(read).not.toHaveBeenCalled()

    expect(await resolve(event(), { family: 'Alpha Sans', src: '/_nuxt/fonts/alpha.woff2' })).toBe('bytes of /_nuxt/fonts/alpha.woff2')
    expect(await resolve(event(), { family: 'Inter', src: '/_og-static-fonts/inter-400-latin.ttf' })).toBe('bytes of /_og-static-fonts/inter-400-latin.ttf')
    expect(await resolve(event(), { family: 'Inline', src: 'data:font/ttf;base64,AAAA' })).toBe('bytes of data:font/ttf;base64,AAAA')
    expect(read).toHaveBeenCalledTimes(3)

    // On the other design's site it is the other way round.
    site = { model: 'beta' }
    expect(await resolve(event(), { family: 'Alpha Sans', src: '/_nuxt/fonts/alpha.woff2' })).toBeNull()
    expect(await resolve(event(), { family: 'Beta Serif', src: '/_nuxt/fonts/beta.woff2' })).toBe('bytes of /_nuxt/fonts/beta.woff2')
  })
})
