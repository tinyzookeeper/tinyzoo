import { pluginApiBase, pluginRouteAccess } from 'tinyzoo'

// Plugin routes (/api/cms/_p/<plugin>/…) are closed unless the plugin says otherwise:
// a signed-in person by default, an administrator or anyone when the handler declares
// `access: 'admin'` / `'public'`. Checked here, before the handler runs, so a plugin
// cannot forget it. Runs after cms-session (which says who is signed in): Nitro orders middleware by file name, hence the "z".
// Plugin routes on the content API (`contentPath`) are open, like the content API itself.
export default defineEventHandler((event) => {
  const path = event.path || ''
  if (!path.startsWith('/api/cms/_p/')) return
  const { plugins } = useCms().reg
  // A build with several models registers the routes of every model's plugins: on a site whose model
  // lacks the plugin the handler answers 404 itself, so this must not turn it into a 401 first.
  if (cmsModelNames().length > 1) {
    const clean = path.split('?')[0]!
    const namespace = /^\/api\/cms\/_p\/([^/]+)/.exec(clean)?.[1]
    if (namespace && !plugins.some((p) => clean === pluginApiBase(p.name) || clean.startsWith(`${pluginApiBase(p.name)}/`))) return
  }
  const access = pluginRouteAccess(plugins, event.method, path)
  if (access === 'public' || access === null) return
  const user = requireCmsUser(event)
  if (access === 'admin' && !roleOf(user)?.manage) throw createError({ statusCode: 403, statusMessage: 'Administrators only' })
})
