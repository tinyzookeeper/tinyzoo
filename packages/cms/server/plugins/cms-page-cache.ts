// The page cache's store and the writes that make its pages stale (server/utils/cmsPageCache.ts
// says what the cache is). The wrapper around Nuxt's renderer that uses it is put in place by
// module.ts in a production build; without that wrapper this does nothing a visitor can see.
export default defineNitroPlugin((nitroApp) => {
  cmsPageCacheSetup(nitroApp)
})
