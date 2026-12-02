/**
 * `tinyzoo design pack [--id <id>] [--out <dir>]` (experimental, docs/enclosures-plan.md 5.5).
 *
 * Run in a custom site's root folder (a Nuxt 4 app extending `tinyzoo/layer`). Makes an npm
 * package tarball of the site as a *design*: the files a design needs, and a `tinyzoo` field in
 * its package.json with the design's id and what its nuxt.config.ts carries (the Nuxt modules
 * with their options, the stylesheets, the head). Nothing is written into the site except the
 * tarball in `--out` (default `.output/design/`), so the site builds alone as before.
 *
 * The functions that decide what is carried (`extractCarried`, `designIdOf`,
 * `designPackageJson`) are pure and exported for the unit spec.
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { createJiti } from 'jiti'
import { stringLookupWarnings } from '../designs/scan'

export class DesignPackError extends Error {
  /** 2 when the command was used wrongly, 1 otherwise. */
  code: number
  constructor(message: string, code = 1) {
    super(message)
    this.name = 'DesignPackError'
    this.code = code
  }
}

export const DESIGN_ID = /^[a-z][a-z0-9-]{0,39}$/

export const DESIGN_FORMAT = 'tinyzoo-design'

/** What the `design` command prints for a wrong call. */
export const DESIGN_USAGE = 'usage: tinyzoo design pack [--id <id>] [--version <v>] [--out <dir>]   (experimental)'

/** Keys of nuxt.config.ts that go into the package as they are (`app`, `runtimeConfig` and `build` carry one key each, below). */
const CARRIED_KEYS = ['css', 'site', 'fonts', 'icon', 'ogImage', 'colorMode', 'ui', 'linkChecker', 'skewProtection', 'sitemap', 'robots', 'schemaOrg', 'seo', 'image', 'cms'] as const
/** Keys that are read and dropped: the host sets them. */
const IGNORED_KEYS = ['compatibilityDate', 'devtools']
/** Keys that cannot be carried, and why. */
const REFUSED_KEYS: Record<string, string> = {
  hooks: 'hooks are code that runs for the whole build, not for one site',
  nitro: 'the server settings belong to the one host that serves every design',
  vite: 'the bundler settings belong to the one host build',
  routeRules: 'route rules are addresses of the whole host; a design owns pages, not rules',
  experimental: 'experimental Nuxt flags are one setting for the whole build',
  vue: 'the Vue compiler settings are one setting for the whole build',
  components: 'components are found in the design\'s own app/components folder',
  imports: 'auto-imports are found in the design\'s own app/composables and app/utils folders',
  pages: 'pages are found in the design\'s own app/pages folder',
  ssr: 'rendering mode is one setting for the whole build',
}

/** Framework packages: peers of a design package, installed once by the host. */
const FRAMEWORK = new Set(['nuxt', 'vue', 'vue-router', 'tinyzoo', '@tinyzoo/client', 'tailwindcss', 'drizzle-orm', 'pg'])
const FRAMEWORK_PATTERN = /^(@nuxt\/|@nuxtjs\/|nuxt-)/

/** Folders and files that are never in a design package. */
/** Left out wherever they are inside app/, server/ and public/ (only those folders are copied; a site's seed/, brand/ and scripts/ never are). */
const EXCLUDED_NAMES = new Set(['node_modules', '.nuxt', '.output', '.data', '.cms-uploads', '__tests__', '.git'])

const isPlain = (v: unknown): v is Record<string, unknown> => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false
  const proto = Object.getPrototypeOf(v)
  return proto === Object.prototype || proto === null
}

/** The paths of everything in `value` that is not plain data (a function, a RegExp, a class instance…). */
export function nonData(value: unknown, path: string, out: string[] = []): string[] {
  if (value === undefined || value === null || typeof value === 'string' || typeof value === 'boolean') return out
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) out.push(`${path} (a number that is not finite)`)
    return out
  }
  if (typeof value === 'function') { out.push(`${path} (a function)`); return out }
  if (typeof value === 'symbol' || typeof value === 'bigint') { out.push(`${path} (a ${typeof value})`); return out }
  if (Array.isArray(value)) { value.forEach((v, i) => nonData(v, `${path}[${i}]`, out)); return out }
  if (isPlain(value)) { for (const [k, v] of Object.entries(value)) nonData(v, `${path}.${k}`, out); return out }
  out.push(`${path} (${(value as object).constructor?.name ?? 'an object'}, not plain data)`)
  return out
}

