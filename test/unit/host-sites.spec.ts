import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseEnv } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import {
  camelOf, checkBuild, checkLocalFiles, compareVersions, directoryConflicts, envFromRow, envLine, envPart, envValue,
  HostSitesError, judgeSchema, maskedRow, openRow, readDirectoryFile, readStatusOutput, rowFromEnv, sealRow,
  lockDirectoryFile, removeSite, writeDirectoryFile, type DirectoryRow, type SchemaState,
} from '../../packages/cms/cli/host-sites'

// `tinyzoo host add-site` / `remove-site` (packages/cms/cli/host-sites.ts): a site's environment
// becomes its row of the site directory and back, and the checks that stop a move.

const SECRET = 'a-secret-of-the-site-that-is-long-enough-0123'
const env = (over: Record<string, string> = {}): Record<string, string> => ({
  DATABASE_URL: 'postgres://site_a:pw@127.0.0.1:5432/site_a',
  NUXT_APP_SECRET: SECRET,
  NUXT_CMS_PUBLIC_URL: 'https://www.example.com/',
  NUXT_CMS_STATUS_TOKEN: 'status-token',
  NUXT_CMS_STORAGE_LOCAL_DIR: '/srv/files/a',
  ...over,
})

const tmp: string[] = []
const folder = () => { const d = mkdtempSync(join(tmpdir(), 'host-sites-')); tmp.push(d); return d }
afterEach(() => { for (const d of tmp.splice(0)) rmSync(d, { recursive: true, force: true }) })

describe('names between the environment and the row', () => {
  it('maps config paths as Nuxt maps runtime config', () => {
    expect(envPart('storage.s3.accessKeyId')).toBe('STORAGE_S3_ACCESS_KEY_ID')
    expect(envPart('forms.notifyTo')).toBe('FORMS_NOTIFY_TO')
    expect(envPart('storage.maxSizeMb')).toBe('STORAGE_MAX_SIZE_MB')
    expect(camelOf('SITE_URL')).toBe('siteUrl')
  })

  it('reads values as Nuxt does and writes them back', () => {
    expect(envValue('true')).toBe(true)
    expect(envValue('25')).toBe(25)
    expect(envValue('007')).toBe('007')
    expect(envValue('["https://a.example.com/hook"]')).toEqual(['https://a.example.com/hook'])
    expect(envValue('{not json')).toBe('{not json')
    expect(envLine('A', 'abc+/=')).toBe('A=abc+/=')
    expect(parseEnv(envLine('A', 'with space'))).toEqual({ A: 'with space' })
    expect(parseEnv(envLine('A', "it's"))).toEqual({ A: "it's" })
    expect(() => envLine('A', 'a\nb')).toThrow(HostSitesError)
  })
})

