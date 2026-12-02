import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { DesignPackError, designIdOf, designPackageJson, extractCarried, siteOverrides, stageDesign, workspaceOverrides } from '../../packages/cms/cli/design-pack'
import { HostError, gitignoreLists, hostBuild, lockResolution, mergeDependencies, mergeDesignOptions, mergeOverrides, renderAppPackageJson, npmrcFor, parseHostArgs, parseHostList, portableEntry, siteHostList, siteTinyzooSpec, readDesignMeta, renderCmsConfig, renderNuxtConfig, tokenVariable, type DesignInput } from '../../packages/cms/cli/host'

const list = (over: Record<string, unknown> = {}) => ({
  format: 'tinyzoo-host', version: 1, id: 'clients', tinyzoo: '1.18.0',
  designs: [{ id: 'alpha', package: '@acme/alpha-web', version: '1.4.0' }, { id: 'beta', package: 'file:../packs/beta-web-2.1.0.tgz' }],
  ...over,
})

describe('parseHostList', () => {
  it('reads a valid list', () => {
    const parsed = parseHostList(JSON.stringify(list({ registries: { '@acme': 'https://registry.example.com/npm' } })))
    expect(parsed.designs.map((d) => d.id)).toEqual(['alpha', 'beta'])
    expect(parsed.registries).toEqual({ '@acme': 'https://registry.example.com/npm' })
  })

  it('refuses what is wrong, naming each problem', () => {
    const bad = (over: Record<string, unknown>) => { try { parseHostList(list(over)) } catch (e) { return (e as HostError).message } return '' }
    expect(bad({ extra: 1 })).toContain('unknown key "extra"')
    expect(bad({ format: 'x' })).toContain('format')
    expect(bad({ id: 'Bad Id' })).toContain('id:')
    expect(bad({ tinyzoo: 'latest' })).toContain('tinyzoo:')
    expect(bad({ designs: [] })).toContain('at least one')
    expect(bad({ designs: [{ id: 'a', package: '@acme/a' }] })).toContain('needs a version')
    expect(bad({ designs: [{ id: 'a', package: 'file:./a.tgz', version: '1.0.0' }] })).toContain('not allowed with a file:')
    expect(bad({ designs: [{ id: 'default', package: 'file:./a.tgz' }] })).toContain('"default"')
    expect(bad({ designs: [{ id: 'a', package: 'file:./a.tgz' }, { id: 'a', package: 'file:./b.tgz' }] })).toContain('listed twice')
    expect(bad({ designs: [{ id: 'a', package: 'file:./a.tgz', x: 1 }] })).toContain('unknown key "x"')
    expect(bad({ registries: { acme: 'https://r.example.com/' } })).toContain('not a scope')
    expect(bad({ registries: { '@acme': 'https://user:secret@r.example.com/' } })).toContain('no credentials')
    expect(bad({ registries: { '@a-b': 'https://r.example.com/', '@a.b': 'https://q.example.com/' } })).toContain('TINYZOO_TOKEN_A_B')
    expect(() => parseHostList('{nope')).toThrow('not valid JSON')
  })
})

describe('parseHostList with templates', () => {
  const tpl = (templates: unknown, over: Record<string, unknown> = {}) => list({ templates, ...over })
  const bad = (templates: unknown, over: Record<string, unknown> = {}) => { try { parseHostList(tpl(templates, over)) } catch (e) { return (e as HostError).message } return '' }

  it('reads a list of template ids, or "all"', () => {
    expect(parseHostList(tpl({ from: '../tinyzoo/templates', designs: ['photographer', 'wedding'] })).templates).toEqual({ from: '../tinyzoo/templates', designs: ['photographer', 'wedding'] })
    expect(parseHostList(tpl({ from: 'templates', designs: 'all' })).templates).toEqual({ from: 'templates', designs: 'all' })
    expect(parseHostList(list()).templates).toBeUndefined()
  })

  it('allows no design package only with templates', () => {
    const only = parseHostList(tpl({ from: 'templates', designs: ['photographer'] }, { designs: [] }))
    expect(only.designs).toEqual([])
    expect(only.templates!.designs).toEqual(['photographer'])
    expect(bad(undefined, { designs: [] })).toContain('at least one design')
    expect(parseHostList(tpl({ from: 'templates', designs: 'all' }, { designs: [] })).templates!.designs).toBe('all')
  })

  it('refuses an unknown key, a missing or empty folder, and a list that is wrong', () => {
    expect(bad({ from: 'templates', designs: 'all', extra: 1 })).toContain('templates: unknown key "extra"')
    expect(bad({ designs: 'all' })).toContain('templates.from')
    expect(bad({ from: '', designs: 'all' })).toContain('templates.from')
    expect(bad('photographer')).toContain('templates: must be an object')
    expect(bad({ from: 'templates' })).toContain('templates.designs')
    expect(bad({ from: 'templates', designs: [] })).toContain('templates.designs')
    expect(bad({ from: 'templates', designs: 'some' })).toContain('templates.designs')
    expect(bad({ from: 'templates', designs: [1] })).toContain('templates.designs')
  })

  it('refuses a template id that is not an id, and one listed twice', () => {
    expect(bad({ from: 'templates', designs: ['Photographer'] })).toContain('templates.designs')
    expect(bad({ from: 'templates', designs: ['a b'] })).toContain('templates.designs')
    expect(bad({ from: 'templates', designs: ['wedding', 'wedding'] })).toContain('a template is listed twice')
  })

  it('refuses a template id that is also the id of a design package', () => {
    expect(bad({ from: 'templates', designs: ['alpha'] })).toContain('"alpha" is also the id of a design package')
    expect(bad({ from: 'templates', designs: ['wedding'] })).toBe('')
  })
})

