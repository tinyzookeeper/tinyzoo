import { getTableConfig } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'
import { buildRegistry, customTypeBlocks, defineEntity, defineSingleton, eq, f } from '../../packages/cms/src/index'
import { designShowsCustomPages, modelEntities } from '../../packages/cms/src/model-map'
import type { ModelDoc, ModelField, ModelType } from '../../packages/cms/src/model-doc'

// The mapper turns a model document into entities through defineEntity and f.*. These tests write
// documents as plain objects and compare what comes out with what a developer would write.

const category = () => defineEntity('category', {
  label: 'Categories',
  titleField: 'name',
  fields: { name: f.text({ required: true }) },
  content: { public: true },
})
const settings = () => defineSingleton('settings', { label: 'Settings', titleField: 'siteName', fields: { siteName: f.text({ required: true }) } })
// The pages offer the generic blocks: the design draws a custom type's pages (designShowsCustomPages).
const pages = () => defineEntity('page', { label: 'Pages', titleField: 'title', fields: { title: f.text({ required: true }), sections: f.blocks(customTypeBlocks()) } })
const designOf = () => ({ category: category(), settings: settings(), page: pages() })

const type = (name: string, fields: ModelField[], more: Partial<ModelType> = {}): ModelType => ({
  name,
  label: { en: name },
  titleField: 'title',
  fields,
  ...more,
})
const title = (): ModelField => ({ key: 'title', type: 'text', label: { en: 'Title' }, required: true })
const doc = (...types: ModelType[]): ModelDoc => ({ format: 1, types })

const courseDoc: ModelType = {
  name: 'custom_course',
  label: { cs: 'Kurzy', en: 'Courses' },
  labelSingular: { cs: 'Kurz', en: 'Course' },
  description: { en: 'What we teach.' },
  icon: 'i-lucide-graduation-cap',
  titleField: 'title',
  page: { prefix: 'kurzy' },
  publish: true,
  order: 'manual',
  listColumns: ['title', 'level', 'status'],
  fields: [
    { key: 'title', type: 'text', label: { cs: 'Název', en: 'Title' }, required: true },
    { key: 'perex', type: 'text', long: true, max: 300, label: { cs: 'Krátký popis', en: 'Summary' }, help: { cs: 'Dvě věty.', en: 'Two sentences.' } },
    { key: 'website', type: 'text', format: 'url', label: { cs: 'Web', en: 'Website' } },
    { key: 'body', type: 'richtext', required: true, label: { cs: 'Text', en: 'Text' } },
    { key: 'price', type: 'number', decimal: true, min: 0, max: 100000, label: { cs: 'Cena', en: 'Price' } },
    { key: 'featured', type: 'boolean', default: true, label: { cs: 'Doporučeno', en: 'Featured' } },
    { key: 'startsAt', type: 'datetime', allDay: true, label: { cs: 'Začátek', en: 'Starts' } },
    {
      key: 'level',
      type: 'select',
      required: true,
      default: 'beginner',
      label: { cs: 'Úroveň', en: 'Level' },
      options: [
        { value: 'beginner', label: { cs: 'Začátečníci', en: 'Beginners' } },
        { value: 'advanced', label: { cs: 'Pokročilí', en: 'Advanced' } },
      ],
    },
    { key: 'cover', type: 'media', label: { cs: 'Obrázek', en: 'Image' } },
    { key: 'brochure', type: 'file', label: { cs: 'Brožura', en: 'Brochure' } },
    { key: 'photos', type: 'gallery', label: { cs: 'Fotky', en: 'Photos' } },
    { key: 'accent', type: 'color', required: true, label: { cs: 'Barva', en: 'Colour' } },
    { key: 'category', type: 'relation', to: 'category', label: { cs: 'Kategorie', en: 'Category' } },
    { key: 'teacher', type: 'relation', to: 'custom_teacher', label: { cs: 'Lektor', en: 'Teacher' } },
  ],
}
const teacherDoc: ModelType = {
  name: 'custom_teacher',
  label: { en: 'Teachers' },
  titleField: 'title',
  listColumns: null,
  fields: [
    title(),
    { key: 'mentor', type: 'relation', to: 'custom_teacher', label: { en: 'Mentor' } },
    { key: 'bio', type: 'richtext', label: { en: 'Bio' } },
    { key: 'photo', type: 'media', label: { en: 'Photo' } },
    { key: 'gallery', type: 'gallery', label: { en: 'Gallery' } },
    { key: 'since', type: 'datetime', label: { en: 'Teaching since' } },
    { key: 'note', type: 'text', label: { en: 'Note' } },
  ],
}

