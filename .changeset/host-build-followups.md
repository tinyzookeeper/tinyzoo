---
"tinyzoo": patch
---

Experimental, shared apps: a design's own static pages (`pages/contact.vue`, not dynamic or catch-all) are in its sites' `sitemap.xml`, as when the site runs alone. A design that doesn't set `ui.theme.colors` counts as Nuxt UI's full list, so another design's shorter list no longer drops colours (such as `info`) from every site. Designs that set `icon.mode` differently get a warning at `host build`, since the mode is build-wide. `design pack` and `host build` warn about a string lookup of a global component (`<component :is="'BlockHero'">`, `resolveComponent('BlockHero')`), which cannot find the design's prefixed component.
