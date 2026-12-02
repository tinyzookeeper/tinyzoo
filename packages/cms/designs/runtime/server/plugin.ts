// The server's half of tinyzoo's designs module (experimental): each request knows its design,
// and reads its site's settings and its design's app.config; the site config of nuxt-site-config
// gets the design's `site` values (its name, description, language), below the site's address.
import { cmsSetModelAppConfig, defineNitroPlugin, useAppConfig, useRuntimeConfig, currentCmsSite } from '#imports'
import type { H3Event } from 'h3'
import type { NitroApp } from 'nitropack/types'
import { designs } from '#tz-enclosure/server'
import { designOver, replaceInPlace } from '../merge'
import { siteRuntimeConfig } from './config'
import { enclosureDesignOf } from './state'

export default defineNitroPlugin((nitroApp: NitroApp) => {
  // tinyzoo's own server code (the admin's name and logo in e-mails) reads the site's design's app.config.
  for (const [id, d] of Object.entries(designs)) cmsSetModelAppConfig(id, d.appConfig)
  nitroApp.hooks.hook('request', (event: H3Event) => {
    const id = enclosureDesignOf(event)
    const site = currentCmsSite()
    if (!id || !site) return
    const config = useRuntimeConfig(event) as Record<string, any>
    const mine = siteRuntimeConfig(config, site as any)
    config.public = mine.public
    const app = useAppConfig(event) as Record<string, any>
    replaceInPlace(app, designOver(designs[id]!.appConfig, app))
  })
  nitroApp.hooks.hook('site-config:init' as any, ({ event, siteConfig }: { event: any; siteConfig: { push: (c: Record<string, unknown>) => void } }) => {
    const id = enclosureDesignOf(event)
    const own = id ? designs[id]!.site : null
    // Below tinyzoo's own entry (the site's address, -3.5) and the environment's.
    if (own && Object.keys(own).length) siteConfig.push({ _context: `tinyzoo:design:${id}`, _priority: -4, ...own })
  })
  // robots.txt: the build holds one merged `robots.disallow` (every design's rules together, and
  // tinyzoo's /admin); a request's group keeps /admin and the rules of its own design only.
  nitroApp.hooks.hook('robots:config' as any, (ctx: { event?: any; groups: { disallow?: string[] | string }[] }) => {
    const id = enclosureDesignOf(ctx.event)
    if (!id) return
    const mine = designs[id]!.robotsDisallow
    const others = new Set(Object.values(designs).flatMap((d) => d.robotsDisallow).filter((r) => !mine.includes(r) && r !== '/admin'))
    for (const g of ctx.groups) {
      if (g.disallow === undefined) continue
      const list = (Array.isArray(g.disallow) ? g.disallow : [g.disallow]).filter((r) => !others.has(r))
      g.disallow = [...new Set([...mine.filter((r) => !list.includes(r)), ...list])]
    }
  })
  // The sitemap: a site built alone has its own static pages in it (@nuxtjs/sitemap's `nuxt:pages`); the
  // enclosure's page list holds none of the designs' routes, so a request's sitemap gets its design's, and never another's.
  nitroApp.hooks.hook('sitemap:input' as any, (ctx: { event?: any; urls: (string | { loc: string })[] }) => {
    const id = enclosureDesignOf(ctx.event)
    if (!id) return
    const have = new Set(ctx.urls.map((u) => (typeof u === 'string' ? u : u.loc)))
    for (const loc of designs[id]!.sitemapPaths) if (!have.has(loc)) ctx.urls.push({ loc })
  })
  // The page names its design's one chunk (the browser loads it before the router is made, app/load.ts)
  // and preloads it with what it imports; no other design's address is in the page.
  //
  // The design's stylesheets are linked right after the app's own (Nuxt's links of the entry's styles),
  // before the components' styles: where a site's own build has its main stylesheet (in the entry's), so
  // the cascade is the one it has alone (cascade layers come in the same order, and a component's own
  // style still comes after them). Only the server links them: the browser keeps them for the page's
  // whole life (its design never changes), and a second link would put them later in the cascade.
  nitroApp.hooks.hook('render:html' as any, (html: { htmlAttrs: string[]; head: string[] }, { event }: { event: any }) => {
    const id = enclosureDesignOf(event)
    const design = id ? designs[id] : undefined
    if (!design) return
    const app = (useRuntimeConfig(event).app ?? {}) as { baseURL?: string; cdnURL?: string; buildAssetsDir?: string }
    const url = (file: string) => (file.startsWith('/') ? file : `${String(app.cdnURL || app.baseURL || '/').replace(/\/+$/, '')}/${String(app.buildAssetsDir || '/_nuxt/').replace(/^\/+|\/+$/g, '')}/${file}`)
    if (design.css.length) insertStylesheets(html.head, design.css.map((f) => `<link rel="stylesheet" href="${url(f)}" crossorigin>`).join(''))
    const chunk = design.chunk
    if (!chunk) return
    html.htmlAttrs.push(`data-tz-chunk="${url(chunk.file)}"`)
    html.head.push(...[chunk.file, ...chunk.preload].map((f) => `<link rel="modulepreload" as="script" crossorigin href="${url(f)}">`))
  })
  // The page's colour-mode script (@nuxtjs/color-mode, which Nuxt UI brings) falls back to the build's
  // default mode when the visitor has chosen none: a design with a default of its own gets it there.
  nitroApp.hooks.hook('render:response' as any, (response: { body?: unknown }, { event }: { event: any }) => {
    const id = enclosureDesignOf(event)
    const preference = id ? designs[id]!.colorMode?.preference : undefined
    if (!preference || !/^[a-z-]+$/.test(preference) || typeof response.body !== 'string') return
    response.body = response.body.replace(/(getStorageValue\("[a-zA-Z]+","[^"]+"\)\|\|")([a-z-]+)(")/, `$1${preference}$3`)
  })
})

/** Put `links` after the last of the first run of Nuxt's stylesheet links (they carry `crossorigin`), else before the first style of the head. */
export function insertStylesheets(head: string[], links: string): void {
  const nuxtLinks = /(?:<link rel="stylesheet" href="[^"]*" crossorigin>)+/
  for (let i = 0; i < head.length; i++) {
    const m = nuxtLinks.exec(head[i]!)
    if (!m) continue
    head[i] = head[i]!.slice(0, m.index + m[0].length) + links + head[i]!.slice(m.index + m[0].length)
    return
  }
  for (let i = 0; i < head.length; i++) {
    const at = head[i]!.search(/<style\b|<link rel="stylesheet"/)
    if (at < 0) continue
    head[i] = head[i]!.slice(0, at) + links + head[i]!.slice(at)
    return
  }
  head.unshift(links)
}
