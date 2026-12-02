import { describe, expect, it, vi } from 'vitest'

// The server plugin of the designs module reads Nuxt's virtual modules, which only exist in a build.
vi.mock('#imports', () => ({ cmsSetModelAppConfig: () => null, defineNitroPlugin: (f: unknown) => f, useAppConfig: () => ({}), useRuntimeConfig: () => ({}), currentCmsSite: () => null, cmsSiteScoped: () => Object.assign(() => null, { set() {} }) }))
vi.mock('#tz-enclosure/server', () => ({ designs: {} }))

// (not a literal path: the root type check must not follow a file that imports virtual modules)
const pluginPath = '../../packages/cms/designs/runtime/server/plugin'
const { insertStylesheets } = (await import(/* @vite-ignore */ pluginPath)) as { insertStylesheets: (head: string[], links: string) => void }

const NUXT = '<link rel="stylesheet" href="/_nuxt/a.css" crossorigin><link rel="stylesheet" href="/_nuxt/b.css" crossorigin>'
const MINE = '<link rel="stylesheet" href="/_nuxt/design.css" crossorigin>'

describe('insertStylesheets', () => {
  it('puts the design\'s links after the last of Nuxt\'s stylesheet links, which carry crossorigin', () => {
    const head = ['<meta charset="utf-8">', `${NUXT}<link rel="preload" href="/x.js">`]
    insertStylesheets(head, MINE)
    expect(head[1]).toBe(`${NUXT}${MINE}<link rel="preload" href="/x.js">`)
    expect(head[0]).toBe('<meta charset="utf-8">')
  })

  it('leaves a stylesheet that is not Nuxt\'s (no crossorigin) before the design\'s', () => {
    const head = ['<link rel="stylesheet" href="/a.css">' + NUXT]
    insertStylesheets(head, MINE)
    expect(head[0]).toBe(`<link rel="stylesheet" href="/a.css">${NUXT}${MINE}`)
  })

  it('goes before the first style of the head when there are no Nuxt links', () => {
    const head = ['<meta charset="utf-8">', '<title>x</title><style>a{}</style><style>b{}</style>']
    insertStylesheets(head, MINE)
    expect(head[1]).toBe(`<title>x</title>${MINE}<style>a{}</style><style>b{}</style>`)
    const other = ['<link rel="stylesheet" href="/a.css"><title>x</title>']
    insertStylesheets(other, MINE)
    expect(other[0]).toBe(`${MINE}<link rel="stylesheet" href="/a.css"><title>x</title>`)
  })

  it('goes first in the head when there is no stylesheet at all', () => {
    const head = ['<meta charset="utf-8">']
    insertStylesheets(head, MINE)
    expect(head).toEqual([MINE, '<meta charset="utf-8">'])
    const empty: string[] = []
    insertStylesheets(empty, MINE)
    expect(empty).toEqual([MINE])
  })
})
