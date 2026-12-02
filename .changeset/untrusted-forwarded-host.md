---
"tinyzoo": minor
---

X-Forwarded-Host and Forwarded are removed from every request, before any module reads them, unless NUXT_CMS_TENANCY_FORWARDED_HOST=true. A made-up header can no longer fill the cache of a module (the Markdown copy at /llms.txt, the sitemap) with another address. Who notices: a site with neither `cms.publicUrl` nor `site.url` set, behind a proxy that rewrites Host. Its sitemap and Markdown copies used to take the address from X-Forwarded-Host and now take the one the proxy passes as Host. Set `cms.publicUrl` (the hosted sites have it) or NUXT_CMS_TENANCY_FORWARDED_HOST=true.
