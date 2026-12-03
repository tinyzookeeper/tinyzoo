import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Client } from '../helpers/api'
import { expectNoSiteErrors, siteClient, siteLogin, siteQuery, startTenants, type Tenants } from '../helpers/tenants'

// Two (and five) administrators of one site change its content types at the same moment, against
// the same version of the model (docs/custom-types-plan.md: one structure function, one version
// at a time). Several sessions of the site's administrator stand for the several administrators.
//
// What is proven: exactly one of the changes made against one version wins and every other one is
// refused with 409 `stale-version` naming the current version; the versions of `cms_model` run
// without gaps or repeats; the tables hold exactly what the final document says; an administrator
// who reloads and tries again is let through. An entry saved from a form that still has a field
// somebody has removed since, and an entry saved into a type somebody deleted for good in the
// meantime, never end in a 500 or in a half-made state.
let t: Tenants
let admins: Client[]
const DELETE_WAIT_MS = 1500
const text = (label: string) => ({ en: label })
const textField = (key: string, extra: Record<string, unknown> = {}) => ({ key, type: 'text', label: text(key), ...extra })
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function model(c: Client): Promise<any> {
  const res = await c.get('/api/cms/_model')
  if (res.status !== 200) throw new Error(`GET /api/cms/_model: ${res.status} ${JSON.stringify(res.body)}`)
  return res.body
}
const send = (c: Client, baseVersion: number, ops: unknown[]) => c.post('/api/cms/_model', { baseVersion, ops })
async function mustChange(c: Client, ops: unknown[]) {
  const m = await model(c)
  const res = await send(c, m.version, ops)
  if (res.status !== 200) throw new Error(`change ${JSON.stringify(ops).slice(0, 300)}: ${res.status} ${JSON.stringify(res.body)}`)
  return res.body
}
const columnsOf = async (table: string) => (await siteQuery(t.a, `select column_name from information_schema.columns where table_schema = 'public' and table_name = $1 order by column_name`, [table])).map((r) => r.column_name as string)
const tablesOf = async () => (await siteQuery(t.a, `select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'`)).map((r) => r.table_name as string)
const snake = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)

/** The kept versions of the model are one run of numbers, each once, the newest being the current one. */
async function expectContiguousVersions() {
  const rows = (await siteQuery(t.a, 'select version from cms_model order by version')).map((r) => Number(r.version))
  expect(new Set(rows).size, `versions ${rows.join(',')}`).toBe(rows.length)
  for (let i = 1; i < rows.length; i++) expect(rows[i], `versions ${rows.join(',')}`).toBe(rows[i - 1]! + 1)
  expect(rows.at(-1)).toBe((await model(admins[0]!)).version)
}

/** Each visible field of each visible type of the document is a column of its table, and nothing else is. */
async function expectTablesMatchDocument() {
  const doc = (await model(admins[0]!)).doc
  const tables = await tablesOf()
  for (const type of doc.types) {
    expect(tables, `table of ${type.name}`).toContain(type.name)
    const columns = await columnsOf(type.name)
    for (const f of type.fields) {
      if (f.type === 'relation') expect(columns, `${type.name}.${f.key}`).toContain(`${snake(f.key)}_id`)
      else if (f.type !== 'gallery') expect(columns, `${type.name}.${f.key}`).toContain(snake(f.key))
    }
  }
  // No custom table the document does not know.
  const known = new Set<string>(doc.types.map((x: any) => x.name))
  for (const name of tables.filter((n) => n.startsWith('custom_'))) expect(known.has(name), `table ${name} is in the document`).toBe(true)
}