function byHand() {
  const course: any = defineEntity('custom_course', {
    label: { cs: 'Kurzy', en: 'Courses' },
    labelSingular: { cs: 'Kurz', en: 'Course' },
    description: { en: 'What we teach.' },
    icon: 'i-lucide-graduation-cap',
    titleField: 'title',
    fields: {
      title: f.text({ required: true }).label({ cs: 'Název', en: 'Title' }),
      perex: f.text({ multiline: true, max: 300 }).optional().label({ cs: 'Krátký popis', en: 'Summary' }).help({ cs: 'Dvě věty.', en: 'Two sentences.' }),
      website: f.text({ format: 'url' }).optional().label({ cs: 'Web', en: 'Website' }),
      body: f.richtext().label({ cs: 'Text', en: 'Text' }),
      price: f.number({ int: false, min: 0, max: 100000 }).optional().label({ cs: 'Cena', en: 'Price' }),
      featured: f.boolean({ default: true }).label({ cs: 'Doporučeno', en: 'Featured' }),
      startsAt: f.datetime({ allDay: true }).optional().label({ cs: 'Začátek', en: 'Starts' }),
      level: f.select({
        options: ['beginner', 'advanced'] as const,
        default: 'beginner',
        labels: { beginner: { cs: 'Začátečníci', en: 'Beginners' }, advanced: { cs: 'Pokročilí', en: 'Advanced' } },
      }).label({ cs: 'Úroveň', en: 'Level' }),
      cover: f.media({ accept: 'image/*' }).optional().label({ cs: 'Obrázek', en: 'Image' }),
      brochure: f.file().optional().label({ cs: 'Brožura', en: 'Brochure' }),
      photos: f.gallery().label({ cs: 'Fotky', en: 'Photos' }),
      accent: f.color({ required: true }).label({ cs: 'Barva', en: 'Colour' }),
      category: f.relation({ to: () => category, kind: 'many-to-one' }).label({ cs: 'Kategorie', en: 'Category' }),
      teacher: f.relation({ to: () => teacher, kind: 'many-to-one' }).label({ cs: 'Lektor', en: 'Teacher' }),
      slug: f.slug({ from: 'title', unique: true }).label({ en: 'URL address', cs: 'Adresa (URL)', de: 'Adresse (URL)' }),
      status: f.select({
        options: ['draft', 'published'] as const,
        default: 'draft',
        labels: { draft: { en: 'Draft', cs: 'Koncept', de: 'Entwurf' }, published: { en: 'Published', cs: 'Zveřejněno', de: 'Veröffentlicht' } },
      }).label({ en: 'Status', cs: 'Stav', de: 'Status' }),
      position: f.number().optional().label({ en: 'Position', cs: 'Pořadí', de: 'Reihenfolge' }),
    },
    admin: { list: { columns: ['title', 'level', 'status'], orderField: 'position' } },
    content: { public: true, slug: 'slug', path: '/kurzy/:slug', published: (t: any) => eq(t.status, 'published') },
    publish: { field: 'status', publishedValue: 'published', draftValue: 'draft', preview: '/kurzy/:slug' },
  } as any)
  const teacher: any = defineEntity('custom_teacher', {
    label: { en: 'Teachers' },
    titleField: 'title',
    fields: {
      title: f.text({ required: true }).label({ en: 'Title' }),
      mentor: f.relation({ to: () => teacher, kind: 'many-to-one' }).label({ en: 'Mentor' }),
      bio: f.richtext().optional().label({ en: 'Bio' }),
      photo: f.media({ accept: 'image/*' }).optional().label({ en: 'Photo' }),
      gallery: f.gallery().label({ en: 'Gallery' }),
      since: f.datetime().optional().label({ en: 'Teaching since' }),
      note: f.text().optional().label({ en: 'Note' }),
    },
    admin: { list: { columns: ['title', 'mentor', 'photo', 'since'] } },
    content: { public: true },
  } as any)
  return { custom_course: course, custom_teacher: teacher }
}

