import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
import { assetAllowed, assetKey, assetKeys, assetOwners, leakProblems, listFiles, mergeRefs, scanRefs } from '../../packages/cms/designs/assets'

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

describe('leakProblems', () => {
  const graph = {
    sharedRoots: ['_nuxt/entry.js'],
    designRoots: { alpha: ['_nuxt/a.js'] },
    refs: { '_nuxt/entry.js': ['_nuxt/a.js'] },
  }
  it('a shared file the build\'s own manifest says names a design\'s file stops the build, naming both', () => {
    const { errors, warnings } = leakProblems(graph, graph.refs)
    expect(errors).toEqual(['the shared file _nuxt/entry.js names _nuxt/a.js, which is a design\'s own'])
    expect(warnings).toEqual([])
  })
  it('a name only found in a shared file\'s text stays a warning (the scan can match a file of that name by chance)', () => {
    const { errors, warnings } = leakProblems({ ...graph, refs: {} }, graph.refs)
    expect(errors).toEqual([])
    expect(warnings).toEqual(['the shared file _nuxt/entry.js names _nuxt/a.js, which is a design\'s own'])
  })
  it('is quiet when nothing leaks', () => {
    expect(leakProblems({ ...graph, refs: {} }, {})).toEqual({ errors: [], warnings: [] })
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
    // A bad escape is read as Nitro reads it (left as it is), never refused for it.
    expect(assetKey('/_nuxt/%zz')).toBe('_nuxt/%zz')
  })

  // ufo is the cms package's dependency, the root has none of its own.
  const { decodePath, parseURL, withLeadingSlash, withoutTrailingSlash } = createRequire(new URL('../../packages/cms/package.json', import.meta.url))('ufo') as { decodePath: (s: string) => string, parseURL: (s: string) => { pathname: string }, withLeadingSlash: (s: string) => string, withoutTrailingSlash: (s: string) => string }
  // The id Nitro's static handler looks up (nitropack/dist/runtime/internal/static.mjs), the same ufo calls.
  const nitroId = (path: string) => decodePath(withLeadingSlash(withoutTrailingSlash(parseURL(path).pathname)))

  it('reads a path as Nitro\'s static handler does: trailing slash, host forms, escapes', () => {
    for (const path of ['/_nuxt/a.js/', '//evil/_nuxt/a.js', 'http://x/_nuxt/a.js', '/_nuxt/%61.js', '/_nuxt/a.js?x=1/', '/_nuxt/a.js#f']) {
      expect(nitroId(path), path).toBe('/_nuxt/a.js')
      expect(assetKey(path), path).toBe('_nuxt/a.js')
      expect(assetAllowed(owners, path, 'beta'), path).toBe(false)
      expect(assetAllowed(owners, path, 'alpha'), path).toBe(true)
    }
    expect(assetAllowed(owners, '/_nuxt/vue.js/', 'beta')).toBe(true)
    expect(assetAllowed(owners, 'http://x/_nuxt/vue.js?v=2', 'beta')).toBe(true)
  })

  it('an encoded slash is not a file of the build (Nitro leaves it encoded), so nothing owned is reached', () => {
    expect(nitroId('/_nuxt/a.js%2F')).toBe('/_nuxt/a.js%2F')
    expect(assetKey('/_nuxt/a.js%2F')).toBe('_nuxt/a.js%2F')
  })

  it('checks the index.html and compressed candidates Nitro tries too', () => {
    expect(assetKeys('/_nuxt/a.js.br')).toContain('_nuxt/a.js')
    const dirOwners = { '_nuxt/page/index.html': ['alpha'] }
    expect(assetAllowed(dirOwners, '/_nuxt/page', 'beta')).toBe(false)
    expect(assetAllowed(dirOwners, '/_nuxt/page/', 'beta')).toBe(false)
    expect(assetAllowed(dirOwners, '/_nuxt/page', 'alpha')).toBe(true)
  })

  it('without a table (development) everything answers', () => {
    expect(assetAllowed(undefined, '/_nuxt/a.js', 'beta')).toBe(true)
  })

  it('a built server whose table is missing answers 404 for the build\'s files, and only for those', () => {
    expect(assetAllowed(undefined, '/_nuxt/a.js', 'alpha', '/', '_nuxt')).toBe(false)
    expect(assetAllowed(undefined, '/_nuxt/vue.js/', 'alpha', '/', '/_nuxt/')).toBe(false)
    expect(assetAllowed(undefined, 'http://x/_nuxt/a.js', 'alpha', '/', '_nuxt')).toBe(false)
    expect(assetAllowed(undefined, '/sub/_nuxt/a.js', 'alpha', '/sub/', '_nuxt')).toBe(false)
    expect(assetAllowed(undefined, '/kontakt', 'alpha', '/', '_nuxt')).toBe(true)
    expect(assetAllowed(undefined, '/favicon.ico', 'alpha', '/', '_nuxt')).toBe(true)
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
