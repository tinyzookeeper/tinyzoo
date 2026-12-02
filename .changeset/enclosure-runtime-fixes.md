---
"tinyzoo": minor
---

A missing file answers a plain, instant 404: under the build's assets (`/_nuxt/…`) and anywhere else an address no route takes asks for a file (`/old-logo.png`, `/wp-login.php`). The site's error page is no longer drawn for it; a missing page keeps the site's "not found" page.

Multi-tenant mode (experimental): a site whose database cannot be reached answers 503 with `Retry-After`, quickly. Its content API answers 503 instead of 500, and its pages answer a plain 503 instead of a wrong "not found". A connection gets 3 s (`NUXT_CMS_TENANCY_CONNECT_SECONDS`), a statement 30 s (`NUXT_CMS_TENANCY_STATEMENT_SECONDS`, 0 = no limit). After a failure the database counts as down for 5 s, and its queries fail at once; then one request tries again. A database that stops answering under open connections is noticed by a fresh check connection, and the stuck queries are cut. A site that is only busy (every connection in use while the database answers) is never counted as down: the same check runs before anything is cut. The start-up migration's connection is never cut. The other sites are not affected.

Multi-tenant mode: warm start. After the start-up sweep, every site of the directory is asked once from inside the process, one site at a time: its ready check and its status (`NUXT_CMS_TENANCY_WARM`: `data`, the default; `pages` draws each home page too; `off`). The process's ready check says `warm: running | done`.

Multi-tenant mode: `/api/health/ready` answers 404 for a host name that is no site (a removed site no longer looks up to a watcher). Asked by IP or as `localhost` it still answers for the process; `/api/health/live` answers for the process under any host.