// The first place two JSON values differ, as a path: a short message where a whole diff is long.
function firstDiff(a: any, b: any, path = ''): string {
  if (JSON.stringify(a) === JSON.stringify(b)) return ''
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const d = firstDiff(a[key], b[key], `${path}/${key}`)
      if (d) return d
    }
  }
  return `${path}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`
}

const graphOf = (config: Record<string, unknown>) => JSON.parse(JSON.stringify(buildRegistry(config).graph))
const columnsOf = (table: any) => getTableConfig(table).columns.map((c: any) => ({
  name: c.name,
  type: c.columnType,
  notNull: c.notNull,
  hasDefault: c.hasDefault,
  default: c.default !== undefined && typeof c.default !== 'object' ? c.default : null,
}))

describe('the same types written in a document and in code', () => {
  const design = designOf()
  const { entities, problems } = modelEntities(doc(courseDoc, teacherDoc), design)
  const hand = byHand()
  const mine = buildRegistry({ ...design, ...entities })
  const theirs = buildRegistry({ ...design, ...hand })

  it('builds both types without a problem', () => {
    expect(problems).toEqual([])
    expect(Object.keys(entities)).toEqual(['custom_course', 'custom_teacher'])
  })

  it('gives the same admin graph', () => {
    const a = graphOf({ ...design, ...entities })
    const b = graphOf({ ...design, ...hand })
    expect(a).toEqual(b)
    const course = a.find((e: any) => e.name === 'custom_course')
    expect(course.fields.map((x: any) => x.key)).toContain('teacher')
  })

  it('gives tables with the same columns', () => {
    for (const name of ['custom_course', 'custom_teacher']) {
      expect(columnsOf(mine.schema[name])).toEqual(columnsOf(theirs.schema[name]))
    }
  })

})

describe('the columns of the admin list', () => {
  const fields: ModelField[] = [
    title(),
    { key: 'body', type: 'richtext', label: { en: 'Body' } },
    { key: 'photos', type: 'gallery', label: { en: 'Photos' } },
    { key: 'a', type: 'text', label: { en: 'A' } },
    { key: 'b', type: 'number', label: { en: 'B' } },
    { key: 'c', type: 'boolean', label: { en: 'C' } },
    { key: 'd', type: 'text', label: { en: 'D' } },
  ]
  const columnsFor = (t: ModelType) => modelEntities(doc(t), designOf()).entities.custom_item?.admin?.list?.columns

  it('is the title and the first three fields that read well in a list', () => {
    expect(columnsFor(type('custom_item', fields))).toEqual(['title', 'a', 'b', 'c'])
    expect(columnsFor(type('custom_item', fields, { listColumns: [] }))).toEqual(['title', 'a', 'b', 'c'])
  })

  it('is what the document lists', () => {
    expect(columnsFor(type('custom_item', fields, { listColumns: ['d', 'title'] }))).toEqual(['d', 'title'])
  })

  it('leaves out a column that is not a field', () => {
    expect(columnsFor(type('custom_item', fields, { listColumns: ['title', 'gone', 'b'] }))).toEqual(['title', 'b'])
  })

  it('leaves out a column that is a hidden field', () => {
    const hidden: ModelField = { key: 'old', type: 'text', label: { en: 'Old' }, removedAt: '2026-11-24T10:00:00.000Z' }
    expect(columnsFor(type('custom_item', [...fields, hidden], { listColumns: ['title', 'old', 'a'] }))).toEqual(['title', 'a'])
  })
})

