---
"tinyzoo": patch
---

A site that runs as one site of a multi-tenant process (the site made from the environment, or a directory row) now sends its old addresses to its public address like a site on its own does. `NUXT_CMS_REDIRECT_HOSTS` is read by the site made from the environment, a directory row may carry `config.redirectHosts` (a list or a text with commas), and `tinyzoo host add-site` takes it along. Pages on an old address answer 301; the API, `/.well-known`, build assets and writes still answer there.
