# The hosted pilot: invite-only, templates in one shared app

Decided 2026-12-04: the hosted tinyzoo (a person picks a template and gets a website at
`<name>.tinyzoo.site`) starts as an invite-only pilot. No payments, prices or terms yet. This page says
what is built for it, the decisions taken on the way, and the production steps in order. Nothing here is
deployed; whoever runs production follows the steps.

## What is built

- **Invite-only sign-up** (`NUXT_SIGNUP=invite`, beside `open` and `closed`). The operator makes
  invitation links: with the operator token (`POST /api/operator/invitations`, `GET …`, `POST …/:id/revoke`)
  or, signed in with an account listed in `NUXT_OPERATOR_EMAILS` (its address confirmed), on the page
  `/invitations`. A link (`/signup?invite=…`) makes one account; it expires after 14 days unless told
  otherwise (1 to 60). An invitation may name an address: the account must use it, and the address
  counts as confirmed (the link went there), so no confirmation mail is needed. Only an account that
  came in through an invitation, or an operator account, may make a website. Only the token's hash is
  kept.
- **The `enclosure` hosting driver** (`cloud/server/hosting/enclosure.ts`). On "create website" it makes
  the site's database and a database user of its own on the server of
  `NUXT_HOSTING_ENCLOSURE_DATABASE_URL`, writes the site's row (secrets encrypted) into the table
  `tenant_sites` on the same server, gives the site its own prefix in one bucket, and waits until the
  shared app serves it at `https://<slug>.tinyzoo.site`. The account service then runs the template's
  seed against the site and invites the owner, as for every driver. Deleting the site takes the row out,
  drops the database and the user, and deletes the site's files. The driver keeps no files and starts no
  process; a lost row is written again from the account service's own database when the service next
  starts. The pilot sites have no domains of their own, no export and no move (not offered for this driver).
- **The templates' shared app**: the host list `cloud/hosting/templates.host.json` (all 20 templates),
  built and deployed the repeatable way (`docs/enclosures-plan.md` 10.18; `cloud/hosting/README.md`).
  `tinyzoo host build` now leaves a template's `seed/` out (the app never reads it), so the deploy context
  is about 10 MB.
- **The account image that can seed** (`cloud/Dockerfile.hosting`, `cloud/scripts/hosting-context.mjs`):
  the account service plus the templates' source and dependencies. The 160 MB of demo photographs are not
  uploaded (the platform refuses uploads above roughly 150 MB): the image's build downloads them from the
  public repository at the deployed commit, and fails when a template has none. Upload about 66 MB, image
  1.4 GB.
- **Mail**: the account service sends with `NUXT_MAIL_FROM`; the shared app sends every site's mail with
  `NUXT_CMS_MAIL_FROM`. A contact-form message goes to the site's owner (the driver puts the owner's
  e-mail into the row as the forms' recipient), with reply-to = the visitor, and its subject now always
  names the site. From shows the site's name (the configured address stays); the account's e-mails
  reply to `NUXT_MAIL_REPLY_TO`. The `log` transport prints sender and reply-to, so the settings can be checked before
  SMTP is on.
- **Proof**: `pnpm --filter tinyzoo-cloud e2e:enclosure` (own Postgres and MinIO containers, a database
  admin without superuser rights, as the platform gives): invitations and every refusal, two accounts
  making a Photographer and a Wedding site at the same moment (both ready in about 3 to 5 s), the owner
  editing the home page in the admin with the builder on and a visitor seeing it, a picture stored under
  the site's prefix, the contact-form mail, the leak checks (pages, pictures, sessions, status tokens,
  bucket prefixes, encrypted rows, database users that cannot reach each other's databases), and deleting
  a site while the other keeps running. 77 checks.

## Decisions (the owner may change them)

1. **The sites' databases and their directory live on a Postgres of their own, not on jagu-db.**
   Proposed: the workspace's `tinyzoo-hosting-db`, linked to the account service as an *admin link*
   (CREATEDB, CREATEROLE). Why: strangers' websites stay off the server that holds the client sites and
   their directory (load, connections, and a user that may create users never sits on that server); the
   directory beside the databases means one link for everything, and the account service's own link to
   jagu-db stays as it is. The client sites' directory and databases are never touched.
   **Before anyone is invited, that server needs backups** (it has none today). The account service can
   write every row again; the sites' content can only come from a backup.
2. **Files: one bucket, a prefix per site** (`<site id>/`). The bucket must be a storage service of the
   workspace, not of a project (deleting a project deletes its own storage). Every row carries the
   bucket's key, encrypted. A key per site folder (`services keys … create <folder>`) would keep one site's
   key from seeing the others' folders; not built, as the app holds every row's key anyway.
