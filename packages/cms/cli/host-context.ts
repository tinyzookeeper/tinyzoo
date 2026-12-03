/**
 * `tinyzoo host context <build folder> --out <dir> [--fetch-over <size>] [--s3 <PREFIX>] [--hours <n>]`
 * (experimental, docs/enclosures-plan.md 10.18).
 *
 * A finished host build is a Docker build context, but a big one: the designs' tarballs in packs/ and,
 * before this command, every design unpacked as well. A host that refuses big uploads needs a small
 * folder. This writes one: only what the Dockerfile needs, never node_modules, .nuxt, .output, designs/
 * (the Dockerfile makes it again, host-designs.mjs) or .env files.
 *
 * With `--fetch-over`, a tarball at or above that size is not carried: it goes to the build's bucket
 * (named by environment variables with the prefix `--s3`, default TZ_BUILD_S3) under a name made of its
 * sha256, and the Dockerfile downloads it before the install with a signed address that is valid for
 * `--hours`. The link expires on purpose: the host's build has no environment and no secrets to read the
 * bucket with, and its objects are private, so a signed address (7 days at most) is all there is. The
 * context is made right before each deploy.
 *
 * The pure parts (`parseContextArgs`, `parseSize`, `contextEntries`, `insertPackDownloads`,
 * `bucketFromEnv`, the download script) are unit tested, the bucket part against a real MinIO.
 */
