// The design the page is drawn in (tinyzoo's designs module, experimental). On the server it is
// the request's site's design (its content model, put on the request by server/plugin.ts); the
// browser reads it from the page (`<html data-tz-design>`, written by the server). It never comes
// from the request itself (no query, cookie or header).
import type { Component } from 'vue'
import { tryUseNuxtApp, type NuxtApp } from '#app'

export interface EnclosureDesign {
  id: string
  /** What the design's global components are registered with in front: `Alpha` → `<AlphaBlockHero>`. */
  prefix: string
  appConfig: Record<string, unknown>
  head: Record<string, any>
  /** The addresses of its stylesheets. */
  css: string[]
  app: (() => Promise<{ default: Component }>) | null
  error: (() => Promise<{ default: Component }>) | null
  /** Its blocks and other global components, by name with the design's prefix in front. */
  components: Record<string, Component>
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
