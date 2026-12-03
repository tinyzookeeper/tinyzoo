import { writeSync } from 'node:fs'
import pg from 'pg'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Client, PNG_1x1 } from '../helpers/api'
import { siteClient, siteQuery, startTenants, tenantGet, until, type Tenants } from '../helpers/tenants'

// The database side of a change of structure, under failure (docs/custom-types-plan.md, sections 4 to 7).
// Each test describes what a site owner should be able to rely on when the database is not in its
// usual state: another change holds the lock, a name is taken, the user may not create, a table is
// gone, a connection dies, a long table is altered. Every test asserts the safe behaviour.
//
// Site A is the one the tests work on; site B only supplies a second database role.
const MODEL_LOCK = 72_011_070
const DELETE_WAIT_MS = 1500
let t: Tenants
let adminA: Client
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const text = (label: string) => ({ en: label })
const textField = (key: string, extra: Record<string, unknown> = {}) => ({ key, type: 'text', label: text(key), ...extra })
// Written straight to stderr so a passing test shows its numbers too.
const note = (what: string, value: unknown) => writeSync(2, `[report] ${what}: ${typeof value === 'string' ? value : JSON.stringify(value)}\n`.slice(0, 700))

/** Everything a response says about itself, for failure messages and for matching a message. */
const said = (res: { body: any }) => JSON.stringify(res.body ?? '')
const codeOf = (res: { body: any }) => res.body?.data?.code as string | undefined
const lines = (from: number) => t.server.logs.join('').slice(from)
const logMark = () => t.server.logs.join('').length

async function connect(url: string): Promise<pg.Client> {
  const c = new pg.Client({ connectionString: url })
  await c.connect()
  return c
}
/** A connection as the cluster's superuser to site A's database. */
function superToA(): Promise<pg.Client> {
  const u = new URL(t.adminUrl)
  u.pathname = `/${t.a.database}`
  return connect(u.toString())
}
async function asSuper<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = await superToA()
  try { return await fn(c) }
  finally { await c.end() }
}

const version = async (): Promise<number> => (await siteQuery(t.a, 'select coalesce(max(version), 0)::int as v from cms_model'))[0].v
/** Every table, index, sequence and choice type of the custom types, as `kind:name`. */
const objects = async (): Promise<string[]> => (await siteQuery(t.a,
  `select c.relkind::text || ':' || c.relname as n from pg_class c join pg_namespace s on s.oid = c.relnamespace
     where s.nspname = 'public' and c.relname like 'custom!_%' escape '!'
   union all select 'e:' || typname from pg_type where typtype = 'e' and typname like 'custom!_%' escape '!'
   order by 1`)).map((r) => r.n)

async function model(c: Client = adminA): Promise<any> {
  const res = await c.get('/api/cms/_model')
  if (res.status !== 200) throw new Error(`GET /api/cms/_model: ${res.status} ${said(res)}`)
  return res.body
}
/** A change against the current version (a stale one, made by the server's own work in between, is tried again). */
async function change(c: Client, ops: unknown[], extra: Record<string, unknown> = {}) {
  for (let round = 0; ; round++) {
    const m = await model(c)
    const res = await c.post('/api/cms/_model', { baseVersion: m.version, ops, ...extra })
    if (res.status === 409 && codeOf(res) === 'stale-version' && round < 4) continue
    return res
  }
}
async function mustChange(ops: unknown[], c: Client = adminA) {
  const res = await change(c, ops)
  if (res.status !== 200) throw new Error(`change ${JSON.stringify(ops).slice(0, 300)}: ${res.status} ${said(res)}`)
  return res.body
}
const addType = (name: string, extra: Record<string, unknown> = {}) => ({ op: 'type.add', name, label: text(name), labelSingular: text(name), ...extra })
const waitDeleteWait = (hiddenAt: number) => sleep(Math.max(0, DELETE_WAIT_MS + 400 - (performance.now() - hiddenAt)))

