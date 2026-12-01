import { PLUGINS_ON_STATE } from '../../shared/plugin-sites'

/** The plugins the site has (the server's answer), or null where all of the build's are on. */
export function useCmsPluginsOn() {
  return useState<string[] | null>(PLUGINS_ON_STATE, () => null)
}