describe('what the mapper decides by itself', () => {
  it('builds a picture, a file and a relation as optional, so none holds on to its target', () => {
    const { entities } = modelEntities(doc(type('custom_item', [
      title(),
      { key: 'cover', type: 'media', label: { en: 'Cover' } },
      { key: 'paper', type: 'file', label: { en: 'Paper' } },
      { key: 'category', type: 'relation', to: 'category', label: { en: 'Category' } },
    ])), designOf())
    const item = entities.custom_item!
    for (const key of ['cover', 'paper', 'category']) {
      expect(item.fields[key]!.isOptional, key).toBe(true)
      expect(item.fields[key]!.spec!.reference!.onDelete, key).toBe('set null')
    }
  })

  it('keeps a removed choice as a value and names it for the admin', () => {
    const { entities } = modelEntities(doc(type('custom_item', [
      title(),
      { key: 'level', type: 'select', label: { en: 'Level' }, options: [
        { value: 'a', label: { en: 'A' } },
        { value: 'old', label: { en: 'Old' }, removed: true },
      ] },
      { key: 'plain', type: 'select', label: { en: 'Plain' }, options: [{ value: 'a', label: { en: 'A' } }] },
    ])), designOf())
    const item = entities.custom_item!
    expect(item.fields.level!.meta.options).toEqual(['a', 'old'])
    // The column keeps the value too, as the database keeps its values.
    expect((item.fields.level as any).spec.base.values).toEqual(['a', 'old'])
    expect(item.fields.level!.meta.removedOptions).toEqual(['old'])
    expect(item.fields.level!.zod('create').safeParse('old').success).toBe(true)
    expect(item.fields.plain!.meta.removedOptions).toBeUndefined()
    const graph = buildRegistry({ ...designOf(), ...entities }).graph.find((g: any) => g.name === 'custom_item')
    expect(graph.fields.find((x: any) => x.key === 'level').meta.removedOptions).toEqual(['old'])
  })
})

describe('hidden types and fields', () => {
  const removedAt = '2026-11-24T10:00:00.000Z'
  const fields: ModelField[] = [
    title(),
    { key: 'visibleRequired', type: 'text', required: true, label: { en: 'Visible' } },
    { key: 'hiddenText', type: 'text', required: true, label: { en: 'Hidden text' }, removedAt },
    { key: 'hiddenMedia', type: 'media', label: { en: 'Hidden media' }, removedAt },
    { key: 'hiddenRelation', type: 'relation', to: 'category', label: { en: 'Hidden relation' }, removedAt },
  ]
  const hiddenType = type('custom_old', [title()], { removedAt })
  const pointing = type('custom_point', [title(), { key: 'old', type: 'relation', to: 'custom_old', label: { en: 'Old' } }])
  const documentWith = doc(type('custom_item', fields), hiddenType, pointing)

  it('leaves them out by default, and reports a relation to a hidden type', () => {
    const { entities, problems } = modelEntities(documentWith, designOf())
    expect(Object.keys(entities)).toEqual(['custom_item', 'custom_point'])
    expect(Object.keys(entities.custom_item!.fields)).toEqual(['title', 'visibleRequired'])
    expect(Object.keys(entities.custom_point!.fields)).toEqual(['title'])
    expect(problems).toHaveLength(1)
    expect(problems[0]).toMatchObject({ type: 'custom_point', field: 'old' })
  })

  it('builds them with withHidden, and the hidden fields are optional', () => {
    const { entities, problems } = modelEntities(documentWith, designOf(), { withHidden: true })
    expect(problems).toEqual([])
    expect(Object.keys(entities)).toEqual(['custom_item', 'custom_old', 'custom_point'])
    expect(Object.keys(entities.custom_point!.fields)).toEqual(['title', 'old'])
    const item = entities.custom_item!
    const columns = columnsOf(buildRegistry({ ...designOf(), ...entities }).schema.custom_item)
    const notNull = (name: string) => columns.find((c: any) => c.name === name)!.notNull
    expect(item.fields.visibleRequired!.isOptional).toBe(false)
    expect(notNull('visible_required')).toBe(true)
    for (const [key, column] of [['hiddenText', 'hidden_text'], ['hiddenMedia', 'hidden_media_id'], ['hiddenRelation', 'hidden_relation_id']] as const) {
      expect(item.fields[key]!.isOptional, key).toBe(true)
      expect(notNull(column), column).toBe(false)
    }
  })

  it('does not make the fields of a hidden type optional', () => {
    const { entities } = modelEntities(doc(type('custom_old', [title()], { removedAt })), designOf(), { withHidden: true })
    expect(entities.custom_old!.fields.title!.isOptional).toBe(false)
  })
})