/** Holds the site's structure lock (or a row lock) in a transaction of its own, as the site's database user. */
async function holdLock(sql: string): Promise<{ pid: number; release: () => Promise<void> }> {
  const c = await connect(t.a.databaseUrl)
  await c.query('begin')
  await c.query(sql)
  const pid = (await c.query('select pg_backend_pid() as pid')).rows[0].pid as number
  let done = false
  return {
    pid,
    async release() {
      if (done) return
      done = true
      await c.query('rollback').catch(() => {})
      await c.end().catch(() => {})
    },
  }
}

beforeAll(async () => {
  t = await startTenants('ctdb', {
    NUXT_CMS_CUSTOM_TYPES: 'on',
    CMS_TEST_MODEL_DELETE_WAIT_MS: String(DELETE_WAIT_MS),
  })
  adminA = siteClient(t.a, 'admin')
  // A type every test can lean on, with one entry.
  await mustChange([addType('custom_keep', { page: { prefix: 'keep' }, publish: true }), { op: 'field.add', type: 'custom_keep', field: textField('note') }])
  const made = await adminA.post('/api/cms/custom_keep', { title: 'Kept', slug: 'kept', note: 'hello', status: 'published' })
  if (made.status !== 201 && made.status !== 200) throw new Error(`first entry: ${made.status} ${said(made)}`)
}, 240_000)

// What the server logged during a test, for the failures (the answers hide the cause).
let testMark = 0
beforeEach(() => { testMark = logMark() })
afterEach((ctx) => {
  const errors = lines(testMark).split('\n').filter((l) => /^\[cms\]|error|failed/i.test(l) && !/^\s*at /.test(l)).slice(0, 4)
  if (errors.length) note(`server log during "${ctx.task.name.slice(0, 50)}"`, errors.join(' | ').slice(0, 600))
})

afterAll(async () => {
  try {
    await asSuper((c) => c.query('grant create on schema public to pg_database_owner'))
    await asSuper((c) => c.query('drop role if exists ctdb_probe'))
  }
  catch { /* the server may be gone already */ }
  await t?.stop()
})

describe('waiting for another change', () => {
  it('answers busy within a bounded time while another change holds the structure lock, changes nothing, and works once the lock is free', async () => {
    const was = await version()
    const objectsBefore = await objects()
    const lock = await holdLock(`select pg_advisory_xact_lock(${MODEL_LOCK})`)
    const timer = setTimeout(() => { void lock.release() }, 12_000)
    const started = performance.now()
    let res: Awaited<ReturnType<typeof change>>
    try { res = await change(adminA, [addType('custom_wait1')]) }
    finally { clearTimeout(timer); await lock.release() }
    const elapsed = performance.now() - started
    note('lock held 12 s, change answered', `${res.status} after ${elapsed.toFixed(0)} ms ${said(res).slice(0, 300)}`)
    expect(res.status, said(res)).toBe(503)
    expect(codeOf(res)).toBe('busy')
    expect(elapsed).toBeLessThan(11_000)
    expect(await version()).toBe(was)
    expect(await objects()).toEqual(objectsBefore)
    const later = await change(adminA, [addType('custom_wait2')])
    expect(later.status, said(later)).toBe(200)
  }, 60_000)

  it('answers busy, not a server error, when the statement time limit is shorter than the wait', async () => {
    const instance = await t.startInstance({ NUXT_CMS_TENANCY_STATEMENT_SECONDS: '1' })
    const short = siteClient({ url: `http://site-a.localhost:${instance.port}`, cookies: t.a.cookies }, 'admin')
    const mark = instance.server.logs.join('').length
    const was = await version()
    const lock = await holdLock(`select pg_advisory_xact_lock(${MODEL_LOCK})`)
    const timer = setTimeout(() => { void lock.release() }, 4000)
    const started = performance.now()
    let res: Awaited<ReturnType<typeof change>>
    try { res = await change(short, [addType('custom_wait3')]) }
    finally { clearTimeout(timer); await lock.release() }
    note('statement limit 1 s, lock held 4 s, change answered', `${res.status} after ${(performance.now() - started).toFixed(0)} ms ${said(res).slice(0, 300)}`)
    note('statement limit log', instance.server.logs.join('').slice(mark).split('\n').filter((l) => /change of the content types|57014|timeout/i.test(l)).slice(0, 3).join(' | '))
    expect(res.status, said(res)).toBe(503)
    expect(codeOf(res)).toBe('busy')
    expect(await version()).toBe(was)
  }, 60_000)
})

