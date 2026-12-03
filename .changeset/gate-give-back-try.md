---
'tinyzoo': patch
---

In a shared app, a site whose database was found down can no longer stay at 503 until a restart because of an unexpected error while it was being asked whether the database is back.
