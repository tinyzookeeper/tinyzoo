// What the designs module (designs/module.ts) works out at build time about a design: a site's
// folder (or a design package's) as an enclosure reads it. Plain functions over files and
// strings, so the unit specs test them without Nuxt (test/unit/designs-scan.spec.ts).
//
// Experimental. The hosted templates are designs too: each template's folder, with the template
// kit (templates/kit) as the layer it extends (docs/enclosures-plan.md, step 4).
//
// Words: a *design* is the code that draws one or more sites: a custom site's folder, packed or
// not. In an enclosure (one build, several designs) each site is drawn in its own design, the one
// its content model names. A *layer* is a folder a design extends (its nuxt.config's `extends`,
// beside tinyzoo's own): its pages, components, helpers, plugins and server pieces are the design's
// too, unless the design has its own of the same name.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, join, relative, sep } from 'node:path'
import MagicString from 'magic-string'

/** One component file of a design, with the name Nuxt would give it in the site's own build. */
export interface DesignComponent {
  /** `SiteHeader`, `BlockHero`, `OgImageAlpha`. */
  name: string
  /** Absolute path of the .vue file. */
  file: string
  /** `block`: app/components/global (found by name, by <CmsBlocks>); `og`: app/components/OgImage (nuxt-og-image's); `local`: the rest. */
  kind: 'block' | 'og' | 'local'
}

/** A server handler of a design (server/api, server/routes), as Nitro would route it. */
export interface DesignHandler {
  file: string
  route: string
  method?: string
}

/** A page of a design: its address as the site's own build gives it, and Nuxt's name for it. */
export interface DesignPage {
  name: string
  path: string
  file: string
  children: DesignPage[]
}

/** An app plugin or route middleware of a design. */
export interface DesignAppFile {
  file: string
  /** The plugin's or middleware's name (its file name without `.client`, `.server`, `.global` and the extension). */
  name: string
  /** Plugins: where it runs. */
  mode?: 'client' | 'server' | 'all'
  /** Route middleware: `*.global.ts`. */
  global?: boolean
}

export interface DesignScan {
  id: string
  root: string
  components: DesignComponent[]
  pages: DesignPage[]
  /** Layouts by name (`default`). */
  layouts: Record<string, string>
  /** app/app.vue and app/error.vue, when the design has them. */
  app?: string
  error?: string
  /** app/router.options.ts. */
  routerOptions?: string
  /** app/app.config.ts. */
  appConfig?: string
  plugins: DesignAppFile[]
  middleware: DesignAppFile[]
  handlers: DesignHandler[]
  /** server/middleware: run on every request of the design's sites, as Nitro runs them. */
  serverMiddleware: string[]
  /** server/plugins: their hooks run only for the design's sites. */
  serverPlugins: string[]
  /** server/utils: auto-imported in the design's own server files. */
  serverUtils: string
  /** public/, when it has files. */
  publicDir?: string
  /** What an enclosure cannot carry (with the reason): a build that meets one stops. */
  problems: string[]
  /** The roots of the layers it extends, nearest first (`withLayers`). Their server pieces are carried once for every design that extends them. */
  layers?: string[]
}

const PASCAL_SPLIT = /[-_\s]+|(?<=[a-z0-9])(?=[A-Z])/

/** `sports-club` → `SportsClub`, `alpha` → `Alpha`. */
export function pascalId(id: string): string {
  return id.split(PASCAL_SPLIT).filter(Boolean).map((w) => w[0]!.toUpperCase() + w.slice(1)).join('')
}

/**
 * The name Nuxt gives a component file (its default `pathPrefix`): `site/SiteHeader.vue` →
 * `SiteHeader` (a file name that already starts with its folder's name is not prefixed twice),
 * `site/Header.vue` → `SiteHeader`, `site/index.vue` → `Site`. Components in `global/` are named
 * without their folder (that is how the sites register their blocks).
 */
export function componentName(relPath: string): string {
  const parts = relPath.replace(/\\/g, '/').replace(/\.vue$/, '').split('/')
  const file = parts.pop()!
  const dirs = parts[0] === 'global' ? parts.slice(1) : parts
  const prefix = dirs.map(pascalId)
  if (file === 'index') return prefix.join('') || 'Index'
  const name = pascalId(file.replace(/\./g, '-'))
  for (let i = 0; i < prefix.length; i++) {
    const tail = prefix.slice(i).join('')
    if (name.startsWith(tail)) return prefix.slice(0, i).join('') + name
  }
  return prefix.join('') + name
}

