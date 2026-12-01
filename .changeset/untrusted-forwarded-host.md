---
"tinyzoo": patch
---

X-Forwarded-Host and Forwarded are removed from every request unless NUXT_CMS_TENANCY_FORWARDED_HOST=true, so a made-up header can no longer fill the cache of a module (the Markdown copy at /llms.txt, the sitemap) with another address. A site behind a proxy that rewrites Host should have `cms.publicUrl` set (as the hosted sites do) or the flag.
