// tinyzoo's designs module (experimental): one build that carries several designs, each site
// drawn in its own. A design is a custom site's folder (or a design package made from it with
// `tinyzoo design pack`); the site directory says which site uses which design (a row's `model`
// is the design's id). See docs/enclosures-plan.md.
//
//   modules: ['tinyzoo/designs'],
//   tinyzooDesigns: {
//     host: { id: 'clients' },
//     designs: [{ id: 'alpha', root: 'designs/alpha', css: ['~/assets/css/main.css'], head: {…}, site: {…}, public: {…} }],
//   },
//
// Inside a design's folder everything keeps the meaning it has in the site's own build: its
// component, helper and server-helper names are its own, `~` is its app/ folder, its pages are
// the site's addresses, its layouts, app.vue, error.vue, app.config, plugins, route middleware,
// stylesheets and public files are used for its sites only, and its server middleware, Nitro
// plugins and handlers act for its sites only. What cannot be carried stops the build with the
// file and the reason (designs/scan.ts).
//
// It runs in multi-tenant mode: the design of a request is its site's content model.
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { addComponentsDir, addPlugin, addServerHandler, addServerPlugin, addTemplate, addTypeTemplate, addBuildPlugin, defineNuxtModule, hasNuxtModule, useLogger } from '@nuxt/kit'
import type { NuxtPage } from 'nuxt/schema'
import MagicString from 'magic-string'
import { createUnimport, scanDirExports, type Unimport } from 'unimport'
import { createJiti } from 'jiti'
import { staticPagePaths, checkDesigns, customPrefixProblems, exportedTypeNames, guardCode, pascalId, rewriteAliases, rewriteComponents, scanDesign, serverPluginCode, filesUnder, withLayers, type DesignPage, type DesignScan } from './scan'
import { CUSTOM_PREFIX } from '../src/model-doc'
import { prepareStaticImages, STATIC_IMAGES_BASE, staticImageFiles } from '../src/staticImages'
import { ASSET_OWNERS, assetOwners, leakProblems, listFiles, mergeRefs, scanRefs } from './assets'
import { designFaceFamilies, fontFaceProblems, fontsPerDesign, releaseDesignFonts, type DesignFontOptions } from './fonts'
import { designOver } from './runtime/merge'
import { designsOnlyNitroPluginCode, designsOnlyPluginCode, packageOfFile, scopedPackages } from './modules'
import { guardOgFontReader, showShareImagesToOgImage } from './og-image'

export { mergeFontOptions } from './fonts'

export interface DesignEntry {
  /** The design's id: the name of its content model, and what a site's row names. */
  id: string
  /** Its folder (a site's root folder: app/, server/, public/, cms.config.ts), relative to the app's root. */
  root: string
  /** Its stylesheets, as the site's nuxt.config.ts lists them (`~/assets/css/main.css`), or absolute paths (a stylesheet several designs share is one file for all of them). Default: app/assets/css/main.css when it exists. */
  css?: string[]
  /**
   * Stylesheets the design links itself, by name (the template kit: one per look): each is a file
   * of its own, linked by nobody else; the design's code reads their addresses from its chunk
   * (`designStylesheets()` of `tinyzoo/designs/state`).
   */
  stylesheets?: Record<string, string>
  /** The folders it extends (its nuxt.config's `extends` but tinyzoo's layer), nearest first, relative to the app's root or absolute. */
  layers?: string[]
  /** What the site's nuxt.config.ts sets in `app.head` (the language, icons, meta). */
  head?: Record<string, unknown>
  /**
   * The design's own `fonts` options (as its nuxt.config.ts sets them), or only the names of its
   * families: they are drawn from the design's stylesheets, not every page's, and with the options
   * given here each design's stylesheets get the faces the design declares (designs/fonts.ts).
   */
  fonts?: DesignFontOptions
  /** What the site's nuxt.config.ts sets in `site` (nuxt-site-config). The address is the site's own, from the directory. */
  site?: Record<string, unknown>
  /** The site's `runtimeConfig.public` defaults; a site's row can set its own (`public`). */
  public?: Record<string, unknown>
  /** What the site's nuxt.config.ts sets in `robots.disallow`: robots.txt is made per request, so a site gets its own list. */
  robotsDisallow?: string[]
  /** The site's default colour mode (`colorMode.preference` of its nuxt.config.ts), when it has one. */
  colorMode?: { preference?: string }
  /**
   * The Nuxt modules the design's own build lists. The page output of some modules (the SEO module's
   * structured data and tags: designs/modules.ts) reaches only the sites of designs that list them.
   * Without it the design is taken to have every module of the build.
   */
  modules?: string[]
}

export interface DesignsOptions {
  designs?: DesignEntry[]
  /** The enclosure this build is: its id in the host list, and the build's (for the site's status). */
  host?: { id: string; build?: string }
}

const moduleDir = dirname(fileURLToPath(import.meta.url))
const runtime = join(moduleDir, 'runtime')
const CSS_ID = 'virtual:tz-design-css:'
const SEP = '__tzd__'
const HELPER_DIRS = ['app/composables', 'app/utils']
const HELPER_FILES = ['*.{ts,js,mjs,mts}', '*/index.{ts,js,mjs,mts}']

interface Design { entry: DesignEntry; scan: DesignScan; css: string[]; stylesheets: Record<string, string>; appConfig: Record<string, unknown>; publicFiles: string[] }

/** Where the names inside a file come from: a design's folder or a layer's (designs/module.ts). */
interface Scope { key: string; root: string; components: Map<string, string>; helperDirs: string[]; serverUtilDirs: string[] }

/** A design's app.config.ts over its layers' (each read as data). */
async function appConfigOf(files: (string | undefined)[], id: string): Promise<Record<string, unknown>> {
  let out: Record<string, unknown> = {}
  for (const file of [...files].reverse()) out = designOver(await readAppConfig(file, id), out)
  return out
}

/** The names of the content types of a design's cms.config.ts (read as tinyzoo reads an app's). */
async function typeNamesOf(file: string): Promise<string[]> {
  const jiti = createJiti(file, { interopDefault: true, moduleCache: false, fsCache: false })
  return exportedTypeNames(await jiti.import<Record<string, unknown>>(file))
}

/** A design's app.config.ts, read as plain data (it is laid over the shared one for the design's pages, in the browser and on the server). */
async function readAppConfig(file: string | undefined, id: string): Promise<Record<string, unknown>> {
  if (!file) return {}
  const g = globalThis as Record<string, unknown>
  const had = g.defineAppConfig
  g.defineAppConfig = (c: unknown) => c
  try {
    const jiti = createJiti(file, { interopDefault: true, moduleCache: false, fsCache: false })
    const config = await jiti.import<Record<string, unknown>>(file, { default: true })
    const text = JSON.stringify(config, (_k, v) => {
      if (typeof v === 'function') throw new Error('a function')
      return v
    })
    return JSON.parse(text ?? '{}')
  }
  catch (err: any) {
    throw new Error(`[tinyzoo] design "${id}": app/app.config.ts must be plain data in an enclosure (it is laid over the shared one per site): ${err?.message ?? err}`, { cause: err })
  }
  finally {
    if (had === undefined) delete g.defineAppConfig
    else g.defineAppConfig = had
  }
}

