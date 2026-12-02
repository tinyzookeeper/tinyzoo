import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  checkMoveIn, directoryConflicts, envFromRow, maskedRow, readStatusOutput, rowFromEnv, sealRow, openRow,
  type DirectoryRow,
} from '../../packages/cms/cli/host-move'

// The checks and the row of a move into a shared app (packages/cms/cli/host-move.ts): what the
// two writers of a site directory (`tinyzoo host add-site`, the account app) share.

const SECRET = 'a-secret-of-the-site-that-is-long-enough-0123'
const tmp: string[] = []
const folder = () => { const d = mkdtempSync(join(tmpdir(), 'host-move-')); tmp.push(d); return d }
afterEach(() => { for (const d of tmp.splice(0)) rmSync(d, { recursive: true, force: true }) })

const env = (over: Record<string, string> = {}): Record<string, string> => ({
  DATABASE_URL: 'postgres://site_a:pw@127.0.0.1:5432/site_a',
  NUXT_APP_SECRET: SECRET,
  NUXT_CMS_PUBLIC_URL: 'https://www.example.com/',
  NUXT_CMS_STATUS_TOKEN: 'status-token',
  NUXT_CMS_STORAGE_LOCAL_DIR: '/srv/files/a',
  ...over,
})

const row = (id: string, over: Partial<DirectoryRow> = {}): DirectoryRow => ({
  id, hosts: [`${id}.example.com`], publicUrl: `https://${id}.example.com`, databaseUrl: `postgres://u:p@db.internal:5432/${id}`, secret: SECRET,
  config: { storage: { local: { dir: `/srv/files/${id}` } } }, ...over,
})

describe('a database or a folder two rows would share', () => {
  const other = row('b', { databaseUrl: 'postgres://other_user:other-pw@DB.internal/shared', config: { storage: { local: { dir: '/srv/files/b' } } } })

  it('refuses the same database, whoever the user is and however the address is written', () => {
    for (const url of ['postgres://x:y@db.internal:5432/shared', 'postgresql://z@db.internal/shared', 'postgres://db.internal:5432/shared?sslmode=require']) {
      const problems = directoryConflicts([other], row('a', { databaseUrl: url }))
      expect(problems).toEqual([expect.stringMatching(/database db\.internal:5432\/shared .*site "b"/)])
      expect(problems.join()).not.toMatch(/other-pw|:y@/)
    }
  })

  it('accepts a database of the same host with another name, or another port', () => {
    expect(directoryConflicts([other], row('a', { databaseUrl: 'postgres://u:p@db.internal:5432/own' }))).toEqual([])
    expect(directoryConflicts([other], row('a', { databaseUrl: 'postgres://u:p@db.internal:6543/shared' }))).toEqual([])
  })

  it('leaves an address it cannot read to the other checks', () => {
    expect(directoryConflicts([row('b', { databaseUrl: 'enc:v1:abc' })], row('a', { databaseUrl: 'enc:v1:abc' }))).toEqual([])
    expect(directoryConflicts([other], row('a', { databaseUrl: 'not a url' }))).toEqual([])
  })

  it('compares a changed row with the other rows, not with its own old version', () => {
    const mine = row('a', { databaseUrl: 'postgres://u:p@db.internal/own' })
    expect(directoryConflicts([mine, other], mine).filter((p) => /database|folder/.test(p))).toEqual([])
  })

  it('refuses a files folder that is the same as, inside or around another row\'s', () => {
    const at = (dir: string) => directoryConflicts([other], row('a', { config: { storage: { local: { dir } } } }))
    expect(at('/srv/files/b')).toEqual([expect.stringMatching(/folder \/srv\/files\/b .*site "b"/)])
    expect(at('/srv/files/b/')).toHaveLength(1)
    expect(at('/srv/files/b/uploads')).toHaveLength(1)
    expect(at('/srv/files')).toHaveLength(1)
    expect(at('/srv/files/bb')).toEqual([])
    expect(at('/srv/other')).toEqual([])
  })

  it('refuses a place in a bucket that overlaps another row\'s', () => {
    const s3 = (prefix: string | undefined, over: Record<string, string> = {}) => ({ storage: { driver: 's3', s3: { bucket: 'files', ...(prefix === undefined ? {} : { prefix }), ...over } } })
    const holder = row('b', { config: s3('sites/b') })
    const at = (config: Record<string, any>) => directoryConflicts([holder], row('a', { config }))
    expect(at(s3('sites/b'))).toEqual([expect.stringMatching(/bucket files under sites\/b .*site "b"/)])
    expect(at(s3('/sites/b/'))).toHaveLength(1)
    expect(at(s3('sites/b/photos'))).toHaveLength(1)
    expect(at(s3('sites'))).toHaveLength(1)
    expect(at(s3(undefined))).toHaveLength(1)
    expect(at(s3('sites/bb'))).toEqual([])
    expect(at(s3('sites/b', { bucket: 'other' }))).toEqual([])
    expect(at(s3('sites/b', { endpoint: 'https://s3.example.com' }))).toEqual([])
    const whole = row('c', { config: s3(undefined, { endpoint: 'https://S3.example.com/' }) })
    expect(directoryConflicts([whole], row('a', { config: s3('x', { endpoint: 's3.example.com' }) }))).toHaveLength(1)
  })
})

