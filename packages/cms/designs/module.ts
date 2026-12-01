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
import { cpSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { addComponentsDir, addPlugin, addRouteMiddleware, addServerHandler, addServerPlugin, addTemplate, addTypeTemplate, addBuildPlugin, defineNuxtModule, hasNuxtModule, useLogger } from '@nuxt/kit'
import type { NuxtPage } from 'nuxt/schema'
import MagicString from 'magic-string'
import { createUnimport, scanDirExports, type Unimport } from 'unimport'
import { createJiti } from 'jiti'
import { releaseDesignFonts } from './fonts'
import { appPluginCode, checkDesigns, guardCode, pascalId, rewriteAliases, rewriteComponents, routeMiddlewareCode, scanDesign, serverPluginCode, filesUnder, type DesignPage, type DesignScan } from './scan'

export interface DesignEntry {
  /** The design's id: the name of its content model, and what a site's row names. */
  id: string
  /** Its folder (a site's root folder: app/, server/, public/, cms.config.ts), relative to the app's root. */
  root: string
  /** Its stylesheets, as the site's nuxt.config.ts lists them (`~/assets/css/main.css`). Default: app/assets/css/main.css when it exists. */
  css?: string[]
  /** What the site's nuxt.config.ts sets in `app.head` (the language, icons, meta). */
  head?: Record<string, unknown>
  /** The typefaces the design's own `fonts.families` names: they are drawn from the design's stylesheet, not every page's. */
  fonts?: string[]
  /** What the site's nuxt.config.ts sets in `site` (nuxt-site-config). The address is the site's own, from the directory. */
  site?: Record<string, unknown>
  /** The site's `runtimeConfig.public` defaults; a site's row can set its own (`public`). */
  public?: Record<string, unknown>
  /** What the site's nuxt.config.ts sets in `robots.disallow`: robots.txt is made per request, so a site gets its own list. */
  robotsDisallow?: string[]
  /** The site's default colour mode (`colorMode.preference` of its nuxt.config.ts), when it has one. */
  colorMode?: { preference?: string }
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

interface Design { entry: DesignEntry; scan: DesignScan; css: string[]; appConfig: Record<string, unknown>; publicFiles: string[] }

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

    // ── what the designs are, and whether they can be built together ──
    const designs: Design[] = []
    for (const entry of options.designs) {
      const scan = scanDesign(entry.id, rootOf(entry))
      const app = join(scan.root, 'app')
      const css = (entry.css ?? (existsSync(join(app, 'assets/css/main.css')) ? ['~/assets/css/main.css'] : []))
        .map((c) => resolve(c.startsWith('~~/') || c.startsWith('@@/') ? scan.root : app, c.replace(/^(~~|@@|~|@)\//, '')))
      for (const c of css) if (!existsSync(c)) scan.problems.push(`design "${entry.id}": its stylesheet ${c} does not exist`)
      designs.push({ entry, scan, css, appConfig: await readAppConfig(scan.appConfig, entry.id), publicFiles: scan.publicDir ? filesUnder(scan.publicDir, () => true) : [] })
    }
    const { errors, warnings } = checkDesigns(designs.map((d) => d.scan))
    for (const w of warnings) logger.warn(w)
    if (errors.length) throw new Error(`[tinyzoo] the designs cannot be built together:\n  ${errors.join('\n  ')}`)
    const byRoot = (file: string) => designs.find((d) => file.startsWith(`${d.scan.root}/`) && !/[\\/](node_modules|\.nuxt|\.output)[\\/]/.test(file.slice(d.scan.root.length)))

    // ── the app: the design of the page, its app.vue, error.vue, app.config, head and stylesheets ──
    for (const d of designs) {
      const s = d.scan
      addTemplate({
        filename: `tz-enclosure/design-${s.id}.mjs`,
        getContents: () => [
          `import css from ${JSON.stringify(`${CSS_ID}${s.id}`)}`,
          "import { defineAsyncComponent } from 'vue'",
          'export default {',
          `  id: ${JSON.stringify(s.id)},`,
          `  prefix: ${JSON.stringify(pascalId(s.id))},`,
          `  appConfig: ${JSON.stringify(d.appConfig)},`,
          `  head: ${JSON.stringify(d.entry.head ?? {})},`,
          '  css,',
          `  app: ${s.app ? `() => import(${JSON.stringify(s.app)})` : 'null'},`,
          `  error: ${s.error ? `() => import(${JSON.stringify(s.error)})` : 'null'},`,
          // The design's global components (the blocks `<CmsBlocks>` finds by name): registered by the
          // design's plugin step for its own pages, so the shared entry holds no other design's names.
          '  components: {',
          ...s.components.filter((c) => c.kind === 'block').map((c) => `    ${JSON.stringify(`${pascalId(s.id)}${c.name}`)}: defineAsyncComponent(() => import(${JSON.stringify(c.file)})),`),
          '  },',
          '}',
          '',
        ].join('\n'),
      })
    }
    const registry = addTemplate({
      filename: 'tz-enclosure/designs.mjs',
      getContents: () => [
        'export const designs = {',
        ...designs.map((d) => `  ${JSON.stringify(d.scan.id)}: () => import(${JSON.stringify(`#build/tz-enclosure/design-${d.scan.id}.mjs`)}).then((m) => m.default),`),
        '}',
        `export const layouts = ${JSON.stringify(Object.fromEntries(designs.map((d) => [d.scan.id, Object.keys(d.scan.layouts)])))}`,
        '',
      ].join('\n'),
    })
    nuxt.options.alias['#tz-enclosure/designs'] = registry.dst
    addTypeTemplate({
      filename: 'types/tz-enclosure.d.ts',
      getContents: () => [
        "declare module '#tz-enclosure/designs' {",
        `  import type { EnclosureDesign } from ${JSON.stringify(join(runtime, 'app/state'))}`,
        '  export const designs: Record<string, () => Promise<EnclosureDesign>>',
        '  export const layouts: Record<string, string[]>',
        '}',
        "declare module '#tz-enclosure/server' {",
        '  export const designs: Record<string, { public: Record<string, unknown>; robotsDisallow: string[]; colorMode?: { preference?: string }; site: Record<string, unknown>; appConfig: Record<string, unknown>; publicFiles: string[]; publicDir: string }>',
        '  export const host: { id: string; build?: string }',
        '}',
        'export {}',
        '',
      ].join('\n'),
    }, { nuxt: true, nitro: true })
    addPlugin({ src: join(runtime, 'app/plugin.ts') })
    nuxt.hook('app:resolve', (app) => {
      app.mainComponent = join(runtime, 'app/app.vue')
      app.errorComponent = join(runtime, 'app/error.vue')
      // A design's layouts as `<id>--<name>`; a route middleware picks the page's design's.
      for (const d of designs) {
        for (const [name, file] of Object.entries(d.scan.layouts)) app.layouts[`${d.scan.id}--${name}`] = { name: `${d.scan.id}--${name}`, file }
      }
    })
    addRouteMiddleware({ name: 'tz-design-layout', path: join(runtime, 'app/layout.global.ts'), global: true })

    // ── pages: every design's under its own prefix; the router of a request has its design's only ──
    nuxt.hook('pages:extend', (pages) => {
      for (const d of designs) pages.push(...prefixedPages(d.scan.id, d.scan.pages))
    })
    const nuxtRouterOptions = join(dirname(createRequire(join(nuxt.options.rootDir, 'package.json')).resolve('nuxt/package.json')), 'dist/pages/runtime/router.options.js')
    const routerOptions = addTemplate({
      filename: 'tz-enclosure/router.options.mjs',
      write: true,
      getContents: () => {
        const own = designs.filter((d) => d.scan.routerOptions)
        return [
          `import { currentDesignId } from ${JSON.stringify(join(runtime, 'app/state'))}`,
          `import nuxtDefault from ${JSON.stringify(nuxtRouterOptions)}`,
          ...own.map((d, i) => `import own${i} from ${JSON.stringify(d.scan.routerOptions)}`),
          `const own = { ${own.map((d, i) => `${JSON.stringify(d.scan.id)}: own${i}`).join(', ')} }`,
          `const SEP = ${JSON.stringify(SEP)}`,
          'function strip(route, prefix, id, top) {',
          '  const path = top ? (route.path.slice(prefix.length) || "/") : route.path',
          '  const name = typeof route.name === "string" && route.name.startsWith(id + SEP) ? route.name.slice(id.length + SEP.length) : route.name',
          '  return { ...route, path, name, ...(route.children ? { children: route.children.map((c) => strip(c, prefix, id, false)) } : {}) }',
          '}',
          'export default {',
          '  routes(all) {',
          '    const id = currentDesignId()',
          '    const shared = all.filter((r) => !r.path.startsWith("/_d/"))',
          '    if (!id) return shared',
          '    const prefix = `/_d/${id}`',
          '    let mine = all.filter((r) => r.path === prefix || r.path.startsWith(`${prefix}/`)).map((r) => strip(r, prefix, id, true))',
          '    if (own[id]?.routes) mine = own[id].routes(mine) ?? mine',
          '    return [...mine, ...shared]',
          '  },',
          '  scrollBehavior(to, from, saved) {',
          '    const o = own[currentDesignId()]',
          '    return (o?.scrollBehavior ?? nuxtDefault.scrollBehavior).call(this, to, from, saved)',
          '  },',
          '}',
          '',
        ].join('\n')
      },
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

    // ── app plugins and route middleware, for their design's pages ──
    for (const d of designs) {
      for (const p of d.scan.plugins) {
        const t = addTemplate({ filename: `tz-enclosure/plugins/${d.scan.id}-${p.name}.mjs`, write: true, getContents: () => appPluginCode(d.scan.id, p, runtime) })
        addPlugin({ src: t.dst, mode: p.mode === 'all' ? undefined : p.mode })
      }
      for (const m of d.scan.middleware) {
        if (!m.global) {
          addRouteMiddleware({ name: m.name, path: m.file })
          continue
        }
        const t = addTemplate({ filename: `tz-enclosure/middleware/${d.scan.id}-${m.name}.mjs`, write: true, getContents: () => routeMiddlewareCode(d.scan.id, m.file, runtime) })
        addRouteMiddleware({ name: `tz-design-${d.scan.id}-${m.name}`, path: t.dst, global: true })
      }
    }

    // ── the names inside a design's files are its own ──
    let nuxtImports: Unimport | undefined
    nuxt.hook('imports:context', (ctx) => { nuxtImports = ctx })
    const scanHelpers = (d: Design) => scanDirExports(HELPER_DIRS.map((dir) => join(d.scan.root, dir)), { filePatterns: HELPER_FILES })
    const own = new Map(await Promise.all(designs.map(async (d) => [d.scan.id, await scanHelpers(d)] as const)))
    const contexts = new Map<string, Promise<Unimport>>()
    const contextOf = (d: Design) => {
      let ctx = contexts.get(d.scan.id)
      if (!ctx) {
        ctx = (async () => {
          const mine = own.get(d.scan.id)!
          const names = new Set(mine.map((i) => i.as ?? i.name))
          if (!nuxtImports) throw new Error('[tinyzoo] Nuxt\'s auto-imports are not known yet; the designs\' helpers cannot be scoped')
          const shared = (await nuxtImports.getImports()).filter((i) => !names.has(i.as ?? i.name))
          return createUnimport({ imports: [...shared, ...mine], addons: { vueTemplate: true } })
        })()
        contexts.set(d.scan.id, ctx)
      }
      return ctx
    }
    nuxt.hook('builder:watch', async (_event, path) => {
      const file = resolve(nuxt.options.srcDir, path)
      for (const d of designs) {
        if (HELPER_DIRS.some((dir) => file.startsWith(join(d.scan.root, dir) + '/'))) own.set(d.scan.id, await scanHelpers(d))
      }
      contexts.clear()
    })
    const componentsOf = new Map(designs.map((d) => [d.scan.id, new Map(d.scan.components.filter((c) => c.kind !== 'og').map((c) => [c.name, c.file]))]))
    addBuildPlugin({
      vite: () => ({
        name: 'tinyzoo:design-scope',
        // After Vue has compiled the file, before Nuxt's own component and import passes.
        enforce: 'post',
        async transform(code: string, id: string) {
          const file = id.replace(/\?.*$/, '')
          if (!/\.(vue|[cm]?[jt]s)$/.test(file) || /[?&]type=style/.test(id)) return
          const d = byRoot(file)
          if (!d || file.startsWith(`${d.scan.root}/server/`)) return
          const s = new MagicString(code)
          const renamed = rewriteComponents(s, code, componentsOf.get(d.scan.id)!)
          const aliased = rewriteAliases(s, code, d.scan.root)
          const changed = renamed || aliased
          const result = await (await contextOf(d)).injectImports(changed ? s.toString() : code, id)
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
    nuxt.hook('build:manifest', (manifest) => {
      const ofDesign = (key: string, item: { src?: string }) => {
        let src = `${key} ${item.src ?? ''}`
        try { src = decodeURIComponent(src) } catch { /* as it is */ }
        return designs.some((d) => src.includes(`${relative(nuxt.options.rootDir, d.scan.root)}/`) || src.includes(d.scan.root)) || src.includes('tz-enclosure/design-') || src.includes('tz-design-css')
      }
      const shared = new Set<string>()
      const walk = (key: string) => {
        const item = manifest[key]
        if (!item || shared.has(key) || ofDesign(key, item)) return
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
    })

    // ── a stylesheet file per design, linked on its pages only ──
    cssPlugin(designs, nuxt)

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
    addServerPlugin(join(runtime, 'server/plugin.ts'))
    addServerHandler({ middleware: true, handler: join(runtime, 'server/public.ts') })

    nuxt.hook('nitro:config', (nitro) => {
      nitro.virtual ||= {}
      nitro.virtual['#tz-enclosure/server'] = () => [
        `export const host = ${JSON.stringify({ id: options.host?.id ?? '', build: options.host?.build ?? '' })}`,
        'export const designs = {',
        ...designs.map((d) => `  ${JSON.stringify(d.scan.id)}: ${JSON.stringify({
          public: d.entry.public ?? {},
          site: Object.fromEntries(Object.entries(d.entry.site ?? {}).filter(([k]) => k !== 'url')),
          robotsDisallow: d.entry.robotsDisallow ?? [],
          ...(d.entry.colorMode ? { colorMode: d.entry.colorMode } : {}),
          appConfig: d.appConfig,
          publicFiles: d.publicFiles,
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
      const serverContextOf = (d: Design) => {
        let ctx = serverContexts.get(d.scan.id)
        if (!ctx) {
          ctx = (async () => {
            const utils = existsSync(d.scan.serverUtils) ? await scanDirExports([d.scan.serverUtils], { filePatterns: ['**/*.{ts,js,mjs,mts}'] }) : []
            const config = join(runtime, 'server/config.ts')
            return createUnimport({ imports: [...utils, { name: 'useRuntimeConfig', from: config }, { name: 'useAppConfig', from: config }] })
          })()
          serverContexts.set(d.scan.id, ctx)
        }
        return ctx
      }
      nitro.hooks.hook('rollup:before', (_nitro: unknown, config: { plugins?: unknown }) => {
        const plugins = (Array.isArray(config.plugins) ? config.plugins : [config.plugins].filter(Boolean)) as any[]
        plugins.unshift({
          name: 'tinyzoo:design-server-scope',
          async transform(code: string, id: string) {
            const file = id.replace(/\?.*$/, '')
            if (!/\.[cm]?[jt]s$/.test(file)) return null
            const d = byRoot(file)
            if (!d || !file.startsWith(`${d.scan.root}/server/`) || file.startsWith(`${d.scan.root}/server/db/`)) return null
            const result = await (await serverContextOf(d)).injectImports(code, id)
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
        }
      })
    })

    for (const d of designs) {
      const count = (kind: string) => d.scan.components.filter((c) => c.kind === kind).length
      const s = d.scan
      logger.info(`design ${s.id}: ${s.pages.length} pages, ${Object.keys(s.layouts).length} layouts, ${count('block')} blocks, ${count('local')} components, ${s.plugins.length} plugins, ${s.middleware.length} route middleware, ${d.css.length} stylesheets, ${s.handlers.length} handlers, ${s.serverMiddleware.length} server middleware, ${s.serverPlugins.length} server plugins, ${d.publicFiles.length} public files`)
    }
  },
})

/**
 * Each design's stylesheets are files of their own, built with the design's own Tailwind sources
 * and linked only on its pages (the one app's look stylesheets, kit/module.ts, do the same). In
 * them, `@import 'tailwindcss'` scans the design's folder only, and an `@source` into a package's
 * folder under node_modules names the enclosure's copy of that package.
 */
function cssPlugin(designs: Design[], nuxt: any): void {
  const files = new Map(designs.flatMap((d) => d.css.map((file) => [file, d] as const)))
  const emitted = new Map<string, string>()
  const designOfCssId = (id: string) => designs.find((d) => id === `\0${CSS_ID}${d.scan.id}`)
  const fromApp = createRequire(join(nuxt.options.rootDir, 'package.json'))
  const rewrite = (code: string, file: string, d: Design) => {
    const toRoot = relative(dirname(file), d.scan.root) || '.'
    let out = code.replace(/@import\s+(["'])tailwindcss\1\s*;/, `@import 'tailwindcss' source(${JSON.stringify(toRoot)});`)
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
          if (nuxt.options.dev) {
            return [
              "import { buildAssetsURL } from '#internal/nuxt/paths'",
              `export default [${d.css.map((file) => `buildAssetsURL(${JSON.stringify(`@fs${file}`)})`).join(', ')}]`,
            ].join('\n')
          }
          if ((this as any).environment?.name === 'client') {
            return [
              "import { buildAssetsURL } from '#internal/nuxt/paths'",
              ...d.css.map((file, i) => `import css${i} from ${JSON.stringify(`${file}?url`)}`),
              "const sameAsServer = (url) => buildAssetsURL(String(url).replace(/[?#].*$/, '').split('/').pop())",
              `export default [${d.css.map((_f, i) => `sameAsServer(css${i})`).join(', ')}]`,
            ].join('\n')
          }
          const missing = d.css.filter((file) => !emitted.has(file))
          if (missing.length) throw new Error(`[tinyzoo] design ${d.scan.id}: the browser's build emitted no stylesheet for ${missing.join(', ')}`)
          return [
            "import { buildAssetsURL } from '#internal/nuxt/paths'",
            `export default [${d.css.map((file) => `buildAssetsURL(${JSON.stringify(emitted.get(file))})`).join(', ')}]`,
          ].join('\n')
        }
        const [file, query = ''] = id.split('?')
        const owner = files.get(file!)
        if (!owner || /(^|&)(url|raw)(&|=|$)/.test(query)) return
        return rewrite(readFileSync(file!, 'utf8'), file!, owner)
      },
      generateBundle(_options: unknown, bundle: Record<string, any>) {
        if ((this as any).environment?.name !== 'client') return
        const assetsDir = nuxt.options.app.buildAssetsDir.replace(/^\/+|\/+$/g, '')
        for (const out of Object.values(bundle)) {
          if (out.type !== 'asset' || !out.fileName.endsWith('.css')) continue
          for (const original of out.originalFileNames ?? []) {
            const file = resolve(nuxt.options.rootDir, original)
            if (files.has(file)) emitted.set(file, out.fileName.replace(`${assetsDir}/`, ''))
          }
        }
      },
    }),
  })
}
