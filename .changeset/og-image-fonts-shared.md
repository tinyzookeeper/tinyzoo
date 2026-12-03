---
"tinyzoo": patch
---

Experimental, shared apps: nuxt-og-image now sees each design's share-image components (`app/components/OgImage`), as it does a site's own when the site runs alone. Before, it read no typeface or weight from them, so every share image was drawn from "every typeface of the build, weight 400 only": a Satori image lost the typefaces it had no static copy of (and its bold weights), and every image asked for the other designs' font files, which answer 404 on its site, logging `Failed to load font … 404` for each. nuxt-og-image's font reader also skips a font file the site's design may not read, instead of asking the app for it.