describe('rowFromEnv', () => {
  it('makes the row from what the site runs alone with', () => {
    const made = rowFromEnv({ env: env({ NUXT_CMS_FORMS_NOTIFY_TO: 'owner@example.com', NUXT_PUBLIC_NOINDEX: 'true', NUXT_SESSION_NAME: '__Host-tinyzoo', PORT: '3000', SEED_EMAIL: 'x', NUXT_CMS_MIGRATIONS_ON_START: 'true' }), id: 'alpha', design: 'alpha' })
    expect(made.problems).toEqual([])
    expect(made.row).toEqual({
      id: 'alpha',
      hosts: ['www.example.com'],
      publicUrl: 'https://www.example.com',
      databaseUrl: 'postgres://site_a:pw@127.0.0.1:5432/site_a',
      secret: SECRET,
      model: 'alpha',
      config: { status: { token: 'status-token' }, storage: { local: { dir: '/srv/files/a' } }, forms: { notifyTo: 'owner@example.com' } },
      public: { noindex: true },
    })
    // Said, not silently dropped: one value for all sites of the shared app.
    expect(made.notCarried).toEqual(['NUXT_SESSION_NAME'])
    expect(made.ignored).toEqual(['NUXT_CMS_MIGRATIONS_ON_START', 'PORT', 'SEED_EMAIL'])
  })

  it('takes hosts, other hosts, the address and public settings from the flags', () => {
    const made = rowFromEnv({ env: env({ NUXT_PUBLIC_A: '1' }), id: 'alpha', design: 'beta', hosts: ['Example.com', 'www.example.com:443'], alsoHosts: ['alpha.tinyzoo.site'], publicUrl: 'https://example.com', publicSettings: { siteUrl: 'https://example.com' } })
    expect(made.row.hosts).toEqual(['example.com', 'www.example.com'])
    expect(made.row.alsoHosts).toEqual(['alpha.tinyzoo.site'])
    expect(made.row.model).toBe('beta')
    expect(made.row.public).toEqual({ siteUrl: 'https://example.com' })
  })

  it('names what is missing', () => {
    const made = rowFromEnv({ env: { NUXT_APP_SECRET: 'short' }, id: 'alpha', design: 'alpha' })
    expect(made.problems.join('\n')).toMatch(/DATABASE_URL/)
    expect(made.problems.join('\n')).toMatch(/NUXT_APP_SECRET of at least 32/)
    expect(made.problems.join('\n')).toMatch(/--public-url/)
    expect(made.problems.join('\n')).toMatch(/--host/)
    expect(made.problems.join('\n')).toMatch(/NUXT_CMS_STATUS_TOKEN/)
    expect(made.problems.join('\n')).toMatch(/NUXT_CMS_STORAGE_LOCAL_DIR/)
  })

  it('accepts files in a bucket instead of a folder', () => {
    const e = env({ NUXT_CMS_STORAGE_DRIVER: 's3', NUXT_CMS_STORAGE_S3_BUCKET: 'b', NUXT_CMS_STORAGE_S3_PREFIX: 'sites/a/', NUXT_CMS_STORAGE_S3_SECRET_ACCESS_KEY: 'k' })
    delete e.NUXT_CMS_STORAGE_LOCAL_DIR
    const made = rowFromEnv({ env: e, id: 'alpha', design: 'alpha' })
    expect(made.problems).toEqual([])
    expect(made.row.config!.storage).toEqual({ driver: 's3', s3: { bucket: 'b', prefix: 'sites/a/', secretAccessKey: 'k' } })
  })
})

describe('envFromRow', () => {
  it('gives back the environment the row was made from', () => {
    const original = env({ NUXT_CMS_FORMS_NOTIFY_TO: 'owner@example.com', NUXT_PUBLIC_NOINDEX: 'true', NUXT_CMS_WEBHOOKS_URLS: '["https://h.example.com/a"]' })
    const { row } = rowFromEnv({ env: original, id: 'alpha', design: 'alpha' })
    const back = parseEnv(envFromRow(row, { NUXT_CMS_MIGRATIONS_ON_START: 'true' }))
    expect(back).toEqual({ ...original, NUXT_CMS_PUBLIC_URL: 'https://www.example.com', NUXT_CMS_MIGRATIONS_ON_START: 'true' })
    expect(rowFromEnv({ env: back as Record<string, string>, id: 'alpha', design: 'alpha' }).row).toEqual(row)
  })
})

describe('the page cache setting', () => {
  it('goes into the row from NUXT_CMS_PAGE_CACHE and back, and the shared app\'s own limits are named as not carried', () => {
    const original = env({ NUXT_CMS_PAGE_CACHE: 'false', NUXT_CMS_PAGE_CACHE_MB: '32' })
    const made = rowFromEnv({ env: original, id: 'alpha', design: 'alpha' })
    expect(made.row.config?.pageCache).toBe(false)
    expect(made.notCarried).toContain('NUXT_CMS_PAGE_CACHE_MB')
    expect(made.notCarried).not.toContain('NUXT_CMS_PAGE_CACHE')
    expect(parseEnv(envFromRow(made.row))).toMatchObject({ NUXT_CMS_PAGE_CACHE: 'false' })
    // A row that sets its own time comes back as the variable that holds it for a site alone.
    const timed = { ...made.row, config: { ...(made.row.config ?? {}), pageCache: { maxAge: 30 } } }
    expect(parseEnv(envFromRow(timed))).toMatchObject({ NUXT_CMS_PAGE_CACHE_MAX_AGE: '30' })
  })
})