import { cpSync, createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { COPY_SKIP, DESIGNS_SCRIPT, HostError, type HostIo } from './host'

export const CONTEXT_RECORD = 'host-context.json'
export const FETCH_SCRIPT = 'host-fetch.mjs'
export const DEFAULT_S3_PREFIX = 'TZ_BUILD_S3'
export const DEFAULT_HOURS = 24
export const MAX_HOURS = 168
/** Above this a context is likely to be refused by a host with an upload cap (Pushbase: 150 to 230 MB). */
export const WARN_BYTES = 100 * 1024 * 1024

export const CONTEXT_USAGE = 'usage: tinyzoo host context <build folder> --out <dir> [--fetch-over <size>] [--s3 <PREFIX>] [--hours <n>]   (experimental)'

// ── the arguments ────────────────────────────────────────────────────────────

export interface ContextArgs {
  build: string
  out: string
  /** Bytes: a pack at or above this goes to the bucket. */
  fetchOver?: number
  s3: string
  hours: number
}

/** `50MB`, `1.5 GB`, `800KB` or a number of bytes; KB, MB and GB are 1024 based (as `du` counts). */
export function parseSize(text: string): number {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(b|kb|mb|gb)?\s*$/i.exec(text)
  if (!m) throw new HostError(`"${text}" is not a size (use 50MB, 1.5GB, 800KB or a number of bytes).`, 2)
  const unit = { b: 1, kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3 }[(m[2] ?? 'b').toLowerCase() as 'b']
  return Math.round(Number(m[1]) * unit)
}

export function formatSize(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${bytes} B`
}

export function parseContextArgs(argv: string[], cwd: string): ContextArgs {
  let build: string | undefined
  let out: string | undefined
  let fetchOver: number | undefined
  let s3 = DEFAULT_S3_PREFIX
  let hours = DEFAULT_HOURS
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!
    const value = (name: string) => {
      if (a === name) { const v = argv[++i]; if (!v || v.startsWith('--')) throw new HostError(`${name} needs a value.`, 2); return v }
      return a.slice(name.length + 1)
    }
    if (a === '--out' || a.startsWith('--out=')) out = value('--out')
    else if (a === '--fetch-over' || a.startsWith('--fetch-over=')) fetchOver = parseSize(value('--fetch-over'))
    else if (a === '--s3' || a.startsWith('--s3=')) {
      s3 = value('--s3')
      if (!/^[A-Z][A-Z0-9_]*$/.test(s3)) throw new HostError(`--s3 is the prefix of the environment variables (capitals, digits and _, like ${DEFAULT_S3_PREFIX}), got "${s3}".`, 2)
    }
    else if (a === '--hours' || a.startsWith('--hours=')) {
      const raw = value('--hours')
      hours = Number(raw)
      if (!/^\d+$/.test(raw) || hours < 1 || hours > MAX_HOURS) throw new HostError(`--hours is a whole number from 1 to ${MAX_HOURS} (a signed address lives 7 days at most), got "${raw}".`, 2)
    }
    else if (a.startsWith('--')) throw new HostError(`Unknown flag "${a}".\n${CONTEXT_USAGE}`, 2)
    else if (!build) build = a
    else throw new HostError(`Unexpected argument "${a}".\n${CONTEXT_USAGE}`, 2)
  }
  if (!build) throw new HostError(CONTEXT_USAGE, 2)
  if (!out) throw new HostError(`--out is needed: where the context goes.\n${CONTEXT_USAGE}`, 2)
  return { build: resolve(cwd, build), out: resolve(cwd, out), ...(fetchOver !== undefined ? { fetchOver } : {}), s3, hours }
}

// ── what goes into a context ─────────────────────────────────────────────────

/** The files of a host build that the Dockerfile reads, by name. */
const FILES = ['package.json', 'pnpm-lock.yaml', 'package-lock.json', '.npmrc', 'Dockerfile', '.dockerignore', 'nuxt.config.ts', 'cms.config.ts', 'tsconfig.json', 'host-build.json', 'host-build.lock.yaml', 'host-build.lock.json', DESIGNS_SCRIPT]
/** And the folders (packs/ is handled apart: some of its files may go to the bucket). */
const FOLDERS = ['app', 'templates', 'packages']

/** What of a build folder a context carries, as paths relative to it (a folder stands for its files); never `designs`, `node_modules`, `.nuxt`, `.output` or `.env*`. */
export function contextEntries(names: string[]): { files: string[]; folders: string[]; packs: boolean } {
  return {
    files: FILES.filter((f) => names.includes(f)),
    folders: FOLDERS.filter((f) => names.includes(f)),
    packs: names.includes('packs'),
  }
}

/** Walk a folder: the size of every file in it, relative to it. */
export function walk(dir: string, from = dir): { path: string; bytes: number }[] {
  const list: { path: string; bytes: number }[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, entry.name)
    if (entry.isDirectory()) list.push(...walk(abs, from))
    else list.push({ path: relative(from, abs), bytes: statSync(abs).size })
  }
  return list
}

/** A context's own marker; `--out` may only be a folder that has one (or is empty). */
export function isContextFolder(dir: string): boolean {
  return existsSync(join(dir, CONTEXT_RECORD))
}

/** Is `inner` the folder `outer` or somewhere inside it. */
export const isInside = (outer: string, inner: string) => inner === outer || inner.startsWith(outer.endsWith(sep) ? outer : outer + sep)

// ── the packs that go to the bucket ──────────────────────────────────────────

export interface PackFetch {
  /** The file in packs/. */
  file: string
  sha256: string
  /** A signed address that reads it. */
  url: string
}

export const sha256Of = (file: string): Promise<string> => new Promise((ok, fail) => {
  const hash = createHash('sha256')
  createReadStream(file).on('data', (c) => hash.update(c)).on('error', fail).on('end', () => ok(hash.digest('hex')))
})

/** The Dockerfile's download of the packs that are not in the context: after `COPY packs ./packs`, before the install. */
export function insertPackDownloads(dockerfile: string, fetches: PackFetch[], hours: number): string {
  const anchor = 'COPY packs ./packs'
  const lines = dockerfile.split('\n')
  const at = lines.indexOf(anchor)
  if (at < 0) throw new HostError(`The build's Dockerfile has no "${anchor}" line: it is from a host build that is too old for this command. Build the list again with \`tinyzoo host build\`.`)
  if (!lines.includes(`COPY ${DESIGNS_SCRIPT} ./`)) throw new HostError(`The build's Dockerfile does not make designs/ from the install (it has no ${DESIGNS_SCRIPT} step), so it needs designs/ in the context: build the list again with \`tinyzoo host build\`.`)
  if (!fetches.length) return dockerfile
  const quote = (v: string) => `'${v.replace(/'/g, `'\\''`)}'`
  const steps = [
    `# Packs that are too big for the upload come from the build's bucket, by a signed address made for this context (valid ${hours} h):`,
    '# the build has no environment to read the bucket with. sha256 is checked here and by the lockfile at the install.',
    `COPY ${FETCH_SCRIPT} ./`,
    ...fetches.map((f) => `RUN node ${FETCH_SCRIPT} ${quote(f.url)} ${quote(f.file)} ${f.sha256}`),
  ]
  lines.splice(at + 1, 0, ...steps)
  return lines.join('\n')
}