beforeAll(async () => {
  t = await startTenants('ctconc', {
    NUXT_CMS_CUSTOM_TYPES: 'on',
    CMS_TEST_MODEL_PURGE_EMPTY_MS: '600000',
    CMS_TEST_MODEL_DELETE_WAIT_MS: String(DELETE_WAIT_MS),
  })
  admins = [siteClient(t.a, 'admin')]
  for (let i = 0; i < 4; i++) admins.push(await siteLogin(t.a, 'admin@test.local'))
  await mustChange(admins[0]!, [{ op: 'type.add', name: 'custom_course', label: text('Courses'), labelSingular: text('Course'), page: { prefix: 'kurzy' }, publish: true }])
  await mustChange(admins[0]!, [
    { op: 'field.add', type: 'custom_course', field: textField('teacher') },
    { op: 'field.add', type: 'custom_course', field: { key: 'level', type: 'select', label: text('Level'), options: [{ value: 'beginner', label: text('Beginner') }, { value: 'advanced', label: text('Advanced') }] } },
  ])
}, 240_000)

afterAll(async () => {
  try { expectNoSiteErrors(t) }
  finally { await t?.stop() }
})

describe('two administrators change the structure against the same version', () => {
  it('lets exactly one win, refuses the other as stale with the current version, and leaves the tables as the document says', async () => {
    const m = await model(admins[0]!)
    const [one, two] = await Promise.all([
      send(admins[0]!, m.version, [{ op: 'field.add', type: 'custom_course', field: textField('alpha') }]),
      send(admins[1]!, m.version, [{ op: 'field.add', type: 'custom_course', field: textField('beta') }]),
    ])
    const statuses = [one.status, two.status].sort()
    expect(statuses, JSON.stringify([one.body, two.body])).toEqual([200, 409])
    const winner = one.status === 200 ? one : two
    const loser = one.status === 200 ? two : one
    expect(loser.body.data).toMatchObject({ code: 'stale-version', version: m.version + 1 })
    expect(winner.body.version).toBe(m.version + 1)
    const now = await model(admins[0]!)
    expect(now.version).toBe(m.version + 1)
    const keys = now.doc.types[0].fields.map((f: any) => f.key)
    expect(keys.includes('alpha') !== keys.includes('beta')).toBe(true)
    await expectContiguousVersions()
    await expectTablesMatchDocument()
  })

  it('lets exactly one of five win, and the other four are stale', async () => {
    const m = await model(admins[0]!)
    const results = await Promise.all(admins.map((c, i) => send(c, m.version, [{ op: 'field.add', type: 'custom_course', field: textField(`five${i}`) }])))
    const wins = results.filter((r) => r.status === 200)
    expect(wins, JSON.stringify(results.map((r) => [r.status, r.body?.data?.code]))).toHaveLength(1)
    for (const r of results.filter((x) => x.status !== 200)) {
      expect(r.status, JSON.stringify(r.body)).toBe(409)
      expect(r.body.data).toMatchObject({ code: 'stale-version', version: m.version + 1 })
    }
    expect((await model(admins[0]!)).version).toBe(m.version + 1)
    const keys: string[] = (await model(admins[0]!)).doc.types[0].fields.map((f: any) => f.key as string)
    expect(keys.filter((k) => k.startsWith('five'))).toHaveLength(1)
    await expectContiguousVersions()
    await expectTablesMatchDocument()
  })

  it('answers stale (not a duplicate-field error, not a 500) when five send the very same change', async () => {
    const m = await model(admins[0]!)
    const results = await Promise.all(admins.map((c) => send(c, m.version, [{ op: 'field.add', type: 'custom_course', field: textField('same') }])))
    expect(results.filter((r) => r.status === 200), JSON.stringify(results.map((r) => [r.status, r.body?.data?.code]))).toHaveLength(1)
    for (const r of results.filter((x) => x.status !== 200)) expect([r.status, r.body.data.code]).toEqual([409, 'stale-version'])
    expect((await columnsOf('custom_course')).filter((c) => c === 'same')).toHaveLength(1)
    await expectContiguousVersions()
  })

  it('lets five make five different types at the same moment, one after the other with reload and retry, none lost', async () => {
    const start = (await model(admins[0]!)).version
    let stale = 0
    const settled = await Promise.all(admins.map(async (c, i) => {
      for (let round = 0; round < 12; round++) {
        const m = await model(c)
        const res = await send(c, m.version, [{ op: 'type.add', name: `custom_retry${i}`, label: text(`Retry ${i}`), labelSingular: text(`Retry ${i}`) }])
        if (res.status === 200) return res.status
        if (res.status === 409 && res.body?.data?.code === 'stale-version') { stale++; continue }
        throw new Error(`admin ${i}: ${res.status} ${JSON.stringify(res.body)}`)
      }
      throw new Error(`admin ${i} never got through`)
    }))
    expect(settled).toEqual([200, 200, 200, 200, 200])
    const now = await model(admins[0]!)
    expect(now.version).toBe(start + 5)
    expect(now.doc.types.map((x: any) => x.name)).toEqual(expect.arrayContaining([0, 1, 2, 3, 4].map((i) => `custom_retry${i}`)))
    expect(stale).toBeGreaterThan(0)
    await expectContiguousVersions()
    await expectTablesMatchDocument()
    // A stale answer made nothing: the history of the five changes names five changes.
    const history = (await admins[0]!.get('/api/cms/_model/history')).body
    expect(history.slice(0, 5).map((h: any) => h.version)).toEqual([start + 5, start + 4, start + 3, start + 2, start + 1])
  })

  it('refuses a plain stale change with 409, and the retry against the version it names goes through', async () => {
    const m = await model(admins[0]!)
    await mustChange(admins[1]!, [{ op: 'field.add', type: 'custom_course', field: textField('between') }])
    const late = await send(admins[0]!, m.version, [{ op: 'field.add', type: 'custom_course', field: textField('late') }])
    expect(late.status).toBe(409)
    expect(late.body.data).toMatchObject({ code: 'stale-version', version: m.version + 1 })
    const again = await send(admins[0]!, late.body.data.version, [{ op: 'field.add', type: 'custom_course', field: textField('late') }])
    expect(again.status, JSON.stringify(again.body)).toBe(200)
    expect(await columnsOf('custom_course')).toEqual(expect.arrayContaining(['between', 'late']))
    await expectContiguousVersions()
  })

  it('does not let a stale change that would have been refused anyway change the answer: a dry run against an old version is stale too', async () => {
    const m = await model(admins[0]!)
    await mustChange(admins[1]!, [{ op: 'field.add', type: 'custom_course', field: textField('drynew') }])
    const res = await admins[0]!.post('/api/cms/_model', { baseVersion: m.version, ops: [{ op: 'field.add', type: 'custom_course', field: textField('drynew2') }], dryRun: true })
    expect([res.status, res.body?.data?.code]).toEqual([409, 'stale-version'])
    expect(await columnsOf('custom_course')).not.toContain('drynew2')
  })
})

