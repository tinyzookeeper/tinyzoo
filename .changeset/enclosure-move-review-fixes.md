---
"tinyzoo": patch
---

Experimental, moving a site into a shared app: the database check (`tinyzoo status` of the build) no longer blocks the process that runs it and gives up after 60 seconds, and it does not pass when `tinyzoo status` printed no migrations. A new or changed site is refused when its database, its files' folder or its place in a bucket is the same as, or overlaps, another site's. `remove-site` refuses to take the row out when the site's database was not checked against its own build or does not fit it (`--skip-schema-check` goes on anyway), and no longer copies the shared app's directory and database settings from `--process-env`. Passwords are masked in more shapes of a database address (no user, an `@` in the password, `password=`), and a bucket's access key id and the webhook addresses count as secrets: hidden in listings and encrypted in a row.