describe('secrets in the row', () => {
  const { row } = rowFromEnv({ env: env({ NUXT_CMS_WEBHOOKS_SECRET: 'hook-secret' }), id: 'alpha', design: 'alpha' })
  const KEY = 'the-directory-key-of-the-shared-app-0123456789'

  it('are encrypted with the directory key and read back with it', () => {
    const sealed = sealRow(row, KEY)
    expect(sealed.databaseUrl).toMatch(/^enc:v1:/)
    expect(sealed.secret).toMatch(/^enc:v1:/)
    expect(sealed.config!.status.token).toMatch(/^enc:v1:/)
    expect(sealed.config!.webhooks.secret).toMatch(/^enc:v1:/)
    expect(sealed.config!.storage.local.dir).toBe('/srv/files/a')
    expect(openRow(sealed, KEY)).toEqual(row)
    expect(sealRow(row, undefined)).toBe(row)
    expect(() => openRow(sealed, undefined)).toThrow(/NUXT_CMS_TENANCY_KEY/)
  })

  it('are never printed', () => {
    const shown = JSON.stringify(maskedRow(row))
    expect(shown).not.toContain(':pw@')
    expect(shown).toContain('site_a:***@')
    expect(shown).not.toContain(SECRET)
    expect(shown).not.toContain('status-token')
    expect(shown).not.toContain('hook-secret')
  })
})

describe('the directory file', () => {
  const row = (id: string, hosts: string[], alsoHosts: string[] = []): DirectoryRow => ({ id, hosts, alsoHosts, publicUrl: `https://${hosts[0]}`, databaseUrl: 'postgres://x', secret: SECRET })

  it('refuses an id or a host another site has', () => {
    const rows = [row('alpha', ['alpha.example.com'], ['alpha.tinyzoo.site'])]
    expect(directoryConflicts(rows, row('beta', ['beta.example.com']))).toEqual([])
    expect(directoryConflicts(rows, row('alpha', ['new.example.com']))).toEqual(['the directory has a site "alpha" already'])
    expect(directoryConflicts(rows, row('beta', ['ALPHA.tinyzoo.site']))).toEqual(['the host alpha.tinyzoo.site is the site "alpha"\'s'])
  })

  it('is written whole, keeps its shape and the previous copy', () => {
    const d = folder()
    const file = join(d, 'sites.json')
    writeFileSync(file, JSON.stringify({ note: 'kept', sites: [row('alpha', ['a.example.com'])] }))
    const dir = readDirectoryFile(file)
    writeDirectoryFile(dir, [...dir.rows, row('beta', ['b.example.com'])])
    const written = JSON.parse(readFileSync(file, 'utf8'))
    expect(written.note).toBe('kept')
    expect(written.sites.map((r: DirectoryRow) => r.id)).toEqual(['alpha', 'beta'])
    expect(JSON.parse(readFileSync(`${file}.previous`, 'utf8')).sites).toHaveLength(1)
    expect(statSync(file).mode & 0o777).toBe(0o600)

    writeFileSync(file, JSON.stringify([row('alpha', ['a.example.com'])]))
    const list = readDirectoryFile(file)
    writeDirectoryFile(list, [])
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual([])
    expect(readDirectoryFile(join(d, 'none.json')).rows).toEqual([])
  })
})