/** The design's routes, under `/_d/<id>`, named `<id>__tzd__<name>`: the router of a request keeps only its design's, without the prefix. */
function prefixedPages(id: string, pages: DesignPage[], top = true): NuxtPage[] {
  return pages.map((p) => ({
    ...(p.name ? { name: `${id}${SEP}${p.name}` } : {}),
    path: top ? `/_d/${id}${p.path === '/' ? '' : p.path}` : p.path,
    file: p.file,
    children: prefixedPages(id, p.children, false),
  }))
}

/** The design's own pages out of Nuxt's list (they are registered under `/_d/<id>`), as the site's own build has them: the prefix is gone from paths and names. */
function unprefixedPages(id: string, pages: NuxtPage[], top = true): NuxtPage[] {
  const prefix = `/_d/${id}`
  return pages
    .filter((p) => !top || p.path === prefix || p.path.startsWith(`${prefix}/`))
    .map((p) => ({
      ...p,
      ...(typeof p.name === 'string' && p.name.startsWith(`${id}${SEP}`) ? { name: p.name.slice(id.length + SEP.length) } : {}),
      path: top ? (p.path.slice(prefix.length) || '/') : p.path,
      ...(p.children ? { children: unprefixedPages(id, p.children, false) } : {}),
    }))
}

