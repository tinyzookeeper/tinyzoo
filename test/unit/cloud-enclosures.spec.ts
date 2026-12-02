import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { cmsDecryptDirectorySecret } from '../../packages/cms/server/utils/cmsSite'
import { readStatusOutput, type DirectoryRow, type MoveInReaders } from '../../packages/cms/cli/host-move'
import {
  assertEnclosureId, enclosureBuildDir, enclosureDirectoryKey, listSites, placeSite, rowsInTheWay, takeSiteOut,
  type EnclosureStore, type StoredSite,
} from '../../cloud/shared/enclosures'

// The account app's way of putting a site into an enclosure's directory in Postgres: the same row
// and the same checks as `tinyzoo host add-site` (packages/cms/cli/host-move.ts), against every
// app's rows in the table. The table is a list in memory here; the build is a folder with its
// record; what the build's own tinyzoo says of the database is given as `tinyzoo status` prints it.

const KEY = 'directory-key-of-the-cloud-0123456789abcdef'
const SECRET = 'the-sites-own-app-secret-0123456789abcdef'
const tmp: string[] = []
afterEach(() => { for (const d of tmp.splice(0)) rmSync(d, { recursive: true, force: true }) })
const folder = () => { const d = mkdtempSync(join(tmpdir(), 'cloud-enclosures-')); tmp.push(d); return d }

/** A host build that carries `designs`, on tinyzoo 1.17.0. */
function build(designs: string[]): string {
  const dir = folder()
  writeFileSync(join(dir, 'host-build.json'), JSON.stringify({ built: true, tinyzoo: '1.17.0', builtAt: '2026-12-01T08:00:00.000Z', designs: designs.map((id) => ({ id, version: '0.1.0' })) }))
  for (const id of designs) mkdirSync(join(dir, 'designs', id), { recursive: true })
  return dir
}

function files(): string {
  const dir = folder()
  writeFileSync(join(dir, 'a.jpg'), 'x')
  return dir
}

const env = (over: Record<string, string> = {}): Record<string, string> => ({
  DATABASE_URL: 'postgres://site_user:site-password@db.internal:5432/site_db',
  NUXT_APP_SECRET: SECRET,
  NUXT_CMS_PUBLIC_URL: 'https://www.example-bakery.test',
  NUXT_CMS_STATUS_TOKEN: 'status-token-of-the-site-0123456789',
  NUXT_CMS_STORAGE_LOCAL_DIR: files(),
  NUXT_SESSION_NAME: '__Host-tinyzoo',
  ...over,
})

const status = (applied: number, pending: number, extra = '') =>
  `Database: db\nMigrations: ${applied} applied, ${pending} pending${applied === 0 ? ' (empty database)' : ''}\nUpgrade steps: 3 applied, 0 pending\n${extra}`

/** What the build's tinyzoo says of the database, and the upgrade steps newer than the build. */
function readers(text = status(12, 0), newer: { id: string; since: string }[] = []): Partial<MoveInReaders> & { asked: string[] } {
  const asked: string[] = []
  return {
    asked,
    schema: (_build, designDir, url) => { asked.push(`${designDir}|${url}`); return readStatusOutput(text, 0) },
    newerSteps: async () => newer,
    rights: async () => [],
  }
}

/** The table `tenant_sites` in memory: one turn at a time, writes kept only when the turn ends well. */
function memoryStore(initial: StoredSite[] = []): EnclosureStore & { rows: StoredSite[]; turns: number } {
  const store = {
    rows: structuredClone(initial),
    turns: 0,
    async all() { return structuredClone(store.rows) },
    async turn<T>(enclosure: string, fn: (all: StoredSite[], write: any) => Promise<T>): Promise<T> {
      store.turns++
      const next = structuredClone(store.rows)
      const out = await fn(structuredClone(next), {
        async put(id: string, row: Record<string, unknown>) {
          const at = next.findIndex((r) => r.id === id)
          if (at >= 0 && next[at]!.app !== enclosure) throw new Error(`the id "${id}" is another app's in the site directory`)
          if (at >= 0) next[at] = { id, app: enclosure, row }
          else next.push({ id, app: enclosure, row })
        },
        async remove(id: string) {
          const at = next.findIndex((r) => r.id === id && r.app === enclosure)
          if (at >= 0) next.splice(at, 1)
        },
      })
      store.rows = next
      return out
    },
  }
  return store
}

const templateSite = (id: string, hosts: string[], alsoHosts: string[] = []): StoredSite => ({ id, app: 'templates', row: { id, hosts, alsoHosts, publicUrl: `http://${hosts[0]}`, databaseUrl: 'enc:v1:aaaa', secret: 'enc:v1:bbbb' } })

