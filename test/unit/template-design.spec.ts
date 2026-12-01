import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { checkDesigns, scanDesign, withLayers } from '../../packages/cms/designs/scan'
import { mergeFontOptions } from '../../packages/cms/designs/fonts'
import { enclosureFonts, kitDir, lookIds, templateDesign, TEMPLATES_STYLESHEET } from '../../templates/kit/designs'
import { ownFonts, type DesignFonts } from '../../templates/kit/fonts'
import { checkTemplates } from '../../templates/kit/module'
import photographerFonts from '../../templates/photographer/fonts'
import weddingFonts from '../../templates/wedding/fonts'
import restaurantFonts from '../../templates/restaurant/fonts'
// @ts-expect-error plain .mjs without types
import { designCss, fontAdvice, parseMainCss, tailwindDefaults } from '../../templates/app/scripts/theme-diff.mjs'

// How the one app reads a template's folder as a design of tinyzoo's designs module (templates/kit/designs.ts,
// module.ts, fonts.ts; the generic scan is tested in designs-scan.spec.ts) and writes a design's own
// stylesheet (templates/app/scripts/theme-diff.mjs). No Nuxt, no database.

const folder = (id: string) => fileURLToPath(new URL(`../../templates/${id}`, import.meta.url))

describe('a template as a design', () => {
  const entry = templateDesign('photographer')

  it('finds the looks of a template: the folders of its components but global', () => {
    expect(lookIds(folder('photographer'))).toEqual(['atelier', 'negativ', 'zapisnik'])
    expect(lookIds(join(tmpdir(), 'tz-no-such-template'))).toEqual([])
  })

  it('has its own folder, the kit as its layer and the stylesheet every template shares', () => {
    expect(entry.id).toBe('photographer')
    expect(entry.root).toBe(folder('photographer'))
    expect(entry.layers).toEqual([kitDir])
    expect(entry.css).toEqual([TEMPLATES_STYLESHEET])
    expect(existsSync(join(entry.root, 'looks.ts'))).toBe(true)
    for (const dir of [...entry.layers, entry.root]) expect(existsSync(dir), dir).toBe(true)
    for (const file of entry.css) expect(existsSync(file), file).toBe(true)
  })

  it('names a stylesheet for each look, and each is a file', () => {
    expect(Object.keys(entry.stylesheets)).toEqual(['atelier', 'negativ', 'zapisnik'])
    for (const [look, file] of Object.entries(entry.stylesheets)) {
      expect(file).toBe(join(folder('photographer'), 'app', 'assets', 'css', `${look}.css`))
      expect(existsSync(file), file).toBe(true)
    }
  })

  it('hands over the typefaces as the template declares them, only when it is given them, and reads templates from another folder', () => {
    expect(entry).not.toHaveProperty('fonts')
    const fonts = templateDesign('photographer', photographerFonts as DesignFonts).fonts as { families: { name: string; global: boolean }[] }
    expect(fonts.families.map((f) => f.name)).toEqual((photographerFonts as DesignFonts).families.map((f) => f.name))
    expect(fonts.families.every((f) => f.global === false)).toBe(true)
    const other = templateDesign('x', undefined, '/somewhere/templates')
    expect(other.root).toBe('/somewhere/templates/x')
    expect(other.stylesheets).toEqual({})
    expect(other.layers).toEqual([kitDir])
  })

  it('scans with the kit as its layer: the kit\'s blocks and parts, its pages, no problems', () => {
    const photographer = withLayers(scanDesign('photographer', entry.root), [scanDesign('kit', kitDir)])
    expect(photographer.layers).toEqual([kitDir])
    expect(photographer.problems).toEqual([])
    const names = photographer.components.map((c) => c.name)
    expect(names).toEqual(expect.arrayContaining(['BlockSectionList', 'KitCardText', 'LookEntry', 'LookPart', 'AtelierHero']))
    expect(photographer.components.filter((c) => c.kind === 'block').map((c) => c.name)).toContain('BlockSectionLayout')
    expect(photographer.pages.map((p) => p.path).sort()).toEqual(['/', '/:slug(.*)*'])
    expect(photographer.handlers).toEqual([])
    // The template's own plugin (the design the kit draws the site in) is there.
    expect(photographer.plugins.map((p) => p.name)).toContain('design')
  })

  it('finds the wedding gift handler', () => {
    const wedding = scanDesign('wedding', folder('wedding'))
    expect(wedding.handlers).toHaveLength(1)
    expect(wedding.handlers[0]).toMatchObject({ route: '/api/gift/:id/reserve', method: 'post' })
  })

  it('finds no errors when the templates are built together, sharing the kit\'s files', () => {
    const kit = scanDesign('kit', kitDir)
    const scans = ['photographer', 'wedding', 'restaurant'].map((id) => withLayers(scanDesign(id, folder(id)), [kit]))
    expect(checkDesigns(scans).errors).toEqual([])
  })
})