describe('a clash in the database', () => {
  it('refuses, naming it, a type whose table already exists in the database, and leaves nothing behind', async () => {
    await siteQuery(t.a, 'create table custom_course (id int)')
    try {
      const was = await version()
      const objectsBefore = await objects()
      const res = await change(adminA, [addType('custom_course')])
      note('table clash', `${res.status} ${said(res).slice(0, 300)}`)
      expect([409, 422], said(res)).toContain(res.status)
      expect(said(res)).toMatch(/custom_course/)
      expect(await version()).toBe(was)
      expect(await objects()).toEqual(objectsBefore)
    }
    finally { await siteQuery(t.a, 'drop table if exists custom_course') }
  })

  it('refuses, naming it, a choice field whose type name already exists in the database, and leaves nothing behind', async () => {
    await mustChange([addType('custom_ev')])
    await siteQuery(t.a, `create type custom_ev_kind as enum ('x')`)
    try {
      const was = await version()
      const objectsBefore = await objects()
      const res = await change(adminA, [{ op: 'field.add', type: 'custom_ev', field: { key: 'kind', type: 'select', label: text('Kind'), options: [{ value: 'a', label: text('A') }, { value: 'b', label: text('B') }] } }])
      note('enum clash', `${res.status} ${said(res).slice(0, 300)}`)
      expect([409, 422], said(res)).toContain(res.status)
      expect(said(res)).toMatch(/custom_ev_kind/)
      expect(await version()).toBe(was)
      expect(await objects()).toEqual(objectsBefore)
    }
    finally { await siteQuery(t.a, 'drop type if exists custom_ev_kind') }
  })

  it('leaves nothing of the earlier operations when the last statement of a change fails', async () => {
    await siteQuery(t.a, 'create table custom_m3 (id int)')
    try {
      const was = await version()
      const objectsBefore = await objects()
      const res = await change(adminA, [
        addType('custom_m1'),
        { op: 'field.add', type: 'custom_m1', field: { key: 'kind', type: 'select', label: text('Kind'), options: [{ value: 'a', label: text('A') }] } },
        { op: 'field.add', type: 'custom_keep', field: textField('late') },
        addType('custom_m2'),
        addType('custom_m3'),
      ])
      note('last statement fails', `${res.status} ${said(res).slice(0, 300)}`)
      expect([409, 422], said(res)).toContain(res.status)
      expect(await version()).toBe(was)
      expect(await objects()).toEqual(objectsBefore)
      const cols = (await siteQuery(t.a, `select column_name from information_schema.columns where table_name = 'custom_keep'`)).map((r) => r.column_name)
      expect(cols).not.toContain('late')
      expect((await model()).doc.types.map((x: any) => x.name)).not.toContain('custom_m1')
    }
    finally { await siteQuery(t.a, 'drop table if exists custom_m3') }
  })
})

describe('no right to create', () => {
  it('says so clearly, in the answer and in the log, while the model and the pages keep working', async () => {
    await asSuper((c) => c.query(`revoke create on schema public from public, pg_database_owner, ${JSON.stringify(t.a.role)}`))
    const mark = logMark()
    try {
      const was = await version()
      const res = await change(adminA, [addType('custom_nocreate')])
      const shown = String(res.body?.data?.message ?? res.body?.statusMessage ?? res.body?.message ?? '')
      note('no right to create', `${res.status} ${said(res).slice(0, 300)}`)
      note('no right to create log', lines(mark).split('\n').filter((l) => /change of the content types|permission denied/i.test(l)).slice(0, 3).join(' | '))
      expect(res.status).toBeGreaterThanOrEqual(400)
      expect(shown).not.toBe('The content types could not be changed')
      expect(shown).toMatch(/permission|right|privilege|allow/i)
      expect(lines(mark)).toMatch(/database user[^\n]{0,60}(right|permission|privilege)/i)
      expect(await version()).toBe(was)
      expect((await adminA.get('/api/cms/_model')).status).toBe(200)
      expect((await adminA.get('/api/cms/custom_keep')).status).toBe(200)
      expect((await tenantGet(t.a.url, '/api/content/custom_keep')).status).toBe(200)
      expect((await tenantGet(t.a.url, '/api/content/post')).status).toBe(200)
    }
    finally { await asSuper((c) => c.query('grant create on schema public to pg_database_owner')) }
    const after = await change(adminA, [addType('custom_nocreate')])
    expect(after.status, said(after)).toBe(200)
  })
})