describe('npmrcFor', () => {
  it('names the token variable and never holds a token value', () => {
    process.env.TINYZOO_TOKEN_ACME = 'super-secret-value'
    const rc = npmrcFor({ '@acme': 'https://gitlab.example.com/api/v4/packages/npm' })
    expect(rc).toContain('@acme:registry=https://gitlab.example.com/api/v4/packages/npm/')
    expect(rc).toContain('//gitlab.example.com/api/v4/packages/npm/:_authToken=${TINYZOO_TOKEN_ACME}')
    expect(rc).not.toContain('super-secret-value')
    delete process.env.TINYZOO_TOKEN_ACME
    expect(tokenVariable('@my-org')).toBe('TINYZOO_TOKEN_MY_ORG')
  })
  it('is only a comment without registries', () => {
    expect(npmrcFor(undefined).trim().split('\n')).toHaveLength(1)
  })
})

const design = (id: string, nuxt: Record<string, any>, modules: string[] = []): DesignInput => ({ id, modules, nuxt })

describe('mergeDesignOptions', () => {
  const host = { id: 'clients', build: 'b1' }

  it('unions the modules in order of first appearance and drops the parts of @nuxtjs/seo', () => {
    const m = mergeDesignOptions([
      design('alpha', {}, ['@nuxt/ui', 'nuxt-og-image', '@nuxtjs/seo']),
      design('beta', {}, ['@nuxt/fonts', '@nuxt/ui', '@nuxtjs/sitemap']),
    ], host)
    expect(m.modules).toEqual(['tinyzoo/designs', '@nuxt/ui', '@nuxtjs/seo', '@nuxt/fonts'])
  })

  it('folds font defaults into families and unions a family two designs name', () => {
    const m = mergeDesignOptions([
      design('alpha', { fonts: { defaults: { weights: [400], styles: ['normal'] }, families: [{ name: 'Inter', global: false }, { name: 'Lora', weights: [700] }] } }),
      design('beta', { fonts: { families: [{ name: 'Inter', weights: [600], styles: ['italic'], global: true }] } }),
    ], host)
    expect(m.options.fonts.families).toEqual([
      { name: 'Inter', weights: [400, 600], styles: ['normal', 'italic'], global: true },
      { name: 'Lora', weights: [700], styles: ['normal'] },
    ])
  })

  it('hands each design the modules its own build lists', () => {
    const m = mergeDesignOptions([design('alpha', {}, ['@nuxt/ui', '@nuxtjs/seo']), design('beta', {}, ['@nuxt/ui'])], host)
    const entries = (m.options.tinyzooDesigns as { designs: { id: string; modules?: string[] }[] }).designs
    expect(entries.map((e) => e.modules)).toEqual([['@nuxt/ui', '@nuxtjs/seo'], ['@nuxt/ui']])
  })

  it('hands each design the typefaces it declares itself, as it declares them, for its own stylesheets', () => {
    const fonts = { defaults: { subsets: ['latin'] }, families: [{ name: 'Lora', global: true, weights: [400, 600] }, 'Inter'] }
    const m = mergeDesignOptions([
      design('alpha', { fonts }),
      design('beta', {}),
    ], host)
    const entries = (m.options.tinyzooDesigns as { designs: { id: string; fonts?: unknown }[] }).designs
    expect(entries.find((e) => e.id === 'alpha')!.fonts).toEqual(fonts)
    expect(entries.find((e) => e.id === 'beta')!.fonts).toBeUndefined()
  })

  it('merges icons: union, the larger limit, a scan of every design folder, the server bundle on unless every design turns it off', () => {
    const m = mergeDesignOptions([
      design('alpha', { icon: { clientBundle: { icons: ['lucide:a'], sizeLimitKb: 50 }, serverBundle: 'local' } }),
      design('beta', { icon: { clientBundle: { icons: ['lucide:a', 'lucide:b'], sizeLimitKb: 150 }, serverBundle: false } }),
    ], host)
    expect(m.options.icon.clientBundle.icons).toEqual(['lucide:a', 'lucide:b'])
    expect(m.options.icon.clientBundle.sizeLimitKb).toBe(150)
    expect(m.options.icon.clientBundle.scan.globInclude).toHaveLength(2)
    expect(m.options.icon.clientBundle.scan.globInclude[1]).toContain('designs/beta/')
    expect(m.options.icon.serverBundle).toBe('local')
    const without = mergeDesignOptions([design('alpha', {}), design('beta', { icon: { serverBundle: false } })], host)
    expect(without.options.icon).not.toHaveProperty('serverBundle')
    const off = mergeDesignOptions([design('alpha', { icon: { serverBundle: false } }), design('beta', { icon: { serverBundle: false } })], host)
    expect(off.options.icon.serverBundle).toBe(false)
  })

  it('unions ogImage font subsets and refuses different defaults', () => {
    const ok = mergeDesignOptions([
      design('alpha', { ogImage: { fontSubsets: ['latin'], defaults: { width: 1200 } } }),
      design('beta', { ogImage: { fontSubsets: ['latin', 'latin-ext'], defaults: { width: 1200 } } }),
    ], host)
    expect(ok.options.ogImage.fontSubsets).toEqual(['latin', 'latin-ext'])
    expect(() => mergeDesignOptions([
      design('alpha', { ogImage: { defaults: { width: 1200 } } }),
      design('beta', { ogImage: { defaults: { width: 800 } } }),
    ], host)).toThrow(/ogImage.defaults.*"alpha" and "beta"/)
  })

  it('takes cms only when the designs agree, per key', () => {
    const m = mergeDesignOptions([design('alpha', { cms: { a: 1 } }), design('beta', { cms: { a: 1, b: 2 } })], host)
    expect(m.options.cms).toEqual({ a: 1, b: 2 })
    expect(() => mergeDesignOptions([design('alpha', { cms: { a: 1 } }), design('beta', { cms: { a: 2 } })], host)).toThrow(/cms\.a.*"alpha" and "beta"/)
  })

  it('keeps each design\'s default colour mode and turns linkChecker off when any design does', () => {
    const m = mergeDesignOptions([
      design('alpha', { colorMode: { preference: 'light' }, linkChecker: {} }),
      design('beta', { colorMode: { preference: 'dark' }, linkChecker: { enabled: false } }),
    ], host)
    // The default mode is each design's own: the build holds none.
    expect(m.options.colorMode).toBeUndefined()
    expect(m.options.linkChecker).toBe(false)
    // Each design keeps its own default mode (applied per site), so a different preference alone is no conflict.
    expect(m.warnings.join('\n')).not.toContain('colorMode')
    expect(m.designs.map((d) => d.colorMode)).toEqual([{ preference: 'light' }, { preference: 'dark' }])
  })

  it('keeps a colour mode option other than the default in the build, without the default', () => {
    const m = mergeDesignOptions([
      design('alpha', { colorMode: { preference: 'light', fallback: 'dark' } }),
      design('beta', { colorMode: { preference: 'system', fallback: 'dark' } }),
    ], host)
    expect(m.options.colorMode).toEqual({ fallback: 'dark' })
    expect(m.warnings.join('\n')).not.toContain('colorMode')
  })

  it('lets a design\'s entry override its root, layers, stylesheets and css, and scans icons from its root and layers', () => {
    const m = mergeDesignOptions([
      { ...design('alpha', { css: ['~/assets/css/main.css'], icon: { clientBundle: { icons: [] } } }), entry: { root: 'templates/alpha', layers: ['templates/kit'], css: ['~~/styles/shared.css'], stylesheets: { one: '~/assets/css/one.css' } } },
      design('beta', {}),
    ], host)
    const [alpha, beta] = (m.options.tinyzooDesigns as { designs: Record<string, any>[] }).designs
    expect(alpha).toMatchObject({ id: 'alpha', root: 'templates/alpha', layers: ['templates/kit'], css: ['~~/styles/shared.css'], stylesheets: { one: '~/assets/css/one.css' } })
    expect(beta).toEqual({ id: 'beta', root: 'designs/beta', modules: [] })
    const globs: string[] = m.options.icon.clientBundle.scan.globInclude
    expect(globs.some((g) => g.includes('templates/alpha/'))).toBe(true)
    expect(globs.some((g) => g.includes('templates/kit/'))).toBe(true)
    expect(globs.some((g) => g.includes('designs/beta/'))).toBe(true)
    expect(globs.some((g) => g.includes('designs/alpha/'))).toBe(false)
  })

  it('stops the build when a setting held once differs between designs, naming the key and the designs', () => {
    for (const key of ['sitemap', 'seo', 'schemaOrg', 'image']) {
      expect(() => mergeDesignOptions([design('alpha', { [key]: { x: { y: 1 } } }), design('beta', { [key]: { x: { y: 2 } } })], host)).toThrow(new RegExp(`${key}\\.x\\.y.*"alpha" has it 1 and "beta" has it 2`))
      // Set by one design and left out by another is a difference too: the other would get the value.
      expect(() => mergeDesignOptions([design('alpha', { [key]: { x: 1 } }), design('beta', {})], host)).toThrow(new RegExp(`${key}\\.x.*"alpha" has it 1 and "beta" has it not set`))
      // The same in both is fine, and is carried once.
      expect(mergeDesignOptions([design('alpha', { [key]: { x: 1 } }), design('beta', { [key]: { x: 1 } })], host).options[key]).toEqual({ x: 1 })
    }
    // ui.fonts only installs @nuxt/fonts: on unless every design turns it off.
    expect(mergeDesignOptions([design('alpha', { ui: { fonts: false } }), design('beta', {})], host).options.ui).toBeUndefined()
    expect(mergeDesignOptions([design('alpha', { ui: { fonts: false } }), design('beta', { ui: { fonts: false } })], host).options.ui).toEqual({ fonts: false })
    expect(() => mergeDesignOptions([design('alpha', { ogImage: { compatibility: { a: 1 } } }), design('beta', { ogImage: { compatibility: { a: 2 } } })], host)).toThrow(/ogImage\.compatibility\.a/)
    expect(() => mergeDesignOptions([design('alpha', { robots: { blockAiBots: true } }), design('beta', {})], host)).toThrow(/robots\.blockAiBots/)
  })

  it('unions the UI colour names, which grant nothing site-specific', () => {
    const m = mergeDesignOptions([
      design('alpha', { ui: { theme: { colors: ['primary', 'info'] } } }),
      design('beta', { ui: { theme: { colors: ['primary', 'brand'] } } }),
    ], host)
    expect(m.options.ui).toEqual({ theme: { colors: ['primary', 'info', 'brand'] } })
  })

  it('keeps each design\'s robots rules for its own sites; the module\'s other options must agree', () => {
    const m = mergeDesignOptions([
      design('alpha', { robots: { disallow: ['/a'], header: false, sitemap: ['/sitemap.xml'] } }),
      design('beta', { robots: { disallow: ['/b'], robotsDisabledValue: 'noindex' } }),
      design('gamma', { robots: {} }),
    ], host)
    expect(m.options.robots).toEqual({ sitemap: ['/sitemap.xml'], disallow: ['/a', '/b'] })
    expect(m.designs.map((d) => d.robotsDisallow)).toEqual([['/a'], ['/b'], undefined])
    expect(m.warnings.join('\n')).toMatch(/robots\.header of "alpha" is not used/)
    expect(m.warnings.join('\n')).toMatch(/robots\.robotsDisabledValue of "beta" is not used/)
    expect(() => mergeDesignOptions([design('alpha', { robots: { sitemap: ['https://a.example/sitemap.xml'] } })], host)).toThrow(/robots\.sitemap of "alpha"/)
    // One design (a site alone), or designs that agree: its marks are kept.
    const one = mergeDesignOptions([design('alpha', { robots: { header: false, robotsDisabledValue: 'noindex, nofollow' } })], host)
    expect(one.options.robots).toEqual({ header: false, robotsDisabledValue: 'noindex, nofollow' })
    expect(one.warnings.join('\n')).not.toMatch(/robots\./)
    const agree = mergeDesignOptions([design('alpha', { robots: { header: false } }), design('beta', { robots: { header: false } })], host)
    expect(agree.options.robots).toEqual({ header: false })
    expect(() => mergeDesignOptions([design('alpha', { robots: { blockNonSeoBots: true } }), design('beta', {})], host)).toThrow(/robots\.blockNonSeoBots/)
  })

  it('linkChecker and skewProtection must agree when no design turns them off', () => {
    expect(() => mergeDesignOptions([design('alpha', { linkChecker: { fail: true } }), design('beta', { linkChecker: { fail: false } })], host)).toThrow(/linkChecker\.fail/)
    expect(mergeDesignOptions([design('alpha', { skewProtection: false }), design('beta', {})], host).options.skewProtection).toBe(false)
  })

  it('warns when designs differ in colour-mode options beyond the default', () => {
    const m = mergeDesignOptions([
      design('alpha', { colorMode: { preference: 'system' } }),
      design('beta', { colorMode: { preference: 'system', fallback: 'dark' } }),
    ], host)
    expect(m.warnings.join('\n')).toContain('colorMode')
  })

  it('unions ui.theme.colors, counting a design that sets none as Nuxt UI\'s default list', () => {
    const m = mergeDesignOptions([
      design('alpha', {}),
      design('beta', { ui: { theme: { colors: ['primary', 'brand'] } } }),
    ], host)
    expect(m.options.ui.theme.colors).toEqual(['primary', 'secondary', 'success', 'info', 'warning', 'error', 'brand'])
    // Nothing set anywhere: the module's own default stays.
    expect(mergeDesignOptions([design('alpha', {}), design('beta', {})], host).options.ui?.theme).toBeUndefined()
    // Every design sets a list: just their union.
    expect(mergeDesignOptions([design('a', { ui: { theme: { colors: ['primary'] } } }), design('b', { ui: { theme: { colors: ['primary', 'info'] } } })], host).options.ui.theme.colors).toEqual(['primary', 'info'])
  })

  it('warns when designs set icon.mode differently, naming the designs and the value used', () => {
    const m = mergeDesignOptions([design('alpha', { icon: { mode: 'svg' } }), design('beta', {}), design('gamma', { icon: { mode: 'css' } })], host)
    const w = m.warnings.filter((x) => x.includes('icon.mode'))
    expect(w).toHaveLength(1)
    expect(w[0]).toContain('"alpha" has "svg"')
    expect(w[0]).toContain('"beta" has none')
    expect(w[0]).toContain('"gamma" has "css"')
    expect(w[0]).toContain('"svg" (of "alpha") is used')
    expect(m.options.icon.mode).toBe('svg')
    const same = mergeDesignOptions([design('alpha', { icon: { mode: 'css' } }), design('beta', { icon: { mode: 'css' } })], host)
    expect(same.warnings.join('\n')).not.toContain('icon.mode')
    expect(same.options.icon.mode).toBe('css')
  })

  it('keeps each design\'s public settings out of the build and in its own entry, and unions transpile', () => {
    const m = mergeDesignOptions([
      design('alpha', { css: ['~/assets/css/main.css'], app: { head: { htmlAttrs: { lang: 'cs' } } }, site: { name: 'A' }, runtimeConfig: { public: { gtm: 'G-1' } }, build: { transpile: ['x'] } }),
      design('beta', { runtimeConfig: { public: { gtm: 'G-2', chat: 'on' } }, build: { transpile: ['x', 'y'] } }),
    ], host)
    // Nothing of any design's runtimeConfig.public is in the shared build: a key one design sets must not reach another's sites.
    expect(m.options.runtimeConfig).toBeUndefined()
    expect(m.options.build).toEqual({ transpile: ['x', 'y'] })
    expect(m.options.tinyzooDesigns).toEqual({
      host: { id: 'clients', build: 'b1' },
      designs: [
        { id: 'alpha', root: 'designs/alpha', css: ['~/assets/css/main.css'], head: { htmlAttrs: { lang: 'cs' } }, site: { name: 'A' }, public: { gtm: 'G-1' }, modules: [] },
        { id: 'beta', root: 'designs/beta', public: { gtm: 'G-2', chat: 'on' }, modules: [] },
      ],
    })
  })

  it('renders the config files', () => {
    const m = mergeDesignOptions([design('alpha', {}), design('beta', {})], host)
    const nuxt = renderNuxtConfig(m)
    expect(nuxt).toContain('"tinyzoo/layer"')
    expect(nuxt).toContain('"tinyzoo/designs"')
    expect(nuxt).toContain('"compatibilityDate": "2026-11-01"')
    const cms = renderCmsConfig(['alpha', 'beta'])
    expect(cms).toContain("import * as d_1 from './designs/beta/cms.config'")
    expect(cms).toContain(`"alpha": { config: d_0, migrations: 'designs/alpha/server/db/migrations' }`)
  })

  it('renders the content models of a design with a folder of its own, beside plain ids', () => {
    const cms = renderCmsConfig(['alpha', { id: 'photographer', root: 'templates/photographer' }])
    expect(cms).toContain("import * as d_0 from './designs/alpha/cms.config'")
    expect(cms).toContain("import * as d_1 from './templates/photographer/cms.config'")
    expect(cms).toContain(`"photographer": { config: d_1, migrations: 'templates/photographer/server/db/migrations' }`)
  })

  it('merges dependencies, the first range wins, tinyzoo is the list\'s', () => {
    const warnings: string[] = []
    const deps = mergeDependencies([
      { ...design('alpha', {}), peerDependencies: { nuxt: '^4.1.0', tinyzoo: '^1.0.0' }, dependencies: { dayjs: '1.0.0' } },
      { ...design('beta', {}), peerDependencies: { nuxt: '^4.2.0' } },
    ], { tinyzoo: '1.18.0' }, warnings)
    expect(deps).toEqual({ dayjs: '1.0.0', nuxt: '^4.1.0', tinyzoo: '1.18.0' })
    expect(warnings).toHaveLength(1)
  })
})