describe('checking the templates that are carried together', () => {
  // A template folder made here: looks.ts, the design plugin, a look with its parts and stylesheet.
  const base = mkdtempSync(join(tmpdir(), 'tz-templates-'))
  afterAll(() => rmSync(base, { recursive: true, force: true }))
  const write = (root: string, file: string, text = '') => { mkdirSync(dirname(join(root, file)), { recursive: true }); writeFileSync(join(root, file), text) }
  let n = 0
  function make(over: { looks?: Record<string, string[]>; noLooksTs?: boolean; noPlugin?: boolean; noCss?: string[] } = {}) {
    const root = join(base, `t${++n}`)
    if (!over.noLooksTs) write(root, 'looks.ts', 'export default {}')
    if (!over.noPlugin) write(root, 'app/plugins/design.ts', 'export default () => {}')
    const stylesheets: Record<string, string> = {}
    write(root, 'app/components/global/BlockX.vue', '<template><div /></template>')
    for (const [look, parts] of Object.entries(over.looks ?? { one: ['Hero'] })) {
      for (const part of parts) write(root, `app/components/${look}/${part}.vue`, '<template><div /></template>')
      stylesheets[look] = join(root, 'app/assets/css', `${look}.css`)
      if (!over.noCss?.includes(look)) write(root, `app/assets/css/${look}.css`, '')
    }
    return { id: `t${n}`, root, stylesheets }
  }

  it('accepts a template with looks, a design plugin and a stylesheet for each look', () => {
    expect(checkTemplates([make()])).toEqual({ errors: [], warnings: [] })
  })

  it('stops when looks.ts or the design plugin is missing, or there is no look', () => {
    expect(checkTemplates([make({ noLooksTs: true })]).errors.join('\n')).toContain('looks.ts is missing')
    expect(checkTemplates([make({ noPlugin: true })]).errors.join('\n')).toContain('app/plugins/design.ts is missing')
    expect(checkTemplates([make({ looks: {} })]).errors.join('\n')).toContain('no look')
  })

  it('stops when a look has no stylesheet, named or on disk', () => {
    expect(checkTemplates([make({ noCss: ['one'] })]).errors.join('\n')).toContain('the look "one" has no stylesheet')
    const t = make()
    expect(checkTemplates([{ ...t, stylesheets: {} }]).errors.join('\n')).toContain('the look "one" has no stylesheet')
  })

  it('stops when one look is in two templates', () => {
    expect(checkTemplates([make(), make()]).errors.join('\n')).toContain('the look "one" is in two designs')
  })

  it('only warns when one look lacks a part another look has', () => {
    const { errors, warnings } = checkTemplates([make({ looks: { one: ['Hero', 'Footer'], two: ['Hero'] } })])
    expect(errors).toEqual([])
    expect(warnings.join('\n')).toContain('the look "two" has no Footer.vue')
  })

  it('accepts the real templates together', () => {
    const ids = ['photographer', 'wedding', 'restaurant', 'sports-club', 'development']
    const { errors } = checkTemplates(ids.map((id) => templateDesign(id)))
    expect(errors).toEqual([])
  })
})