describe('an entry saved from a form that is out of date', () => {
  let entryId: string

  it('keeps working when somebody removes a field the form still has: no 500, and the hidden value is kept', async () => {
    const made = await admins[0]!.post('/api/cms/custom_course', { title: 'Python', slug: 'python', teacher: 'Ada', level: 'advanced', status: 'draft' })
    expect(made.status, JSON.stringify(made.body)).toBe(201)
    entryId = made.body.row.id
    // Administrator 2 opens the entry: the old form.
    const form = (await admins[1]!.get(`/api/cms/custom_course/${entryId}`)).body.row
    expect(form.level).toBe('advanced')
    // Administrator 1 removes the field.
    await mustChange(admins[0]!, [{ op: 'field.remove', type: 'custom_course', key: 'level' }])
    // Administrator 2 saves the old form, with the value of the removed field changed.
    const saved = await admins[1]!.patch(`/api/cms/custom_course/${entryId}`, { ...form, teacher: 'Ada L.', level: 'beginner' })
    expect(saved.status, JSON.stringify(saved.body)).toBeLessThan(500)
    expect(saved.status, JSON.stringify(saved.body)).toBe(200)
    expect(saved.body.row.teacher).toBe('Ada L.')
    expect(saved.body.row).not.toHaveProperty('level')
    // The column still holds what it held: the value in the old form is ignored, not written.
    const column = (await siteQuery(t.a, 'select level from custom_course where id = $1', [entryId]))[0].level
    expect(column, 'the hidden column keeps its value (an old form must not change it)').toBe('advanced')
    // Restored, it is as it was.
    await mustChange(admins[0]!, [{ op: 'field.restore', type: 'custom_course', key: 'level' }])
    expect((await admins[0]!.get(`/api/cms/custom_course/${entryId}`)).body.row).toMatchObject({ teacher: 'Ada L.', level: 'advanced' })
  })

  it('also takes a new entry from an old form that sends the removed field', async () => {
    await mustChange(admins[0]!, [{ op: 'field.remove', type: 'custom_course', key: 'level' }])
    try {
      const made = await admins[1]!.post('/api/cms/custom_course', { title: 'Old form', slug: 'old-form', teacher: 'Bob', level: 'beginner', status: 'draft' })
      expect(made.status, JSON.stringify(made.body)).toBe(201)
      expect((await siteQuery(t.a, 'select level from custom_course where id = $1', [made.body.row.id]))[0].level, 'what the hidden column holds for an entry made from an old form').toBeNull()
    }
    finally {
      await mustChange(admins[0]!, [{ op: 'field.restore', type: 'custom_course', key: 'level' }])
    }
  })

  it('never answers 500 when saves of the entry and removals/restores of its field run at the same time', async () => {
    const statuses: number[] = []
    const savers = Array.from({ length: 4 }, async (_, i) => {
      for (let n = 0; n < 12; n++) {
        const res = await admins[1 + (i % 3)]!.patch(`/api/cms/custom_course/${entryId}`, { teacher: `Race ${i}-${n}`, level: n % 2 ? 'beginner' : 'advanced' })
        statuses.push(res.status)
      }
    })
    const changer = (async () => {
      for (let n = 0; n < 4; n++) {
        const op = n % 2 === 0 ? 'field.remove' : 'field.restore'
        for (let round = 0; round < 6; round++) {
          const m = await model(admins[0]!)
          const res = await send(admins[0]!, m.version, [{ op, type: 'custom_course', key: 'level' }])
          statuses.push(res.status)
          if (res.status === 200) break
          if (!(res.status === 409 || res.status === 503)) break
          await sleep(100)
        }
      }
    })()
    await Promise.all([...savers, changer])
    const bad = statuses.filter((s) => s >= 500 && s !== 503)
    expect(bad, `statuses ${statuses.join(',')}`).toEqual([])
    // Leave the field visible whatever happened, and the entry readable.
    const m = await model(admins[0]!)
    const level = m.doc.types[0].fields.find((f: any) => f.key === 'level')
    if (level.removedAt) await mustChange(admins[0]!, [{ op: 'field.restore', type: 'custom_course', key: 'level' }])
    expect((await admins[0]!.get(`/api/cms/custom_course/${entryId}`)).status).toBe(200)
    await expectContiguousVersions()
    await expectTablesMatchDocument()
  }, 90_000)
})