describe('portableEntry', () => {
  const app = '/build/app'
  const entry = {
    id: 'photographer',
    root: '/build/app/templates/photographer',
    layers: ['/build/app/templates/kit'],
    css: ['/build/app/templates/kit/styles/templates.css', '~/assets/css/main.css'],
    stylesheets: { atelier: '/build/app/templates/photographer/app/assets/css/atelier.css', other: '~/assets/css/other.css' },
    fonts: ['Inter'],
  }

  it('makes the folder and the layers relative to the app', () => {
    const p = portableEntry(entry, app)
    expect(p.root).toBe('templates/photographer')
    expect(p.layers).toEqual(['templates/kit'])
    expect(p.fonts).toEqual(['Inter'])
  })

  it('writes a stylesheet of the design as ~/ and one elsewhere as ~~/, and leaves a relative one alone', () => {
    const p = portableEntry(entry, app)
    expect(p.stylesheets).toEqual({ atelier: '~/assets/css/atelier.css', other: '~/assets/css/other.css' })
    expect(p.css).toEqual(['~~/../kit/styles/templates.css', '~/assets/css/main.css'])
  })

  it('takes a root that is already relative to the app', () => {
    expect(portableEntry({ id: 'x', root: 'templates/x' }, app)).toEqual({ id: 'x', root: 'templates/x' })
    expect(portableEntry({ id: 'x', root: 'templates/x', layers: ['templates/kit'] }, app).layers).toEqual(['templates/kit'])
  })
})