3. **The demo photographs come from GitHub at the deployed commit** while the account image is built:
   no bucket and no link that expires. The deploy depends on GitHub answering at build time.
4. **Only the 20 templates of the one app are offered** (the Basic website was removed from the cloud on 2026-12-05).
5. **A site's other mail** (an editor's invitation or password reset inside a site) goes out from the
   forms address too: the shared app has one mail setting for all its sites.
6. **`NUXT_SITE_INDEXABLE=false` on the shared app during the pilot**: no terms yet, so the sites stay out
   of search engines. Remove it when the pilot opens.
7. **Rate limits read the first `X-Forwarded-For` address**, which a client can set (`clientIp` in
   `cloud/server/utils/auth.ts`, older than this work). Invitation tokens cannot be guessed either way;
   the limits on signing in can be got round. To fix separately, once it is known which entry the
   platform's gateway adds.

## The wildcard and the names that exist

`*.tinyzoo.site` goes to the templates' app; the client sites and `demo.tinyzoo.site` stay attached by
their exact names to their own projects. What says the exact names keep winning:

- Pushbase's documentation: "An exact name attached to another environment wins over the wildcard"
  (the platform reference of the deploy skill, and `docs/wildcard-domains.md` in the platform's
  repository).
- How the platform routes: every environment has its own route listing its names; the wildcard is one
  more name on the templates' route. Which route serves a name is the Gateway API's rule (the most
  specific host name wins, an exact name over a wildcard); the platform has no code of its own for it and
  no test of it.
