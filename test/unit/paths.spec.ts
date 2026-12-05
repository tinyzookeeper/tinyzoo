import { describe, expect, it } from 'vitest'
import { buildRegistry, defineBlock, defineEntity, defineLocales, definePages, defineSingleton, f, homeAddresses, homeSlugKey, indexTree, isHomeEntry, prefixedTemplates, sitePath, pathTemplateKeys, treeAddress } from 'tinyzoo'
import { cmsFillAddress } from '../../packages/cms/app/utils/cmsAddress'

const locales = defineLocales({ default: 'cs', locales: ['cs', 'en'] })
const translated = { cs: '/aktuality/:slug', en: '/news/:slug' }

describe('website addresses', () => {
  it('fills one template per language, prefix included', () => {
    expect(sitePath(locales, translated, 'cs', { slug: 'zavod' })).toBe('/aktuality/zavod')
    expect(sitePath(locales, translated, 'en', { slug: 'race' })).toBe('/en/news/race')
    expect(sitePath(locales, '/blog/:slug', 'en', { slug: 'a b' })).toBe('/en/blog/a%20b')
    expect(sitePath(locales, translated, 'cs', { slug: '' })).toBeNull()
  })

  it('gives a language left out of the map no address', () => {
    expect(sitePath(locales, { cs: '/jen-cesky/:slug' }, 'en', { slug: 'x' })).toBeNull()
  })

  it('collects the placeholders of every language', () => {
    expect(pathTemplateKeys({ cs: '/:year/:slug', en: '/news/:slug' })).toEqual(['year', 'slug'])
    expect(pathTemplateKeys(undefined)).toEqual([])
  })

  it('hands the admin a preview template per language', () => {
    expect(prefixedTemplates(translated, locales)).toEqual({ cs: '/aktuality/:slug', en: '/en/news/:slug' })
    expect(prefixedTemplates('/blog/:slug', null)).toEqual({ '': '/blog/:slug' })
    expect(prefixedTemplates(undefined, locales)).toBeNull()
  })
})

describe('configuration', () => {
  const entity = (path: any) => defineEntity(`thing${Math.random().toString(36).slice(2, 8)}`, {
    label: 'Things', titleField: 'title',
    fields: { title: f.text(), slug: f.slug({ from: 'title' }) },
    content: { public: true, slug: 'slug', path },
  })

  it('needs languages for an address per language', () => {
    expect(() => buildRegistry({ e: entity(translated) })).toThrow(/no languages are defined/)
  })

  it('rejects unknown languages and a missing default', () => {
    expect(() => buildRegistry({ locales, e: entity({ cs: '/a/:slug', de: '/b/:slug' }) })).toThrow(/unknown language de/)
    expect(() => buildRegistry({ locales, e: entity({ en: '/b/:slug' }) })).toThrow(/default language "cs"/)
    expect(() => buildRegistry({ locales, e: entity({ cs: 'a/:slug' }) })).toThrow(/start with "\/"/)
  })

  it('accepts a valid map', () => {
    expect(() => buildRegistry({ locales, e: entity(translated) })).not.toThrow()
  })
})

// Round 2 of user testing, decided by the owner: the settings of a site whose design names no page for them are
// previewed on the home page, where the header and footer show most of them.
describe('the preview of a global', () => {
  const global = (opts: Record<string, unknown>) => defineSingleton(`settings${Math.random().toString(36).slice(2, 8)}`, {
    label: 'Settings', titleField: 'name', fields: { name: f.text().optional() }, ...opts,
  } as any)
  const previewOf = (config: Record<string, unknown>, name: string) => buildRegistry(config).graph.find((e: any) => e.name === name)?.previewPaths

  it('is the home page for a global the website shows and that names no page, and only for that one', () => {
    const g = global({ content: { public: true } })
    expect(previewOf({ g }, g.name)).toEqual({ '': '/' })
    // The page its design names stays; a global the website never shows (who gets the form's emails) has none.
    const named = global({ content: { public: true }, admin: { preview: '/kontakt' } })
    expect(previewOf({ named }, named.name)).toEqual({ '': '/kontakt' })
    const hidden = global({})
    expect(previewOf({ hidden }, hidden.name)).toBeNull()
  })

  it('is the home page in every language, with its prefix', () => {
    const g = global({ content: { public: true } })
    expect(previewOf({ locales, g }, g.name)).toEqual({ cs: '/', en: '/en/' })
    const all = defineLocales({ default: 'cs', locales: ['cs', 'en'], prefix: 'all' })
    expect(previewOf({ locales: all, g }, g.name)).toEqual({ cs: '/cs/', en: '/en/' })
  })
})