const isDir = (p: string) => existsSync(p) && statSync(p).isDirectory()

/** Every file under a folder whose name passes `keep`, recursively, as paths relative to it (sorted). */
export function filesUnder(dir: string, keep: (name: string) => boolean, base = dir): string[] {
  if (!isDir(dir)) return []
  return readdirSync(dir).sort().flatMap((name) => {
    if (name === 'node_modules' || name.startsWith('.')) return []
    const full = join(dir, name)
    return isDir(full) ? filesUnder(full, keep, base) : keep(name) ? [relative(base, full).split(sep).join('/')] : []
  })
}
const scriptFile = (name: string) => /\.[cm]?[jt]s$/.test(name) && !name.endsWith('.d.ts')

/**
 * The address and method of a server handler file, Nitro's way: `gift/[id]/reserve.post.ts`
 * under server/api → `/api/gift/:id/reserve`, `post`; `[...slug].ts` → `/**:slug`; `index` is
 * the folder itself.
 */
export function handlerRoute(relPath: string, base: 'api' | 'routes'): { route: string; method?: string } {
  let path = relPath.replace(/\.[cm]?[jt]s$/, '')
  let method: string | undefined
  const m = /\.(get|post|put|patch|delete|head|options|connect|trace)$/i.exec(path)
  if (m) {
    method = m[1]!.toLowerCase()
    path = path.slice(0, -m[0].length)
  }
  const segments = path.split('/').filter((s) => s !== 'index').map((s) => s
    .replace(/^\[\.\.\.(\w*)\]$/, (_all, name: string) => `**${name ? `:${name}` : ''}`)
    .replace(/\[(\w+)\]/g, ':$1'))
  const route = `${base === 'api' ? '/api' : ''}/${segments.join('/')}`.replace(/\/+$/, '') || '/'
  return { route, method }
}

/**
 * One segment of a page file's path as Nuxt's router writes it: `[slug]` → `:slug()`,
 * `[[slug]]` → `:slug?`, `[...slug]` → `:slug(.*)*`, `index` → ''. The name part: `slug`.
 */
function pageSegment(segment: string): { path: string; name: string } {
  if (segment === 'index') return { path: '', name: 'index' }
  let m = /^\[\.\.\.(\w+)\]$/.exec(segment)
  if (m) return { path: `:${m[1]}(.*)*`, name: m[1]! }
  m = /^\[\[(\w+)\]\]$/.exec(segment)
  if (m) return { path: `:${m[1]}?`, name: m[1]! }
  if (/\[/.test(segment)) {
    const path = segment.replace(/\[(\w+)\]/g, ':$1()')
    return { path, name: segment.replace(/\[(\w+)\]/g, '$1') }
  }
  return { path: segment, name: segment }
}

/**
 * A design's pages as Nuxt's router would make them from app/pages: `aktuality/[slug].vue` →
 * `/aktuality/:slug()` named `aktuality-slug`; `[...slug].vue` → `/:slug(.*)*` named `slug`;
 * `index.vue` → `/` named `index`. A `foo.vue` beside a `foo/` folder is a parent of its pages.
 */
export function scanPages(pagesDir: string): DesignPage[] {
  const files = filesUnder(pagesDir, (n) => n.endsWith('.vue'))
  const make = (rel: string, parentSegments: string[]): DesignPage => {
    const segments = rel.replace(/\.vue$/, '').split('/')
    const own = segments.map(pageSegment)
    const names = own.map((s) => s.name).filter((n, i, all) => !(n === 'index' && i === all.length - 1 && all.length > 1))
    const path = `/${own.map((s) => s.path).filter(Boolean).join('/')}`
    const relativePath = parentSegments.length ? own.slice(parentSegments.length).map((s) => s.path).filter(Boolean).join('/') : path
    return { name: names.join('-'), path: relativePath, file: join(pagesDir, rel), children: [] }
  }
  const byDir = new Map<string, DesignPage>()
  const top: DesignPage[] = []
  // Parents first (shorter paths), so a child finds its parent.
  for (const rel of [...files].sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b))) {
    const dir = rel.split('/').slice(0, -1)
    let parent: DesignPage | undefined
    for (let i = dir.length; i > 0 && !parent; i--) parent = byDir.get(dir.slice(0, i).join('/'))
    const parentDepth = parent ? [...byDir.entries()].find(([, p]) => p === parent)![0].split('/').length : 0
    const page = make(rel, dir.slice(0, parentDepth))
    if (parent) {
      if (!page.path || page.path === '/') page.path = ''
      parent.children.push(page)
    }
    else top.push(page)
    const asDir = rel.replace(/\.vue$/, '')
    if (isDir(join(pagesDir, asDir))) byDir.set(asDir, page)
  }
  // A parent's name belongs to its index child in Nuxt (the parent itself has none when it has one).
  for (const p of byDir.values()) {
    if (p.children.some((c) => c.path === '')) p.name = ''
  }
  return top
}

