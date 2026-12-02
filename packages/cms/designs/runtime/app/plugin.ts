// The design the page is drawn in, loaded before anything is drawn: its app.config laid over the
// shared one, its head (language, icons, meta) and its app.vue. (Its stylesheets are linked by the
// server, right after the app's own: server/plugin.ts.) The design's
// global components are found with its id in front (<CmsBlocks> asks for it). The design's own
// chunk is fetched by app/load.ts (the router waits for it too).
import { defineNuxtPlugin, useAppConfig, useHead } from '#imports'
import { designOver, replaceInPlace } from '../merge'
import { loadDesign } from './load'
import { designModulesOn } from './modules'
import { currentDesignId, rememberDesign } from './state'

export default defineNuxtPlugin({
  name: 'tinyzoo:designs',
  enforce: 'pre',
  async setup(nuxtApp) {
    const id = currentDesignId(nuxtApp)
    // The page says which of the modules only some designs list are on (runtime/app/modules.ts).
    if (import.meta.server) designModulesOn(nuxtApp)
    const design = await loadDesign(nuxtApp)
    if (!id || !design) {
      rememberDesign(nuxtApp, null, null)
      return
    }
    const appConfig = useAppConfig() as Record<string, any>
    replaceInPlace(appConfig, designOver(design.appConfig, appConfig))
    nuxtApp.vueApp.provide('tinyzoo:blocks-design', design.prefix)
    for (const [name, component] of Object.entries(design.components)) nuxtApp.vueApp.component(name, component)
    useHead({
      ...design.head,
      htmlAttrs: { ...(design.head.htmlAttrs ?? {}), 'data-tz-design': id },
    })
  },
})
