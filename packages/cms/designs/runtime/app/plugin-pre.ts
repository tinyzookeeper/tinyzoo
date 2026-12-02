import { defineNuxtPlugin } from '#imports'
import { runDesignPlugins } from './design-plugins'

// The design's app plugins that ask to run first (`enforce: 'pre'`).
export default defineNuxtPlugin({
  name: 'tinyzoo:design-plugins-pre',
  enforce: 'pre',
  setup: (nuxtApp) => runDesignPlugins(nuxtApp, 'pre'),
})
