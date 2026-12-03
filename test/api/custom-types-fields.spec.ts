import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { type Client, PNG_1x1 } from '../helpers/api'
import { createAuthor } from '../helpers/fixtures'
import { expectNoSiteErrors, siteClient, siteQuery, startTenants, type Tenants, tenantGet } from '../helpers/tenants'

// A site's own content types, field by field: every kind of field made through
// `POST /api/cms/_model`, an entry saved with a good value and read back through the admin and the
// content API, a bad value refused with a message that names the field; required, defaults and
// unique addresses; what can and cannot change after a field exists; pictures, files and links
// in entries and what happens when their target goes away.
let t: Tenants
let adminA: Client
let adminB: Client
const UUID_NOWHERE = '00000000-0000-4000-8000-000000000000'
const DELETE_WAIT_MS = 200

const text = (label: string) => ({ en: label })
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function model(c: Client): Promise<any> {
  const res = await c.get('/api/cms/_model')
  if (res.status !== 200) throw new Error(`GET /api/cms/_model: ${res.status} ${JSON.stringify(res.body)}`)
  return res.body
}

/** Change the structure against its current version (a stale answer, from the server's own sweep, is tried again). */
async function change(c: Client, ops: unknown[], extra: Record<string, unknown> = {}) {
  for (let round = 0; ; round++) {
    const m = await model(c)
    const res = await c.post('/api/cms/_model', { baseVersion: m.version, ops, ...extra })
    if (res.status === 409 && res.body?.data?.code === 'stale-version' && round < 4) continue
    return res
  }
}
async function mustChange(c: Client, ops: unknown[]) {
  const res = await change(c, ops)
  if (res.status !== 200) throw new Error(`change ${JSON.stringify(ops).slice(0, 300)}: ${res.status} ${JSON.stringify(res.body)}`)
  return res.body
}

/** The type names a test made, hidden again (and deleted for good) after it, so the 12 types of the site are free for the next. */
const made = new Map<Client, string[]>()
let typeSeq = 0
async function makeType(c: Client, key: string, fields: Record<string, unknown>[] = [], extra: Record<string, unknown> = {}): Promise<string> {
  const name = `custom_${key}${++typeSeq}`
  await mustChange(c, [{ op: 'type.add', name, label: text(key), publish: true, ...extra }])
  made.set(c, [...(made.get(c) ?? []), name])
  if (fields.length) await mustChange(c, fields.map((field) => ({ op: 'field.add', type: name, field })))
  return name
}
async function retire(c: Client, names: string[]) {
  if (!names.length) return
  const m = await model(c)
  const live = names.filter((n) => m.doc.types.some((x: any) => x.name === n && !x.removedAt)).reverse()
  if (live.length) await mustChange(c, live.map((type) => ({ op: 'type.remove', type })))
  await sleep(DELETE_WAIT_MS + 150)
  const left = (await model(c)).doc.types.filter((x: any) => names.includes(x.name)).map((x: any) => x.name)
  if (left.length) await mustChange(c, [{ op: 'purge', types: left }])
}
afterEach(async () => {
  for (const [c, names] of [...made]) {
    made.delete(c)
    await retire(c, names)
  }
  // Site B holds the odd-input tests: whatever a test made there (also what it did not note down) goes, so each starts clean.
  const left = (await model(adminB)).doc.types.map((x: any) => x.name as string)
  if (left.length) await retire(adminB, left)
})

/** A type without pages has no address: the website reads its entries by id. */
const keyOf = (row: { slug?: string; id: string }) => row.slug ?? row.id
const get = (site: { url: string }, path: string) => tenantGet(site.url, path)
const fld = (key: string, type: string, extra: Record<string, unknown> = {}) => ({ key, type, label: text(key), ...extra })
const title = (n = 'Entry') => ({ title: n })

let slugSeq = 0
/** An entry through the admin route; `slug` and the published status are made when left out. */
async function save(c: Client, type: string, body: Record<string, unknown> = {}) {
  return c.post(`/api/cms/${type}`, { title: `Entry ${slugSeq}`, slug: `e${++slugSeq}`, status: 'published', ...body })
}
async function mustSave(c: Client, type: string, body: Record<string, unknown> = {}) {
  const res = await save(c, type, body)
  if (res.status !== 201) throw new Error(`save ${type} ${JSON.stringify(body).slice(0, 300)}: ${res.status} ${JSON.stringify(res.body)}`)
  return res.body.row as any
}
const adminRow = async (c: Client, type: string, id: string) => (await c.get(`/api/cms/${type}/${id}`)).body.row as any
const publicItem = async (site: { url: string }, type: string, slug: string) => {
  const res = await get(site, `/api/content/${type}/${slug}`)
  if (res.status !== 200) throw new Error(`public ${type}/${slug}: ${res.status} ${res.text}`)
  return res.body.item as any
}

/** A refused entry: 4xx (never 5xx) and the answer names the field. */
function expectRefusedField(res: { status: number; body: any }, key: string) {
  expect(res.status, JSON.stringify(res.body)).toBeGreaterThanOrEqual(400)
  expect(res.status, JSON.stringify(res.body)).toBeLessThan(500)
  const issues = Array.isArray(res.body?.data) ? res.body.data : []
  expect(issues.some((i: any) => i.path?.[0] === key), `no issue names "${key}": ${JSON.stringify(res.body)}`).toBe(true)
}

const pdfBytes = () => new TextEncoder().encode('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n')
const upload = async (c: Client, kind: 'png' | 'pdf' = 'png') => {
  const res = kind === 'png'
    ? await c.upload('/api/cms/_media', { name: 'p.png', type: 'image/png', data: PNG_1x1 })
    : await c.upload('/api/cms/_media', { name: 'p.pdf', type: 'application/pdf', data: pdfBytes() })
  if (res.status !== 201) throw new Error(`upload: ${res.status} ${JSON.stringify(res.body)}`)
  return res.body as { id: string; url: string }
}
const mediaStatus = async (c: Client, id: string) => (await c.get(`/api/cms/_media/${id}`)).status

beforeAll(async () => {
  t = await startTenants('ctfields', {
    NUXT_CMS_CUSTOM_TYPES: 'on',
    CMS_TEST_MODEL_DELETE_WAIT_MS: String(DELETE_WAIT_MS),
  })
  adminA = siteClient(t.a, 'admin')
  adminB = siteClient(t.b, 'admin')
}, 240_000)

afterAll(async () => {
  try { expectNoSiteErrors(t) }
  finally { await t?.stop() }
})

