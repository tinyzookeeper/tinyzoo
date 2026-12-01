import { defineNuxtPlugin } from '#imports'
import { runDesignPlugins } from './design-plugins'

// The design's app plugins that run with the others.
export default defineNuxtPlugin({
  name: 'tinyzoo:design-plugins-main',
  setup: (nuxtApp) => runDesignPlugins(nuxtApp, 'main'),
})
