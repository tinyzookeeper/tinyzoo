import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import MagicString from '../../packages/cms/node_modules/magic-string'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  checkDesigns, codeProblems, componentName, guardCode, handlerRoute, pascalId, rewriteAliases,
  rewriteComponents, scanDesign, scanPages, serverPluginCode, staticPagePaths, stringLookupWarnings, withLayers, layerName,
} from '../../packages/cms/designs/scan'

// The designs module's build-time reading of a design's folder (packages/cms/designs/scan.ts):
// plain functions over files and strings, tested on folders made here (no real site).
let base: string
let n = 0
beforeAll(() => { base = mkdtempSync(join(tmpdir(), 'tz-designs-scan-')) })
afterAll(() => { rmSync(base, { recursive: true, force: true }) })

/** A design folder made from `{ 'app/pages/index.vue': '…' }`; returns its root. */
function make(files: Record<string, string>): string {
  const root = join(base, `d${++n}`)
  mkdirSync(root, { recursive: true })
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  return root
}
const VUE = '<template><div /></template>'

describe('pascalId', () => {
  it('makes words of a dashed, underscored or camel-cased id', () => {
    expect(pascalId('alpha')).toBe('Alpha')
    expect(pascalId('sports-club')).toBe('SportsClub')
    expect(pascalId('my_site')).toBe('MySite')
    expect(pascalId('siteHeader')).toBe('SiteHeader')
  })
})

describe('componentName', () => {
  it('names a file at the top of components by its own name', () => {
    expect(componentName('SiteHeader.vue')).toBe('SiteHeader')
    expect(componentName('index.vue')).toBe('Index')
  })
  it('prefixes a nested file with its folders', () => {
    expect(componentName('site/Header.vue')).toBe('SiteHeader')
    expect(componentName('a/b/Card.vue')).toBe('ABCard')
  })
  it('does not prefix twice a file name that already starts with its folder', () => {
    expect(componentName('site/SiteHeader.vue')).toBe('SiteHeader')
    expect(componentName('block/BlockHero.vue')).toBe('BlockHero')
  })
  it('names an index file after its folder', () => {
    expect(componentName('site/index.vue')).toBe('Site')
    expect(componentName('site/nav/index.vue')).toBe('SiteNav')
  })
  it('names a component in global/ without the folder', () => {
    expect(componentName('global/BlockHero.vue')).toBe('BlockHero')
    expect(componentName('global/Hero.vue')).toBe('Hero')
    expect(componentName('global/blocks/Hero.vue')).toBe('BlocksHero')
  })
  it('reads dashes and dots in a file name as word breaks', () => {
    expect(componentName('site-header.vue')).toBe('SiteHeader')
    expect(componentName('Card.big.vue')).toBe('CardBig')
  })
})

describe('handlerRoute', () => {
  it('routes server/api files under /api, the method from the file name', () => {
    expect(handlerRoute('gift/[id]/reserve.post.ts', 'api')).toEqual({ route: '/api/gift/:id/reserve', method: 'post' })
    expect(handlerRoute('hello.ts', 'api')).toEqual({ route: '/api/hello', method: undefined })
  })
  it('treats index as the folder itself', () => {
    expect(handlerRoute('index.get.ts', 'api')).toEqual({ route: '/api', method: 'get' })
    expect(handlerRoute('news/index.ts', 'api').route).toBe('/api/news')
  })
  it('routes server/routes files from the root', () => {
    expect(handlerRoute('feed.xml.ts', 'routes').route).toBe('/feed.xml')
    expect(handlerRoute('index.ts', 'routes').route).toBe('/')
    expect(handlerRoute('robots.txt.get.ts', 'routes')).toEqual({ route: '/robots.txt', method: 'get' })
  })
  it('reads a catch-all', () => {
    expect(handlerRoute('[...slug].ts', 'routes').route).toBe('/**:slug')
    expect(handlerRoute('[...].ts', 'api').route).toBe('/api/**')
  })
})

