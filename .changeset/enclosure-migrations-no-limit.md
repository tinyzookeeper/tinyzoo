---
"tinyzoo": patch
---

Multi-tenant mode (experimental): a site's start-up migrations run on a connection of their own without the statement time limit of its pool (`NUXT_CMS_TENANCY_STATEMENT_SECONDS`, and node-postgres' own read timeout); normal requests keep the limit.