describe('every kind of field: saved, read back, and refused when wrong', () => {
  it('plain text', async () => {
    const type = await makeType(adminA, 'plain', [fld('note', 'text')])
    const row = await mustSave(adminA, type, { note: 'Hello wörld' })
    expect((await adminRow(adminA, type, row.id)).note).toBe('Hello wörld')
    expect((await publicItem(t.a, type, keyOf(row))).note).toBe('Hello wörld')
    expectRefusedField(await save(adminA, type, { note: 5 }), 'note')
  })

  it('long text keeps its line breaks', async () => {
    const type = await makeType(adminA, 'longtext', [fld('about', 'text', { long: true })])
    const row = await mustSave(adminA, type, { about: 'one\ntwo\n\nthree' })
    expect((await publicItem(t.a, type, keyOf(row))).about).toBe('one\ntwo\n\nthree')
    expectRefusedField(await save(adminA, type, { about: ['x'] }), 'about')
  })

  it('text with a format: email, address and link', async () => {
    const type = await makeType(adminA, 'formats', [fld('mail', 'text', { format: 'email' }), fld('site', 'text', { format: 'url' }), fld('target', 'text', { format: 'link' })])
    const row = await mustSave(adminA, type, { mail: 'a@example.com', site: 'https://example.com/x', target: '/kurzy/python' })
    expect(await publicItem(t.a, type, keyOf(row))).toMatchObject({ mail: 'a@example.com', site: 'https://example.com/x', target: '/kurzy/python' })
    expectRefusedField(await save(adminA, type, { mail: 'nope' }), 'mail')
    expectRefusedField(await save(adminA, type, { site: 'not an address' }), 'site')
    expectRefusedField(await save(adminA, type, { target: 'javascript:alert(1)' }), 'target')
  })

  it('text with a longest length', async () => {
    const type = await makeType(adminA, 'maxtext', [fld('code', 'text', { max: 5 })])
    const row = await mustSave(adminA, type, { code: 'abcde' })
    expect((await adminRow(adminA, type, row.id)).code).toBe('abcde')
    expectRefusedField(await save(adminA, type, { code: 'abcdef' }), 'code')
  })

  it('rich text', async () => {
    const type = await makeType(adminA, 'rich', [fld('body', 'richtext')])
    const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Ahoj' }] }] }
    const row = await mustSave(adminA, type, { body: doc })
    expect((await adminRow(adminA, type, row.id)).body).toEqual(doc)
    expect((await publicItem(t.a, type, keyOf(row))).body).toEqual(doc)
    expectRefusedField(await save(adminA, type, { body: 5 }), 'body')
  })

  it('whole numbers with a smallest and a largest', async () => {
    const type = await makeType(adminA, 'whole', [fld('seats', 'number', { min: 1, max: 5 })])
    const row = await mustSave(adminA, type, { seats: 3 })
    expect((await adminRow(adminA, type, row.id)).seats).toBe(3)
    expect((await publicItem(t.a, type, keyOf(row))).seats).toBe(3)
    expectRefusedField(await save(adminA, type, { seats: 6 }), 'seats')
    expectRefusedField(await save(adminA, type, { seats: 0 }), 'seats')
    expectRefusedField(await save(adminA, type, { seats: 1.5 }), 'seats')
    expectRefusedField(await save(adminA, type, { seats: 'many' }), 'seats')
  })

  it('decimal numbers', async () => {
    const type = await makeType(adminA, 'decimals', [fld('price', 'number', { decimal: true, min: 0, max: 1000 })])
    const row = await mustSave(adminA, type, { price: 12.5 })
    // A decimal is stored exactly and read back as a string ("12.50"), as in the types made in code.
    expect(Number((await adminRow(adminA, type, row.id)).price)).toBe(12.5)
    expect(Number((await publicItem(t.a, type, keyOf(row))).price)).toBe(12.5)
    expectRefusedField(await save(adminA, type, { price: -0.01 }), 'price')
    expectRefusedField(await save(adminA, type, { price: 1000.5 }), 'price')
  })

  it('a switch that starts off or on', async () => {
    const type = await makeType(adminA, 'switches', [fld('open', 'boolean'), fld('listed', 'boolean', { default: true })])
    const row = await mustSave(adminA, type)
    expect(await adminRow(adminA, type, row.id)).toMatchObject({ open: false, listed: true })
    expect(await publicItem(t.a, type, keyOf(row))).toMatchObject({ open: false, listed: true })
    const set = await mustSave(adminA, type, { open: true, listed: false })
    expect(await adminRow(adminA, type, set.id)).toMatchObject({ open: true, listed: false })
    expectRefusedField(await save(adminA, type, { open: 'yes' }), 'open')
  })

  it('a date and time, and a whole day', async () => {
    const type = await makeType(adminA, 'dates', [fld('starts', 'datetime'), fld('day', 'datetime', { allDay: true })])
    const row = await mustSave(adminA, type, { starts: '2026-03-04T10:30:00.000Z', day: '2026-03-04T00:00:00.000Z' })
    const read = await adminRow(adminA, type, row.id)
    expect(new Date(read.starts).toISOString()).toBe('2026-03-04T10:30:00.000Z')
    expect(new Date((await publicItem(t.a, type, keyOf(row))).starts).toISOString()).toBe('2026-03-04T10:30:00.000Z')
    expect(new Date(read.day).getTime()).not.toBeNaN()
    expectRefusedField(await save(adminA, type, { starts: 'tomorrow-ish' }), 'starts')
    expectRefusedField(await save(adminA, type, { day: 'x' }), 'day')
  })

  it('a choice with a default', async () => {
    const options = [{ value: 'beginner', label: text('Beginner') }, { value: 'advanced', label: text('Advanced') }]
    const type = await makeType(adminA, 'choices', [fld('level', 'select', { options, default: 'beginner' })])
    const plain = await mustSave(adminA, type)
    expect((await adminRow(adminA, type, plain.id)).level).toBe('beginner')
    const row = await mustSave(adminA, type, { level: 'advanced' })
    expect((await publicItem(t.a, type, keyOf(row))).level).toBe('advanced')
    expectRefusedField(await save(adminA, type, { level: 'expert' }), 'level')
    expectRefusedField(await save(adminA, type, { level: 3 }), 'level')
  })

  it('a picture', async () => {
    const type = await makeType(adminA, 'pictures', [fld('cover', 'media')])
    const m = await upload(adminA)
    const row = await mustSave(adminA, type, { cover: m.id })
    const read = await adminRow(adminA, type, row.id)
    expect(read.coverId).toBe(m.id)
    expect(read.cover__media).toMatchObject({ id: m.id, mime: 'image/png' })
    expect((await publicItem(t.a, type, keyOf(row))).cover).toMatchObject({ id: m.id, mime: 'image/png', width: 1, height: 1 })
    expectRefusedField(await save(adminA, type, { cover: 'nope' }), 'cover')
    const missing = await save(adminA, type, { cover: UUID_NOWHERE })
    expect(missing.status, JSON.stringify(missing.body)).toBeGreaterThanOrEqual(400)
    expect(missing.status).toBeLessThan(500)
    // A file that is not a picture is not a picture.
    const pdf = await upload(adminA, 'pdf')
    const wrong = await save(adminA, type, { cover: pdf.id })
    expect(wrong.status, JSON.stringify(wrong.body)).toBeGreaterThanOrEqual(400)
    expect(wrong.status).toBeLessThan(500)
  })

  it('a file', async () => {
    const type = await makeType(adminA, 'files', [fld('brochure', 'file')])
    const pdf = await upload(adminA, 'pdf')
    const row = await mustSave(adminA, type, { brochure: pdf.id })
    expect((await adminRow(adminA, type, row.id)).brochureId).toBe(pdf.id)
    expect((await publicItem(t.a, type, keyOf(row))).brochure).toMatchObject({ id: pdf.id, mime: 'application/pdf' })
    expectRefusedField(await save(adminA, type, { brochure: 'nope' }), 'brochure')
    expectRefusedField(await save(adminA, type, { brochure: (await upload(adminA)).id }), 'brochure')
  })

  it('a gallery keeps pictures in order with captions', async () => {
    const type = await makeType(adminA, 'galleries', [fld('photos', 'gallery')])
    const [a, b] = [await upload(adminA), await upload(adminA)]
    const row = await mustSave(adminA, type, { photos: [{ mediaId: b.id, caption: 'Cíl' }, { mediaId: a.id }] })
    expect((await adminRow(adminA, type, row.id)).photos).toEqual([{ mediaId: b.id, caption: 'Cíl' }, { mediaId: a.id }])
    const item = await publicItem(t.a, type, keyOf(row))
    expect(item.photos.map((g: any) => [g.id, g.caption])).toEqual([[b.id, 'Cíl'], [a.id, null]])
    expectRefusedField(await save(adminA, type, { photos: [{ mediaId: 'nope' }] }), 'photos')
    expectRefusedField(await save(adminA, type, { photos: 'x' }), 'photos')
    // A picture that does not exist: refused, or kept as a reference that the website leaves out. Not a 500.
    const missing = await save(adminA, type, { photos: [{ mediaId: UUID_NOWHERE }] })
    expect(missing.status, JSON.stringify(missing.body)).toBeLessThan(500)
    if (missing.status === 201) expect((await publicItem(t.a, type, keyOf(missing.body.row))).photos).toEqual([])
  })

  it('a colour', async () => {
    const type = await makeType(adminA, 'colours', [fld('tint', 'color')])
    const row = await mustSave(adminA, type, { tint: '#1f6feb' })
    expect((await publicItem(t.a, type, keyOf(row))).tint).toBe('#1f6feb')
    expectRefusedField(await save(adminA, type, { tint: 'red' }), 'tint')
    expectRefusedField(await save(adminA, type, { tint: '#12' }), 'tint')
  })

  it('a link to an entry of a type made in code', async () => {
    const type = await makeType(adminA, 'tocode', [fld('writer', 'relation', { to: 'author' })])
    const author = await createAuthor(adminA, { name: 'Autor' })
    const row = await mustSave(adminA, type, { writer: author.id })
    const read = await adminRow(adminA, type, row.id)
    expect(read.writerId).toBe(author.id)
    expect((await publicItem(t.a, type, keyOf(row))).writer).toMatchObject({ id: author.id, name: 'Autor' })
    expect((await adminA.get(`/api/cms/${type}`)).body.rows[0].writer__label).toBe('Autor')
    expectRefusedField(await save(adminA, type, { writer: 'nope' }), 'writer')
    const missing = await save(adminA, type, { writer: UUID_NOWHERE })
    expect(missing.status, JSON.stringify(missing.body)).toBeGreaterThanOrEqual(400)
    expect(missing.status).toBeLessThan(500)
  })

  it('a link to an entry of another type of the site', async () => {
    const target = await makeType(adminA, 'targets', [fld('code', 'text')])
    const type = await makeType(adminA, 'tocustom', [fld('chosen', 'relation', { to: target })])
    const pick = await mustSave(adminA, target, { title: 'Picked', code: 'x' })
    const row = await mustSave(adminA, type, { chosen: pick.id })
    expect((await adminRow(adminA, type, row.id)).chosenId).toBe(pick.id)
    expect((await publicItem(t.a, type, keyOf(row))).chosen).toMatchObject({ id: pick.id, title: 'Picked' })
    expectRefusedField(await save(adminA, type, { chosen: 'nope' }), 'chosen')
    const missing = await save(adminA, type, { chosen: UUID_NOWHERE })
    expect(missing.status, JSON.stringify(missing.body)).toBeGreaterThanOrEqual(400)
    expect(missing.status).toBeLessThan(500)
  })

  it('a link made to a type that does not exist, a single page or a removed type is refused', async () => {
    const type = await makeType(adminA, 'badtargets')
    for (const to of ['nothing_here', 'custom_nothing', 'analytics_settings']) {
      const res = await change(adminA, [{ op: 'field.add', type, field: fld('x', 'relation', { to }) }])
      expect(res.status, to).toBe(422)
      expect(res.body.data.code, to).toMatch(/unknown-target|invalid/)
    }
    const gone = await makeType(adminA, 'gone')
    await mustChange(adminA, [{ op: 'type.remove', type: gone }])
    const res = await change(adminA, [{ op: 'field.add', type, field: fld('x', 'relation', { to: gone }) }])
    expect(res.status).toBe(422)
    expect(res.body.data.code).toBe('target-hidden')
  })
})

