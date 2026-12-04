# The hosted templates as one shared app

`templates.host.json` is the host list of the twenty hosted templates: one app (`tinyzoo host build`)
that serves every template's websites, each site with its own database and its own folder in a bucket.
The sites themselves are rows in the site directory of the account service, not in this list; the list
names code only (`docs/enclosures-plan.md`, 5.6 and 10.17).

The list's `tinyzoo` is the published version the app is built with. Change it to the release you want
to deploy. The templates come from this checkout (`"from": "../../templates"`), so the app runs the
templates as they are at the checked-out commit.

## Build and deploy

Do it from a folder outside any git checkout (Pushbase packs an ignored folder inside a checkout as
"nothing to deploy"), with the checkout at the commit you mean to deploy:

```sh
cd <a folder outside the checkout>
tinyzoo host build <checkout>/cloud/hosting/templates.host.json --out build/templates   # installs, checks, builds once: the check
tinyzoo host context build/templates --out deploy/templates                           # about 10 MB: no demo photographs
npx -y pushbase@0.5.0 deploy --dir deploy/templates --preset dockerfile --project <project> --env production --yes
```

`tinyzoo` is the command line of a built tinyzoo (`pnpm exec tinyzoo` in `packages/cms` of the checkout
works too). Make the context right before each deploy. The first build takes a minute or two and about
6 GB of memory.

The templates' `seed/` folders (demo texts and about 160 MB of photographs) are not copied into the
build: the running app never reads them. The account service uploads them into a new site; its image has
them (`cloud/Dockerfile.hosting`, *Deploying the account service* in `cloud/README.md`).

## What the app needs in its environment

| Variable | What |
|---|---|
| `NUXT_APP_SECRET` | the app's own secret |
| `NUXT_CMS_TENANCY_DATABASE_URL`, `_TEMPLATE`, `_KEY` | the site directory: a read-only database role, the directory's table template and the key that decrypts its rows. The account service's operator route `POST /api/operator/hosting/reader` makes the role and gives all three |
| `NUXT_CMS_TENANCY_OPERATOR_TOKEN` | the bearer token of `/api/health/sites` |
| `NUXT_CMS_TENANCY_MAX_CONNECTIONS` | how many database connections the app opens in all (20) |
| `NUXT_CMS_MIGRATIONS_ON_START` | `true`: a site's database is migrated when the site first answers |
| `NUXT_SESSION_NAME` | `__Host-tinyzoo`: the sign-in cookie of every site, bound to its host name |
| `NUXT_CMS_BUILDER` | `on`: the builder in the editor (experimental) |
| `NUXT_CMS_CUSTOM_TYPES` | `on`: a site's own content types (experimental) |
| `NUXT_SITE_INDEXABLE` | `false` keeps every site of the app out of search engines (`docs/hosted-pilot.md` says why the pilot starts with it); unset, the sites may be listed |
| `NUXT_CMS_MAIL_TRANSPORT` | `smtp` |
| `NUXT_CMS_MAIL_FROM` | the sender of every site's mail: `no-reply@forms.tinyzoo.dev`, a bare address, so each e-mail shows the site's name (a name configured before it stays instead) |
| `NUXT_CMS_MAIL_SMTP_HOST`, `_PORT`, `_SECURE`, `_USER`, `_PASS` | the mail server |

`NUXT_CMS_TENANCY_FORWARDED_HOST` stays unset: on Pushbase the gateway keeps `Host`, and a visitor cannot
choose a site by sending another one. Sites are given their own media folder and database in the
account service when they are made; none of that is in the app's environment.

2 CPUs and 768 MiB held four sites with room (`docs/enclosures-plan.md`, 10.17).