describe('a document that is wrong never stops the site', () => {
  it('leaves out a relation to a design collection that is gone', () => {
    const { entities, problems } = modelEntities(doc(type('custom_item', [title(), { key: 'gone', type: 'relation', to: 'ghost', label: { en: 'Gone' } }])), designOf())
    expect(Object.keys(entities.custom_item!.fields)).toEqual(['title'])
    expect(problems).toEqual([expect.objectContaining({ type: 'custom_item', field: 'gone' })])
  })

  it('leaves out a relation to a single page of the design', () => {
    const { entities, problems } = modelEntities(doc(type('custom_item', [title(), { key: 'where', type: 'relation', to: 'settings', label: { en: 'Where' } }])), designOf())
    expect(Object.keys(entities.custom_item!.fields)).toEqual(['title'])
    expect(problems).toEqual([expect.objectContaining({ type: 'custom_item', field: 'where' })])
  })

  it('leaves out a type whose name the design took', () => {
    const design = { ...designOf(), Course: defineEntity('custom_course', { label: 'Mine', titleField: 'name', fields: { name: f.text({ required: true }) } }) }
    const { entities, problems } = modelEntities(doc(type('custom_course', [title()]), type('custom_other', [title()])), design)
    expect(Object.keys(entities)).toEqual(['custom_other'])
    expect(problems).toEqual([expect.objectContaining({ type: 'custom_course' })])
  })

  it('leaves out a type that would clash in the schema with a design entity', () => {
    const design = { ...designOf(), clash: defineEntity('customCourse', { label: 'Mine', titleField: 'name', fields: { name: f.text({ required: true }) } }) }
    const { entities, problems } = modelEntities(doc(type('custom_course', [title()]), type('custom_other', [title()])), design)
    expect(Object.keys(entities)).toEqual(['custom_other'])
    expect(problems).toEqual([expect.objectContaining({ type: 'custom_course' })])
  })

  it('leaves out a choice that would clash with a design table', () => {
    // custom_course + level = custom_course_level, which the design already has as a table.
    const design = { ...designOf(), clash: defineEntity('custom_course_level', { label: 'Mine', titleField: 'name', fields: { name: f.text({ required: true }) } }) }
    const select: ModelField = { key: 'level', type: 'select', label: { en: 'Level' }, options: [{ value: 'a', label: { en: 'A' } }] }
    const { entities, problems } = modelEntities(doc(type('custom_course', [title(), select])), design)
    expect(entities).toEqual({})
    expect(problems).toEqual([expect.objectContaining({ type: 'custom_course' })])
  })

  it('leaves out a name without the prefix', () => {
    const { entities, problems } = modelEntities(doc(type('course', [title()]), type('custom_ok', [title()])), designOf())
    expect(Object.keys(entities)).toEqual(['custom_ok'])
    expect(problems).toEqual([expect.objectContaining({ type: 'course' })])
  })

  it('leaves out a type that defineEntity refuses, and keeps the other fields of a type that pointed at it', () => {
    const bad = type('custom_bad', [title(), { key: 'id', type: 'text', label: { en: 'Id' } }])
    const next = type('custom_next', [title(), { key: 'bad', type: 'relation', to: 'custom_bad', label: { en: 'Bad' } }, { key: 'note', type: 'text', label: { en: 'Note' } }])
    const { entities, problems } = modelEntities(doc(bad, next), designOf())
    expect(Object.keys(entities)).toEqual(['custom_next'])
    expect(Object.keys(entities.custom_next!.fields)).toEqual(['title', 'note'])
    expect(problems.map((p) => [p.type, p.field])).toEqual([['custom_bad', undefined], ['custom_next', 'bad']])
    expect(problems[0]!.message).toContain('id')
  })

  it('leaves out a field of a kind it does not know', () => {
    const rating = { key: 'rating', type: 'rating', label: { en: 'Rating' } } as unknown as ModelField
    const { entities, problems } = modelEntities(doc(type('custom_item', [title(), rating, { key: 'note', type: 'text', label: { en: 'Note' } }])), designOf())
    expect(Object.keys(entities.custom_item!.fields)).toEqual(['title', 'note'])
    expect(problems).toEqual([expect.objectContaining({ type: 'custom_item', field: 'rating' })])
  })

  it('leaves out a type whose title field is missing', () => {
    const { entities, problems } = modelEntities(doc(type('custom_item', [{ key: 'note', type: 'text', label: { en: 'Note' } }])), designOf())
    expect(entities).toEqual({})
    expect(problems).toEqual([expect.objectContaining({ type: 'custom_item' })])
  })

  it('loads no type when the design itself is broken', () => {
    const one = () => defineEntity('dup', { label: 'Dup', titleField: 'name', fields: { name: f.text({ required: true }) } })
    const { entities, problems } = modelEntities(doc(type('custom_a', [title()]), type('custom_b', [title()])), { first: one(), second: one() })
    expect(entities).toEqual({})
    expect(problems.map((p) => p.type)).toEqual(['custom_a', 'custom_b'])
  })

  it('leaves out the second of two types whose names would meet in the schema', () => {
    // custom_a with the choice b makes custom_a_b in the database: the name of the second type.
    const select: ModelField = { key: 'b', type: 'select', label: { en: 'B' }, options: [{ value: 'a', label: { en: 'A' } }] }
    const { entities, problems } = modelEntities(doc(type('custom_a', [title(), select]), type('custom_a_b', [title()])), designOf())
    expect(Object.keys(entities)).toEqual(['custom_a'])
    expect(problems).toEqual([expect.objectContaining({ type: 'custom_a_b' })])
  })

  it('does not throw on a document that is not one', () => {
    expect(() => modelEntities(null as any, designOf())).not.toThrow()
    expect(modelEntities({ format: 1, types: [null as any, { name: 5 } as any] }, designOf()).entities).toEqual({})
  })
})

