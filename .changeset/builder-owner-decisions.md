---
'tinyzoo': patch
---

The editor's top bar, from the second round of user testing:

- On a phone the top bar has a "Preview" button next to the save button (it was only under "More actions", where one of two testers never found it). The form still opens first, and "More actions" still has "Preview". The details' button moves into "More actions" on a phone with a preview, so the bar keeps room for the status.
- A global (site settings, navigation) whose design names no page for it is previewed on the home page, in the language being edited and with its prefix: the header and footer show most settings. Only globals the website shows (on the public content API) get it; one it never shows, such as who gets the form's emails, still has no preview. With the editor in the preview (`NUXT_CMS_BUILDER=on`), a global's text typed in the page beside its own form goes into that form, as an entry's own text does, instead of being kept apart as another entry's change.
- After undo or redo brings the form back to the saved version, the status says "No changes" instead of when it was saved ("Saved 2 weeks ago" read as if nothing had happened).
- The save button of an entry on the website says "Save" (no more "Update", read on a phone as "refresh the preview", or "Save changes" for a scheduled one), and every save button, also "Save draft" and the settings' "Save", waits while nothing changed since the last save; so does Ctrl/⌘ S. A draft keeps "Save draft" beside "Publish…": saving it keeps it off the website, which is a different thing from publishing.
