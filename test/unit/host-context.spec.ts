import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DESIGNS_SCRIPT, HostError, renderDesignsScript, renderDockerfile } from '../../packages/cms/cli/host'
import {
  bucketFromEnv, contextEntries, CONTEXT_RECORD, fetchScript, FETCH_SCRIPT, hostContext, insertPackDownloads, isInside, packKey,
  parseContextArgs, parseSize, type PackStore,
} from '../../packages/cms/cli/host-context'

// `tinyzoo host context` (packages/cms/cli/host-context.ts) and the script that makes designs/ in the image.
// The bucket itself is tried against a real MinIO in test/api/s3-minio.spec.ts.

const tmp: string[] = []
const folder = () => { const d = mkdtempSync(join(tmpdir(), 'host-context-')); tmp.push(d); return d }
const put = (file: string, text: string | Buffer = '') => { mkdirSync(join(file, '..'), { recursive: true }); writeFileSync(file, text) }
afterEach(() => { for (const d of tmp.splice(0)) rmSync(d, { recursive: true, force: true }) })

describe('sizes', () => {
  it('reads KB, MB and GB (1024 based) and plain bytes', () => {
    expect(parseSize('50MB')).toBe(50 * 1024 * 1024)
    expect(parseSize('1.5 gb')).toBe(1.5 * 1024 ** 3)
    expect(parseSize('800KB')).toBe(800 * 1024)
    expect(parseSize('1234')).toBe(1234)
  })

  it('refuses what is not a size', () => {
    for (const bad of ['', 'big', '5TB', '-1MB', '5 M B']) expect(() => parseSize(bad), bad).toThrow(/not a size/)
  })
})

describe('the arguments', () => {
  it('needs a build folder and --out, and takes the defaults', () => {
    expect(() => parseContextArgs([], '/w')).toThrow(/usage/)
    expect(() => parseContextArgs(['build/x'], '/w')).toThrow(/--out is needed/)
    expect(parseContextArgs(['build/x', '--out', 'deploy/x'], '/w')).toEqual({ build: '/w/build/x', out: '/w/deploy/x', s3: 'TZ_BUILD_S3', hours: 24 })
  })

  it('reads --fetch-over, --s3 and --hours (1 to 168)', () => {
    const a = parseContextArgs(['b', '--out=o', '--fetch-over', '50MB', '--s3', 'MY_BUCKET', '--hours=168'], '/w')
    expect(a).toMatchObject({ fetchOver: 50 * 1024 * 1024, s3: 'MY_BUCKET', hours: 168 })
    expect(() => parseContextArgs(['b', '--out', 'o', '--hours', '169'], '/w')).toThrow(/1 to 168/)
    expect(() => parseContextArgs(['b', '--out', 'o', '--hours', '0'], '/w')).toThrow(/1 to 168/)
    expect(() => parseContextArgs(['b', '--out', 'o', '--s3', 'lower'], '/w')).toThrow(/prefix/)
    expect(() => parseContextArgs(['b', '--out', 'o', '--nope'], '/w')).toThrow(/Unknown flag/)
  })
})

describe('what a context carries', () => {
  it('only what the Dockerfile reads: never node_modules, .nuxt, .output, designs or .env files', () => {
    const names = ['package.json', 'pnpm-lock.yaml', '.npmrc', 'Dockerfile', '.dockerignore', 'nuxt.config.ts', 'cms.config.ts', 'tsconfig.json', 'host-build.json', 'host-build.lock.yaml', 'host-designs.mjs',
      'app', 'templates', 'packages', 'packs', 'designs', 'node_modules', '.nuxt', '.output', '.env', '.env.local', '.data', '.gitignore', 'notes.txt']
    const got = contextEntries(names)
    expect(got.files).toEqual(['package.json', 'pnpm-lock.yaml', '.npmrc', 'Dockerfile', '.dockerignore', 'nuxt.config.ts', 'cms.config.ts', 'tsconfig.json', 'host-build.json', 'host-build.lock.yaml', 'host-designs.mjs'])
    expect(got.folders).toEqual(['app', 'templates', 'packages'])
    expect(got.packs).toBe(true)
  })

  it('knows when one folder is inside another', () => {
    expect(isInside('/a/b', '/a/b')).toBe(true)
    expect(isInside('/a/b', '/a/b/c')).toBe(true)
    expect(isInside('/a/b', '/a/bc')).toBe(false)
  })
})