export interface Carried {
  /** The Nuxt modules the config lists. */
  modules: string[]
  /** The carried values, in the shape of nuxt.config.ts (`app.head`, `runtimeConfig.public`, `build.transpile` nested as there). */
  nuxt: Record<string, unknown>
}

/**
 * What an enclosure carries from a site's nuxt.config.ts. Anything else stops with a message
 * that names the key and why; all problems are reported at once.
 */
export function extractCarried(config: unknown): Carried {
  if (!isPlain(config)) throw new DesignPackError('nuxt.config.ts must export a plain object (defineNuxtConfig({ … })), not a function.')
  const problems: string[] = []
  const nuxt: Record<string, unknown> = {}
  let modules: string[] = []

  for (const [key, value] of Object.entries(config)) {
    if (value === undefined) continue
    if (IGNORED_KEYS.includes(key)) continue
    if (key === 'extends') {
      const ok = Array.isArray(value) && value.length === 1 && value[0] === 'tinyzoo/layer'
      if (!ok) problems.push(`extends: must be exactly ['tinyzoo/layer'] (a design adds to the one shared layer, nothing else)`)
    }
    else if (key === 'modules') {
      if (!Array.isArray(value)) problems.push('modules: must be a list of module names')
      else {
        value.forEach((m, i) => {
          if (typeof m !== 'string') problems.push(`modules[${i}]: only module names (strings) are carried; give a module its options as a top-level key (fonts, icon, …), not as [name, options]`)
          else if (/^[./~]/.test(m)) problems.push(`modules[${i}]: "${m}" is a path in this site; only modules installed from npm are carried`)
        })
        modules = value.filter((m): m is string => typeof m === 'string' && !/^[./~]/.test(m))
      }
    }
    else if (key === 'app') {
      if (!isPlain(value)) problems.push('app: must be an object')
      else {
        for (const k of Object.keys(value)) if (k !== 'head' && value[k] !== undefined) problems.push(`app.${k}: only app.head is carried (the address, the page transitions and the rest are the host's)`)
        if (value.head !== undefined) nuxt.app = { head: value.head }
      }
    }
    else if (key === 'runtimeConfig') {
      if (!isPlain(value)) problems.push('runtimeConfig: must be an object')
      else {
        for (const k of Object.keys(value)) if (k !== 'public' && value[k] !== undefined) problems.push(`runtimeConfig.${k}: only runtimeConfig.public is carried; private settings come from the environment or the site's row`)
        if (value.public !== undefined) nuxt.runtimeConfig = { public: value.public }
      }
    }
    else if (key === 'build') {
      if (!isPlain(value)) problems.push('build: must be an object')
      else {
        for (const k of Object.keys(value)) if (k !== 'transpile' && value[k] !== undefined) problems.push(`build.${k}: only build.transpile is carried`)
        if (value.transpile !== undefined) nuxt.build = { transpile: value.transpile }
      }
    }
    else if ((CARRIED_KEYS as readonly string[]).includes(key)) nuxt[key] = value
    else if (key in REFUSED_KEYS) problems.push(`${key}: cannot be carried: ${REFUSED_KEYS[key]}`)
    else if (key.startsWith('$')) problems.push(`${key}: environment overrides cannot be carried; the host has its own`)
    else problems.push(`${key}: unknown to a design package, so it cannot be carried (carried: extends, modules, ${[...CARRIED_KEYS, 'app.head', 'runtimeConfig.public', 'build.transpile'].join(', ')})`)
  }

  for (const path of nonData(nuxt, 'nuxt.config.ts')) problems.push(`${path.replace(/^nuxt\.config\.ts\./, '')}: cannot be carried, a design package holds data, not code`)
  if (problems.length) {
    throw new DesignPackError(`nuxt.config.ts has what a design package cannot carry:\n${problems.map((p) => `  - ${p}`).join('\n')}`)
  }
  return { modules, nuxt: JSON.parse(JSON.stringify(nuxt)) as Record<string, unknown> }
}

/** The design's id: the flag, else package.json `tinyzoo.design`, else the package name without scope and a trailing `-web`. */
export function designIdOf(pkg: Record<string, any>, flag?: string): string {
  const fromField = isPlain(pkg.tinyzoo) && typeof pkg.tinyzoo.design === 'string' ? pkg.tinyzoo.design : undefined
  const fromName = typeof pkg.name === 'string' ? pkg.name.replace(/^@[^/]+\//, '').replace(/-web$/, '') : undefined
  const id = flag ?? fromField ?? fromName
  if (!id) throw new DesignPackError('No design id: pass --id <id>, or set a package name in package.json.', 2)
  if (!DESIGN_ID.test(id)) throw new DesignPackError(`The design id "${id}" must be 1-40 characters of a-z, 0-9 and -, starting with a letter (pass --id <id>).`, flag ? 2 : 1)
  if (id === 'default') throw new DesignPackError('"default" is the model of the host\'s own cms.config.ts and cannot be a design id (pass --id <id>).', flag ? 2 : 1)
  return id
}

/** The npm package name of an import specifier (`@nuxt/ui/foo` is `@nuxt/ui`). */
export function packageNameOf(spec: string): string {
  const parts = spec.split('/')
  return spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]!
}