describe('what the content API sees', () => {
  it('makes every custom type public', () => {
    const { entities } = modelEntities(doc(type('custom_plain', [title()]), type('custom_paged', [title()], { page: { prefix: 'kurzy' } })), designOf())
    expect(entities.custom_plain!.content).toEqual({ public: true })
    expect(entities.custom_paged!.content!.public).toBe(true)
  })

  it('gives a page type its address and the same address for the preview', () => {
    const { entities } = modelEntities(doc(type('custom_paged', [title()], { page: { prefix: 'kurzy' }, publish: true })), designOf())
    const e = entities.custom_paged!
    expect(e.content!.path).toBe('/kurzy/:slug')
    expect(e.content!.slug).toBe('slug')
    expect(e.publish!.preview).toBe('/kurzy/:slug')
    expect(Object.keys(e.fields)).toEqual(['title', 'slug', 'status'])
  })

  it('gives no address on a design that draws no page for an entry (no block with a binding), and keeps the slug', () => {
    const plain = { category: category(), settings: settings() }
    expect(designShowsCustomPages(buildRegistry(plain))).toBe(false)
    expect(designShowsCustomPages(buildRegistry(designOf()))).toBe(true)
    const e = modelEntities(doc(type('custom_paged', [title()], { page: { prefix: 'kurzy' }, publish: true })), plain).entities.custom_paged!
    expect(e.content!.path).toBeUndefined()
    expect(e.publish!.preview).toBeUndefined()
    expect(e.content!.slug).toBe('slug')
    expect(Object.keys(e.fields)).toEqual(['title', 'slug', 'status'])
  })

  it('has no publishing and no address without them', () => {
    const e = modelEntities(doc(type('custom_plain', [title()])), designOf()).entities.custom_plain!
    expect(e.publish).toBeUndefined()
    expect(Object.keys(e.fields)).toEqual(['title'])
  })
})
