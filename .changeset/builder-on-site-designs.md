---
'tinyzoo': minor
---

Experimental, the editor in the preview (`NUXT_CMS_BUILDER=on`) on a site's own design:

- The preview shows drafts whatever way the design loads its content: every request to the content API from the preview frame asks for the draft, also from a generated content client made before the page loaded.
- The editor loads the collections and globals the site may show by itself, so a page that keeps its content in its own state (fetched once) can still be changed where it stands. Collections that are not on the public content API are left alone (no more 404s in the browser console).
- A design that keeps a copy of its content (a composable returning `data.value`) still shows every change in the preview: `<CmsBlocks>` draws the list the preview loaded last. Its blocks are also selectable now: they were left out as soon as the preview loaded the form's values again, because `<CmsBlocks>` looked their components up outside a render. A text typed in the page that the design does not draw again follows its field afterwards, so undo and redo show on the page.
- Blocks a design draws with its own loop (instead of `<CmsBlocks>`) are selected, moved, duplicated, deleted and typed in like any other, also when the design wraps each block in a component of its own.
- A text of a global inside a block (a phone number in a contact section) is typed where it stands on the first click; before, the click only selected the block, whose form has no such field.
- The page outside its blocks (a header, a footer, an entry's own page with no blocks) answers a click: a text of an entry, a global or the page's own entry is typed where it stands, a value opens its box, anything else opens its field. A text made from a field without being its value (one line of an address, a number with words around it, a line put together from an entry's values) opens that field.
- A text the design writes itself says so where it was clicked ("This text is part of the website's design and cannot be changed here"), with the name of the part of the design that draws it.
- A block selected that the page's design does not draw (a copy on a page that shows only its first section) gets a note at the top of the preview: "This page's design does not draw this part, so it will not show on the website." A block just added whose required fields are still empty is left out of the preview until they are filled in, and the note says so instead: "It shows on the page once you fill in: Heading."
- On a phone-sized admin with the preview's sheet open, notifications stand at the top of the screen: above the sheet they covered the selected block's toolbar, so the tap after a move hit the notification.
- After the preview draws the form's changes it calls Nuxt's `page:finish` hook, so a design that sets up new elements when a page has finished (a scroll reveal that keeps a section hidden until it has seen it) shows a section added, copied or brought back by an undo; before, it stayed an empty area until the page was saved.
- A click beside a short text the design writes (a heading as wide as its column) gets the design's note too, not only a click right on its letters; the note that a block is not drawn goes away once the page draws it.
- The preview's close button is named "Close the preview", apart from the close button of a panel open beside it. The block's "…" menu in the form has "Add a block below" (the gap between two rows adds there too, but it shows only on hover). The Czech note of a block showing a global's content no longer repeats the word "nastavení".
- The cookie banner no longer covers the page in the admin's preview.
- A preview the design sent to another address (a redirect that drops `?preview`) is asked again with the preview kept.
- The admin graph gains `content` (whether a collection is on the public content API); field renderers that ignore unknown keys are unaffected.
