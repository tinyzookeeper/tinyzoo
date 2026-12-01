// The design the page is drawn in, loaded before anything is drawn: its app.config laid over the
// shared one, its head (language, icons, meta), its stylesheets, and its app.vue. The design's
// global components are found with its id in front (<CmsBlocks> asks for it). The design's own
// chunk is fetched by app/load.ts (the router waits for it too).
import { defineNuxtPlugin, useAppConfig, useHead } from '#imports'
import { designOver, replaceInPlace } from '../merge'
import { loadDesign } from './load'
import { currentDesignId, rememberDesign } from './state'

export default defineNuxtPlugin({
  name: 'tinyzoo:designs',
  enforce: 'pre',
  async setup(nuxtApp) {
    const id = currentDesignId(nuxtApp)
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
      link: [...(design.head.link ?? []), ...design.css.map((href, i) => ({ key: `tz-design-css-${i}`, rel: 'stylesheet', href }))],
    })
  },
})
