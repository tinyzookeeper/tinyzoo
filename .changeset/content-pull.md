---
"tinyzoo": minor
---

`tinyzoo pull` makes the content of the site on your computer a copy of a running site's: entries, globals, links, the media library with its files, and the site settings. It goes through the site itself, so it works on any host and needs neither the site's database nor its storage keys. It shows what changes first, lists what you changed since the last pull, backs your content up into `.tinyzoo/backups/`, downloads only the files you do not have yet, and refuses a database that is not on your computer. Afterwards both sites have the same ids, so later pulls line up even when the two were seeded apart. `--dry-run` only shows, `--only team,faq` pulls just that content. Accounts, form submissions, saved versions and analytics are never copied.

`tinyzoo push` fills a site that has no content yet with yours, for a site going live. The site refuses it when it already has content.

Sign in once with `tinyzoo login <address>`: an administrator allows "tinyzoo CLI" in the browser. For CI, an access token with the new right "Copy the site" goes in `TINYZOO_TOKEN`. The site needs this version for both. `tinyzoo export` now also carries the order of the admin's menu, and `import` puts it back.
