---
"tinyzoo": patch
---

Experimental: a site in multi-tenant mode whose start-up migrations failed because its database could not be reached (also a site made again while its database still counted as down) is migrated again a few seconds later, once the database answers; a migration that fails for its own reasons stays failed.
