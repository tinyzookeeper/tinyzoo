// The template kit's build-time part. Two ways to build:
//
//  - A template's own build (templates/<id>, extending the kit's layer): the template is the app.
//    `#site` is its folder (the kit's files name the template's types through it), and its content
//    model keeps the prefix of a site's own types free.
//  - An enclosure that carries templates (tinyzoo's designs module, `tinyzooDesigns.designs` with
//    entries made by designs.ts): each template is a design that extends the kit's folder, and the
//    designs module does what makes it one (its own names, pages, chunk, stylesheets, guarded server
//    pieces). This module adds what only templates need: the checks of their looks, each look's
//    stylesheet put through what Tailwind does to a template's main.css, and Nuxt's asyncContext
//    (the kit's composables read the site's design after an `await`).
import { existsSync, readdirSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { addBuildPlugin, defineNuxtModule, useLogger } from '@nuxt/kit'
import { optimize } from '@tailwindcss/node'
import { lookIds } from './designs'

const kitDir = dirname(fileURLToPath(import.meta.url))
const real = (p: string) => (existsSync(p) ? realpathSync(p) : p)

/** A path of a designs-module entry: absolute, `~/` (the design's app/), `~~/` (its folder), or relative to the app. */
function entryPath(file: string, root: string, rootDir: string): string {
  if (isAbsolute(file)) return file
  if (file.startsWith('~~/') || file.startsWith('@@/')) return resolve(root, file.slice(3))
  if (file.startsWith('~/') || file.startsWith('@/')) return resolve(root, 'app', file.slice(2))
  return resolve(rootDir, file)
}

interface TemplateEntry { id: string; root: string; layers?: string[]; stylesheets?: Record<string, string> }

/** What would go wrong if these templates were carried together: mistakes stop the build, oddities are warnings. */
export function checkTemplates(templates: { id: string; root: string; stylesheets: Record<string, string> }[]): { errors: string[]; warnings: string[] } {
  const errors: string[] = []
  const warnings: string[] = []
  const lookOwner = new Map<string, string>()
  for (const t of templates) {
    if (!existsSync(join(t.root, 'looks.ts'))) errors.push(`design "${t.id}": ${t.root}/looks.ts is missing`)
    if (!existsSync(join(t.root, 'app', 'plugins', 'design.ts'))) errors.push(`design "${t.id}": app/plugins/design.ts is missing (defineTemplateDesign: the design the kit draws the site in)`)
    const looks = lookIds(t.root)
    if (!looks.length) errors.push(`design "${t.id}": no look (no folder in app/components besides global)`)
    for (const look of looks) {
      const other = lookOwner.get(look)
      if (other) errors.push(`the look "${look}" is in two designs: ${other} and ${t.id}`)
      lookOwner.set(look, t.id)
      if (!t.stylesheets[look] || !existsSync(t.stylesheets[look]!)) errors.push(`design "${t.id}": the look "${look}" has no stylesheet app/assets/css/${look}.css`)
    }
    // Every look has the same parts: a site keeps its content when it changes its look.
    const partsOf = (look: string) => new Set(readdirSync(join(t.root, 'app', 'components', look)).filter((f) => f.endsWith('.vue')).map((f) => f.replace(/\.vue$/, '')))
    const all = new Set(looks.flatMap((l) => [...partsOf(l)]))
    for (const look of looks) {
      const have = partsOf(look)
      const missing = [...all].filter((p) => !have.has(p))
      if (missing.length) warnings.push(`design "${t.id}": the look "${look}" has no ${missing.map((p) => `${p}.vue`).join(', ')}`)
    }
  }
  return { errors, warnings }
}

export default defineNuxtModule({
  meta: { name: 'tinyzoo-template-kit', configKey: 'templateKit' },
  async setup(_options, nuxt) {
    const logger = useLogger('tinyzoo')
    const entries = (((nuxt.options as { tinyzooDesigns?: { designs?: TemplateEntry[] } }).tinyzooDesigns?.designs) ?? [])
      .filter((e) => (e.layers ?? []).some((l) => real(resolve(nuxt.options.rootDir, l)) === real(kitDir)))

    if (!entries.length) {
      // A template's own build: the kit's own files name the template's through `#site` (`~` is the kit's folder in them).
      nuxt.options.alias['#site'] = nuxt.options.rootDir
      // A design keeps the prefix of a site's own types free (an enclosure checks every design; tinyzoo's designs module).
      const config = join(nuxt.options.rootDir, 'cms.config.ts')
      if (existsSync(config)) {
        const tinyzoo = dirname(createRequire(join(kitDir, 'package.json')).resolve('tinyzoo/package.json'))
        const { createJiti } = createRequire(join(tinyzoo, 'package.json'))('jiti') as { createJiti: (from: string, opts?: Record<string, unknown>) => { import: <T>(id: string) => Promise<T> } }
        const jiti = createJiti(import.meta.url, { interopDefault: true, fsCache: false })
        const scan = await jiti.import<{ customPrefixProblems: (d: string, names: string[], prefix: string) => string[]; exportedTypeNames: (c: Record<string, unknown>) => string[] }>(join(tinyzoo, 'designs', 'scan.ts'))
        const { CUSTOM_PREFIX } = await jiti.import<{ CUSTOM_PREFIX: string }>(join(tinyzoo, 'src', 'model-doc.ts'))
        const problems = scan.customPrefixProblems(nuxt.options.rootDir.split('/').pop()!, scan.exportedTypeNames(await jiti.import<Record<string, unknown>>(config)), CUSTOM_PREFIX)
        if (problems.length) throw new Error(`[tinyzoo] ${problems.join('\n[tinyzoo] ')}`)
      }
      return
    }

    // ── an enclosure that carries templates ──
    const templates = entries.map((e) => {
      const root = resolve(nuxt.options.rootDir, e.root)
      return { id: e.id, root, stylesheets: Object.fromEntries(Object.entries(e.stylesheets ?? {}).map(([k, v]) => [k, entryPath(v, root, nuxt.options.rootDir)])) }
    })
    const { errors, warnings } = checkTemplates(templates)
    for (const w of warnings) logger.warn(w)
    if (errors.length) throw new Error(`[tinyzoo] the templates cannot be carried:\n  ${errors.join('\n  ')}`)

    // The kit's composables ask for the site's design after an `await`: one process draws several designs at once.
    nuxt.options.experimental.asyncContext = true

    // Each look's stylesheet goes through what Tailwind does to the CSS of a template's own build,
    // where the look is part of main.css: nesting lowered for the same browsers, and a rule the
    // browsers would not take (a @keyframes inside a rule) left out. Then Vite and @nuxt/fonts
    // treat it as any stylesheet (the fonts' @font-face rules go into it).
    const lookFiles = new Set(templates.flatMap((t) => Object.values(t.stylesheets)))
    addBuildPlugin({
      vite: () => ({
        name: 'tinyzoo:look-css',
        enforce: 'pre',
        transform(code: string, id: string) {
          const [file, query = ''] = id.split('?')
          // Not `?url` or `?raw`: those are the modules that hand the file's address or text to the code.
          if (!lookFiles.has(file!) || /(^|&)(url|raw)(&|=|$)/.test(query)) return
          return { code: optimize(code, { file }).code, map: null }
        },
      }),
    })
    logger.info(`${templates.length} templates: ${templates.map((t) => `${t.id} (${Object.keys(t.stylesheets).join(', ')})`).join(', ')}`)
  },
})
