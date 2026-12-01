// The design the page is drawn in, loaded before anything is drawn: its app.config laid over the
// shared one, its head (language, icons, meta), its stylesheets, and its app.vue. The design's
// global components are found with its id in front (<CmsBlocks> asks for it).
import { markRaw } from 'vue'
import { createError, defineNuxtPlugin, useAppConfig, useHead } from '#imports'
import { designs } from '#tz-enclosure/designs'
import { designOver, replaceInPlace } from '../merge'
import { currentDesignId, rememberDesign } from './state'

export default defineNuxtPlugin({
  name: 'tinyzoo:designs',
  enforce: 'pre',
  async setup(nuxtApp) {
    const id = currentDesignId(nuxtApp)
    if (!id) {
      rememberDesign(nuxtApp, null, null)
      return
    }
    const load = designs[id]
    if (!load) throw createError({ statusCode: 500, statusMessage: `[tinyzoo] this build has no design "${id}"`, fatal: true })
    const design = await load()
    const app = design.app ? markRaw((await design.app()).default) : null
    rememberDesign(nuxtApp, design, app)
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