- Certificates: a name that had its own certificate keeps it and its listener when a wildcard comes
  later (the platform's test `covered-domains.test.ts`, "names that got a certificate on their own keep
  it"). The bare `tinyzoo.site` is not covered by the wildcard.
- New exact names attached later in the same workspace, one label under the wildcard, ride the wildcard's
  certificate ("covered"); the wildcard then cannot be removed while such names exist.
- DNS: Cloudflare answers an explicit record before the wildcard record, so the existing CNAMEs keep
  pointing where they do.

Not tried on the live cluster. Step 6 below has a rehearsal on a throwaway name that proves it there
without touching any live name, and the checks right after the real attach.

A pilot site whose name is a client site's would never be reached (the exact name wins): put every name
that is live under `tinyzoo.site` into `NUXT_RESERVED_SLUGS` (step 4).

## Production steps

Each step says what it needs. Secrets go through `env set --stdin` or the console, never on a command line.

1. **Merge and release.** Merge the sign-up PR (#146) and this one; release tinyzoo (the "Version
   packages" PR), since the shared app is built with the released tinyzoo (seed folders left out, form
   subject). Set the release's version in `cloud/hosting/templates.host.json` (`tinyzoo`).
2. **The sites' Postgres.** Turn on backups for `tinyzoo-hosting-db` (console). Link it to the account
   service as an admin link:
   `npx -y pushbase@0.5.0 services link tinyzoo-hosting-db --project tinyzoo-account --env production --admin --key NUXT_HOSTING_ENCLOSURE_DATABASE_URL`
   (needs permission to create services).
3. **The bucket.** A storage service of the workspace (shared), e.g. `tinyzoo-pilot-media`, linked to the
   account service with `--key NUXT_HOSTING_ENCLOSURE_S3` (the platform then sets
   `NUXT_HOSTING_ENCLOSURE_S3_ENDPOINT`, `_BUCKET`, `_REGION`, `_ACCESS_KEY_ID`, `_SECRET_ACCESS_KEY`,
   `_FORCE_PATH_STYLE`, exactly what the driver reads).
4. **The account service's settings** (project `tinyzoo-account`):

   | Variable | Value |
   |---|---|
   | `NUXT_SIGNUP` | `invite` |
   | `NUXT_HOSTING_DRIVER` | `enclosure` (the image's default) |
   | `NUXT_HOSTING_ENCLOSURE_PUBLIC_URL` | `https://{slug}.tinyzoo.site` |
   | `NUXT_HOSTING_SHARED_DIRECTORY_KEY` | 48 random characters (the rows' key; keep it: rows written with it are read with it) |
   | `NUXT_OPERATOR_TOKEN` | 40 random characters |
   | `NUXT_OPERATOR_EMAILS` | the owner's account e-mail |
   | `NUXT_RESERVED_SLUGS` | every name live under `tinyzoo.site` today (the client sites' names) |
   | `CLOUD_CUSTOM_TYPES` | `on` (the sites' own content types get their plan's limits) |

   `NUXT_HOSTING_ENCLOSURE_ROOT` is set by the image. Then deploy the account service with the image that
   can seed: `node cloud/scripts/hosting-context.mjs --deploy tinyzoo-account` (from a checkout at a
   commit that is on GitHub). Check: `https://account.tinyzoo.dev/api/account` answers, the sign-up page
   says "by invitation".
5. **The templates' app.** A new project (proposed `tinyzoo-templates`, 2 CPUs, 1 GiB). Its reader:
   `curl -s -X POST https://account.tinyzoo.dev/api/operator/hosting/reader -H "authorization: Bearer $NUXT_OPERATOR_TOKEN" -H 'content-type: application/json' -d '{}'`
   answers `NUXT_CMS_TENANCY_DATABASE_URL`, `_TEMPLATE` and `_KEY` once: put them straight into the
   project's environment (piped into `env set --stdin`, never printed). The rest of its environment is in
   `cloud/hosting/README.md` (`NUXT_APP_SECRET`, `NUXT_CMS_TENANCY_OPERATOR_TOKEN`,
   `NUXT_CMS_TENANCY_MAX_CONNECTIONS=20`, `NUXT_CMS_MIGRATIONS_ON_START=true`,
   `NUXT_SESSION_NAME=__Host-tinyzoo`, `NUXT_CMS_BUILDER=on`, `NUXT_CMS_CUSTOM_TYPES=on`,
   `NUXT_SITE_INDEXABLE=false`, mail as `log` until step 9). Build and deploy from a folder outside any
   checkout, with the checkout at the release commit:
   `tinyzoo host build <checkout>/cloud/hosting/templates.host.json --out build/templates`,
   `tinyzoo host context build/templates --out deploy/templates`,
   `npx -y pushbase@0.5.0 deploy --dir deploy/templates --preset dockerfile --project tinyzoo-templates --env production --yes`.
   Check: `https://tinyzoo-templates.pushbase.app/api/health/live` answers 200, any page there 404 (no
   site has that name).
6. **Rehearse the wildcard on a throwaway name** (optional, recommended; needs Cloudflare DNS and
   `domain:manage`): attach `probe.pilot-check.tinyzoo.site` by its exact name to `tinyzoo-demo`, then
   `*.pilot-check.tinyzoo.site` to `tinyzoo-templates`, publish the records each returns (DNS only, not
   proxied), and check that `probe.pilot-check.tinyzoo.site` still answers as the demo with its own
   certificate while `other.pilot-check.tinyzoo.site` reaches the templates' app (404). Then remove both
   (`DELETE /api/domains/:id`, the exact one first) and their DNS records.
7. **The wildcard.** Before: write down the exact names attached under `tinyzoo.site` (`domains list` of
   each project) and check Cloudflare has no `*.tinyzoo.site` record yet. Then
   `npx -y pushbase@0.5.0 domains add '*.tinyzoo.site' --project tinyzoo-templates --env production --json`
   and publish both records it returns: `_acme-challenge.tinyzoo.site` CNAME (the certificate's proof) and
   `*.tinyzoo.site` CNAME to the target it names, DNS only. Right after: every client site,
   `demo.tinyzoo.site` and `tinyzoo.site` answer as before, each with its own certificate (Keeper's
   fleet summary, and `curl -sI` on each); a made-up name answers the templates' app's 404.
8. **First site.** Make an invitation to yourself on `/invitations`, sign up with it, make a website, look
   at it and its admin, send its contact form, delete it. Add the `tinyzoo-templates` app to Keeper.
9. **Mail, when the mail server is ready.** Account service: `NUXT_MAIL_TRANSPORT=smtp`,
   `NUXT_MAIL_FROM="tinyzoo <no-reply@notify.tinyzoo.dev>"`, `NUXT_MAIL_REPLY_TO=hello@tinyzoo.dev` (the
   e-mails' footer says "reply to this e-mail"), `NUXT_MAIL_SMTP_HOST`, `_PORT`, `_SECURE`,
   `_USER`, `_PASS`. Templates' app: `NUXT_CMS_MAIL_TRANSPORT=smtp`,
   `NUXT_CMS_MAIL_FROM=no-reply@forms.tinyzoo.dev` (a bare address: every e-mail adds the site's name), `NUXT_CMS_MAIL_SMTP_HOST`, `_PORT`,
   `_SECURE`, `_USER`, `_PASS`. `pushbase restart` on both. Until then, use invitations that name an
   address: an open invitation's account needs a confirmation mail before it can make a website.
