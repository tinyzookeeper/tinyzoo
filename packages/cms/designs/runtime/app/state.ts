// The design the page is drawn in (tinyzoo's designs module, experimental). On the server it is
// the request's site's design (its content model, put on the request by server/plugin.ts); the
// browser reads it from the page (`<html data-tz-design>`, written by the server). It never comes
// from the request itself (no query, cookie or header).
//
// A design's whole client part (its routes, layouts, plugins, route middleware, components, app.vue,
// error.vue, app.config, head) is ONE chunk the shared entry knows nothing about: the server puts
// the address of the request's design's chunk in the page (`<html data-tz-chunk>`), and app/load.ts
// imports it before the router is made. See docs/enclosures-plan.md, 10.2 ("what is hidden").
import type { Component } from 'vue'
import { tryUseNuxtApp, type NuxtApp } from '#app'

export interface EnclosureDesign {
  id: string
  /** What the design's global components are registered with in front: `Alpha` → `<AlphaBlockHero>`. */
  prefix: string
  appConfig: Record<string, unknown>
  head: Record<string, any>
  /** The addresses of its stylesheets, linked on every page of the design. */
  css: string[]
  /** The addresses of the stylesheets it links itself, by name (the template kit: one per look). */
  stylesheets: Record<string, string>
  app: (() => Promise<{ default: Component }>) | null
  error: (() => Promise<{ default: Component }>) | null
  /** Its blocks and other global components, by name with the design's prefix in front. */
  components: Record<string, Component>
  /** Its layouts, registered as `<id>--<name>`, and their plain names. */
  layouts: Record<string, Component>
  layoutNames: string[]
  /** Its routes, as the site's own build has them (names and paths without the design's prefix). */
  routes: any[]
  /** Its app/router.options.ts, when it has one. */
  routerOptions: { routes?: (routes: any[]) => any[] | undefined; scrollBehavior?: (...args: any[]) => any } | null
  /** Its app plugins, run in the slot their `enforce` names. */
  plugins: { plugin: any; mode: 'client' | 'server' | 'all'; enforce?: string }[]
  /** Its route middleware: the global ones in order, the named ones by name. */
  middleware: { global: any[]; named: Record<string, any> }
}

interface WithDesign { _tzDesignId?: string; _tzDesign?: EnclosureDesign | null; _tzDesignApp?: Component | null }

let browserDesign: string | undefined

/** The id of the design the page is drawn in, or '' (an address of the process itself, no site). */
export function currentDesignId(nuxtApp: NuxtApp | null | undefined = tryUseNuxtApp()): string {
  if (import.meta.client) {
    browserDesign ??= document.documentElement.dataset.tzDesign || ''
    return browserDesign
  }
  const app = nuxtApp as (NuxtApp & WithDesign) | null | undefined
  if (!app) return ''
  if (app._tzDesignId === undefined) app._tzDesignId = String(app.ssrContext?.event?.context?.siteDesign ?? '')
  return app._tzDesignId
}

/** The design the page is drawn in, once app/plugin.ts has loaded it. */
export function currentDesign(nuxtApp: NuxtApp | null | undefined = tryUseNuxtApp()): EnclosureDesign | null {
  return ((nuxtApp as (NuxtApp & WithDesign) | null | undefined)?._tzDesign) ?? null
}

/** The design's own app.vue, loaded before anything is drawn (null: the plain layout and page). */
export function currentDesignApp(nuxtApp: NuxtApp | null | undefined = tryUseNuxtApp()): Component | null {
  return ((nuxtApp as (NuxtApp & WithDesign) | null | undefined)?._tzDesignApp) ?? null
}

export function rememberDesign(nuxtApp: NuxtApp, design: EnclosureDesign | null, app: Component | null): void {
  const a = nuxtApp as NuxtApp & WithDesign
  a._tzDesign = design
  a._tzDesignApp = app
}

/**
 * Whether the page is drawn by an enclosure (tinyzoo's designs module): one process that draws
 * several designs. A design's code that keeps something for the whole process must not then (on
 * the server, another request may be of another design). Outside an enclosure: false.
 */
export function inEnclosure(nuxtApp: NuxtApp | null | undefined = tryUseNuxtApp()): boolean {
  if (import.meta.client) return document.documentElement.dataset.tzDesign !== undefined
  return (nuxtApp as (NuxtApp & WithDesign) | null | undefined)?._tzDesignId !== undefined
}

/** The addresses of the stylesheets the page's design links itself, by name ({} outside an enclosure). */
export function designStylesheets(nuxtApp: NuxtApp | null | undefined = tryUseNuxtApp()): Record<string, string> {
  return currentDesign(nuxtApp)?.stylesheets ?? {}
}
