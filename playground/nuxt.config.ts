export default defineNuxtConfig({
  // The whole CMS (admin pages, components, server API and its module), by package
  // name — exactly as a client app installs it.
  extends: ['tinyzoo/layer'],
  // CMS_TEST_NUXT_SEO=1: the playground as a site that also has the Nuxt SEO bundle, which brings
  // its own nuxt-ai-ready (the API tests build it so, in ai-ready.spec.ts), and keeps the admin out
  // of robots.txt itself, as some sites do. Its sharing images need a renderer the playground does
  // not install, so they are off there.
  modules: ['@nuxt/ui', 'nuxt-auth-utils', ...(process.env.CMS_TEST_NUXT_SEO === '1' ? ['@nuxtjs/seo'] : [])],
  ...(process.env.CMS_TEST_NUXT_SEO === '1' ? { ogImage: { enabled: false }, robots: { disallow: ['/admin'] }, site: { name: 'Playground with Nuxt SEO' } } : {}),
  // @tinyzoo/client ships TS source; let Vite transpile it (no build step in-repo).
  build: { transpile: ['@tinyzoo/client'] },
  css: ['~/assets/css/main.css'],
  // Addresses that are not entries but belong in /sitemap.xml: one page in a language, or one per language.
  cms: { sitemap: { paths: ['/kontakt', { cs: '/aktuality', en: '/en/news' }] } },
  // The database comes from DATABASE_URL at runtime (playground/.env in development).
  devtools: { enabled: false },
  compatibilityDate: '2025-06-01',
})