describe('required fields, defaults and unique addresses', () => {
  it('a required field refuses an entry that leaves it empty, and a title is always required', async () => {
    const type = await makeType(adminA, 'req', [fld('teacher', 'text', { required: true }), fld('seats', 'number', { required: true }), fld('tint', 'color', { required: true }), fld('start', 'datetime', { required: true })])
    const ok = { teacher: 'Ada', seats: 1, tint: '#112233', start: '2026-01-01T00:00:00.000Z' }
    await mustSave(adminA, type, ok)
    for (const key of Object.keys(ok)) {
      expectRefusedField(await save(adminA, type, { ...ok, [key]: undefined }), key)
      expectRefusedField(await save(adminA, type, { ...ok, [key]: null }), key)
    }
    expectRefusedField(await save(adminA, type, { ...ok, teacher: '' }), 'teacher')
    expectRefusedField(await save(adminA, type, { ...ok, title: '' }), 'title')
    expectRefusedField(await save(adminA, type, { ...ok, title: undefined }), 'title')
  })

  it('a new field cannot be required while the type has entries, but can be when it has a default', async () => {
    const type = await makeType(adminA, 'reqnew', [fld('note', 'text')])
    await mustSave(adminA, type)
    const res = await change(adminA, [{ op: 'field.add', type, field: fld('teacher', 'text', { required: true }) }])
    expect(res.status).toBe(422)
    expect(res.body.data.code).toBe('needs-optional')
    expect(res.body.message).toMatch(/optional/)
    expect((await model(adminA)).doc.types.find((x: any) => x.name === type).fields.map((f: any) => f.key)).not.toContain('teacher')
    // A choice with a default has a value for the entries that exist.
    await mustChange(adminA, [{ op: 'field.add', type, field: fld('level', 'select', { required: true, default: 'a', options: [{ value: 'a', label: text('A') }, { value: 'b', label: text('B') }] }) }])
    expect((await adminA.get(`/api/cms/${type}`)).body.rows.every((r: any) => r.level === 'a')).toBe(true)
  })

  it('an optional field becomes required only when every entry has a value, and the answer counts the ones that do not', async () => {
    const type = await makeType(adminA, 'reqlater', [fld('teacher', 'text')])
    const a = await mustSave(adminA, type, { teacher: 'Ada' })
    const b = await mustSave(adminA, type)
    const c = await mustSave(adminA, type, { teacher: '' })
    const before = (await model(adminA)).version
    const refused = await change(adminA, [{ op: 'field.update', type, key: 'teacher', required: true }])
    expect(refused.status).toBe(422)
    expect(refused.body.data.code).toBe('has-missing-values')
    expect(refused.body.data.details.missing).toBeGreaterThanOrEqual(1)
    // It names the entries to fill in, with their titles.
    const named = refused.body.data.details.entries as { id: string; title: string | null }[]
    expect(named.map((e) => e.id)).toContain(b.id)
    expect(named.map((e) => e.id)).not.toContain(a.id)
    expect(named.every((e) => typeof e.title === 'string')).toBe(true)
    expect(refused.body.message).toMatch(/\d+ entries/)
    expect((await model(adminA)).version).toBe(before)
    await adminA.patch(`/api/cms/${type}/${b.id}`, { teacher: 'Bob' })
    await adminA.patch(`/api/cms/${type}/${c.id}`, { teacher: 'Cyril' })
    const stillMissing = await change(adminA, [{ op: 'field.update', type, key: 'teacher', required: true }])
    expect(stillMissing.status, JSON.stringify(stillMissing.body)).toBe(200)
    expect(a.id).toBeTruthy()
    // Back to optional, and an entry may leave it empty again.
    await mustChange(adminA, [{ op: 'field.update', type, key: 'teacher', required: false }])
    expect((await save(adminA, type, { teacher: null })).status).toBe(201)
  })

  it('a field made required on a type with no entries, and the title cannot be made optional', async () => {
    const type = await makeType(adminA, 'reqempty', [fld('teacher', 'text')])
    await mustChange(adminA, [{ op: 'field.update', type, key: 'teacher', required: true }])
    const res = await change(adminA, [{ op: 'field.update', type, key: 'title', required: false }])
    expect(res.status).toBe(422)
    expect(res.body.data.code).toBe('title-field')
  })

  it('a switch and a choice with a default give the default to the entries that exist when the field is added', async () => {
    const type = await makeType(adminA, 'later')
    const rows = [await mustSave(adminA, type), await mustSave(adminA, type)]
    await mustChange(adminA, [
      { op: 'field.add', type, field: fld('listed', 'boolean', { default: true }) },
      { op: 'field.add', type, field: fld('level', 'select', { default: 'b', options: [{ value: 'a', label: text('A') }, { value: 'b', label: text('B') }] }) },
      { op: 'field.add', type, field: fld('level2', 'select', { options: [{ value: 'a', label: text('A') }] }) },
    ])
    for (const r of rows) {
      const read = await adminRow(adminA, type, r.id)
      expect(read.listed).toBe(true)
      expect(read.level).toBe('b')
      expect(read.level2 ?? null).toBeNull()
    }
    const item = await publicItem(t.a, type, keyOf(rows[0]!))
    expect(item).toMatchObject({ listed: true, level: 'b' })
    // The database agrees: no row without a value for the switch.
    expect(await siteQuery(t.a, `select count(*)::int as n from "${type}" where listed is null`)).toEqual([{ n: 0 }])
  })

  it('a page type refuses a second entry with the same address, with a message that names the address', async () => {
    const type = await makeType(adminA, 'pages', [], { page: { prefix: `stranky-${typeSeq}` } })
    const first = await mustSave(adminA, type, { title: 'Python', slug: 'python' })
    const second = await save(adminA, type, { title: 'Python', slug: 'python' })
    expect(second.status, JSON.stringify(second.body)).toBe(409)
    expect(second.body.data).toEqual([{ path: ['slug'], code: 'unique', message: expect.any(String) }])
    // Changing another entry's address to a taken one is refused the same way.
    const other = await mustSave(adminA, type, { title: 'Other', slug: 'other' })
    const clash = await adminA.patch(`/api/cms/${type}/${other.id}`, { slug: 'python' })
    expect(clash.status, JSON.stringify(clash.body)).toBe(409)
    expect(first.slug).toBe('python')
    // The page is served at its address.
    expect((await publicItem(t.a, type, 'python')).title).toBe('Python')
  })

  it('an address that is not an address is refused, not stored', async () => {
    const type = await makeType(adminA, 'badslugs', [], { page: { prefix: `adresy-${typeSeq}` } })
    for (const slug of ['Has Space', 'Velké-Písmeno', '../etc', 'a/b', '', ' ']) {
      const res = await save(adminA, type, { slug })
      expect(res.status, `slug "${slug.slice(0, 20)}": ${JSON.stringify(res.body)}`).toBeGreaterThanOrEqual(400)
      expect(res.status).toBeLessThan(500)
    }
  })
})

describe('changing a field after it exists', () => {
  const find = async (type: string, key: string) => (await model(adminA)).doc.types.find((x: any) => x.name === type).fields.find((f: any) => f.key === key)

  it('the label and the help text change, and the entries are not touched', async () => {
    const type = await makeType(adminA, 'relabel', [fld('note', 'text')])
    const row = await mustSave(adminA, type, { note: 'keep me' })
    const out = await mustChange(adminA, [{ op: 'field.update', type, key: 'note', label: { en: 'Remark', cs: 'Poznámka' }, help: { en: 'Short' } }])
    expect(out.statements).toBe(0)
    expect(await find(type, 'note')).toMatchObject({ label: { en: 'Remark', cs: 'Poznámka' }, help: { en: 'Short' } })
    expect((await adminRow(adminA, type, row.id)).note).toBe('keep me')
    await mustChange(adminA, [{ op: 'field.update', type, key: 'note', help: null }])
    expect((await find(type, 'note')).help ?? null).toBeNull()
    const graph = (await adminA.get('/api/cms/_graph')).body.find((e: any) => e.name === type)
    expect(graph.fields.find((f: any) => f.key === 'note').meta.label).toEqual({ en: 'Remark', cs: 'Poznámka' })
  })

  it('choices can be added, renamed and removed, and entries that hold a removed choice keep and show it', async () => {
    const type = await makeType(adminA, 'rechoice', [fld('level', 'select', { options: [{ value: 'a', label: text('Alpha') }, { value: 'b', label: text('Beta') }], default: 'a' })])
    const holds = await mustSave(adminA, type, { level: 'b' })
    await mustChange(adminA, [
      { op: 'field.update', type, key: 'level', addOptions: [{ label: text('Gamma') }], optionLabels: { a: { en: 'Alfa' } } },
    ])
    let level = await find(type, 'level')
    expect(level.options.map((o: any) => [o.value, o.label.en, !!o.removed])).toEqual([['a', 'Alfa', false], ['b', 'Beta', false], ['gamma', 'Gamma', false]])
    expect((await save(adminA, type, { level: 'gamma' })).status).toBe(201)
    await mustChange(adminA, [{ op: 'field.update', type, key: 'level', removeOptions: ['b'] }])
    level = await find(type, 'level')
    expect(level.options.find((o: any) => o.value === 'b')).toMatchObject({ removed: true })
    // The entry that held it keeps it, in the admin and on the website, and can still be saved.
    expect((await adminRow(adminA, type, holds.id)).level).toBe('b')
    expect((await publicItem(t.a, type, keyOf(holds))).level).toBe('b')
    expect((await adminA.patch(`/api/cms/${type}/${holds.id}`, { title: 'renamed' })).status).toBe(200)
    expect((await adminRow(adminA, type, holds.id)).level).toBe('b')
    // The graph tells the admin which choices are not offered any more.
    const graph = (await adminA.get('/api/cms/_graph')).body.find((e: any) => e.name === type)
    expect(graph.fields.find((f: any) => f.key === 'level').meta.removedOptions).toEqual(['b'])
    // The choice can come back; the last offered one cannot be removed; a default cannot be a removed choice.
    const last = await change(adminA, [{ op: 'field.update', type, key: 'level', removeOptions: ['a', 'gamma'] }])
    expect(last.status).toBe(422)
    expect(last.body.data.code).toBe('last-option')
    const def = await change(adminA, [{ op: 'field.update', type, key: 'level', default: 'b' }])
    expect(def.status).toBe(422)
    await mustChange(adminA, [{ op: 'field.update', type, key: 'level', restoreOptions: ['b'] }])
    expect((await find(type, 'level')).options.find((o: any) => o.value === 'b').removed).toBeFalsy()
  })

  it('a choice that is added twice, or with a value that is not a value, is refused', async () => {
    const type = await makeType(adminA, 'badchoice', [fld('level', 'select', { options: [{ value: 'a', label: text('A') }] })])
    const before = (await model(adminA)).version
    for (const addOptions of [[{ value: 'a', label: text('Again') }], [{ value: 'Big Value', label: text('X') }], [{ value: 'x'.repeat(41), label: text('X') }], [{ value: '', label: text('X') }]]) {
      const res = await change(adminA, [{ op: 'field.update', type, key: 'level', addOptions }])
      expect(res.status, JSON.stringify(addOptions)).toBe(422)
    }
    expect((await model(adminA)).version).toBe(before)
  })

  it('required changes both ways, and the list columns and the order of the fields change', async () => {
    const type = await makeType(adminA, 'arrange', [fld('one', 'text'), fld('two', 'number'), fld('three', 'text')])
    await mustChange(adminA, [{ op: 'field.update', type, key: 'one', required: true }, { op: 'field.update', type, key: 'one', required: false }])
    await mustChange(adminA, [{ op: 'type.update', type, listColumns: ['title', 'three', 'two'] }])
    expect((await adminA.get('/api/cms/_graph')).body.find((e: any) => e.name === type).listColumns).toEqual(['title', 'three', 'two'])
    const bad = await change(adminA, [{ op: 'type.update', type, listColumns: ['title', 'nope'] }])
    expect(bad.status).toBe(422)
    expect(bad.body.data.code).toBe('unknown-field')
    await mustChange(adminA, [{ op: 'field.order', type, keys: ['title', 'three', 'one', 'two'] }])
    expect((await adminA.get('/api/cms/_graph')).body.find((e: any) => e.name === type).fields.map((f: any) => f.key).filter((k: string) => k !== 'status')).toEqual(['title', 'three', 'one', 'two'])
    const partial = await change(adminA, [{ op: 'field.order', type, keys: ['title', 'one'] }])
    expect(partial.status).toBe(422)
    // An entry is still readable after all this.
    const row = await mustSave(adminA, type, { one: 'x', two: 2, three: 'y' })
    expect(await adminRow(adminA, type, row.id)).toMatchObject({ one: 'x', two: 2, three: 'y' })
  })

  it('a number may get a narrower range on a type with entries, and lowering the largest below a stored value does not break reading', async () => {
    const type = await makeType(adminA, 'narrow', [fld('seats', 'number')])
    const row = await mustSave(adminA, type, { seats: 50 })
    const res = await change(adminA, [{ op: 'field.update', type, key: 'seats', max: 10 }])
    expect(res.status, JSON.stringify(res.body)).toBeLessThan(500)
    expect((await adminA.get(`/api/cms/${type}/${row.id}`)).status).toBe(200)
    expect((await get(t.a, `/api/content/${type}/${keyOf(row)}`)).status).toBe(200)
    // Saving another field of that entry does not have to fix the number first, or says clearly why not.
    const patch = await adminA.patch(`/api/cms/${type}/${row.id}`, { title: 'Still here' })
    expect(patch.status, JSON.stringify(patch.body)).toBeLessThan(500)
  })

  it('the kind, the key, the target of a link and the decimals of a number cannot change, and the answer says to add a new field', async () => {
    const type = await makeType(adminA, 'fixed', [fld('seats', 'number'), fld('writer', 'relation', { to: 'author' }), fld('note', 'text')])
    await mustSave(adminA, type, { seats: 1 })
    const before = (await model(adminA)).version
    const attempts: [string, Record<string, unknown>][] = [
      ['kind', { key: 'seats', kind: 'text' }],
      ['fieldType', { key: 'seats', fieldType: 'text' }],
      ['newKey', { key: 'seats', newKey: 'places' }],
      ['decimal', { key: 'seats', decimal: true }],
      ['to', { key: 'writer', to: 'custom_other' }],
    ]
    for (const [word, extra] of attempts) {
      const res = await change(adminA, [{ op: 'field.update', type, ...extra }])
      expect(res.status, word).toBe(422)
      expect(res.body.data.code, word).toBe('not-changeable')
      expect(res.body.message, word).toContain(`"${word}" cannot be changed`)
      expect(res.body.message, word).toMatch(/Add a new field/)
    }
    // Properties that belong to another kind are refused too, naming the field.
    const wrong = await change(adminA, [{ op: 'field.update', type, key: 'note', decimal: true }])
    expect(wrong.status).toBe(422)
    // The type's own name, publishing and title field, and its pages, cannot change either.
    for (const extra of [{ name: 'custom_renamed' }, { publish: false }, { titleField: 'note' }, { page: null }, { page: { prefix: 'x' } }]) {
      const res = await change(adminA, [{ op: 'type.update', type, ...extra }])
      expect(res.status, JSON.stringify(extra)).toBe(422)
      expect(res.body.data.code, JSON.stringify(extra)).toBe('not-changeable')
      expect(res.body.message).toMatch(/Add a new|cannot be changed|cannot be switched|Pages cannot/)
    }
    expect((await model(adminA)).version).toBe(before)
  })

  it('an unchangeable change in the same call as a good one leaves both undone', async () => {
    const type = await makeType(adminA, 'allornone', [fld('seats', 'number')])
    const before = (await model(adminA)).version
    const res = await change(adminA, [
      { op: 'field.update', type, key: 'seats', label: text('Places') },
      { op: 'field.update', type, key: 'seats', decimal: true },
    ])
    expect(res.status).toBe(422)
    expect(res.body.data.op).toBe(1)
    expect((await model(adminA)).version).toBe(before)
    expect((await find(type, 'seats')).label).toEqual(text('seats'))
  })

  it('the field dialog of the admin shows the kind of an existing field without a way, or a reason, to change it', async () => {
    // The dialog (CmsModelFieldDialog.vue) is read, not run: on an existing field the kind is shown
    // as a name and an icon, the decimals and the target of a link as plain text, and none of them
    // says why it cannot be changed or what to do (add a new field and move the entries). The
    // refusal's message does say it, but only when someone sends the change by another way.
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const source = readFileSync(join(process.cwd(), 'packages/cms/app/components/CmsModelFieldDialog.vue'), 'utf8')
    const strings = readFileSync(join(process.cwd(), 'packages/cms/app/i18n/en.ts'), 'utf8')
    // "Change the kind" is offered only while a field is being added.
    expect(source).toMatch(/v-if="!editing"[^\n]*model\.field\.changeKind/)
    // A person editing is told why: some text of the dialog says the kind (or the decimals, or the
    // target of a link) is fixed once the field is made, and what to do instead.
    const dialog = strings.slice(strings.indexOf('    field: {\n      namesEvery'), strings.indexOf('    settings: {\n      title: \'Settings of'))
    const withoutKeyHint = dialog.split('\n').filter((l) => !l.includes('keyHint')).join('\n')
    expect(withoutKeyHint, 'the field dialog does not say why the kind of an existing field cannot be changed').toMatch(/cannot be changed|can’t be changed|cannot change|can’t change|fixed|add a new field/i)
  })
})

