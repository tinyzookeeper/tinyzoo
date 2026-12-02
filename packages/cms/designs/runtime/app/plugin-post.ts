import { defineNuxtPlugin } from '#imports'
import { runDesignPlugins } from './design-plugins'

// The design's app plugins that ask to run last (`enforce: 'post'`).
export default defineNuxtPlugin({
  name: 'tinyzoo:design-plugins-post',
  enforce: 'post',
  setup: (nuxtApp) => runDesignPlugins(nuxtApp, 'post'),
})