describe('a table missing', () => {
  it('keeps the model, the other types and the design working, names the missing table, and leaves the type out once the site reloads', async () => {
    await mustChange([addType('custom_gone', { page: { prefix: 'gone' }, publish: true })])
    expect((await adminA.post('/api/cms/custom_gone', { title: 'One', slug: 'one', status: 'published' })).status).toBe(201)
    // A rename makes the table as missing as a drop does (the server's next query says 42P01), and can be undone.
    await asSuper((c) => c.query('alter table custom_gone rename to custom_gone_x'))
    try {
      // While the loaded model still has the type: the structure editor opens, and a change of the type names the table.
      const model = await adminA.get('/api/cms/_model')
      expect(model.status, said(model)).toBe(200)
      expect(model.body.entries.custom_gone).toBeUndefined()
      expect(model.body.entries.custom_keep).toBeTypeOf('number')
      const post = (ops: unknown[]) => version().then((v) => adminA.post('/api/cms/_model', { baseVersion: v, ops }))
      const own = await post([{ op: 'field.add', type: 'custom_gone', field: textField('onGone') }])
      note('missing table, a change of the missing type', `${own.status} ${said(own).slice(0, 300)}`)
      expect(own.status, said(own)).toBe(409)
      expect(own.body.data).toMatchObject({ code: 'table-missing', name: 'custom_gone' })
      // A change of another type passes, and the site reads its model again.
      const other = await post([{ op: 'field.add', type: 'custom_keep', field: textField('whileGone') }])
      expect(other.status, said(other)).toBe(200)

      const routes: [string, () => Promise<{ status: number; body: any }>][] = [
        ['GET /api/cms/_model', () => adminA.get('/api/cms/_model')],
        ['GET /api/cms/_graph', () => adminA.get('/api/cms/_graph')],
        ['GET /api/cms/custom_gone', () => adminA.get('/api/cms/custom_gone')],
        ['POST /api/cms/custom_gone', () => adminA.post('/api/cms/custom_gone', { title: 'Two', slug: 'two' })],
        ['GET /api/content/custom_gone', () => tenantGet(t.a.url, '/api/content/custom_gone')],
        ['GET /api/cms/custom_keep', () => adminA.get('/api/cms/custom_keep')],
        ['GET /api/content/custom_keep', () => tenantGet(t.a.url, '/api/content/custom_keep')],
        ['GET /api/cms/post', () => adminA.get('/api/cms/post')],
        ['GET /api/content/post', () => tenantGet(t.a.url, '/api/content/post')],
      ]
      const seen: Record<string, { status: number; body: any }> = {}
      for (const [name, run] of routes) {
        seen[name] = await run()
        note(`missing table, ${name}`, `${seen[name]!.status} ${said(seen[name]!).slice(0, 200)}`)
      }
      for (const name of ['GET /api/cms/_model', 'GET /api/cms/_graph', 'GET /api/cms/custom_keep', 'GET /api/content/custom_keep', 'GET /api/cms/post', 'GET /api/content/post']) {
        expect.soft(seen[name]!.status, name).toBe(200)
      }
      for (const name of ['GET /api/cms/custom_gone', 'POST /api/cms/custom_gone', 'GET /api/content/custom_gone']) {
        expect.soft(seen[name]!.status, `${name}: ${said(seen[name]!)}`).toBe(404)
      }
      expect(seen['GET /api/cms/_model']!.body.problems).toContainEqual(expect.objectContaining({ type: 'custom_gone', message: expect.stringMatching(/table is missing/) }))
      expect(lines(0)).toMatch(/custom_gone is left out: its table is missing/)
    }
    finally { await asSuper((c) => c.query('alter table if exists custom_gone_x rename to custom_gone')) }
  })
})