/** The script of those downloads: node alone. */
export function fetchScript(): string {
  return [
    '// Written by `tinyzoo host context` (experimental). node host-fetch.mjs <url> <file> <sha256>:',
    '// downloads a pack into packs/ and checks it.',
    "import { createHash } from 'node:crypto'",
    "import { mkdirSync, writeFileSync } from 'node:fs'",
    '',
    'const [url, file, sha256] = process.argv.slice(2)',
    'const stop = (why) => {',
    '  console.error(`The download of ${file} failed: ${why}`)',
    '  console.error("If the link is older than the --hours it was made for, make the context again with `tinyzoo host context`.")',
    '  process.exit(1)',
    '}',
    'let res',
    'try { res = await fetch(url) }',
    'catch (err) { stop(`${err?.message ?? err}`) }',
    'if (!res.ok) stop(`the bucket answered ${res.status}`)',
    'const bytes = Buffer.from(await res.arrayBuffer())',
    "if (createHash('sha256').update(bytes).digest('hex') !== sha256) stop('what came is not the file that was uploaded (sha256 differs)')",
    "mkdirSync('packs', { recursive: true })",
    "writeFileSync(`packs/${file}`, bytes)",
    '',
  ].join('\n')
}

// ── the bucket ───────────────────────────────────────────────────────────────

export interface BuildBucket {
  endpoint: string
  bucket: string
  region: string
  accessKeyId: string
  secretAccessKey: string
  forcePathStyle: boolean
}

/** The bucket a storage link hands over: `<P>_ENDPOINT`, `_BUCKET`, `_REGION`, `_ACCESS_KEY_ID`, `_SECRET_ACCESS_KEY`, `_FORCE_PATH_STYLE`. */
export function bucketFromEnv(env: Record<string, string | undefined>, prefix: string): BuildBucket {
  const get = (name: string) => env[`${prefix}_${name}`]?.trim() || undefined
  const missing = ['ENDPOINT', 'BUCKET', 'ACCESS_KEY_ID', 'SECRET_ACCESS_KEY'].filter((n) => !get(n))
  if (missing.length) throw new HostError(`--fetch-over needs the build bucket: ${missing.map((n) => `${prefix}_${n}`).join(', ')} ${missing.length === 1 ? 'is' : 'are'} not set (a storage link made with --key ${prefix} sets them).`)
  const endpoint = get('ENDPOINT')!.replace(/\/+$/, '')
  if (!/^https?:\/\/[^/]+$/.test(endpoint)) throw new HostError(`${prefix}_ENDPOINT must be an address like https://storage.example.com (got "${endpoint}").`)
  return {
    endpoint,
    bucket: get('BUCKET')!,
    region: get('REGION') ?? 'us-east-1',
    accessKeyId: get('ACCESS_KEY_ID')!,
    secretAccessKey: get('SECRET_ACCESS_KEY')!,
    // Path style unless it is switched off: most S3 compatible stores (and Pushbase's) are addressed that way.
    forcePathStyle: !/^(false|0|no)$/i.test(get('FORCE_PATH_STYLE') ?? ''),
  }
}