describe('scanPages', () => {
  it('reads the addresses and names Nuxt gives', () => {
    const root = make({
      'app/pages/index.vue': VUE,
      'app/pages/[...slug].vue': VUE,
      'app/pages/aktuality/[slug].vue': VUE,
      'app/pages/[[opt]].vue': VUE,
      'app/pages/rozvrh.vue': VUE,
    })
    const pages = scanPages(join(root, 'app/pages'))
    const by = (name: string) => pages.find((p) => p.name === name)
    expect(by('index')).toMatchObject({ path: '/' })
    expect(by('slug')).toMatchObject({ path: '/:slug(.*)*' })
    expect(by('aktuality-slug')).toMatchObject({ path: '/aktuality/:slug()' })
    expect(by('opt')).toMatchObject({ path: '/:opt?' })
    expect(by('rozvrh')).toMatchObject({ path: '/rozvrh' })
    expect(pages.every((p) => p.children.length === 0)).toBe(true)
  })

  it('makes a page a parent of the pages in the folder of its name', () => {
    const root = make({
      'app/pages/foo.vue': VUE,
      'app/pages/foo/bar.vue': VUE,
      'app/pages/foo/index.vue': VUE,
      'app/pages/other.vue': VUE,
    })
    const pages = scanPages(join(root, 'app/pages'))
    expect(pages.map((p) => p.path).sort()).toEqual(['/foo', '/other'])
    const foo = pages.find((p) => p.path === '/foo')!
    expect(foo.children.map((c) => c.path).sort()).toEqual(['', 'bar'])
    // The parent's name belongs to its index child.
    expect(foo.name).toBe('')
    expect(foo.children.find((c) => c.path === 'bar')!.name).toBe('foo-bar')
  })

  it('a folder without a parent file is plain nested paths', () => {
    const root = make({ 'app/pages/blog/index.vue': VUE, 'app/pages/blog/[id].vue': VUE })
    const pages = scanPages(join(root, 'app/pages'))
    expect(pages.map((p) => [p.name, p.path]).sort()).toEqual([['blog', '/blog'], ['blog-id', '/blog/:id()']])
  })

  it('has no pages without a folder', () => {
    expect(scanPages(join(base, 'does-not-exist'))).toEqual([])
  })
})

describe('scanDesign', () => {
  const full = () => make({
    'app/pages/index.vue': VUE,
    'app/components/SiteHeader.vue': VUE,
    'app/components/site/Footer.vue': VUE,
    'app/components/global/BlockHero.vue': VUE,
    'app/components/OgImage/Alpha.satori.vue': VUE,
    'app/layouts/default.vue': VUE,
    'app/layouts/landing/page.vue': VUE,
    'app/app.vue': VUE,
    'app/error.vue': VUE,
    'app/app.config.ts': 'export default {}',
    'app/router.options.ts': 'export default {}',
    'app/plugins/a.client.ts': 'export default () => {}',
    'app/plugins/b.server.ts': 'export default () => {}',
    'app/plugins/c.ts': 'export default () => {}',
    'app/plugins/folder/index.ts': 'export default () => {}',
    'app/plugins/folder/helper.ts': 'export const x = 1',
    'app/plugins/deep/nested/skip.ts': 'export default () => {}',
    'app/middleware/auth.ts': 'export default () => {}',
    'app/middleware/log.global.ts': 'export default () => {}',
    'server/api/ping.get.ts': 'export default () => 1',
    'server/routes/feed.xml.ts': 'export default () => 1',
    'server/middleware/headers.ts': 'export default () => {}',
    'server/plugins/hooks.ts': 'export default () => {}',
    'public/favicon.ico': 'x',
  })

  it('reads components with their kinds and names', () => {
    const d = scanDesign('alpha', full())
    expect(d.problems).toEqual([])
    const by = Object.fromEntries(d.components.map((c) => [c.name, c.kind]))
    expect(by).toEqual({ SiteHeader: 'local', SiteFooter: 'local', BlockHero: 'block', 'Alpha.satori': 'og' })
  })

  it('reads plugins with their modes, and only those Nuxt registers', () => {
    const d = scanDesign('alpha', full())
    expect(d.plugins.map((p) => [p.name, p.mode]).sort()).toEqual([['a', 'client'], ['b', 'server'], ['c', 'all'], ['folder', 'all']])
  })

  it('tells global route middleware from named', () => {
    const d = scanDesign('alpha', full())
    expect(d.middleware.map((m) => [m.name, m.global]).sort()).toEqual([['auth', false], ['log', true]])
  })

  it('reads layouts, app files, handlers, server files and public', () => {
    const root = full()
    const d = scanDesign('alpha', root)
    expect(Object.keys(d.layouts).sort()).toEqual(['default', 'landing-page'])
    expect(d.app).toBe(join(root, 'app/app.vue'))
    expect(d.error).toBe(join(root, 'app/error.vue'))
    expect(d.appConfig).toBe(join(root, 'app/app.config.ts'))
    expect(d.routerOptions).toBe(join(root, 'app/router.options.ts'))
    expect(d.handlers.map((h) => [h.route, h.method]).sort()).toEqual([['/api/ping', 'get'], ['/feed.xml', undefined]])
    expect(d.serverMiddleware).toEqual([join(root, 'server/middleware/headers.ts')])
    expect(d.serverPlugins).toEqual([join(root, 'server/plugins/hooks.ts')])
    expect(d.publicDir).toBe(join(root, 'public'))
    expect(d.pages.map((p) => p.path)).toEqual(['/'])
  })

  it('has no public dir for an empty one', () => {
    const root = make({ 'app/pages/index.vue': VUE })
    mkdirSync(join(root, 'public'))
    expect(scanDesign('x', root).publicDir).toBeUndefined()
  })

  it('a .client.vue or .server.vue component is a problem', () => {
    const d = scanDesign('x', make({ 'app/pages/index.vue': VUE, 'app/components/Map.client.vue': VUE, 'app/components/Ad.server.vue': VUE }))
    expect(d.problems).toHaveLength(2)
    expect(d.problems.join('\n')).toContain('app/components/Map.client.vue is a client-only component')
    expect(d.problems.join('\n')).toContain('app/components/Ad.server.vue is a server-only component')
    expect(d.components).toEqual([])
  })

  it('server/tasks is a problem', () => {
    const d = scanDesign('x', make({ 'app/pages/index.vue': VUE, 'server/tasks/clean.ts': 'export default {}' }))
    expect(d.problems.join('\n')).toContain('server/tasks is not carried')
  })

  it('two components of one name are a problem', () => {
    const d = scanDesign('x', make({ 'app/components/SiteHeader.vue': VUE, 'app/components/site/Header.vue': VUE }))
    expect(d.problems.join('\n')).toContain('two components are named SiteHeader')
  })

  it('collects the problems of the code too', () => {
    const d = scanDesign('x', make({ 'app/pages/index.vue': VUE, 'server/utils/a.ts': 'let cache = 1\nexport const f = () => cache' }))
    expect(d.problems.join('\n')).toContain('keeps `cache` at module level')
  })
})

