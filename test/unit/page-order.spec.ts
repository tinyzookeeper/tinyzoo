import { describe, expect, it } from 'vitest'
import {
  buildRegistry, defineBlock, defineEntity, defineNavigation, definePages, defineSingleton, f, linkBlock,
  findMenuGlobal, hasPriorityOrder, menuLinkPath, menuPaths, priorityOrder,
} from 'tinyzoo'
import { cmsPriorityIds } from '../../packages/cms/server/utils/cmsPageOrder'

const text = defineBlock({ label: 'Text', fields: { body: f.text() } })
const page = (id: string, title: string, slug = title.toLowerCase()) => ({ id, title, slug, path: slug === 'home' ? '/home' : `/${slug}` })

describe('priorityOrder', () => {
  const pages = [
    page('1', 'Kontakt'),
    page('2', 'Ceník', 'cenik'),
    page('3', 'Úvod', 'home'),
    page('4', 'Čajovna', 'cajovna'),
    page('5', 'Akce'),
    page('6', 'Zápis', 'zapis'),
    page('7', 'Chata'),
  ]

  it('puts the home page first, then the menu order, then the rest A–Z in Czech', () => {
    const menu = ['/', '/zapis', '/kontakt', '/zapis']
    // Home, menu (Zápis, Kontakt), then Akce, Ceník, Čajovna, Chata ("Č" after "C", "Ch" after "H").
    expect(priorityOrder(pages, menu)).toEqual(['3', '6', '1', '5', '2', '4', '7'])
  })

  it('without a menu: home page, then A–Z', () => {
    expect(priorityOrder(pages, [])).toEqual(['3', '5', '2', '4', '7', '1', '6'])
  })

  it('finds the home page by its address too, and keeps working with search results', () => {
    const found = [{ id: 'a', title: 'Domů', slug: 'domu', path: '/' }, page('b', 'O nás', 'o-nas')]
    expect(priorityOrder(found, ['/o-nas'])).toEqual(['a', 'b'])
    expect(priorityOrder([page('1', 'Kontakt')], ['/zapis', '/kontakt'])).toEqual(['1'])
  })

  it('matches menu addresses loosely (trailing slash, case, query) and breaks ties by id', () => {
    expect(priorityOrder([page('x', 'B', 'o-nas'), page('y', 'A', 'tym')], menuPaths({ main: [{ url: '/Tym/?ref=menu' }, { url: '/o-nas/' }] }, ['main'])))
      .toEqual(['y', 'x'])
    expect(priorityOrder([{ id: 'b', title: 'Same' }, { id: 'a', title: 'Same' }], [])).toEqual(['a', 'b'])
  })
})

describe('menuLinkPath', () => {
  it('keeps the site’s own addresses and drops links elsewhere', () => {
    expect(menuLinkPath('/kontakt/')).toBe('/kontakt')
    expect(menuLinkPath('/#kontakt')).toBe('/')
    expect(menuLinkPath('/o-n%C3%A1s')).toBe('/o-nás')
    expect(menuLinkPath('https://www.facebook.com/6dance/')).toBeNull()
    expect(menuLinkPath('mailto:info@example.com')).toBeNull()
    expect(menuLinkPath('#top')).toBeNull()
    expect(menuLinkPath(null)).toBeNull()
    expect(menuLinkPath('https://example.cz/kontakt', 'https://example.cz')).toBe('/kontakt')
    expect(menuLinkPath('https://jinde.cz/kontakt', 'https://example.cz')).toBeNull()
  })

  it('reads every menu in turn, main menu first', () => {
    expect(menuPaths({ main: [{ url: '/a' }, { url: 'https://x.cz' }, { url: '/b', sub: true }], footer: [{ url: '/c' }], cta: null }, ['main', 'footer', 'cta']))
      .toEqual(['/a', '/b', '/c'])
    expect(menuPaths(null, ['main'])).toEqual([])
  })
})