describe('pictures, files and links in entries when their target goes away', () => {
  it('a picture in use cannot be deleted from the library, with a message that says so, and can be once the entry lets go', async () => {
    const type = await makeType(adminA, 'inuse', [fld('cover', 'media'), fld('brochure', 'file'), fld('photos', 'gallery')])
    const [png, pdf, g] = [await upload(adminA), await upload(adminA, 'pdf'), await upload(adminA)]
    const row = await mustSave(adminA, type, { cover: png.id, brochure: pdf.id, photos: [{ mediaId: g.id }] })
    for (const m of [png, pdf, g]) {
      const res = await adminA.delete(`/api/cms/_media/${m.id}`)
      expect(res.status, JSON.stringify(res.body)).toBe(409)
      expect(res.body.message).toMatch(/in use/i)
      expect((await adminA.get(`/api/cms/_media/${m.id}/usage`)).body.usage.map((u: any) => u.id)).toEqual([row.id])
    }
    expect(await adminRow(adminA, type, row.id)).toMatchObject({ coverId: png.id, brochureId: pdf.id })
    await adminA.patch(`/api/cms/${type}/${row.id}`, { cover: null, brochure: null, photos: [] })
    const read = await adminRow(adminA, type, row.id)
    expect(read.coverId ?? null).toBeNull()
    expect(read.brochureId ?? null).toBeNull()
    for (const m of [png, pdf, g]) {
      // Not in the library and no longer used: the server has cleaned it up, or it can be deleted.
      const status = await mediaStatus(adminA, m.id)
      if (status !== 404) expect((await adminA.delete(`/api/cms/_media/${m.id}`)).status).toBe(200)
    }
  })

  it('when the media row is gone under the entry, the entry still reads, with the picture and the file empty', async () => {
    const type = await makeType(adminA, 'dangling', [fld('cover', 'media'), fld('brochure', 'file'), fld('photos', 'gallery')])
    const [png, pdf, g] = [await upload(adminA), await upload(adminA, 'pdf'), await upload(adminA)]
    const row = await mustSave(adminA, type, { cover: png.id, brochure: pdf.id, photos: [{ mediaId: g.id, caption: 'x' }] })
    await siteQuery(t.a, 'delete from cms_media where id = any($1)', [[png.id, pdf.id, g.id]])
    const read = await adminA.get(`/api/cms/${type}/${row.id}`)
    expect(read.status, JSON.stringify(read.body)).toBe(200)
    expect(read.body.row.coverId ?? null).toBeNull()
    expect(read.body.row.brochureId ?? null).toBeNull()
    expect((await adminA.get(`/api/cms/${type}`)).status).toBe(200)
    const pub = await get(t.a, `/api/content/${type}/${keyOf(row)}`)
    expect(pub.status, JSON.stringify(pub.body)).toBe(200)
    expect(pub.body.item.cover ?? null).toBeNull()
    expect(pub.body.item.brochure ?? null).toBeNull()
    expect(pub.body.item.photos).toEqual([])
    expect((await get(t.a, `/api/content/${type}`)).status).toBe(200)
    // And the entry can be saved again.
    expect((await adminA.patch(`/api/cms/${type}/${row.id}`, { title: 'after' })).status).toBe(200)
  })

  it('when the author an entry points at is deleted, the entry stays and its link is empty', async () => {
    const type = await makeType(adminA, 'orphan', [fld('writer', 'relation', { to: 'author' })])
    const author = await createAuthor(adminA, { name: 'Leaves' })
    const row = await mustSave(adminA, type, { writer: author.id })
    const del = await adminA.delete(`/api/cms/author/${author.id}`)
    expect(del.status, JSON.stringify(del.body)).toBeLessThan(500)
    if (del.status === 200) {
      const read = await adminA.get(`/api/cms/${type}/${row.id}`)
      expect(read.status).toBe(200)
      expect(read.body.row.writerId ?? null).toBeNull()
      const pub = await get(t.a, `/api/content/${type}/${keyOf(row)}`)
      expect(pub.status).toBe(200)
      expect(pub.body.item.writer ?? null).toBeNull()
    }
    else {
      expect(del.status).toBe(409)
      expect(JSON.stringify(del.body)).toMatch(/\S/)
    }
  })

  it('when the entry of another custom type is deleted, the entry that points at it stays with an empty link', async () => {
    const target = await makeType(adminA, 'goal')
    const type = await makeType(adminA, 'pointer', [fld('chosen', 'relation', { to: target })])
    const pick = await mustSave(adminA, target, { title: 'Soon gone' })
    const row = await mustSave(adminA, type, { chosen: pick.id })
    const del = await adminA.delete(`/api/cms/${target}/${pick.id}`)
    expect(del.status, JSON.stringify(del.body)).toBeLessThan(500)
    const read = await adminA.get(`/api/cms/${type}/${row.id}`)
    expect(read.status).toBe(200)
    if (del.status === 200) {
      expect(read.body.row.chosenId ?? null).toBeNull()
      expect((await get(t.a, `/api/content/${type}/${keyOf(row)}`)).body.item.chosen ?? null).toBeNull()
    }
  })

  it('a type that another type points at cannot be removed, and the answer names the field', async () => {
    const target = await makeType(adminA, 'pointed')
    const type = await makeType(adminA, 'pointing', [fld('chosen', 'relation', { to: target })])
    const res = await change(adminA, [{ op: 'type.remove', type: target }])
    expect(res.status).toBe(422)
    expect(res.body.data.code).toBe('points-at-type')
    expect(res.body.message).toContain('"chosen"')
    expect(type).toBeTruthy()
  })

  it('a picture held only by a removed field still counts as used, so the library will not delete it', async () => {
    const type = await makeType(adminA, 'hiddenused', [fld('cover', 'media'), fld('photos', 'gallery')])
    const [png, g] = [await upload(adminA), await upload(adminA)]
    await mustSave(adminA, type, { cover: png.id, photos: [{ mediaId: g.id }] })
    await mustChange(adminA, [{ op: 'field.remove', type, key: 'cover' }, { op: 'field.remove', type, key: 'photos' }])
    for (const m of [png, g]) {
      const res = await adminA.delete(`/api/cms/_media/${m.id}`)
      expect(res.status, `a removed field's picture was deleted: ${JSON.stringify(res.body)}`).toBe(409)
    }
  })

  it('removing a field that holds media or a link keeps the values, and putting it back shows them again', async () => {
    const type = await makeType(adminA, 'hidefield', [fld('cover', 'media'), fld('writer', 'relation', { to: 'author' })])
    const png = await upload(adminA)
    const author = await createAuthor(adminA, { name: 'Stays' })
    const row = await mustSave(adminA, type, { cover: png.id, writer: author.id })
    await mustChange(adminA, [{ op: 'field.remove', type, key: 'cover' }, { op: 'field.remove', type, key: 'writer' }])
    const hidden = await adminA.get(`/api/cms/${type}/${row.id}`)
    expect(hidden.status).toBe(200)
    expect(hidden.body.row.cover).toBeUndefined()
    expect((await get(t.a, `/api/content/${type}/${keyOf(row)}`)).status).toBe(200)
    await mustChange(adminA, [{ op: 'field.restore', type, key: 'cover' }, { op: 'field.restore', type, key: 'writer' }])
    expect(await adminRow(adminA, type, row.id)).toMatchObject({ coverId: png.id, writerId: author.id })
  })
})