describe('the Dockerfile of a context', () => {
  const base = renderDockerfile('pnpm', undefined)
  const fetches = [
    { file: 'big-1.0.0.tgz', sha256: 'a'.repeat(64), url: 'https://s.example.com/b/packs/x/big-1.0.0.tgz?X-Amz-Signature=1&X-Amz-Expires=3600' },
    { file: 'other-2.0.0.tgz', sha256: 'b'.repeat(64), url: 'https://s.example.com/b/packs/y/other-2.0.0.tgz?X-Amz-Signature=2' },
  ]

  it('downloads each fetched pack after COPY packs and before the install', () => {
    const text = insertPackDownloads(base, fetches, 24)
    const lines = text.split('\n')
    const runs = lines.filter((l) => l.startsWith(`RUN node ${FETCH_SCRIPT} `))
    expect(runs).toHaveLength(2)
    expect(runs[0]).toBe(`RUN node ${FETCH_SCRIPT} '${fetches[0]!.url}' 'big-1.0.0.tgz' ${'a'.repeat(64)}`)
    const at = (needle: string) => lines.findIndex((l) => l.includes(needle))
    expect(at('COPY packs ./packs')).toBeLessThan(at(`COPY ${FETCH_SCRIPT}`))
    expect(at(`COPY ${FETCH_SCRIPT}`)).toBeLessThan(at('other-2.0.0.tgz'))
    expect(at('other-2.0.0.tgz')).toBeLessThan(at('pnpm install'))
    expect(text).toContain('valid 24 h')
  })

  it('is the build\'s own Dockerfile when nothing is fetched', () => {
    expect(insertPackDownloads(base, [], 24)).toBe(base)
  })

  it('refuses a Dockerfile of an older host build, which needs designs/ in the context', () => {
    expect(() => insertPackDownloads(base.replace(`COPY ${DESIGNS_SCRIPT} ./\n`, ''), [], 24)).toThrow(/build the list again/i)
    expect(() => insertPackDownloads('FROM node\n', fetches, 24)).toThrow(/no "COPY packs/)
  })
})

describe('the bucket from the environment', () => {
  const env = { TZ_BUILD_S3_ENDPOINT: 'https://storage.example.com/', TZ_BUILD_S3_BUCKET: 'b', TZ_BUILD_S3_ACCESS_KEY_ID: 'k', TZ_BUILD_S3_SECRET_ACCESS_KEY: 's' }

  it('reads the names of a storage link, with a region and path style by default', () => {
    expect(bucketFromEnv(env, 'TZ_BUILD_S3')).toEqual({ endpoint: 'https://storage.example.com', bucket: 'b', region: 'us-east-1', accessKeyId: 'k', secretAccessKey: 's', forcePathStyle: true })
    expect(bucketFromEnv({ ...env, TZ_BUILD_S3_REGION: 'eu-1', TZ_BUILD_S3_FORCE_PATH_STYLE: 'false' }, 'TZ_BUILD_S3')).toMatchObject({ region: 'eu-1', forcePathStyle: false })
  })

  it('names every variable that is missing, and never prints a value', () => {
    expect(() => bucketFromEnv({ TZ_BUILD_S3_SECRET_ACCESS_KEY: 'hunter2' }, 'TZ_BUILD_S3')).toThrow(/TZ_BUILD_S3_ENDPOINT, TZ_BUILD_S3_BUCKET, TZ_BUILD_S3_ACCESS_KEY_ID are not set/)
    try { bucketFromEnv({ TZ_BUILD_S3_SECRET_ACCESS_KEY: 'hunter2' }, 'TZ_BUILD_S3') } catch (e: any) { expect(e.message).not.toContain('hunter2') }
  })
})

describe('host-designs.mjs, which makes designs/<id> in the image', () => {
  // A pnpm-like install: node_modules/<name> is a link to a folder under .pnpm, and the package has node_modules of its own.
  const fakeInstall = () => {
    const app = folder()
    const real = join(app, 'node_modules', '.pnpm', 'site-a@1.0.0', 'node_modules', 'site-a')
    put(join(real, 'package.json'), '{"name":"site-a"}')
    put(join(real, 'app', 'pages', 'index.vue'), '<template />')
    put(join(real, 'public', 'img', 'photo.jpg'), 'jpeg')
    put(join(real, 'node_modules', 'dep', 'index.js'), 'nested')
    put(join(real, 'app', 'node_modules', 'x', 'index.js'), 'nested deeper')
    mkdirSync(join(app, 'node_modules', '@scope'), { recursive: true })
    const realB = join(app, 'node_modules', '.pnpm', 'b@1.0.0', 'node_modules', '@scope', 'site-b')
    put(join(realB, 'package.json'), '{"name":"@scope/site-b"}')
    put(join(realB, 'real.txt'), 'b')
    symlinkSync(real, join(app, 'node_modules', 'site-a'))
    symlinkSync(realB, join(app, 'node_modules', '@scope', 'site-b'))
    put(join(app, DESIGNS_SCRIPT), renderDesignsScript({ a: 'site-a', b: '@scope/site-b' }))
    return app
  }

  it('copies the real folder of each package without any node_modules, links followed', () => {
    const app = fakeInstall()
    put(join(app, 'designs', 'stale', 'old.txt'), 'left from before')
    const res = spawnSync('node', [DESIGNS_SCRIPT], { cwd: app, encoding: 'utf8' })
    expect(res.status, res.stderr).toBe(0)
    expect(readdirSync(join(app, 'designs')).sort()).toEqual(['a', 'b'])
    expect(readFileSync(join(app, 'designs', 'a', 'public', 'img', 'photo.jpg'), 'utf8')).toBe('jpeg')
    expect(readFileSync(join(app, 'designs', 'b', 'real.txt'), 'utf8')).toBe('b')
    expect(existsSync(join(app, 'designs', 'a', 'node_modules'))).toBe(false)
    expect(existsSync(join(app, 'designs', 'a', 'app', 'node_modules'))).toBe(false)
    expect(existsSync(join(app, 'designs', 'a', 'app', 'pages', 'index.vue'))).toBe(true)
  })

  it('stops with the design and the package when one is not installed', () => {
    const app = fakeInstall()
    put(join(app, DESIGNS_SCRIPT), renderDesignsScript({ a: 'site-a', c: 'site-c' }))
    const res = spawnSync('node', [DESIGNS_SCRIPT], { cwd: app, encoding: 'utf8' })
    expect(res.status).toBe(1)
    expect(res.stderr).toContain('design "c": site-c is not installed')
  })
})

describe('host-fetch.mjs, the download in the image', () => {
  const payload = Buffer.from('a tarball, more or less')
  const sha = createHash('sha256').update(payload).digest('hex')
  let server: Server | undefined
  afterEach(() => { server?.close(); server = undefined })
  const serve = (status: number, body: Buffer = payload) => new Promise<string>((ok) => {
    server = createServer((_req, res) => { res.statusCode = status; res.end(body) }).listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${(server!.address() as any).port}/x.tgz`))
  })
  // (async: the child must not block this process, which serves the file)
  const run = (cwd: string, url: string, file: string, hash: string) => new Promise<{ status: number | null; stderr: string }>((ok) => {
    let stderr = ''
    const child = spawn('node', [join(cwd, FETCH_SCRIPT), url, file, hash], { cwd })
    child.stderr.on('data', (c: Buffer) => { stderr += c })
    child.on('close', (status: number | null) => ok({ status, stderr }))
  })
  const setup = () => { const d = folder(); put(join(d, FETCH_SCRIPT), fetchScript()); return d }

  it('writes the file into packs/ when the sha256 matches', async () => {
    const d = setup()
    const res = await run(d, await serve(200), 'x.tgz', sha)
    expect(res.status, res.stderr).toBe(0)
    expect(readFileSync(join(d, 'packs', 'x.tgz'))).toEqual(payload)
  })

  it('says to make the context again when the link does not work (expired)', async () => {
    const d = setup()
    const res = await run(d, await serve(403, Buffer.from('<Error>Request has expired</Error>')), 'x.tgz', sha)
    expect(res.status).toBe(1)
    expect(res.stderr).toContain('answered 403')
    expect(res.stderr).toContain('older than the --hours')
    expect(res.stderr).toContain('tinyzoo host context')
    expect(existsSync(join(d, 'packs', 'x.tgz'))).toBe(false)
  })

  it('stops, writing nothing, when the bytes are not the ones that were uploaded', async () => {
    const d = setup()
    const res = await run(d, await serve(200), 'x.tgz', 'f'.repeat(64))
    expect(res.status).toBe(1)
    expect(res.stderr).toContain('sha256 differs')
    expect(existsSync(join(d, 'packs', 'x.tgz'))).toBe(false)
  })

  it('stops with the same advice when the address cannot be reached', async () => {
    const d = setup()
    const res = await run(d, 'http://127.0.0.1:1/x.tgz', 'x.tgz', sha)
    expect(res.status).toBe(1)
    expect(res.stderr).toContain('tinyzoo host context')
  })
})

describe('hostContext', () => {
  const io = (env: Record<string, string> = {}) => ({ cwd: '/', env, log: () => {} })
  /** A finished host build, as far as a context can tell. */
  const fakeBuild = (packs: Record<string, number> = { 'small-1.0.0.tgz': 10, 'big-1.0.0.tgz': 2000 }) => {
    const b = folder()
    put(join(b, 'package.json'), '{}')
    put(join(b, 'pnpm-lock.yaml'), 'lock')
    put(join(b, '.npmrc'), '')
    put(join(b, 'Dockerfile'), renderDockerfile('pnpm', undefined))
    put(join(b, '.dockerignore'), 'designs\n')
    put(join(b, 'nuxt.config.ts'), 'export default {}')
    put(join(b, 'cms.config.ts'), 'export default {}')
    put(join(b, 'tsconfig.json'), '{}')
    put(join(b, 'host-build.json'), JSON.stringify({ built: true }))
    put(join(b, 'host-build.lock.yaml'), 'lock')
    put(join(b, DESIGNS_SCRIPT), renderDesignsScript({ a: 'site-a' }))
    put(join(b, 'app', '.gitkeep'))
    put(join(b, 'templates', 'kit', 'x.ts'), 'x')
    put(join(b, 'templates', 'kit', '.env'), 'SECRET=1')
    put(join(b, 'templates', 'kit', 'designs', 'keep.txt'), 'a folder named designs deeper down stays')
    put(join(b, 'designs', 'a', 'public', 'img', 'huge.jpg'), 'x'.repeat(5000))
    put(join(b, 'node_modules', 'dep', 'index.js'), 'x')
    put(join(b, '.nuxt', 'x'), 'x')
    put(join(b, '.output', 'x'), 'x')
    put(join(b, '.env'), 'SECRET=1')
    for (const [name, size] of Object.entries(packs)) put(join(b, 'packs', name), Buffer.alloc(size, 7))
    return b
  }
  const fakeStore = (have: string[] = []) => {
    const calls = { put: [] as string[], has: [] as string[] }
    const store: PackStore = {
      describe: 'a fake bucket',
      has: async (key) => { calls.has.push(key); return have.includes(key) },
      put: async (key) => { calls.put.push(key) },
      url: async (key, seconds) => `https://bucket.example.com/${key}?X-Amz-Expires=${seconds}&X-Amz-Signature=sig`,
    }
    return { store, calls }
  }

  it('writes the files the Dockerfile needs, and every pack when nothing is fetched', async () => {
    const build = fakeBuild()
    const out = join(folder(), 'ctx')
    const res = await hostContext([build, '--out', out], io())
    expect(res.files).toEqual([
      '.dockerignore', '.npmrc', 'Dockerfile', 'app/.gitkeep', 'cms.config.ts', 'host-build.json', 'host-build.lock.yaml', CONTEXT_RECORD, DESIGNS_SCRIPT,
      'nuxt.config.ts', 'package.json', 'packs/big-1.0.0.tgz', 'packs/small-1.0.0.tgz', 'pnpm-lock.yaml', 'templates/kit/designs/keep.txt', 'templates/kit/x.ts', 'tsconfig.json',
    ].sort())
    expect(readFileSync(join(out, 'Dockerfile'), 'utf8')).toBe(readFileSync(join(build, 'Dockerfile'), 'utf8'))
    expect(res.fetched).toEqual([])
  })

  it('leaves a pack at or above --fetch-over to the bucket: uploaded once, named by its sha256, downloaded by the Dockerfile', async () => {
    const build = fakeBuild()
    const out = join(folder(), 'ctx')
    const sha = createHash('sha256').update(Buffer.alloc(2000, 7)).digest('hex')
    const { store, calls } = fakeStore()
    const res = await hostContext([build, '--out', out, '--fetch-over', '1KB', '--hours', '2'], io(), store)
    expect(res.files).not.toContain('packs/big-1.0.0.tgz')
    expect(res.files).toContain('packs/small-1.0.0.tgz')
    expect(res.files).toContain(FETCH_SCRIPT)
    expect(calls.put).toEqual([packKey(sha, 'big-1.0.0.tgz')])
    const docker = readFileSync(join(out, 'Dockerfile'), 'utf8')
    expect(docker).toContain(`RUN node ${FETCH_SCRIPT} 'https://bucket.example.com/packs/${sha}/big-1.0.0.tgz?X-Amz-Expires=7200&X-Amz-Signature=sig' 'big-1.0.0.tgz' ${sha}`)
    const record = JSON.parse(readFileSync(join(out, CONTEXT_RECORD), 'utf8'))
    expect(record.fetched).toEqual([{ file: 'big-1.0.0.tgz', bytes: 2000, sha256: sha, key: `packs/${sha}/big-1.0.0.tgz` }])
    expect(JSON.stringify(record)).not.toContain('X-Amz')
    expect(res.fetched[0]!.uploaded).toBe(true)

    // Made again: the object is there, so it is not uploaded twice.
    const again = fakeStore([packKey(sha, 'big-1.0.0.tgz')])
    const res2 = await hostContext([build, '--out', out, '--fetch-over', '1KB'], io(), again.store)
    expect(again.calls.put).toEqual([])
    expect(res2.fetched[0]!.uploaded).toBe(false)
  })

  it('needs the bucket variables only when a pack is to be fetched', async () => {
    const build = fakeBuild()
    await expect(hostContext([build, '--out', join(folder(), 'a'), '--fetch-over', '1KB'], io())).rejects.toThrow(/TZ_BUILD_S3_ENDPOINT/)
    await expect(hostContext([build, '--out', join(folder(), 'b'), '--fetch-over', '1GB'], io())).resolves.toBeTruthy()
  })

  it('replaces an earlier context, refuses a folder with other files, and one inside the build', async () => {
    const build = fakeBuild()
    const out = join(folder(), 'ctx')
    await hostContext([build, '--out', out], io())
    put(join(out, 'stale.txt'), 'from before')
    await hostContext([build, '--out', out], io())
    expect(existsSync(join(out, 'stale.txt'))).toBe(false)

    const other = folder()
    put(join(other, 'precious.txt'), 'mine')
    await expect(hostContext([build, '--out', other], io())).rejects.toThrow(/not an earlier context/)
    expect(readFileSync(join(other, 'precious.txt'), 'utf8')).toBe('mine')

    await expect(hostContext([build, '--out', join(build, 'deploy')], io())).rejects.toThrow(/inside the build folder/)
    await expect(hostContext([build, '--out', build], io())).rejects.toThrow(/inside the build folder/)
    await expect(hostContext([build, '--out', join(build, '..')], io())).rejects.toThrow(HostError)
    // an empty folder is fine
    await expect(hostContext([build, '--out', folder()], io())).resolves.toBeTruthy()
  })

  it('refuses a folder that is not a finished build, and a build from before host-designs.mjs', async () => {
    await expect(hostContext([folder(), '--out', join(folder(), 'x')], io())).rejects.toThrow(/not a host build/)
    const old = fakeBuild()
    rmSync(join(old, DESIGNS_SCRIPT))
    await expect(hostContext([old, '--out', join(folder(), 'x')], io())).rejects.toThrow(/build the list again/i)
    const unbuilt = fakeBuild()
    writeFileSync(join(unbuilt, 'host-build.json'), JSON.stringify({ built: false }))
    await expect(hostContext([unbuilt, '--out', join(folder(), 'x')], io())).rejects.toThrow(/--no-build/)
  })

  it('warns above 100 MB, naming the biggest packs and --fetch-over', async () => {
    const build = fakeBuild({ 'huge-1.0.0.tgz': 101 * 1024 * 1024, 'mid-1.0.0.tgz': 1024 * 1024 })
    const res = await hostContext([build, '--out', join(folder(), 'ctx')], io())
    expect(res.bytes).toBeGreaterThan(100 * 1024 * 1024)
    expect(res.warnings).toHaveLength(1)
    expect(res.warnings[0]).toMatch(/huge-1\.0\.0\.tgz 101\.0 MB, mid-1\.0\.0\.tgz 1\.0 MB/)
    expect(res.warnings[0]).toContain('--fetch-over')
    const small = await hostContext([fakeBuild(), '--out', join(folder(), 'ctx2')], io())
    expect(small.warnings).toEqual([])
  })
})