describe('codeProblems', () => {
  it('finds process.cwd() in app and server files', () => {
    const root = make({ 'app/plugins/a.ts': 'const d = process.cwd()', 'server/api/x.ts': 'export default () => process.cwd ()' })
    const p = codeProblems({ id: 'x', root })
    expect(p).toHaveLength(2)
    expect(p.join('\n')).toContain('app/plugins/a.ts reads process.cwd()')
    expect(p.join('\n')).toContain('server/api/x.ts reads process.cwd()')
  })
  it('finds a module-level let, exported or not, but not constants', () => {
    const root = make({
      'server/utils/a.ts': 'let counter = 0\nexport let shared = []\nconst fine = 1\nexport function f() { let inner = 1; return inner }',
    })
    const p = codeProblems({ id: 'x', root })
    expect(p).toHaveLength(2)
    expect(p.join('\n')).toContain('`counter`')
    expect(p.join('\n')).toContain('`shared`')
  })
  it('finds module-level state in server and app files, and in a plain script of a component', () => {
    const root = make({
      'server/utils/a.ts': 'var a = 1\nconst cache = new Map()\nexport const seen: Set<string> = new Set<string>()\nconst weak = new WeakMap()\nconst items = []\nexport const bag = {}\nconst list = Array(3)',
      'app/composables/b.ts': 'let n = 0\nconst r = ref(0)\nconst s = shallowRef<number>(1)\nconst st = reactive({ a: 1 })',
      'app/pages/index.vue': '<script lang="ts">\nlet plain = 1\n</script>\n<script setup lang="ts">\nlet perInstance = 1\nconst x = ref(1)\n</script>\n<template><div /></template>',
    })
    const text = codeProblems({ id: 'x', root }).join('\n')
    for (const name of ['a', 'cache', 'seen', 'weak', 'items', 'bag', 'list', 'n', 'r', 's', 'st', 'plain']) expect(text).toContain(`keeps \`${name}\` at module level`)
    expect(text).not.toContain('perInstance')
    expect(text).not.toContain('`x`')
  })
  it('lets constants through: as const, Object.freeze, filled literals, state inside functions, and the shared-ok comment', () => {
    const root = make({
      'server/utils/a.ts': [
        'export const KINDS = [] as const',
        "const MIME = new Set(['image/jpeg', 'image/png'])",
        'const FROZEN = Object.freeze([])',
        "const LABELS = { a: 'b' }",
        "const ORDER = ['a', 'b']",
        '// tinyzoo: shared-ok filled once at start, never changed',
        'const table = new Map()',
        'const other = new Set() // tinyzoo: shared-ok read-only',
        '// let commented = 1',
        'export function f() { const m = new Map(); let n = 0; return [m, n] }',
        'const g = () => {',
        '  let inner = []',
        '  return inner',
        '}',
      ].join('\n'),
    })
    expect(codeProblems({ id: 'x', root })).toEqual([])
  })
  it('still flags an UPPER_CASE Set that starts empty, and a lower-case one with items', () => {
    const root = make({ 'server/utils/a.ts': "const SEEN = new Set()\nconst seen = new Set(['a'])" })
    expect(codeProblems({ id: 'x', root })).toHaveLength(2)
  })
  it('refuses useNitroApp() in server files', () => {
    const root = make({ 'server/plugins/p.ts': "import { useNitroApp } from 'nitropack/runtime'\nexport default () => { useNitroApp().hooks.removeAllHooks() }", 'server/api/ok.ts': '// useNitroApp() is not used here\nexport default () => 1' })
    const p = codeProblems({ id: 'x', root })
    expect(p).toHaveLength(1)
    expect(p[0]).toContain('server/plugins/p.ts calls useNitroApp()')
  })
  it('leaves server/db alone', () => {
    const root = make({ 'server/db/schema.ts': 'let x = process.cwd()' })
    expect(codeProblems({ id: 'x', root })).toEqual([])
  })
  it('finds nothing in a clean design', () => {
    expect(codeProblems({ id: 'x', root: make({ 'app/pages/index.vue': VUE, 'server/api/a.ts': 'export default () => 1' }) })).toEqual([])
  })
})

