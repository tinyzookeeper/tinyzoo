// Which of a build's public files belong to one design (tinyzoo's designs module, experimental):
// a design's own chunk, the chunks only it reaches, its stylesheets, its fonts and images. Any
// host can ask for any address of the shared `/_nuxt/`, so a file that only one design's pages
// need must not answer on another design's sites (its names and texts would be readable there).
// Plain functions over names and graphs, so the unit specs test them without Nuxt
// (test/unit/designs-assets.spec.ts). docs/enclosures-plan.md, section 10.2 ("what is hidden").
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, posix, relative, sep } from 'node:path'
import { decodePath, parseURL, withLeadingSlash, withoutTrailingSlash } from 'ufo'

/** The file next to a built server (`.output/designs/`) that names who may fetch which public file. */
export const ASSET_OWNERS = '_assets.json'

/** Public file (path in the public folder, no leading slash) → the designs whose sites may fetch it. A file not listed is shared. */
export type AssetOwners = Record<string, string[]>

export interface AssetGraph {
  /** File → the files it names (a chunk's imports, its stylesheets and images, the names inside its text). */
  refs: Record<string, string[]>
  /** What every page loads: the app's entry, its stylesheets. Whatever these reach without going through a design's file is shared. */
  sharedRoots: string[]
  /** Design → its own files: its chunk, its stylesheets, every chunk whose source lies in the design's folder. */
  designRoots: Record<string, string[]>
}

/**
 * Who may fetch which file. A file the shared entry reaches (without going through a design's
 * root) is shared. A file reached only through design roots belongs to exactly those designs
 * (a chunk two designs both use is theirs, not the others'). A file nothing reaches stays
 * shared (error pages, build metadata). `warnings` lists every shared file that names a design's
 * root: the design's file is then not served to its own page's neighbours, and something that
 * should have stayed in the design's chunk leaked into the shared entry.
 */
export function assetOwners(graph: AssetGraph): { owners: AssetOwners; warnings: string[] } {
  const roots = new Set(Object.values(graph.designRoots).flat())
  const shared = new Set<string>()
  const warnings: string[] = []
  const queue = [...graph.sharedRoots]
  while (queue.length) {
    const file = queue.pop()!
    if (shared.has(file)) continue
    if (roots.has(file) && !graph.sharedRoots.includes(file)) continue
    shared.add(file)
    for (const next of graph.refs[file] ?? []) {
      if (roots.has(next) && !graph.sharedRoots.includes(next)) warnings.push(`the shared file ${file} names ${next}, which is a design's own`)
      else queue.push(next)
    }
  }
  const owners: AssetOwners = {}
  for (const [id, own] of Object.entries(graph.designRoots)) {
    const seen = new Set<string>()
    const walk = [...own]
    while (walk.length) {
      const file = walk.pop()!
      if (seen.has(file)) continue
      seen.add(file)
      for (const next of graph.refs[file] ?? []) walk.push(next)
    }
    for (const file of seen) {
      if (shared.has(file)) continue
      const list = (owners[file] ??= [])
      if (!list.includes(id)) list.push(id)
    }
  }
  for (const list of Object.values(owners)) list.sort()
  return { owners, warnings: [...new Set(warnings)].sort() }
}

/**
 * The id Nitro's static handler looks a request up by (nitropack/dist/runtime/internal/static.mjs),
 * made with the same ufo calls, so the guard and the handler never read one path two ways
 * (a trailing slash, `//host/path`, `http://host/path` and escapes all give the same id there).
 */
function nitroId(path: string): string {
  return decodePath(withLeadingSlash(withoutTrailingSlash(parseURL(path).pathname)))
}

/**
 * The shared files that name a design's own file, told apart by how it is known: from the build's
 * manifest (`manifest` holds only those refs: real imports, stop the build) or only from the text
 * scan of `graph` (a name found in a file's text, which can be a chance match: a warning).
 */