describe('a connection killed mid-change', () => {
  it('answers an error instead of hanging, changes nothing, and the next change succeeds', async () => {
    const was = await version()
    const objectsBefore = await objects()
    const lock = await holdLock(`select pg_advisory_xact_lock(${MODEL_LOCK})`)
    let res: Awaited<ReturnType<typeof change>> | 'hung'
    try {
      const pending = change(adminA, [addType('custom_killed')])
      const waiting = await asSuper((c) => until('the change to wait for the lock', async () => (await c.query(
        `select pid from pg_stat_activity where datname = $1 and usename = $2 and wait_event_type = 'Lock' and pid <> $3 and query ilike '%pg_advisory_xact_lock%'`,
        [t.a.database, t.a.role, lock.pid])).rows, (rows) => rows.length > 0, 10_000))
      await asSuper((c) => c.query('select pg_terminate_backend($1)', [waiting[0]!.pid]))
      res = await Promise.race([pending, sleep(15_000).then(() => 'hung' as const)])
    }
    finally { await lock.release() }
    expect(res, 'the change hung').not.toBe('hung')
    const answered = res as Awaited<ReturnType<typeof change>>
    note('backend killed inside the change', `${answered.status} ${said(answered).slice(0, 300)}`)
    expect(answered.status).toBeGreaterThanOrEqual(400)
    expect(await version()).toBe(was)
    expect(await objects()).toEqual(objectsBefore)
    const next = await change(adminA, [addType('custom_killed')])
    expect(next.status, said(next)).toBe(200)
  }, 60_000)
})

describe('a new choice used in the same change', () => {
  it('adds a choice and makes it the default in one call, or refuses clearly', async () => {
    await mustChange([
      addType('custom_sel', { page: { prefix: 'sel' }, publish: true }),
      { op: 'field.add', type: 'custom_sel', field: { key: 'level', type: 'select', label: text('Level'), options: [{ value: 'a', label: text('A') }, { value: 'b', label: text('B') }] } },
    ])
    expect((await adminA.post('/api/cms/custom_sel', { title: 'One', slug: 'one', level: 'a', status: 'published' })).status).toBe(201)
    const was = await version()
    const res = await change(adminA, [{ op: 'field.update', type: 'custom_sel', key: 'level', addOptions: [{ value: 'c', label: text('C') }], default: 'c' }])
    note('new choice used as default', `${res.status} ${said(res).slice(0, 300)}`)
    expect(res.status, said(res)).not.toBe(500)
    expect([200, 409, 422, 503], said(res)).toContain(res.status)
    if (res.status === 200) {
      const fresh = await adminA.post('/api/cms/custom_sel', { title: 'Two', slug: 'two' })
      expect(fresh.body.row?.level ?? fresh.body.level).toBe('c')
    }
    else expect(await version()).toBe(was)
  })

  it('adds a choice field with a default to a type that has entries, or refuses clearly', async () => {
    const res = await change(adminA, [{ op: 'field.add', type: 'custom_sel', field: { key: 'size', type: 'select', label: text('Size'), options: [{ value: 's', label: text('S') }, { value: 'm', label: text('M') }], default: 'm' } }])
    note('new choice field with a default, entries present', `${res.status} ${said(res).slice(0, 300)}`)
    expect(res.status, said(res)).toBe(200)
    const list = await adminA.get('/api/cms/custom_sel')
    expect(list.body.rows.every((r: any) => r.size === 'm')).toBe(true)
    const required = await change(adminA, [{ op: 'field.add', type: 'custom_sel', field: { key: 'tier', type: 'select', required: true, label: text('Tier'), options: [{ value: 'x', label: text('X') }, { value: 'y', label: text('Y') }], default: 'x' } }])
    note('required choice field with a default, entries present', `${required.status} ${said(required).slice(0, 300)}`)
    expect(required.status, said(required)).not.toBe(500)
    expect([200, 409, 422, 503], said(required)).toContain(required.status)
  })
})

