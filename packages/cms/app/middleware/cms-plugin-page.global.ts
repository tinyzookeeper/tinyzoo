import { pluginIsOn } from '../../shared/plugin-sites'

// A page of a plugin that the site's content model lacks answers like a page that is not there.
export default defineNuxtRouteMiddleware((to) => {
  const plugin = to.meta.cmsPlugin
  if (typeof plugin !== 'string') return
  if (!pluginIsOn(useCmsPluginsOn().value, plugin)) throw createError({ statusCode: 404, statusMessage: 'Page not found', fatal: true })
})