export function leakProblems(manifest: AssetGraph, merged: Record<string, string[]>): { errors: string[], warnings: string[] } {
  const errors = assetOwners(manifest).warnings
  const warnings = assetOwners({ ...manifest, refs: merged }).warnings.filter((w) => !errors.includes(w))
  return { errors, warnings }
}

/** The key of a request's path in the owners table (what the static handler of Nitro would look up). */
export function assetKey(path: string, baseURL = '/'): string {
  let id = nitroId(path)
  const base = baseURL.replace(/\/+$/, '')
  if (base && id.startsWith(`${base}/`)) id = id.slice(base.length)
  // Pre-compressed variants are looked up by the static handler next to the plain file.
  return id.replace(/^\/+/, '').replace(/\.(br|gz)$/, '')
}

/** Every key the static handler may serve a path from: the file itself, a folder's index.html, and their compressed copies. */
export function assetKeys(path: string, baseURL = '/'): string[] {
  const key = assetKey(path, baseURL)
  return [...new Set([key, key.replace(/\/index\.html$/, ''), `${key}/index.html`])]
}

/**
 * Whether a request of a site drawn in `design` (or of no design: '') may read the file at `path` (the request's path, query and all).
 * Without a table everything answers (development); a built server that has lost its table passes
 * `assetsDir` (the build's folder, `_nuxt`) and then no file under it answers, as no one can say whose it is.
 */
export function assetAllowed(owners: AssetOwners | undefined, path: string, design: string, baseURL = '/', assetsDir?: string): boolean {
  if (!owners) {
    if (assetsDir === undefined) return true
    const dir = assetsDir.replace(/^\/+|\/+$/g, '')
    return !assetKeys(path, baseURL).some((key) => key.startsWith(`${dir}/`))
  }
  return assetKeys(path, baseURL).every((key) => {
    const allowed = Object.hasOwn(owners, key) ? owners[key] : undefined
    return !allowed || allowed.includes(design)
  })
}

const TEXT = /\.(?:[cm]?js|css|json|html|svg|webmanifest)$/
const NAME = /[\w.-]+\.(?:[cm]?js|css|json|woff2?|ttf|otf|eot|png|jpe?g|gif|webp|avif|svg|ico|mp4|webm|pdf|txt|xml|webmanifest|map)\b/g

/** Every file under `dir`, as paths relative to it with `/`. */
export function listFiles(dir: string): string[] {
  const out: string[] = []
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const full = join(d, name)
      if (statSync(full).isDirectory()) walk(full)
      else out.push(relative(dir, full).split(sep).join('/'))
    }
  }
  if (existsSync(dir)) walk(dir)
  return out.sort()
}

/**
 * The names a built public folder's files hold of each other: every file name (without its folder)
 * found in the text of a script, stylesheet or JSON file points to the file(s) of that name. A
 * chunk names the chunks it imports (`./abc.js`), its stylesheets and images (the preload list),
 * a stylesheet its fonts. Two files of one name in different folders would be taken for each other,
 * which only ever makes a file more shared with its neighbours, never less.
 */
export function scanRefs(dir: string, files = listFiles(dir)): Record<string, string[]> {
  const byName = new Map<string, string[]>()
  for (const f of files) {
    const name = posix.basename(f)
    byName.set(name, [...(byName.get(name) ?? []), f])
  }
  const refs: Record<string, string[]> = {}
  for (const f of files) {
    if (!TEXT.test(f)) continue
    const text = readFileSync(join(dir, f), 'utf8')
    const found = new Set<string>()
    for (const m of text.matchAll(NAME)) {
      for (const target of byName.get(m[0]) ?? []) if (target !== f) found.add(target)
    }
    if (found.size) refs[f] = [...found]
  }
  return refs
}

/** Two reference tables as one (the build manifest's and the text scan's). */
export function mergeRefs(...tables: Record<string, string[]>[]): Record<string, string[]> {
  const out: Record<string, Set<string>> = {}
  for (const t of tables) for (const [k, v] of Object.entries(t)) for (const x of v) (out[k] ??= new Set()).add(x)
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v]]))
}
