import { afterEach, describe, expect, it, vi } from 'vitest'
import { stripForwardedHost } from '../../packages/cms/shared/forwarded-headers'

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

// A client-sent X-Forwarded-Host must never reach code that trusts it (module caches keyed by origin).
describe('stripForwardedHost', () => {
  it('removes both headers when the proxy is not trusted, and says what was sent', () => {
    const headers: Record<string, unknown> = { host: 'a.example', 'x-forwarded-host': 'b.example, c.example', forwarded: 'host=b.example;proto=https', accept: '*/*' }
    expect(stripForwardedHost(headers, false)).toBe('b.example')
    expect(headers).toEqual({ host: 'a.example', accept: '*/*' })
  })
  it('keeps them when the deployment trusts its proxy', () => {
    const headers: Record<string, unknown> = { host: 'internal', 'x-forwarded-host': 'a.example' }
    expect(stripForwardedHost(headers, true)).toBe('a.example')
    expect(headers['x-forwarded-host']).toBe('a.example')
  })
  it('handles a missing header and an array value', () => {
    expect(stripForwardedHost({ host: 'a' }, false)).toBe('')
    const headers: Record<string, unknown> = { 'x-forwarded-host': ['b.example', 'c.example'] }
    expect(stripForwardedHost(headers, false)).toBe('b.example')
    expect(headers).toEqual({})
  })
  it('lets the host header decide afterwards (what a third-party cache then sees)', () => {
    const headers: Record<string, unknown> = { host: 'a.example', 'x-forwarded-host': 'b.example' }
    stripForwardedHost(headers, false)
    expect(String(headers['x-forwarded-host'] || headers.host)).toBe('a.example')
  })
})

// The plugin (server/plugins/cms-0-forwarded.ts) must strip before h3's own `onRequest` runs the
// `request` hooks: nuxt-site-config registers one of those and reads X-Forwarded-Host first.
describe('the forwarded-headers plugin', () => {
  const pluginPath = '../../packages/cms/server/plugins/cms-0-forwarded'

  async function run(flag: string | undefined) {
    vi.stubGlobal('defineNitroPlugin', (f: unknown) => f)
    if (flag === undefined) vi.stubEnv('NUXT_CMS_TENANCY_FORWARDED_HOST', '')
    else vi.stubEnv('NUXT_CMS_TENANCY_FORWARDED_HOST', flag)
    const plugin = ((await import(/* @vite-ignore */ `${pluginPath}?flag=${flag}`)) as { default: (app: any) => void }).default
    const hooks = new Map<string, ((event: any) => void)[]>()
    const seen: Record<string, unknown> = {}
    const app: any = {
      hooks: { hook: (name: string, fn: (event: any) => void) => { hooks.set(name, [...(hooks.get(name) ?? []), fn]) } },
      // h3's handler: its onRequest runs the `request` hooks, the route (a module's hook is one) reads the header before anything of ours.
      h3App: {
        handler: (event: any) => {
          for (const fn of hooks.get('request') ?? []) fn(event)
          seen.inner = event.node.req.headers['x-forwarded-host']
        },
      },
    }
    // A module's early `request` hook, registered before the plugin's own is looked at.
    app.hooks.hook('request', (event: any) => { seen.early = event.node.req.headers['x-forwarded-host'] })
    plugin(app)
    const event: any = { node: { req: { headers: { host: 'a.example', 'x-forwarded-host': 'b.example', forwarded: 'host=b.example' } } }, context: {} }
    app.h3App.handler(event)
    return { seen, event }
  }

  it('removes the headers before the request hooks run, and keeps what was said', async () => {
    const { seen, event } = await run(undefined)
    expect(seen.early).toBeUndefined()
    expect(seen.inner).toBeUndefined()
    expect(event.node.req.headers.forwarded).toBeUndefined()
    expect(event.context.cmsForwardedHost).toBe('b.example')
  })

  it('leaves them when the deployment trusts its proxy', async () => {
    const { seen } = await run('true')
    expect(seen.early).toBe('b.example')
  })
})
