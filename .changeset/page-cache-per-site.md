---
'tinyzoo': minor
---

Experimental, shared apps: pages that anonymous visitors ask for are kept for a few seconds per site (Nitro's own cache, in memory), so a busy site no longer slows the others. A page shows an edit at once: a save, or any write through the admin API, makes that site's kept pages stale. Visitors with a sign-in or any cookie other than the consent cookie and common measuring cookies, a query such as `?preview`, and the admin and the API are never served from it. Each page answer carries `x-tinyzoo-cache: hit`, `miss` or `bypass`, and `/api/health/sites` counts them per site. A site opts out with `config.pageCache: false` in its row, the whole app with `NUXT_CMS_PAGE_CACHE=off`; a site alone is unchanged unless `NUXT_CMS_PAGE_CACHE=on`. A page that sets a cookie on every visit is not kept.