describe('checkDesigns', () => {
  const design = (id: string, files: Record<string, string> = {}) => scanDesign(id, make({ 'app/pages/index.vue': VUE, ...files }))

  it('accepts designs that do not meet', () => {
    const r = checkDesigns([design('alpha', { 'server/api/a.get.ts': 'export default () => 1' }), design('club', { 'server/api/b.get.ts': 'export default () => 1' })])
    expect(r).toEqual({ errors: [], warnings: [] })
  })

  it('refuses two designs answering the same handler route and method', () => {
    const r = checkDesigns([design('one', { 'server/api/a.get.ts': 'export default () => 1' }), design('two', { 'server/api/a.get.ts': 'export default () => 2' })])
    expect(r.errors).toEqual(['two designs answer get /api/a: one and two'])
  })

  it('lets one route answer for different methods', () => {
    const r = checkDesigns([design('one', { 'server/api/a.get.ts': 'export default () => 1' }), design('two', { 'server/api/a.post.ts': 'export default () => 2' })])
    expect(r.errors).toEqual([])
  })

  it('refuses two share-image components of one name', () => {
    const r = checkDesigns([design('one', { 'app/components/OgImage/Same.satori.vue': VUE }), design('two', { 'app/components/OgImage/Same.satori.vue': VUE })])
    expect(r.errors.join('\n')).toContain('share-image component named Same.satori (one and two)')
  })

  it('refuses two named route middleware of one name, but not two global ones', () => {
    const named = checkDesigns([design('one', { 'app/middleware/auth.ts': 'export default () => {}' }), design('two', { 'app/middleware/auth.ts': 'export default () => {}' })])
    expect(named.errors.join('\n')).toContain('route middleware named auth')
    const global = checkDesigns([design('one', { 'app/middleware/log.global.ts': 'export default () => {}' }), design('two', { 'app/middleware/log.global.ts': 'export default () => {}' })])
    expect(global.errors).toEqual([])
  })

  it('refuses a design listed twice', () => {
    expect(checkDesigns([design('one'), design('one')]).errors).toEqual(['the design "one" is listed twice'])
  })

  it('refuses the id default', () => {
    expect(checkDesigns([design('default')]).errors.join('\n')).toContain('design "default": the name is taken')
  })

  it.each(['Upper', '1abc', 'under_score', '', 'a'.repeat(41)])('refuses the id %j', (id) => {
    expect(checkDesigns([design(id)]).errors.join('\n')).toContain('an id is 1 to 40 characters')
  })

  it('carries a design\'s own problems as errors, and warns about a design with no pages', () => {
    const bad = scanDesign('bad', make({ 'server/tasks/t.ts': 'export default {}' }))
    const r = checkDesigns([bad])
    expect(r.errors.join('\n')).toContain('server/tasks')
    expect(r.warnings).toEqual(['design "bad": no pages of its own (app/pages); it has nothing to draw'])
  })
})