describe('readDesignMeta', () => {
  const pkg = { name: '@acme/alpha-web', tinyzoo: { design: 'alpha', format: 'tinyzoo-design', version: 1, modules: ['@nuxt/ui'], nuxt: {} } }
  it('reads a design package and checks its id', () => {
    expect(readDesignMeta(pkg, 'alpha').modules).toEqual(['@nuxt/ui'])
    expect(() => readDesignMeta(pkg, 'beta')).toThrow(/"alpha".*"beta"/)
    expect(() => readDesignMeta({ name: 'x' }, 'alpha')).toThrow('not a design package')
  })
})

describe('design pack: extractCarried', () => {
  const base = { extends: ['tinyzoo/layer'], compatibilityDate: '2026-01-01', devtools: { enabled: true } }

  it('carries what an enclosure carries and ignores compatibilityDate and devtools', () => {
    const c = extractCarried({
      ...base, modules: ['@nuxt/ui', '@nuxt/fonts'], css: ['~/assets/css/main.css'],
      app: { head: { title: 'x' } }, runtimeConfig: { public: { a: 1 } }, site: { name: 'S' }, build: { transpile: ['x'] }, cms: { a: 1 },
    })
    expect(c.modules).toEqual(['@nuxt/ui', '@nuxt/fonts'])
    expect(c.nuxt).toEqual({ css: ['~/assets/css/main.css'], app: { head: { title: 'x' } }, runtimeConfig: { public: { a: 1 } }, site: { name: 'S' }, build: { transpile: ['x'] }, cms: { a: 1 } })
  })

  const refused = (config: Record<string, unknown>) => { try { extractCarried({ ...base, ...config }) } catch (e) { expect(e).toBeInstanceOf(DesignPackError); return (e as Error).message } return '' }

  it('refuses the keys that cannot be carried, with the key and why', () => {
    for (const key of ['hooks', 'nitro', 'vite', 'routeRules', 'experimental', 'vue', 'components', 'imports', 'pages', 'ssr']) {
      expect(refused({ [key]: {} }), key).toContain(`${key}: cannot be carried`)
    }
    expect(refused({ telemetry: false })).toContain('telemetry: unknown')
    expect(refused({ extends: ['tinyzoo/layer', 'other'] })).toContain("extends: must be exactly ['tinyzoo/layer']")
    expect(refused({ modules: [['@nuxt/ui', {}]] })).toContain('modules[0]')
    expect(refused({ modules: ['./modules/mine'] })).toContain('is a path')
    expect(refused({ runtimeConfig: { secret: 'x', public: {} } })).toContain('runtimeConfig.secret')
    expect(refused({ app: { baseURL: '/x' } })).toContain('app.baseURL')
  })

  it('refuses functions anywhere in the carried values, naming the path', () => {
    expect(refused({ ui: { theme: { fn: () => 1 } } })).toContain('ui.theme.fn (a function)')
    expect(refused({ app: { head: { script: [{ innerHTML: () => 'x' }] } } })).toContain('app.head.script[0].innerHTML')
    expect(refused({ css: [/x/] })).toContain('RegExp')
  })

  it('reports every problem at once', () => {
    const message = refused({ hooks: {}, nitro: {} })
    expect(message).toContain('hooks')
    expect(message).toContain('nitro')
  })
})

