// The type check of one design of the one app: the types of the template's own files and the
// kit's, Vue templates included (vue-tsc 3), as strict as a template's own build checks them.
// (The kit is the template's layer in the designs module, not a Nuxt layer of the app: what a
// layer's helpers and components would be to Nuxt's own types is declared here.)
//
//   node templates/app/scripts/typecheck.mjs <id>      (a template's `pnpm typecheck` runs this)
//
// All designs in one TypeScript project would clash: each has its own `wordsOf`, `BlockOf` and
// <AtelierHero>. So each design gets a project of its own: the app prepared with only this design
// (in a build folder of its own, so several checks can run side by side), plus what Nuxt does
// for a template's own build and the one app does by itself at build time: the helpers of the
// design and of the kit (app/utils, app/composables) as globals, their components under the
// names their files use (the design's replace the kit's of a name), and `#site` as its folder.
//
// The block components take their props from the generated client (app/lib/cms-content.ts), so
// renaming a field in cms.config.ts and running the `cms:client` script makes the check fail
// wherever the old name is still read. Findings in tinyzoo's own files are tinyzoo's to keep right:
// only this design's files and the kit's are reported.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { delimiter, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const templatesDir = resolve(appDir, '..')
const kitDir = join(templatesDir, 'kit')
const id = process.argv[2]
if (!id || !existsSync(join(templatesDir, id, 'looks.ts'))) {
  console.error('usage: typecheck.mjs <template id>   (a folder of templates/ with looks.ts)')
  process.exit(2)
}
// tinyzoo's designs module reads a design's folder the way the app does at build time (it is TypeScript: jiti).
const tinyzooDir = dirname(createRequire(join(kitDir, 'package.json')).resolve('tinyzoo/package.json'))
const { createJiti } = createRequire(join(tinyzooDir, 'package.json'))('jiti')
const { scanDesign, withLayers } = await createJiti(import.meta.url, { interopDefault: true, fsCache: false }).import(join(tinyzooDir, 'designs', 'scan.ts'))
const { createUnimport, scanDirExports } = createRequire(join(kitDir, 'package.json'))('unimport')

const root = join(templatesDir, id)
const buildDir = join(appDir, '.nuxt-types', id)
const env = { ...process.env, TZ_DESIGNS: id, TZ_BUILD_DIR: buildDir, PATH: `${join(appDir, 'node_modules', '.bin')}${delimiter}${process.env.PATH ?? ''}` }
const run = (cmd, args) => spawnSync(cmd, args, { cwd: appDir, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024, shell: process.platform === 'win32' })

const prepared = run('nuxt', ['prepare'])
if (prepared.status !== 0) {
  process.stderr.write(`${prepared.stdout ?? ''}${prepared.stderr ?? ''}${prepared.error?.message ?? ''}`)
  process.exit(prepared.status ?? 1)
}

// ── the design's project, beside Nuxt's own ──
const out = join(buildDir, 'tz-types')
mkdirSync(out, { recursive: true })
const rel = (file) => { const r = relative(out, file).split('\\').join('/'); return r.startsWith('.') ? r : `./${r}` }
const noExt = (file) => file.replace(/\.(ts|mts|js|mjs)$/, '')

// Its helpers and the kit's, as Nuxt declares a template's own: globals. Where both have a name the
// design's wins (the kit's is left out), and both come before Nuxt's and Nitro's.
const scanHelpers = (dir) => scanDirExports(['app/composables', 'app/utils'].map((d) => join(dir, d)), { filePatterns: ['*.{ts,js,mjs,mts}', '*/index.{ts,js,mjs,mts}'] })
const own = await scanHelpers(root)
const taken = new Set(own.map((i) => i.as ?? i.name))
const helpers = [...own, ...(await scanHelpers(kitDir)).filter((i) => !taken.has(i.as ?? i.name))]
// (the vueTemplate addon declares them for Vue templates too, as Nuxt does)
const imports = await createUnimport({ imports: helpers, addons: { vueTemplate: true } }).generateTypeDeclarations({ resolvePath: (i) => rel(noExt(i.from)) })
// `import type { SiteForm } from '#imports'` names a helper file's types too: Nuxt's own `#imports`
// lists the files of its layers' folders, so the module is extended with these.
const named = helpers.map((i) => `export ${i.type ? 'type ' : ''}{ ${i.name}${i.as && i.as !== i.name ? ` as ${i.as}` : ''} } from ${JSON.stringify(rel(noExt(i.from)))}`)
writeFileSync(join(out, 'imports.d.ts'), `${imports}\ndeclare module '#imports' {\n${named.map((l) => `  ${l}`).join('\n')}\n}\n`)