describe('rewriteComponents', () => {
  const own = new Map([['SiteHeader', '/d/app/components/SiteHeader.vue']])
  const run = (code: string) => {
    const s = new MagicString(code)
    return { changed: rewriteComponents(s, code, own), out: s.toString() }
  }

  it('turns a design\'s own component into a direct import', () => {
    const { changed, out } = run('const a = _resolveComponent("SiteHeader")\nh(a)')
    expect(changed).toBe(true)
    expect(out).toContain('import __tz_component_0 from "/d/app/components/SiteHeader.vue";')
    expect(out).toContain('const a = __tz_component_0\n')
    expect(out).not.toContain('resolveComponent')
  })

  it('turns a Lazy name into an async component of the same file', () => {
    const { changed, out } = run('const a = _resolveComponent("LazySiteHeader")')
    expect(changed).toBe(true)
    expect(out).toContain('import { defineAsyncComponent as __tz_async } from "vue";')
    expect(out).toContain('const __tz_lazy_0 = __tz_async(() => import("/d/app/components/SiteHeader.vue"));')
    expect(out).toContain('const a = __tz_lazy_0')
  })

  it('reads LazyTimeline as the component Timeline, not as a hydration word and "line"', () => {
    const s = new MagicString('const a = _resolveComponent("LazyTimeline")')
    expect(rewriteComponents(s, 'const a = _resolveComponent("LazyTimeline")', new Map([['Timeline', '/d/Timeline.vue']]))).toBe(true)
    expect(s.toString()).toContain('import("/d/Timeline.vue")')
  })

  it('imports one file once for several uses', () => {
    const { out } = run('const a = _resolveComponent("SiteHeader"), b = _resolveComponent("SiteHeader")')
    expect(out.match(/^import __tz_component_0/gm)).toHaveLength(1)
    expect(out).toContain('const a = __tz_component_0, b = __tz_component_0')
  })

  it('leaves names that are not the design\'s alone', () => {
    const code = 'const a = _resolveComponent("UButton"), b = _resolveComponent("LazyCmsImage"), c = resolveComponent("CmsImage")'
    const { changed, out } = run(code)
    expect(changed).toBe(false)
    expect(out).toBe(code)
  })

  it('reads numbered resolve helpers and other quotes', () => {
    const { changed, out } = run("const a = _resolveComponent2('SiteHeader', true)")
    expect(changed).toBe(true)
    expect(out).toContain('const a = __tz_component_0')
  })
})

describe('rewriteAliases', () => {
  const root = '/d'
  const run = (code: string) => {
    const s = new MagicString(code)
    return { changed: rewriteAliases(s, code, root), out: s.toString() }
  }

  it('points ~/ and @/ at the design\'s app folder', () => {
    expect(run("import a from '~/lib/x'").out).toBe('import a from "/d/app/lib/x"')
    expect(run("import { b } from '@/lib/y'").out).toBe('import { b } from "/d/app/lib/y"')
  })

  it('points ~~/ and @@/ at the design\'s root', () => {
    expect(run("import a from '~~/shared/x'").out).toBe('import a from "/d/shared/x"')
    expect(run("export * from '@@/shared/x'").out).toBe('export * from "/d/shared/x"')
  })

  it('rewrites a dynamic import', () => {
    const { changed, out } = run("const m = await import('~/lib/x')")
    expect(changed).toBe(true)
    expect(out).toBe('const m = await import("/d/app/lib/x")')
  })

  it('leaves other specifiers alone', () => {
    const code = "import a from 'vue'\nimport b from './local'\nimport c from '#imports'\nconst x = '~/not-an-import'"
    const { changed, out } = run(code)
    expect(changed).toBe(false)
    expect(out).toBe(code)
  })
})

