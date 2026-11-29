import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { cmsIsAiFile, cmsMarkdownPath, cmsMarkdownRoute, cmsPathWithoutBase, cmsPrefersMarkdown } from '../../packages/cms/server/utils/cmsMarkdownCopies'

// When a page's own address answers with Markdown (server/middleware/cms-y-markdown.ts): only
// when the client names text/markdown. nuxt-ai-ready's own negotiation (@mdream/js) also counted
// text/plain, so axios' default Accept got the Markdown and link previews found no meta tags.
describe('cmsPrefersMarkdown', () => {
  it.each([
    ['text/markdown, text/html;q=0.9, */*;q=0.8', true],
    ['text/markdown', true],
    ['TEXT/Markdown; charset=utf-8', true],
    ['text/markdown, */*', true],
    ['*/*, text/markdown', true],
    ['text/markdown, text/html', true],
    ['text/markdown;q=0.9, text/*;q=0.8', true],
    ['text/html, text/markdown', false],
    ['text/plain, */*', false],
    ['application/json, text/plain, */*', false],
    ['text/plain', false],
    ['text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8', false],
    ['*/*', false],
    ['', false],
    ['text/markdown;q=0', false],
    ['text/markdown;q=0, */*', false],
    ['text/markdown;q=0.5, text/html', false],
    ['text/markdown;q=0.5, */*', false],
    ['application/xhtml+xml, text/markdown', false],
    ['text/markdown;q=abc', false],
  ])('%s → %s', (accept, markdown) => {
    expect(cmsPrefersMarkdown(accept)).toBe(markdown)
  })

  it('never sends a browser opening a page to the copy', () => {
    expect(cmsPrefersMarkdown('text/markdown', 'document')).toBe(false)
    expect(cmsPrefersMarkdown(undefined)).toBe(false)
    expect(cmsPrefersMarkdown(null)).toBe(false)
  })
})

describe('cmsMarkdownRoute', () => {
  it.each([
    ['/', 'page'],
    ['/kontakt', 'page'],
    ['/blog/jarni-soustredeni/', 'page'],
    ['/v1.2', 'page'],
    ['/kontakt.md', 'markdown'],
    ['/index.md', 'markdown'],
    ['/blog/index.md', 'markdown'],
    ['/admin.md', 'internal-markdown'],
    ['/admin/login.md', 'internal-markdown'],
    ['/admin/index.md', 'internal-markdown'],
    ['/Admin/Login.md', 'internal-markdown'],
    ['/admin', null],
    ['/admin/post/1', null],
    ['/api/content/post', null],
    ['/api/content/post.md', null],
    ['/_nuxt/app.js', null],
    ['/_og/d/a.png', null],
    ['/_tz/x.webp', null],
    ['/__nuxt_error', null],
    ['/.well-known/oauth-authorization-server', null],
    ['/robots.txt', null],
    ['/sitemap.xml', null],
    ['/logo.svg.md', null],
    ['/administrace', 'page'],
  ])('%s → %s', (path, route) => {
    expect(cmsMarkdownRoute(path)).toBe(route)
  })

  it('names the copy of a page', () => {
    expect(cmsMarkdownPath('/')).toBe('/index.md')
    expect(cmsMarkdownPath('/kontakt/')).toBe('/kontakt.md')
    expect(cmsMarkdownPath('/blog/a')).toBe('/blog/a.md')
  })

  it('reads the address without the app\'s base URL and the query', () => {
    expect(cmsPathWithoutBase('/web/kontakt?x=1', '/web/')).toBe('/kontakt')
    expect(cmsPathWithoutBase('/web', '/web/')).toBe('/')
    expect(cmsPathWithoutBase('/kontakt#a', '/')).toBe('/kontakt')
  })

  it('knows the files for AI tools', () => {
    for (const p of ['/llms.txt', '/llms-full.txt', '/llms/docs.txt', '/sitemap.md']) expect(cmsIsAiFile(p), p).toBe(true)
    for (const p of ['/llms', '/kontakt.md', '/robots.txt']) expect(cmsIsAiFile(p), p).toBe(false)
  })
})

describe('module: nuxt-ai-ready', () => {
  // Imported by path, as the other specs do: the module's types need Nuxt's server types.
  const deps = async (aiReady?: unknown) => {
    const mod = (await import(/* @vite-ignore */ join(import.meta.dirname, '../../packages/cms/module'))).default as any
    return mod.getModuleDependencies({ options: { aiReady, cms: {} } })
  }

  it('is installed with tinyzoo, with its own negotiation off', async () => {
    const ai = (await deps())['nuxt-ai-ready']
    expect(ai.overrides).toEqual({ contentNegotiation: false })
    expect(ai.defaults).toMatchObject({ llmsFullTxt: false, mcpServerCard: false })
  })

  it('stays off with `aiReady: false`: tinyzoo then passes it nothing', async () => {
    expect((await deps(false))['nuxt-ai-ready']).toBeUndefined()
    // `{ enabled: false }` is nuxt-ai-ready's own switch: the options reach it, it sets nothing up.
    expect((await deps({ enabled: false }))['nuxt-ai-ready']).toBeDefined()
  })
})