// Its components and the kit's under the names their files use (a component of the design replaces
// the kit's of a name; one Nuxt itself declares is left as Nuxt's).
const nuxtComponents = readFileSync(join(buildDir, 'types', 'components.d.ts'), 'utf8')
const known = new Set([...nuxtComponents.matchAll(/^\s+'?(\w+)'?:/gm)].map((m) => m[1]))
// (a share-image component, `OgImage/…`, is declared by nuxt-og-image)
const components = withLayers(scanDesign(id, root), [scanDesign('kit', kitDir)]).components.filter((c) => c.kind !== 'og' && !known.has(c.name))
writeFileSync(join(out, 'components.d.ts'), [
  'declare module \'vue\' {',
  '  export interface GlobalComponents {',
  ...components.map((c) => `    '${c.name}': typeof import(${JSON.stringify(rel(c.file))})['default']`),
  '  }',
  '}',
  'export {}',
  '',
].join('\n'))
// The design's helpers come first: where a global name is declared twice, TypeScript keeps the
// first declaration, and the design's name must win over one of Nitro's server helpers (Event's
// `useEvent`), as it does in the template's own build (Nuxt lists its app's imports before Nitro's).
writeFileSync(join(out, 'nuxt.d.ts'), ['/// <reference path="./imports.d.ts" />', '/// <reference path="../nuxt.d.ts" />', '/// <reference path="./components.d.ts" />', 'export {}', ''].join('\n'))

// Nuxt's settings with this design's files, and `#site` as its folder. (`paths` replace those of
// the extended file, so Nuxt's are carried over, made absolute.)
const nuxtApp = JSON.parse(readFileSync(join(buildDir, 'tsconfig.app.json'), 'utf8'))
const paths = Object.fromEntries(Object.entries(nuxtApp.compilerOptions.paths ?? {}).map(([k, v]) => [k, v.map((p) => (isAbsolute(p) ? p : resolve(buildDir, p)))]))
paths['#site'] = [root]
paths['#site/*'] = [`${root}/*`]
writeFileSync(join(out, 'tsconfig.json'), JSON.stringify({
  extends: '../tsconfig.app.json',
  compilerOptions: { paths },
  include: [
    './nuxt.d.ts',
    `${root}/app/**/*`, `${root}/app/**/*.vue`, `${root}/looks.ts`, `${root}/texts/**/*`,
    `${kitDir}/app/**/*`, `${kitDir}/app/**/*.vue`, `${kitDir}/looks.ts`,
  ],
  exclude: (nuxtApp.exclude ?? []).map((p) => (isAbsolute(p) ? p : resolve(buildDir, p))),
}, null, 2))

// ── the check ──
const res = run('vue-tsc', ['--noEmit', '--pretty', 'false', '-p', join(out, 'tsconfig.json')])
// An error starts at the file name; its explanation continues on indented lines.
const mine = (file) => {
  const abs = resolve(appDir, file)
  return !abs.includes('node_modules') && (abs.startsWith(`${root}/`) || abs.startsWith(`${kitDir}/`))
}
const findings = []
let keep = false
for (const line of `${res.stdout}${res.stderr}`.split('\n')) {
  const m = /^(.+?)\(\d+,\d+\): error TS\d+/.exec(line)
  if (m) keep = mine(m[1])
  else if (/^\S/.test(line)) keep = false
  if (keep) findings.push(line)
}
if (findings.length) {
  console.error(findings.join('\n'))
  console.error(`\n✗ ${findings.filter((l) => /: error TS/.test(l)).length} type error(s) in ${id}'s files and the kit's`)
  process.exit(1)
}
if (res.status !== 0 && !/error TS/.test(`${res.stdout}${res.stderr}`)) {
  process.stderr.write(`${res.stdout}${res.stderr}`)
  process.exit(res.status ?? 1)
}
console.log(`✓ types ok (${id}'s own files and the kit's, in the one app)`)