// ---------------------------------------------------------------------------------------------
// Odd input to the structure function. Site B holds these: every one ends in a clear 4xx or in
// success, never a 500, and a refused change leaves the tables and the model as they were.

const OBJECT_NAME = /^[a-z][a-z0-9_]*$/

/** Everything the structure changes: the model's latest version, and every table, index, sequence and choice type with its columns. */
async function shape(site: Pick<Tenants['b'], 'databaseUrl'>) {
  const hasModel = (await siteQuery(site, `select to_regclass('public.cms_model') as t`))[0].t !== null
  return JSON.stringify({
    model: hasModel ? await siteQuery(site, 'select version, doc from cms_model order by version desc limit 1') : null,
    relations: await siteQuery(site, `select c.relname, c.relkind, array_agg(a.attname order by a.attnum) as cols from pg_class c left join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'i', 'S') group by 1, 2 order by 1`),
    choices: await siteQuery(site, `select typname from pg_type where typnamespace = 'public'::regnamespace and typtype = 'e' order by 1`),
  })
}

/** A change that must end in success or a clean 4xx; a refusal leaves the database as it was. */
async function attempt(ops: unknown[], extra: Record<string, unknown> = {}, c: Client = adminB, site: Pick<Tenants['b'], 'databaseUrl'> = t.b) {
  const before = await shape(site)
  const res = await change(c, ops, extra)
  expect(res.status, `${JSON.stringify(ops).slice(0, 200)}: ${JSON.stringify(res.body).slice(0, 400)}`).toBeLessThan(500)
  if (res.status >= 400) {
    expect(res.body?.message ?? res.body?.statusMessage, 'a refusal says something').toMatch(/\S/)
    expect(await shape(site), `a refused change left a trace: ${JSON.stringify(ops).slice(0, 120)}`).toBe(before)
  }
  return res
}
/** The same for a body sent as it is (not JSON the helper made). */
async function sendRaw(body: string, headers: Record<string, string> = { 'content-type': 'application/json' }, site: Pick<Tenants['b'], 'databaseUrl'> = t.b, c: Client = adminB) {
  const before = await shape(site)
  const res = await c.request('POST', '/api/cms/_model', { body, headers })
  expect(res.status, `raw body ${body.slice(0, 80)}: ${JSON.stringify(res.body).slice(0, 300)}`).toBeGreaterThanOrEqual(400)
  expect(res.status, `raw body ${body.slice(0, 80)}: ${JSON.stringify(res.body).slice(0, 300)}`).toBeLessThan(500)
  expect(await shape(site)).toBe(before)
  return res
}
const version = async () => (await model(adminB)).version as number
const typeOf = async (name: string) => (await model(adminB)).doc.types.find((x: any) => x.name === name)
const tableExists = async (name: string) => (await siteQuery(t.b, `select to_regclass($1) as t`, [`public.${name}`]))[0].t !== null
const typeAdd = (label: unknown, extra: Record<string, unknown> = {}) => ({ op: 'type.add', label: typeof label === 'string' ? text(label) : label, publish: true, ...extra })

/** Every table, index, sequence and choice type of the site has a name made of lower-case letters, digits and underscores, within 63 bytes. */
async function expectSaneObjects(site: Pick<Tenants['b'], 'databaseUrl'> = t.b) {
  const names = [
    ...(await siteQuery(site, `select relname as n from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'i', 'S')`)).map((r) => r.n as string),
    ...(await siteQuery(site, `select typname as n from pg_type where typnamespace = 'public'::regnamespace and typtype = 'e'`)).map((r) => r.n as string),
    ...(await siteQuery(site, `select attname as n from pg_attribute a join pg_class c on c.oid = a.attrelid where c.relnamespace = 'public'::regnamespace and c.relname like 'custom\\_%' and a.attnum > 0 and not a.attisdropped`)).map((r) => r.n as string),
  ]
  for (const n of names) {
    expect(n, `odd database name "${n}"`).toMatch(/^[a-z_][a-z0-9_]*$/)
    expect(Buffer.byteLength(n), `database name "${n}" is at the 63 byte limit`).toBeLessThanOrEqual(63)
  }
}