/** Dev dependencies a design's build needs: icon sets, the share images' renderer, and TypeScript (Vue reads imported prop types with it). */
export const BUILD_TIME = /^(@iconify-json\/.+|satori|@resvg\/resvg-js|@resvg\/resvg-wasm|typescript)$/

const isFramework = (name: string, modules: Set<string>) => FRAMEWORK.has(name) || modules.has(name) || FRAMEWORK_PATTERN.test(name)

/**
 * The package.json of the design package: the name and version kept, no scripts or devDependencies,
 * the framework packages as peers (the host installs them once), the rest as dependencies, and the
 * `tinyzoo` field.
 */
/** The `overrides:` block of a pnpm-workspace.yaml: one level of `name: version` lines, quotes and comments allowed. */
export function workspaceOverrides(yaml: string): Record<string, string> {
  const out: Record<string, string> = {}
  let inside = false
  for (const raw of yaml.split(/\r?\n/)) {
    const line = raw.replace(/\s+#.*$/, '').replace(/^\s*#.*$/, '')
    if (!line.trim()) continue
    if (!/^\s/.test(line)) { inside = /^overrides:\s*$/.test(line); continue }
    if (!inside) continue
    const m = /^\s+(['"]?)(.+?)\1\s*:\s*(['"]?)(.*?)\3\s*$/.exec(line)
    if (m && m[4]) out[m[2]!] = m[4]
  }
  return out
}

/**
 * The versions the site forces on packages deep in its tree (pnpm `overrides` in package.json or
 * pnpm-workspace.yaml, npm `overrides`, yarn `resolutions`): the enclosure has to force them too, or
 * it builds with other versions than the site did. A `$name` points at the site's own range for it;
 * local paths cannot travel and are left out, each named in `dropped`.
 */
export function siteOverrides(pkg: Record<string, any>, workspaceYaml?: string): { overrides: Record<string, string>; dropped: string[] } {
  const flat = (o: unknown) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([, v]) => typeof v === 'string')) as Record<string, string>
  const all = { ...flat(pkg.resolutions), ...flat(pkg.overrides), ...flat(pkg.pnpm?.overrides), ...(workspaceYaml ? workspaceOverrides(workspaceYaml) : {}) }
  const own: Record<string, string> = { ...(pkg.devDependencies ?? {}), ...(pkg.dependencies ?? {}) }
  const overrides: Record<string, string> = {}
  const dropped: string[] = []
  for (const [name, value] of Object.entries(all)) {
    const range = value.startsWith('$') ? own[value.slice(1)] : value
    if (!range || /^(workspace:|link:|file:|portal:|\.{0,2}\/)/.test(range)) { dropped.push(`${name}: ${value}`); continue }
    overrides[name] = range
  }
  return { overrides, dropped }
}

export function designPackageJson(pkg: Record<string, any>, input: { id: string; modules: string[]; nuxt: Record<string, unknown>; version?: string; checkedWith?: Record<string, string>; overrides?: Record<string, string> }): Record<string, any> {
  if (typeof pkg.name !== 'string' || !pkg.name) throw new DesignPackError('package.json needs a "name".')
  const version = input.version ?? pkg.version
  if (typeof version !== 'string' || !version) throw new DesignPackError('package.json needs a "version" (the host list names it), or pass --version.')
  const deps: Record<string, string> = { ...(pkg.dependencies ?? {}) }
  const dev: Record<string, string> = pkg.devDependencies ?? {}
  const peers: Record<string, string> = { ...(pkg.peerDependencies ?? {}) }
  const modules = new Set(input.modules.map(packageNameOf))

  for (const name of Object.keys(deps)) {
    if (isFramework(name, modules)) { peers[name] = deps[name]!; delete deps[name] }
  }
  // What the build itself needs from the site's dev dependencies: icon sets (bundled by @nuxt/icon) and the share images' renderer.
  for (const [name, range] of Object.entries(dev)) {
    if (BUILD_TIME.test(name) && !(name in deps) && !(name in peers)) deps[name] = range
  }
  // A module the config lists is a peer even when the site only has it as a dev dependency.
  for (const name of modules) if (!peers[name]) peers[name] = dev[name] ?? deps[name] ?? '*'

  const range = pkg.dependencies?.tinyzoo ?? dev.tinyzoo
  if (!range) throw new DesignPackError('package.json does not depend on "tinyzoo"; a design extends tinyzoo/layer.')
  const tinyzooRange = /^(workspace:|file:|link:)/.test(range) ? '*' : range
  peers.tinyzoo = peers.tinyzoo ?? tinyzooRange

  const out: Record<string, any> = { ...pkg, version }
  for (const key of ['scripts', 'devDependencies', 'private', 'packageManager', 'pnpm', 'files', 'workspaces', 'resolutions', 'overrides']) delete out[key]
  out.dependencies = deps
  out.peerDependencies = peers
  // The exact versions the site was built and checked with (its node_modules): an enclosure installs these when its designs agree.
  const checkedWith = Object.fromEntries(Object.entries(input.checkedWith ?? {}).filter(([name]) => name in peers || name in deps))
  out.tinyzoo = { design: input.id, format: DESIGN_FORMAT, version: 1, tinyzoo: tinyzooRange, modules: input.modules, nuxt: input.nuxt, ...(Object.keys(checkedWith).length ? { checkedWith } : {}), ...(Object.keys(input.overrides ?? {}).length ? { overrides: input.overrides } : {}) }
  if (!Object.keys(deps).length) delete out.dependencies
  return out
}

/** nuxt.config.ts of a site, read as plain data through jiti (`defineNuxtConfig` is the identity). */
export async function readNuxtConfig(file: string): Promise<unknown> {
  const g = globalThis as Record<string, unknown>
  const had = g.defineNuxtConfig
  g.defineNuxtConfig = (c: unknown) => c
  try {
    const jiti = createJiti(file, { interopDefault: true, moduleCache: false, fsCache: false })
    return await jiti.import(file, { default: true })
  }
  catch (err: any) {
    throw new DesignPackError(`nuxt.config.ts could not be read: ${err?.message ?? err}`)
  }
  finally {
    if (had === undefined) delete g.defineNuxtConfig
    else g.defineNuxtConfig = had
  }
}

/** Is this name left out of the package? */
function excluded(name: string): boolean {
  return EXCLUDED_NAMES.has(name) || name.startsWith('.env') || /\.(spec|test)\.[cm]?[jt]sx?$/.test(name) || name === '.DS_Store'
}

/** Copy `src` to `dest`, leaving out what a design package never holds. */
function copyTree(src: string, dest: string) {
  cpSync(src, dest, { recursive: true, filter: (from) => !excluded(basename(from)) })
}

/** Put the design's files into `dir`. */
export function stageDesign(root: string, dir: string, pkg: Record<string, any>) {
  // Nuxt auto-imports shared/utils on its own, but a design carries only app/, server/ and public/:
  // what a page uses from shared/ would be missing in an enclosure.
  const shared = join(root, 'shared')
  if (existsSync(shared) && readdirSync(shared, { recursive: true, withFileTypes: true }).some((e) => e.isFile() && !excluded(e.name))) {
    throw new DesignPackError('shared/ is not carried by a design: move its code to app/utils (and import it by path in server files) or to server/utils.')
  }
  for (const folder of ['app', 'server', 'public']) if (existsSync(join(root, folder))) copyTree(join(root, folder), join(dir, folder))
  for (const file of ['cms.config.ts', 'nuxt.config.ts']) {
    if (!existsSync(join(root, file))) throw new DesignPackError(`${file} is not in ${root}: run this in a site's root folder.`)
    cpSync(join(root, file), join(dir, file))
  }
  for (const name of readdirSync(root)) if (/^README(\.[a-z]+)?$/i.test(name)) cpSync(join(root, name), join(dir, name))
  // The site's lockfile: an enclosure's first build starts from it (the versions the site was built and checked with).
  if (existsSync(join(root, 'pnpm-lock.yaml'))) cpSync(join(root, 'pnpm-lock.yaml'), join(dir, 'design-lock.yaml'))
  writeFileSync(join(dir, 'package.json'), `${JSON.stringify(pkg, null, 2)}\n`)
}

export interface DesignIo {
  cwd: string
  env: NodeJS.ProcessEnv
  log: (line: string) => void
}

export function parseDesignPackArgs(argv: string[]): { id?: string; out?: string; version?: string } {
  const args: { id?: string; out?: string; version?: string } = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!
    const take = (name: string) => {
      if (a === name) { const v = argv[++i]; if (!v || v.startsWith('--')) throw new DesignPackError(`${name} needs a value.`, 2); return v }
      return a.slice(name.length + 1)
    }
    if (a === '--id' || a.startsWith('--id=')) args.id = take('--id')
    else if (a === '--out' || a.startsWith('--out=')) args.out = take('--out')
    else if (a === '--version' || a.startsWith('--version=')) args.version = take('--version')
    else throw new DesignPackError(`Unknown argument "${a}".\n${DESIGN_USAGE}`, 2)
  }
  return args
}

