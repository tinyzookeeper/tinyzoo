import { currentCmsSite } from './cmsSite'

/** Whether the plugin is in the current site's content model; false in work that belongs to no site. */
export function cmsPluginOn(plugin: string): boolean {
  if (!currentCmsSite()) return false
  try { return useCms().reg.plugins.some((p) => p.name === plugin) }
  catch { return false }
}

/** The names of the current site's plugins. */
export function cmsSitePluginNames(): string[] {
  return useCms().reg.plugins.map((p) => p.name)
}
