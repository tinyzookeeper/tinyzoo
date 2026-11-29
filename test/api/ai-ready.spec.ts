import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import { anonymous, Client, doc, signIn, testDb, truncateAll } from '../helpers/api'
import { createAuthor, createPost } from '../helpers/fixtures'
import { startServer, type SpawnedServer } from '../helpers/server'
import { upgradeStatus } from '../helpers/sockets'
import { playgroundDir, repoRoot } from '../setup/database'

/**
 * Every page has a Markdown copy for AI tools (nuxt-ai-ready, installed with tinyzoo), /llms.txt
 * lists them, and the pages point to both. A page's own address answers with Markdown only to a
 * client that asks for `text/markdown` outright: axios' default Accept (`application/json,
 * text/plain, *\/*`), which link-preview tools send, gets the HTML with its meta tags.
 *
 * Three servers: the shared one (tinyzoo alone), the same build on a site that may not be indexed
 * (NUXT_SITE_INDEXABLE=false), and the playground built a second time with the Nuxt SEO bundle
 * (CMS_TEST_NUXT_SEO=1), which brings nuxt-ai-ready on its own, as on actweb.
 */
const db = testDb()
let admin: Client
let story: { slug: string }
let hidden: SpawnedServer
let seo: SpawnedServer
const seoBuild = join(repoRoot, 'node_modules/.cache/cms-test-nuxt-seo')
const seoEntry = join(seoBuild, 'output/server/index.mjs')

const BROWSER = 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8'
const AXIOS = 'application/json, text/plain, */*'
// The Accept table: what a page's own address answers with.
const MARKDOWN = ['text/markdown, text/html;q=0.9, */*;q=0.8', 'text/markdown', 'text/markdown, */*']
const HTML = ['text/html, text/markdown', 'text/plain, */*', AXIOS, 'text/plain', BROWSER, '*/*', '', 'text/markdown;q=0, */*', 'text/markdown;q=0.5, text/html']

const get = (origin: string, path: string, accept?: string, extra: Record<string, string> = {}) =>
  fetch(origin + path, { redirect: 'manual', headers: { ...(accept === undefined ? {} : { accept }), ...extra } })

beforeAll(async () => {
  admin = await signIn('admin')
  await truncateAll(db)
  const author = await createAuthor(admin)
  story = await createPost(admin, { author: author.id, status: 'published', title: 'Jarní soustředění', slug: 'jarni-soustredeni', body: doc('Tým jede na soustředění do Tábora.') })
  await createPost(admin, { author: author.id, title: 'Rozepsaný článek', slug: 'rozepsany' }) // a draft: in no list

  hidden = await startServer(inject('databaseUrl'), { NUXT_CMS_MIGRATIONS_ON_START: 'false', NUXT_SITE_INDEXABLE: 'false' })

  const built = spawnSync(process.execPath, [join(repoRoot, 'test/setup/build-playground.mjs'), playgroundDir, join(seoBuild, 'nuxt'), join(seoBuild, 'output')], {
    cwd: playgroundDir, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8',
    env: { ...process.env, NODE_ENV: 'production', CMS_TEST_NUXT_SEO: '1' },
  })
  if (built.status !== 0 || !existsSync(seoEntry)) throw new Error(`The build with @nuxtjs/seo failed:\n${built.stdout}\n${built.stderr}`)
  seo = await startServer(inject('databaseUrl'), { NUXT_CMS_MIGRATIONS_ON_START: 'false', CMS_TEST_NUXT_SEO: '1' }, seoEntry)
}, 400_000)

afterAll(async () => {
  await hidden?.stop()
  await seo?.stop()
  await db.end()
})