describe('odd labels become sane names, or are refused cleanly', { timeout: 120_000 }, () => {
  const accepted = async (label: string, expectName?: RegExp) => {
    const res = await attempt([typeAdd(label)])
    expect(res.status, `${label}: ${JSON.stringify(res.body).slice(0, 300)}`).toBe(200)
    const type = res.body.doc.types.at(-1)
    made.set(adminB, [...(made.get(adminB) ?? []), type.name])
    expect(type.name).toMatch(/^custom_[a-z][a-z0-9_]*$/)
    expect(type.name.length).toBeLessThanOrEqual(32)
    if (expectName) expect(type.name).toMatch(expectName)
    expect(type.label).toEqual(text(label))
    expect(await tableExists(type.name)).toBe(true)
    // The label comes back as it was written, in the model and in what the admin reads.
    expect((await typeOf(type.name)).label).toEqual(text(label))
    expect((await adminB.get('/api/cms/_graph')).body.find((e: any) => e.name === type.name).label).toEqual(text(label))
    // And the type works: an entry is saved and read through both APIs.
    const row = await mustSave(adminB, type.name, { title: label.slice(0, 40) || 'x' })
    expect((await adminB.get(`/api/cms/${type.name}/${row.id}`)).status).toBe(200)
    expect((await get(t.b, `/api/content/${type.name}`)).status).toBe(200)
    await expectSaneObjects()
    return type.name as string
  }

  it('Czech letters become the same letters without accents', async () => {
    expect(await accepted('Kurzy řemesel', /^custom_kurzy_remesel$/)).toBe('custom_kurzy_remesel')
    await accepted('Žluťoučký kůň úpěl ďábelské ódy', /^custom_zlutoucky_kun_upel_dabel/)
  })

  it('a label of emoji, of Chinese or Japanese, or of Arabic still makes a type with a usable name', async () => {
    await accepted('🎉')
    await accepted('日本語のコース')
    await accepted('دورات تدريبية')
    await accepted('Курсы')
    await accepted('řemesel')
  })

  it('a label that is only blank is refused', async () => {
    for (const label of ['   ', '\t', '\n', ' ']) {
      const res = await attempt([typeAdd(label)])
      expect(res.status, JSON.stringify(label)).toBe(422)
    }
  })

  it('a label of 80 characters is accepted and 81 is refused with a message that says the limit', async () => {
    await accepted('K'.repeat(80), /^custom_k+$/)
    const res = await attempt([typeAdd('K'.repeat(81))])
    expect(res.status).toBe(422)
    expect(res.body.data.code).toBe('limit-label')
    expect(res.body.message).toMatch(/80 characters/)
    const field = await accepted('Host')
    const long = await attempt([{ op: 'field.add', type: field, field: fld('x', 'text', { label: text('L'.repeat(81)) }) }])
    expect(long.status).toBe(422)
    const help = await attempt([{ op: 'field.add', type: field, field: fld('y', 'text', { help: text('H'.repeat(301)) }) }])
    expect(help.status).toBe(422)
    expect((await attempt([{ op: 'field.add', type: field, field: fld('y', 'text', { help: text('H'.repeat(300)) }) }])).status).toBe(200)
  })

  it('quotes and SQL in a label are kept as text and reach no statement', async () => {
    const sql = 'Robert"); drop table cms_users;--'
    const name = await accepted(sql, /^custom_robert_drop_table_cms_/)
    expect((await siteQuery(t.b, `select count(*)::int as n from cms_users`))[0].n).toBeGreaterThan(0)
    for (const label of [`It's a "test"`, `a\\b`, `%s %1$s {{x}} \${x}`, `'; select pg_sleep(5);--`, `Robert'); drop table "${name}";--`]) {
      await accepted(label)
      await retire(adminB, made.get(adminB)!.splice(0))
    }
    // As a field label and an option label, in help text, and as the values of an entry.
    const type = await accepted('Host')
    const out = await attempt([
      { op: 'field.add', type, field: fld('note', 'text', { label: text(sql), help: text(sql) }) },
      { op: 'field.add', type, field: { key: 'level', type: 'select', label: text(sql), options: [{ label: text(sql) }, { label: text('Second') }] } },
    ])
    expect(out.status, JSON.stringify(out.body)).toBe(200)
    const level = (await typeOf(type)).fields.find((f: any) => f.key === 'level')
    expect(level.options[0].label).toEqual(text(sql))
    expect(level.options[0].value).toMatch(/^[a-z0-9][a-z0-9_-]*$/)
    const row = await mustSave(adminB, type, { title: sql, note: sql, level: level.options[0].value })
    expect((await adminB.get(`/api/cms/${type}/${row.id}`)).body.row).toMatchObject({ title: sql, note: sql, level: level.options[0].value })
    expect((await publicItem(t.b, type, keyOf(row))).title).toBe(sql)
    // As names, they are refused.
    for (const ops of [
      [typeAdd('x', { name: `custom_x"; drop table cms_users;--` })],
      [typeAdd('x', { name: `custom_x'` })],
      [typeAdd('x', { page: { prefix: `x"); drop table cms_users;--` } })],
      [typeAdd('x', { icon: `i-x"); --` })],
      [{ op: 'field.add', type, field: fld(`x"); drop table cms_users;--`, 'text') }],
      [{ op: 'field.add', type, field: { key: 'z', type: 'select', label: text('Z'), options: [{ value: `a"); drop table cms_users;--`, label: text('A') }] } }],
      [{ op: 'field.update', type: `${type}"; drop table cms_users;--`, key: 'note', label: text('x') }],
    ]) {
      expect((await attempt(ops)).status, JSON.stringify(ops)).toBe(422)
    }
    expect((await siteQuery(t.b, `select count(*)::int as n from cms_users`))[0].n).toBeGreaterThan(0)
    await expectSaneObjects()
  })

  it('HTML and script in a label stay text, and the content API answers JSON', async () => {
    const label = '<script>alert(1)</script><img src=x onerror=alert(2)>'
    const name = await accepted(label)
    const res = await get(t.b, `/api/content/${name}`)
    expect(res.headers?.get?.('content-type') ?? '').toContain('application/json')
    const graph = await adminB.get('/api/cms/_graph')
    expect(graph.headers.get('content-type')).toContain('application/json')
  })

  it('two labels that make the same name get numbers, and none of them takes over another type', async () => {
    const names = [await accepted('Kurzy'), await accepted('Kurzý'), await accepted('KURZY!'), await accepted('  kurzy  ')]
    expect(new Set(names).size).toBe(4)
    expect(names[0]).toBe('custom_kurzy')
    expect(names.slice(1)).toEqual(['custom_kurzy2', 'custom_kurzy3', 'custom_kurzy4'])
    // The same name asked for twice by name is refused.
    const again = await attempt([typeAdd('Other', { name: 'custom_kurzy' })])
    expect(again.status).toBe(422)
    expect(again.body.data.code).toBe('name-taken')
  })

  it('two labels of a type that make the same key get numbers', async () => {
    const type = await accepted('Fields')
    const out = await attempt(['Datum', 'Datum', 'DATUM', 'Dátum'].map((label) => ({ op: 'field.add', type, field: { type: 'text', label: text(label) } })))
    expect(out.status, JSON.stringify(out.body)).toBe(200)
    const keys = (await typeOf(type)).fields.map((f: any) => f.key)
    expect(keys.filter((k: string) => k.startsWith('datum'))).toEqual(['datum', 'datum2', 'datum3', 'datum4'])
  })

  it('names that are SQL words or tinyzoo\'s own words make types that work', async () => {
    const words = ['Select', 'Order', 'User', 'Table', 'Status', 'Slug', 'Id', 'Created at', 'Media', '__proto__', 'constructor', 'toString']
    // The site holds 12 types; these fill 12 minus the ones left from the tests above.
    for (const word of words) {
      const name = await accepted(word)
      expect(name, word).toMatch(/^custom_[a-z][a-z0-9_]*$/)
      await retire(adminB, made.get(adminB)!.splice(0))
    }
  })

  it('a page address made from an address tinyzoo uses itself is numbered, and asked for by name is refused', async () => {
    for (const word of ['Admin', 'API', 'Home']) {
      const res = await attempt([typeAdd(word, { page: {} })])
      expect(res.status, word).toBe(200)
      const type = res.body.doc.types.at(-1)
      made.set(adminB, [...(made.get(adminB) ?? []), type.name])
      expect(type.page.prefix, word).toBe(`${word.toLowerCase()}-2`)
    }
    for (const prefix of ['admin', 'api', 'home', 'Has Space', 'ü', '-a', 'a--b', '', 'x'.repeat(41)]) {
      const res = await attempt([typeAdd('Pages', { page: { prefix } })])
      expect(res.status, prefix).toBe(422)
    }
  })

  it('fields labelled with SQL words and tinyzoo\'s own words get keys that work end to end', async () => {
    const type = await accepted('Words')
    const labels = ['Select', 'Order', 'User', 'Table', 'Status', 'Slug', 'Id', 'Created at', 'Media', 'Position', 'Title', 'Publish', 'Locale', 'Path', '__proto__', 'group', 'default', 'null', 'Limit', 'Offset', 'Page', 'Sort', 'Q']
    const out = await attempt(labels.map((label) => ({ op: 'field.add', type, field: { type: 'text', label: text(label) } })))
    expect(out.status, JSON.stringify(out.body)).toBe(200)
    const keys = (await typeOf(type)).fields.map((f: any) => f.key as string).filter((k: string) => k !== 'title')
    expect(keys).toHaveLength(labels.length)
    expect(new Set(keys).size).toBe(keys.length)
    // Each key is tried alone: one that cannot hold a value must not hide the others.
    const problems: string[] = []
    for (const k of keys) {
      const row = await save(adminB, type, { [k]: `v-${k}` })
      if (row.status !== 201) { problems.push(`key "${k}" (from a label) cannot be saved: ${row.status} ${JSON.stringify(row.body.data ?? row.body).slice(0, 220)}`); continue }
      if (row.body.row[k] !== `v-${k}`) problems.push(`key "${k}" is not read back`)
      const read = await adminB.get(`/api/cms/${type}/${row.body.row.id}`)
      if (read.body.row?.[k] !== `v-${k}`) problems.push(`key "${k}" is not read back in the admin`)
    }
    expect(problems).toEqual([])
    expect((await adminB.get(`/api/cms/${type}`)).status).toBe(200)
    await expectSaneObjects()
  })

  it('keys asked for by name: words JavaScript or SQL use are made to work or refused cleanly, and never spoil the whole type', async () => {
    // A fresh type for each key: one that makes entries unsaveable must not hide the others.
    const keys = ['constructor', 'toString', 'hasOwnProperty', 'valueOf', 'isPrototypeOf', 'propertyIsEnumerable', 'toLocaleString', 'prototype', 'select', 'order', 'group', 'user', 'table', 'default', 'null', 'true', 'limit', 'offset', 'page', 'sort', 'q', 'locale', 'status', 'slug', 'id', 'createdAt', '__proto__', '_x', 'a b', 'ünï', 'A', '']
    const problems: string[] = []
    let n = 0
    for (const key of keys) {
      const type = `custom_key${++n}`
      expect((await attempt([typeAdd(`Key ${n}`, { name: type })])).status).toBe(200)
      const res = await attempt([{ op: 'field.add', type, field: fld(key, 'text') }])
      if (res.status !== 200) {
        expect(res.status, key).toBe(422)
        await retire(adminB, [type])
        continue
      }
      // Accepted: the type must still take entries (with and without the field), and read them back.
      const plain = await save(adminB, type, {})
      if (plain.status !== 201) problems.push(`key "${key}" was accepted and now no entry of the type can be saved: ${plain.status} ${JSON.stringify(plain.body.data ?? plain.body).slice(0, 160)}`)
      const row = await save(adminB, type, { [key]: `v-${key}` })
      if (row.status !== 201) problems.push(`key "${key}" was accepted but a value cannot be saved in it: ${row.status} ${JSON.stringify(row.body.data ?? row.body).slice(0, 160)}`)
      else {
        if (row.body.row[key] !== `v-${key}`) problems.push(`key "${key}" is not read back`)
        const pub = await get(t.b, `/api/content/${type}/${row.body.row.id}`)
        if (pub.status !== 200) problems.push(`key "${key}" breaks the website's read: ${pub.status}`)
      }
      await retire(adminB, [type])
    }
    expect(problems).toEqual([])
    await expectSaneObjects()
  })

  it('choices labelled in odd ways get values that are values, or the change is refused', async () => {
    const type = await accepted('Choosy')
    const labels = ['Žluťoučký kůň', '🎉', '日本', 'دورات', 'Robert"); drop table x;--', 'A', 'a', 'Ab c', '1', '-', '_']
    const res = await attempt([{ op: 'field.add', type, field: { key: 'pick', type: 'select', label: text('Pick'), options: labels.map((label) => ({ label: text(label) })) } }])
    if (res.status === 200) {
      const options = (await typeOf(type)).fields.find((f: any) => f.key === 'pick').options
      expect(new Set(options.map((o: any) => o.value)).size).toBe(options.length)
      for (const o of options) {
        expect(o.value).toMatch(/^[a-z0-9][a-z0-9_-]*$/)
        expect((await save(adminB, type, { pick: o.value })).status, o.value).toBe(201)
      }
    }
    else expect(res.status).toBe(422)
    await expectSaneObjects()
  })

  it('a null byte or a lone surrogate in a label or help is refused, not a server error', async () => {
    const type = await accepted('Binary')
    const problems: string[] = []
    const check = async (what: string, ops: unknown[]) => {
      const before = await shape(t.b)
      const res = await change(adminB, ops)
      if (res.status >= 500) problems.push(`${what}: ${res.status} ${JSON.stringify(res.body).slice(0, 100)}`)
      if (res.status >= 400 && (await shape(t.b)) !== before) problems.push(`${what}: failed and left a trace`)
    }
    for (const bad of ['a\u0000b', '\ud800', 'x\udfffy']) {
      const name = JSON.stringify(bad)
      await check(`type label ${name}`, [typeAdd(bad)])
      await check(`field label ${name}`, [{ op: 'field.add', type, field: fld('x', 'text', { label: text(bad) }) }])
      await check(`field help ${name}`, [{ op: 'field.add', type, field: fld('y', 'text', { help: text(bad) }) }])
      await check(`type description ${name}`, [{ op: 'type.update', type, description: text(bad) }])
      await check(`choice label ${name}`, [{ op: 'field.add', type, field: { key: 'z', type: 'select', label: text('Z'), options: [{ value: 'a', label: text(bad) }] } }])
      // And the same in an entry.
      const res = await save(adminB, type, { title: bad })
      if (res.status >= 500) problems.push(`entry title ${name}: ${res.status} ${JSON.stringify(res.body).slice(0, 100)}`)
    }
    expect(problems).toEqual([])
  })
})