describe('the drop path', () => {
  it('deletes every object of a type for good and touches nothing else', async () => {
    await mustChange([
      addType('custom_target'),
      addType('custom_doomed', { page: { prefix: 'doomed' }, publish: true }),
      { op: 'field.add', type: 'custom_doomed', field: { key: 'kind', type: 'select', label: text('Kind'), options: [{ value: 'a', label: text('A') }, { value: 'b', label: text('B') }] } },
      { op: 'field.add', type: 'custom_doomed', field: { key: 'cover', type: 'media', label: text('Cover') } },
      { op: 'field.add', type: 'custom_doomed', field: { key: 'target', type: 'relation', to: 'custom_target', label: text('Target') } },
      { op: 'field.add', type: 'custom_doomed', field: textField('words') },
      { op: 'field.add', type: 'custom_keep', field: textField('tmpx') },
    ])
    const target = await adminA.post('/api/cms/custom_target', { title: 'Aim', slug: 'aim' })
    const media = await adminA.upload('/api/cms/_media', { name: 'p.png', type: 'image/png', data: PNG_1x1 })
    const made = await adminA.post('/api/cms/custom_doomed', { title: 'Doomed', slug: 'doomed', kind: 'a', words: 'v1', cover: media.body.id, target: target.body.row?.id ?? target.body.id, status: 'published' })
    expect(made.status, said(made)).toBe(201)
    const id = made.body.row?.id ?? made.body.id
    await adminA.patch(`/api/cms/custom_doomed/${id}`, { words: 'v2' })
    const entityRows = async () => (await siteQuery(t.a, `select (select count(*)::int from cms_revisions where entity = 'custom_doomed') as revisions, (select count(*)::int from cms_search where entity = 'custom_doomed') as search`))[0]
    note('rows of the doomed type before the purge', await entityRows())
    const mine = (names: string[]) => names.filter((n) => /^[a-z]:custom_doomed($|_)/.test(n))
    const before = await objects()
    expect(mine(before).length).toBeGreaterThan(0)

    const hidden = await change(adminA, [{ op: 'type.remove', type: 'custom_doomed' }, { op: 'field.remove', type: 'custom_keep', key: 'tmpx' }])
    expect(hidden.status, said(hidden)).toBe(200)
    await waitDeleteWait(performance.now())
    const gone = await change(adminA, [{ op: 'purge', types: ['custom_doomed'], fields: [{ type: 'custom_keep', key: 'tmpx' }] }])
    expect(gone.status, said(gone)).toBe(200)

    const after = await objects()
    expect(mine(after)).toEqual([])
    expect(after).toEqual(before.filter((n) => !mine([n]).length))
    expect(await entityRows()).toEqual({ revisions: 0, search: 0 })
    const cols = (await siteQuery(t.a, `select column_name from information_schema.columns where table_name = 'custom_keep'`)).map((r) => r.column_name)
    expect(cols).not.toContain('tmpx')
    expect((await adminA.get('/api/cms/custom_target')).status).toBe(200)
    expect((await adminA.get('/api/cms/custom_keep')).status).toBe(200)
  }, 60_000)

  it('refuses, naming the field, to delete a type that a removed field of another type still points at', async () => {
    await mustChange([
      addType('custom_pt_dst'),
      addType('custom_pt_src'),
      { op: 'field.add', type: 'custom_pt_src', field: { key: 'dst', type: 'relation', to: 'custom_pt_dst', label: text('Dst') } },
    ])
    const hidden = await change(adminA, [{ op: 'field.remove', type: 'custom_pt_src', key: 'dst' }, { op: 'type.remove', type: 'custom_pt_dst' }])
    expect(hidden.status, said(hidden)).toBe(200)
    await waitDeleteWait(performance.now())
    const was = await version()
    const objectsBefore = await objects()
    const refused = await change(adminA, [{ op: 'purge', types: ['custom_pt_dst'] }])
    note('purge a type a removed field points at', `${refused.status} ${said(refused).slice(0, 300)}`)
    expect(refused.status, said(refused)).toBe(422)
    expect(codeOf(refused)).toBe('points-at-type')
    expect(await version()).toBe(was)
    expect(await objects()).toEqual(objectsBefore)
    const both = await change(adminA, [{ op: 'purge', types: ['custom_pt_dst'], fields: [{ type: 'custom_pt_src', key: 'dst' }] }])
    expect(both.status, said(both)).toBe(200)
  }, 60_000)

  it('answers busy within about two seconds when an entry of the type is being saved, and drops nothing', async () => {
    await mustChange([addType('custom_lk', { page: { prefix: 'lk' }, publish: true })])
    expect((await adminA.post('/api/cms/custom_lk', { title: 'Busy', slug: 'busy', status: 'published' })).status).toBe(201)
    expect((await change(adminA, [{ op: 'type.remove', type: 'custom_lk' }])).status).toBe(200)
    await waitDeleteWait(performance.now())
    const was = await version()
    const objectsBefore = await objects()
    const saving = await holdLock(`update custom_lk set title = title`)
    let res: Awaited<ReturnType<typeof change>>
    const started = performance.now()
    try { res = await change(adminA, [{ op: 'purge', types: ['custom_lk'] }]) }
    finally { await saving.release() }
    const elapsed = performance.now() - started
    note('purge while an entry is saved', `${res.status} after ${elapsed.toFixed(0)} ms ${said(res).slice(0, 300)}`)
    expect(res.status, said(res)).toBe(503)
    expect(codeOf(res)).toBe('busy')
    expect(elapsed).toBeLessThan(4000)
    expect(await version()).toBe(was)
    expect(await objects()).toEqual(objectsBefore)
    const later = await change(adminA, [{ op: 'purge', types: ['custom_lk'] }])
    expect(later.status, said(later)).toBe(200)
  }, 60_000)
})

