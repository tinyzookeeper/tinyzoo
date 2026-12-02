---
"tinyzoo": minor
---

Multi-tenant mode (experimental): with no site directory named (neither `NUXT_CMS_TENANCY_FILE` nor `NUXT_CMS_TENANCY_DATABASE_URL`), the process serves ONE site made from its own environment: the settings the site reads when it runs alone (`DATABASE_URL`, `NUXT_APP_SECRET`, `NUXT_CMS_*`, `NUXT_PUBLIC_*`, and its nuxt.config `cms` options). A site that runs alone can become the only site of a shared app without writing a directory. It answers under every host name, an IP and `localhost` too, as it does alone, and its files go to `.cms-uploads` unless a folder is set. Without a database address or a secret of 32 characters the start fails and names both choices.