describe('reading `tinyzoo status`', () => {
  it('does not take an exit 1 without a Migrations line for a database it read', () => {
    const state = readStatusOutput('something else went wrong\nand then this', 1)
    expect(state.exit).toBe(2)
    expect(state.text).toMatch(/could not read the database's migrations/)
    expect(readStatusOutput('Migrations: 3 applied, 0 pending\n', 0).exit).toBe(0)
  })
})

describe('the process environment of a site moved out', () => {
  it('never carries the directory\'s or the database\'s settings', () => {
    const text = envFromRow(rowFromEnv({ env: env(), id: 'a', design: 'a' }).row, {
      NUXT_CMS_TENANCY_FILE: '/srv/sites.json', NUXT_CMS_TENANCY_DATABASE_URL: 'postgres://dir:pw@h/d', NUXT_CMS_TENANCY_KEY: 'k'.repeat(40),
      DATABASE_URL: 'postgres://shared/other', NUXT_CMS_DATABASE_URL: 'postgres://shared/other', NUXT_SESSION_NAME: '__Host-tinyzoo',
    })
    expect(text).not.toMatch(/TENANCY|shared\/other|dir:pw/)
    expect(text).toContain('NUXT_SESSION_NAME=__Host-tinyzoo')
    expect(text).toContain('DATABASE_URL=postgres://site_a:pw@127.0.0.1:5432/site_a')
  })
})

describe('secrets in the row', () => {
  const KEY = 'the-directory-key-of-the-shared-app-0123456789'
  const made = (over: Record<string, string> = {}) => rowFromEnv({ env: env(over), id: 'a', design: 'a' }).row
  const withUrl = (databaseUrl: string): DirectoryRow => ({ ...made(), databaseUrl })

  it('are masked in a database address of any shape', () => {
    for (const [url, secret] of [
      ['postgres://:pw1@h/db', 'pw1'],
      ['postgres://u:p@ss@h:5432/db', 'p@ss'],
      ['postgres://u:pw3@h/db?sslmode=require&password=pw4', 'pw4'],
      ['postgres://h/db?sslpassword=pw5&user=u', 'pw5'],
      ['postgres://h/db?PASSWORD=pw6', 'pw6'],
      ['postgres://u:pw7@h/db', 'pw7'],
    ] as const) {
      const shown = maskedRow(withUrl(url)).databaseUrl
      expect(shown, url).not.toContain(secret)
      expect(shown, url).not.toContain('ss@h')
    }
    expect(maskedRow(withUrl('postgres://u:pw@h/db')).databaseUrl).toBe('postgres://u:***@h/db')
  })

  it('are masked whole when the address does not parse, and a value that is no string does not throw', () => {
    expect(maskedRow(withUrl('not a url with pw')).databaseUrl).not.toContain('pw')
    const odd = { ...made(), databaseUrl: 42 as any, secret: undefined as any }
    expect(() => maskedRow(odd)).not.toThrow()
    const row2 = made()
    ;(row2.config as any).status.token = 7
    expect(() => maskedRow(row2)).not.toThrow()
  })

  it('include the bucket\'s access key and the webhook addresses', () => {
    const r = made({ NUXT_CMS_STORAGE_DRIVER: 's3', NUXT_CMS_STORAGE_S3_BUCKET: 'b', NUXT_CMS_STORAGE_S3_ACCESS_KEY_ID: 'AKIA-key-id', NUXT_CMS_STORAGE_S3_SECRET_ACCESS_KEY: 'sak', NUXT_CMS_WEBHOOKS_URLS: '["https://h.example.com/a?token=t1","https://h.example.com/b"]' })
    delete (r.config as any).storage.local
    const shown = JSON.stringify(maskedRow(r))
    expect(shown).not.toMatch(/AKIA-key-id|token=t1|h\.example\.com/)
    const sealed = sealRow(r, KEY)
    const text = JSON.stringify(sealed)
    expect(text).not.toMatch(/AKIA-key-id|token=t1|h\.example\.com/)
    expect(sealed.config!.storage.s3.accessKeyId).toMatch(/^enc:v1:/)
    expect(openRow(sealed, KEY)).toEqual(r)
  })
})

describe('the schema check of a move in', () => {
  /** A build whose own tinyzoo is a shell script: it writes its PID to a file, then sleeps. */
  function slowBuild(): { dir: string; pidFile: string } {
    const dir = folder()
    writeFileSync(join(dir, 'host-build.json'), JSON.stringify({ built: true, tinyzoo: '1.17.0', designs: [{ id: 'a', version: '0.1.0' }] }))
    mkdirSync(join(dir, 'designs', 'a'), { recursive: true })
    mkdirSync(join(dir, 'node_modules', '.bin'), { recursive: true })
    mkdirSync(join(dir, 'node_modules', 'tinyzoo', 'cli'), { recursive: true })
    writeFileSync(join(dir, 'node_modules', 'tinyzoo', 'cli', 'index.ts'), '')
    const pidFile = join(dir, 'pid')
    writeFileSync(join(dir, 'node_modules', '.bin', 'tsx'), `#!/bin/sh\necho $$ > '${pidFile}'\nexec sleep 30\n`)
    chmodSync(join(dir, 'node_modules', '.bin', 'tsx'), 0o755)
    return { dir, pidFile }
  }

  it('stops waiting for a database that does not answer, kills the check, and keeps the process free meanwhile', async () => {
    const { dir, pidFile } = slowBuild()
    const made = rowFromEnv({ env: env({ NUXT_CMS_STORAGE_LOCAL_DIR: folder() }), id: 'a', design: 'a' })
    let ticked = false
    setTimeout(() => { ticked = true }, 10)
    const started = Date.now()
    // 2 s: under a full parallel test run the fake check itself can take a moment to start.
    const check = await checkMoveIn({ made, rows: [], buildDir: dir, design: 'a', timeoutMs: 2000 })
    expect(Date.now() - started).toBeLessThan(8000)
    expect(ticked).toBe(true)
    expect(check.problems.join('\n')).toMatch(/database check did not finish within 2 s/)
    expect(existsSync(pidFile)).toBe(true)
    const pid = Number(readFileSync(pidFile, 'utf8').trim())
    expect(pid).toBeGreaterThan(1)
    await new Promise((r) => setTimeout(r, 100))
    expect(() => process.kill(pid, 0)).toThrow(/ESRCH/)
  })

  it('keeps the event loop free while the check runs', async () => {
    const { dir } = slowBuild()
    const made = rowFromEnv({ env: env({ NUXT_CMS_STORAGE_LOCAL_DIR: folder() }), id: 'a', design: 'a' })
    let ticks = 0
    const timer = setInterval(() => { ticks++ }, 10)
    await checkMoveIn({ made, rows: [], buildDir: dir, design: 'a', timeoutMs: 500 })
    clearInterval(timer)
    expect(ticks).toBeGreaterThan(5)
  })
})
