---
"tinyzoo": minor
---

Experimental: designs module (`tinyzoo/designs`) for enclosures: several custom sites as designs in one build; a site's `public` settings in its directory row; `host` in the site's status in multi-tenant mode.

A design's Nitro plugin gets a guarded app (hook removal, `beforeEach`/`afterEach`, calling hooks and replacing members are refused or guarded; `useNitroApp()` in a design's server code stops the build); a design's app config is copied per site; the carry check finds module-level `let`/`var`, `Map`/`Set`/`WeakMap`/`Array`, empty `[]`/`{}` and `ref`/`reactive` in server and app code (`// tinyzoo: shared-ok <why>` marks a constant).

A design's blocks are registered by the design's own chunk, and a page prefetches or preloads shared chunks only (the build marks every chunk reachable only through a design, with its stylesheets, as not prefetched), so another design's code and texts are not in a page's links. A host build holds no design's `runtimeConfig.public` (each design's values reach its own sites only) and stops, naming the key and the designs, when `sitemap`, `seo`, `schemaOrg`, `image`, `ui` (but `theme.colors`), `robots` (but `disallow`) or `ogImage` differ between designs.

A design's whole client part (routes, layouts, app plugins, route middleware, components, app.vue, error.vue, app.config) is one chunk that the shared entry does not import: the server names the request's design's chunk in the page (`data-tz-chunk`) and the browser loads it before the router is made, so the shared entry holds no design's id, route or code. A built server answers 404 for the files only other designs' pages need (`.output/designs/_assets.json`, made from the manifest and the files' names; Nitro's static handler is wrapped), and an unknown host gets none of them. Design app plugins run in three slots (`enforce` pre, none, post); named route middleware of a design is loaded with its chunk.

A design's typefaces are drawn from its own stylesheet: a host build gives each design the names of its own `fonts.families` and drops `global` from them once the modules are set up (nuxt-og-image keeps them for share images; the admin's typefaces stay global), so a page carries only its own design's `@font-face` rules (and fallback faces), not every design's.
