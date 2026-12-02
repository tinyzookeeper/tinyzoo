---
"tinyzoo": patch
---

Experimental: the typefaces of a design's own stylesheet work with @nuxt/fonts 1.2.1 and later (which keeps its own set of the families flagged `global` and gives those fallback faces only, so a design's `global: true` families lost their `@font-face` rules): while the modules are set up, a lookup of a design family by name sees it without the flag. A host build now also reads its built stylesheets and stops, naming the design, the stylesheet and the family, when one uses a typeface its design declares without an `@font-face` rule for it, or when the file a page would link is not in the output.
