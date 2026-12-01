// A design as the website uses it at run time: one template's words, looks and look parts. Each
// template makes its own in app/plugins/design.ts (`defineTemplateDesign`), and `useDesign()` gives
// it to the kit's pages, layout and components. The same plugin works in the template's own build
// and in an enclosure (tinyzoo's designs module), where it is part of the template's own chunk and
// runs on that template's sites only.
import { defineAsyncComponent, type Component } from 'vue'
import { defineNuxtPlugin, useRequestEvent, useState } from '#imports'
import type { LookDef, Looks } from '../../looks'
import { rememberDesign } from '../composables/useDesign'
import type { EntryPage } from './blocks'
import type { KitWords } from './kitWords'

type Loader = () => Promise<{ default: Component } | Component>

export interface DesignDef {
  /** The template's id, which is also the name of its content model: `photographer`. */
  id: string
  /** The template's app/utils/site.ts. */
  site: { DEFAULT_LANGUAGE: string; ENTRY_PAGES: EntryPage[]; wordsOf: (code: string) => KitWords }
  looks: Looks<LookDef>
  /**
   * Every part of every look (`import.meta.glob` of app/components/<look>/*.vue), each loaded on its
   * own, only when a page of its look needs it.
   */
  parts: Record<string, Loader>
  /** The template's own LookEntry (`import.meta.glob` of app/components/LookEntry.vue), when it has one. */
  entry?: Record<string, Loader>
}

/** `../components/atelier/Hero.vue` → `atelier/Hero`. */
const partKey = (file: string) => file.replace(/^.*components\//, '').replace(/\.vue$/, '')

export function defineDesign(def: DesignDef) {
  const parts = Object.fromEntries(Object.entries(def.parts).map(([file, load]) => [partKey(file), load]))
  const entry = Object.values(def.entry ?? {})[0]
  const loaded = new Map<string, Component>()
  const pending = new Map<string, Promise<Component | null>>()
  return {
    id: def.id,
    site: def.site,
    looks: def.looks,
    /** The design's own LookEntry, or null for the kit's. */
    entry: entry ? defineAsyncComponent(entry as () => Promise<Component>) : null,
    /**
     * A part of a look, loaded once per process (the server) or page (the browser); null when
     * the look has no such part. Component definitions hold no request's state, so the server
     * keeps them for every request.
     */
    loadPart(look: string, part: string): Promise<Component | null> {
      const key = `${look}/${part}`
      const have = loaded.get(key)
      if (have) return Promise.resolve(have)
      const load = parts[key]
      if (!load) return Promise.resolve(null)
      let promise = pending.get(key)
      if (!promise) {
        promise = load().then((m) => {
          const component = ((m as { default?: Component }).default ?? m) as Component
          loaded.set(key, component)
          return component
        })
        // A failed load (a lost connection in the browser) is tried again next time.
        promise.catch(() => pending.delete(key))
        pending.set(key, promise)
      }
      return promise
    },
  }
}

export type Design = ReturnType<typeof defineDesign>

/**
 * A template's app/plugins/design.ts: the design the site is drawn in, known before anything is
 * drawn. Beside it, the page prefixes of the site's own types (server/middleware/design.ts puts them
 * on the request), so the app knows without another request that such an address is an entry of
 * one of them (useSitePage).
 */
export function defineTemplateDesign(def: DesignDef) {
  const design = defineDesign(def)
  return defineNuxtPlugin({
    name: 'tinyzoo:design',
    enforce: 'pre',
    setup(nuxtApp) {
      useState<{ prefix: string; type: string }[]>('tz:custom-pages', () => {
        const pages = import.meta.server ? useRequestEvent()?.context.siteCustomPages : null
        return Array.isArray(pages) ? pages : []
      })
      rememberDesign(design, nuxtApp)
      return { provide: { design: design as Design | null } }
    },
  })
}