describe('ownership and grants', () => {
  it('has every custom table and type owned by the site database user, closed to everyone else, and unreadable by the other site', async () => {
    await asSuper((c) => c.query('drop role if exists ctdb_probe').then(() => c.query('create role ctdb_probe nologin')))
    await asSuper(async (c) => {
      const rels = (await c.query(
        `select c.relname, c.relkind, o.rolname as owner,
                (case when c.relkind in ('r', 'v') then has_table_privilege('ctdb_probe', c.oid, 'select, insert, update, delete')
                      when c.relkind = 'S' then has_sequence_privilege('ctdb_probe', c.oid, 'usage, select, update') else false end) as open,
                (c.relkind = 'r' and has_table_privilege($1, c.oid, 'select')) as b_reads
           from pg_class c join pg_namespace s on s.oid = c.relnamespace join pg_roles o on o.oid = c.relowner
          where s.nspname = 'public' and c.relname like 'custom!_%' escape '!' and c.relkind in ('r', 'S', 'i')`, [t.b.role])).rows
      expect(rels.length).toBeGreaterThan(0)
      expect(rels.filter((r) => r.owner !== t.a.role).map((r) => `${r.relname} owned by ${r.owner}`)).toEqual([])
      expect(rels.filter((r) => r.open).map((r) => `${r.relname} is open to PUBLIC`)).toEqual([])
      expect(rels.filter((r) => r.b_reads).map((r) => `${r.relname} is readable by site B's role`)).toEqual([])
      const types = (await c.query(`select t.typname, o.rolname as owner, has_type_privilege('ctdb_probe', t.oid, 'usage') as open from pg_type t join pg_roles o on o.oid = t.typowner where t.typtype = 'e' and t.typname like 'custom!_%' escape '!'`)).rows
      expect(types.length).toBeGreaterThan(0)
      expect(types.filter((r) => r.owner !== t.a.role).map((r) => `${r.typname} owned by ${r.owner}`)).toEqual([])
      // A choice type is usable by PUBLIC in Postgres by default, as the design's own are: compare with one of those.
      const design = (await c.query(`select has_type_privilege('ctdb_probe', t.oid, 'usage') as open from pg_type t where t.typtype = 'e' and t.typname not like 'custom!_%' escape '!' limit 1`)).rows[0]
      for (const r of types) expect(r.open, `${r.typname} usage for PUBLIC`).toBe(design ? design.open : false)
    })
    // Site B's role cannot even open site A's database.
    const u = new URL(t.b.databaseUrl)
    u.pathname = `/${t.a.database}`
    const other = new pg.Client({ connectionString: u.toString() })
    await expect(other.connect().then(() => other.query('select 1 from custom_keep'))).rejects.toThrow(/permission denied|not allowed|does not exist/i)
    await other.end().catch(() => {})
    await asSuper((c) => c.query('drop role if exists ctdb_probe'))
  })
})