/** What the context needs of a bucket: so the unit tests need no server. */
export interface PackStore {
  describe: string
  has: (key: string) => Promise<boolean>
  put: (key: string, file: string) => Promise<void>
  /** A signed GET address for `seconds`. */
  url: (key: string, seconds: number) => Promise<string>
}

/** A pack's object: its sha256 is in the name, so a name that is there already holds the same bytes. */
export const packKey = (sha256: string, file: string) => `packs/${sha256}/${file}`

const SAFE_NAME = /^[A-Za-z0-9._-]+$/

export async function s3Store(b: BuildBucket): Promise<PackStore> {
  const { AwsClient } = await import('aws4fetch')
  // (a few tries for a network that hiccups, not aws4fetch's ten with growing pauses)
  const client = new AwsClient({ accessKeyId: b.accessKeyId, secretAccessKey: b.secretAccessKey, region: b.region, service: 's3', retries: 2 })
  const address = (key: string) => {
    if (key.split('/').some((p) => !p || p === '..' || !SAFE_NAME.test(p))) throw new HostError(`"${key}" cannot be the name of an object (a pack's file name uses letters, digits, . _ and - only).`)
    if (b.forcePathStyle) return `${b.endpoint}/${b.bucket}/${key}`
    const u = new URL(b.endpoint)
    return `${u.protocol}//${b.bucket}.${u.host}/${key}`
  }
  return {
    describe: `${b.endpoint} bucket ${b.bucket}`,
    async has(key) {
      const res = await client.fetch(address(key), { method: 'HEAD' })
      if (res.status === 404) return false
      if (!res.ok) throw new HostError(`The bucket (${b.endpoint}) answered ${res.status} to a HEAD of ${key}: check the key and the bucket name.`)
      return true
    },
    async put(key, file) {
      const res = await client.fetch(address(key), { method: 'PUT', body: readFileSync(file), headers: { 'content-type': 'application/gzip' } })
      if (!res.ok) throw new HostError(`The bucket (${b.endpoint}) refused the upload of ${key}: ${res.status} ${(await res.text()).slice(0, 200)}`)
    },
    async url(key, seconds) {
      const u = new URL(address(key))
      u.searchParams.set('X-Amz-Expires', String(seconds))
      return (await client.sign(u.toString(), { method: 'GET', aws: { signQuery: true } })).url
    },
  }
}

// ── the command ──────────────────────────────────────────────────────────────

export interface ContextResult {
  out: string
  bytes: number
  /** Files of the context, relative to it. */
  files: string[]
  fetched: { file: string; bytes: number; sha256: string; key: string; uploaded: boolean }[]
  warnings: string[]
}