describe('the names stop at 63 bytes', { timeout: 120_000 }, () => {
  it('the longest type name and the longest field key work, with a choice on them', async () => {
    const name = `custom_${'a'.repeat(25)}`
    expect(name).toHaveLength(32)
    const key = 'b'.repeat(30)
    const out = await attempt([
      typeAdd('Longest', { name }),
    ])
    expect(out.status, JSON.stringify(out.body)).toBe(200)
    made.set(adminB, [name])
    const res = await attempt([{ op: 'field.add', type: name, field: { key, type: 'select', label: text('Long choice'), default: 'one', options: [{ value: 'one', label: text('One') }, { value: 'two', label: text('Two') }] } }])
    expect(res.status, JSON.stringify(res.body)).toBe(200)
    expect(await siteQuery(t.b, `select typname from pg_type where typname = $1`, [`${name}_${key}`])).toHaveLength(1)
    expect(`${name}_${key}`).toHaveLength(63)
    const row = await mustSave(adminB, name, { [key]: 'two' })
    expect((await adminB.get(`/api/cms/${name}/${row.id}`)).body.row[key]).toBe('two')
    expect((await publicItem(t.b, name, keyOf(row)))[key]).toBe('two')
    // A second choice field on the same type, with another long key, does not collide with the first.
    const other = 'c'.repeat(30)
    expect((await attempt([{ op: 'field.add', type: name, field: { key: other, type: 'select', label: text('Other'), options: [{ value: 'x', label: text('X') }] } }])).status).toBe(200)
    // Two keys that agree in their first 29 letters are different columns.
    expect((await attempt([{ op: 'field.add', type: name, field: fld('d'.repeat(29) + 'x', 'text') }, { op: 'field.add', type: name, field: fld('d'.repeat(29) + 'y', 'text') }])).status).toBe(200)
    await expectSaneObjects()
    // Their key made from a label of 80 letters is cut to fit.
    const made2 = await attempt([{ op: 'field.add', type: name, field: { type: 'text', label: text('Z'.repeat(80)) } }, { op: 'field.add', type: name, field: { type: 'media', label: text('M'.repeat(80)) } }])
    expect(made2.status, JSON.stringify(made2.body)).toBe(200)
    await expectSaneObjects()
  })

  it('one character more is refused, for types, field keys and the keys of links, pictures and files', async () => {
    const tooLongType = await attempt([typeAdd('x', { name: `custom_${'a'.repeat(26)}` })])
    expect(tooLongType.status).toBe(422)
    expect(tooLongType.body.data.code).toBe('invalid-name')
    const type = (await attempt([typeAdd('Short')])).body.doc.types.at(-1).name as string
    made.set(adminB, [type])
    const tooLongKey = await attempt([{ op: 'field.add', type, field: fld('e'.repeat(31), 'text') }])
    expect(tooLongKey.status).toBe(422)
    expect(tooLongKey.body.data.code).toBe('invalid-name')
    expect(tooLongKey.body.message).toMatch(/too long/)
    for (const kind of ['relation', 'media', 'file']) {
      const extra = kind === 'relation' ? { to: 'author' } : {}
      const letter = kind[0]!
      expect((await attempt([{ op: 'field.add', type, field: fld(letter.repeat(28), kind, extra) }])).status, kind).toBe(422)
      expect((await attempt([{ op: 'field.add', type, field: fld(letter.repeat(27), kind, extra) }])).status, kind).toBe(200)
    }
    // A camel-case key is longer as a column: aB… has an underscore per capital.
    expect((await attempt([{ op: 'field.add', type, field: fld('aB'.repeat(11), 'text') }])).status).toBe(422)
    expect((await attempt([{ op: 'field.add', type, field: fld('aB'.repeat(10), 'text') }])).status).toBe(200)
    await expectSaneObjects()
  })
})

describe('the limits of a site', { timeout: 180_000 }, () => {
  it('12 types are allowed and the 13th is refused, with a message that says how many', async () => {
    const open = 12 - (await model(adminB)).doc.types.filter((x: any) => !x.removedAt).length
    expect(open).toBe(12)
    for (let i = 1; i <= 12; i++) {
      const name = `custom_limit${i}`
      expect((await attempt([typeAdd(`Limit ${i}`, { name })])).status).toBe(200)
      made.set(adminB, [...(made.get(adminB) ?? []), name])
    }
    const res = await attempt([typeAdd('One more')])
    expect(res.status).toBe(422)
    expect(res.body.data.code).toBe('limit-types')
    expect(res.body.message).toMatch(/12/)
    expect((await model(adminB)).used.types).toBe(12)
    // Two types in one call, the second over the limit: neither is made.
    await retire(adminB, [made.get(adminB)!.pop()!])
    const two = await attempt([typeAdd('Fits'), typeAdd('Does not fit')])
    expect(two.status).toBe(422)
    expect(two.body.data.op).toBe(1)
  })

  it('30 fields are allowed and the 31st is refused', async () => {
    const type = (await attempt([typeAdd('Wide')])).body.doc.types.at(-1).name as string
    made.set(adminB, [type])
    const out = await attempt(Array.from({ length: 29 }, (_, i) => ({ op: 'field.add', type, field: fld(`f${i}`, 'text') })))
    expect(out.status, JSON.stringify(out.body)).toBe(200)
    const res = await attempt([{ op: 'field.add', type, field: fld('over', 'text') }])
    expect(res.status).toBe(422)
    expect(res.body.data.code).toBe('limit-fields')
    expect(res.body.message).toMatch(/30 fields/)
    // The entry with 30 fields is saved and read.
    const row = await mustSave(adminB, type, { f0: 'a', f28: 'z' })
    expect((await adminB.get(`/api/cms/${type}/${row.id}`)).body.row).toMatchObject({ f0: 'a', f28: 'z' })
    // A removed field frees its place; restoring it needs one.
    await mustChange(adminB, [{ op: 'field.remove', type, key: 'f1' }])
    expect((await attempt([{ op: 'field.add', type, field: fld('over', 'text') }])).status).toBe(200)
    const back = await attempt([{ op: 'field.restore', type, key: 'f1' }])
    expect(back.status).toBe(422)
    expect(back.body.data.code).toBe('limit-fields')
  })

  it('30 choices are allowed and the 31st is refused, in a new field and in a change, and removed choices count', async () => {
    const type = (await attempt([typeAdd('Choices')])).body.doc.types.at(-1).name as string
    made.set(adminB, [type])
    const option = (i: number) => ({ value: `o${i}`, label: text(`Option ${i}`) })
    const over = await attempt([{ op: 'field.add', type, field: { key: 'pick', type: 'select', label: text('Pick'), options: Array.from({ length: 31 }, (_, i) => option(i)) } }])
    expect(over.status).toBe(422)
    expect(over.body.data.code).toBe('limit-options')
    expect(over.body.message).toMatch(/30 choices/)
    expect((await attempt([{ op: 'field.add', type, field: { key: 'pick', type: 'select', label: text('Pick'), options: Array.from({ length: 30 }, (_, i) => option(i)) } }])).status).toBe(200)
    const more = await attempt([{ op: 'field.update', type, key: 'pick', addOptions: [option(30)] }])
    expect(more.status).toBe(422)
    await mustChange(adminB, [{ op: 'field.update', type, key: 'pick', removeOptions: ['o0'] }])
    const stillFull = await attempt([{ op: 'field.update', type, key: 'pick', addOptions: [option(30)] }])
    expect(stillFull.status).toBe(422)
    expect(stillFull.body.message).toMatch(/removed ones count/)
    expect((await attempt([{ op: 'field.add', type, field: { key: 'none', type: 'select', label: text('None'), options: [] } }])).status).toBe(422)
  })

  it('a model larger than 256 KB is refused, and the model stays as it was', async () => {
    const type = (await attempt([typeAdd('Heavy')])).body.doc.types.at(-1).name as string
    made.set(adminB, [type])
    // Help texts in as many languages as there are two-letter keys: about 200 KB each.
    const langs: string[] = []
    for (const a of 'abcdefghijklmnopqrstuvwxyz') for (const b of 'abcdefghijklmnopqrstuvwxyz') langs.push(a + b)
    const heavy = (n: string) => Object.fromEntries(langs.map((l) => [l, n.repeat(300)]))
    const res = await attempt([
      { op: 'field.add', type, field: fld('one', 'text', { help: heavy('a') }) },
      { op: 'field.add', type, field: fld('two', 'text', { help: heavy('b') }) },
    ])
    expect(res.status).toBe(422)
    expect(res.body.data.code).toBe('limit-size')
    expect(res.body.message).toMatch(/256 KB/)
    // One such help text alone is within the limit.
    expect((await attempt([{ op: 'field.add', type, field: fld('one', 'text', { help: heavy('a') }) }])).status).toBe(200)
    // The next is refused on a model that already holds it.
    expect((await attempt([{ op: 'field.add', type, field: fld('two', 'text', { help: heavy('b') }) }])).status).toBe(422)
    // The big model is still readable and a change that makes it smaller is allowed.
    expect((await adminB.get('/api/cms/_model')).status).toBe(200)
    expect((await adminA.get('/api/cms/_model')).status).toBe(200)
    expect((await attempt([{ op: 'field.update', type, key: 'one', help: null }])).status).toBe(200)
  })

  it('100 operations in one call are allowed, 101 and 1 000 are refused', async () => {
    const type = (await attempt([typeAdd('Many')])).body.doc.types.at(-1).name as string
    made.set(adminB, [type])
    await mustChange(adminB, [{ op: 'field.add', type, field: fld('note', 'text') }])
    const rename = (i: number) => ({ op: 'field.update', type, key: 'note', label: text(`Label ${i}`) })
    expect((await attempt(Array.from({ length: 100 }, (_, i) => rename(i)))).status).toBe(200)
    expect((await typeOf(type)).fields.find((f: any) => f.key === 'note').label).toEqual(text('Label 99'))
    for (const n of [101, 1000]) {
      const res = await attempt(Array.from({ length: n }, (_, i) => rename(i)))
      expect(res.status, String(n)).toBe(422)
      expect(JSON.stringify(res.body.data)).toContain('ops')
    }
    expect((await attempt(Array.from({ length: 1000 }, (_, i) => typeAdd(`T${i}`)))).status).toBe(422)
  })

  it('very long lists inside one operation are refused or ignored cleanly', async () => {
    const type = (await attempt([typeAdd('Lists')])).body.doc.types.at(-1).name as string
    made.set(adminB, [type])
    await mustChange(adminB, [{ op: 'field.add', type, field: { key: 'pick', type: 'select', label: text('Pick'), options: [{ value: 'a', label: text('A') }] } }])
    const many = (n: number, f: (i: number) => unknown) => Array.from({ length: n }, (_, i) => f(i))
    for (const op of [
      { op: 'type.update', type, listColumns: many(20000, (i) => `c${i}`) },
      { op: 'field.update', type, key: 'pick', removeOptions: many(20000, (i) => `o${i}`) },
      { op: 'field.update', type, key: 'pick', restoreOptions: many(20000, (i) => `o${i}`) },
      { op: 'field.update', type, key: 'pick', addOptions: many(20000, (i) => ({ label: text(`O${i}`) })) },
      { op: 'field.order', type, keys: many(20000, (i) => `k${i}`) },
      { op: 'purge', types: many(20000, (i) => `custom_t${i}`) },
      { op: 'purge', fields: many(20000, (i) => ({ type, key: `k${i}` })) },
    ]) {
      expect((await attempt([op])).status, op.op).toBe(422)
    }
  })
})