describe('long tables', () => {
  it('changes a type with 50 000 entries under the statement time limit', async () => {
    await mustChange([addType('custom_big', { page: { prefix: 'big' }, publish: true })])
    // Fill it: every NOT NULL column without a default gets a value of its kind.
    const cols = await siteQuery(t.a, `select column_name, data_type, udt_name from information_schema.columns where table_name = 'custom_big' and is_nullable = 'NO' and column_default is null`)
    const value = (c: { column_name: string; data_type: string; udt_name: string }): string => {
      if (c.data_type === 'uuid') return 'gen_random_uuid()'
      if (c.data_type.startsWith('timestamp')) return 'now()'
      if (c.data_type === 'integer' || c.data_type === 'bigint') return '0'
      if (c.data_type === 'boolean') return 'false'
      if (c.data_type === 'jsonb' || c.data_type === 'json') return `'{}'`
      if (c.data_type === 'USER-DEFINED') return `(select e.enumlabel from pg_enum e join pg_type y on y.oid = e.enumtypid where y.typname = '${c.udt_name}' order by e.enumsortorder limit 1)`
      return `'x' || g`
    }
    await siteQuery(t.a, `insert into custom_big (${cols.map((c) => `"${c.column_name}"`).join(', ')}) select ${cols.map(value).join(', ')} from generate_series(1, 50000) g`)
    expect((await siteQuery(t.a, 'select count(*)::int n from custom_big'))[0].n).toBe(50000)
    const LIMIT = 25_000
    const timings: string[] = []
    // The server's own reader of the new table (the search index) holds it for a while: let it finish, then time the change.
    const quiet = () => until('readers of custom_big to finish', () => siteQuery(t.a, `select count(*)::int n from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid() and (state = 'active' or state like 'idle in%') and query like '%custom_big%'`), (r) => r[0].n === 0, 60_000)
    const timed = async (what: string, ops: unknown[]) => {
      await quiet()
      // The server's own search reader can hold the table for seconds: a busy answer is noted, then the change is tried again.
      let res = await change(adminA, ops)
      let busy = 0
      const started = performance.now()
      while (res.status === 503 && busy < 6) { busy++; await sleep(1500); await quiet(); res = await change(adminA, ops) }
      const ms = performance.now() - started
      if (busy) note(`50 000 entries, ${what}: answered busy before it went through`, busy)
      timings.push(`${what}: ${ms.toFixed(0)} ms`)
      note(`50 000 entries, ${what}`, `${res.status} in ${ms.toFixed(0)} ms ${res.status === 200 ? '' : said(res).slice(0, 200)}`)
      if (res.status !== 200) note('other backends at that moment', await siteQuery(t.a, `select pid, state, wait_event_type, left(query, 120) as q, now() - xact_start as xact_age from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid() and (state <> 'idle' or xact_start is not null)`))
      expect(res.status, `${what}: ${said(res)}`).toBe(200)
      expect(ms, what).toBeLessThan(LIMIT)
    }
    await timed('add an optional field', [{ op: 'field.add', type: 'custom_big', field: textField('extra') }])
    await timed('add a switch with a default', [{ op: 'field.add', type: 'custom_big', field: { key: 'flag', type: 'boolean', default: true, label: text('Flag') } }])
    await timed('add a choice with a default', [{ op: 'field.add', type: 'custom_big', field: { key: 'size', type: 'select', default: 'm', label: text('Size'), options: [{ value: 's', label: text('S') }, { value: 'm', label: text('M') }] } }])
    await siteQuery(t.a, `update custom_big set extra = 'filled'`)
    await timed('make a field required after filling it', [{ op: 'field.update', type: 'custom_big', key: 'extra', required: true }])
    await timed('hide a required field', [{ op: 'field.remove', type: 'custom_big', key: 'extra' }])
    await timed('restore it', [{ op: 'field.restore', type: 'custom_big', key: 'extra' }])
    writeSync(2, `[timing] 50 000 entries: ${timings.join('; ')}\n`)
  }, 180_000)
})
