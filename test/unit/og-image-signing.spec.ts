import { readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cmsOgImageKey, CMS_OG_IMAGE_SECRET_PURPOSE } from '../../packages/cms/server/utils/cmsOgImageKey'

// Share images (nuxt-og-image) in a shared app: each site signs and checks its `/_og/d/…,s_<signature>.png`
// addresses with the key it had alone, made from its own secret (server/middleware/cms-0-og-image.ts).
// So an address a site made before it moved in (kept by a social network) still loads, and one site's
// address is refused on another. The app's own key would do neither.
//
// The parts nuxt-og-image and Nuxt own are read from the installed packages, not copied: the version the
// sites use (through `site`) and the one @nuxtjs/seo brings (through `playground`). An upgrade that moves
// the key elsewhere, or derives it differently, fails here before a shared app answers 403 again.

const ROOT = join(import.meta.dirname, '../..')
const OG_IMAGE_PACKAGES = {
  'nuxt-og-image (site)': realpathSync(join(ROOT, 'site/node_modules/nuxt-og-image')),
  'nuxt-og-image (@nuxtjs/seo)': join(realpathSync(join(ROOT, 'playground/node_modules/@nuxtjs/seo')), '../../nuxt-og-image'),
}

type UrlEncoding = { signEncodedParams: (encoded: string, secret: string) => string; verifyOgImageSignature: (encoded: string, signature: string, secret: string) => boolean }
const urlEncoding = (dir: string): Promise<UrlEncoding> => import(pathToFileURL(join(dir, 'dist/runtime/shared/urlEncoding.js')).href)

const SITE_A = 'secret-of-site-a-at-least-thirty-two-characters'
const SITE_B = 'secret-of-site-b-at-least-thirty-two-characters'
const APP = 'the-shared-apps-own-secret-of-thirty-two-chars'
// What a page's address carries before `,s_`: the component and its props, encoded.
const PARAMS = 'c_Hero,title_~SGVsbG8,subtitle_~V29ybGQ'

// Nuxt's own deriveSecret (nuxt/server), loaded from the installed file with its two imports (the
// runtime config a build provides, and the error helper) replaced: the config is the module's state.
const NUXT_SECRET = readFileSync(join(realpathSync(join(ROOT, 'packages/cms/node_modules/nuxt')), 'dist/server/secret.js'), 'utf8')
const NUXT_IMPORTS = /^import \{ createError \} from "\.\.\/app\/error\.js";\nimport \{ useRuntimeConfig \} from "nuxt\/internal\/server-runtime-config";\n/
const nuxtDeriveSecret: Promise<{ deriveSecret: (purpose: string) => Promise<string>; setAppSecret: (secret: string) => void }> = import(
  `data:text/javascript;base64,${Buffer.from(`let appSecret;\nexport const setAppSecret = (s) => { appSecret = s };\nconst useRuntimeConfig = () => ({ appSecret });\nconst createError = (e) => Object.assign(new Error(e.message), e);\n${NUXT_SECRET.replace(NUXT_IMPORTS, '')}`).toString('base64')}`
)

/** The key a site running alone signs with: Nuxt's own deriveSecret, given the site's NUXT_APP_SECRET. */
async function keyAlone(appSecret: string): Promise<string> {
  const { deriveSecret, setAppSecret } = await nuxtDeriveSecret
  setAppSecret(appSecret)
  return deriveSecret(CMS_OG_IMAGE_SECRET_PURPOSE)
}

it('Nuxt\'s deriveSecret is loaded with only its imports replaced', () => {
  expect(NUXT_SECRET).toMatch(NUXT_IMPORTS)
  expect(NUXT_SECRET).toContain('useRuntimeConfig().appSecret')
})