describe('merging the templates\' typefaces', () => {
  const sources = [['photographer', photographerFonts], ['wedding', weddingFonts], ['restaurant', restaurantFonts]]
    .map(([id, value]) => ({ id: id as string, value: enclosureFonts(value as DesignFonts) }))
  const warnings: string[] = []
  const merged = mergeFontOptions(sources, warnings) as { families: { name: string; weights: (number | string)[]; styles?: string[]; global?: boolean }[]; defaults: { preload: boolean }; google?: { experimental: { variableAxis: Record<string, Record<string, string[][]>> } } }
  const family = (name: string) => merged.families.find((f) => f.name === name)!

  it('makes a design\'s families not global and preloads nothing', () => {
    expect(enclosureFonts(photographerFonts as DesignFonts).families.every((f) => f.global === false)).toBe(true)
    expect(merged.families.every((f) => f.global === false)).toBe(true)
    expect(merged.defaults.preload).toBe(false)
  })

  it('lists each family once, with the weights of every template that uses it', () => {
    const names = merged.families.map((f) => f.name)
    expect(new Set(names).size).toBe(names.length)
    expect(family('Hanken Grotesk').weights).toEqual([400, 500, 700])
    expect(family('Newsreader').weights).toEqual(['300 500'])
    expect(family('Newsreader').styles).toEqual(['normal', 'italic'])
  })

  it('keeps the variable axes of every template', () => {
    const axes = merged.google!.experimental.variableAxis
    expect(axes.Archivo!.wdth).toEqual([['62', '125']])
    expect(axes.Newsreader!.opsz).toEqual([['6', '72']])
    expect(axes['Bodoni Moda']!.opsz).toEqual([['6', '96']])
    expect(axes.Anybody!.wdth).toEqual([['50', '150']])
  })

  it('has nothing to warn about for the real templates', () => {
    expect(warnings).toEqual([])
  })

  it('declares a template\'s own families global, with its axes, for its own build', () => {
    const own = ownFonts(photographerFonts as DesignFonts)
    expect(own.families.every((f) => f.global === true)).toBe(true)
    expect(own.google!.experimental.variableAxis).toEqual(photographerFonts.variableAxis)
  })
})