describe('design pack: id and package.json', () => {
  it('takes the id from the flag, the field, or the name', () => {
    expect(designIdOf({ name: '@acme/alpha-web' })).toBe('alpha')
    expect(designIdOf({ name: 'alpha-web', tinyzoo: { design: 'custom' } })).toBe('custom')
    expect(designIdOf({ name: 'alpha-web', tinyzoo: { design: 'custom' } }, 'flag')).toBe('flag')
    expect(() => designIdOf({ name: 'default-web' })).toThrow('"default"')
    expect(() => designIdOf({ name: '9lives' })).toThrow('must be')
    expect(() => designIdOf({})).toThrow('No design id')
  })

  it('moves the framework to peers, drops scripts and devDependencies, adds the tinyzoo field', () => {
    const out = designPackageJson({
      name: '@acme/alpha-web', version: '1.4.0', private: true,
      scripts: { build: 'nuxt build' }, devDependencies: { vitest: '1', '@nuxt/ui': '^4.0.0' },
      dependencies: { nuxt: '^4.1.0', tinyzoo: '^1.18.0', '@nuxt/image': '^2.0.0', 'nuxt-foo': '1.0.0', dayjs: '^1.11.0', pg: '^8' },
    }, { id: 'alpha', modules: ['@nuxt/ui', '@nuxt/image'], nuxt: { css: ['x'] } })
    expect(out.scripts).toBeUndefined()
    expect(out.devDependencies).toBeUndefined()
    expect(out.private).toBeUndefined()
    expect(out.dependencies).toEqual({ dayjs: '^1.11.0' })
    expect(out.peerDependencies).toEqual({ nuxt: '^4.1.0', tinyzoo: '^1.18.0', '@nuxt/image': '^2.0.0', 'nuxt-foo': '1.0.0', pg: '^8', '@nuxt/ui': '^4.0.0' })
    expect(out.tinyzoo).toEqual({ design: 'alpha', format: 'tinyzoo-design', version: 1, tinyzoo: '^1.18.0', modules: ['@nuxt/ui', '@nuxt/image'], nuxt: { css: ['x'] } })
  })
})