describe('the checks', () => {
  it('finds the design in the build', () => {
    const d = folder()
    expect(() => checkBuild(d, 'alpha')).toThrow(/not a host build/)
    writeFileSync(join(d, 'host-build.json'), JSON.stringify({ built: true, tinyzoo: '1.18.0', designs: [{ id: 'alpha', version: '1.4.0' }], templates: { designs: ['blog'] } }))
    expect(() => checkBuild(d, 'beta')).toThrow(/does not carry the design "beta" \(it carries: alpha, blog\)/)
    expect(() => checkBuild(d, 'alpha')).toThrow(/is not there/)
    mkdirSync(join(d, 'designs', 'alpha'), { recursive: true })
    mkdirSync(join(d, 'templates', 'blog'), { recursive: true })
    expect(checkBuild(d, 'alpha')).toMatchObject({ tinyzoo: '1.18.0', designVersion: '1.4.0', designDir: join(d, 'designs', 'alpha') })
    expect(checkBuild(d, 'blog').designDir).toBe(join(d, 'templates', 'blog'))
  })

  it('counts the files', () => {
    const d = folder()
    mkdirSync(join(d, '2026', '12'), { recursive: true })
    writeFileSync(join(d, '2026', '12', 'a.jpg'), 'x')
    writeFileSync(join(d, 'b.png'), 'x')
    expect(checkLocalFiles(d)).toEqual({ problems: [], files: 2 })
    expect(checkLocalFiles(join(d, 'none')).problems[0]).toMatch(/is not there/)
    expect(checkLocalFiles('relative/dir').problems[0]).toMatch(/absolute/)
  })

  it('compares versions', () => {
    expect(compareVersions('1.17.0', '1.18.0')).toBe(-1)
    expect(compareVersions('1.18.0', '1.18.0')).toBe(0)
    expect(compareVersions('2.0.0', '1.99.99')).toBe(1)
    expect(compareVersions('x', '1.0.0')).toBeNull()
  })

  const statusText = (applied: number, pending: number, steps = 0, stepsPending = 0, extra = '') =>
    `Database: db\nMigrations: ${applied} applied, ${pending} pending${applied === 0 ? ' (empty database)' : ''}\nUpgrade steps: ${steps} applied, ${stepsPending} pending\n${extra}`
  const judge = (state: SchemaState, newer: { id: string; since: string }[] = [], allowMigrate = false) => judgeSchema(state, newer, { tinyzoo: '1.18.0', allowMigrate, who: 'the shared app' })

  it('reads what `tinyzoo status` printed', () => {
    expect(readStatusOutput(statusText(6, 1, 1, 0, '\nNote: the database has 2 migrations this code does not know — a newer version of the site ran here.'), 1))
      .toMatchObject({ applied: 6, pending: 1, stepsApplied: 1, stepsPending: 0, unknown: 2, outOfOrder: false, empty: false })
    expect(readStatusOutput(statusText(0, 6, 0, 1), 1)).toMatchObject({ empty: true, pending: 6, stepsPending: 1 })
    expect(readStatusOutput('Migrations: 6 applied, 0 pending\nOut of order — these migrations…', 1).outOfOrder).toBe(true)
  })

  it('lets a database move only when the shared app would change nothing in it', () => {
    expect(judge(readStatusOutput(statusText(6, 0, 1, 0), 0))).toEqual({ problems: [], notes: [] })
    expect(judge(readStatusOutput(statusText(5, 1, 1, 0), 1)).problems[0]).toMatch(/would change the database on its first request \(1 migration/)
    expect(judge(readStatusOutput(statusText(5, 1, 1, 0), 1), [], true)).toMatchObject({ problems: [], notes: [expect.stringMatching(/cannot go back/)] })
    expect(judge(readStatusOutput(statusText(6, 0, 1, 0, 'Note: the database has 1 migration this code does not know'), 0)).problems[0]).toMatch(/newer version of the site ran on it/)
    expect(judge(readStatusOutput(statusText(6, 0, 1, 0), 0), [{ id: 'later-step', since: '1.19.0' }]).problems[0]).toMatch(/newer than the shared app's 1.18.0: later-step \(1.19.0\)/)
    expect(judge(readStatusOutput(statusText(0, 6, 0, 1), 1)).problems).toEqual([expect.stringMatching(/empty: is it the right one/)])
    expect(judge(readStatusOutput(statusText(0, 6, 0, 1), 1), [], true)).toMatchObject({ problems: [], notes: [expect.stringMatching(/a new site/)] })
    expect(judge(readStatusOutput('✗ could not read the database: refused', 2)).problems[0]).toMatch(/cannot be read: ✗ could not read the database: refused/)
  })
})


describe('remove-site', () => {
  function setup() {
    const d = folder()
    const file = join(d, 'sites.json')
    writeFileSync(file, JSON.stringify({ sites: [rowFromEnv({ env: env(), id: 'alpha', design: 'alpha' }).row] }))
    const log: string[] = []
    const io = { cwd: d, env: {}, log: (line: string) => { log.push(line) } }
    return { d, file, log, io }
  }

  it('refuses to take the row out when the database was not checked against the site\'s own build', async () => {
    const { d, file, io } = setup()
    const before = readFileSync(file, 'utf8')
    await expect(removeSite([file, '--id', 'alpha', '--env-out', join(d, 'out.env')], io)).rejects.toThrow(/database was not checked.*--skip-schema-check/s)
    expect(readFileSync(file, 'utf8')).toBe(before)
  })

  it('goes on with --skip-schema-check, and says so', async () => {
    const { d, file, log, io } = setup()
    await removeSite([file, '--id', 'alpha', '--env-out', join(d, 'out.env'), '--skip-schema-check'], io)
    expect(log.join('\n')).toMatch(/not checked/)
    expect(JSON.parse(readFileSync(file, 'utf8')).sites).toEqual([])
  })

  it('names the settings of the shared app it does not copy into the site\'s environment', async () => {
    const { d, file, log, io } = setup()
    writeFileSync(join(d, 'process.env'), 'NUXT_CMS_TENANCY_FILE=/srv/sites.json\nNUXT_CMS_TENANCY_KEY=abc\nDATABASE_URL=postgres://shared/x\nNUXT_SESSION_NAME=__Host-tinyzoo\n')
    await removeSite([file, '--id', 'alpha', '--env-out', join(d, 'out.env'), '--process-env', join(d, 'process.env'), '--skip-schema-check'], io)
    const out = readFileSync(join(d, 'out.env'), 'utf8')
    expect(out).not.toMatch(/TENANCY|shared\/x/)
    expect(out).toContain('NUXT_SESSION_NAME=__Host-tinyzoo')
    expect(log.join('\n')).toMatch(/left out.*DATABASE_URL.*NUXT_CMS_TENANCY_FILE.*NUXT_CMS_TENANCY_KEY/s)
  })
})

describe('two runs at once on one directory file', () => {
  const repoRoot = resolve(__dirname, '../..')

  it('keep every write (remove-site run by several processes at the same moment)', async () => {
    const d = folder()
    const file = join(d, 'sites.json')
    const ids = Array.from({ length: 8 }, (_, i) => `site${i}`)
    const rows = [...ids, 'keep'].map((id) => rowFromEnv({ env: env(), id, design: id, hosts: [`${id}.example.com`] }).row)
    writeFileSync(file, JSON.stringify({ sites: rows }))
    const script = join(d, 'child.mts')
    writeFileSync(script, `
      import { removeSite } from ${JSON.stringify(join(repoRoot, 'packages/cms/cli/host-sites.ts'))}
      await removeSite([${JSON.stringify(file)}, '--id', process.argv[2], '--skip-schema-check'], { cwd: ${JSON.stringify(d)}, env: {}, log: () => {} })
    `)
    const tsx = join(repoRoot, 'packages/cms/node_modules/.bin/tsx')
    const codes = await Promise.all(ids.map((id) => new Promise<number | null>((done) => {
      const child = spawn(tsx, [script, id], { cwd: repoRoot })
      child.on('close', done)
    })))
    expect(codes).toEqual(ids.map(() => 0))
    expect(readDirectoryFile(file).rows.map((r) => r.id)).toEqual(['keep'])
    expect(existsSync(`${file}.lock`)).toBe(false)
  }, 60_000)

  it('waits for a held lock, clears one whose process is gone, and gives up on a live one', async () => {
    const d = folder()
    const file = join(d, 'sites.json')
    const release = await lockDirectoryFile(file)
    await expect(lockDirectoryFile(file, { waitMs: 150 })).rejects.toThrow(/held by another run/)
    release()
    expect(existsSync(`${file}.lock`)).toBe(false)

    writeFileSync(`${file}.lock`, JSON.stringify({ pid: 2 ** 22 + 12345, at: Date.now() }))
    const again = await lockDirectoryFile(file, { waitMs: 150 })
    again()

    writeFileSync(`${file}.lock`, JSON.stringify({ pid: process.pid, at: Date.now() - 60_000 }))
    utimesSync(`${file}.lock`, new Date(), new Date())
    const old = await lockDirectoryFile(file, { waitMs: 150, staleMs: 1_000 })
    old()
  })
})
