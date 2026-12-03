---
'tinyzoo': patch
---

In a shared app whose sites do not all have the same plugins, a plugin's work when the server stops (for example the analytics counts written on shutdown) is no longer skipped, and a one-time hook is no longer used up by a site without the plugin.