describe('a design\'s own stylesheet', () => {
  const parsed = parseMainCss(readFileSync(`${folder('restaurant')}/app/assets/css/main.css`, 'utf8'))

  it('reads the theme tokens and the rules of a main.css apart', () => {
    expect(parsed.theme).toContainEqual(['--color-night', 'var(--bg)'])
    expect(parsed.rules).toContain('html[data-look]')
    expect(parsed.rules).not.toContain('@theme')
  })

  it('scopes every rule to the design, not to any look', () => {
    const css: string = designCss('restaurant', [], parsed.rules)
    expect(css).not.toContain('html[data-look]')
    expect(css).toContain('html[data-design="restaurant"] { scroll-behavior: smooth; }')
    // Each rule's selector (text before a "{" that is not inside a comment) starts with the design.
    const selectors = css.replace(/\/\*[\s\S]*?\*\//g, '').split('{').slice(0, -1).map((chunk) => chunk.split(/[};]/).pop()!.trim()).filter((s) => s && !s.startsWith('@'))
    expect(selectors.length).toBeGreaterThan(0)
    for (const s of selectors) expect(s).toMatch(/^html\[data-design="restaurant"\]/)
  })

  it('writes a theme layer only when a token differs', () => {
    expect(designCss('restaurant', [], parsed.rules)).not.toContain('@layer theme')
    const css: string = designCss('restaurant', [['--color-night', '#111']], parsed.rules)
    expect(css).toContain('@layer theme')
    expect(css).toContain('--color-night: #111;')
  })

  it('leaves web-font tokens to the looks (the main stylesheet would carry their @font-face rules)', () => {
    const css: string = designCss('blog', [['--font-display', '"Spectral", serif'], ['--color-rule', 'red']], '', ['Spectral'])
    expect(css).toContain('--color-rule: red;')
    expect(css).not.toContain('--font-display')
    expect(designCss('blog', [['--font-display', '"Spectral", serif']], '', ['Spectral'])).not.toContain('@layer theme')
    // A system typeface has no @font-face rules: it stays, for the design's sites only.
    expect(designCss('medical', [['--font-display', 'system-ui, sans-serif']], '', ['Atkinson Hyperlegible'])).toContain('--font-display: system-ui, sans-serif;')
  })

  it('counts Tailwind\'s own theme as the app\'s, so a design never changes a default for every design', () => {
    const defaults: Map<string, string> = tailwindDefaults(folder('app'))
    expect(defaults.get('--font-mono')).toMatch(/^ui-monospace, SFMono-Regular/)
    expect(defaults.get('--color-red-500')).toBeTruthy()
    expect([...defaults.keys()].every((name) => name.startsWith('--'))).toBe(true)
    // Individual, Studio and Software give --font-mono a value of their own: in their design.css, not the app's theme.
    const appTheme = new Map(parseMainCss(readFileSync(`${folder('kit')}/styles/templates.css`, 'utf8')).theme)
    expect(appTheme.has('--font-mono')).toBe(false)
    expect(readFileSync(`${folder('studio')}/app/assets/css/design.css`, 'utf8')).toContain('--font-mono: ui-monospace, monospace;')
  })
})

describe('looks that read their template\'s default typeface', () => {
  // A template folder of two looks: `a` sets --font-display, `b` does not.
  const root = mkdtempSync(join(tmpdir(), 'tz-font-advice-'))
  const write = (file: string, text: string) => { mkdirSync(dirname(join(root, file)), { recursive: true }); writeFileSync(join(root, file), text) }
  write('app/assets/css/main.css', '@theme { --font-display: "Spectral", serif; }')
  write('app/assets/css/a.css', 'html[data-look="a"] { --font-display: "Besley", serif; }')
  write('app/assets/css/b.css', 'html[data-look="b"] { --font-sans: "Rubik", sans-serif; }')
  write('app/components/a/Hero.vue', '<template><h1 class="font-display" /></template>')
  write('app/components/b/Hero.vue', '<template><h1 class="font-sans" /></template>')
  const differing: [string, string][] = [['--font-display', '"Spectral", serif']]
  const families = ['Spectral', 'Besley', 'Rubik']
  afterAll(() => rmSync(root, { recursive: true, force: true }))

  it('finds none when no look reads the token without setting it', () => {
    expect(fontAdvice(root, differing, families)).toEqual([])
  })

  it('finds a look whose blocks read it (the blocks are drawn in every look)', () => {
    write('app/components/global/BlockText.vue', '<template><h2 class="font-display" /></template>')
    expect(fontAdvice(root, differing, families)).toEqual([{ look: 'b', token: '--font-display', value: '"Spectral", serif' }])
    rmSync(join(root, 'app/components/global'), { recursive: true })
  })

  it('finds a look whose stylesheet reads it, and none for a token that does not differ', () => {
    write('app/assets/css/b.css', 'html[data-look="b"] h1 { font-family: var(--font-display); }')
    expect(fontAdvice(root, differing, families).map((a: { look: string }) => a.look)).toEqual(['b'])
    expect(fontAdvice(root, [['--color-rule', 'red']], families)).toEqual([])
    // A system typeface is in design.css, so a look that reads it needs nothing of its own.
    expect(fontAdvice(root, [['--font-display', 'system-ui, sans-serif']], families)).toEqual([])
  })
})