describe('the pages and the menu, found in the registry', () => {
  it('opens the pages of definePages in the priority order, not a tree or other collections', () => {
    const Page = definePages({ blocks: { text } })
    const Tree = definePages({ name: 'treePage', blocks: { text }, tree: true })
    const News = defineEntity('news', { label: 'News', titleField: 'title', fields: { title: f.text({ required: true }) } })
    expect(hasPriorityOrder(Page as any)).toBe(true)
    expect(hasPriorityOrder(Tree as any)).toBe(false)
    expect(hasPriorityOrder(News as any)).toBe(false)
  })

  it('finds the menu global by its link lists, the preset’s name first', () => {
    const Settings = defineSingleton('siteSettings', {
      label: 'Settings',
      titleField: 'name',
      fields: { name: f.text(), socials: f.list({ fields: { url: f.text() } }), links: f.list({ fields: linkBlock().fields, itemType: 'link' }) },
    })
    const Navigation = defineNavigation({ menus: { main: { cs: 'Hlavní' }, footer: { cs: 'Patička' }, cta: { cs: 'Tlačítko' } } })
    const Page = definePages({ blocks: { text } })

    const reg = buildRegistry({ Settings, Navigation, Page })
    expect(findMenuGlobal(reg.entities)).toMatchObject({ entity: { name: 'navigation' }, fields: ['main', 'footer', 'cta'] })
    // A design's own menu (link items, not the preset): found by its shape; the social links are not menus.
    expect(findMenuGlobal(buildRegistry({ Settings, Page }).entities)).toMatchObject({ entity: { name: 'siteSettings' }, fields: ['links'] })
    expect(findMenuGlobal(buildRegistry({ Page }).entities)).toBeNull()
  })
})

describe('cmsPriorityIds (the list API\'s two reads)', () => {
  const Page = definePages({ blocks: { text } })
  const Navigation = defineNavigation()
  const reg = buildRegistry({ Page, Navigation })
  const pageEntity = reg.entities.find((e) => e.name === 'page')!

  /** A stand-in for Drizzle: hands each table its rows, keeping only the selected columns. */
  function fakeDb(data: Map<unknown, Record<string, any>[]>) {
    const selected: string[][] = []
    return {
      selected,
      select(cols: Record<string, unknown>) {
        selected.push(Object.keys(cols))
        const pick = (rows: Record<string, any>[]) => rows.map((r) => Object.fromEntries(Object.keys(cols).map((k) => [k, r[k]])))
        return {
          from: (table: unknown) => {
            const rows = pick(data.get(table) ?? [])
            const chain = { where: () => chain, orderBy: () => chain, limit: async () => rows }
            return chain
          },
        }
      },
    }
  }
  const pages = [
    { id: 'p1', title: 'Kontakt', slug: 'kontakt', sections: [] },
    { id: 'p2', title: 'Úvod', slug: 'home', sections: [] },
    { id: 'p3', title: 'Akce', slug: 'akce', sections: [] },
    { id: 'p4', title: 'Rozvrh', slug: 'rozvrh', sections: [] },
  ]

  it('orders by the navigation global\'s links and reads only the columns it needs', async () => {
    const nav = { main: [{ url: '/rozvrh' }, { url: 'https://www.facebook.com/x' }], footer: [{ url: 'https://example.cz/kontakt/' }] }
    const db = fakeDb(new Map<unknown, any[]>([[pageEntity.table, pages], [Navigation.table, [nav]]]))
    expect(await cmsPriorityIds(db, reg, pageEntity, undefined, new Set(), 'https://example.cz')).toEqual(['p2', 'p4', 'p1', 'p3'])
    expect(db.selected).toEqual([['id', 'title', 'slug'], ['main', 'footer']])
  })

  it('without a saved menu, or a menu at all: home page, then A–Z', async () => {
    const db = fakeDb(new Map<unknown, any[]>([[pageEntity.table, pages]]))
    expect(await cmsPriorityIds(db, reg, pageEntity, undefined, new Set(), null)).toEqual(['p2', 'p3', 'p1', 'p4'])
    const alone = buildRegistry({ Page: definePages({ blocks: { text } }) })
    const e = alone.entities.find((x) => x.name === 'page')!
    expect(await cmsPriorityIds(fakeDb(new Map([[e.table, pages]])), alone, e, undefined, new Set(), null)).toEqual(['p2', 'p3', 'p1', 'p4'])
  })
})