describe('lockResolution', () => {
  it('finds a registry package and a file package in a pnpm lockfile', () => {
    const lock = [
      'packages:', '',
      "  '@acme/a@1.0.0':", '    resolution: {integrity: sha512-aaa}', '    version: 1.0.0', '',
      "  '@acme/b@file:../b.tgz':", '    resolution: {integrity: sha512-bbb, tarball: file:../b.tgz}', '    version: 2.0.0', '',
    ].join('\n')
    expect(lockResolution(lock, '@acme/a', '1.0.0')).toEqual({ integrity: 'sha512-aaa' })
    expect(lockResolution(lock, '@acme/b', '2.0.0')).toEqual({ integrity: 'sha512-bbb', resolved: 'file:../b.tgz' })
    expect(lockResolution(lock, '@acme/c', '1.0.0')).toEqual({})
  })
})

describe('host build --site', () => {
  it('names the tarball the site installs, not the registry version of the same number', () => {
    expect(siteTinyzooSpec({ dependencies: { tinyzoo: 'file:../packs/tinyzoo-1.17.0.tgz' } }, '/w/site', '1.17.0')).toBe('file:/w/packs/tinyzoo-1.17.0.tgz')
    expect(siteTinyzooSpec({ devDependencies: { tinyzoo: 'file:/abs/t.tgz' } }, '/w/site', '1.17.0')).toBe('file:/abs/t.tgz')
    expect(siteTinyzooSpec({ dependencies: { tinyzoo: '^1.17.0' } }, '/w/site', '1.17.2')).toBe('1.17.2')
    expect(siteTinyzooSpec({}, '/w/site', '1.17.0')).toBe('1.17.0')
  })
  it('reads --site with and without a folder', () => {
    expect(parseHostArgs(['--site'])).toMatchObject({ site: '', build: true, packageManager: 'pnpm' })
    expect(parseHostArgs(['--site', '../alpha', '--no-build'])).toMatchObject({ site: '../alpha', build: false })
    expect(parseHostArgs(['--site', '--no-build'])).toMatchObject({ site: '', build: false })
    expect(parseHostArgs(['--site=alpha', '--tinyzoo', 'file:/x/tinyzoo-1.0.0.tgz', '--out', 'o'])).toMatchObject({ site: 'alpha', tinyzoo: 'file:/x/tinyzoo-1.0.0.tgz', out: 'o' })
  })

  it('refuses a list with --site, --tinyzoo without it, and nothing at all', () => {
    const msg = (argv: string[]) => { try { parseHostArgs(argv) } catch (e) { return `${(e as HostError).code} ${(e as HostError).message}` } return '' }
    expect(msg(['list.json', '--site'])).toContain('use one')
    expect(msg(['--site', 'a', 'list.json'])).toContain('use one')
    expect(msg(['list.json', '--tinyzoo', '1.0.0'])).toMatch(/^2 --tinyzoo goes with --site/)
    expect(msg([])).toMatch(/^2 usage:/)
    expect(parseHostArgs(['list.json']).list).toBe('list.json')
  })

  it('makes the list of one design', () => {
    const made = siteHostList('alpha', '1.17.0', 'file:alpha.design/alpha-web-0.0.0.tgz')
    expect(parseHostList(made)).toEqual(made)
    expect(made.designs).toEqual([{ id: 'alpha', package: 'file:alpha.design/alpha-web-0.0.0.tgz' }])
    expect(parseHostList(siteHostList('alpha', 'file:/abs/tinyzoo-1.17.0.tgz', 'file:a.tgz')).tinyzoo).toBe('file:/abs/tinyzoo-1.17.0.tgz')
  })

  it('knows whether .tinyzoo-host is ignored', () => {
    expect(gitignoreLists('node_modules\n.tinyzoo-host\n')).toBe(true)
    expect(gitignoreLists('/.tinyzoo-host/\r\n')).toBe(true)
    expect(gitignoreLists('.tinyzoo-host*')).toBe(true)
    expect(gitignoreLists('node_modules\n.output\n')).toBe(false)
    expect(gitignoreLists(undefined)).toBe(false)
  })
})

