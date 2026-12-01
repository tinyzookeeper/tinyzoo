---
"tinyzoo": minor
---

Experimental: designs module (`tinyzoo/designs`) for enclosures: several custom sites as designs in one build; a site's `public` settings in its directory row; `host` in the site's status in multi-tenant mode.

A design's Nitro plugin gets a guarded app (hook removal, `beforeEach`/`afterEach`, calling hooks and replacing members are refused or guarded; `useNitroApp()` in a design's server code stops the build); a design's app config is copied per site; the carry check finds module-level `let`/`var`, `Map`/`Set`/`WeakMap`/`Array`, empty `[]`/`{}` and `ref`/`reactive` in server and app code (`// tinyzoo: shared-ok <why>` marks a constant).