/** `tinyzoo design <pack>`; returns the exit code. */
export async function designCommand(argv: string[], io: DesignIo): Promise<number> {
  try {
    if (argv[0] !== 'pack') throw new DesignPackError(DESIGN_USAGE, 2)
    const tarball = await packDesign(parseDesignPackArgs(argv.slice(1)), io)
    io.log(`✓ ${tarball}`)
    return 0
  }
  catch (err) {
    if (!(err instanceof DesignPackError)) throw err
    console.error(err.message.startsWith('usage:') ? err.message : `✗ ${err.message}`)
    return err.code
  }
}

/** Make the tarball; returns its path. */
/** The installed version of each dependency of the site (its node_modules), where there is one. */
export function installedVersions(root: string, names: string[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const name of names) {
    try { out[name] = String(JSON.parse(readFileSync(join(root, 'node_modules', name, 'package.json'), 'utf8')).version) }
    catch { /* not installed */ }
  }
  return out
}

export async function packDesign(args: { id?: string; out?: string; version?: string }, io: DesignIo): Promise<string> {
  const root = io.cwd
  const pkgFile = join(root, 'package.json')
  if (!existsSync(pkgFile)) throw new DesignPackError(`No package.json in ${root}: run this in a site's root folder.`)
  const pkg = JSON.parse(readFileSync(pkgFile, 'utf8')) as Record<string, any>
  const id = designIdOf(pkg, args.id)
  const configFile = ['nuxt.config.ts', 'nuxt.config.mts', 'nuxt.config.js'].map((f) => join(root, f)).find(existsSync)
  if (!configFile || !configFile.endsWith('nuxt.config.ts')) throw new DesignPackError('No nuxt.config.ts in this folder: run this in a site\'s root folder.')
  const carried = extractCarried(await readNuxtConfig(configFile))
  const out = resolve(root, args.out ?? '.output/design')
  // A site without a version of its own: a pre-release version from the time of packing (a site's package.json usually has none).
  let version = args.version
  if (!version && (typeof pkg.version !== 'string' || !pkg.version)) {
    version = `0.0.0-${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12)}`
    io.log(`package.json has no "version": the package is ${version} (pass --version to choose one)`)
  }
  const checkedWith = installedVersions(root, [...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})])
  const workspaceYaml = join(root, 'pnpm-workspace.yaml')
  const { overrides, dropped } = siteOverrides(pkg, existsSync(workspaceYaml) ? readFileSync(workspaceYaml, 'utf8') : undefined)
  for (const d of dropped) io.log(`override left out (a local path cannot travel with the design): ${d}`)
  const newPkg = designPackageJson(pkg, { id, ...carried, version, checkedWith, overrides })

  // Warnings only: a string lookup of a global component finds nothing in a shared app (some lookups are fine).
  for (const w of stringLookupWarnings({ id, root })) io.log(`warning: ${w.replace(/^design "[^"]*": /, '')}`)

  const stage = mkdtempSync(join(tmpdir(), 'tinyzoo-design-'))
  try {
    stageDesign(root, stage, newPkg)
    mkdirSync(out, { recursive: true })
    const res = spawnSync('npm', ['pack', '--pack-destination', out, '--ignore-scripts', '--json', '--silent'], { cwd: stage, encoding: 'utf8' })
    if (res.status !== 0) throw new DesignPackError(`npm pack failed:\n${res.stderr || res.stdout}`)
    let filename: string | undefined
    try { filename = (JSON.parse(res.stdout) as { filename: string }[])[0]?.filename } catch { /* read it from the folder below */ }
    if (!filename) filename = readdirSync(out).filter((f) => f.endsWith('.tgz')).sort((a, b) => statSync(join(out, b)).mtimeMs - statSync(join(out, a)).mtimeMs)[0]
    if (!filename) throw new DesignPackError('npm pack made no tarball.')
    io.log(`design "${id}" ${newPkg.name}@${newPkg.version} (experimental: the format may change in a minor release)`)
    return join(out, filename)
  }
  finally {
    rmSync(stage, { recursive: true, force: true })
  }
}