describe('the generated code', () => {
  const runtime = '/pkg/designs/runtime'

  it('a guarded handler imports the design check from the runtime path and the handler file', () => {
    const code = guardCode('alpha', '/d/server/api/a.ts', 'handler', runtime)
    expect(code).toContain('from "/pkg/designs/runtime/server/state"')
    expect(code).toContain('import handler from "/d/server/api/a.ts"')
    expect(code).toContain('!== "alpha") throw createError({ statusCode: 404')
  })

  it('a guarded middleware passes through instead of answering 404', () => {
    const code = guardCode('alpha', '/d/server/middleware/m.ts', 'middleware', runtime)
    expect(code).toContain('!== "alpha") return\n')
    expect(code).not.toContain('statusCode: 404')
  })

  it('a server plugin is made from the runtime state and the plugin file', () => {
    const code = serverPluginCode('alpha', '/d/server/plugins/p.ts', runtime)
    expect(code).toContain('from "/pkg/designs/runtime/server/state"')
    expect(code).toContain('import plugin from "/d/server/plugins/p.ts"')
    expect(code).toContain('designNitroApp(nitroApp, "alpha", "/d/server/plugins/p.ts")')
  })
})

describe('withLayers', () => {
  const scans = (design: Record<string, string>, ...layers: Record<string, string>[]) => {
    const d = scanDesign('alpha', make(design))
    const ls = layers.map((l, i) => scanDesign(`layer${i}`, make(l)))
    return { d, ls, w: withLayers(d, ls) }
  }

  it('is the design itself without layers', () => {
    const d = scanDesign('alpha', make({ 'app/pages/index.vue': VUE }))
    expect(withLayers(d, [])).toBe(d)
    expect(d.layers).toBeUndefined()
  })

  it('names the roots of the layers, nearest first', () => {
    const { ls, w } = scans({ 'app/pages/index.vue': VUE }, { 'app/pages/a.vue': VUE }, { 'app/pages/b.vue': VUE })
    expect(w.layers).toEqual(ls.map((l) => l.root))
  })

  it('has the components of the layers, the design\'s own replacing one of the same name', () => {
    const { d, ls, w } = scans(
      { 'app/components/Own.vue': VUE, 'app/components/Same.vue': VUE },
      { 'app/components/Same.vue': VUE, 'app/components/Near.vue': VUE, 'app/components/global/BlockHero.vue': VUE },
      { 'app/components/Near.vue': VUE, 'app/components/Far.vue': VUE },
    )
    const file = (name: string) => w.components.find((c) => c.name === name)?.file
    expect(w.components.map((c) => c.name).sort()).toEqual(['BlockHero', 'Far', 'Near', 'Own', 'Same'])
    expect(file('Same')).toBe(join(d.root, 'app/components/Same.vue'))
    expect(file('Near')).toBe(join(ls[0]!.root, 'app/components/Near.vue'))
    expect(file('BlockHero')).toBe(join(ls[0]!.root, 'app/components/global/BlockHero.vue'))
    expect(w.components.find((c) => c.name === 'BlockHero')!.kind).toBe('block')
  })

  it('keeps a share-image component of a layer apart from a component of the same name', () => {
    const { w } = scans({ 'app/components/OgImage/Card.satori.vue': VUE }, { 'app/components/OgImage/Card.satori.vue': VUE, 'app/components/OgImage/Other.satori.vue': VUE })
    expect(w.components.filter((c) => c.kind === 'og').map((c) => c.name).sort()).toEqual(['Card.satori', 'Other.satori'])
  })

  it('has the pages of the layers, a page of the same address replaced by the nearer', () => {
    const { d, w } = scans({ 'app/pages/index.vue': VUE }, { 'app/pages/index.vue': VUE, 'app/pages/[...slug].vue': VUE })
    expect(w.pages.map((p) => p.path).sort()).toEqual(['/', '/:slug(.*)*'])
    expect(w.pages.find((p) => p.path === '/')!.file ?? '').toContain(d.root)
  })

  it('has the layouts of the layers, the design\'s replacing the same name', () => {
    const { d, ls, w } = scans({ 'app/layouts/default.vue': VUE }, { 'app/layouts/default.vue': VUE, 'app/layouts/wide.vue': VUE })
    expect(w.layouts.default).toBe(d.layouts.default)
    expect(w.layouts.wide).toBe(ls[0]!.layouts.wide)
  })

  it('takes app.vue, error.vue and router.options from the nearest that has one', () => {
    const { d, ls, w } = scans(
      { 'app/app.vue': VUE },
      { 'app/error.vue': VUE, 'app/router.options.ts': 'export default {}' },
      { 'app/app.vue': VUE, 'app/error.vue': VUE },
    )
    expect(w.app).toBe(d.app)
    expect(w.error).toBe(ls[0]!.error)
    expect(w.routerOptions).toBe(ls[0]!.routerOptions)
  })

  it('runs a layer\'s plugins before the design\'s, the farthest layer first, a plugin of the same name replaced', () => {
    const plugin = 'export default () => {}'
    const { d, ls, w } = scans(
      { 'app/plugins/b.ts': plugin, 'app/plugins/shared.ts': plugin },
      { 'app/plugins/a.ts': plugin, 'app/plugins/shared.ts': plugin },
      { 'app/plugins/z.ts': plugin },
    )
    expect(w.plugins.map((p) => p.name)).toEqual(['z', 'a', 'b', 'shared'])
    expect(w.plugins.find((p) => p.name === 'shared')!.file).toBe(join(d.root, 'app/plugins/shared.ts'))
    expect(w.plugins[0]!.file.startsWith(ls[1]!.root)).toBe(true)
    expect(w.plugins[1]!.file.startsWith(ls[0]!.root)).toBe(true)
  })

  it('has the route middleware of the layers, the design\'s of the same name replacing it', () => {
    const mw = 'export default () => {}'
    const { d, w } = scans({ 'app/middleware/auth.ts': mw }, { 'app/middleware/auth.ts': mw, 'app/middleware/log.global.ts': mw })
    expect(w.middleware.map((m) => m.name).sort()).toEqual(['auth', 'log'])
    expect(w.middleware.find((m) => m.name === 'auth')!.file).toBe(join(d.root, 'app/middleware/auth.ts'))
  })

  it('does not merge the layers\' server pieces, and reports a layer\'s public/ as a problem', () => {
    const { d, w } = scans(
      { 'app/pages/index.vue': VUE, 'server/api/own.get.ts': 'export default () => 1' },
      { 'server/api/layer.get.ts': 'export default () => 1', 'server/plugins/p.ts': 'export default () => {}', 'public/favicon.ico': 'x' },
    )
    expect(w.handlers).toEqual(d.handlers)
    expect(w.serverPlugins).toEqual([])
    expect(w.problems.join('\n')).toContain('has a public/ folder')
    expect(w.problems.join('\n')).toContain('design "alpha"')
    expect(d.problems).toEqual([])
  })

  it('names a layer by its folder', () => {
    expect(layerName('/some/where/kit')).toBe('kit')
  })
})