describe('enclosure ids, keys and builds', () => {
  it('an enclosure is not one of the cloud\'s own apps, and its id is an app id', () => {
    expect(assertEnclosureId('clients')).toBe('clients')
    expect(() => assertEnclosureId('templates')).toThrow(/cloud's own apps/)
    expect(() => assertEnclosureId('basic')).toThrow(/cloud's own apps/)
    expect(() => assertEnclosureId('Clients')).toThrow()
    expect(() => assertEnclosureId('../x')).toThrow()
  })

  it('each enclosure has a key of its own, made from the directory key; never the key itself', () => {
    const a = enclosureDirectoryKey(KEY, 'clients')
    expect(a).toBe(enclosureDirectoryKey(KEY, 'clients'))
    expect(a).not.toBe(enclosureDirectoryKey(KEY, 'clients-2'))
    expect(a).not.toContain(KEY)
    expect(a.length).toBeGreaterThanOrEqual(32)
    expect(() => enclosureDirectoryKey('short', 'clients')).toThrow(/32/)
  })

  it('the build is <builds>/<id>, and the setting is needed', () => {
    expect(enclosureBuildDir('/srv/builds', 'clients')).toBe('/srv/builds/clients')
    expect(() => enclosureBuildDir('', 'clients')).toThrow(/NUXT_HOSTING_ENCLOSURES_BUILDS/)
  })
})

describe('placeSite: a site moves into an enclosure only when every check passes', () => {
  it('a dry run (the default) checks everything and writes nothing', async () => {
    const store = memoryStore()
    const read = readers()
    const out = await placeSite('clients', { id: 'bakery', env: env() }, { store, directoryKey: KEY, buildDir: build(['bakery']), readers: read })
    expect(out).toMatchObject({ ok: true, dryRun: true, written: false, problems: [] })
    expect(out.passed.join('\n')).toMatch(/carries the design "bakery" 0\.1\.0, on tinyzoo 1\.17\.0/)
    expect(out.passed.join('\n')).toMatch(/12 migrations .* 0 pending/)
    expect(out.passed.join('\n')).toMatch(/the files: 1 in /)
    expect(out.notes.join('\n')).toMatch(/NUXT_SESSION_NAME/)
    // The database was read as the build sees it: the design's folder in the build, the site's own address.
    expect(read.asked[0]).toMatch(/designs\/bakery\|postgres:\/\/site_user:site-password@db\.internal/)
    expect(store.rows).toEqual([])
    expect(store.turns).toBe(0)
  })

  it('writes the row with its secrets encrypted with the enclosure\'s own key, and never shows them', async () => {
    const store = memoryStore([templateSite('t1', ['shop.tinyzoo.site'])])
    const out = await placeSite('clients', { id: 'bakery', env: env(), hosts: ['www.example-bakery.test'], alsoHosts: ['bakery.tinyzoo.site'], dryRun: false }, { store, directoryKey: KEY, buildDir: build(['bakery']), readers: readers() })
    expect(out).toMatchObject({ ok: true, written: true })
    const stored = store.rows.find((r) => r.id === 'bakery')!
    expect(stored.app).toBe('clients')
    expect(stored.row).toMatchObject({ id: 'bakery', hosts: ['www.example-bakery.test'], alsoHosts: ['bakery.tinyzoo.site'], model: 'bakery' })
    const text = JSON.stringify(stored.row)
    expect(text).not.toContain('site-password')
    expect(text).not.toContain(SECRET)
    expect(text).not.toContain('status-token-of-the-site')
    // The enclosure opens them with its key (what it is given as NUXT_CMS_TENANCY_KEY); the directory key does not.
    const own = enclosureDirectoryKey(KEY, 'clients')
    expect(cmsDecryptDirectorySecret(String(stored.row.secret), own)).toBe(SECRET)
    expect(() => cmsDecryptDirectorySecret(String(stored.row.secret), KEY)).toThrow()
    // What is answered shows no secret either.
    const shown = JSON.stringify(out)
    expect(shown).not.toContain('site-password')
    expect(shown).not.toContain(SECRET)
    expect(shown).not.toContain('status-token-of-the-site')
  })

  it('refuses a database that is not exactly what the build expects', async () => {
    const place = (text: string, newer: { id: string; since: string }[] = [], allowMigrate = false) =>
      placeSite('clients', { id: 'bakery', env: env(), dryRun: false, allowMigrate }, { store: memoryStore(), directoryKey: KEY, buildDir: build(['bakery']), readers: readers(text, newer) })
    expect((await place(status(11, 1))).problems.join('\n')).toMatch(/would change the database on its first request \(1 migration/)
    expect((await place(status(12, 0, '⚠ the database has 2 migrations this code does not know'))).problems.join('\n')).toMatch(/2 migration\(s\) that the shared app does not know/)
    expect((await place(status(12, 0, 'Out of order: 0012'))).problems.join('\n')).toMatch(/out of order/)
    expect((await place(status(12, 0), [{ id: '0005-new-step', since: '1.18.0' }])).problems.join('\n')).toMatch(/newer than the shared app's 1\.17\.0: 0005-new-step \(1\.18\.0\)/)
    expect((await place(status(0, 12))).problems.join('\n')).toMatch(/the database is empty: is it the right one/)
    expect((await place(status(11, 1))).problems.join('\n')).toMatch(/`allowMigrate: true`/)
    // A new site's empty database, said on purpose.
    const fresh = await place(status(0, 12), [], true)
    expect(fresh.ok).toBe(true)
    expect(fresh.notes.join('\n')).toMatch(/empty: the shared app applies/)
  })

  it('refuses a build without the design, an id or a host another app has, a missing folder, a bad id', async () => {
    const store = memoryStore([templateSite('bakery-old', ['www.example-bakery.test']), templateSite('taken', ['taken.tinyzoo.site'])])
    const ctx = { store, directoryKey: KEY, readers: readers() }
    const noDesign = await placeSite('clients', { id: 'bakery', env: env(), dryRun: false }, { ...ctx, buildDir: build(['other']) })
    expect(noDesign.problems.join('\n')).toMatch(/does not carry the design "bakery" \(it carries: other\)/)
    const hostTaken = await placeSite('clients', { id: 'bakery', env: env(), dryRun: false }, { ...ctx, buildDir: build(['bakery']) })
    expect(hostTaken.problems.join('\n')).toMatch(/the host www\.example-bakery\.test is the site "bakery-old"'s/)
    const idTaken = await placeSite('clients', { id: 'taken', design: 'bakery', env: env(), hosts: ['new.example.test'], dryRun: false }, { ...ctx, buildDir: build(['bakery']) })
    expect(idTaken.problems.join('\n')).toMatch(/has a site "taken" already/)
    const noFiles = await placeSite('clients', { id: 'bakery', env: env({ NUXT_CMS_STORAGE_LOCAL_DIR: '/nowhere/at/all' }), hosts: ['b.example.test'], dryRun: false }, { ...ctx, buildDir: build(['bakery']) })
    expect(noFiles.problems.join('\n')).toMatch(/\/nowhere\/at\/all is not there/)
    const badId = await placeSite('clients', { id: 'Bakery!', design: 'bakery', env: env(), hosts: ['c.example.test'], dryRun: false }, { ...ctx, buildDir: build(['bakery']) })
    expect(badId.problems.join('\n')).toMatch(/is not a site id/)
    const noToken = await placeSite('clients', { id: 'bakery', env: env({ NUXT_CMS_STATUS_TOKEN: '' }), hosts: ['d.example.test'], dryRun: false }, { ...ctx, buildDir: build(['bakery']) })
    expect(noToken.problems.join('\n')).toMatch(/NUXT_CMS_STATUS_TOKEN/)
    // Nothing of it was written.
    expect(store.rows.map((r) => r.id)).toEqual(['bakery-old', 'taken'])
    expect(store.turns).toBe(0)
  })

  it('refuses a database whose user may not run tinyzoo\'s migration step', async () => {
    const out = await placeSite('clients', { id: 'bakery', env: env(), dryRun: false }, {
      store: memoryStore(), directoryKey: KEY, buildDir: build(['bakery']),
      readers: { ...readers(), rights: async () => ['the site\'s database user site_user may not CREATE in its database'] },
    })
    expect(out).toMatchObject({ ok: false, written: false })
    expect(out.problems).toEqual(['the site\'s database user site_user may not CREATE in its database'])
  })

  it('refuses without the directory key, and an enclosure named like a cloud app', async () => {
    const out = await placeSite('clients', { id: 'bakery', env: env(), dryRun: false }, { store: memoryStore(), directoryKey: '', buildDir: build(['bakery']), readers: readers() })
    expect(out.problems.join('\n')).toMatch(/NUXT_HOSTING_SHARED_DIRECTORY_KEY/)
    await expect(placeSite('templates', { id: 'bakery', env: env() }, { store: memoryStore(), directoryKey: KEY, buildDir: build(['bakery']), readers: readers() })).rejects.toThrow(/cloud's own apps/)
  })

  it('checks the hosts again inside the turn: a row written meanwhile wins, nothing is overwritten', async () => {
    const store = memoryStore()
    const all = store.all.bind(store)
    // Between the checks and the turn, another writer adds a site with the same host.
    store.all = async () => {
      const seen = await all()
      store.rows.push(templateSite('late', ['www.example-bakery.test']))
      return seen
    }
    const out = await placeSite('clients', { id: 'bakery', env: env(), dryRun: false }, { store, directoryKey: KEY, buildDir: build(['bakery']), readers: readers() })
    expect(out).toMatchObject({ ok: false, written: false })
    expect(out.problems.join('\n')).toMatch(/www\.example-bakery\.test is the site "late"'s/)
    expect(store.rows.map((r) => r.id)).toEqual(['late'])
  })
})

describe('takeSiteOut and listSites', () => {
  async function withBakery() {
    const store = memoryStore([templateSite('t1', ['shop.tinyzoo.site'])])
    await placeSite('clients', { id: 'bakery', env: env(), dryRun: false }, { store, directoryKey: KEY, buildDir: build(['bakery']), readers: readers() })
    return store
  }

  it('a dry run says what would happen; then the row goes', async () => {
    const store = await withBakery()
    const dry = await takeSiteOut('clients', { id: 'bakery' }, { store })
    expect(dry).toMatchObject({ ok: true, dryRun: true, written: false })
    expect(dry.notes.join('\n')).toMatch(/404/)
    expect(store.rows.map((r) => r.id)).toEqual(['t1', 'bakery'])
    const done = await takeSiteOut('clients', { id: 'bakery', dryRun: false }, { store })
    expect(done).toMatchObject({ ok: true, written: true })
    expect(store.rows.map((r) => r.id)).toEqual(['t1'])
  })

  it('marks a site moved, keeping its sealed row; refuses another app\'s site and a bad address', async () => {
    const store = await withBakery()
    const before = store.rows.find((r) => r.id === 'bakery')!.row
    expect((await takeSiteOut('clients', { id: 'bakery', movedTo: 'https://new.example.test/', dryRun: false }, { store })).written).toBe(true)
    const after = store.rows.find((r) => r.id === 'bakery')!.row
    expect(after).toMatchObject({ state: 'moved', movedTo: 'https://new.example.test', secret: before.secret, databaseUrl: before.databaseUrl })
    expect((await takeSiteOut('clients', { id: 't1', dryRun: false }, { store })).problems.join('\n')).toMatch(/a site of "templates", not of this enclosure/)
    expect((await takeSiteOut('clients', { id: 'nobody', dryRun: false }, { store })).problems.join('\n')).toMatch(/no site "nobody"/)
    expect((await takeSiteOut('clients', { id: 'bakery', movedTo: 'ftp://x' }, { store })).problems.join('\n')).toMatch(/movedTo must be an address/)
    expect(store.rows.map((r) => r.id)).toEqual(['t1', 'bakery'])
  })

  it('lists only the enclosure\'s own rows, without secrets', async () => {
    const store = await withBakery()
    const listed = listSites('clients', await store.all())
    expect(listed.map((r) => r.id)).toEqual(['bakery'])
    expect(JSON.stringify(listed)).toMatch(/enc:v1:…/)
    expect(JSON.stringify(listed)).not.toContain(SECRET)
  })
})

describe('placeSite: two sites never share a database or a folder', () => {
  const ctx = (store: EnclosureStore) => ({ store, directoryKey: KEY, buildDir: build(['bakery', 'shop']), readers: readers() })
  const first = async (store: EnclosureStore, over: Record<string, string> = {}) =>
    placeSite('clients', { id: 'bakery', env: env(over), hosts: ['www.example-bakery.test'], dryRun: false }, ctx(store))

  it('refuses the database of a site of the same enclosure, whatever user it is reached with', async () => {
    const store = memoryStore()
    expect((await first(store)).written).toBe(true)
    const other = await placeSite('clients', { id: 'shop', env: env({ DATABASE_URL: 'postgresql://another:pw@DB.internal/site_db', NUXT_CMS_PUBLIC_URL: 'https://shop.example.test' }), dryRun: false }, ctx(store))
    expect(other).toMatchObject({ ok: false, written: false })
    expect(other.problems.join('\n')).toMatch(/database db\.internal:5432\/site_db is the site "bakery"'s too/)
    expect(JSON.stringify(other)).not.toMatch(/site-password|another:pw/)
    expect(store.rows.map((r) => r.id)).toEqual(['bakery'])
  })

  it('accepts another database on the same host', async () => {
    const store = memoryStore()
    await first(store)
    const other = await placeSite('clients', { id: 'shop', env: env({ DATABASE_URL: 'postgres://site_user:site-password@db.internal:5432/shop_db', NUXT_CMS_PUBLIC_URL: 'https://shop.example.test' }), dryRun: false }, ctx(store))
    expect(other).toMatchObject({ ok: true, written: true })
  })

  it('refuses a files\' folder that is the same as or inside another site\'s', async () => {
    const store = memoryStore()
    const dir = files()
    await first(store, { NUXT_CMS_STORAGE_LOCAL_DIR: dir })
    mkdirSync(join(dir, 'inner'))
    const other = await placeSite('clients', { id: 'shop', env: env({ DATABASE_URL: 'postgres://u:p@db.internal/shop_db', NUXT_CMS_STORAGE_LOCAL_DIR: join(dir, 'inner'), NUXT_CMS_PUBLIC_URL: 'https://shop.example.test' }), dryRun: false }, ctx(store))
    expect(other.problems.join('\n')).toMatch(/files' folder .* the site "bakery"'s/)
  })

  it('checks again inside the turn, against the table as it is then', async () => {
    const store = memoryStore()
    await first(store)
    const racing: EnclosureStore = { ...store, all: async () => [], turn: (e, fn) => store.turn(e, fn) }
    const other = await placeSite('clients', { id: 'shop', env: env({ DATABASE_URL: 'postgres://u:p@db.internal:5432/site_db', NUXT_CMS_PUBLIC_URL: 'https://shop.example.test' }), dryRun: false }, ctx(racing))
    expect(other).toMatchObject({ ok: false, written: false })
    expect(other.problems.join('\n')).toMatch(/database .* is the site "bakery"'s too/)
  })
})

describe('rowsInTheWay: a database or a folder of the cloud\'s own apps', () => {
  const row = (id: string, over: Partial<DirectoryRow> = {}): DirectoryRow => ({ id, hosts: [`${id}.tinyzoo.site`], publicUrl: `https://${id}.tinyzoo.site`, databaseUrl: `postgres://u:p@db.internal/${id}`, secret: SECRET, ...over })
  it('two rows of one app on one database are refused; the rows of other apps are sealed and left to their own checks', () => {
    expect(rowsInTheWay([row('s2', { databaseUrl: 'postgres://x:y@db.internal:5432/s1' })], [row('s1')]).join()).toMatch(/database db\.internal:5432\/s1 is the site "s1"'s too/)
    // Rows of other apps are encrypted with other keys: their addresses cannot be compared here (the enclosure's own rows are, in placeSite).
    const sealed: StoredSite = { id: 'b', app: 'clients', row: { id: 'b', hosts: ['b.example.test'], databaseUrl: 'enc:v1:aaaa' } }
    expect(rowsInTheWay([row('s2')], [], [sealed])).toEqual([])
  })
})

describe('rowsInTheWay: the cloud\'s own apps write no row another row stands in the way of', () => {
  const row = (id: string, hosts: string[], alsoHosts: string[] = []): DirectoryRow => ({ id, hosts, alsoHosts, publicUrl: `https://${hosts[0]}`, databaseUrl: 'postgres://x', secret: SECRET })
  it('a host or an id of another app, or a host twice in one app', () => {
    const enclosureRow: StoredSite = { id: 'bakery', app: 'clients', row: { id: 'bakery', hosts: ['www.example-bakery.test'], alsoHosts: [] } }
    expect(rowsInTheWay([row('s1', ['s1.tinyzoo.site'])], [row('s1', ['s1.tinyzoo.site'])], [enclosureRow])).toEqual([])
    expect(rowsInTheWay([row('s1', ['s1.tinyzoo.site'], ['www.example-bakery.test'])], [], [enclosureRow])).toEqual(['the host www.example-bakery.test is the site "bakery"\'s'])
    expect(rowsInTheWay([row('bakery', ['b.tinyzoo.site'])], [], [enclosureRow])).toEqual(['the directory has a site "bakery" already'])
    expect(rowsInTheWay([row('s2', ['s1.tinyzoo.site'])], [row('s1', ['s1.tinyzoo.site']), row('s2', ['s1.tinyzoo.site'])])).toEqual(['the host s1.tinyzoo.site is the site "s1"\'s'])
  })
})
