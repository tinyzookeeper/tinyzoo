import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { assetAllowed, assetKey, assetOwners, listFiles, mergeRefs, scanRefs } from '../../packages/cms/designs/assets'

// Which public files belong to one design only (packages/cms/designs/assets.ts), and who may fetch
// them: plain functions over a graph of file names, tested without Nuxt.
describe('assetOwners', () => {
  const graph = {
    sharedRoots: ['_nuxt/entry.js', '_nuxt/entry.css'],
    designRoots: { alpha: ['_nuxt/a.js', '_nuxt/a.css'], beta: ['_nuxt/b.js'] },
    refs: {
      '_nuxt/entry.js': ['_nuxt/vue.js', '_nuxt/entry.css'],
      '_nuxt/vue.js': [],
      '_nuxt/a.js': ['_nuxt/vue.js', '_nuxt/a-page.js', '_nuxt/a.css', '_nuxt/both.js', '_nuxt/entry.js'],
      '_nuxt/a-page.js': ['_nuxt/a-page.css', '_nuxt/font-a.woff2'],
      '_nuxt/a.css': ['_nuxt/font-a.woff2'],
      '_nuxt/b.js': ['_nuxt/both.js', '_nuxt/vue.js', '_nuxt/b-page.js'],
      '_nuxt/b-page.js': [],
      '_nuxt/both.js': ['_nuxt/both.css'],
    },
  }

  it('a file only one design reaches is that design\'s', () => {
    const { owners } = assetOwners(graph)
    expect(owners['_nuxt/a.js']).toEqual(['alpha'])
    expect(owners['_nuxt/a-page.js']).toEqual(['alpha'])
    expect(owners['_nuxt/a-page.css']).toEqual(['alpha'])
    expect(owners['_nuxt/font-a.woff2']).toEqual(['alpha'])
    expect(owners['_nuxt/b-page.js']).toEqual(['beta'])
  })

  it('what the shared entry reaches is shared, however a design uses it', () => {
    const { owners } = assetOwners(graph)
    for (const f of ['_nuxt/entry.js', '_nuxt/entry.css', '_nuxt/vue.js']) expect(owners[f]).toBeUndefined()
  })

  it('a chunk two designs share is theirs, not the others\'', () => {
    const { owners } = assetOwners(graph)
    expect(owners['_nuxt/both.js']).toEqual(['alpha', 'beta'])
    expect(owners['_nuxt/both.css']).toEqual(['alpha', 'beta'])
  })

  it('a file nothing reaches stays shared', () => {
    const { owners } = assetOwners({ ...graph, refs: { ...graph.refs, '_nuxt/orphan.js': [] } })
    expect(owners['_nuxt/orphan.js']).toBeUndefined()
  })

  it('warns when the shared entry names a design\'s own file, and does not share it', () => {
    const { owners, warnings } = assetOwners({ ...graph, refs: { ...graph.refs, '_nuxt/entry.js': [...graph.refs['_nuxt/entry.js']!, '_nuxt/a.js'] } })
    expect(warnings).toEqual(['the shared file _nuxt/entry.js names _nuxt/a.js, which is a design\'s own'])
    expect(owners['_nuxt/a.js']).toEqual(['alpha'])
  })

  it('does not loop on chunks that name each other', () => {
    const { owners } = assetOwners({ sharedRoots: [], designRoots: { alpha: ['a.js'] }, refs: { 'a.js': ['b.js'], 'b.js': ['a.js'] } })
    expect(owners).toEqual({ 'a.js': ['alpha'], 'b.js': ['alpha'] })
  })
})

describe('assetAllowed', () => {
  const owners = { '_nuxt/a.js': ['alpha'], '_nuxt/both.js': ['alpha', 'beta'] }

  it('answers for the design\'s own files only', () => {
    expect(assetAllowed(owners, '/_nuxt/a.js', 'alpha')).toBe(true)
    expect(assetAllowed(owners, '/_nuxt/a.js', 'beta')).toBe(false)
    expect(assetAllowed(owners, '/_nuxt/both.js', 'beta')).toBe(true)
    expect(assetAllowed(owners, '/_nuxt/both.js', 'gamma')).toBe(false)
  })

  it('a site with no design (an unknown host) gets no design\'s file', () => {
    expect(assetAllowed(owners, '/_nuxt/a.js', '')).toBe(false)
  })

  it('shared files and other addresses are not touched', () => {
    expect(assetAllowed(owners, '/_nuxt/vue.js', 'beta')).toBe(true)
    expect(assetAllowed(owners, '/kontakt', 'beta')).toBe(true)
  })

  it('looks up what the static handler would: query, encoding, compressed copies, base', () => {
    expect(assetAllowed(owners, '/_nuxt/a.js?v=1', 'beta')).toBe(false)
    expect(assetAllowed(owners, '/_nuxt/%61.js', 'beta')).toBe(false)
    expect(assetAllowed(owners, '/_nuxt/a.js.br', 'beta')).toBe(false)
    expect(assetAllowed(owners, '/_nuxt/a.js.gz', 'beta')).toBe(false)
    expect(assetAllowed(owners, '/sub/_nuxt/a.js', 'beta', '/sub/')).toBe(false)
    expect(assetKey('/_nuxt/%zz')).toBeUndefined()
  })

  it('without a table (development) everything answers', () => {
    expect(assetAllowed(undefined, '/_nuxt/a.js', 'beta')).toBe(true)
  })
})

describe('scanRefs', () => {
  let dir: string
  beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'tz-assets-')) })
  afterAll(() => { rmSync(dir, { recursive: true, force: true }) })
  const put = (name: string, text: string) => { mkdirSync(dirname(join(dir, name)), { recursive: true }); writeFileSync(join(dir, name), text) }

  it('finds the files a chunk or stylesheet names', () => {
    put('_nuxt/a.js', 'import{t}from"./b.js";const m=["./c.css","./font.woff2"];x("/_nuxt/img.webp")')
    put('_nuxt/b.js', 'export const t=1')
    put('_nuxt/c.css', '@font-face{src:url(./font.woff2)}')
    put('_nuxt/font.woff2', 'binary')
    put('_nuxt/img.webp', 'binary')
    put('_nuxt/builds/latest.json', '{"id":"x"}')
    const files = listFiles(dir)
    expect(files).toContain('_nuxt/builds/latest.json')
    const refs = scanRefs(dir, files)
    expect(refs['_nuxt/a.js']!.sort()).toEqual(['_nuxt/b.js', '_nuxt/c.css', '_nuxt/font.woff2', '_nuxt/img.webp'])
    expect(refs['_nuxt/c.css']).toEqual(['_nuxt/font.woff2'])
    expect(refs['_nuxt/b.js']).toBeUndefined()
  })

  it('does not take a longer name for a shorter one', () => {
    put('_nuxt/x.js', 'import"./abc.js";')
    put('_nuxt/abc.js', '')
    put('_nuxt/bc.js', '')
    expect(scanRefs(dir)['_nuxt/x.js']).toEqual(['_nuxt/abc.js'])
  })

  it('merges tables', () => {
    expect(mergeRefs({ a: ['b'] }, { a: ['c', 'b'], d: ['a'] })).toEqual({ a: ['b', 'c'], d: ['a'] })
  })
})
