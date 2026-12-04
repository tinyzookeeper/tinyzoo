#!/usr/bin/env node
// The upload folder for the account service that also seeds the hosted templates
// (cloud/Dockerfile.hosting), made so that Pushbase accepts it: the repo without the templates'
// demo photographs (templates/*/seed/media, about 160 MB; the platform refuses uploads above
// roughly 150 MB). The folder's Dockerfile downloads exactly those files while it builds, from the
// public GitHub repository at one commit, so what the app seeds is what that commit has.
//
//   node cloud/scripts/hosting-context.mjs [--out <folder>] [--ref <sha>]
//   node cloud/scripts/hosting-context.mjs --deploy <project> [--env production]
//
// Without --deploy it only writes the folder (default: a new temporary one) and says how big it is.
// The commit is HEAD, or --ref. It must be on origin (the build downloads it from there), and the
// photographs in the working tree must be that commit's: a changed, new or missing photograph is
// refused, because the app would seed another one than the one you see here. Everything else is
// packed as it is in the working tree, uncommitted changes included, never .env files.
// `PUSHBASE_CLI` overrides the Pushbase CLI version. Auth: PUSHBASE_TOKEN or ~/.config/pushbase/config.json.
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const args = process.argv.slice(2)
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback)
const fail = (message) => { console.error(`✗ ${message}`); process.exit(1) }
if (args.includes('--help') || args.includes('-h')) { console.error('usage: node cloud/scripts/hosting-context.mjs [--out <folder>] [--ref <sha>] [--deploy <project> [--env production]]'); process.exit(0) }

const git = (...a) => {
  const r = spawnSync('git', a, { cwd: root, encoding: 'utf-8', maxBuffer: 256 * 1024 * 1024 })
  if (r.status !== 0) fail(`git ${a.join(' ')} failed: ${r.stderr.trim()}`)
  return r.stdout
}
const MEDIA = ':(glob)templates/*/seed/media/**'
const isMedia = (f) => /^templates\/[^/]+\/seed\/media\//.test(f)

// The commit the photographs come from, and that origin has it.
const sha = git('rev-parse', '--verify', `${option('--ref', 'HEAD')}^{commit}`).trim()
git('fetch', '--quiet', 'origin')
if (!git('branch', '--remote', '--contains', sha).trim()) fail(`${sha.slice(0, 10)} is not on origin: push it first (the build downloads the photographs from GitHub at that commit), or give --ref a commit that is.`)
// The photographs here are that commit's.
const changed = [...git('diff', '--name-only', sha, '--', MEDIA).split('\n'), ...git('ls-files', '--others', '--exclude-standard', '--', MEDIA).split('\n')].filter(Boolean)
if (changed.length) fail(`${changed.length} photograph${changed.length === 1 ? '' : 's'} under templates/*/seed/media differ from commit ${sha.slice(0, 10)} (${changed.slice(0, 3).join(', ')}${changed.length > 3 ? ', …' : ''}): commit and push them, or pass --ref of a commit that has them as they are.`)

// What is packed: tracked and untracked-not-ignored files, as in scripts/deploy-site.mjs, without the photographs.
const files = git('ls-files', '--cached', '--others', '--exclude-standard', '--deduplicate', '-z').split('\0').filter(Boolean)
  .filter((f) => !/(^|\/)\.env(\..*)?$/.test(f) || /\.(example|sample|template)$/.test(f))
  .filter((f) => f !== 'Dockerfile' && existsSync(join(root, f)) && !isMedia(f))

const marker = '# @tinyzoo-seed-media'
const source = readFileSync(join(root, 'cloud', 'Dockerfile.hosting'), 'utf8')
if (!source.split('\n').includes(marker)) fail(`cloud/Dockerfile.hosting has no "${marker}" line to put the photographs' download in.`)
const fetchSteps = [
  '# The templates\' demo photographs, left out of the upload: exactly templates/*/seed/media of one commit.',
  `# ${sha}, the public repository tinyzookeeper/tinyzoo`,
  'RUN apk add --no-cache tar curl \\',
  `    && curl -fsSL https://codeload.github.com/tinyzookeeper/tinyzoo/tar.gz/${sha} \\`,
  `    | tar -xz --strip-components=1 --wildcards 'tinyzoo-${sha}/templates/*/seed/media/*'`,
].join('\n')
const dockerfile = source.split('\n').map((line) => (line === marker ? fetchSteps : line)).join('\n')

const out = option('--out') ? resolve(option('--out')) : mkdtempSync(join(tmpdir(), 'tinyzoo-hosting-'))
if (existsSync(out) && readdirSync(out).length) fail(`${out} is not empty.`)
mkdirSync(out, { recursive: true })
for (const f of files) {
  mkdirSync(dirname(join(out, f)), { recursive: true })
  cpSync(join(root, f), join(out, f), { verbatimSymlinks: true })
}
writeFileSync(join(out, 'Dockerfile'), dockerfile)

const measure = (dir) => readdirSync(dir, { withFileTypes: true }).reduce((sum, e) => {
  const p = join(dir, e.name)
  return sum + (e.isDirectory() ? measure(p) : lstatSync(p).size)
}, 0)
console.error(`context ${out}: ${files.length + 1} files, ${(measure(out) / 1048576).toFixed(1)} MB; photographs from ${sha}`)

if (args.includes('--deploy')) {
  const project = option('--deploy')
  if (!project || project.startsWith('-')) fail('--deploy needs a project')
  const run = spawnSync('npx', ['-y', process.env.PUSHBASE_CLI || 'pushbase@0.5.0', 'deploy', '--dir', out, '--preset', 'dockerfile', '--project', project, '--env', option('--env', 'production'), '--yes'], { stdio: 'inherit' })
  if (!option('--out')) rmSync(out, { recursive: true, force: true })
  process.exitCode = run.status ?? 1
}
