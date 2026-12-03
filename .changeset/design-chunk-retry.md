---
'tinyzoo': patch
---

In a shared app, a page whose design failed to load in the browser (a network blip, or a new deploy that replaced the old files) no longer stays broken until it is reloaded by hand: the failed load is forgotten and the page reloads itself once.
