// The editor in the preview on the sites' own designs: a block list drawn by the design's own loop, a text
// made from a field without being its value, collections the site does not show, and the preview asking
// the content API for drafts whatever client the design uses.
import { describe, expect, it } from 'vitest'
import { cmsBlockProp, cmsDraftBlockLists, cmsDraftBlocks } from '../../packages/cms/app/builder/own-blocks'
import { emptyRequiredFields, type BlockDefs } from '../../packages/cms/shared/block-tree'
import { isCmsBuilderEntities, isCmsBuilderToPage } from '../../packages/cms/shared/builder'
import { cmsBuilderEntities, cmsContentRequest, cmsContentWithPreview, cmsDerivedField } from '../../packages/cms/shared/builder-sources'

describe('blocks a design draws with its own loop', () => {
  const values = {
    title: 'Klub',
    sections: [
      { id: 'b1', type: 'hero', heading: 'Tančíme' },
      { id: 'b2', type: 'columns', items: [{ id: 'b3', type: 'text', body: 'Uvnitř' }] },
      { id: 'x1', type: 'unknown' },
    ],
    gallery: [{ id: 'm1', url: '/a.jpg' }],
  }
  const types = new Set(['hero', 'columns', 'text'])

  it('finds every block of the form at any depth, by a type the admin knows', () => {
    const blocks = cmsDraftBlocks(values, types)
    expect([...blocks.keys()]).toEqual(['b1', 'b2', 'b3'])
    expect(blocks.get('b1')).toBe(values.sections[0])
  })

  it('names the list a block is in by where it is in the values', () => {
    const lists = cmsDraftBlockLists(values, types)
    expect(lists.get('b1')!.list).toBe('sections')
    expect(lists.get('b2')!.list).toBe('sections')
    expect(lists.get('b3')!.list).toBe('b2.items')
  })

  it('takes a component for a block only when a prop is one of them', () => {
    const blocks = cmsDraftBlocks(values, types)
    expect(cmsBlockProp({ block: values.sections[1], index: 1 }, blocks)).toBe(values.sections[1])
    expect(cmsBlockProp({ block: { id: 'b9', type: 'hero' } }, blocks)).toBeNull()
    expect(cmsBlockProp({ item: values.gallery[0] }, blocks)).toBeNull()
    expect(cmsBlockProp(null, blocks)).toBeNull()
  })
})

describe('a text made from a field', () => {
  const field = (field: string, norm: string, list = 'siteSettings', item = 's1') => ({ field, item, list, kind: 'text' as const, norm })
  const fields = [
    field('address', 'Náměstí Míru 505, 256 01 Benešov'),
    field('ico', '26517019'),
    field('phone', '+420 777 123 456'),
    field('title', 'Tančíme spolu', 'news', 'n1'),
  ]

  it('finds a line of a longer value, and a value with words around it', () => {
    expect(cmsDerivedField('Náměstí Míru 505', fields)?.field).toBe('address')
    expect(cmsDerivedField('IČO 26517019', fields)?.field).toBe('ico')
    expect(cmsDerivedField('Novinka: Tančíme spolu!', fields)?.field).toBe('title')
  })

  it('takes the longest value inside a line put together from several', () => {
    const slot = [field('title', 'Cvičení s kojenci', 'slot', 's1'), field('group', '3–12 měsíců', 'slot', 's1'), field('name', 'Eliška Hnojnová', 'teacher', 't1')]
    expect(cmsDerivedField('Cvičení s kojenci · 3–12 měsíců · Eliška Hnojnová', slot)).toMatchObject({ list: 'slot', field: 'title' })
    // Only a value inside the text, and a long one, for what the page may show by coincidence.
    expect(cmsDerivedField('Cvičení', slot, { contains: true })).toBeNull()
    expect(cmsDerivedField('Lekce: Cvičení s kojenci', slot, { contains: true })?.field).toBe('title')
  })

  it('finds nothing for a bare number, a short word, or a text two values share', () => {
    expect(cmsDerivedField('505', fields)).toBeNull()
    expect(cmsDerivedField('Mí', fields)).toBeNull()
    expect(cmsDerivedField('Kontakt', fields)).toBeNull()
    expect(cmsDerivedField('spol', [...fields, field('motto', 'Spolu a rádi')])).toBeNull()
  })
})