describe('overrides travel with a design', () => {
  it('reads the overrides block of pnpm-workspace.yaml', () => {
    const yaml = "packages:\n  - '.'\n# a comment\noverrides:\n  # why\n  '@nuxt/fonts': 1.2.0\n  sharp: \"^0.35.5\" # pinned\nonlyBuiltDependencies:\n  - esbuild\n"
    expect(workspaceOverrides(yaml)).toEqual({ '@nuxt/fonts': '1.2.0', sharp: '^0.35.5' })
    expect(workspaceOverrides('packages:\n  - "."\n')).toEqual({})
  })

  it('collects the site\'s overrides from every place, resolves $refs, leaves out local paths', () => {
    const { overrides, dropped } = siteOverrides({
      dependencies: { dayjs: '^1.11.0' },
      pnpm: { overrides: { '@nuxt/fonts': '^1.2.0', dayjs: '$dayjs', local: 'link:../x' } },
      overrides: { moment: '2.29.1', nested: { a: '1' } },
      resolutions: { typescript: '^5.9.3' },
    }, "overrides:\n  '@nuxt/fonts': 1.2.0\n")
    expect(overrides).toEqual({ '@nuxt/fonts': '1.2.0', dayjs: '^1.11.0', moment: '2.29.1', typescript: '^5.9.3' })
    expect(dropped).toEqual(['local: link:../x'])
  })

  it('writes them into the design\'s tinyzoo field, and the host reads them back', () => {
    const pkg = designPackageJson({ name: 'alpha-web', version: '1.0.0', dependencies: { tinyzoo: '^1.18.0' } }, { id: 'alpha', modules: [], nuxt: {}, overrides: { '@nuxt/fonts': '1.2.0' } })
    expect(pkg.tinyzoo.overrides).toEqual({ '@nuxt/fonts': '1.2.0' })
    expect(readDesignMeta(pkg, 'alpha').overrides).toEqual({ '@nuxt/fonts': '1.2.0' })
    const none = designPackageJson({ name: 'beta-web', version: '1.0.0', dependencies: { tinyzoo: '^1.18.0' } }, { id: 'beta', modules: [], nuxt: {} })
    expect(none.tinyzoo.overrides).toBeUndefined()
  })

  it('merges the designs\' overrides into the app; the first wins and a clash is named', () => {
    const warnings: string[] = []
    const merged = mergeOverrides([
      { ...design('alpha', {}), overrides: { '@nuxt/fonts': '1.2.0', sharp: '^0.35.5' } },
      { ...design('beta', {}), overrides: { '@nuxt/fonts': '0.14.0' } },
      { ...design('gamma', {}) },
    ], warnings)
    expect(merged).toEqual({ '@nuxt/fonts': '1.2.0', sharp: '^0.35.5' })
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('"beta"')
  })

  it('puts them where the package manager reads them', () => {
    const pnpm = JSON.parse(renderAppPackageJson({ id: 'x', dependencies: {}, packageManager: 'pnpm', overrides: { '@nuxt/fonts': '1.2.0' } }))
    expect(pnpm.pnpm.overrides).toEqual({ '@nuxt/fonts': '1.2.0' })
    const warnings: string[] = []
    const npm = JSON.parse(renderAppPackageJson({ id: 'x', dependencies: {}, packageManager: 'npm', overrides: { '@nuxt/fonts': '1.2.0', 'a>b': '1.0.0' } }, warnings))
    expect(npm.overrides).toEqual({ '@nuxt/fonts': '1.2.0' })
    expect(warnings).toHaveLength(1)
    expect(JSON.parse(renderAppPackageJson({ id: 'x', dependencies: {}, packageManager: 'pnpm' })).pnpm.overrides).toBeUndefined()
  })
})