/** What every site gets, with or without @nuxtjs/seo. */
function behaves(name: string, origin: () => string) {
  describe(name, () => {
    const page = () => `/blog/${story.slug}`

    it.each(MARKDOWN)('sends a client that asks for Markdown (%s) to the page\'s copy', async (accept) => {
      for (const [path, md] of [['/kontakt', '/kontakt.md'], ['/', '/index.md'], [page(), `${page()}.md`]]) {
        const res = await get(origin(), path!, accept)
        expect(res.status, `${path} ${accept}`).toBe(307)
        expect(res.headers.get('location')).toBe(md)
        expect(res.headers.get('vary')).toMatch(/\bAccept\b/i)
        expect(res.headers.get('cache-control')).toMatch(/no-store/)
      }
    })

    it.each(HTML)('answers with the page itself for Accept "%s"', async (accept) => {
      const res = await get(origin(), page(), accept)
      expect(res.status).toBe(200)
      expect(res.headers.get('content-type')).toMatch(/^text\/html/)
      expect(res.headers.get('vary')).toMatch(/\bAccept\b/i)
      const html = await res.text()
      expect(html).toContain('Jarní soustředění')
    })

    it('gives a link-preview tool on axios the page with its meta tags (not the copy)', async () => {
      const res = await get(origin(), '/kontakt', AXIOS, { 'user-agent': 'axios/1.7.9' })
      expect(res.status).toBe(200)
      expect(await res.text()).toMatch(/<title>Kontakt/)
    })

    it('gives a browser opening the page the HTML, whatever it accepts', async () => {
      const res = await get(origin(), '/kontakt', 'text/markdown', { 'sec-fetch-dest': 'document' })
      expect(res.status).toBe(200)
      expect(res.headers.get('content-type')).toMatch(/^text\/html/)
    })

    it('points every page to its copy and to /llms.txt, once', async () => {
      const res = await get(origin(), '/kontakt', BROWSER)
      const link = res.headers.get('link') ?? ''
      expect(link).toContain(`<${origin()}/kontakt.md>; rel="alternate"; type="text/markdown"`)
      expect(link).toContain(`<${origin()}/llms.txt>; rel="describedby"`)
      expect(link.match(/type="text\/markdown"/g)).toHaveLength(1)
      const html = await res.text()
      expect(html.match(/<link[^>]*rel="alternate"[^>]*type="text\/markdown"[^>]*>/g)).toEqual([expect.stringContaining('href="/kontakt.md"')])
    })

    it('serves the copy at the .md address to anyone, made from what the page shows', async () => {
      for (const accept of [undefined, AXIOS, BROWSER]) {
        const res = await get(origin(), `${page()}.md`, accept)
        expect(res.status).toBe(200)
        expect(res.headers.get('content-type')).toMatch(/^text\/markdown/)
        expect(res.headers.get('vary')).toMatch(/\bAccept\b/i)
        const md = await res.text()
        expect(md).toContain('Jarní soustředění')
        expect(md).toContain('Tým jede na soustředění do Tábora.')
        expect(md).not.toMatch(/<script|<div/)
      }
      const contact = await (await get(origin(), '/kontakt.md')).text()
      expect(contact).toContain('Napište nám, ozveme se do dvou dnů.')
      expect((await get(origin(), '/index.md')).headers.get('content-type')).toMatch(/^text\/markdown/)
      // The copy points back to the page.
      expect((await get(origin(), '/kontakt.md')).headers.get('link')).toContain(`<${origin()}/kontakt>; rel="canonical"`)
    })

    it('makes no copy of the admin or the API, and does not point to one', async () => {
      for (const path of ['/admin.md', '/admin/login.md', '/admin/index.md', '/ADMIN/login.md', '/api/content/_sitemap.md', '/api/cms/_graph.md']) {
        const res = await get(origin(), path)
        // The admin's API asks for a sign-in first (401), whatever the address.
        expect(res.status, path).toBe(path.startsWith('/api/cms/') ? 401 : 404)
        expect(res.headers.get('content-type'), path).not.toMatch(/markdown/)
      }
      const login = await get(origin(), '/admin/login', 'text/markdown')
      expect(login.status).toBe(200)
      expect(login.headers.get('content-type')).toMatch(/^text\/html/)
      expect(login.headers.get('link') ?? '').not.toContain('text/markdown')
      expect(await login.text()).not.toMatch(/type="text\/markdown"/)
      // The API answers as it always has, Accept or not.
      const api = await get(origin(), '/api/content/_sitemap', 'text/markdown')
      expect(api.status).toBe(200)
      expect(api.headers.get('content-type')).toMatch(/json/)
    })

    it('lists the pages and the published entries with their copies in /llms.txt', async () => {
      const res = await get(origin(), '/llms.txt')
      expect(res.status).toBe(200)
      expect(res.headers.get('content-type')).toMatch(/^text\/plain/)
      const txt = await res.text()
      expect(txt).toContain(`${origin()}/blog/${story.slug}.md`)
      expect(txt).toContain(`${origin()}/kontakt.md`)
      expect(txt).not.toContain('rozepsany')
      expect(txt).not.toMatch(/\/admin/)
    })

    it('has no llms-full.txt nor sitemap.md (both need a database of nuxt-ai-ready\'s own)', async () => {
      expect((await get(origin(), '/llms-full.txt')).status).toBe(404)
      // Without it, /sitemap.md is the copy of a page that is not there.
      expect((await get(origin(), '/sitemap.md')).status).toBe(404)
      expect(await (await get(origin(), '/kontakt.md')).text()).not.toContain('sitemap.md')
    })

    it('keeps the admin out of robots.txt, once', async () => {
      const txt = await (await get(origin(), '/robots.txt')).text()
      expect(txt.match(/^Disallow: \/admin$/gm)).toHaveLength(1)
    })

    describe('what robots.txt tells AI robots (Settings → Search engines and AI)', () => {
      const as = (role: 'admin' | 'editor') => signIn(role).then((c) => Object.assign(new Client(origin()), { cookie: c.cookie }))
      const robotsTxt = async () => (await get(origin(), '/robots.txt')).text()
      /** The robots named in a group that keeps them out of the whole website. */
      const keptOut = (txt: string) => txt.split(/\n\s*\n/).filter((g) => /^Disallow: \/$/m.test(g)).flatMap((g) => [...g.matchAll(/^User-agent: (.+)$/gm)].map((m) => m[1]!.trim()))
      afterAll(async () => { await (await as('admin')).put('/api/cms/_robots', { choice: 'all' }) })

      it('lets every robot in until an administrator chooses, and offers the choice', async () => {
        const admin = await as('admin')
        const res = await admin.get('/api/cms/_robots')
        expect(res.status).toBe(200)
        expect(res.body).toMatchObject({ on: true, choice: 'all' })
        // robots' own lists: the training crawlers, and every AI robot (the assistants among them)
        expect(res.body.robots.training).toEqual(expect.arrayContaining(['GPTBot', 'ClaudeBot', 'CCBot']))
        expect(res.body.robots.training).not.toContain('ChatGPT-User')
        expect(res.body.robots.none).toEqual(expect.arrayContaining(['GPTBot', 'ChatGPT-User', 'Claude-User']))
        const txt = await robotsTxt()
        expect(keptOut(txt)).toEqual([])
        expect(txt).toMatch(/^Sitemap: .+\/sitemap\.xml$/m)
        expect((await admin.get('/api/cms/_menu')).body.settings).toContain('@robots')
      })

      it('keeps the training crawlers out, and the assistants and search engines in', async () => {
        const admin = await as('admin')
        expect((await admin.put('/api/cms/_robots', { choice: 'training' })).status).toBe(200)
        const txt = await robotsTxt()
        expect(keptOut(txt)).toEqual(expect.arrayContaining(['GPTBot', 'ClaudeBot', 'Google-Extended', 'CCBot']))
        for (const ok of ['ChatGPT-User', 'Claude-User', 'OAI-SearchBot', 'Googlebot', 'SeznamBot']) expect(keptOut(txt), ok).not.toContain(ok)
        expect(txt).toMatch(/^Content-Signal: ai-train=no, search=yes, ai-input=yes$/m)
        expect(txt.match(/^Disallow: \/admin$/gm)).toHaveLength(1)
        expect((await admin.get('/api/cms/_robots')).body.choice).toBe('training')
      })

      it('keeps every AI robot out, assistants too', async () => {
        const admin = await as('admin')
        expect((await admin.put('/api/cms/_robots', { choice: 'none' })).status).toBe(200)
        const txt = await robotsTxt()
        expect(keptOut(txt)).toEqual(expect.arrayContaining(['GPTBot', 'ChatGPT-User', 'Claude-User', 'PerplexityBot']))
        expect(keptOut(txt)).not.toContain('Googlebot')
        expect(txt).toMatch(/^Content-Signal: ai-train=no, search=yes, ai-input=no$/m)
      })

      it('goes back to everyone', async () => {
        const admin = await as('admin')
        expect((await admin.put('/api/cms/_robots', { choice: 'all' })).status).toBe(200)
        expect(keptOut(await robotsTxt())).toEqual([])
      })

      it('is for administrators only, and takes only the three choices', async () => {
        const editor = await as('editor')
        expect((await editor.get('/api/cms/_robots')).status).toBe(403)
        expect((await editor.put('/api/cms/_robots', { choice: 'none' })).status).toBe(403)
        expect((await editor.get('/api/cms/_menu')).body.settings).not.toContain('@robots')
        expect((await (await as('admin')).put('/api/cms/_robots', { choice: 'some' })).status).toBe(422)
        expect((await anonymous().get('/api/cms/_robots')).status).toBe(401)
      })
    })

    it('keeps the admin\'s sockets working: a stranger is still refused', async () => {
      // nuxt-ai-ready's /llms.txt is a lazy middleware, which h3 1 took for every socket's handler:
      // the upgrade was accepted with no hooks (101), so the sign-in check never ran and nothing answered.
      for (const path of ['/api/cms/_live', '/api/cms/_collab/socket']) {
        expect(await upgradeStatus(origin(), path, { origin: origin() }), path).toBe(401)
      }
    })

    it('lets an indexable site\'s copies be indexed', async () => {
      for (const path of ['/kontakt.md', '/llms.txt']) {
        expect((await get(origin(), path)).headers.get('x-robots-tag') ?? '', path).not.toMatch(/noindex/)
      }
    })
  })
}

behaves('tinyzoo alone', () => anonymous().baseURL)
behaves('with @nuxtjs/seo', () => seo.baseURL)

describe('a site that may not be indexed (NUXT_SITE_INDEXABLE=false)', () => {
  it('says noindex on its pages, their copies and /llms.txt', async () => {
    for (const path of ['/kontakt', '/kontakt.md', '/index.md', `/blog/${story.slug}.md`, '/llms.txt']) {
      const res = await get(hidden.baseURL, path)
      expect(res.status, path).toBe(200)
      expect(res.headers.get('x-robots-tag'), path).toMatch(/noindex/)
    }
  })
})