describe('collections the site does not show', () => {
  it('are known to the editor but not loaded by it', () => {
    const graph = [
      { name: 'news', label: 'Aktuality', content: true, fields: [{ key: 'title', type: 'text' }] },
      { name: 'orders', label: 'Objednávky', content: false, fields: [{ key: 'note', type: 'text' }] },
    ]
    const out = cmsBuilderEntities(graph, { entity: (m) => m.label, field: (f) => f.key })
    expect(out.news!.site).toBeUndefined()
    expect(out.orders!.site).toBe(false)
    expect(isCmsBuilderEntities(out)).toBe(true)
    expect(isCmsBuilderEntities({ news: { ...out.news!, site: true } })).toBe(false)
  })
})

describe('the preview asks for drafts', () => {
  const origin = 'http://localhost:3000'

  it('adds ?preview to a content API address of the site, whatever form it has', () => {
    expect(cmsContentWithPreview('/api/content/page/home', origin)).toBe('/api/content/page/home?preview')
    expect(cmsContentWithPreview('/api/content/news?limit=3', origin)).toBe('/api/content/news?limit=3&preview')
    expect(cmsContentWithPreview(`${origin}/api/content/_global/siteSettings`, origin)).toBe(`${origin}/api/content/_global/siteSettings?preview`)
    expect(cmsContentWithPreview('/api/content/news?preview', origin)).toBe('/api/content/news?preview')
  })

  it('leaves alone what is not the site\'s content API', () => {
    expect(cmsContentRequest('/api/content/_global/siteSettings', origin)).toEqual({ entity: 'siteSettings', global: true })
    expect(cmsContentRequest('https://elsewhere.example/api/content/news', origin)).toBeNull()
    expect(cmsContentRequest('/api/other', origin)).toBeNull()
  })
})

describe('a block just added with its required fields empty', () => {
  const defs: BlockDefs = {
    split: { fields: [
      { key: 'eyebrow', type: 'text' },
      { key: 'heading', type: 'text', required: true, meta: { label: 'Nadpis' } },
      { key: 'body', type: 'richtext', required: true },
      { key: 'wide', type: 'boolean', required: true },
      { key: 'rows', type: 'blocks', meta: { blocks: { row: { fields: [{ key: 'label', type: 'text', required: true }] } } } },
    ] },
  }
  const root = (items: any[]) => ({ items, defs, max: null })
  it('names the required fields that are still empty, at any depth', () => {
    const fresh = { id: 'a1', type: 'split', eyebrow: null, heading: null, body: { type: 'doc', content: [] }, wide: false, rows: [{ id: 'r1', type: 'row', label: '  ' }] }
    expect(emptyRequiredFields(root([fresh]), ['a1']).map((f) => f.key)).toEqual(['heading', 'body'])
    expect(emptyRequiredFields(root([fresh]), ['a1', 'r1']).map((f) => f.key)).toEqual(['label'])
    const filled = { ...fresh, heading: 'Kurzy', body: { type: 'doc', content: [{ type: 'paragraph' }] } }
    expect(emptyRequiredFields(root([filled]), ['a1'])).toEqual([])
    expect(emptyRequiredFields(root([filled]), ['nope'])).toEqual([])
  })
  it('the page takes their names with the selection', () => {
    expect(isCmsBuilderToPage({ type: 'cms:builder:select', id: 'a1', path: ['a1'], scroll: true, unfilled: ['Nadpis'] })).toBe(true)
    expect(isCmsBuilderToPage({ type: 'cms:builder:select', id: 'a1', path: ['a1'], scroll: true, unfilled: [3] })).toBe(false)
    expect(isCmsBuilderToPage({ type: 'cms:builder:select', id: 'a1', path: ['a1'], scroll: true, unfilled: 'Nadpis' })).toBe(false)
  })
})
