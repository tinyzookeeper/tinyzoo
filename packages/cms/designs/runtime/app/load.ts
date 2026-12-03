// Loads the design of the page: its one chunk (see state.ts), once per app instance, before the
// router is made (the router's `routes()` and the designs plugin both wait for it) and registers
// what it brings: its layouts, its global and named route middleware, its plugins' hooks.
import { markRaw } from 'vue'
import { createError, defineNuxtRouteMiddleware, reloadNuxtApp, tryUseNuxtApp, type NuxtApp } from '#imports'
import { registerPluginHooks } from '#app/nuxt'
import layouts from '#build/layouts'
import { registry } from '#tz-enclosure/designs'
import { chunkLoader } from './chunk-once'
import { currentDesignId, rememberDesign, type EnclosureDesign } from './state'

interface Loading { _tzDesignLoad?: Promise<EnclosureDesign | null> }

// The browser draws one design for the page's whole life; the chunk is fetched once. A failed fetch
// is not kept (chunk-once.ts). The page is then loaded again, once (Nuxt's own guard against a loop,
// `reloadNuxtApp`): after a deploy the old chunk's file is gone, and the new page names the new one.
const browserChunk = chunkLoader<EnclosureDesign>(
  (url) => import(/* @vite-ignore */ url).then((m) => m.default as EnclosureDesign),
  (error) => {
    tryUseNuxtApp()?.callHook('app:chunkError', { error })
    reloadNuxtApp({ path: location.pathname + location.search })
  },
)
let browserDesign: EnclosureDesign | null = null

/** The design's own router options (`scrollBehavior`), which vue-router calls outside any app context: the browser's one design. */
export function designRouterOptions(): EnclosureDesign['routerOptions'] {
  return browserDesign?.routerOptions ?? null
}

async function fetchDesign(id: string): Promise<EnclosureDesign> {
  if (import.meta.client) {
    const url = document.documentElement.dataset.tzChunk
    if (url) return browserChunk(url)
  }
  // The server's bundle (and `nuxt dev`) holds every design: the registry is in no browser build.
  const load = registry[id]
  if (!load) throw createError({ statusCode: 500, statusMessage: `[tinyzoo] this build has no design "${id}"`, fatal: true })
  return load()
}

/** The page's design, loaded and registered (null: an address of the process itself, no site). */
export function loadDesign(nuxtApp: NuxtApp | null | undefined = tryUseNuxtApp()): Promise<EnclosureDesign | null> {
  const app = nuxtApp as (NuxtApp & Loading) | null | undefined
  const id = currentDesignId(app)
  if (!app || !id) return Promise.resolve(null)
  if (app._tzDesignLoad) return app._tzDesignLoad
  const load: Promise<EnclosureDesign | null> = app._tzDesignLoad = (async () => {
    const design = await fetchDesign(id)
    const rootApp = design.app ? markRaw((await design.app()).default) : null
    // Layouts are registered by `<id>--<name>`: on the server one process holds several designs.
    Object.assign(layouts, design.layouts)
    const own = new Set(design.layoutNames)
    // A page of the design that asks for `default` (or names none) gets its design's `default`;
    // layouts the design does not have (the admin's) stay as they are.
    const layoutMiddleware = defineNuxtRouteMiddleware((to) => {
      const want = to.meta.layout ?? 'default'
      if (typeof want === 'string' && own.has(want)) to.meta.layout = `${id}--${want}` as any
    })
    // The router plugin keeps these (`||=`), and reads them for every navigation.
    const mw = ((app as any)._middleware ||= { global: [], named: {} })
    mw.global.push(layoutMiddleware, ...design.middleware.global)
    Object.assign(mw.named, design.middleware.named)
    for (const p of design.plugins) if (typeof p.plugin === 'function' && applies(p.mode)) registerPluginHooks(app, p.plugin)
    if (import.meta.client) browserDesign = design
    rememberDesign(app, design, rootApp)
    return design
  })()
  // A failed load is forgotten, so the next ask (a navigation) tries again.
  load.catch(() => { if (app._tzDesignLoad === load) app._tzDesignLoad = undefined })
  return load
}

export function applies(mode: 'client' | 'server' | 'all' | undefined): boolean {
  return mode === 'client' ? import.meta.client : mode === 'server' ? import.meta.server : true
}