describe('bodies that are not what the route expects', { timeout: 120_000 }, () => {
  const typeOp = { op: 'type.add', label: text('Never made') }

  it('a body that is not JSON, or JSON of the wrong shape, is a 4xx', async () => {
    for (const body of ['not json', '', '{', '[]', 'null', '"text"', '42', 'true', '{"baseVersion":0}', '{"ops":[]}', '{}']) await sendRaw(body)
    // Valid JSON in a body of another kind.
    await sendRaw(JSON.stringify({ baseVersion: await version(), ops: [typeOp] }), { 'content-type': 'text/plain' })
    await sendRaw(JSON.stringify({ baseVersion: await version(), ops: [typeOp] }), { 'content-type': 'application/x-www-form-urlencoded' })
    await sendRaw('baseVersion=0&ops=x', { 'content-type': 'application/x-www-form-urlencoded' })
  })

  it('a deeply nested body is a 4xx, not a crash', async () => {
    await sendRaw('['.repeat(200_000))
    await sendRaw('{"a":'.repeat(100_000))
    await sendRaw(JSON.stringify({ baseVersion: 0, ops: [JSON.parse(`${'{"a":'.repeat(2000)}1${'}'.repeat(2000)}`)] }))
    expect((await model(adminB)).version).toBeGreaterThanOrEqual(0)
  })

  it('a baseVersion that is not a whole number from 0 up is refused', async () => {
    const v = await version()
    for (const baseVersion of ['0', `${v}`, -1, 1.5, null, true, [], {}, 1e99, 2 ** 53, v + 1000, undefined]) {
      const res = await attempt([typeOp], { baseVersion } as any)
      expect(res.status, JSON.stringify(baseVersion)).toBeGreaterThanOrEqual(400)
    }
    // The helper above put its own current version first: send the raw cases without it too.
    for (const raw of [`{"baseVersion":"1","ops":[{"op":"type.add","label":{"en":"x"}}]}`, `{"baseVersion":-1,"ops":[{"op":"type.add","label":{"en":"x"}}]}`, `{"baseVersion":1.5,"ops":[{"op":"type.add","label":{"en":"x"}}]}`, `{"ops":[{"op":"type.add","label":{"en":"x"}}]}`]) await sendRaw(raw)
  })

  it('an old baseVersion is a conflict that says to read the model again', async () => {
    const type = (await attempt([typeAdd('Stale')])).body.doc.types.at(-1).name as string
    made.set(adminB, [type])
    const old = (await version()) - 1
    const res = await adminB.post('/api/cms/_model', { baseVersion: old, ops: [{ op: 'field.add', type, field: fld('x', 'text') }] })
    expect(res.status).toBe(409)
    expect(res.body.data.code).toBe('stale-version')
    expect(res.body.message).toMatch(/\S/)
    expect((await typeOf(type)).fields.map((f: any) => f.key)).not.toContain('x')
  })

  it('ops that are not a list of changes are refused', async () => {
    const v = await version()
    for (const ops of ['x', {}, null, [], [1], [null], ['x'], [[]], [{}], [{ op: 5 }], [{ op: 'nope' }], [{ op: 'type.add' }], [{ op: 'type.add', label: 'x' }], [{ op: 'type.add', label: {} }], [{ op: 'type.add', label: { en: 5 } }], [{ op: 'type.add', label: { 'not a language': 'x' } }], [{ op: 'type.add', label: { en: 'x' }, publish: 'yes' }], [{ op: 'field.add' }], [{ op: 'field.add', type: 'custom_nothing' }], [{ op: 'field.add', type: 'custom_nothing', field: {} }], [{ op: 'field.add', type: 'custom_nothing', field: fld('x', 'nonsense') }], [{ op: 'field.update', type: 'custom_nothing', key: 'x' }], [{ op: 'type.remove', type: 'custom_nothing' }], [{ op: 'type.remove', type: 5 }], [{ op: 'purge', types: 'x' }]]) {
      const res = await attempt(ops as any, { baseVersion: v })
      expect(res.status, JSON.stringify(ops)).toBe(422)
    }
  })

  it('properties that do not exist are refused, in the body and in an operation', async () => {
    const v = await version()
    for (const raw of [
      JSON.stringify({ baseVersion: v, ops: [typeOp], extra: 1 }),
      JSON.stringify({ baseVersion: v, ops: [{ ...typeOp, extra: 1 }] }),
      JSON.stringify({ baseVersion: v, ops: [{ ...typeOp, publish: true, page: { prefix: 'x', extra: 1 } }] }),
      `{"baseVersion":${v},"ops":[{"op":"type.add","label":{"en":"Never made"},"__proto__":{"admin":true}}]}`,
      `{"baseVersion":${v},"ops":[{"op":"type.add","label":{"en":"Never made"},"constructor":{"prototype":{"admin":true}}}]}`,
      `{"baseVersion":${v},"__proto__":{"admin":true},"ops":[{"op":"type.add","label":{"en":"Never made"}}]}`,
    ]) {
      const before = await shape(t.b)
      const res = await adminB.request('POST', '/api/cms/_model', { body: raw, headers: { 'content-type': 'application/json' } })
      expect(res.status, raw).toBeLessThan(500)
      // A refusal changes nothing; a call that was taken in made only the type, not a change of anything else.
      if (res.status >= 400) expect(await shape(t.b)).toBe(before)
      else made.set(adminB, [...(made.get(adminB) ?? []), res.body.doc.types.at(-1).name])
    }
    // Nothing leaked onto every object.
    expect(({} as any).admin).toBeUndefined()
    expect((await adminB.get('/api/cms/_model')).status).toBe(200)
  })

  it('a field of an unknown kind and a property of another kind are refused with a message that says so', async () => {
    const type = (await attempt([typeAdd('Kinds')])).body.doc.types.at(-1).name as string
    made.set(adminB, [type])
    const unknown = await attempt([{ op: 'field.add', type, field: fld('x', 'rating') }])
    expect(unknown.status).toBe(422)
    expect(unknown.body.message).toMatch(/kind of field/)
    for (const field of [fld('x', 'number', { long: true }), fld('x', 'text', { decimal: true }), fld('x', 'boolean', { required: true }), fld('x', 'media', { required: true }), fld('x', 'relation', { to: 'author', required: true }), fld('x', 'text', { removedAt: '2020-01-01' }), fld('x', 'text', { max: 0 }), fld('x', 'text', { max: 100001 }), fld('x', 'text', { max: 1.5 }), fld('x', 'number', { min: 5, max: 1 }), fld('x', 'select', { options: [{ value: 'a', label: text('A') }], default: 'zzz' }), fld('x', 'select', { options: [{ value: 'a', label: text('A') }, { value: 'a', label: text('B') }] }), fld('x', 'number', { min: 'a' })]) {
      const res = await attempt([{ op: 'field.add', type, field }])
      expect(res.status, JSON.stringify(field)).toBe(422)
    }
  })

  it('a huge body (several MB) is refused or taken in cleanly, and the server goes on', async () => {
    const before = await shape(t.b)
    const body = JSON.stringify({ baseVersion: await version(), ops: [{ op: 'type.add', label: { en: 'x'.repeat(6_000_000) } }] })
    const res = await adminB.request('POST', '/api/cms/_model', { body, headers: { 'content-type': 'application/json' } })
    expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBeGreaterThanOrEqual(400)
    expect(res.status).toBeLessThan(500)
    // Many small operations in a body of several MB.
    const wide = JSON.stringify({ baseVersion: await version(), ops: Array.from({ length: 100 }, () => ({ op: 'type.add', label: { en: 'x' }, description: { en: 'y'.repeat(60_000) } })) })
    const res2 = await adminB.request('POST', '/api/cms/_model', { body: wide, headers: { 'content-type': 'application/json' } })
    expect(res2.status, JSON.stringify(res2.body).slice(0, 300)).toBeGreaterThanOrEqual(400)
    expect(res2.status).toBeLessThan(500)
    expect(await shape(t.b)).toBe(before)
    expect((await adminA.get('/api/cms/_model')).status).toBe(200)
    expect((await adminB.get('/api/cms/_model')).status).toBe(200)
  })

  it('the same odd calls from an editor, an author and nobody are refused before the function runs', async () => {
    const v = await version()
    const before = await shape(t.b)
    for (const who of [siteClient(t.b, 'editor'), siteClient(t.b, 'author'), siteClient(t.b)]) {
      for (const body of [{ baseVersion: v, ops: [typeOp] }, { baseVersion: 'x', ops: 'y' }]) {
        const res = await who.post('/api/cms/_model', body)
        expect([401, 403]).toContain(res.status)
      }
    }
    expect(await shape(t.b)).toBe(before)
  })

  it('the database objects of everything accepted above have sane names, and the site\'s error log is clean', async () => {
    await expectSaneObjects()
    await expectSaneObjects(t.a)
    expect((await siteQuery(t.b, `select count(*)::int as n from cms_users`))[0].n).toBeGreaterThan(0)
  })
})