describe('host build --out', () => {
  const dirs: string[] = []
  afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }) })
  const setup = () => {
    const dir = mkdtempSync(join(tmpdir(), 'tz-hostout-'))
    dirs.push(dir)
    const listFile = join(dir, 'clients.host.json')
    writeFileSync(listFile, JSON.stringify(list({ designs: [{ id: 'alpha', package: 'file:./missing-alpha.tgz' }] })))
    const out = join(dir, 'mine')
    mkdirSync(join(out, 'app', 'components'), { recursive: true })
    writeFileSync(join(out, 'app', 'components', 'Mine.vue'), '<template />')
    writeFileSync(join(out, 'package.json'), '{"name":"mine"}')
    return { dir, listFile, out }
  }
  const run = (listFile: string, out: string, cwd: string) => hostBuild({ list: listFile, out, build: false, packageManager: 'pnpm' }, { cwd, env: {}, log: () => {} })

  it('refuses a folder that has files but no earlier host build, and leaves it as it was', async () => {
    const { dir, listFile, out } = setup()
    await expect(run(listFile, out, dir)).rejects.toThrow(/not a folder of an earlier host build/)
    expect(readFileSync(join(out, 'package.json'), 'utf8')).toBe('{"name":"mine"}')
    expect(existsSync(join(out, 'app', 'components', 'Mine.vue'))).toBe(true)
    expect(existsSync(join(out, '.npmrc'))).toBe(false)
  })

  it('goes on in a folder of an earlier host build (the check is passed; the missing tarball is the next error)', async () => {
    const { dir, listFile, out } = setup()
    writeFileSync(join(out, 'host-build.json'), '{}')
    await expect(run(listFile, out, dir)).rejects.toThrow(/missing-alpha\.tgz does not exist/)
  })

  it('goes on in an empty or new folder', async () => {
    const { dir, listFile } = setup()
    await expect(run(listFile, join(dir, 'fresh'), dir)).rejects.toThrow(/missing-alpha\.tgz does not exist/)
  })
})

describe('stageDesign', () => {
  it('refuses a site with files in shared/, which a design does not carry', () => {
    const root = mkdtempSync(join(tmpdir(), 'tz-stage-'))
    const out = mkdtempSync(join(tmpdir(), 'tz-stage-out-'))
    try {
      writeFileSync(join(root, 'cms.config.ts'), 'export default {}\n')
      writeFileSync(join(root, 'nuxt.config.ts'), 'export default {}\n')
      mkdirSync(join(root, 'app'))
      writeFileSync(join(root, 'app', 'app.vue'), '<template><div /></template>\n')
      mkdirSync(join(root, 'shared'))
      writeFileSync(join(root, 'shared', '.DS_Store'), '')
      expect(() => stageDesign(root, join(out, 'a'), { name: 'a' })).not.toThrow()
      mkdirSync(join(root, 'shared', 'utils'))
      writeFileSync(join(root, 'shared', 'utils', 'paths.ts'), 'export const p = 1\n')
      expect(() => stageDesign(root, join(out, 'b'), { name: 'b' })).toThrow(DesignPackError)
    }
    finally {
      rmSync(root, { recursive: true, force: true })
      rmSync(out, { recursive: true, force: true })
    }
  })
})