/** Read a design's folder: everything an enclosure needs to know of it. */
export function scanDesign(id: string, root: string): DesignScan {
  const app = join(root, 'app')
  const problems: string[] = []
  const components: DesignComponent[] = []
  const componentsDir = join(app, 'components')
  for (const rel of filesUnder(componentsDir, (n) => n.endsWith('.vue'))) {
    const file = join(componentsDir, rel)
    if (/\.(client|server)\.vue$/.test(rel)) {
      problems.push(`design "${id}": app/components/${rel} is a ${rel.includes('.client.') ? 'client' : 'server'}-only component, which an enclosure does not carry yet; use <ClientOnly> around a plain component`)
      continue
    }
    const first = rel.split('/')[0]
    if (first === 'OgImage' || first === 'og-image') {
      // nuxt-og-image's own naming: OgImage/Alpha.satori.vue → `Alpha` (the renderer in the name).
      components.push({ name: rel.split('/').slice(1).join('/').replace(/\.vue$/, ''), file, kind: 'og' })
      continue
    }
    components.push({ name: componentName(rel), file, kind: first === 'global' ? 'block' : 'local' })
  }
  const names = new Map<string, string>()
  for (const c of components.filter((c) => c.kind !== 'og')) {
    const had = names.get(c.name)
    if (had) problems.push(`design "${id}": two components are named ${c.name} (${had} and ${c.file})`)
    names.set(c.name, c.file)
  }

  const layouts: Record<string, string> = {}
  for (const rel of filesUnder(join(app, 'layouts'), (n) => n.endsWith('.vue'))) {
    layouts[rel.replace(/\.vue$/, '').replace(/\//g, '-').replace(/-index$/, '').toLowerCase()] = join(app, 'layouts', rel)
  }

  const appFile = (name: string) => [`${name}.vue`].map((n) => join(app, n)).find(existsSync)
  const scriptAt = (name: string) => ['ts', 'js', 'mjs', 'mts'].map((ext) => join(app, `${name}.${ext}`)).find(existsSync)

  const plugins: DesignAppFile[] = []
  const pluginsDir = join(app, 'plugins')
  for (const rel of filesUnder(pluginsDir, scriptFile)) {
    // Nuxt registers the files at the top of plugins/ and the index of a folder in it.
    const depth = rel.split('/').length
    if (depth > 2 || (depth === 2 && !/^index\.[cm]?[jt]s$/.test(rel.split('/')[1]!))) continue
    const base = depth === 2 ? rel.split('/')[0]! : rel.replace(/\.[cm]?[jt]s$/, '')
    const mode = /\.client$/.test(base) ? 'client' : /\.server$/.test(base) ? 'server' : 'all'
    plugins.push({ file: join(pluginsDir, rel), name: base.replace(/\.(client|server)$/, ''), mode })
  }
  const middleware: DesignAppFile[] = []
  for (const rel of filesUnder(join(app, 'middleware'), scriptFile)) {
    if (rel.includes('/')) continue
    const base = rel.replace(/\.[cm]?[jt]s$/, '')
    middleware.push({ file: join(app, 'middleware', rel), name: base.replace(/\.global$/, ''), global: base.endsWith('.global') })
  }

  const handlers: DesignHandler[] = []
  for (const base of ['api', 'routes'] as const) {
    for (const rel of filesUnder(join(root, 'server', base), scriptFile)) {
      handlers.push({ file: join(root, 'server', base, rel), ...handlerRoute(rel, base) })
    }
  }
  const serverMiddleware = filesUnder(join(root, 'server', 'middleware'), scriptFile).filter((r) => !r.includes('/')).map((r) => join(root, 'server', 'middleware', r))
  const serverPlugins = filesUnder(join(root, 'server', 'plugins'), scriptFile).filter((r) => !r.includes('/')).map((r) => join(root, 'server', 'plugins', r))
  if (filesUnder(join(root, 'server', 'tasks'), scriptFile).length) problems.push(`design "${id}": server/tasks is not carried by an enclosure (a task runs for no site); use tinyzoo's scheduled work, which runs per site`)

  const publicDir = join(root, 'public')
  const scan: DesignScan = {
    id,
    root,
    components,
    pages: scanPages(join(app, 'pages')),
    layouts,
    app: appFile('app'),
    error: appFile('error'),
    routerOptions: scriptAt('router.options'),
    appConfig: scriptAt('app.config'),
    plugins,
    middleware,
    handlers,
    serverMiddleware,
    serverPlugins,
    serverUtils: join(root, 'server', 'utils'),
    publicDir: filesUnder(publicDir, () => true).length ? publicDir : undefined,
    problems,
  }
  problems.push(...codeProblems(scan))
  return scan
}

/**
 * A design together with the layers it extends (nearest first), as Nuxt puts an app and its
 * layers together: a component, page, layout, plugin or route middleware of the design replaces
 * a layer's of the same name, and a nearer layer's a farther one's; app.vue, error.vue and
 * router.options come from the nearest that has one. A layer's plugins run before the design's.
 * The layers' server handlers, middleware and plugins are not merged: the designs module carries
 * them once for all the designs that extend the layer. A layer's public/ is not carried yet.
 */
export function withLayers(design: DesignScan, layers: DesignScan[]): DesignScan {
  if (!layers.length) return design
  const all = [design, ...layers]
  const byName = <T>(lists: T[][], key: (x: T) => string): T[] => {
    const seen = new Set<string>()
    const out: T[] = []
    for (const list of lists) for (const x of list) if (!seen.has(key(x))) { seen.add(key(x)); out.push(x) }
    return out
  }
  const componentKey = (c: DesignComponent) => `${c.kind === 'og' ? 'og' : 'c'}:${c.name}`
  const pages = byName(all.map((d) => d.pages), (p) => p.path)
  const problems = [...design.problems]
  for (const l of layers) if (l.publicDir) problems.push(`design "${design.id}": its layer ${l.root} has a public/ folder, which an enclosure does not carry for a layer yet`)
  return {
    ...design,
    components: byName(all.map((d) => d.components), componentKey),
    pages,
    layouts: Object.assign({}, ...[...all].reverse().map((d) => d.layouts)) as Record<string, string>,
    app: all.find((d) => d.app)?.app,
    error: all.find((d) => d.error)?.error,
    routerOptions: all.find((d) => d.routerOptions)?.routerOptions,
    // Nuxt runs a layer's plugins before the app's: the farthest layer's first.
    plugins: byName([...all].map((d) => d.plugins), (p) => p.name).sort((a, b) => layerRank(all, b.file) - layerRank(all, a.file)),
    middleware: byName(all.map((d) => d.middleware), (m) => m.name),
    problems,
    layers: layers.map((l) => l.root),
  }
}

/** How far a file's folder is from the design: 0 the design itself, 1 its nearest layer… */
function layerRank(all: DesignScan[], file: string): number {
  const i = all.findIndex((d) => file.startsWith(`${d.root}/`))
  return i < 0 ? 0 : i
}

/** A layer's name in messages: its folder's name. */
export function layerName(root: string): string {
  return basename(root)
}

const stripComments = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:'"`])\/\/.*$/gm, '$1')

// What a module-level declaration is that one process would share between sites (the line starts at
// column 0, as in formatted code): `let`/`var`; a Map, Set, WeakMap, WeakSet, WeakRef or Array; an empty
// array or object literal (they are there to be filled); a ref, reactive or shallowRef. `as const`
// and Object.freeze are constants, and so is an UPPER_CASE Set/Map built from a written-out list.
const STATE_RE = /^(?:export\s+)?(?:(let|var)\s+(\w+)|const\s+(\w+)(?:\s*:[^=\n]+)?\s*=\s*(new\s+(?:Map|Set|WeakMap|WeakSet|WeakRef|Array)\b|Array\s*\(|\[\s*\]|\{\s*\}|(?:ref|reactive|shallowRef|shallowReactive)\s*[(<]))/
const SHARED_OK = /tinyzoo:\s*shared-ok/

/** The shared state at the top of a module's code (of a .vue file: its plain `<script>`, not `<script setup>`, whose top is per component). */
export function moduleState(source: string, vue = false): { name: string; what: string }[] {
  let code = source
  if (vue) code = [...source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].filter((m) => !/\bsetup\b/.test(m[1]!)).map((m) => m[2]).join('\n')
  const lines = code.split('\n')
  const bare = stripComments(code).split('\n')
  const out: { name: string; what: string }[] = []
  bare.forEach((line, i) => {
    const m = STATE_RE.exec(line)
    if (!m) return
    if (/\bas const\b|Object\.freeze\(/.test(line)) return
    // A lookup table: an UPPER_CASE name set from a list written out (`const KINDS = new Set(['a', 'b'])`).
    if (m[3] && /^[A-Z][A-Z0-9_]*$/.test(m[3]) && /^\s*\(\s*\[\s*[^\]\s]/.test(line.slice(m.index + m[0].length))) return
    if (SHARED_OK.test(lines[i]!) || (i > 0 && SHARED_OK.test(lines[i - 1]!))) return
    out.push(m[1] ? { name: m[2]!, what: m[1] } : { name: m[3]!, what: m[4]!.replace(/\s*[(<]$/, '').replace(/\s+/g, ' ') })
  })
  return out
}

/**
 * What a design's code does that an enclosure cannot carry: paths from the process's working
 * folder (it is the enclosure's, not the site's) and module-level state in its server files (one
 * copy for every site of the process).
 */
export function codeProblems(d: Pick<DesignScan, 'id' | 'root'>): string[] {
  const problems: string[] = []
  const files = [
    ...filesUnder(join(d.root, 'app'), (n) => scriptFile(n) || n.endsWith('.vue')).map((r) => join(d.root, 'app', r)),
    ...filesUnder(join(d.root, 'server'), scriptFile).map((r) => join(d.root, 'server', r)),
  ]
  for (const file of files) {
    const rel = relative(d.root, file).split(sep).join('/')
    if (rel.startsWith('server/db/')) continue
    const code = readFileSync(file, 'utf8')
    if (/\bprocess\.cwd\s*\(/.test(code)) problems.push(`design "${d.id}": ${rel} reads process.cwd(), which in an enclosure is the enclosure's folder, not the site's`)
    for (const hit of moduleState(code, file.endsWith('.vue'))) {
      problems.push(`design "${d.id}": ${rel} keeps \`${hit.name}\` at module level (${hit.what}), which an enclosure would share between all its sites; keep it per site (cmsSiteScoped), per request or per component, or mark it \`// tinyzoo: shared-ok <why>\` when it is never changed`)
    }
    if (rel.startsWith('server/') && /\buseNitroApp\s*\(/.test(stripComments(code))) {
      problems.push(`design "${d.id}": ${rel} calls useNitroApp(), which gives the raw Nitro app (its hooks and router act for every site); a server plugin gets a guarded nitroApp as its argument, and a handler has no need of one`)
    }
  }
  return problems
}

/**
 * The static page addresses of a design's pages (as `scanPages` or Nuxt's page list give them,
 * paths relative to the design): what @nuxtjs/sitemap lists from `nuxt:pages` for a site built
 * alone. Not dynamic (`:slug`), not a catch-all, and not a page that says `sitemap: false` or a
 * robots rule that keeps it from search engines in its `definePageMeta`.
 */
export function staticPagePaths(pages: { path: string; meta?: Record<string, any>; children?: any[] }[]): string[] {
  const out = new Set<string>()
  const noindex = (r: unknown) => r === false || (typeof r === 'string' && /\b(noindex|none)\b/.test(r)) || (!!r && typeof r === 'object' && ((r as any).index === false || (r as any).indexable === false))
  const walk = (list: typeof pages, base: string) => {
    for (const p of list) {
      const joined = p.path.startsWith('/') ? p.path : `${base.replace(/\/$/, '')}/${p.path}`
      const loc = joined.replace(/\/+$/, '') || '/'
      const hidden = p.meta?.sitemap === false || noindex(p.meta?.robots)
      if (!hidden && !/[:*()]/.test(loc)) out.add(loc)
      if (p.children?.length) walk(p.children, loc)
    }
  }
  walk(pages, '')
  return [...out]
}

/**
 * Where a design looks a component up by a string, which in an enclosure finds nothing: its global
 * components (app/components/global) are registered with the design's prefix there (`BlockHero` of
 * design `alpha` is `<AlphaBlockHero>`), so `resolveComponent('BlockHero')`, `<component :is="'BlockHero'">`
 * and a name put together (`'Block' + type`) come back empty and the page draws nothing. Returns one
 * warning per place, with the file and line. Only a warning: a lookup of a component Nuxt finds by
 * another way, or one that is imported, is fine.
 */
export function stringLookupWarnings(d: { id: string; root: string }): string[] {
  const app = join(d.root, 'app')
  const globals = filesUnder(join(app, 'components', 'global'), (n) => n.endsWith('.vue') && !/\.(client|server)\.vue$/.test(n))
    .map((rel) => componentName(`global/${rel}`))
  if (!globals.length) return []
  const prefix = pascalId(d.id)
  const hint = `import the component, or look it up with the design's prefix (\`resolveComponent('${prefix}${globals[0]}')\`)`
  const names = new Set(globals)
  const startsLike = (head: string) => !!head && globals.some((g) => g.startsWith(head)) && !names.has(head)
  const headOf = (arg: string) => /^(?:(["'`])([A-Za-z][\w-]*)(?:\1\s*\+|\$\{))/.exec(arg)?.[2]
  const warnings: string[] = []
  for (const rel of filesUnder(app, (n) => scriptFile(n) || n.endsWith('.vue'))) {
    const code = stripComments(readFileSync(join(app, rel), 'utf8'))
    const seen = new Set<number>()
    const report = (index: number, what: string) => {
      const line = code.slice(0, index).split('\n').length
      if (seen.has(line)) return
      seen.add(line)
      warnings.push(`design "${d.id}": app/${rel}:${line} looks a component up by name (${what}); in an enclosure its global components are named \`${prefix}…\`, so this finds nothing and may draw an empty page: ${hint}`)
    }
    // resolveComponent('BlockHero'), or a name made at run time (`'Block' + type`, `Block${type}`).
    for (const m of code.matchAll(/(?<![\w$.])resolveComponent\s*\(\s*([^)]*)\)/g)) {
      const arg = m[1]!.trim()
      const lit = /^(["'`])([^"'`$+]*)\1$/.exec(arg)
      if (lit) { if (names.has(lit[2]!)) report(m.index!, `resolveComponent('${lit[2]}')`) }
      else if (startsLike(headOf(arg) ?? '')) report(m.index!, `resolveComponent(${arg})`)
    }
    if (!rel.endsWith('.vue')) continue
    // <component is="BlockHero"> / :is="'BlockHero'" / :is="'Block' + type" / :is="`Block${type}`"
    for (const m of code.matchAll(/<component\b[^>]*?\s(:?)is\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      const bound = m[1] === ':'
      const raw = (m[2] ?? m[3] ?? '').trim()
      const lit = bound ? /^(["'`])([^"'`$+]*)\1$/.exec(raw)?.[2] : raw
      const head = bound ? headOf(raw) : undefined
      if (lit && (names.has(lit) || names.has(pascalId(lit)))) report(m.index!, `<component :is="'${lit}'">`)
      else if (head && startsLike(pascalId(head))) report(m.index!, `<component :is="${raw}">`)
    }
  }
  return warnings
}

/** What would go wrong if these designs were built into one enclosure: mistakes stop the build, oddities are warnings. */
export function checkDesigns(designs: DesignScan[]): { errors: string[]; warnings: string[] } {
  const errors: string[] = []
  const warnings: string[] = []
  const ids = new Set<string>()
  const routes = new Map<string, string>()
  const og = new Map<string, { id: string; file: string }>()
  const namedMiddleware = new Map<string, { id: string; file: string }>()
  for (const d of designs) {
    if (!/^[a-z][a-z0-9-]{0,39}$/.test(d.id)) errors.push(`design "${d.id}": an id is 1 to 40 characters of a-z, 0-9 and -, starting with a letter (it is the content model's name)`)
    if (d.id === 'default') errors.push('design "default": the name is taken (it is the model of an app\'s own cms.config.ts)')
    if (ids.has(d.id)) errors.push(`the design "${d.id}" is listed twice`)
    ids.add(d.id)
    errors.push(...d.problems)
    for (const h of d.handlers) {
      const key = `${h.method ?? '*'} ${h.route}`
      const other = routes.get(key)
      if (other) errors.push(`two designs answer ${key}: ${other} and ${d.id}`)
      routes.set(key, d.id)
    }
    // (one file that several designs have from a layer they share is no clash)
    for (const c of d.components.filter((c) => c.kind === 'og')) {
      const other = og.get(c.name)
      if (other && other.file !== c.file) errors.push(`two designs have a share-image component named ${c.name} (${other.id} and ${d.id}); nuxt-og-image finds them by name`)
      if (!other) og.set(c.name, { id: d.id, file: c.file })
    }
    for (const m of d.middleware.filter((m) => !m.global)) {
      const other = namedMiddleware.get(m.name)
      if (other && other.file !== m.file) errors.push(`two designs have a route middleware named ${m.name} (${other.id} and ${d.id}); pages name it`)
      if (!other) namedMiddleware.set(m.name, { id: d.id, file: m.file })
    }
    warnings.push(...stringLookupWarnings(d))
    if (!d.pages.length) warnings.push(`design "${d.id}": no pages of its own (app/pages); it has nothing to draw`)
  }
  return { errors, warnings }
}

// `_resolveComponent("SiteHeader")`, as the Vue compiler writes a component it does not see
// imported (the same calls Nuxt's own component loader rewrites).
const RESOLVE_RE = /(?<=[\s(=;,])_?resolveComponent\d*\s*\(\s*(["'`])([^'"`]+)\1[^)]*\)/g
const LAZY_PLAIN_RE = /^(?:Lazy|lazy-)/
const LAZY_RE = /^(?:Lazy|lazy-)(?:(?:Idle|Visible|Interaction|MediaQuery|If|Never|Time)_?)?/

/**
 * Turn the design's own components, used by name in one of its files, into direct imports of
 * that design's files: inside a design, `<SiteHeader>` is its own. `<LazySiteHeader>` becomes an
 * async component of the same file. Other names (`CmsImage`, `UButton`) are left to Nuxt.
 * Returns whether anything changed; the imports go to the top of `s`.
 */
export function rewriteComponents(s: MagicString, code: string, own: Map<string, string>): boolean {
  const imports = new Map<string, string>()
  const lazy = new Map<string, string>()
  for (const match of code.matchAll(RESOLVE_RE)) {
    const name = match[2]!
    const isLazy = LAZY_RE.test(name)
    // A Lazy name is the component's own name behind `Lazy` first (`LazyTimeline` is `Timeline`, not
    // `line` behind the `Time` hydration word), and only then with a hydration word taken off.
    const target = isLazy ? (own.get(name.replace(LAZY_PLAIN_RE, '')) ?? own.get(name.replace(LAZY_RE, ''))) : own.get(name)
    if (!target) continue
    const table = isLazy ? lazy : imports
    let local = table.get(target)
    if (!local) {
      local = `__tz_${isLazy ? 'lazy' : 'component'}_${table.size}`
      table.set(target, local)
    }
    s.overwrite(match.index!, match.index! + match[0].length, local)
  }
  if (!imports.size && !lazy.size) return false
  const head = [...imports].map(([target, local]) => `import ${local} from ${JSON.stringify(target)};\n`)
  if (lazy.size) {
    head.push('import { defineAsyncComponent as __tz_async } from "vue";\n')
    for (const [target, local] of lazy) head.push(`const ${local} = __tz_async(() => import(${JSON.stringify(target)}));\n`)
  }
  s.prepend(head.join(''))
  return true
}

/**
 * The design's own aliases in its files: `~/lib/x` and `@/lib/x` are its app/ folder, `~~/x` and
 * `@@/x` its root, as in the site's own build (not the enclosure's). In import and export
 * statements and dynamic imports.
 */
export function rewriteAliases(s: MagicString, code: string, root: string): boolean {
  let changed = false
  const re = /((?:\bfrom|\bimport)\s*\(?\s*)(["'])(~~|@@|~|@)\/([^"']*)\2/g
  for (const m of code.matchAll(re)) {
    const base = m[3] === '~~' || m[3] === '@@' ? root : join(root, 'app')
    const start = m.index! + m[1]!.length
    s.overwrite(start, start + m[0].length - m[1]!.length, JSON.stringify(join(base, m[4]!)))
    changed = true
  }
  return changed
}

/** The check in a guard: is the work's design one of these? */
function designTest(designs: string | string[], call: string): string {
  return typeof designs === 'string' || designs.length === 1
    ? `${call} !== ${JSON.stringify(typeof designs === 'string' ? designs : designs[0])}`
    : `!${JSON.stringify(designs)}.includes(${call})`
}

/**
 * A server handler or middleware of a design that runs only on that design's sites (a handler
 * answers 404 elsewhere). A layer's is carried once for all the designs that extend it.
 */
export function guardCode(design: string | string[], file: string, kind: 'handler' | 'middleware', runtime: string): string {
  const who = typeof design === 'string' ? design : design.join(', ')
  return [
    `// Generated by tinyzoo's designs module: the ${kind} of ${who}, for their sites only.`,
    "import { createError, defineEventHandler } from 'h3'",
    `import { enclosureDesignOf } from ${JSON.stringify(`${runtime}/server/state`)}`,
    `import handler from ${JSON.stringify(file)}`,
    '',
    'export default defineEventHandler((event) => {',
    `  if (${designTest(design, 'enclosureDesignOf(event)')}) ${kind === 'handler' ? "throw createError({ statusCode: 404, statusMessage: 'Not found' })" : 'return'}`,
    '  return handler(event)',
    '})',
    '',
  ].join('\n')
}

/** A Nitro plugin of a design (or of a layer, for the designs that extend it) whose hooks run only for those designs' sites. */
export function serverPluginCode(design: string | string[], file: string, runtime: string): string {
  const who = typeof design === 'string' ? design : design.join(', ')
  return [
    `// Generated by tinyzoo's designs module: a server plugin of ${who}, its hooks for their sites only.`,
    "import { defineNitroPlugin } from 'nitropack/runtime'",
    `import { designNitroApp } from ${JSON.stringify(`${runtime}/server/state`)}`,
    `import plugin from ${JSON.stringify(file)}`,
    '',
    `export default defineNitroPlugin((nitroApp) => plugin(designNitroApp(nitroApp, ${JSON.stringify(typeof design === 'string' || design.length !== 1 ? design : design[0])}, ${JSON.stringify(file)})))`,
    '',
  ].join('\n')
}

/**
 * The content types of a design whose names take the prefix of a site's own types (`custom_`,
 * tinyzoo's CUSTOM_PREFIX): such a design leaves no room for them, and its blocks of a site's own
 * types would read its own collections. `names` are the names of the design's content model.
 */
export function customPrefixProblems(design: string, names: string[], prefix: string): string[] {
  return names.filter((n) => n.startsWith(prefix)).map((n) => `design "${design}": its content type "${n}" starts with "${prefix}", the prefix of the types a site makes for itself; rename it`)
}

/** The names of the content types a config exports (`defineEntity`, `defineSingleton`, `definePages`…). */
export function exportedTypeNames(config: Record<string, unknown>): string[] {
  const names = new Set<string>()
  for (const v of Object.values(config ?? {})) {
    if (v && typeof v === 'object' && (v as { __cms?: unknown }).__cms === 'entity' && typeof (v as { name?: unknown }).name === 'string') names.add((v as { name: string }).name)
  }
  return [...names]
}
