import { PLUGINS_ON_STATE } from '../../shared/plugin-sites'

// Multi-model builds: the server knows the request's site and its plugins; the browser gets them in
// the page's payload. Runs first, so the generated wrappers of plugins that only some models have can ask.
export default defineNuxtPlugin({
  name: 'tinyzoo:site-plugins',
  enforce: 'pre',
  setup() {
    const on = useState<string[] | null>(PLUGINS_ON_STATE, () => null)
    if (import.meta.server) {
      const names = useRequestEvent()?.context.cmsPlugins
      if (Array.isArray(names)) on.value = names as string[]
    }
  },
})