describe('a type deleted for good while another administrator saves an entry of it', () => {
  it('answers a clear 404 for every save into the type once it is gone, and leaves no half-made state', async () => {
    await mustChange(admins[0]!, [{ op: 'type.add', name: 'custom_doomed', label: text('Doomed'), labelSingular: text('Doomed') }])
    await mustChange(admins[0]!, [{ op: 'field.add', type: 'custom_doomed', field: textField('note') }])
    const made = await admins[1]!.post('/api/cms/custom_doomed', { title: 'Open entry', note: 'one' })
    expect(made.status, JSON.stringify(made.body)).toBe(201)
    const id = made.body.row.id
    const form = (await admins[1]!.get(`/api/cms/custom_doomed/${id}`)).body.row
    await mustChange(admins[0]!, [{ op: 'type.remove', type: 'custom_doomed' }])
    // Removed (hidden): the form saves are refused as if the type were not there.
    const whileHidden = await admins[1]!.patch(`/api/cms/custom_doomed/${id}`, { ...form, note: 'two' })
    expect(whileHidden.status, JSON.stringify(whileHidden.body)).toBeLessThan(500)
    expect(whileHidden.status).toBe(404)
    await sleep(DELETE_WAIT_MS + 300)
    const m = await model(admins[0]!)
    const gone = await send(admins[0]!, m.version, [{ op: 'purge', types: ['custom_doomed'] }])
    expect(gone.status, JSON.stringify(gone.body)).toBe(200)
    expect(await tablesOf()).not.toContain('custom_doomed')
    for (const [what, res] of [
      ['saving the open entry', await admins[1]!.patch(`/api/cms/custom_doomed/${id}`, { ...form, note: 'three' })],
      ['making a new one', await admins[1]!.post('/api/cms/custom_doomed', { title: 'New', note: 'x' })],
      ['reading the entry', await admins[1]!.get(`/api/cms/custom_doomed/${id}`)],
      ['listing the type', await admins[1]!.get('/api/cms/custom_doomed')],
      ['deleting the entry', await admins[1]!.delete(`/api/cms/custom_doomed/${id}`)],
    ] as const) {
      expect(res.status, `${what}: ${JSON.stringify(res.body)}`).toBe(404)
    }
    expect((await siteQuery(t.a, `select count(*)::int n from cms_revisions where entity = 'custom_doomed'`))[0].n).toBe(0)
    await expectContiguousVersions()
    await expectTablesMatchDocument()
  }, 60_000)

  it('never answers 500 when saves run at the very moment the type is deleted for good', async () => {
    await mustChange(admins[0]!, [{ op: 'type.add', name: 'custom_racer', label: text('Racer'), labelSingular: text('Racer') }])
    await mustChange(admins[0]!, [{ op: 'field.add', type: 'custom_racer', field: textField('note') }])
    const made = await admins[1]!.post('/api/cms/custom_racer', { title: 'Racer', note: 'start' })
    expect(made.status).toBe(201)
    const id = made.body.row.id
    await mustChange(admins[0]!, [{ op: 'type.remove', type: 'custom_racer' }])
    await sleep(DELETE_WAIT_MS + 300)
    const statuses: number[] = []
    let stop = false
    const savers = [1, 2, 3].map(async (i) => {
      for (let n = 0; n < 200 && !stop; n++) {
        const patch = await admins[i]!.patch(`/api/cms/custom_racer/${id}`, { title: `Racer ${n}`, note: `n${n}` })
        const post = await admins[i]!.post('/api/cms/custom_racer', { title: `More ${n}`, note: 'x' })
        statuses.push(patch.status, post.status)
        if (patch.status === 404 && post.status === 404 && n > 5) break
      }
    })
    const purger = (async () => {
      await sleep(80)
      let res
      for (let round = 0; round < 6; round++) {
        const m = await model(admins[0]!)
        res = await send(admins[0]!, m.version, [{ op: 'purge', types: ['custom_racer'] }])
        statuses.push(res.status)
        if (res.status === 200) break
        await sleep(150)
      }
      stop = true
      return res
    })()
    const [, , , purged] = await Promise.all([...savers, purger])
    expect(purged?.status, JSON.stringify(purged?.body)).toBe(200)
    expect(statuses.filter((s) => s >= 500 && s !== 503), `statuses ${[...new Set(statuses)].join(',')}`).toEqual([])
    expect(await tablesOf()).not.toContain('custom_racer')
    // Nothing the type left behind in the shared tables.
    for (const table of ['cms_revisions', 'cms_search']) {
      expect((await siteQuery(t.a, `select count(*)::int n from ${table} where entity = 'custom_racer'`))[0].n, table).toBe(0)
    }
    await expectContiguousVersions()
    await expectTablesMatchDocument()
    // The site serves what is left.
    expect((await admins[0]!.get('/api/cms/custom_course')).status).toBe(200)
  }, 90_000)
})
