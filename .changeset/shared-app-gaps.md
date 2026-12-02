---
"tinyzoo": patch
---

Experimental, shared apps: three gaps closed. Share images (nuxt-og-image) are signed with each site's own key, made from its `NUXT_APP_SECRET` the same way the site does alone, so an address made before a move into a shared app keeps working instead of answering 403. A design's `public/` pictures get the same smaller WebP copies (`/_tz/img/…`) a site built alone gets, served on the design's sites only, and its pages pick them. When a reloaded directory gives a host name to another site, the cached `sitemap.xml` and `llms.txt` of that name are cleared, so the name no longer serves the old site's for up to an hour.