describe('the key is the one a site made alone', () => {
  it('equals Nuxt\'s deriveSecret for nuxt-og-image\'s purpose', async () => {
    expect(await cmsOgImageKey(SITE_A)).toBe(await keyAlone(SITE_A))
    expect(await cmsOgImageKey(SITE_B)).toBe(await keyAlone(SITE_B))
  })

  for (const [name, dir] of Object.entries(OG_IMAGE_PACKAGES)) {
    it(`${name} signs with a key of that purpose, read per request from event.context._ogImageSigningSecret`, async () => {
      const signing = readFileSync(join(dir, 'dist/runtime/server/signing-secret.js'), 'utf8')
      expect(signing).toContain(`OG_IMAGE_SECRET_PURPOSE = "${CMS_OG_IMAGE_SECRET_PURPOSE}"`)
      expect(signing).toContain('deriveSecret(OG_IMAGE_SECRET_PURPOSE)')
      // where the image route (checks) and the page's helpers (signs) take the key from
      expect(readFileSync(join(dir, 'dist/runtime/server/utils.js'), 'utf8')).toMatch(/context\._ogImageSigningSecret/)
      expect(readFileSync(join(dir, 'dist/runtime/app/utils.js'), 'utf8')).toMatch(/context\._ogImageSigningSecret/)
    })
  }
})

describe('cms-0-og-image middleware', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules() })

  /** The middleware as Nitro runs it, in a process of `mode`, for a request of the site whose secret is `secret`. */
  async function middleware(mode: 'multi' | 'single', secret: string | null) {
    vi.resetModules()
    vi.stubGlobal('defineEventHandler', (fn: unknown) => fn)
    vi.stubGlobal('cmsIsMultiTenant', () => mode === 'multi')
    vi.stubGlobal('currentCmsSite', () => (secret === null ? null : { id: 'site', secret }))
    vi.stubGlobal('cmsOgImageKey', cmsOgImageKey)
    // by path, like the other server files: it calls Nitro's auto-imports, which only the stubs above provide
    const { default: handler } = await import(/* @vite-ignore */ join(ROOT, 'packages/cms/server/middleware/cms-0-og-image.ts'))
    return handler as (event: { context: Record<string, unknown> }) => Promise<void>
  }
  /** nuxt-og-image's own middleware: it sets the key it made from the app's secret (signing-secret.js). */
  const ogImageMiddleware = async (event: { context: Record<string, unknown> }) => { event.context._ogImageSigningSecret = await keyAlone(APP) }

  it('a site\'s requests sign with the site\'s key, whichever middleware runs first', async () => {
    const run = await middleware('multi', SITE_A)
    const before = { context: {} as Record<string, unknown> }
    await run(before)
    await ogImageMiddleware(before)
    const after = { context: {} as Record<string, unknown> }
    await ogImageMiddleware(after)
    await run(after)
    const own = await cmsOgImageKey(SITE_A)
    expect(before.context._ogImageSigningSecret).toBe(own)
    expect(after.context._ogImageSigningSecret).toBe(own)
  })

  it('two sites get two keys', async () => {
    const a = { context: {} as Record<string, unknown> }
    await (await middleware('multi', SITE_A))(a)
    const b = { context: {} as Record<string, unknown> }
    await (await middleware('multi', SITE_B))(b)
    expect(a.context._ogImageSigningSecret).not.toBe(b.context._ogImageSigningSecret)
  })

  it('leaves single mode and requests without a site to nuxt-og-image', async () => {
    for (const [mode, secret] of [['single', SITE_A], ['multi', null]] as const) {
      const event = { context: {} as Record<string, unknown> }
      await (await middleware(mode, secret))(event)
      expect(event.context, `${mode} ${secret}`).not.toHaveProperty('_ogImageSigningSecret')
    }
  })

  for (const [name, dir] of Object.entries(OG_IMAGE_PACKAGES)) {
    it(`with ${name}: an address made alone loads, another site's and the app's are refused`, async () => {
      const { signEncodedParams, verifyOgImageSignature } = await urlEncoding(dir)
      const madeAlone = signEncodedParams(PARAMS, await keyAlone(SITE_A))
      const event = { context: {} as Record<string, unknown> }
      await (await middleware('multi', SITE_A))(event)
      await ogImageMiddleware(event)
      const key = event.context._ogImageSigningSecret as string
      expect(verifyOgImageSignature(PARAMS, madeAlone, key)).toBe(true)
      expect(verifyOgImageSignature(PARAMS, signEncodedParams(PARAMS, await keyAlone(SITE_B)), key)).toBe(false)
      expect(verifyOgImageSignature(PARAMS, signEncodedParams(PARAMS, await keyAlone(APP)), key)).toBe(false)
    })
  }
})