describe('checkDesigns with a layer two designs share', () => {
  const OG = { 'app/components/OgImage/Card.satori.vue': VUE }
  const MW = { 'app/middleware/auth.ts': 'export default () => {}' }
  let shared = ''
  beforeAll(() => { shared = make({ 'app/pages/index.vue': VUE, ...OG, ...MW }) })
  const withShared = (id: string, files: Record<string, string> = {}) => withLayers(scanDesign(id, make({ 'app/pages/index.vue': VUE, ...files })), [scanDesign('shared', shared)])

  it('is no clash that two designs get one share-image component or named middleware from the layer', () => {
    expect(checkDesigns([withShared('one'), withShared('two')]).errors).toEqual([])
  })

  it('is a clash when two designs have different files of one name (the layer\'s and a design\'s own)', () => {
    const r = checkDesigns([withShared('one'), withShared('two', { ...OG, ...MW })])
    expect(r.errors.join('\n')).toContain('share-image component named Card.satori (one and two)')
    expect(r.errors.join('\n')).toContain('route middleware named auth (one and two)')
  })

  it('is a clash when two designs have different files of one name of their own', () => {
    const r = checkDesigns([withShared('one', OG), withShared('two', OG)])
    expect(r.errors.join('\n')).toContain('share-image component named Card.satori')
  })
})

describe('the generated code for several designs', () => {
  const runtime = '/pkg/designs/runtime'

  it('a guard for several designs checks that the work\'s design is one of them', () => {
    const code = guardCode(['one', 'two'], '/l/server/api/a.ts', 'handler', runtime)
    expect(code).toContain('if (!["one","two"].includes(enclosureDesignOf(event))) throw createError({ statusCode: 404')
    expect(code).toContain('import handler from "/l/server/api/a.ts"')
    expect(code).toContain('one, two')
    expect(guardCode(['one', 'two'], '/l/m.ts', 'middleware', runtime)).toContain('if (!["one","two"].includes(enclosureDesignOf(event))) return\n')
  })

  it('a guard for a list of one is the guard of that design', () => {
    const code = guardCode(['one'], '/l/a.ts', 'handler', runtime)
    expect(code).toBe(guardCode('one', '/l/a.ts', 'handler', runtime))
    expect(code).toContain('enclosureDesignOf(event) !== "one"')
  })

  it('a server plugin of several designs hands the list to designNitroApp', () => {
    const code = serverPluginCode(['one', 'two'], '/l/server/plugins/p.ts', runtime)
    expect(code).toContain('designNitroApp(nitroApp, ["one","two"], "/l/server/plugins/p.ts")')
    expect(serverPluginCode(['one'], '/l/p.ts', runtime)).toContain('designNitroApp(nitroApp, "one", "/l/p.ts")')
  })

  it('has no template literal (a "/" inside one breaks Nitro\'s auto-imports)', () => {
    expect(guardCode(['one', 'two'], '/l/a.ts', 'handler', runtime)).not.toContain('`')
    expect(serverPluginCode(['one', 'two'], '/l/p.ts', runtime)).not.toContain('`')
  })
})