// The home page is the page named 'home' (designs load useCmsPage('home') for '/', and /home redirects
// there): its address is '/', and in another language that language's prefix, never '/home' (found
// by the owner in the 6dance admin, 2026-12-05).
describe('the home page', () => {
  it('is at / in a collection at /:slug, and only the entry named home', () => {
    expect(sitePath(null, '/:slug', null, { slug: 'home' })).toBe('/')
    expect(sitePath(null, '/:slug', null, { slug: 'kontakt' })).toBe('/kontakt')
    expect(sitePath(null, '/:slug', null, { slug: 'homes' })).toBe('/homes')
    // Another collection's entry named home is just that: its address has more to it.
    expect(sitePath(null, '/blog/:slug', null, { slug: 'home' })).toBe('/blog/home')
    expect(homeSlugKey('/blog/:slug', null)).toBeNull()
    expect(homeSlugKey('/:slug', null)).toBe('slug')
  })

  it('is at the prefix of every other language, whatever that language\'s template says', () => {
    const pages = { cs: '/:slug', en: '/pages/:slug' }
    expect(sitePath(locales, pages, 'cs', { slug: 'home' })).toBe('/')
    expect(sitePath(locales, pages, 'en', { slug: 'home' })).toBe('/en')
    expect(sitePath(locales, '/:slug', 'en', { slug: 'home' })).toBe('/en')
    const all = defineLocales({ default: 'cs', locales: ['cs', 'en'], prefix: 'all' })
    expect(sitePath(all, '/:slug', 'cs', { slug: 'home' })).toBe('/cs')
    // A language the collection has no page in still has none.
    expect(sitePath(locales, { cs: '/:slug' }, 'en', { slug: 'home' })).toBeNull()
  })

  it('in a page tree: the page named home at the top, not one below another page', () => {
    const pages = { cs: '/:slug', en: '/pages/:slug' }
    const index = indexTree([
      { id: 'home', parentId: null, slug: 'home', title: 'Úvod', position: 0 },
      { id: 'sub', parentId: 'home', slug: 'novinky', title: 'Novinky', position: 0 },
      { id: 'about', parentId: null, slug: 'o-nas', title: 'O nás', position: 1 },
      { id: 'deep', parentId: 'about', slug: 'home', title: 'Home', position: 0 },
    ])
    expect(treeAddress(locales, pages, 'slug', index, 'home', 'cs')).toBe('/')
    expect(treeAddress(locales, pages, 'slug', index, 'home', 'en')).toBe('/en')
    expect(treeAddress(locales, pages, 'slug', index, 'deep', 'cs')).toBe('/o-nas/home')
    expect(treeAddress(locales, pages, 'slug', index, 'sub', 'cs')).toBe('/home/novinky')
    expect(isHomeEntry(pages, locales, { slug: ['home'] })).toBe(true)
    expect(isHomeEntry(pages, locales, { slug: ['o-nas', 'home'] })).toBe(false)
  })

  it('hands the admin the home page\'s address per filled-in template, made by sitePath', () => {
    expect(homeAddresses('/:slug', null)).toEqual({ '/home': '/' })
    expect(homeAddresses({ cs: '/:slug', en: '/pages/:slug' }, locales)).toEqual({ '/home': '/', '/en/pages/home': '/en' })
    expect(homeAddresses('/blog/:slug', locales)).toBeNull()
    const text = defineBlock({ label: 'Text', fields: { body: f.text() } })
    const Page = definePages({ blocks: { text }, localized: true })
    const graph = buildRegistry({ locales, Page }).graph.find((e: any) => e.name === 'page') as any
    expect(graph.home).toEqual({ key: 'slug', slug: 'home', addresses: { '/home': '/', '/en/home': '/en' } })
    const Post = defineEntity('post', { label: 'Posts', titleField: 'title', fields: { title: f.text(), slug: f.slug({ from: 'title' }) }, content: { public: true, slug: 'slug', path: '/blog/:slug' } } as any)
    expect((buildRegistry({ Post }).graph.find((e: any) => e.name === 'post') as any).home).toBeNull()
  })

  it('is what the admin shows for the home page, and nothing changes for the others', () => {
    const home = { key: 'slug', slug: 'home', addresses: { '/home': '/', '/en/home': '/en' } }
    expect(cmsFillAddress('/:slug', { slug: 'home' }, home)).toBe('/')
    expect(cmsFillAddress('/en/:slug', { slug: 'home' }, home)).toBe('/en')
    expect(cmsFillAddress('/:slug', { slug: 'kontakt' }, home)).toBe('/kontakt')
    expect(cmsFillAddress('/blog/:slug', { slug: 'home' }, null)).toBe('/blog/home')
    expect(cmsFillAddress('/:slug', { slug: '' }, home)).toBeNull()
    expect(cmsFillAddress(null, { slug: 'home' }, home)).toBeNull()
  })
})