export default defineNuxtModule<DesignsOptions>({
  meta: { name: 'tinyzoo-designs', configKey: 'tinyzooDesigns' },
  defaults: {},
  async setup(options, nuxt) {
    const logger = useLogger('tinyzoo')
    if (!options.designs?.length) return
    // The designs' pages live under /_d/<id>: they are the router's business, not addresses of a site,
    // so the sitemap must not list them (the index page of a design would show up as /_d/<id>).
    const sm = (nuxt.options as { sitemap?: unknown }).sitemap
    if (sm !== false) {
      const own = (sm ?? {}) as { exclude?: string[] }
      ;(nuxt.options as { sitemap?: unknown }).sitemap = { ...own, exclude: [...(own.exclude ?? []), '/_d/**'] }
    }
    releaseDesignFonts(nuxt, options.designs.map((e) => e.fonts))
    const rootOf = (e: DesignEntry) => resolve(nuxt.options.rootDir, e.root)

    // ── the layers the designs extend: each read once, its files shared by the designs that extend it ──
    const layerScans = new Map<string, DesignScan>()
    const layerOf = (dir: string) => {
      const root = resolve(nuxt.options.rootDir, dir)
      let scan = layerScans.get(root)
      if (!scan) {
        scan = scanDesign(`layer ${relative(nuxt.options.rootDir, root) || root}`, root)
        layerScans.set(root, scan)
      }
      return scan
    }

    // ── what the designs are, and whether they can be built together ──
    const designs: Design[] = []
    for (const entry of options.designs) {
      const layers = (entry.layers ?? []).map(layerOf)
      const scan = withLayers(scanDesign(entry.id, rootOf(entry)), layers)
      const app = join(scan.root, 'app')
      const path = (c: string) => (isAbsolute(c) ? c : resolve(c.startsWith('~~/') || c.startsWith('@@/') ? scan.root : app, c.replace(/^(~~|@@|~|@)\//, '')))
      const css = (entry.css ?? (existsSync(join(app, 'assets/css/main.css')) ? ['~/assets/css/main.css'] : [])).map(path)
      const stylesheets = Object.fromEntries(Object.entries(entry.stylesheets ?? {}).map(([name, c]) => [name, path(c)]))
      for (const c of [...css, ...Object.values(stylesheets)]) if (!existsSync(c)) scan.problems.push(`design "${entry.id}": its stylesheet ${c} does not exist`)
      // A design keeps the prefix of a site's own types free (tinyzoo's CUSTOM_PREFIX).
      const config = join(scan.root, 'cms.config.ts')
      if (existsSync(config)) scan.problems.push(...customPrefixProblems(entry.id, await typeNamesOf(config), CUSTOM_PREFIX))
      const appConfig = await appConfigOf([scan.appConfig, ...layers.map((l) => l.appConfig)], entry.id)
      designs.push({ entry, scan, css, stylesheets, appConfig, publicFiles: scan.publicDir ? filesUnder(scan.publicDir, () => true) : [] })
    }
    // nuxt-og-image reads a share image's typefaces (and inlines its classes and pictures) only in the
    // OgImage folders it registered itself: it is shown the designs' folders while it looks (og-image.ts).
    // Here, not at modules:done: its hook for the components folders must come after this one.
    showShareImagesToOgImage(nuxt, designs.map((d) => join(d.scan.root, 'app/components')).filter((dir) => existsSync(join(dir, 'OgImage'))))
    // The pictures of each design's public/ get the smaller copies a site built alone gets
    // (src/staticImages.ts), filed under the design's own cache folder and carried with its public
    // files (`_tz/img/…`), so only its sites are served them. The design's pages pick them by the
    // design's id (app/image/provider.ts). Not in development: the design's own folder is served as it is.
    const imagesOf = (d: Design) => resolve(nuxt.options.rootDir, 'node_modules/.cache/tinyzoo/images-designs', d.scan.id)
    nuxt.hook('modules:done', async () => {
      const o = nuxt.options as { image?: { provider?: string }; cms?: { images?: { static?: boolean } } }
      if (nuxt.options.dev || o.cms?.images?.static === false || !hasNuxtModule('@nuxt/image', nuxt) || o.image?.provider !== 'tinyzoo') return
      const manifests: Record<string, Awaited<ReturnType<typeof prepareStaticImages>>> = {}
      for (const d of designs) {
        if (!d.scan.publicDir) continue
        mkdirSync(imagesOf(d), { recursive: true })
        const manifest = await prepareStaticImages(d.scan.publicDir, imagesOf(d), (m) => logger.info(`design ${d.scan.id}: ${m}`))
        if (!Object.keys(manifest).length) continue
        manifests[d.scan.id] = manifest
        d.publicFiles.push(...staticImageFiles(manifest).map((f) => `${STATIC_IMAGES_BASE.slice(1)}/${f}`))
      }
      ;(nuxt as { _tzDesignImages?: unknown })._tzDesignImages = manifests
    })
    const layerProblems = [...layerScans.values()].flatMap((l) => l.problems)
    const { errors, warnings } = checkDesigns(designs.map((d) => d.scan))
    for (const w of warnings) logger.warn(w)
    if (errors.length || layerProblems.length) throw new Error(`[tinyzoo] the designs cannot be built together:\n  ${[...layerProblems, ...errors].join('\n  ')}`)
    const inFolder = (file: string, root: string) => file.startsWith(`${root}/`) && !/[\\/](node_modules|\.nuxt|\.output)[\\/]/.test(file.slice(root.length))
    const byRoot = (file: string) => designs.find((d) => inFolder(file, d.scan.root))
    // The designs that extend each layer (its server pieces are carried once, for them).
    const extending = new Map([...layerScans.keys()].map((root) => [root, designs.filter((d) => d.scan.layers?.includes(root)).map((d) => d.scan.id)]))
    // Where the names inside a file come from: the design's own folder (its names, then its layers'), or a layer's (its own).
    const scopes: Scope[] = [
      ...designs.map((d) => ({
        key: d.scan.id,
        root: d.scan.root,
        components: new Map(d.scan.components.filter((c) => c.kind !== 'og').map((c) => [c.name, c.file])),
        helperDirs: [d.scan.root, ...(d.scan.layers ?? [])].flatMap((r) => HELPER_DIRS.map((dir) => join(r, dir))),
        serverUtilDirs: [d.scan.root, ...(d.scan.layers ?? [])].map((r) => join(r, 'server', 'utils')),
      })),
      ...[...layerScans.values()].map((l) => ({
        key: `layer:${l.root}`,
        root: l.root,
        components: new Map(l.components.filter((c) => c.kind !== 'og').map((c) => [c.name, c.file])),
        helperDirs: HELPER_DIRS.map((dir) => join(l.root, dir)),
        serverUtilDirs: [join(l.root, 'server', 'utils')],
      })),
    ]
    const scopeOf = (file: string) => scopes.find((s) => inFolder(file, s.root))

    // ── each design's stylesheets get the typefaces it declares (designs/fonts.ts) ──
    // A stylesheet's designs: those that list it (one several share), the one whose folder it is in,
    // those that extend the layer it is in; none for the app's own and tinyzoo's.
    const listedBy = new Map<string, string[]>()
    for (const d of designs) for (const file of [...d.css, ...Object.values(d.stylesheets)]) listedBy.set(file, [...(listedBy.get(file) ?? []), d.scan.id])
    fontsPerDesign(nuxt, Object.fromEntries(designs.map((d) => [d.scan.id, d.entry.fonts])), (file) => {
      const listed = listedBy.get(file)
      if (listed) return listed
      const d = byRoot(file)
      if (d) return [d.scan.id]
      const layer = [...layerScans.keys()].find((root) => inFolder(file, root))
      return layer ? extending.get(layer) ?? [] : []
    })

    // ── what is built of a design's client part, filled in once the browser's build is done ──
    // (the design's chunk, the files only it needs, what every page loads: see the manifest hook below)
    const built: { chunk: Record<string, { file: string; preload: string[] }>; refs: Record<string, string[]>; roots: Record<string, string[]>; shared: string[] } = { chunk: {}, refs: {}, roots: {}, shared: [] }
    let cssNames: Map<string, string> = new Map()

    // ── the design's client part is ONE chunk the shared entry knows nothing about ──
    // Its routes (the site's own addresses and names), layouts, app plugins, route middleware, global
    // components, app.vue, error.vue, app.config, head and stylesheets. The server puts the address of
    // the request's design's chunk in the page; app/load.ts imports it before the router is made.
    // The shared entry holds no design's id, name, route or code (a visitor of one site must not learn
    // which others share the app); the server's bundle, which no visitor reads, holds them all.
    for (const d of designs) {
      const s = d.scan
      const q = (file: string) => JSON.stringify(file)
      addTemplate({
        filename: `tz-enclosure/design-${s.id}.mjs`,
        getContents: () => [
          `import css, { named as stylesheets } from ${q(`${CSS_ID}${s.id}`)}`,
          "import { defineAsyncComponent } from 'vue'",
          `import routes from ${q(`#build/tz-enclosure/routes-${s.id}.mjs`)}`,
          ...s.plugins.map((p, i) => `import plugin${i} from ${q(p.file)}`),
          ...s.middleware.map((m, i) => `import middleware${i} from ${q(m.file)}`),
          ...(s.routerOptions ? [`import routerOptions from ${q(s.routerOptions)}`] : []),
          'export default {',
          `  id: ${q(s.id)},`,
          `  prefix: ${q(pascalId(s.id))},`,
          `  appConfig: ${JSON.stringify(d.appConfig)},`,
          `  head: ${JSON.stringify(d.entry.head ?? {})},`,
          '  css,',
          '  stylesheets,',
          `  app: ${s.app ? `() => import(${q(s.app)})` : 'null'},`,
          `  error: ${s.error ? `() => import(${q(s.error)})` : 'null'},`,
          // The design's global components (the blocks `<CmsBlocks>` finds by name): registered by the
          // design's plugin step for its own pages.
          '  components: {',
          ...s.components.filter((c) => c.kind === 'block').map((c) => `    ${q(`${pascalId(s.id)}${c.name}`)}: defineAsyncComponent(() => import(${q(c.file)})),`),
          '  },',
          // Layouts as `<id>--<name>` (one process holds several designs), loaded as Nuxt loads its own.
          '  layouts: {',
          ...Object.entries(s.layouts).map(([name, file]) => `    ${q(`${s.id}--${name}`)}: defineAsyncComponent(() => import(${q(file)}).then((r) => r.default || r)),`),
          '  },',
          `  layoutNames: ${JSON.stringify(Object.keys(s.layouts))},`,
          '  routes,',
          `  routerOptions: ${s.routerOptions ? 'routerOptions' : 'null'},`,
          `  plugins: [${s.plugins.map((p, i) => `{ plugin: plugin${i}, mode: ${q(p.mode ?? 'all')}, enforce: plugin${i}.enforce }`).join(', ')}],`,
          '  middleware: {',
          `    global: [${s.middleware.map((m, i) => (m.global ? `middleware${i}` : '')).filter(Boolean).join(', ')}],`,
          `    named: { ${s.middleware.map((m, i) => (m.global ? '' : `${q(m.name)}: middleware${i}`)).filter(Boolean).join(', ')} },`,
          '  },',
          '}',
          '',
        ].join('\n'),
      })
    }
    // A design's routes: Nuxt's own `routes.mjs` template, made from the design's pages alone and
    // without the prefix the pages are registered under (names and paths are the site's own).
    let nuxtRoutes: { getContents: (data: any) => Promise<string> | string } | undefined
    nuxt.hook('app:templates', (app) => {
      const i = app.templates.findIndex((t: any) => t.filename === 'routes.mjs')
      if (i < 0) return
      const original = app.templates[i] as any
      nuxtRoutes = original
      // The shared routes: no design's pages (the admin's and tinyzoo's own, and the app's).
      app.templates[i] = { ...original, getContents: (data: any) => original.getContents({ ...data, app: { ...data.app, pages: (data.app.pages ?? []).filter((p: NuxtPage) => !p.path.startsWith('/_d/')) } }) }
    })
    for (const d of designs) {
      addTemplate({
        filename: `tz-enclosure/routes-${d.scan.id}.mjs`,
        getContents: (data: any) => {
          if (!nuxtRoutes) throw new Error('[tinyzoo] Nuxt\'s pages module has not made its routes template')
          return nuxtRoutes.getContents({ ...data, app: { ...data.app, pages: unprefixedPages(d.scan.id, data.app.pages ?? []) } })
        },
      })
    }
    // The registry of designs is for the server's bundle (which holds every design) and `nuxt dev`; the
    // browser's production build gets none: it fetches the one chunk the server names.
    const REGISTRY = '\0virtual:tz-enclosure/registry'
    nuxt.options.alias['#tz-enclosure/designs'] = 'virtual:tz-enclosure/registry'
    addBuildPlugin({
      vite: () => ({
        name: 'tinyzoo:design-registry',
        enforce: 'pre',
        resolveId(id: string) {
          if (id === 'virtual:tz-enclosure/registry') return REGISTRY
        },
        load(id: string) {
          if (id !== REGISTRY) return
          if ((this as any).environment?.name === 'client' && !nuxt.options.dev) return 'export const registry = {}\n'
          return [
            'export const registry = {',
            ...designs.map((d) => `  ${JSON.stringify(d.scan.id)}: () => import(${JSON.stringify(`#build/tz-enclosure/design-${d.scan.id}.mjs`)}).then((m) => m.default),`),
            '}',
            '',
          ].join('\n')
        },
      }),
    })
    // In the browser's production build each design's file is an entry of its own: a file of its own whose
    // name the manifest knows, which nothing in the shared entry imports (the entry is told by the server).
    addBuildPlugin({
      vite: () => ({
        name: 'tinyzoo:design-chunks',
        async buildStart() {
          if (nuxt.options.dev || (this as any).environment?.name !== 'client') return
          for (const d of designs) {
            const resolved = await this.resolve(`#build/tz-enclosure/design-${d.scan.id}.mjs`)
            if (!resolved) throw new Error(`[tinyzoo] design "${d.scan.id}": its client chunk could not be resolved`)
            this.emitFile({ type: 'chunk', id: resolved.id, name: `design-${designs.indexOf(d)}`, preserveSignature: 'strict' })
          }
        },
      }),
    })
    addTypeTemplate({
      filename: 'types/tz-enclosure.d.ts',
      getContents: () => [
        "declare module '#tz-enclosure/designs' {",
        `  import type { EnclosureDesign } from ${JSON.stringify(join(runtime, 'app/state'))}`,
        '  export const registry: Record<string, () => Promise<EnclosureDesign>>',
        '}',
        "declare module '#tz-enclosure/modules' {",
        '  export const scoped: Record<string, string[]>',
        '}',
        "declare module '#tz-enclosure/server' {",
        '  export const designs: Record<string, { public: Record<string, unknown>; robotsDisallow: string[]; sitemapPaths: string[]; colorMode?: { preference?: string }; site: Record<string, unknown>; appConfig: Record<string, unknown>; publicFiles: string[]; publicDir: string; chunk: { file: string; preload: string[] } | null; css: string[] }>',
        '  export const host: { id: string; build?: string }',
        '}',
        'export {}',
        '',
      ].join('\n'),
    }, { nuxt: true, nitro: true })
    // The page's design is loaded by these (the plugin before the others, and the three slots that run
    // the design's own app plugins where Nuxt's `enforce` puts them).
    addPlugin({ src: join(runtime, 'app/plugin.ts') })
    addPlugin({ src: join(runtime, 'app/plugin-pre.ts') })
    addPlugin({ src: join(runtime, 'app/plugin-main.ts') })
    addPlugin({ src: join(runtime, 'app/plugin-post.ts') })
    nuxt.hook('app:resolve', (app) => {
      app.mainComponent = join(runtime, 'app/app.vue')
      app.errorComponent = join(runtime, 'app/error.vue')
    })

    // ── pages: every design's registered under its own prefix (Nuxt's page scan finds their macros and
    // meta); the shared `routes.mjs` has none of them, each design's chunk has its own ──
    nuxt.hook('pages:extend', (pages) => {
      for (const d of designs) pages.push(...prefixedPages(d.scan.id, d.scan.pages))
    })
    // The static addresses of each design's pages: alone, @nuxtjs/sitemap lists the app's own pages
    // (`nuxt:pages`); here the app's page list holds the designs' pages under /_d/<id> (not listed), so
    // each request's sitemap gets its design's, as the site's own build has them (runtime/server/plugin.ts).
    // Read once Nuxt has the pages' `definePageMeta` (a page with `sitemap: false` is left out).
    const sitemapPaths: Record<string, string[]> = {}
    nuxt.hook('pages:resolved', (pages) => {
      for (const d of designs) sitemapPaths[d.scan.id] = staticPagePaths(unprefixedPages(d.scan.id, pages))
    })
    const nuxtRouterOptions = join(dirname(createRequire(join(nuxt.options.rootDir, 'package.json')).resolve('nuxt/package.json')), 'dist/pages/runtime/router.options.js')
    const routerOptions = addTemplate({
      filename: 'tz-enclosure/router.options.mjs',
      write: true,
      getContents: () => [
        `import { designRouterOptions, loadDesign } from ${JSON.stringify(join(runtime, 'app/load'))}`,
        `import nuxtDefault from ${JSON.stringify(nuxtRouterOptions)}`,
        'const copy = (routes) => routes.map((r) => ({ ...r, ...(r.children ? { children: copy(r.children) } : {}) }))',
        'export default {',
        // The design is loaded here, before the router is made: its routes come from its own chunk.
        '  async routes(shared) {',
        '    const design = await loadDesign()',
        '    if (!design) return shared',
        '    let mine = copy(design.routes)',
        '    if (design.routerOptions?.routes) mine = design.routerOptions.routes(mine) ?? mine',
        '    return [...mine, ...shared]',
        '  },',
        '  scrollBehavior(to, from, saved) {',
        '    const o = designRouterOptions()',
        '    return (o?.scrollBehavior ?? nuxtDefault.scrollBehavior).call(this, to, from, saved)',
        '  },',
        '}',
        '',
      ].join('\n'),
    })
    nuxt.hook('pages:routerOptions', ({ files }) => {
      files.push({ path: routerOptions.dst, optional: true })
    })

    // ── components: a design's blocks are found by name, with the design in front; they are registered
    // by the design's own chunk (see the design template above), not as Nuxt's global components,
    // which would put every design's names in the shared entry. Share images for nuxt-og-image: ──
    // Share images: registered the way nuxt-og-image registers a layer's components/OgImage (it finds
    // them by folder name), once the modules are known (it may be installed after this module).
    nuxt.hook('modules:done', () => {
      if (!hasNuxtModule('nuxt-og-image')) return
      for (const d of designs) {
        const ogDir = join(d.scan.root, 'app/components/OgImage')
        if (existsSync(ogDir)) addComponentsDir({ path: ogDir, island: true })
      }
    })

    // ── the names inside a design's files are its own (then its layers'), inside a layer's files the layer's ──
    let nuxtImports: Unimport | undefined
    nuxt.hook('imports:context', (ctx) => { nuxtImports = ctx })
    const scanHelpers = (scope: Scope) => scanDirExports(scope.helperDirs, { filePatterns: HELPER_FILES })
    const own = new Map(await Promise.all(scopes.map(async (scope) => [scope.key, await scanHelpers(scope)] as const)))
    const contexts = new Map<string, Promise<Unimport>>()
    const contextOf = (scope: Scope) => {
      let ctx = contexts.get(scope.key)
      if (!ctx) {
        ctx = (async () => {
          // (scanned nearest folder first: a name the design has wins over its layer's)
          const seen = new Set<string>()
          const mine = own.get(scope.key)!.filter((i) => { const n = i.as ?? i.name; if (seen.has(n)) return false; seen.add(n); return true })
          if (!nuxtImports) throw new Error('[tinyzoo] Nuxt\'s auto-imports are not known yet; the designs\' helpers cannot be scoped')
          const shared = (await nuxtImports.getImports()).filter((i) => !seen.has(i.as ?? i.name))
          return createUnimport({ imports: [...shared, ...mine], addons: { vueTemplate: true } })
        })()
        contexts.set(scope.key, ctx)
      }
      return ctx
    }
    nuxt.hook('builder:watch', async (_event, path) => {
      const file = resolve(nuxt.options.srcDir, path)
      for (const scope of scopes) {
        if (scope.helperDirs.some((dir) => file.startsWith(`${dir}/`))) own.set(scope.key, await scanHelpers(scope))
      }
      contexts.clear()
    })
    addBuildPlugin({
      vite: () => ({
        name: 'tinyzoo:design-scope',
        // After Vue has compiled the file, before Nuxt's own component and import passes.
        enforce: 'post',
        async transform(code: string, id: string) {
          const file = id.replace(/\?.*$/, '')
          if (!/\.(vue|[cm]?[jt]s)$/.test(file) || /[?&]type=style/.test(id)) return
          const scope = scopeOf(file)
          if (!scope || file.startsWith(`${scope.root}/server/`)) return
          const s = new MagicString(code)
          const renamed = rewriteComponents(s, code, scope.components)
          const aliased = rewriteAliases(s, code, scope.root)
          const changed = renamed || aliased
          const result = await (await contextOf(scope)).injectImports(changed ? s.toString() : code, id)
          if (!changed && !result.s.hasChanged()) return
          return { code: result.s.toString(), map: result.s.generateMap({ hires: true, source: id }) }
        },
      }),
    }, { prepend: true })

    // A design's file that imports one of its public files by address (`<img src="/brand/logo.svg">`
    // becomes an import): the address itself, as Vite gives it for the app's own public/.
    const PUBLIC_ID = '\0tz-design-public:'
    addBuildPlugin({
      vite: () => ({
        name: 'tinyzoo:design-public',
        enforce: 'pre',
        resolveId(id: string, importer?: string) {
          if (!id.startsWith('/') || !importer) return
          const d = byRoot(importer.replace(/\?.*$/, ''))
          const path = id.replace(/[?#].*$/, '')
          if (!d?.scan.publicDir || !d.publicFiles.includes(path.slice(1))) return
          return `${PUBLIC_ID}${path}`
        },
        load(id: string) {
          if (id.startsWith(PUBLIC_ID)) return `export default ${JSON.stringify(id.slice(PUBLIC_ID.length))}`
        },
      }),
    })

    // A page tells the browser to fetch, when idle, every chunk it might load later (Nuxt's prefetch
    // hints: the entry's and every loaded chunk's dynamic imports). In an enclosure that would be every
    // design's chunks and stylesheets, and a visitor could read which other sites share the app.
    // A design's own chunks are those the designs' files are, and everything that only they reach
    // (the chunks they share among themselves, their stylesheets, the libraries only they load);
    // those are loaded when the design's pages need them, never prefetched. What the app's own entry
    // can reach without going through a design stays as Nuxt has it.
    //
    // The same hook records which files belong to which design (see ./assets.ts), the address of each
    // design's chunk (the server names it in the page) and takes the design's chunk out of the entries
    // (it is loaded by the page that needs it, never linked from every page).
    const rootRel = (d: Design) => `${relative(nuxt.options.rootDir, d.scan.root)}/`
    nuxt.hook('build:manifest', (manifest) => {
      const decode = (v: string) => { try { return decodeURIComponent(v) } catch { return v } }
      const designOf = (key: string, item: { src?: string }): Design | undefined => {
        const src = decode(`${key} ${item.src ?? ''}`)
        const own = designs.find((d) => src.includes(`tz-enclosure/design-${d.scan.id}.mjs`) || src.includes(`tz-design-css:${d.scan.id}`))
        return own ?? designs.find((d) => src.includes(rootRel(d)) || src.includes(`${d.scan.root}/`))
      }
      const entries = Object.entries(manifest)
      const chunks = new Map<string, string>()
      for (const [key, item] of entries) {
        const d = designOf(key, item)
        if (d && decode(key + (item.src ?? '')).includes(`tz-enclosure/design-${d.scan.id}.mjs`) && item.file) chunks.set(d.scan.id, key)
      }
      for (const d of designs) {
        if (!chunks.has(d.scan.id)) throw new Error(`[tinyzoo] design "${d.scan.id}": the browser's build has no chunk for it`)
      }
      for (const key of chunks.values()) manifest[key]!.isEntry = false

      const shared = new Set<string>()
      const walk = (key: string) => {
        const item = manifest[key]
        if (!item || shared.has(key) || designOf(key, item)) return
        shared.add(key)
        for (const k of [...(item.imports ?? []), ...(item.dynamicImports ?? []), ...(item.css ?? [])]) walk(k)
      }
      for (const [key, item] of Object.entries(manifest)) if (item.isEntry) walk(key)
      const sharedFiles = new Set([...shared].map((k) => manifest[k]!.file))
      for (const [key, item] of Object.entries(manifest)) {
        if (shared.has(key) || sharedFiles.has(item.file)) continue
        item.prefetch = false
        item.preload = false
      }

      // Which file names which (public paths: the files are under the build's assets folder).
      const dir = nuxt.options.app.buildAssetsDir.replace(/^\/+|\/+$/g, '')
      const pub = (file: string) => `${dir}/${file}`
      const fileOf = (key: string) => manifest[key]?.file
      const refs: Record<string, string[]> = {}
      const roots: Record<string, string[]> = {}
      const sharedRoots: string[] = []
      for (const [key, item] of Object.entries(manifest)) {
        if (!item.file) continue
        const files = [...(item.imports ?? []), ...(item.dynamicImports ?? [])].map(fileOf).filter(Boolean) as string[]
        refs[pub(item.file)] = [...new Set([...files, ...(item.css ?? []), ...((item as { assets?: string[] }).assets ?? [])].map(pub))]
        const d = designOf(key, item)
        if (d) (roots[d.scan.id] ??= []).push(pub(item.file), ...(item.css ?? []).map(pub), ...((item as { assets?: string[] }).assets ?? []).map(pub))
        else if (item.isEntry) sharedRoots.push(pub(item.file), ...(item.css ?? []).map(pub), ...((item as { assets?: string[] }).assets ?? []).map(pub))
      }
      // What the browser loads with a design's chunk before it can run: the chunks it imports, and what those import.
      const chunk: typeof built.chunk = {}
      for (const [id, key] of chunks) {
        const seen = new Set<string>()
        const stack = [...(manifest[key]!.imports ?? [])]
        while (stack.length) {
          const k = stack.pop()!
          if (seen.has(k) || !manifest[k]) continue
          seen.add(k)
          stack.push(...(manifest[k]!.imports ?? []))
        }
        const already = new Set<string>()
        const first = [...Object.entries(manifest)].filter(([, it]) => it.isEntry && !designOf('', it)).flatMap(([k]) => [k])
        const todo = [...first]
        while (todo.length) {
          const k = todo.pop()!
          if (already.has(k) || !manifest[k]) continue
          already.add(k)
          todo.push(...(manifest[k]!.imports ?? []))
        }
        chunk[id] = { file: manifest[key]!.file, preload: [...seen].filter((k) => !already.has(k)).map(fileOf).filter(Boolean) as string[] }
      }
      built.chunk = chunk
      built.refs = refs
      built.roots = roots
      built.shared = sharedRoots
    })

    // ── a stylesheet file per design, linked on its pages only ──
    cssNames = cssPlugin(designs, nuxt)

    // ── modules only some designs list: what they add to every page reaches those designs' sites only ──
    const scoped = scopedPackages(designs.map((d) => ({ id: d.scan.id, ...(d.entry.modules ? { modules: d.entry.modules } : {}) })))
    // Which designs have which: the server's bundle (and `nuxt dev`) only, as the registry of designs.
    const MODULES = '\0virtual:tz-enclosure/modules'
    nuxt.options.alias['#tz-enclosure/modules'] = 'virtual:tz-enclosure/modules'
    addBuildPlugin({
      vite: () => ({
        name: 'tinyzoo:design-modules-table',
        enforce: 'pre',
        resolveId(id: string) {
          if (id === 'virtual:tz-enclosure/modules') return MODULES
        },
        load(id: string) {
          if (id !== MODULES) return
          if ((this as any).environment?.name === 'client' && !nuxt.options.dev) return 'export const scoped = {}\n'
          return `export const scoped = ${JSON.stringify(Object.fromEntries(scoped))}\n`
        },
      }),
    })
    if (scoped.size) {
      const idsOfFile = (file: string) => { const pkg = packageOfFile(file); return pkg ? scoped.get(pkg) : undefined }
      const pluginFiles = new Map<string, string>()
      nuxt.hook('app:resolve', (app) => {
        for (const p of app.plugins) {
          const pkg = idsOfFile(p.src) && packageOfFile(p.src)
          if (pkg) pluginFiles.set(p.src.replace(/\?.*$/, ''), pkg)
        }
      })
      addBuildPlugin({
        vite: () => ({
          name: 'tinyzoo:design-modules',
          // After Nuxt's own pass over plugins (it reads their metadata from the plain `export default`).
          enforce: 'post',
          transform(code: string, id: string) {
            const file = id.replace(/\?.*$/, '')
            const pkg = pluginFiles.get(file)
            if (!pkg) return
            return { code: designsOnlyPluginCode(code, pkg, runtime, file), map: null }
          },
        }),
      })
      nuxt.hook('nitro:config', (nitro) => {
        nitro.virtual ||= {}
        const virtual = nitro.virtual
        nitro.plugins = (nitro.plugins ?? []).map((file, i) => {
          const ids = idsOfFile(file)
          if (!ids) return file
          const name = `#tz-enclosure/module-plugin-${i}`
          virtual[name] = () => designsOnlyNitroPluginCode(file, ids, runtime)
          return name
        })
        nitro.handlers = (nitro.handlers ?? []).map((h, i) => {
          const ids = typeof h.handler === 'string' ? idsOfFile(h.handler) : undefined
          if (!ids) return h
          const name = `#tz-enclosure/module-handler-${i}`
          virtual[name] = () => guardCode(ids, h.handler, h.middleware || !h.route ? 'middleware' : 'handler', runtime)
          return { ...h, handler: name }
        })
      })
      for (const [pkg, ids] of scoped) logger.info(`${pkg}: on the pages of ${ids.join(', ')} only`)
    }

    // ── the server ──
    nuxt.options.runtimeConfig.cmsHost = { id: options.host?.id ?? '', build: options.host?.build ?? '' }
    for (const d of designs) {
      d.scan.handlers.forEach((h, i) => {
        const t = addTemplate({ filename: `tz-enclosure/server/${d.scan.id}-handler-${i}.ts`, write: true, getContents: () => guardCode(d.scan.id, h.file, 'handler', runtime) })
        addServerHandler({ route: h.route, ...(h.method ? { method: h.method as any } : {}), handler: t.dst })
      })
      d.scan.serverMiddleware.forEach((file, i) => {
        const t = addTemplate({ filename: `tz-enclosure/server/${d.scan.id}-middleware-${i}.ts`, write: true, getContents: () => guardCode(d.scan.id, file, 'middleware', runtime) })
        addServerHandler({ middleware: true, handler: t.dst })
      })
      d.scan.serverPlugins.forEach((file, i) => {
        const t = addTemplate({ filename: `tz-enclosure/server/${d.scan.id}-plugin-${i}.ts`, write: true, getContents: () => serverPluginCode(d.scan.id, file, runtime) })
        addServerPlugin(t.dst)
      })
    }
    // A layer's server pieces: once, for the sites of every design that extends it.
    ;[...layerScans.values()].forEach((l, n) => {
      const ids = extending.get(l.root) ?? []
      if (!ids.length) return
      l.handlers.forEach((h, i) => {
        const t = addTemplate({ filename: `tz-enclosure/server/layer-${n}-handler-${i}.ts`, write: true, getContents: () => guardCode(ids, h.file, 'handler', runtime) })
        addServerHandler({ route: h.route, ...(h.method ? { method: h.method as any } : {}), handler: t.dst })
      })
      l.serverMiddleware.forEach((file, i) => {
        const t = addTemplate({ filename: `tz-enclosure/server/layer-${n}-middleware-${i}.ts`, write: true, getContents: () => guardCode(ids, file, 'middleware', runtime) })
        addServerHandler({ middleware: true, handler: t.dst })
      })
      l.serverPlugins.forEach((file, i) => {
        const t = addTemplate({ filename: `tz-enclosure/server/layer-${n}-plugin-${i}.ts`, write: true, getContents: () => serverPluginCode(ids, file, runtime) })
        addServerPlugin(t.dst)
      })
    })
    addServerPlugin(join(runtime, 'server/plugin.ts'))
    addServerHandler({ middleware: true, handler: join(runtime, 'server/public.ts') })

    nuxt.hook('nitro:config', (nitro) => {
      nitro.virtual ||= {}
      // A share image's font files another design's sites own are skipped, not asked for (og-image.ts).
      guardOgFontReader(nitro.virtual as Record<string, unknown>, runtime)
      nitro.virtual['#tz-enclosure/server'] = () => [
        `export const host = ${JSON.stringify({ id: options.host?.id ?? '', build: options.host?.build ?? '' })}`,
        'export const designs = {',
        ...designs.map((d) => `  ${JSON.stringify(d.scan.id)}: ${JSON.stringify({
          public: d.entry.public ?? {},
          site: Object.fromEntries(Object.entries(d.entry.site ?? {}).filter(([k]) => k !== 'url')),
          robotsDisallow: d.entry.robotsDisallow ?? [],
          sitemapPaths: sitemapPaths[d.scan.id] ?? staticPagePaths(d.scan.pages),
          ...(d.entry.colorMode ? { colorMode: d.entry.colorMode } : {}),
          appConfig: d.appConfig,
          publicFiles: d.publicFiles,
          chunk: built.chunk[d.scan.id] ?? null,
          // Its stylesheets' files (development: Vite's address of the file itself), linked by the server.
          css: nuxt.options.dev ? d.css.map((f) => `${nuxt.options.app.buildAssetsDir.replace(/\/+$/, '')}/@fs${f}`) : d.css.map((f) => cssNames.get(f)).filter(Boolean),
          // Development: the design's own folder; a built server: its copy next to the server (see `compiled` below).
          publicDir: nuxt.options.dev ? (d.scan.publicDir ?? '') : d.scan.publicDir ? `designs/${d.scan.id}/public` : '',
        })},`),
        '}',
        '',
      ].join('\n')
    })

    nuxt.hook('nitro:init', (nitro) => {
      // A design's server files: its own server/utils, and the site's settings where it reads the process's.
      const serverContexts = new Map<string, Promise<Unimport>>()
      const serverContextOf = (scope: Scope) => {
        let ctx = serverContexts.get(scope.key)
        if (!ctx) {
          ctx = (async () => {
            const dirs = scope.serverUtilDirs.filter((dir) => existsSync(dir))
            const seen = new Set<string>()
            const utils = (dirs.length ? await scanDirExports(dirs, { filePatterns: ['**/*.{ts,js,mjs,mts}'] }) : [])
              .filter((i) => { const n = i.as ?? i.name; if (seen.has(n)) return false; seen.add(n); return true })
            const config = join(runtime, 'server/config.ts')
            return createUnimport({ imports: [...utils, { name: 'useRuntimeConfig', from: config }, { name: 'useAppConfig', from: config }] })
          })()
          serverContexts.set(scope.key, ctx)
        }
        return ctx
      }
      let staticGuarded = false
      nitro.hooks.hook('rollup:before', (_nitro: unknown, config: { plugins?: unknown }) => {
        const plugins = (Array.isArray(config.plugins) ? config.plugins : [config.plugins].filter(Boolean)) as any[]
        // Nitro's static handler (the first of the server) gets a wrapper that answers 404 for the files
        // only some designs' sites may read (runtime/server/assets.ts).
        plugins.unshift({
          name: 'tinyzoo:design-static-guard',
          transform(code: string, id: string) {
            if (!/[\\/]nitropack[\\/]dist[\\/]runtime[\\/]internal[\\/]static\.mjs$/.test(id.replace(/\?.*$/, ''))) return null
            if ((code.match(/export default eventHandler\(/g) ?? []).length !== 1) {
              throw new Error('[tinyzoo] Nitro\'s static handler is not as the designs module expects (one `export default eventHandler(`); it cannot guard the designs\' files')
            }
            staticGuarded = true
            return {
              code: `import { guardStatic as __tzGuardStatic } from ${JSON.stringify(join(runtime, 'server/assets'))}\n${code.replace('export default eventHandler(', 'const __tzStatic = eventHandler(')}\nexport default __tzGuardStatic(__tzStatic)\n`,
              map: null,
            }
          },
        })
        plugins.unshift({
          name: 'tinyzoo:design-server-scope',
          async transform(code: string, id: string) {
            const file = id.replace(/\?.*$/, '')
            if (!/\.[cm]?[jt]s$/.test(file)) return null
            const scope = scopeOf(file)
            if (!scope || !file.startsWith(`${scope.root}/server/`) || file.startsWith(`${scope.root}/server/db/`)) return null
            const result = await (await serverContextOf(scope)).injectImports(code, id)
            if (!result.s.hasChanged()) return null
            return { code: result.s.toString(), map: result.s.generateMap({ hires: true, source: id }) }
          },
        })
        config.plugins = plugins
      })
      // A built server carries each design's public files next to it, served on the design's sites only.
      nitro.hooks.hook('compiled', () => {
        for (const d of designs) {
          if (!d.scan.publicDir) continue
          const to = join(nitro.options.output.dir, 'designs', d.scan.id, 'public')
          mkdirSync(dirname(to), { recursive: true })
          cpSync(d.scan.publicDir, to, { recursive: true })
          if (existsSync(imagesOf(d)) && d.publicFiles.some((f) => f.startsWith(`${STATIC_IMAGES_BASE.slice(1)}/`))) cpSync(imagesOf(d), join(to, STATIC_IMAGES_BASE.slice(1)), { recursive: true })
        }
        // Which of the shared public files belong to one design only (its chunk, the files only it needs,
        // its stylesheets): the server answers 404 for them on other designs' sites (server/plugin.ts).
        if (nuxt.options.dev) return
        const publicDir = nitro.options.output.publicDir
        const files = listFiles(publicDir)
        const present = new Set(files)
        const dir = nuxt.options.app.buildAssetsDir.replace(/^\/+|\/+$/g, '')
        // The stylesheets as built hold the typefaces their designs declare, and the files the pages link are there
        // (a newer @nuxt/fonts renames stylesheets and decides by its own lists which families get faces).
        const sheetDesigns = new Map<string, string[]>()
        for (const d of designs) for (const file of [...d.css, ...Object.values(d.stylesheets)]) sheetDesigns.set(file, [...new Set([...(sheetDesigns.get(file) ?? []), d.scan.id])])
        const faceProblems = fontFaceProblems([...sheetDesigns].map(([source, ids]) => {
          const built = cssNames.get(source)
          const path = built ? join(publicDir, dir, built) : undefined
          return {
            designs: ids,
            source: relative(nuxt.options.rootDir, source),
            built: built ? `${dir}/${built}` : undefined,
            css: path && existsSync(path) ? readFileSync(path, 'utf8') : undefined,
            families: [...new Set(designs.filter((d) => ids.includes(d.scan.id)).flatMap((d) => designFaceFamilies(nuxt, d.entry.fonts)))],
          }
        }))
        if (faceProblems.length) throw new Error(`[tinyzoo] the typefaces of the designs are not in the build (is @nuxt/fonts newer than the designs module knows? see designs/fonts.ts):\n  ${faceProblems.join('\n  ')}`)
        const refs = mergeRefs(built.refs, scanRefs(publicDir, files))
        const designRoots: Record<string, string[]> = {}
        for (const d of designs) {
          const own = [...(built.roots[d.scan.id] ?? []), ...[...d.css, ...Object.values(d.stylesheets)].map((f) => cssNames.get(f)).filter(Boolean).map((f) => `${dir}/${f}`)]
          designRoots[d.scan.id] = [...new Set(own)].filter((f) => present.has(f))
        }
        const sharedRoots = built.shared.filter((f) => present.has(f))
        const { owners } = assetOwners({ refs, sharedRoots, designRoots })
        // A shared file that really imports a design's own file (the build's manifest says so) would
        // break every other design's pages (the file answers 404 there): the build stops. A name only
        // found in a file's text can be chance, so that stays a warning.
        const leaks = leakProblems({ refs: built.refs, sharedRoots, designRoots }, refs)
        for (const w of leaks.warnings) logger.warn(w)
        if (leaks.errors.length) throw new Error(`[tinyzoo] a file every design loads needs a file that belongs to one design only:\n  ${leaks.errors.join('\n  ')}`)
        // The guard is Nitro's static handler wrapped at build; without it (a preset that does not bundle that handler)
        // a design's files would be served to every site.
        if (Object.keys(owners).length && !staticGuarded) {
          throw new Error('[tinyzoo] some public files belong to one design only, but Nitro\'s static handler was not wrapped to keep them from the other designs\' sites (does this preset bundle nitropack\'s static handler?)')
        }
        // The table is always written (even an empty one): a built server without it refuses the build's files.
        mkdirSync(join(nitro.options.output.dir, 'designs'), { recursive: true })
        writeFileSync(join(nitro.options.output.dir, 'designs', ASSET_OWNERS), JSON.stringify(owners))
        logger.info(`${Object.keys(owners).length} of ${files.length} public files belong to one design (or two sharing a chunk), the rest are shared`)
      })
    })

    for (const d of designs) {
      const count = (kind: string) => d.scan.components.filter((c) => c.kind === kind).length
      const s = d.scan
      logger.info(`design ${s.id}${s.layers?.length ? ` (with ${s.layers.map((l) => relative(nuxt.options.rootDir, l)).join(', ')})` : ''}: ${s.pages.length} pages, ${Object.keys(s.layouts).length} layouts, ${count('block')} blocks, ${count('local')} components, ${s.plugins.length} plugins, ${s.middleware.length} route middleware, ${d.css.length + Object.keys(d.stylesheets).length} stylesheets, ${s.handlers.length} handlers, ${s.serverMiddleware.length} server middleware, ${s.serverPlugins.length} server plugins, ${d.publicFiles.length} public files`)
    }
  },
})

/**
 * Each design's stylesheets are files of their own, built with the design's own Tailwind sources
 * and linked only on its pages. In a design's own stylesheet `@import 'tailwindcss'` scans the
 * design's folder only, and an `@source` into a package's folder under node_modules names the
 * enclosure's copy of that package. A stylesheet outside the design's folder (one several designs
 * share, as the hosted templates share theirs) keeps the sources it names. A design's named
 * stylesheets (`stylesheets`, the template kit's one per look) are emitted the same way; the design
 * links them itself.
 */
function cssPlugin(designs: Design[], nuxt: any): Map<string, string> {
  const owners = new Map<string, Design[]>()
  for (const d of designs) for (const file of [...d.css, ...Object.values(d.stylesheets)]) owners.set(file, [...(owners.get(file) ?? []), d])
  const emitted = new Map<string, string>()
  const designOfCssId = (id: string) => designs.find((d) => id === `\0${CSS_ID}${d.scan.id}`)
  const fromApp = createRequire(join(nuxt.options.rootDir, 'package.json'))
  const rewrite = (code: string, file: string, own: Design[]) => {
    let out = code
    if (own.length === 1 && file.startsWith(`${own[0]!.scan.root}/`)) {
      const toRoot = relative(dirname(file), own[0]!.scan.root) || '.'
      out = out.replace(/@import\s+(["'])tailwindcss\1\s*;/, `@import 'tailwindcss' source(${JSON.stringify(toRoot)});`)
    }
    out = out.replace(/@source\s+(["'])([^"']*?)node_modules\/((?:@[^/]+\/)?[^/"']+)([^"']*)\1/g, (all, _q, _before, pkg: string, rest: string) => {
      try {
        const dir = dirname(fromApp.resolve(`${pkg}/package.json`))
        return `@source ${JSON.stringify(dir + rest)}`
      }
      catch { return all }
    })
    return out
  }
  addBuildPlugin({
    vite: () => ({
      name: 'tinyzoo:design-css',
      enforce: 'pre',
      resolveId(id: string) {
        if (id.startsWith(CSS_ID)) return `\0${id}`
      },
      load(id: string) {
        const d = designOfCssId(id)
        if (d) {
          const named = Object.entries(d.stylesheets)
          const all = [...d.css, ...named.map(([, f]) => f)]
          const exportsOf = (url: (file: string, i: number) => string) => [
            `export default [${d.css.map((file, i) => url(file, i)).join(', ')}]`,
            `export const named = { ${named.map(([name, file], i) => `${JSON.stringify(name)}: ${url(file, d.css.length + i)}`).join(', ')} }`,
          ]
          // Development: the file as Vite serves it (an import would make Nuxt link it on every page).
          if (nuxt.options.dev) return ["import { buildAssetsURL } from '#internal/nuxt/paths'", ...exportsOf((file) => `buildAssetsURL(${JSON.stringify(`@fs${file}`)})`)].join('\n')
          if ((this as any).environment?.name === 'client') {
            // The import makes the build emit the file; it gives a full address, while the server writes the address
            // from the app's own base. The link must read the same on both sides, or the browser applies the
            // stylesheet a second time when it takes the page over: so the name is taken from the import.
            return [
              "import { buildAssetsURL } from '#internal/nuxt/paths'",
              ...all.map((file, i) => `import css${i} from ${JSON.stringify(`${file}?url`)}`),
              "const sameAsServer = (url) => buildAssetsURL(String(url).replace(/[?#].*$/, '').split('/').pop())",
              ...exportsOf((_file, i) => `sameAsServer(css${i})`),
            ].join('\n')
          }
          // The server takes the names the browser's build gave (Nuxt builds the browser's part first).
          const missing = all.filter((file) => !emitted.has(file))
          if (missing.length) throw new Error(`[tinyzoo] design ${d.scan.id}: the browser's build emitted no stylesheet for ${missing.join(', ')}`)
          return ["import { buildAssetsURL } from '#internal/nuxt/paths'", ...exportsOf((file) => `buildAssetsURL(${JSON.stringify(emitted.get(file))})`)].join('\n')
        }
        const [file, query = ''] = id.split('?')
        const own = owners.get(file!)
        if (!own || /(^|&)(url|raw)(&|=|$)/.test(query)) return
        return rewrite(readFileSync(file!, 'utf8'), file!, own)
      },
      generateBundle(_options: unknown, bundle: Record<string, any>) {
        if ((this as any).environment?.name !== 'client') return
        const assetsDir = nuxt.options.app.buildAssetsDir.replace(/^\/+|\/+$/g, '')
        for (const out of Object.values(bundle)) {
          if (out.type !== 'asset' || !out.fileName.endsWith('.css')) continue
          for (const original of out.originalFileNames ?? []) {
            const file = resolve(nuxt.options.rootDir, original)
            if (owners.has(file)) emitted.set(file, out.fileName.replace(`${assetsDir}/`, ''))
          }
        }
      },
    }),
  })
  return emitted
}