/** `tinyzoo host context`; `store` replaces the bucket named by the environment (tests). */
export async function hostContext(argv: string[], io: HostIo, store?: PackStore): Promise<ContextResult> {
  const args = parseContextArgs(argv, io.cwd)
  const { build, out } = args
  if (!existsSync(join(build, 'host-build.json'))) throw new HostError(`${build} is not a host build (it has no host-build.json): make one with \`tinyzoo host build\` first.`)
  const record = JSON.parse(readFileSync(join(build, 'host-build.json'), 'utf8')) as { built?: boolean }
  if (record.built === false) throw new HostError(`${build} was written with --no-build: nothing checked it. Build it first.`)
  if (isInside(build, out)) throw new HostError(`--out ${out} is inside the build folder ${build}: the context would carry itself. Use a folder outside it.`)
  if (isInside(out, build)) throw new HostError(`--out ${out} holds the build folder ${build}: the context would be written over it.`)
  if (existsSync(out) && readdirSync(out).length && !isContextFolder(out)) {
    throw new HostError(`${out} has files and is not an earlier context (it has no ${CONTEXT_RECORD}): this would delete what is in it. Use an empty or new folder for --out.`)
  }
  const entries = contextEntries(readdirSync(build))
  for (const need of ['package.json', 'Dockerfile']) if (!entries.files.includes(need)) throw new HostError(`${build} has no ${need}: it is not a finished host build.`)
  if (!entries.files.includes(DESIGNS_SCRIPT)) throw new HostError(`${build} has no ${DESIGNS_SCRIPT}: it was built by an older tinyzoo, and its Dockerfile needs designs/ in the context. Build the list again with \`tinyzoo host build\`.`)

  // Which packs leave the context.
  const packsDir = join(build, 'packs')
  const packs = entries.packs ? readdirSync(packsDir).filter((f) => statSync(join(packsDir, f)).isFile()).sort() : []
  const big = args.fetchOver === undefined ? [] : packs.filter((f) => statSync(join(packsDir, f)).size >= args.fetchOver!)
  const bucket = big.length ? store ?? await s3Store(bucketFromEnv(io.env, args.s3)) : undefined

  const fetched: ContextResult['fetched'] = []
  const fetches: PackFetch[] = []
  const warnings: string[] = []
  for (const file of big) {
    const abs = join(packsDir, file)
    const bytes = statSync(abs).size
    const sha256 = await sha256Of(abs)
    const key = packKey(sha256, file)
    const uploaded = !(await bucket!.has(key))
    if (uploaded) {
      io.log(`uploading ${file} (${formatSize(bytes)}) to ${bucket!.describe}`)
      await bucket!.put(key, abs)
    }
    else io.log(`${file} is in ${bucket!.describe} already (${key})`)
    fetches.push({ file, sha256, url: await bucket!.url(key, args.hours * 3600) })
    fetched.push({ file, bytes, sha256, key, uploaded })
  }

  // The folder: an earlier context is replaced whole.
  mkdirSync(out, { recursive: true })
  for (const name of readdirSync(out)) rmSync(join(out, name), { recursive: true, force: true })
  for (const f of entries.files) cpSync(join(build, f), join(out, f))
  for (const f of entries.folders) cpSync(join(build, f), join(out, f), { recursive: true, filter: (src) => !COPY_SKIP.test(relative(join(build, f), src)) })
  mkdirSync(join(out, 'packs'), { recursive: true })
  for (const f of packs) if (!big.includes(f)) cpSync(join(packsDir, f), join(out, 'packs', f))
  writeFileSync(join(out, 'Dockerfile'), insertPackDownloads(readFileSync(join(build, 'Dockerfile'), 'utf8'), fetches, args.hours))
  if (fetches.length) writeFileSync(join(out, FETCH_SCRIPT), fetchScript())
  writeFileSync(join(out, CONTEXT_RECORD), `${JSON.stringify({
    format: 'tinyzoo-host-context',
    version: 1,
    madeAt: new Date().toISOString(),
    // (what the Dockerfile's signed addresses are good for: after this, make the context again)
    ...(fetches.length ? { linksValidUntil: new Date(Date.now() + args.hours * 3600_000).toISOString() } : {}),
    fetched: fetched.map(({ file, bytes, sha256, key }) => ({ file, bytes, sha256, key })),
  }, null, 2)}\n`)

  const all = walk(out)
  const bytes = all.reduce((n, f) => n + f.bytes, 0)
  const rest = all.filter((f) => dirname(f.path) === 'packs').sort((a, b) => b.bytes - a.bytes)
  if (bytes > WARN_BYTES) {
    const names = rest.slice(0, 3).map((f) => `${basename(f.path)} ${formatSize(f.bytes)}`).join(', ')
    warnings.push(`The context is ${formatSize(bytes)}, above ${formatSize(WARN_BYTES)}: a host with an upload cap may refuse it.${names ? ` The biggest packs: ${names}.` : ''} \`--fetch-over <size>\` (like 50MB) keeps packs of that size out of it, in the build bucket.`)
  }
  io.log(`✓ context ${out}: ${all.length} files, ${formatSize(bytes)}${fetched.length ? `; ${fetched.length} pack${fetched.length === 1 ? '' : 's'} fetched from the bucket (links valid ${args.hours} h)` : ''}`)
  for (const w of warnings) io.log(`! ${w}`)
  return { out, bytes, files: all.map((f) => f.path).sort(), fetched, warnings }
}
