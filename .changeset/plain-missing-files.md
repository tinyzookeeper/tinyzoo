---
"tinyzoo": minor
---

A missing file now answers a plain "Not found" (404, plain text with `nosniff`) at once, instead of the site's "not found" page: an address ending like a file (`.png`, `.php`, `.css`, `.env` and the like, `/favicon.ico` apart). This saves the work of drawing a page for scanners. What stops working: a Vue page or a route middleware that redirects an address ending like a file (the redirect never gets the chance to run). Redirects of server middleware and tinyzoo's own redirects still work. `/favicon.ico` is left out: a missing one is answered with a blank image, as Nitro does, so browsers do not log an error.
