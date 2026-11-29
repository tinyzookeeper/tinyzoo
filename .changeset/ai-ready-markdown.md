---
"tinyzoo": minor
---

Every page of the website has a copy in Markdown for AI tools, and a site adds nothing for it. The guide is "Markdown for AI tools" in `docs/guide/content-api.md`.

- **The copies.** `/<page>.md` is the page as Markdown, and `/index.md` is the copy of `/`. A copy is made from the page's own HTML, so it says what the page shows, the words the page itself writes included. It is kept for a minute.
- **`/llms.txt`** lists the pages of `/sitemap.xml` with the addresses of their copies. The published entries are in it too.
- **Links.** Each page names its copy and `/llms.txt` in a `Link` header and in `<link rel="alternate" type="text/markdown">`.
- **Strict about who gets Markdown.** A page's own address answers with Markdown (a `307` to the copy, with `Vary: Accept`) only to a client whose `Accept` names `text/markdown` and ranks it at least as high as `text/html`. `text/plain` and `*/*` get the page. Before, a site with `@nuxtjs/seo` sent axios' default `Accept: application/json, text/plain, */*` to the copy, so link previews built on axios found no meta tags.
- **Not indexed means not indexed.** With `NUXT_SITE_INDEXABLE=false` the copies and `/llms.txt` say `X-Robots-Tag: noindex, nofollow`, as the pages do.
- **No copy of the admin.** `/admin.md` is a `404`, and the admin's pages name no copy. `/api` and the addresses under `/_` have none either.
- **Fixed: the admin's live updates and shared editing on a site with `@nuxtjs/seo`.** `nuxt-ai-ready` loads its `/llms.txt` handler on the first request, and Nitro then took that handler for the admin's sockets: they opened, but nothing answered on them. tinyzoo now loads every such handler with the server.

The copies come from `nuxt-ai-ready` (Nuxt SEO), installed with tinyzoo like `@nuxtjs/sitemap`. It brings `@nuxtjs/robots`, so every site now serves `/robots.txt` (with `Disallow: /admin` by default) and says `noindex` on the pages of a site that may not be indexed. `@nuxtjs/sitemap` is `^9.2.0` now: `@nuxtjs/seo` 6.1 asks for it.

### Upgrade

Nothing, for most sites.

- **A site with `@nuxtjs/seo`** already had the copies, with the loose negotiation. It now has tinyzoo's rule instead. Its `llms-full.txt` and `sitemap.md` are gone: without a database of the module's own, the first said "Database error" and the second was empty. Its `robots.txt` gets `Disallow: /admin`. `aiReady.contentNegotiation` in its config no longer does anything: tinyzoo always switches it off.
- **A site that switched the module off** (`aiReady: false` or `aiReady: { enabled: false }`) stays without copies.
- **A site with a `public/robots.txt`**: `@nuxtjs/robots` reads it, merges its rules, and the build moves the file to `public/_robots.txt`. A `server/routes/robots.txt.get.ts` of the site's own (the starter has one) still answers `/robots.txt`.
- To turn it all off, set `aiReady: false` in `nuxt.config.ts`.
