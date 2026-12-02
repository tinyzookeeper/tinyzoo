// Multi-tenant mode: sign and check share images (nuxt-og-image) with the site's own key.
//
// nuxt-og-image keeps the key it signs with in `event.context._ogImageSigningSecret`, made from the
// app's `NUXT_APP_SECRET`. A shared app has one of its own, so an address a site made alone would answer
// 403. The key is set here from the site's secret instead (utils/cmsOgImageKey.ts), and nuxt-og-image's
// own middleware, which runs before or after this one, cannot change it. Single mode is left alone: the
// site's `NUXT_APP_SECRET` is already the app's.
export default defineEventHandler(async (event) => {
  if (!cmsIsMultiTenant()) return
  const secret = currentCmsSite()?.secret
  if (!secret || secret.length < 32) return
  const key = await cmsOgImageKey(secret)
  Object.defineProperty(event.context, '_ogImageSigningSecret', { configurable: true, enumerable: true, get: () => key, set: () => {} })
})