describe('staticPagePaths', () => {
  it('lists static pages, as the site alone has them in its sitemap', () => {
    const root = make({ 'app/pages/index.vue': VUE, 'app/pages/kontakt.vue': VUE, 'app/pages/o-nas/tym.vue': VUE })
    expect(staticPagePaths(scanPages(join(root, 'app/pages'))).sort()).toEqual(['/', '/kontakt', '/o-nas/tym'])
  })

  it('leaves out dynamic pages and catch-alls', () => {
    const root = make({ 'app/pages/index.vue': VUE, 'app/pages/aktuality/[slug].vue': VUE, 'app/pages/[...slug].vue': VUE })
    expect(staticPagePaths(scanPages(join(root, 'app/pages')))).toEqual(['/'])
  })

  it('joins a child to its parent and leaves out pages that opt out', () => {
    const pages = [
      { path: '/sluzby', children: [{ path: '', children: [] }, { path: 'web', children: [] }, { path: 'skryta', meta: { sitemap: false } }] },
      { path: '/soukrome', meta: { robots: false } },
      { path: '/skryte', meta: { robots: 'noindex, nofollow' } },
    ]
    expect(staticPagePaths(pages).sort()).toEqual(['/sluzby', '/sluzby/web'])
  })
})

describe('stringLookupWarnings', () => {
  const block = { 'app/components/global/BlockHero.vue': VUE, 'app/components/global/BlockText.vue': VUE }

  it('warns about resolveComponent of a global component, with file and line', () => {
    const root = make({ ...block, 'app/pages/index.vue': "<script setup>\nconst a = 1\nconst c = resolveComponent('BlockHero')\n</script>" })
    const w = stringLookupWarnings({ id: 'alpha', root })
    expect(w).toHaveLength(1)
    expect(w[0]).toContain('app/pages/index.vue:3')
    expect(w[0]).toContain('resolveComponent(\'AlphaBlockHero\')')
  })

  it('warns about a literal and a put-together name in <component :is>', () => {
    const root = make({
      ...block,
      'app/pages/a.vue': `<template>\n<component :is="'BlockHero'" />\n</template>`,
      'app/pages/b.vue': `<template>\n<div />\n<component :is="'Block' + item.type" />\n</template>`,
      'app/pages/c.vue': '<template>\n<component :is="`Block${t}`" />\n</template>',
    })
    const w = stringLookupWarnings({ id: 'alpha', root })
    expect(w.some((x) => x.includes('app/pages/a.vue:2'))).toBe(true)
    expect(w.some((x) => x.includes('app/pages/b.vue:3'))).toBe(true)
    expect(w.some((x) => x.includes('app/pages/c.vue:2'))).toBe(true)
  })

  it('leaves alone an imported component, a name that is none of the globals and a design without globals', () => {
    const root = make({
      ...block,
      'app/pages/a.vue': `<template><component :is="Hero" /><component :is="'div'" /><component :is="'Other' + x" /></template>\n<script setup>\nimport Hero from '~/components/global/BlockHero.vue'\nconst c = resolveComponent('NuxtLink')\n</script>`,
    })
    expect(stringLookupWarnings({ id: 'alpha', root })).toEqual([])
    const none = make({ 'app/pages/a.vue': "<script setup>const c = resolveComponent('BlockHero')</script>" })
    expect(stringLookupWarnings({ id: 'alpha', root: none })).toEqual([])
  })

  it('is part of the warnings of checkDesigns, not of its errors', () => {
    const root = make({ ...block, 'app/pages/index.vue': "<script setup>const c = resolveComponent('BlockText')</script>" })
    const r = checkDesigns([scanDesign('alpha', root)])
    expect(r.errors).toEqual([])
    expect(r.warnings.some((x) => x.includes('app/pages/index.vue:1'))).toBe(true)
  })
})
