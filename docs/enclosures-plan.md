# Enclosures: many custom sites in one running app, each in its own repository

Status: plan, 2026-11-30. Steps 1, 2 and 4 are built and released (section 10). Keeper watches shared apps
(6.2); its Map and Run (6, 6.1) were dropped on 2026-12-03. It builds on the one app (`docs/one-app-plan.md`,
`defineModels`, `templates/app`) and on multi-tenant mode (`docs/multi-tenant-plan.md`).

## 1. The idea in short

Today a custom-made tinyzoo site is one Nuxt app, one process, one deployment. Upgrading tinyzoo
means one release per site, and every process costs 110 to 250 MB of memory even when nobody visits.

The hosted templates already run differently: one app carries many designs, and each site is drawn in
its own design, picked from the site's row in the site directory. This plan brings the same to
custom-made sites, **without moving their code into one repository**:

- **A site stays its own repository.** It keeps its own git history, its own `nuxt dev`, its own
  checks, and it can still be built and deployed alone, exactly as today.
- **A site can also be packed as a design**: an ordinary npm package made from the same folder.
- **An enclosure is one running app that carries several designs.** Its code is generic and comes
  from tinyzoo. What makes one enclosure differ from another is data: a list of designs with their
  versions, and the tinyzoo version.
- **The site directory says which site lives in which enclosure** and in which design. A request's
  host picks the site; the site picks its design, its database and its files.
- **A private enclosure** is the same thing with one site in it, or the site deployed alone as
  today. Moving a site between enclosures, or out to its own, is a deploy decision, not a code change.

What this buys:

- One tinyzoo upgrade per enclosure instead of one per site.
- Memory: one process with N designs instead of N processes. Measured for templates: about 45 MB per
  extra design in one process, against about 600 MB per template process locally (one-app plan 2.17).
- One way of running sites for the SaaS and for custom work.

## 2. Words

| Word | Meaning | In code |
|---|---|---|
| Site | One website with its own database, files, admin and addresses | a row of the site directory |
| Design | The code that draws one or more sites: pages, components, content model, migrations, server bits | `design` (a template is a design too) |
| Design package | A design packed as an npm package from its own repository | `tinyzoo design pack` |
| Enclosure | One running app (one build, one or more copies) that carries several designs | `host` |
| Host list | The data that says which designs, at which versions, an enclosure carries | `tinyzoo-host` document |
| Map | The view of every enclosure, its designs and its sites (Keeper) | `placement` |

Code uses the plain words (`host`, `design`, `placement`); "enclosure" and "Map" are what people see.

## 3. Rules

1. **No vendor lock-in.** tinyzoo owns the formats and the commands. Every piece works with standard
   tools: npm packages from any npm-compatible registry (a self-hosted GitLab's package registry,
   GitHub Packages, Verdaccio, …) or plain tarball files; any CI or a laptop; the build is a plain
   Node server or Docker image that runs anywhere. Pushbase is the first runner, never the only one.
2. **A site builds alone, unchanged.** Packing a site as a design must not change how it builds and
   runs by itself. A design that cannot be carried says why at build time; it never half-works.
3. **No leaks between sites.** What multi-tenant mode guarantees stays: a database and a database
   user per site, files under a key per site, sessions bound to the host. Every piece a design brings
   (server middleware, plugins, handlers, route middleware, stylesheets, public files) acts only on
   that design's sites. Proven by tests with deliberate leaks, as in the one app.
4. **Our code only.** A design in a shared enclosure is code we write and review. Code from someone
   else (a client's own developer) runs in a private enclosure.
5. **Nothing live changes without his word.** Pilots run locally on copies or branches.

## 4. What a custom site brings that a template does not

Templates are easy to carry because the kit made them alike (the same pages, layout, block naming).
A survey of our custom sites (2026-11-30) shows what is different:

| Piece | Templates (kit) | Custom sites | Needed |
|---|---|---|---|
| Pages | the kit's `index` + `[...slug]` | own route trees (`/aktuality/[slug]`, `/rozvrh`, …), catch-alls in most | **pages per design** |
| Components, helpers | scoped per design (kit module) | same kinds, colliding names (`SiteHeader`, `BlockHero`, `useSite`, …) | reuse the kit's scoping |
| Blocks | `<Id>Block<Type>` | `Block<Type>` | reuse |
| Content model, migrations | `defineModels` | own `cms.config.ts`, own migrations | reuse |
| Stylesheets | one shared main + a file per look | one global stylesheet each, own `@theme` tokens, `:root` rules | **a stylesheet file per design** |
| `app.config` | kit's | `ui.colors`, `cms.admin`, `ui.*` slots per site | **app config per design** |
| App plugins, route middleware | none | `*.global.ts` middleware, client plugins, `router.options` | **guarded per design** |
| Server middleware, Nitro plugins, `server/utils` | refused (`unsupported`) | noindex headers, old-address redirects, `site-config:init`, `cms:sitemap` hooks | **guarded per design** |
| Server handlers | guarded per design | a few | reuse |
| `public/` | little | favicons, fonts, images, videos (some over 100 MB) | **public files per design** |
| Settings | per site in the directory | `runtimeConfig.public.*` (site URL, noindex) | **runtime settings per site** |
| Nuxt modules | the same set | union of `@nuxt/ui`, `@nuxtjs/seo`, `@nuxt/fonts`, `@nuxt/image`, `nuxt-og-image`… with per-site options | **modules declared by the design** |

Versions are already the same everywhere (tinyzoo, Nuxt, @nuxt/ui), which is what an enclosure needs.

## 5. The engine (tinyzoo)

### 5.1 Designs in tinyzoo, not only in the kit

The machinery that makes a folder a design (`templates/kit/module.ts`, `design-build.ts`) moves into
tinyzoo as a module any app can use, with the kit built on top of it. Order: the generic module is
built and proven on custom designs first; then the kit switches to it, proven by the 376 look pictures
of the one app (no picture may change). Done 2026-12-01 (10.11): a template is a design that extends
the kit's folder.

### 5.2 Pages per design

All designs' pages are in one build. Each design's routes are registered under an internal prefix
(`/_d/<id>/…`); the router of a request is made from the current design's routes only, with the
prefix removed (`router.options.ts` `routes`, per app instance, which on the server is per request).
The design is known before the router: on the server from the request (`event.context.siteDesign`), in
the browser from the page's payload. A design with no pages of its own uses tinyzoo's catch-all.
Proven by: the same address (`/aktuality/x`) drawn by two designs on two sites of one process.

### 5.3 Stylesheets per design

Each design's stylesheet becomes a file of its own, built with its own Tailwind sources, and linked
only on that design's pages (the mechanism the one app already uses for each look's stylesheet).
Token names may then repeat across designs. The shared stylesheet holds only what tinyzoo itself needs.

### 5.4 Everything else a design brings, guarded

- Server middleware and handlers: wrapped so they run only when the request's site has this design
  (as handlers are today, `guardCode`).
- Nitro plugins: the hooks a design's plugin registers run only inside a request or task of one of
  its sites.
- `server/utils`: the design's own, imported for its own files only (as app helpers are today).
- App plugins and route middleware: run only when the page's design is theirs.
- `app.config`: each design's values are kept apart and laid over the shared ones for its pages.
- `public/`: each design's files are served only on its sites, under the same addresses as today.
- Runtime settings a design reads (`runtimeConfig.public.siteUrl`, `noindex`, …): per site from the
  site directory, with a small helper that designs use instead of reading the environment.
- Anything that cannot be carried (module-level state that is not per site, `process.cwd()` paths)
  fails the build with the file and the reason.

### 5.5 Design packages

`tinyzoo design pack` (in the site's repository) makes an npm package of the folder: the files a
design needs, and a `tinyzoo` field in its `package.json` with the design's id, the Nuxt modules it
needs with their options, and the tinyzoo range it was checked against. No change to how the site
builds alone. A design package can be published to any npm registry or kept as a tarball file.

### 5.6 The host list and `tinyzoo host build`

A host list is a small JSON document:

```json
{
  "format": "tinyzoo-host",
  "version": 1,
  "id": "clients",
  "tinyzoo": "1.18.0",
  "designs": [
    { "id": "alpha", "package": "@acme/alpha-web", "version": "1.4.0" },
    { "id": "beta",  "package": "file:../packs/beta-web-2.1.0.tgz" }
  ],
  "registries": { "@acme": "https://gitlab.example.com/api/v4/packages/npm/" }
}
```

- It names code only. Which site uses which design is in the site directory (a row's `model` is the
  design id; the row's enclosure is the directory's `template` column, read with
  `NUXT_CMS_TENANCY_TEMPLATE`).
- Registry tokens never go in the list; they come from the environment of whoever builds.
- `tinyzoo host build <list>` writes a generic app around the list (a `package.json`, a
  `nuxt.config.ts` that loads the designs from their packages, a `cms.config.ts` with `defineModels`,
  the union of the designs' modules, a Dockerfile), installs it, checks every design (types, the
  carry checks of 5.4), builds it, and writes a record of what went in (`host-build.json`: the list,
  the exact versions resolved, the lockfile). A failing design stops the build; nothing is deployed.
- The next build starts from the last record's lockfile, so only what the list changed moves.
- **A site alone is a host list of one** (10.15). `tinyzoo host build --site [<site folder>]` packs the
  site as a design, writes the list of that one design (`<site>/.tinyzoo-host/<id>.host.json`) and builds
  it into `<site>/.tinyzoo-host/<id>/`. Run with only the site's own environment, the app serves that
  one site (no directory). The plain `nuxt build` of a site's repository stays as it is, for self-hosters.
- **Templates** are listed beside the design packages, by id, from a tinyzoo checkout:

  ```json
  "templates": { "from": "../tinyzoo/templates", "designs": ["photographer", "wedding"] }
  ```

  `designs` is a list of template ids or `"all"`; `designs` (the packages) may then be empty. The
  build copies the kit and the templates into the app (`templates/`), and the kit says how each
  carried template is a design (`templates/kit/designs.ts`): its folder, the kit's folder as its
  layer, the stylesheet the templates share, one stylesheet per look, its typefaces. The record names
  the checkout's commit. Templates are not packed as design packages: they live in tinyzoo's own
  repository and change with it, so the checkout is their version.
  A template's `seed/` folder (its demo texts and photographs, about 160 MB for the twenty) is not
  copied: the account app uploads it into a new site, and the running app never reads it. Without it the
  context of all twenty templates is far below Pushbase's upload limit.

## 6. The Map and running enclosures (Keeper)

> **Dropped, 2026-12-03.** The Map was built (Keeper 0.18) and removed again in 0.19: Keeper already groups a
> shared app's sites from what each site's status says (6.2), so a record of each enclosure added nothing we
> use. Run is not built. The text below stays as the design, should Keeper ever build and deploy enclosures.

Keeper keeps watching sites as today (Watch). It gains:

- **Map** (read): every enclosure, its host list (designs, versions, tinyzoo version), the sites in
  it with their addresses, its last builds and which one is live. Sites already in Keeper are matched
  by address.
- **Run** (write, operators only, later): change a host list, start a build, deploy a build, deploy
  the previous build again, move a site to another enclosure. Containment:
  - Keeper never holds the site directory's key or any site's secrets. Placing a site is a request to
    the account app, which stays the only writer of the site directory.
  - Builds never run inside Keeper (an enclosure's build needs several GB). Keeper starts them on a
    runner and follows them. A runner is an adapter: Pushbase first (upload a build context, deploy),
    a plain Docker or SSH server later.
  - Run actions need their own role and token right, and every action is logged with who did it.
  - This changes Keeper's rule "Keeper never changes a site"; it waits for his decision.

**Built so far (branch `feat/keeper-map`):** the Map. Tables `hosts`, `host_builds`, `host_placements`,
`host_actions` (migration 0013); the host list validator (`keeper/shared/hostList.ts`); matching sites by their
status's `host` or by the enclosure's own list of addresses (`keeper/shared/placement.ts`); `/api/hosts`; the Map
and an enclosure's page in the app; MCP `list_enclosures` and `get_enclosure`; builds are recorded over the API by
whoever built them. For Run only the seam exists: the runner interface and an in-memory fake runner
(`keeper/server/run/`), off (`NUXT_RUN_RUNNER` empty), called by nothing. Details: `keeper/README.md`.

Choices made while building the Map (his to overturn):

- An enclosure belongs to one workspace (ours), but its sites may be in any workspace (a client's). A person sees a
  site in an enclosure only if they see the site; others count as "a site you do not see".
- An enclosure's id is unique in the whole Keeper, since sites name it in their status. Fine for our own Keeper; a
  hosted Keeper for others would need ids per workspace and matching by the site's own workspace.
- Members see enclosures, guests do not. Owners and admins change them (the record only: nothing runs).
- An address is on one enclosure's list at most. When the list and the site's own status disagree, the Map says so
  and believes the site.

### 6.1 Run, in detail

Status: design only. Nothing below is built except the interface in `keeper/server/run/types.ts` and the fake runner.

**The rule changes.** Today: "Keeper never changes a site." With Run: "Keeper never changes a site's content,
settings or secrets. With Run switched on, an operator may build and deploy an enclosure and ask the account app to
move a site to another enclosure." Run stays off unless `NUXT_RUN_RUNNER` names a runner.

**Who may run.**

- A new right, **operator**, a flag on a person's place in a workspace (`workspace_members.operator`). Only owners
  and admins can hold it, and only an owner gives or takes it. Nobody is an operator by default, owners included.
  A flag rather than a fifth role: roles say what someone sees; running is a separate risk on top.
- Run actions: start or cancel a build, deploy a build, deploy a previous build, move a site. Editing a host list
  stays with owners and admins: a list does nothing until a build starts.
- Tokens: the scope gains `run` (read < write < run). A run token acts only where its maker is an operator, and
  only while they are. The OAuth consent page offers "read, write and run" only to an operator.
- MCP: no run tools in the first step. Later, if he wants them: `start_build`, `deploy_build`, `deploy_previous`,
  for a run grant only, each answering with the action log line it wrote.

**The action log.** `host_actions` (built) gets the kinds `build-start`, `build-cancel`, `deploy`,
`deploy-previous`, `move-site`. Every line has who (person, and token if any), when, the enclosure (kept when it is
deleted), the build number, the runner and its own reference, and the outcome: `ok`, `refused` (no right, Run off,
the runner said busy) or `failed` (the runner's error, a sentence, never a token or a log dump). Lines are never
changed or deleted. The enclosure's page shows them; the action that changed what is live is also e-mailed to the
workspace's alert addresses.

**The runner interface** (`keeper/server/run/types.ts`, with a contract test any adapter must pass,
`test/unit/keeper-runner.spec.ts`):

| Call | Does |
|---|---|
| `startBuild({ target, list, lockfile })` | starts a build of the list; the previous build's lockfile so only what the list changed moves; `busy` while one runs |
| `build(ref)` | its state (`queued`, `building`, `built`, `failed`, `cancelled`), the versions resolved, the lockfile, the last 50 log lines |
| `cancelBuild(ref)` | stops a queued or running build |
| `deploy(target, buildRef)` | puts a built build live: the newest, or an older one again (deploy the previous build); `not-built` otherwise |
| `deployment(ref)` | its state (`queued`, `rolling`, `live`, `failed`, `superseded`) |
| `live(target)` | which build the target serves now |

A target is the enclosure's slug and the runner's own name for the place (a Pushbase environment id, an SSH target's
name). Keeper's side: `hosts` gets `runner`, `runner_ref` and `runner_token_enc` (encrypted with
`NUXT_KEEPER_SECRET`, like site tokens; never shown again); `host_builds` gets `lockfile`. A task follows running
jobs every 10 seconds while any runs (none otherwise), writes their state to `host_builds`, and sets the live build
when a deployment reaches `live`. After a deploy Keeper checks every site of the enclosure at once and again for 10
minutes; if any is down that was up before, the enclosure's page and an e-mail say so with **Deploy the previous
build** first. No automatic rollback in the first step.

**Pushbase adapter** (what Pushbase has today, section 7; nothing new asked of it):

- One Pushbase project per enclosure, with environments `production` and `staging`. Production carries the wildcard
  (`*.tinyzoo.site`) and the sites' own domains (many names per environment). Files: one storage service, a key
  prefix per site. Attaching domains and storage links is the account app's job; Keeper's token cannot do it.
- Keeper's Pushbase token is project-scoped with `project:read`, `deployment:create`, `deployment:rollback` and
  `logs:read`, nothing else (no env vars, domains, services).
- The build context is the generic app of 5.6 (`package.json`, `nuxt.config.ts`, `cms.config.ts`, `Dockerfile`,
  lockfile), made by the engine as a library call (`hostContext(list, lockfile) → files`), so Keeper runs no shell.
  The adapter tars it in memory and sends `POST /api/deployments/upload?environmentId=<staging>&preset=dockerfile`
  with the bearer token. The deployment id is the build's reference.
- Pushbase has no build without a rollout: a deployment is both. So **a build is a deployment to `staging`**
  (which also proves the app starts), and **deploy** uploads the same context with the build's own lockfile to
  `production`: the same versions, a second build of a few minutes. If Pushbase later offers to apply one
  environment's image to another, deploy becomes that call. **Deploy the previous build** uses Pushbase's rollback
  (it re-applies an earlier image without building) while that deployment still exists, else uploads the older
  build's context and lockfile again.
- States map as: `queued` → queued; `building`, `running` → building (on staging) or rolling (on production);
  `success` → built or live; `failed` → failed; `canceled` → cancelled; `rolled_back` → superseded. A 429 is
  waited out by its `Retry-After`.
- The versions actually resolved: Pushbase's log does not carry them reliably. The built app should say them: the
  status's `host` gains `build: { designs: { <id>: <version> }, tinyzoo }` (the engine thread's part); Keeper reads
  it from the staging copy once the build succeeds.
- Private design packages: Pushbase builds get no environment variables, so a registry token cannot reach the
  build. Proposal: the adapter downloads the design tarballs itself with a read-only registry token (stored in
  Keeper encrypted, never in the list) and puts them in the context as `file:` packages. No token is in the context
  or the image. The other way: CI builds the context and uploads it; then Keeper only follows.

**Docker over SSH adapter** (a sketch, for a server of our own):

- Keeper connects with an SSH key of its own to a user whose `authorized_keys` forces one command
  (`command="tinyzoo-runner",no-pty,no-port-forwarding`). `tinyzoo-runner` knows four verbs: `build` (the context as
  a tar on stdin; answers a reference), `status <ref>`, `deploy <ref>`, `live`.
- `build` runs `docker build` and tags `tz-<slug>:<number>`. `deploy` starts the new container, waits for
  `/api/health/ready`, switches the reverse proxy (Caddy or Traefik), stops the old one. The previous build is the
  older tag. Registry tokens live in that server's environment, never in Keeper.
- Smaller surface than an HTTP agent, and plain tools only (rule 1).

**Moving a site without the directory key.**

- Keeper never reads or writes the site directory. It asks the account app: `POST <account>/api/placements` with a
  credential the account app issued to this Keeper (placements only; stored encrypted), and
  `{ site, host, design, idempotencyKey, by }` where `by` is the operator's e-mail for the account app's own log.
- Before asking, Keeper checks that the target's live build carries the design. The account app checks that the site
  exists, that the target is an enclosure it knows, and that the person may move it; then it changes the row's
  `template` (the enclosure) and `model` (the design) and answers with the request's state.
- The site keeps its database and its file prefix (decision 2), so on one platform a move is that row alone. The
  enclosure picks the row up within a second. Keeper counts the move done when the site's own status names the new
  enclosure, and logs `move-site` with both enclosures.
- Moving to another platform (another database server or storage) is not a placement: it is the account app's
  archive and import, done there.

**Order, once he says yes:** (1) the operator flag, the `run` scope and the log kinds; (2) the runner columns, the
token, the follower task and the buttons, with the fake runner; (3) the Pushbase adapter, proven by the contract test
against a mocked Pushbase, then on a throwaway project with his word; (4) the placement API, account app first;
(5) a first live enclosure (section 8, step 6).

**Waiting for him:**

1. Run at all, and the rule's new wording above.
2. Operator as a flag on owners and admins (proposal), or a fifth role.
3. No run tools in MCP at first (proposal), or with a `run` grant from the start.
4. Pushbase: build on `staging` and build again for `production` (proposal, nothing new on Pushbase), or ask
   Pushbase for applying one environment's image to another.
5. Private packages: Keeper downloads the tarballs with a read-only registry token (proposal), or CI makes the
   context.
6. No automatic rollback in the first step (proposal), only a loud "Deploy the previous build".

### 6.2 Watching sites in a shared app

Keeper still watches each site of an enclosure as its own site: its address, its own status token
(another site's token gets 401), its own content, sign-ins, server errors, database and visits. What
the sites share is the process, so what belongs to the process is shown once, for the app:

- **What the status says.** In multi mode `host` is `{ id, design, build?, sites }`: the enclosure's
  id, the site's design, the enclosure's build when it names one, and how many sites the process
  serves. `instance.id` is a random id made when the process starts: every site of one process
  reports the same one. `instance` (its start, its memory against the container's limit) and `node`
  are the app's; everything else is the site's.
- **Memory.** Every site of the app reports the same process, read at different moments. Keeper
  shows the fullest reading once per app ("The shared app clients: memory at 85 % of its limit",
  with its sites), never once per site. A site's page titles it *Memory and restarts of the shared
  app* and says that every site in it shows the same. The Map's enclosure card shows the app's
  memory and when it last started.
- **Restarts.** A restart of the app is a restart of each of its sites (same start, same build).
  Keeper writes a row per site (each site's history stays right) but e-mails at most once a day per
  app and workspace, naming only that workspace's sites; *Needs you* has one row for the app.
- **Outages.** When the app stops answering, all its sites fail the same check. The incidents stay
  per site, marked with the app; the sites of one app that go down (or come back) in the same round
  of checks are one e-mail per workspace ("The shared app clients is down (5 sites)"), one row in
  *Needs you*, and one banner. A site that goes down a round later joins without a new e-mail. One
  site of the app down alone (its own database, say) is that site's incident, as before. A site's
  incident says which other sites of the app were down with it (the ones the reader may see by name,
  the others counted).
- **The MCP tools** say `app` per site and incident; `fleet_summary` lists a restart or high memory
  once per app with its sites, and `appsDown` for apps with several sites down together.

## 7. The platform (Pushbase), as it is today

Survey of 2026-11-30: wildcard names on one environment (`*.tinyzoo.site`), many names per
environment, storage keys confined to a prefix (up to 10 000 per link), builds from an uploaded
context on 4 vCPU / 8 GB machines, self-hosted GitLab connections. Certificates are issued when a
domain is attached through the API (no on-demand issuing). About 56 own-domain listeners per cluster
until ListenerSets are tried. Nothing new is needed on Pushbase for a first enclosure of a few sites.

## 8. Order of work

1. **Engine, local** (`feat/enclosures`): 5.1 to 5.6 on the generic module, with two of the simplest
   custom sites as the first designs (catch-all pages, few server pieces), then one with three
   languages, then one with its own route trees. Their repositories get no change beyond what
   `design pack` needs; work on copies or local branches.
2. **Measure**: memory and response times of one enclosure with those designs against the same sites
   alone, and the build's time and peak memory.
3. **Keeper Map** (read) beside it, on the host list format of 5.6.
4. **The kit on the generic module**, the 376 pictures unchanged. Built (10.11).
5. **Keeper Run**, after his decision.
6. **A first live enclosure** with one or two of our own sites, the old deployments kept running as a
   fallback for a week. Then the rest, one by one.

## 9. Open decisions (his)

1. One enclosure or two to start (templates, clients). Proposal: two, grouped by how often their
   code changes.
2. A site moving in keeps its current database (a database user of its own is added). Proposal: keep.
3. Keeper gets Run (section 6.1, with its own list of choices).
4. Names: Enclosure and Map, or Hosts and Placement.
5. Where our design packages live first. Proposal: the self-hosted GitLab's package registry, or
   tarballs for the pilot; nothing is tied to either.

## 10. What is built

Built on the branch `feat/enclosures`, 2026-11-30 to 12-01, local only: nothing is released, pushed or
deployed, and no site's repository was changed. Five of our custom sites were packed as designs from
copies of their folders and served by one local process, each from a copy of its own database (a
Postgres of its own on this machine, seeded from each site's `seed/`). In this section they are named
by their shape: two sites with a catch-all page only (**A** and **B**), one with three languages
(**C**), and two with their own `index`, `[...slug]` and `aktuality/[slug]` pages, the same
addresses in both (**D** and **E**).

### 10.1 The engine: `tinyzoo/designs`

A Nuxt module in tinyzoo (`packages/cms/designs/`, export `tinyzoo/designs`, experimental, off unless
an app lists it). Its option `tinyzooDesigns.designs` lists the designs, each a folder (a site's root:
`app/`, `server/`, `public/`, `cms.config.ts`) with what the site's `nuxt.config.ts` says that matters
per site (its stylesheets, `app.head`, `site`, `runtimeConfig.public`, `robots.disallow`, default
colour mode). The site directory says which site uses which design: the row's `model` is the
design's id. It runs in multi-tenant mode. The template kit is **not** on it yet (step 4).

How each piece of 5.2 to 5.4 is carried:

| Piece | How |
|---|---|
| Pages (5.2) | every design's pages are registered under `/_d/<id>/…` (names `<id>__tzd__<name>`) so Nuxt's page scan finds their macros, but the shared `routes.mjs` holds none of them: each design's routes (its own addresses and names, no prefix) are a template made from Nuxt's own `routes.mjs` template and live in the design's chunk. The router of a request (`router.options` `routes`, awaited in Nuxt's router plugin) loads the design's chunk, then uses its routes plus tinyzoo's own (the admin). The design's own `router.options` (`scrollBehavior`, `routes`) applies to its pages. The design comes from the site on the server and from `<html data-tz-design>` in the browser. `/_d/**` is excluded from the sitemap. Alone, @nuxtjs/sitemap lists the app's own static pages (`nuxt:pages`); the shared app's page list holds the designs' pages only under `/_d/`, so the designs module reads each design's static addresses (no `:param`, no catch-all, not `sitemap: false` or a robots rule in `definePageMeta`) once Nuxt has the page meta, hands them to the server (`sitemapPaths` of the design) and the design's `sitemap:input` hook adds them to the request's sitemap: a site lists its own design's pages and never another's, with no hand-made list. |
| `app.vue`, `error.vue` | the enclosure's own root draws the design's `app.vue` (loaded before anything is drawn) or a plain layout and page; the same for the error page. |
| Layouts | in the design's chunk, put into Nuxt's layout table as `<id>--<name>` when the design loads; a global route middleware (added then) gives a design's page its design's layout. |
| Components, helpers | the kit's scoping, generalised: inside a design its component names (nested folders, Nuxt's naming), `Lazy…` names, `app/composables`, `app/utils`, and `~`, `@`, `~~`, `@@` are its own. `components/global` are registered as `<Id><Name>` (`AlphaBlockHero`); `<CmsBlocks>` puts the design's id in front (provided by the enclosure, nothing changes outside one). A lookup by string cannot find the prefixed name (`resolveComponent('BlockHero')`, `<component :is="'BlockHero'">`, `'Block' + type`): `tinyzoo design pack` and `host build` warn with file and line (not an error: an imported component is fine); import the component or look it up with the prefix. |
| Share images | a design's `components/OgImage` is registered as nuxt-og-image registers a layer's. |
| `app.config` | read at build time as data (functions refused), laid over the shared one per page in the browser and per request on the server, the way Nuxt merges a site's over its layers'. tinyzoo's own server reads go through `cmsAppConfig()`. |
| Stylesheets (5.3) | each design's stylesheet is a file of its own, built with Tailwind scanning the design's folder only (`@import 'tailwindcss' source(<design>)`, a `@source` into `node_modules/<pkg>` points at the enclosure's copy), linked only on the design's pages. A design's blocks are registered by its own chunk (not as Nuxt's global components, which would put every design's component names in the shared entry). No prefetch hints for other designs' chunks or stylesheets: the build marks every chunk the shared entry cannot reach without going through a design (the design's own files, the chunks only they share, their stylesheets and libraries) as not prefetched or preloaded. |
| App plugins, route middleware | in the design's chunk, not the entry. Three shared slots (`enforce` pre, none, post) run the design's plugins; its global middleware and named middleware are added to the app when the design loads (named ones are loaded with the chunk, not lazily). |
| Server middleware, handlers | wrapped: run (or answer, else 404) only for the design's sites. |
| Nitro plugins | the plugin gets the Nitro app with its hooks guarded: a hook runs only in the work of the design's sites. Using `nitroApp.h3App` or `router` fails at start with the file and the reason. |
| `server/utils` | auto-imported in the design's own server files only (a Rollup pass before Nitro's own). |
| Runtime settings | in a design's server files `useRuntimeConfig()` and `useAppConfig()` are the site's: the design's `runtimeConfig.public` defaults, then the site's row (`public`, new), and the site's address in `cms.publicUrl`. A request's own config (`useRuntimeConfig(event)`, and the page's in the browser) is made the same per request. |
| `public/` | the file list is known at build; a request for one of them on one of the design's sites is served from the design's copy (`.output/designs/<id>/public`), others never look at the disk. An import of a public file by address from a design's template resolves to the address. |
| `site` (nuxt-site-config) | pushed per request below the site's address (which comes from the directory). |
| `robots.disallow` | per request: a site's robots.txt has tinyzoo's rules and its own design's. |
| Colour mode default | the page's colour-mode script gets the design's default (the visitor's own choice still wins). |
| Cannot be carried | the build stops with the file and the reason: two components of one name, `.client.vue`/`.server.vue` components, `server/tasks`, `process.cwd()` in a design's code, a module-level `let` in its server files, two designs answering the same handler route or naming the same share-image component or named route middleware, an `app.config` that is not data, a stylesheet that does not exist. |

What differs from 5.2 to 5.4: the design in the browser comes from `<html data-tz-design>`, not the
payload (the router is made before the payload is read). Nothing else.

### 10.2 Packages and host builds: `tinyzoo design pack`, `tinyzoo host build`

- `tinyzoo design pack [--id] [--version] [--out]` (in a site's folder) makes an npm tarball: `app/`,
  `server/`, `public/`, `cms.config.ts`, `nuxt.config.ts`, and the site's lockfile as
  `design-lock.yaml`. Its `package.json` keeps the site's dependencies, moves the framework (Nuxt,
  Vue, tinyzoo, the Nuxt modules, Tailwind, drizzle, pg) to peer dependencies, carries what the build
  needs from the dev dependencies (icon sets, the share-image renderer, TypeScript), and adds a
  `tinyzoo` field: the design's id, the Nuxt modules, what `nuxt.config.ts` sets that an enclosure
  carries (anything else is refused with the key and the reason), the tinyzoo range, and
  `checkedWith`, the exact versions the site was built with. A site without a version gets
  `0.0.0-<time>` unless `--version` is given. Nothing in the site changes.
- `tinyzoo host build <list.json>` reads a host list (`tinyzoo-host` v1, as in 5.6; designs as
  `file:` tarballs or `name` + `version` from any npm registry, registries by URL, tokens from
  `TINYZOO_TOKEN_<SCOPE>` in the environment, never written), installs the designs, copies each to
  `designs/<id>/`, writes the app (`package.json`, `nuxt.config.ts` with the union of the modules and
  their merged options, `cms.config.ts` with `defineModels`, a Dockerfile), installs, builds, and
  writes `host-build.json` (the list, the resolved versions with their integrity, the build's time)
  and `host-build.lock.yaml`, the lockfile the next build starts from. The first build starts from
  the first design's lockfile, and the packages every design names are pinned to the version the
  designs were checked with when they agree.
- Merging the designs' module options: font families united for the build (a family named twice gets
  the union of weights and subsets; each design's own stylesheets still get the faces it declares, 10.14),
  icon lists united with every design's folder scanned (the icon server bundle stays on unless every
  design turns it off), `ogImage.fontSubsets`
  united, equal-or-error for tinyzoo's own `cms` options, and the settings the build holds once decided
  per key (the table below); first-wins with a warning remains only for `fonts` and `icon` options other than
  the ones named above.
  A preloaded font is not preloaded (it would be on every site's pages). nuxt-og-image picks its
  renderers from the app's own folders when it starts, so the app declares each renderer the designs'
  share images use (one empty component per renderer).

What one build holds once cannot differ between its designs, or a site would get another's setting
("never half-works"). Every key is one of: **(a)** applied per site at run time, **(b)** a harmless
union, **(c)** the same in every design, or the build stops with the key and the designs (a design that
leaves the key out counts as different from one that sets it):

| Key | Rule | Why |
|---|---|---|
| `runtimeConfig.public` | (a) | not in the build at all: each design's values are its entry's `public`, laid over the process's settings and under the site's row, per request; the page's `window.__NUXT__.config.public` and the browser's `useRuntimeConfig().public` hold the site's own keys only |
| `robots.disallow` | (a) | the build holds every design's rules; a request's robots.txt gets `/admin` and its own design's |
| `ui.theme.colors` | (b), a design that sets none counts as Nuxt UI's default list (primary, secondary, success, info, warning, error) | colour names; a union grants nothing site-specific, and no design loses a colour it used implicitly |
| `icon.mode` | build-wide; the first design that sets it is used, with a warning naming the designs when they differ (unset = the module default) | `css` or `svg` is how the whole build serves icons |
| `linkChecker`, `skewProtection` | (b) | build or development tools: off when any design turns one off (`false` or `{ enabled: false }`), else (c) |
| `sitemap`, `seo`, `schemaOrg`, `image` | (c) | read once by the module, not per site (lists, identity, image providers would reach every site) |
| `robots.sitemap` | (b) | paths on the site's own address (`/sitemap.xml`); an absolute address stops the build |
| `robots.header`, `robots.robotsDisabledValue` | kept when every design sets the same (always in a one-site build); otherwise the module default, with a warning | they only say how a site that is not indexed is marked; whether a site is indexed comes from the site, not its design |
| `robots` (the rest, e.g. `blockNonSeoBots`) | (c) | the module reads them from the process's settings, not the request's |
| `ui.fonts` | off only when every design turns it off | it only installs @nuxt/fonts; a design that turns it off brings its own font setup, which still works with it on |
| `ui` (the rest, but `theme.colors`) | (c) | changes how the shared build draws every site |
| `ogImage` (but `fontSubsets`, united, and `defaults`, per key) | (c) | as above |
| `cms` | (c), key by key | tinyzoo's own options |
| `colorMode` | preference per design; the rest first-wins with a warning | the one remaining first-wins |

On the five local pilots the strict first version stopped the build at `ui.fonts` (one design sets
`false`, the others leave it out) and at `robots.sitemap`, `robots.header` and `robots.robotsDisabledValue`
(one design sets them). None of these carries one site's data to another, so they got the rules above;
the five build unchanged, with a warning for the robots marking options.

Why the lockfile and the pinned versions: the first host build installed newer Vite, Rolldown and
TypeScript than the sites run with, and the build broke (TypeScript 7 cannot be used by Vue's
compiler). An enclosure must run what its sites were checked with.

#### What a visitor of one site cannot learn about the others (the design's chunk and the guard)

Goal: nothing the app sends to site A's address names another design (a customer's package name) or
carries its code. How:

- **One chunk per design.** The design's whole client part (routes, layouts, app plugins, route middleware,
  global components, app.vue, error.vue, app.config, head, stylesheet addresses) is one module
  (`#build/tz-enclosure/design-<id>.mjs`) that the browser's production build emits as an entry of its own
  (`emitFile`, signature kept) and the build takes out of the manifest's entries. The shared entry
  imports no design: its registry of designs (`#tz-enclosure/designs`) is empty in the browser build and
  full only in the server bundle (and in `nuxt dev`).
- **The server names the chunk.** The page says `<html data-tz-design="<id>" data-tz-chunk="/_nuxt/<hash>.js">`
  and preloads the chunk and what it imports (`render:html`). `app/load.ts` imports it with a dynamic
  `import(url)` before the router is made (it is awaited in the router options' `routes()`, and by the
  designs plugin, whichever comes first), registers its layouts, middleware and plugin hooks, and the
  rest of the page draws as before; hydration is unchanged.
- **A file guard.** At build, a table `.output/designs/_assets.json` says which public file belongs to which
  design: the build manifest's links (imports, stylesheets, assets) joined with the names found in the text
  of every built file, then by reachability: what the shared entry reaches is shared; what only a design's
  chunk reaches is that design's (a chunk two designs use is theirs two). Nitro's static handler is wrapped
  when the server is built (a request hook cannot do it: h3 restores the path for every handler) and answers
  404, as for any missing file, on another design's site or an unknown host. Shared files are served to all.
  `ASSET_OWNERS` is written only for a production build.
- **Checked** (five-design pilot): every public file fetched on every host: 104 to 116 answer 404 per host
  (146 files belong to a design; 6 belong to all five, as only they use them), no 200 response names another
  site's id, package name, name or phone number; the black-box probe, robots.txt, sitemap, llms.txt,
  `/_payload.json`, `/__nuxt_error`, islands, og routes, 404 pages, latest.json and the builds' meta are clean.
  Every address in a page's links answers 200 on its own host.
- **What can still be learned.** That the app is a shared one: the entry's size and its shared chunks (437 of
  583 files are shared), the six files only designs use, response times, and the typefaces and font faces of
  every design (inlined into every page, see 10.8). The number of designs is not served: other designs'
  files answer exactly as a missing file does, so a guess of a hash gives nothing. A design with a very
  small or unique shared chunk is not distinguishable either. Route-rule `noScripts` pages of a design
  (not used by the pilots) would be missing from the shared list Nuxt keeps for the manifest.

### 10.3 Models may carry different plugins

Two of the five sites register the plugins consent and analytics, three also forms. tinyzoo's rule
(one-app plan 2.16) wanted the same plugins in every model. Changed for multi-model builds: the build
registers the union; a plugin shared by several models must have the same plan in each; a plugin
missing from a model may bring only what can be switched off per site (components, texts, hooks,
handlers), and its handlers answer 404 on a site whose model lacks it (checked: the forms endpoint
answers on C and 404 on A). One model behaves as before.

### 10.4 The directory row and the status

- A row may have `public`: the site's own `runtimeConfig.public` values (not secret, not encrypted).
- `/api/health/status` has, in multi-tenant mode only, `host: { id, design }`: the enclosure's id (the
  host list's, from the build; else `NUXT_CMS_TENANCY_TEMPLATE`) and the site's design. A new key of
  `tinyzoo-status` v1, for the Keeper Map.

### 10.5 What was checked

- **Same pages as alone.** For each of the five sites, the visible text of its home page, three to
  five content pages from its sitemap (C's in all three languages), its news pages (D, E), a missing
  address, `/admin/login` and `robots.txt` is the same in the enclosure as in its own build. The
  sitemap and robots.txt differ only by the site's address, which in the enclosure is the
  directory's. Public files are the same bytes. `<html lang>` follows C's languages. Each page links
  exactly its own design's stylesheet, and its share image renders.
- **Nothing crosses.** A public file of one site answers 404 on the others' hosts; D's news address
  answers 404 on E and the other way round; `/_d/<id>` answers 404; a host that is no site answers
  404. B's row with `public: { noindex: true }` gives B's pages `<meta name="robots" content="noindex">`
  and B's API answers `X-Robots-Tag: noindex` (its own server middleware reading the site's settings),
  while A's say index.
- **Status**: every site reports `host: { id: 'pilot5', design: '<its id>' }`.
- Unit specs: `designs-scan.spec.ts` (55), `host-list.spec.ts` (21), `models.spec.ts`, `cms-site.spec.ts`
  (the row's `public`), the API contract and module-state specs. Root type check clean.
- **In a browser** (Chromium, Playwright, the one app's picture tolerance, a fixed clock): home page
  and two or three content pages of each site (C's in each language, D's and E's news pages) at 1440
  and 390 px, and the home pages in dark scheme: 37 pairs against each site's own build, 30
  identical to the pixel, the rest within the tolerance except four of E at 1440 px, where only the
  arrow after its "more" links differs (see 10.8). E stays light in dark scheme, as alone (its default
  is light; the others follow the system). No console error, warning or hydration message on any
  page. A click in each site's menu changes the page without a reload, as alone.
- **Admin and sessions.** Signing in at `/admin/login` with each site's own administrator works on all
  five; each dashboard shows its own site's name, logo and content types. The session cookie
  (`__Host-tinyzoo`) is bound to its host: signed in on A, the other four ask to sign in.

### 10.6 The numbers

One machine (Apple silicon, 16 cores, 64 GB), Node 24, production builds, one build or one server at a
time, nothing else running while measuring (the first standalone round ran beside other builds; it
was measured again quietly and the numbers below are the quiet ones; they agree within a few per cent).
"Alone" is each of the five sites built and run as today, from its own lockfile (tinyzoo 1.17.0 from
npm). The enclosures were built with `host build` from the five design packages and tinyzoo of this
branch, and serve one site per design. Method of `scripts/enclosures/measure.mjs`, the one app's
(2.17): resident memory 30 s after the process answers, after the warm-up (for every site 50 rounds of
its home page, up to three content pages from its sitemap, a missing address, `/sitemap.xml`,
`/robots.txt`, `/admin/login`), and 60 s later; the home page 200 times in a row per site.

| | Alone: five sites | Enclosure, 1 design | Enclosure, 2 designs (A, B) | Enclosure, 5 designs |
|---|---|---|---|---|
| Build (`nuxt build`) | 23.6–26.6 s each, 126 s in all | 25.9 s | 22.5 s | 24.2 s and 29.6 s (35.6 s with the install) |
| Peak memory of a build | 4.2–4.8 GB each | 4.2 GB | 4.3 GB | 4.8 GB |
| `.output` | 64–76 MB each, 348 MB in all | 69 MB | 69 MB | 86 MB |
| Browser files (`_nuxt`) | 317–333 JS + 28–34 CSS each | 342 JS + 34 CSS | 339 JS + 41 CSS | 420 JS + 52 CSS |
| Process answers after start | 0.67–0.86 s each (its home page) | 0.5–1.0 s (health) | 0.5–1.2 s | 0.55 s |
| Memory 30 s after start | 315–331 MB each; 1 600 MB for five | 303–304 MB | 311–312 MB | 314–317 MB |
| Memory after the warm-up | 407–490 MB each; **2 254 MB for five** | 451 and 594 MB | 523 and 548 MB | **596 and 597 MB** |
| Memory 60 s later | 392–490 MB each; 2 131 MB for five | 451 and 593 MB | 489 and 512 MB | 586 and 595 MB |
| First answer of a site after start | 64–268 ms | 235–239 ms | A 224–242, B 120–126 ms | A 237–242, B 124–141, C 83–98, D 192–206, E 194–204 ms |

Home page, 200 in a row, median / 95th percentile (two enclosure runs each):

| Site | Alone | Enclosure, 5 designs |
|---|---|---|
| A | 28.8 / 32.2 ms | 24.0 / 28.6, 25.8 / 29.6 ms |
| B | 62.2 / 68.8 ms | 46.1 / 54.4, 46.8 / 54.6 ms |
| C | 28.9 / 34.9 ms | 26.4 / 31.5, 26.8 / 30.7 ms |
| D | 82.3 / 91.7 ms | 55.0 / 62.1, 56.0 / 62.3 ms |
| E | 206.6 / 220.1 ms | 121.4 / 130.8, 121.5 / 133.7 ms |

What it means:

- **Memory.** One process with five designs and their sites needed about 600 MB after the warm-up,
  about a quarter of the 2.25 GB the five processes need alone. The same process with one design
  measured 451 and 594 MB in two runs, so the cost of each further design is within that spread:
  at most about 35 MB per design here (the one app measured about 45 MB per template design). A
  process of one design costs about what a site alone costs, plus up to 100 MB in one of two runs.
- **Speed.** No site is slower in the enclosure; the three slower sites are faster (B, D, E by 25 to
  40 %). The cause was not looked for. Both sides ran the same tinyzoo version; the enclosure runs in
  multi-tenant mode and from one lockfile.
- **Build.** Five designs build in about the time of one site (24 to 30 s against 24 to 27 s), with
  about the same peak memory (4.8 GB), instead of five builds of 2 minutes in all.
- **Page weight.** A page of the enclosure carries the `@font-face` rules of every design's global
  typefaces: the home page of A is 187 → 230 KB of HTML, 55 → 61 KB gzipped. The design's own
  stylesheet is linked as before; a page's `prefetch` and `modulepreload` links name shared chunks only
  (checked: no other design's text in any file a page references). The shared entry still holds the
  designs' ids (the registry, the route names `<id>__tzd__…` and paths `/_d/<id>/…`, the layout list);
  hiding them needs each design's route table in a chunk of its own, loaded before the router is made.

### 10.7 What each pilot site needed

No site needed a change to be packed and served. Changes we recommend before a site moves in (for
the owner to apply in its repository):

1. **C**: its server plugin reads `runtimeConfig.public.noindex` and the address once, when the plugin
   starts. In an enclosure that is once per process, not per site: read them inside the
   `site-config:init` hook (and the `request` hook) instead. Harmless while the setting is off.
2. **All**: give `package.json` a `version` (or pass `--version` to `design pack`).
3. **B** and **C** preload their typefaces; an enclosure does not preload fonts (10.2). If that
   matters, it needs a per-design preload (not built).

### 10.8 Not done, and known gaps

- **(Done: the designs' pictures.)** A design's `public/` pictures get the smaller WebP copies a site
  built alone gets (`/_tz/img/<hash>/<width>.webp`): `host build` makes them per design (cache folder
  `node_modules/.cache/tinyzoo/images-designs/<id>`), carries them in the design's own public folder
  (served on its sites only, 404 elsewhere), and the design's pages pick them by the design's id
  (app/image/provider.ts). Not in development, where the design's folder is served as it is.
- **Share images** render for all five; A's lacks its typeface and its logo (E's has both).
  nuxt-og-image reads one app-wide stylesheet and the app's own `public/`; a share-image component
  that takes its typeface from Tailwind classes or a logo from `public/` needs the design's
  stylesheet and public folder handed to it per design.
- **(Done in 10.14: each design's stylesheets get its own faces.)** **A typeface named by two designs is merged** (the host list holds one `fonts.families` entry per
  name, with the union of the designs' weights, styles and subsets): each design's stylesheet now holds
  its own faces and fallback faces of it, but the weights and styles are still the union (a weight
  only one design uses is declared in both stylesheets, never loaded unless used). The arrow after
  E's "more" links is drawn in the system font, not Arial: the current @nuxt/fonts gives a family's
  fallback faces the unicode-range of the family (Hanken Grotesk lacks the arrow), so it falls through
  to `system-ui`. A site built alone on the same @nuxt/fonts draws it the same way; the difference
  from the older standalone builds (@nuxt/fonts 0.14, fallback faces without a range) is four arrows
  at 1440 px (about 600 pixels), and before this change the enclosure matched them only because it
  carried no fallback faces for the merged family at all.
- **noindex for a whole site** (pitch sites): the row's `public.noindex` works for the site's own
  code, but the site config's `indexable` (`NUXT_SITE_INDEXABLE`) is per process. Needs a per-site
  value (the row could carry `site` overrides).
- **Font faces per design** (done, `designs/fonts.ts`): a `global: true` family is written by
  @nuxt/fonts into one app-wide stylesheet that every page inlines (+23 KB of HTML, +3.4 KB gzipped
  per page, naming the other designs' typefaces). The host list now hands each design the names of
  its own `fonts.families` (`fonts` in its entry); once the modules are set up, the module drops
  `global` from those families (the ones the tinyzoo layer declares, the admin's, stay global and
  shared), so @nuxt/fonts resolves each where the design's stylesheet uses it and writes the faces
  (and the metric fallback faces) into that stylesheet. nuxt-og-image keeps its fonts because it
  reads `fonts.families` once, at its own setup, and keeps the names of the `global` ones (its list
  of share-image families), while @nuxt/fonts reads its options when it resolves a family; both look
  at the same objects, so the flag has to be set while the modules are set up and gone after. The
  five pilot share images are byte for byte what they were. Measured on the five pilots: a home
  page's HTML 156-208 KB instead of 179-232 KB (every page drops 23 KB, 3.1-3.4 KB gzipped), 92
  `@font-face` rules each (the admin's, shared) instead of 150, and no other design's typeface name
  in the HTML or in the stylesheets it links. Pages draw identical to the pixel against the build
  before the change (all 27 pairs except E's arrows, above). A family a design names only in a
  share-image component and in no stylesheet is not resolved any more, so share images would lose
  it: declare it in a stylesheet (a `font-family` rule) or leave it `global`. Preloads of a design's
  family are still left out (the merge drops `preload` with several designs); per design they would
  now be possible.
- Not tried: `nuxt dev` of an enclosure, a registry other than
  tarballs, the type check of each design in the enclosure (5.6 "checks every
  design (types…)": the carry checks run, the type check does not), Keeper reading `host`.
- Not built: `.client.vue` components in a design, `server/tasks`, per-design `routeRules`, range
  requests for big public files (videos), a design's own colour-mode options beyond its default.
- The fifth pilot of the brief order (own route trees) was done: D and E together. The template kit
  was not switched (step 4).

### 10.11 The templates on the designs module (step 4)

Built 2026-12-01 on `feat/enclosures`, local only. The hosted templates and custom sites are now
one kind of design: the one app (`templates/app`) is an enclosure of `tinyzoo/designs`, and a
template is a design like a custom site's, whose folder extends the kit's folder.

**What moved where.**

- The generic module gained what the kit had and it lacked: **layers** (`layers`: a design extends
  folders as a Nuxt app extends layers; a layer's pages, layouts, app.vue, error.vue, components,
  helpers, plugins, route middleware and app config are the design's unless the design has its own;
  inside a layer's files the names are the layer's; its server middleware, handlers and Nitro plugins
  are registered once, guarded for every design that extends it), **named stylesheets**
  (`stylesheets`: files of the design's that the design links itself, the kit's one per look, their
  addresses from `designStylesheets()` of `tinyzoo/designs/state`), **one stylesheet file for several
  designs** (the templates' shared one; it is not narrowed to one design's folder), the check that a
  design keeps the prefix of a site's own types (`custom_`) free, and the kit's better fonts merge
  (`mergeFontOptions`: weight ranges, default styles, Google variable axes; `tinyzoo host build`
  uses it too).
- A design's stylesheets are now linked by the server right after Nuxt's links of the entry's
  styles, where a site's own build has its main stylesheet: the cascade layers come in the same order
  as alone (before, the design's link came first, which put `properties` before `base`).
- The kit lost its copy of the machinery: `design-build.ts` (scan, component and helper scoping, block
  prefixes, handler guards), the generated `#tz-designs` registry and per-design modules, the design
  pick per request, the look stylesheets' emission. What it keeps is what only templates have: looks,
  look parts and their stylesheets (lowered as Tailwind lowers a template's `main.css`), words, blocks,
  palette, sections, seed, the stylesheet the templates share (`templates/kit/styles/templates.css`,
  moved from the one app), their checks (unique look ids, a stylesheet per look, missing parts) and
  Nuxt's `asyncContext` for them. `templates/kit/designs.ts` says how a template is carried
  (`templateDesign`, `enclosureFonts`). The kit's blocks moved to `app/components/global/`, so a
  design registers them like its own (`<Id>BlockSectionCards`, `<Id>KitLayoutHeading`).
- Each template says which design it is in `app/plugins/design.ts` (`defineTemplateDesign`: its words,
  looks, look parts by `import.meta.glob`, its own `LookEntry`). The same file serves the template's
  own build, which still builds alone (Photographer: 21 s).
- Plugins in some models only (10.3's rule) were the next wall: every client design has the plugins
  consent and analytics, no template has them. A plugin that only some models have may now bring
  anything: its Nitro plugins' hooks, app plugins, admin pages, menu items, home cards, entry panels
  and field renderers act only on sites whose model has it (the page learns the site's plugins from
  the server's payload; its admin pages answer 404 elsewhere).
- Templates in a host list: `templates: { from, designs }` (5.6). The carry checks found three
  templates' browser-only clock state and eight constant `ENTRY_PAGES`; they are marked
  `tinyzoo: shared-ok` with the reason.

**Pictures (the one app, before and after; method of one-app plan 2.17: the same kept databases,
the clock fixed at Wednesday 9.40, one font download folder for every build).** 376 pictures:
369 identical to the pixel, 7 within the tolerance, none failing
(twice: after the switch and again with the last commit, the same 7 both times). The only pictures that are not identical to the pixel are inside photographs
(Photographer, a few pixels, as in 2.17) and Development's Modrotisk look: during the reference build
Google answered two different sets of files for IBM Plex Sans (both downloaded within five seconds
and both kept in the folder), and which set a look's stylesheet gets depends on the order @nuxt/fonts
resolves the families; the font options are the same object before and after (checked). Every look's
stylesheet has the same rules as before (same rules, other order of `@font-face`), and the shared
stylesheet has exactly the rules of the old main stylesheet.

**The mixed host** (`.data/hosts/mixed.json`: the five pilot designs and all 20 templates, one
build, one process, 57 sites: one per look and the five pilots, each with its database).

- Template pictures: 376, of them 351 identical, 17 within the tolerance and 8 failing (Salon
  Zrcadlo, Shop Na háčku, Software Jeden den, Studio Tabule). Not the switch: the host's lockfile
  starts from the pilots', so the build runs their newer tools (Nuxt UI 4.13.1 instead of the
  workspace's 4.9.0, Tailwind 4.3.5 instead of 4.3.1, fontaine 1.1.0, Vite 8.4, Nitro 2.14), and the
  shared stylesheet holds other Nuxt UI classes and the look stylesheets other fallback faces (per
  weight, with a unicode range). The looks' own rules are identical.
- Client pictures: 27, of them 15 identical and 12 failing (all 7 of A's, all 5 of C's). Cause:
  a typeface named by a pilot and by templates is one @nuxt/fonts setting (10.8): A's Schibsted
  Grotesk (static 400, 500, 600) becomes the templates' variable 400 to 900, C's Bricolage Grotesque
  (600, 800) and Instrument Sans (400 to 600) become 400 to 800 and 400 to 700. D, whose typefaces no
  template names, draws as before, and so do B and E, whose Hanken Grotesk also became a variable
  face but draws the same. (Two runs of the same pilot build differ in one picture, C's dark home
  page, where two lazily loaded photographs were not there yet in one run.)
- Leaks (every public file of the build fetched on one site of each of the 25 designs, 64 325
  requests): every file answers exactly as the build's table of owners says (another design's file,
  template or client, 404 on every other design's site), no 200 answer on a pilot's site names
  another pilot or anything of the templates (kit, `data-design`, look names, `<Id>Block…`), none on a
  template's site names a pilot or another template's components; the special addresses (robots,
  sitemap, llms, payload, error pages, islands, `/_d/<id>/` of every other design) are clean. The
  five-pilot black-box probe gives what it gave before: no other site's names, sitemaps only of the own
  host, other sites' paths and `/_d/` tricks 404, sessions bound to their host, media and public
  files per site, prefetch and preload links only to the site's own or shared files.

**Numbers** (same machine; one build or one server at a time, nothing else running; memory by
`scripts/enclosures/measure.mjs`; the one app with its 52 sites, the mixed host with 57):

| | One app before (kit's own machinery) | One app after (designs module) | Mixed host (20 templates + 5 pilots) |
|---|---|---|---|
| Build (`nuxt build`, warm font folder) | 43.8 s | 49.7 s | 55.9 s |
| Peak memory of a build | 5.6 GB | 5.7 GB | 5.8 GB |
| Sites served | 52 | 52 | 57 |
| Memory 30 s after start | 391 MB | 215 MB | 342 MB |
| Memory after the warm-up | 1 342 MB | 1 293 MB | 1 135 MB |
| Memory 60 s later | 1 271 MB | 1 156 MB | 770 MB |
| First answer of a site (median, max) | 175, 390 ms | 176, 405 ms | 209, 416 ms |
| Template home page, 200 in a row (median of the sites' median / 95th) | 78.8 / 87.3 ms | 83.0 / 95.8 ms | 114.7 / 127.5 ms |
| Template home page (HTML, median) | 155 KB | 153 KB | 189 KB |

The pilots in the mixed host answer as in the five-design enclosure (10.6): A 22.4, B 44.6, C 23.7,
D 54.3, E 125.6 ms (median of 200). Memory readings of one process vary between runs by a few hundred
MB (10.6); the mixed host with five more designs and sites is not heavier than the one app. The build
is 6 s longer after the switch: the designs module reads the 20 content models and checks every
design's files (about 8 s of module setup). A template page in the mixed host is 36 KB bigger and
slower: one build has one plugin list, so the admin texts of the pilots' plugins (consent,
analytics: about 30 KB) are in every page's settings, and the pilots' SEO module adds its schema.org
block to template pages too.

**Open.**

- Typefaces per design: one @nuxt/fonts setting per family name across designs changes a design's
  faces when another design names the same family with other weights (above). Needs per-design
  family settings (a family resolved per stylesheet), or a rule that the host build refuses or warns.
- One build runs one version of each tool: a host carrying templates and client designs runs the
  newer of their locked versions, and the other side's pictures may change. Either the templates move
  to the clients' versions (and are pictured again) or a host keeps them apart.
- The host build's dependency warnings are one line per design and package (about 120 for the mixed
  host); they should be grouped.
- What one design brings for the whole build reaches every site: a plugin's admin texts in every
  page's settings (30 KB on a template page of the mixed host), the SEO modules of the pilots on
  template pages. Per-site plugin settings in the page, and SEO modules per design, are not built.
- Not tried: `nuxt dev` of the one app after the switch, the Dockerfile of a host with templates.

### 10.14 One set of versions, typefaces per design, per-site extras

Built 2026-12-01 on `feat/enclosures`, local only. The three open points of 10.11 that made the mixed
host's pictures differ.

**One set of tool versions.** The templates now use what the client designs use: Nuxt UI 4.13.1 (was
4.9.0), Tailwind 4.3.5 (was 4.3.1), fontaine 1.1.0 and fontless 1.4.0 (were 1.0.3 and 1.3.4), lucide
icons 1.2.155 (was 1.2.114). fontaine and fontless come with the one install of @nuxt/fonts the whole
repository shares, so the website, Keeper and the account move with them. Vite 8.4 and Nitro 2.14
(the host) against 8.3.8 and 2.13.6 (the workspace) still differ: they come with Nuxt's own install,
and moving them moves every app; no picture depends on them.

The one app's new pictures against the old references (376): 361 identical, 13 within the tolerance,
2 failing, both from fontaine 1.1: a fallback face now has its family's unicode range, so a glyph the
family lacks is drawn by the next font in the stack, not by the metric-matched Arial face (Studio
Tabule's arrows, Salon Zrcadlo's dots between brand names; the same cause as E's arrows in 10.8). The
icon set adds three (Medical Ciferník's door, Shop Na háčku's icon). Nothing else changed.

**Typefaces per design** (`designs/fonts.ts`, `fontsPerDesign`). A design's entry carries its own
`fonts` options (the host build passes the design's, the kit a template's), and while @nuxt/fonts
works on a stylesheet it sees only the families of the design that stylesheet belongs to, exactly as
declared: weights, styles, subsets, provider or files, Google axes. A family the design does not
declare is not there, as in its own build. How: @nuxt/fonts looks a family up by name
(`families.filter(...)`) each time a stylesheet uses it; its stylesheet pass runs inside a context that
names the stylesheet's designs, and the list answers for them. Which designs a stylesheet belongs to:
those that list it (a shared one), the design whose folder it is in, the designs that extend the layer
it is in; none for the app's own and tinyzoo's.

- A stylesheet several designs share, or none owns, that uses a family those designs declare
  differently stops the build, with the family, the designs and the file. So does a build whose
  @nuxt/fonts has no stylesheet pass, or does not read the list it is given (a newer @nuxt/fonts).
  Neither happens with the 25 designs.
- Google's answers are cached per provider setting (unifont files them under a hash of the provider's
  options), and Google does not always answer the same files. So the provider keeps the union of the
  designs' variable axes exactly as before, and a design whose axes for a family differ from it (or that
  has none) gets its own on that family. A first try moved all axes to the families: every family was
  fetched again, Google sent newer files for some, and 19 of the one app's pictures changed. Kept as a rule.
- Share images: nuxt-og-image keeps one set of faces per family name (the last one resolved), so a
  family two designs declare differently is drawn in a share image with one of their sets. Not
  checked with pictures; share images are 10.8's open point anyway.
- In the one app too, each template now gets its own faces (Wedding's Magazín: Hanken Grotesk 400 and
  500, static, where the merge gave all three templates that name it the variable 400 to 700). Its
  pictures against the new references: 376, 374 identical, 2 within the tolerance, none failing.

**@nuxt/fonts 1.2.2 (found 2026-12-02).** The module was built and proven on @nuxt/fonts 1.2.0. A host build that
resolved 1.2.2 (a design's override says `^1.2.0`) passed every check, and the clients' own typefaces were
missing in the browser: a design stylesheet held the metric fallback faces of its `global: true` families
(Bricolage Grotesque, Barlow Condensed in C) and no face of the families themselves; families that were
not global (Instrument Sans) were fine. Cause: since 1.2.1 @nuxt/fonts makes a set of the global family
names while it is set up (`globalFamilies`, before our `modules:done` drops the flag) and fontless gives a
family in that set fallback faces only, whatever the list says when the stylesheet is transformed. The
other 1.2.2 changes (the stylesheet pass lost `enforce: 'post'`, changed CSS is re-emitted under a new
name, entry-imported CSS is pinned, unused fonts are removed from the cache at closeBundle, fonts are
re-read from the cache in the client build) did not break anything here: the design's stylesheet name
the designs module records is the name in the output, and the font files are all there. The templates
declare no `global` family of their own, so they were not in this case (not built on 1.2.2 to check; the
new check below covers any build). What the code does now: (1) `releaseDesignFonts` installs, at the
designs module's own setup (it is listed before the modules that bring @nuxt/fonts), a `filter` on the
font list for the time the modules are set up: a lookup that gives the same families with and without
the flag (`filter((f) => f.name === name)`, what @nuxt/fonts does) gets the design families without it;
a lookup that asks for the flag (nuxt-og-image's) gets the real entries. It is removed at `modules:done`,
where the flag is dropped as before. (2) A build that reads its built stylesheets (Nitro `compiled`): a
stylesheet of a design that uses a family the design declares (not the layers' shared ones, not
`provider: 'none'`) outside any `@font-face` must hold an `@font-face` of that family, and every
stylesheet the pages link must be in the output; otherwise the build stops, naming design, stylesheet and
family (`fontFaceProblems`, `designs/fonts.ts`). Checked with the same site (C alone, a one-site app)
on 1.2.0 and 1.2.2: the faces of all three families are in the stylesheet, `document.fonts` has Bricolage
Grotesque 600/800, Barlow Condensed and Instrument Sans loaded, and with the first change switched off
the second stops the build on 1.2.2 with both missing families named. Not done: a refusal of an
@nuxt/fonts version outside a tested range; the two versions above are the tested ones.

**Per-site extras.** In a multi-model build a page carries the plugin settings of its own site only
(`pluginsConfigOn` in `shared/plugin-sites.ts`, applied per request by tinyzoo's site plugin): the menu
items, field renderers, home cards, entry panels and texts of plugins its model lacks are left out of the
page's public config. In an enclosure the page output of the SEO module (`designs/modules.ts`: the
packages nuxt-schema-org and nuxt-seo-utils, brought by `@nuxtjs/seo` or listed alone) reaches only
the sites of designs that list it (`modules` in a design's entry, filled in by the host build): their
app plugins run on those designs' pages, their Nitro plugins' hooks and their server handlers act for
those sites (404 or skipped elsewhere). Which designs have which is in the server's bundle only; the
server says in the page's state which of these modules are on for it (a first build put the design ids
in the shared chunk of the wrapped plugins: caught by the file sweep, fixed). The icon server bundle
stays on unless every design turns it off (a client turned it off to keep its icons out of the icon API;
for the build that sent the templates' icons from their content to the API, a newer drawing).

**Pictures** (the shared font folder, the kept databases; template clock at Wednesday 9.40; the client
pictures with the browser's clock at a Tuesday 10.00, as the references were taken in opening hours).

- The one app, new versions, against the old references: 2 failing (fontaine) and 3 (icons), see above.
- The one app with all three changes against the new references: 376, 374 identical, 2 within the
  tolerance, 0 failing.
- The mixed host's template pictures against the one app: 376 of 376 identical.
- The mixed host's client pictures against their references (the five-client enclosure): 27, 22
  identical, 5 failing, all E's cookie banner title. E declares Hanken Grotesk 400, 500 and 600; the
  title asks for 700. The five-client enclosure gave E B's real 700 (the old merge); now E's own build and
  the mixed host both make the bold from 600, the same to the pixel in that place (checked against E's
  standalone picture). A's and C's pictures are identical again.

**Leaks.** The full sweep of 10.11 on the build with all three changes but the icon rule (every public
file on one site of each of the 25 designs): every file answers as the table of owners says; the only
entries are the `/_d/<id>/` 404 pages that repeat the asked path, as before. It caught the ids in the
shared chunk (above). The icon rule changes no file's owner; the five-client probe on the final build
gives exactly what it gave in 10.11. From now on the sweep runs on a sample (two templates and the five
clients).

**Numbers** (same machine, one build or server at a time; 10.11's method):

| | One app (10.11) | Mixed host (10.11) | One app now | Mixed host now |
|---|---|---|---|---|
| Build (`nuxt build`, warm font folder) | 49.7 s | 55.9 s | 54.6 s | 59.9 s |
| Peak memory of a build | 5.7 GB | 5.8 GB | 4.5 GB | 4.3 GB |
| Sites served | 52 | 57 | 52 | 57 |
| Memory 30 s after start | 215 MB | 342 MB | 390 MB | 314 MB |
| Memory after the warm-up | 1 293 MB | 1 135 MB | 1 251 MB | 1 089 MB |
| Memory 60 s later | 1 156 MB | 770 MB | 100 MB | 684 MB |
| First answer of a site (median, max) | 176, 405 ms | 209, 416 ms | 178, 383 ms | 206, 683 ms |
| Template home page, 200 in a row (median of the sites' median / 95th; before the fix below) | 83.0 / 95.8 ms | 114.7 / 127.5 ms | 86.8 / 98.2 ms | 114.4 / 131.1 ms |
| Template home page (HTML, median) | 153 KB | 189 KB | 158 KB | 160 KB |

The clients in the mixed host answer as before (A 24.7, B 50.7, C 28.2, D 60.3, E 133.7 ms, median of
200). Memory readings of one process vary by a few hundred MB between runs (10.6; the one app's 100 MB
60 s later is the system taking pages back, not the process being small).

- **Size: met within 2.2 KB.** A template page in the mixed host is 2.2 KB bigger than in the one app
  (was 36 KB): no clients' plugin texts, no schema.org block, no canonical or og:url. What is left: about
  400 bytes of public config the clients' modules add (`seo-utils`, `nuxt-robots` versions and options),
  prefetch links to the consent and analytics admin chunks (their components are global), and an
  `og:type` tag and an absolute `og:image` address, which come from a module every design has (not the two
  scoped packages; not traced yet).
- **Speed: met, after a fix found later** (commit 48589f7a, `server/plugins/cms-0-runtime-config.ts`).
  At first a template page answered in a median 114 ms in the mixed host and 87 ms in the one app, the
  same gap as before the changes, so the texts and the SEO output were not the cause. The cause: Nitro
  made each request its own copy of the whole runtime config by reading the environment again for every
  key, and a page drawn on the server makes about 66 internal API requests, each with its own copy. The
  mixed host's config is about three times bigger (the clients' plugins' admin texts), so it paid more.
  Now the environment is read once, at start, and a request's copy is made only when something asks for
  it. Medians of 200 requests:

  | Page | Before | After |
  |---|---|---|
  | One app, Wedding | 82.5 ms | 38.8 ms |
  | One app, Individual | 62 ms | 30 ms |
  | One app, Photographer | 69 ms | 38 ms |
  | Mixed host, Wedding | 118 ms | 44 ms |
  | Mixed host, Individual | 90 ms | 34 ms |
  | Mixed host, Photographer | 93 ms | 40 ms |

  The mixed-host figures are from a patched copy of its build. The 3–5 ms left between the two come from
  copying the bigger config and from the designs plugin doing its merges again on internal requests.

  **Rebuilt at the fix (2026-12-02, a real build, not a patched copy;** tinyzoo of `feat/enclosures`
  after 6a0cf996, five fresh design packages carrying their overrides, warm font folder; the machine was
  busy, load 15–20 at the builds' start). Template home pages, median / 95th of 200, the median of each
  design's three sites: Wedding 41.4 / 47.1 ms, Individual 32.2 / 36.3 ms, Photographer 40.0 / 45.5 ms;
  all 52 template sites 41.0 / 46.8 ms. So the patched copy's figures hold. The final build (after
  4def7d71 and 1e7022ee, @nuxt/fonts 1.2.2): Wedding 38.0, Individual 29.0, Photographer 37.0 ms.

  | | Five-client app | Mixed host (57 sites) | Mixed host, final build |
  |---|---|---|---|
  | Build (`host build`, all of it / its `nuxt build`) | 54.2 / 44.1 s | 75.4 / 65.6 s | 100.8 s (load 28) |
  | Peak memory of a build | 4.1 GB | 6.5 GB | 5.3 GB |
  | Memory 30 s after start | 328–330 MB | 370 MB | 364 MB |
  | After the warm-up of every site | 652 and 677 MB | 1 316 MB | 1 696 MB |
  | 60 s later | 652 and 677 MB | 1 316 MB | |
  | First answer of a site (median, max) | | 120, 281 ms | 111, 268 ms |
  | Client home pages, median of 200 | A 12.3, B 22.5, C 14.7, D 24.0, E 38.6 ms | A 12.3, B 22.5, C 15.0, D 24.2, E 39.2 ms | |

  The clients are about three times faster than in 10.6 (24–121 ms then): the runtime-config fix. Memory
  after the warm-up is higher than 10.14's (1 089 MB) in both later builds; the final build differs from
  the one before it in its install too (two designs re-installed from scratch moved to Nuxt 4.7.1 and Nuxt
  UI 4.13.1), and each figure is one run on a busy machine. Not looked into; to measure again quietly.
  Leaks (every public file of two templates and A–E asked on the others' hosts, 2 581 files): every file
  answers as its owner says, the only entries the `/_d/<id>/` 404 pages that repeat the path. Pictures:
  the 45 template pictures of Wedding and Photographer identical to the one app's; A–D 12 of 12
  identical; E 3 failing, its cookie banner title only (above). The font tooling still gives no
  difference beyond that.

**Open.**

- A template page is 3–5 ms slower in the mixed host after the fix (above).
- Memory after the warm-up of the mixed host: 1 089, 1 316 and 1 696 MB in three builds (above).
- Vite and Nitro versions differ between the workspace and a host (above).
- Share images of a family two designs declare differently (above).
- The client picture script has no clock of its own; it got one for this run (`page.clock`), the
  references did not, so a run outside the clients' opening hours differs in their "open now" lines.

### 10.9 Decisions taken while he slept

- Section 9: 2 (a site moving in keeps its database, with a user of its own) and 5 (tarballs first,
  any npm registry by URL) were taken as proposed. 1, 3 and 4 were not needed tonight; the pilot used
  one enclosure for all five, which the plugin change made possible.
- A design's id is its package name without scope and without `-web`.
- Designs are copied out of `node_modules` into the app's `designs/` folder at build: the scoping,
  Tailwind's sources and Nitro's bundling then treat them as the app's own files.
- Font preloads are dropped in an enclosure; the first design's `colorMode` options other than the
  default are used for all (with a warning).

### 10.10 How to repeat it

`cd packages/cms && pnpm pack` (tinyzoo as a tarball); in each site's folder `tinyzoo design pack`;
a host list naming the tarballs; `tinyzoo host build <list>`; a site directory with one row per site
(`model` = the design's id, the site's own database, `config.storage.local.dir`, `config.status.token`);
start `.output/server/index.mjs` with `NUXT_CMS_TENANCY_MODE=multi`, `NUXT_CMS_TENANCY_FILE`,
`NUXT_APP_SECRET`. Measured with `scripts/enclosures/measure.mjs` (the one app's method).

### 10.12 Moving a site in and out, and the way back

Built 2026-12-01 on `feat/enclosures`, local only. Nothing is copied when a site moves: it keeps its
database, its files and its addresses. What moves is where its settings live: alone they are the
environment of its process; in a shared app they are its row of the site directory. So the way back is
the same step in reverse, and it is as quick as the way in.

**Commands** (`packages/cms/cli/host-sites.ts`, experimental):

- `tinyzoo host add-site <sites.json> --build <host build> --env <site's env file> --id <id> [--design <id>] [--host …] [--public-url …] [--dry-run]`
  makes the row from the site's own environment: `DATABASE_URL`, `NUXT_APP_SECRET` (the row's
  `secret`), `NUXT_CMS_PUBLIC_URL`, every per-site `NUXT_CMS_*` setting (files, status token, forms,
  webhooks, mail sender, sign-in with the account…), `NUXT_PUBLIC_*` as `public`. It names every other
  variable, which the shared app has once for all its sites (the cookie's name, SMTP, `NUXT_SITE_INDEXABLE`,
  …). It writes the row only when the checks pass:
  - the id and the host names are not another site's;
  - the host build's record names the design and its folder is there;
  - **the database is exactly what the shared app expects**: the build's own tinyzoo runs `tinyzoo status`
    with the design's migrations as the build carries them. Nothing may be pending (the shared app would
    migrate on the first request, and the site alone could not go back to its old build), nothing it
    does not know (the site ran a newer version), nothing out of order, and no upgrade step recorded by a
    tinyzoo newer than the build's. `--allow-migrate` lets it migrate (a new site, or one that is behind
    on purpose);
  - the files' folder is there (a bucket is named, not checked);
  - the row has a status token (Keeper) and a place for files (no default folder in a shared app).
  With `NUXT_CMS_TENANCY_KEY` set the row's secrets are written encrypted. The file is replaced whole
  (a running app never reads half of it), the old one kept as `sites.json.previous`.
- `tinyzoo host remove-site <sites.json> --id <id> --env-out <file> [--process-env <file>] [--site <site folder>] [--keep-row | --moved-to <url>] [--dry-run]`
  writes the row back as the site's env file (mode 600; `--process-env` adds the shared app's own
  settings, such as migrations at start and the cookie's name), checks the database against the site's
  own build (`--site`), and takes the row out. `--keep-row` writes the env file only, so the site can be
  started alone before the shared app lets go of it.
- Both print what they would do with `--dry-run` and never print a password or secret.

They write the JSON directory (`NUXT_CMS_TENANCY_FILE`). The directory in Postgres is written by the
account app only (6); a move there is a row the account app writes, with the same checks (built:
commits 4ef61e51, 45149378):

- The account app's operator routes (`/api/operator/enclosures/:id`, bearer `NUXT_OPERATOR_TOKEN`;
  404 when it is unset) run the checks of the CLI (`tinyzoo/host-move`, `checkMoveIn`), plus one more:
  the site's database user may CREATE in its database. Every write is a dry run unless the request
  says `dryRun: false`; a failed check answers 422 with the reasons.
- The database check needs the enclosure's build (its tinyzoo and the design's migrations). Decided:
  it runs as a one-off job of the enclosure's image (locally, for the very first move).
- Each enclosure's rows are encrypted with a key of its own, made from the directory key. A reader of
  the table still sees every row's id and hosts; row-level security is the planned fix.
- Proof, the Postgres directory against the file directory (the same build, the same rows): 39 of 39
  warm pages byte for byte the same (the only difference was the sitemap's time); 404 for an unknown
  host and by IP in both; sign-in on all five sites in both, another site's cookie 401.
- A site that is added is listed within 60–450 ms and served about 70 ms later; one that is removed
  answers 404 within about 0.95 s (the directory is polled every second).
- A comparison takes two passes: the first page of a cold site can differ from the next.

**Sessions and secrets.** An editor signed in alone **signs in again** in the shared app, and the same on
the way out. Alone, the sign-in cookie is sealed with the site's `NUXT_APP_SECRET`; in a shared app it is
sealed with the app's secret and carries a proof made with the row's `secret` (that is what keeps one
site's session from opening another). A cookie made on one side cannot be opened on the other. The row's
`secret` is the site's own `NUXT_APP_SECRET`, and `remove-site` writes it back, so a cookie made alone
before the move works again after moving out (checked), within its 14 days. Nothing else depends on the
secrets for longer than a sign-in with the account under way (ten minutes): invitations, password resets,
access tokens, the assistant's tokens and setup codes are hashes in the site's database and keep working.
Keeping editors signed in across a move would need the shared app to seal each site's cookie with the
site's own secret. Not built: it changes the sign-in of every hosted site, and one sign-in per move is cheap.

**What was checked** (a demo site made with `tinyzoo init --demo`: the starter's bakery, Czech and English,
20 entries and 5 photos from its seed, its own Postgres database and user `mv_bakery`, its files in a
folder of its own; a shared app `move1` built with `tinyzoo host build` from the site packed as a design,
already serving a second site from the same design with its own database). Each state was compared with
`scripts/enclosures/move-proof.mjs`: every address of the site's sitemap, a missing address and
`/admin/login` (status, title, description, canonical address, robots, language, visible text, links,
images), `robots.txt`, the sitemap, every file a page uses byte for byte (35, photos in every width),
signing in as the site's administrator, and every row the admin API lists (pages, news, redirects, the
site settings in both languages, the media library). The address of the site is compared as ORIGIN: the
demo stood in for a change of DNS with a change of port (4720 alone, 4721 shared).

| Step | Result |
|---|---|
| Alone, twice | the same (the comparison is stable) |
| `add-site --dry-run` | all checks pass, nothing written; `NUXT_SESSION_NAME` named as not carried |
| `add-site`, the process alone stopped | in the shared app the same as alone: 17 pages, 35 files, the admin account, the content; the status says `host: { id: 'move1', design: 'bakery' }` |
| The other site of the shared app | the demo's news address and photos answer 404 on it; the demo's administrator cannot sign in there |
| A cookie from alone, in the shared app | signed out (401) |
| A news item written in the shared app | there after moving out |
| `remove-site --keep-row` | the env file is the original one but the address (the port, standing in for DNS) |
| Started alone, then `remove-site` | the shared app answers 404 for the demo's host, the other site still 200; alone the same as in the shared app just before (18 pages with the new item, 35 files, the content); a cookie from the shared app signed out, the cookie from before the move signed in again |
| Refused (a copy of the database) | one migration behind; a migration the build does not know (and out of order); an upgrade step of a newer tinyzoo; a host another site has; a design the build does not carry |

Unit specs: `host-sites.spec.ts` (16: env ↔ row both ways, secrets encrypted and never printed, the
directory file, the checks), the CLI's usage contract, `docs/api-surface.md`.

**Checklist for the first real move in.** The site keeps running alone until the last step but one.

1. The site alone runs the tinyzoo version and the design version the shared app's build carries: the
   same commit, packed with `tinyzoo design pack`, built with `tinyzoo host build`. If not: deploy the site
   alone with them first, and let it migrate there. Its nuxt.config `site.url` (if any) is its public
   address, `NUXT_CMS_PUBLIC_URL`: a shared app, a one-site app too, takes canonicals, robots.txt and the
   sitemap from `NUXT_CMS_PUBLIC_URL` only (10.15).
2. A backup of the site's database and files (`tinyzoo backup`), kept until a week after the move.
3. Its env file, from its deployment's settings (the platform's environment variables). Not its `.env`
   from the repository.
4. The shared app's own environment has what the site needs that is per process: the session cookie's
   name, SMTP, `NUXT_CMS_MIGRATIONS_ON_START`. `add-site` names the variables it did not carry; go through
   them one by one.
5. The shared app can reach the site's database (the network, the user's rights) and its files (the same
   bucket and prefix, or the folder). The site's database user owns its database or has CREATE on it:
   the migration step at start needs that right even when nothing is pending.
6. A dry run: `tinyzoo host add-site … --dry-run` for a file directory, or the account app's operator
   route (the default is a dry run) for the directory in Postgres. Every check passes; read the row. Then
   the real run (`add-site` without `--dry-run`, or the route with `dryRun: false`) is step 8.
7. Tell the editors they will sign in once more.
8. `tinyzoo host add-site …` without `--dry-run`. The shared app reads the directory within a second; the
   site now answers from both processes, on one database.
9. Check it in the shared app before any visitor gets there: its pages with the `Host` header, its status
   (`host.design`), signing in.
10. Point the site's host names at the shared app (DNS, or the platform's domain list; a certificate for
    each own domain before the switch). Keeper keeps watching the same address with the same token.
11. Stop the site's own process once its host names have moved: two processes on one database also run
    the scheduled work twice (publishing at a set time, the image queue), so keep the overlap to minutes.
    Keep its deployment for a week, stopped, as the way back (8, step 6).

**The way out (rollback)**:

1. `tinyzoo host remove-site <sites.json> --id <id> --env-out site.env --process-env <shared app's settings> --site <the site's folder, built> --keep-row`.
2. Deploy or start the site alone with `site.env` (its kept deployment: compare its environment with the file).
3. Check it alone, then point the host names back at it.
4. `tinyzoo host remove-site <sites.json> --id <id>` (or `--moved-to <url>` when the address changed).
   The shared app answers 404 for the host names from then on.

If the shared app migrated the database (`--allow-migrate`, or a newer build since), the site alone must
run the same version or newer: step 1's `--site` check says so.

**Open (his decisions).**

- Editors sign in again on each move (above). Proposal: accept it.
- Hosted enclosures read the directory from Postgres: the move there is the account app's. Built (above):
  the account app runs the same checks, a dry run by default.
- Readers of the directory table see every enclosure's ids and hosts. Proposal: row-level security
  before a second enclosure shares the table.
- `--allow-migrate` exists for new sites and for a site that is behind on purpose. Proposal: keep it,
  never use it for a move of a running site.
- The row's `secret` is the site's own `NUXT_APP_SECRET`, so the way back keeps it. A new secret per move
  would be safer if the old deployment's settings leak, and would sign editors out of the old side for
  good. Proposal: keep the site's own.

### 10.13 In a container: the image, rollback, one site's trouble, and what Pushbase needs

Tried 2026-12-01, local only (Docker Desktop on the same machine, nothing deployed): one host build of
the five pilot designs (A to E as in 10.5), tinyzoo as committed on `feat/enclosures` at 25f49445, run
as Pushbase runs an app: read-only file system, user 65532, one CPU, a memory limit (1 GiB here), a
writable `/tmp`. Each site has its own database (copies, with a user each) and its own media: A, B and
C on S3 (a local S3 server, one bucket, a folder per site), D and E on a local volume (a folder each).
The site directory is a file mounted read-only.

**The Dockerfile.** `tinyzoo host build` writes it into the build folder; the folder alone is the
build context. As first written it could not build: the host list's `file:` tarballs (tinyzoo and the
designs) sat outside the folder. The fix copies every `file:` tarball into the folder's `packs/` and
names it `file:packs/<name>.tgz` (in `package.json` and so in the lockfile). With it the Dockerfile is:

```dockerfile
FROM node:24-slim AS build
WORKDIR /app
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 CI=1 NODE_OPTIONS=--max-old-space-size=6144
RUN corepack enable
# ARG TINYZOO_TOKEN_<SCOPE> per registry of the list (build stage only)
COPY package.json pnpm-lock.yaml .npmrc ./
COPY packs ./packs
RUN pnpm install --frozen-lockfile --ignore-workspace
COPY . .
RUN pnpm exec nuxt build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 NUXT_CMS_TENANCY_MODE=multi NUXT_SESSION_NAME=__Host-tinyzoo
COPY --from=build /app/.output ./.output
COPY --from=build /app/host-build.json ./host-build.json
USER 65532:65532
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health/ready').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", ".output/server/index.mjs"]
```

The health check asks by IP, so it is the process's (`{ ok, sites }`), not a site's. `host-build.json`
in the image says what went in. The image is 464 MB (`.output` 84 MB). The change to `cli/host.ts` and
a spec for the Dockerfile are in (ff99ece3); the image of a one-site build is in 10.15.

The CLI that writes a host build must be the tinyzoo the list names: the CLI writes the designs'
options in the shape its own `tinyzoo/designs` reads. A CLI ahead of the packed tinyzoo stopped the
build at `designs/fonts.ts`.

**What was checked in the container** (`scripts/enclosures/docker-check.mjs`, 71 checks, all pass,
also after each switch below):

- Every host serves its home page, up to three content pages from its sitemap and `/admin/login`,
  each its own; an unknown host and `example.com` answer 404; an `X-Forwarded-Host` naming a site is
  not believed.
- `/api/health/live` and `/api/health/ready` by IP answer for the process (`{"ok":true,"sites":5}`);
  `/api/health/ready` with a site's host answers for that site (`migrations: done`);
  `/api/health/status` answers with the site's own token (`host: { id, design }` the site's) and 401
  without one or with another site's.
- Sign-in at each site with its own administrator's password works (cookie `__Host-tinyzoo`); another
  site's password is refused; a session of one site gets 401 on the next.
- An upload on each site lands in its own place (A, B, C under their folder of the bucket, D and E in
  their own folder), comes back on its host and answers 404 on the next site's host.
- Uploads are staged in `/tmp` first. With the whole file system read-only and no `/tmp`, uploads
  answered 500 (the log says what to do); Pushbase gives every app a writable `/tmp`.

**The numbers** (one CPU, 1 GiB limit, Node 24 in `node:24-slim`, two runs each; the machine was busy
and short of memory, so times are slower than in 10.6, which had 16 cores and a quiet machine):

| | |
|---|---|
| Image build, Docker Desktop on this machine | 14 min 41 s and 28 min 21 s, nearly all in `nuxt build` (the same build natively: 32 s). The Docker VM has 8 GB and the machine was swapping; the install step took 5 s. With a 20 GB VM on 2026-12-02: 44 s (10.15) |
| Start: the process answers after `docker run` | 1.2–1.7 s (four starts) |
| Start: all five sites ready | 1.3–2.1 s |
| Resident memory 30 s after start | 107 and 109 MB (the container: 138 and 146 MB) |
| After the warm-up of 10.6 | 278 and 290 MB (the container: 304 and 307 MB) |
| 60 s later | 194 and 196 MB (the container: 218 and 210 MB) |
| Home page, 200 in a row, median / 95th | A 37–38 / 84–88, B 71–74 / 134–143, C 35–39 / 61–75, D 83–86 / 150–160, E 183–200 / 268–313 ms |

Linux counts less resident memory than macOS for the same process (10.6 measured about 600 MB there
after the same warm-up).

**Rollback.** Every build is an image of its own (`tinyzoo-host-<id>:<build>`), kept until deleted by
hand; switching runs another image with the same settings, no build. Tried: v1, and v2 with one
harmless visible change (a line in E's footer; v2's host build started from v1's lockfile, and only
E's package moved in it). `scripts/enclosures/docker-switch.sh <state> v2`, then `… --back`:

| | Stop the old | Ready | In all | No answer for a visitor |
|---|---|---|---|---|
| v1 → v2 | 307–363 ms | 0.8–1.1 s | 1.1–1.5 s | 1.6 s |
| v2 → v1 | 339–667 ms | 1.1–1.4 s | 1.4–2.1 s | 2.0 s |

The line was on E's pages only after the switch and gone after the switch back; the other sites were
unchanged. The steps:

1. Plain Docker: keep the image of the build that is live and of the one before (`docker images`).
   `docker-switch.sh <state dir> <tag>` stops the container (10 s for requests under way), starts the
   other image and waits for `/api/health/ready` of the process and of one site; `--back` goes to the
   one before. The state dir holds the settings (`config`, an env file) and which tag is live.
2. Pushbase: every deployment keeps its image. `deployments` lists them; the console or the MCP
   `rollback` re-applies an earlier one without a build, as a rolling update (the new container takes
   traffic before the old one stops: no gap). After it, `/api/health/status` of any site says the
   build (`host.build`, since a479cf15).
3. Before going back, compare the two builds' records (`host-build.json`): a newer build whose designs
   or tinyzoo added a database migration has changed every database it reached at start
   (`NUXT_CMS_MIGRATIONS_ON_START`). Going back over an additive migration is harmless; anything else
   needs each such database restored first. Not tried: no pilot build had a migration.

**One site's trouble** (`scripts/enclosures/blast-radius.mjs`: the other four sites' home pages one
at a time for 15–30 s, then the same while 20 loops ask one site, E; times are median / 95th):

| E has | E answers | The others, before → during |
|---|---|---|
| Many visitors (its home page) | 200, 12.5 s each (the one CPU is full) | 15–35 % slower (A 156 → 178, B 374 → 501 ms), all 200 |
| A page that throws (a block with a field of the wrong type) | 500 on that page only | 60–90 % slower (A 133 → 235, B 365 → 585 ms; the error pages cost CPU), all 200 |
| A database that refuses connections | 404 at once (see below); its ready check 503 `database: unreachable` | 20–30 % slower, all 200 |
| A database that hangs | every page after about 50 s (each query waits 10 s to connect), then 404; ready check 503 after 10 s | unchanged (A 141/233 → 129/231 ms); E holds 3 of the 30 connections |
| Its share image asked 4 000 times in 15 s (cached) | 200 in 67 ms | about 3 times slower (A 132 → 394, B 349 → 989 ms): one busy site takes the CPU |

E came back by itself within a second of its database answering again. An error thrown outside a
request (a timer, a promise nobody awaits) is caught by Nitro and logged; the process goes on.

Fixed: the JSON log line of a server error said `"site": null` for an error inside a site's request
(the hook runs after the request has left its site); it names the site now (`cms-errors.ts`, checked
on a native build of the same host).

Fixed since (commits 697bc36d, c1c79f96; the same checks again):

| E's database | Before | Now |
|---|---|---|
| Refuses connections | pages 404, the content API 500, the ready check 503 | pages, API and ready check all 503 with `Retry-After`, within 0–30 ms |
| Hangs | every page after about 50 s, then 404 | the first page 503 in 6.5 s, the next ones 503 in 0–2 ms |
| The others meanwhile | | within 3–6 % of before |
| Answers again | | E serves again about 5 s later |

How: a site's pool gives a connection 3 s (`NUXT_CMS_TENANCY_CONNECT_SECONDS`, default 3) and a
statement 30 s (`NUXT_CMS_TENANCY_STATEMENT_SECONDS`, default 30; 0 turns it off); after a failure the
site's queries fail at once for 5 s, then one request tries again; a fresh check connection tells a
slow query from a database that is gone and cuts the stuck ones. The start-up migrations run without
the statement limit (10.15). E's own page loader still hides a failed load as "no page" (10.7); the
server now answers 503 before the page is drawn, so it no longer matters for a database that is away.

Also fixed:

- **Missing files** get a plain 404 without the error page (under `/_nuxt/`, and any address no route
  takes that asks for a file): 420–490 answers/s instead of 12–20 on one CPU. The other sites stay
  within 3–8 % under 50 missing files/s. An all-out flood still slows them, so the advice stays a
  per-site rate limit or 2 CPUs.
- **Warm start** (`NUXT_CMS_TENANCY_WARM`: `data`, the default, asks each site's ready check and status
  once after the start-up sweep; `pages` draws each home page too; `off`). The first status after a
  start takes 80–125 ms on one CPU; the ~6 s first check seen before could not be reproduced.
- **`/api/health/ready`** answers 404 for a host name that is no site (a removed site no longer looks
  up to a watcher); asked by IP, as `localhost` or `[::1]` it answers for the process.
  `/api/health/live` answers under any host.

Not fixed (listed):

- **One busy site slows the others.** Tried 2026-12-02: a per-site load guard, kept on the local branch
  `feat/site-guard`, not here, because it does not do what it was for. It limits a site's top-level
  requests (page renders and API requests in separate buckets: 2 and 8 at once, a first-in first-out
  queue of 8 for at most 3 s, then `503` with `Retry-After: 2`; env `NUXT_CMS_TENANCY_SITE_PAGES`,
  `…_API`, `…_QUEUE`, `…_WAIT_MS`; never counted: a page's own requests, `/api/health/*`, static files,
  uploads, exports, sockets). Measured natively (one Node process is one thread: the event loop is the
  "one CPU"), the five-client app, 20 loops on E's home page, A–D asked one at a time, 20 s a phase:

  | | A–D during the flood, worst (median against quiet) | E's flood | A visitor of E, once a second |
  |---|---|---|---|
  | No guard | 1.28 | 8 pages/s, 2.7 s each | 200, in 2.7 s |
  | Limits 4 / 16 | 1.32 | the 20 loops fit in the queue: as no guard | 503 in 7 ms |
  | Limits 2 / 8 | 1.38 | 7.4 pages/s, 3 000 refusals/s | 503 in 7 ms |
  | Limits 1 / 4 | 1.31 | 6 pages/s, 4 600 refusals/s | 503 in 7 ms |
  | 1 / 4, the flood waits out `Retry-After` | 1.21 | 6.6 pages/s | 503 in 6 ms |

  Why it cannot get the others within 10 %: one loop alone on E, with no guard, already costs them 20 %.
  E's page takes 150–180 ms of the event loop, and Node cannot share one thread by site: any limit on how
  many E pages run at once still lets E use the thread back to back. The refusals cost CPU too (thousands
  a second). And a flood takes every freed place at once, so E's real visitors get a quick 503 instead of
  a slow page. An API flood (E's resized picture) went from 1.28 to 1.20 with the limits, E's visitors
  still served. When quiet the guard costs nothing (A 12.0 ms, E 39 ms either way). What it does give:
  a bound on how many renders, and so how much memory, one site can hold.

  What would work instead (his choice): a short cache of anonymous pages per site (a flood of one page
  then costs almost nothing), more than one process per enclosure, or a rate limit in front of the app.

  **Several processes per app, tried 2026-12-02 and not built.** The five-site image at `feat/enclosures`
  1a8de1e7, in Docker as Pushbase runs it (read-only, user 65532, writable `/tmp`) with a 2 GiB limit and
  1 or 2 CPUs. A prototype launcher (`scripts/enclosures/workers-proto.mjs`, measuring only) started the
  built server once, or as several processes: round-robin (`node:cluster`, the primary hands out
  connections), or pinned by host (sites sorted by id, `index % N`; C, D and E in one process, A and B in
  the other with two). `blast-radius.mjs` with `--pace 500` (each other site asked at most twice a
  second, so the quiet phase does not fill the CPU by itself), 20 loops on E's home page, `--visitor`,
  20 s a phase. The others' median during the flood against their own quiet median (two runs where
  there are two):

  | | A | B | C | D | E's flood | E's visitor | Memory, warm / after the flood |
  |---|---|---|---|---|---|---|---|
  | 1 process, 1 CPU | 1.52, 1.64 | 1.45, 1.53 | 1.64, 1.44 | 1.50, 1.38 | 9.2–9.7 pages/s | 2.2 s | 224 / 343 MB |
  | 1 process, 2 CPUs | 1.13, 1.22 | 1.20, 1.25 | 1.14, 1.18 | 1.22, 1.19 | 14.5 pages/s | 1.4 s | 227–231 / 338–351 MB |
  | 2 processes, round-robin | 1.76 | 1.71 | 1.58 | 1.60 | 19.2 pages/s | 1.1 s | 422 / 614 MB |
  | 2 processes, pinned by host | 0.88, 0.95 | 0.95, 0.96 | 1.31, 1.38 | 1.36, 1.31 | 15.4 pages/s | 1.35 s | 424 / 586 MB |
  | 5 processes, one per site | 0.79, 0.83 | 0.85, 1.19 | 1.69, 1.54 | 0.92, 0.67 | 15.6–16 pages/s | 1.3 s | 1 006 / 1 203 MB |

  A's quiet median was 50–56 ms with one process, 37–42 ms with two (its page alone: 18 ms).

  - **Round-robin spreads the flood over every process**: E gets more pages through and the others get
    slower than with one process on the same 2 CPUs. It adds capacity, not isolation.
  - **Pinned by host moves the slowdown, it does not remove it.** The sites in the other process are as
    fast as when quiet; the sites that share E's process are slower than with one process on 2 CPUs
    (1.31–1.38 against 1.14–1.22), because E's process has one thread of JavaScript and the one process
    on 2 CPUs had the second CPU for its helper threads. Over the four sites it comes to 1.13–1.15
    against 1.17–1.21. Only a process per site isolates them all (C stayed at 1.5–1.7 even alone in its
    process: the CPU limit is the container's, so all processes are slowed when the flood uses it up).
  - **Pinning has to route each request, not each connection.** Handing a whole connection to a process
    by the `Host` of its first request (the first prototype) did not pin: a router in front keeps
    connections open and sends requests of several sites over one (the test client does the same), so
    E's requests reached A's process. A small HTTP proxy in a front process routes each request; it
    costs 65–80 MB and about 1 % of a CPU, and has to pass the visitor's address on (the rate limits
    read it).
  - **Memory** (the container's figure): two processes and the front are about +190 MB warm and
    +250 MB after the flood (+75 %), as every process loads every site today; the front alone is
    65–80 MB resident.
  - Without `--pace` (each other site asked back to back, the CPU full before the flood) one process
    on one CPU showed 1.11–1.17 and round-robin 1.53–1.95; those runs say little about a flood and
    are not used above.

  What two processes would need to be correct (read from the code, not built). Pinned by host, the
  state of a site stays in its process: unsaved previews (`cmsPreviewDraft.ts`, a map per process),
  shared editing (a document per process: two would diverge and the last save wins), the admin's
  presence, the sign-in and form limits, and the caches cleared after an edit (sitemap, up to an hour;
  redirects 30 s; media keys 60 s; a site's own types). Round-robin needs Redis for most of these and
  loses previews even with it. Either way: the minute tasks, the warm start and the sweep run in every
  process over every site; `cms:media-sizes` has no lock, so two processes resize the same picture;
  the connection cap is per process (30 each); the status's instance id is per process (Keeper would
  see a restart on every other check) and its memory is one process's against the container's limit;
  `/api/health/sites` answers for one process; the health check reaches only what listens on the port.
  The start-up migrations are safe as they are (one advisory lock per database, `src/migrate.ts`).

  So: not built. A second CPU on the one process is the cheap step that clearly helps (1.5 down to
  1.2, E's own visitors 2.2 s down to 1.4 s, no code, no memory). The next step for a flood is the
  short cache of anonymous pages per site, or a rate limit in front; a site that is busy for real
  gets an app of its own.
- **What takes every site down**: a crash (none was found), running out of memory, and code of one
  design that blocks the event loop (an endless loop). A restart takes about 1.5 s. A hung process is
  only restarted by a liveness check over HTTP (`/api/health/live` by IP); Pushbase's readiness check
  is the port only.

**What Pushbase needs** (checklist; nothing was deployed):

- [ ] Build: the host build folder uploaded as it is (`pushbase deploy --dir <build folder> --preset
      dockerfile`): app, `designs/`, `packs/`, lockfile, Dockerfile. The build machine (8 GB) needs
      most of it: `NODE_OPTIONS=--max-old-space-size=6144` is in the Dockerfile.
- [ ] Registry tokens, if the list names a private registry: `TINYZOO_TOKEN_<SCOPE>` as build
      arguments. Pushbase passes no variables to a build today: a blocker for private registries,
      not for tarballs.
- [ ] Environment: `NUXT_APP_SECRET`; the directory in Postgres, as there are no files
      (`NUXT_CMS_TENANCY_DATABASE_URL`, `NUXT_CMS_TENANCY_TEMPLATE` = the enclosure's id,
      `NUXT_CMS_TENANCY_KEY`; only the file was tried here); `NUXT_CMS_MIGRATIONS_ON_START=true`;
      `NUXT_CMS_TENANCY_OPERATOR_TOKEN` (for `/api/health/sites`); `NUXT_CMS_TENANCY_MAX_CONNECTIONS`
      below what the Postgres server allows (default 30). Left at their defaults unless there is a reason:
      `NUXT_CMS_TENANCY_CONNECT_SECONDS` (3), `NUXT_CMS_TENANCY_STATEMENT_SECONDS` (30),
      `NUXT_CMS_TENANCY_WARM` (`data`). `NUXT_CMS_TENANCY_MODE=multi` and
      `NUXT_SESSION_NAME=__Host-tinyzoo` are in the image. `NUXT_CMS_TENANCY_FORWARDED_HOST=true`
      only if Pushbase's router does not keep `Host` (to check).
- [ ] Media: no volumes, so every site's row names S3 (`config.storage.s3`: endpoint, bucket,
      `prefix: '<site>/'`, its own key from `services keys files create <site>`). The local driver
      cannot work there. Uploads are staged in `/tmp`, which Pushbase provides; leave `TMPDIR` unset.
- [ ] Memory: the default 256 MiB is too little; five sites need about 310 MiB after the warm-up.
      Start at 512 MiB and watch `settings` (capacity) as sites move in.
- [ ] CPU: 1 to start; 2 where one site's flood must not slow the others much. Measured: a flood on
      one site slows the others 1.4–1.6 times on 1 CPU and 1.1–1.25 times on 2 (above). More processes
      do not do better on the same CPUs.
- [ ] Health: readiness stays "port open" (the process reads a file directory before it listens; a
      directory in Postgres is read after, and requests wait for it). Ask for a liveness check on
      `/api/health/live` by IP. Keeper watches each site as today: its host, its status token.
- [ ] Domains: each site's names attached to the one environment (`domains add`, certificates per
      domain, about 56 own domains per cluster: §7).
- [ ] Databases: each site's database reachable from the environment, a user each (9.2).
- [ ] Rollback: Pushbase's own (above). Keep each build's folder or at least its `host-build.json`
      and lockfile, to build an older one again.

### 10.15 A site alone is a shared app with one site (step 2 of one platform)

Built 2026-12-01 on `feat/enclosures`, local only. Decided by him: in production a site that runs
alone becomes a shared app with ONE site (a host list of one), so production runs one code path:
multi mode. Self-hosters keep the plain `nuxt build` of the site's repository, unchanged.

**Building it.** `tinyzoo host build --site [<site folder>] [--tinyzoo <version | file:spec>]`
(ebb2ad95) packs the site as a design (`design pack`), writes the host list of that one design to
`<site>/.tinyzoo-host/<id>.host.json` and builds it into `<site>/.tinyzoo-host/<id>/`. The list names
the tinyzoo installed in the site (the CLI that runs is that one, as 10.13 asks), or the `file:` tarball
the site's package.json names (a tarball before a release carries the released version number, so the
number alone would install the registry's); `--tinyzoo` names another. The plain `tinyzoo host build <that list>` builds into the same
folder again. The command says so when the site's `.gitignore` does not list `.tinyzoo-host`. The build
folder is a complete Docker build context (the patch of 10.13, ff99ece3): every `file:` tarball is
copied into its `packs/`, and the Dockerfile is the one tried in 10.13.

**Its settings: a directory of one, made from the environment** (85762d64, 9b7d1f3b). In multi mode
with neither `NUXT_CMS_TENANCY_FILE` nor `NUXT_CMS_TENANCY_DATABASE_URL`, the app serves one site made
from its own environment, read as the site reads it alone:

- the database from `DATABASE_URL` (or `NUXT_CMS_DATABASE_URL`), the secret from `NUXT_APP_SECRET`,
  the address from `NUXT_CMS_PUBLIC_URL` (optional, as alone), every per-site setting from the runtime
  config (the site's nuxt.config `cms` options with `NUXT_CMS_*` over them, exactly what alone reads),
  its public values from `NUXT_PUBLIC_*`, the files' folder `.cms-uploads` in the working directory when
  none is named;
- the content model is the build's only one (or `default`);
- it answers under every host name, IP and `localhost` included, as a site alone does (there is no
  other site to keep apart), and its ready check by IP is the site's;
- it is never unloaded when idle (`NUXT_CMS_TENANCY_IDLE_MINUTES` can ask for it);
- its id is `default`, the id single mode gives its one site.

So a self-hoster's environment stays what it is today; the image adds `NUXT_CMS_TENANCY_MODE=multi`.
Without a database address or with a short secret the start fails with a message that names both ways
(one site from the environment, or a directory). A directory file of one row (10.12's `add-site`) is
still the way when more sites are to join, or to move the site into another shared app.

What changes for the site against alone:

- **Editors sign in once more** at the switch: a session of a shared app carries the site's proof
  (10.12), a session made alone has none. The image also names the cookie `__Host-tinyzoo`.
- **The canonical address is `NUXT_CMS_PUBLIC_URL`**, never the design's `site.url` (a design's
  `site.url` is left out of a shared app on purpose: it would put one site's address on every site's
  pages). A site whose nuxt.config `site.url` differs from its public address gets its public address
  in canonicals, robots.txt and the sitemap. For the sites we run the two are the same address.
- The status says `host: { id, design, build, sites: 1 }`. The per-site limits of multi mode apply
  (connect 3 s, statement 30 s, warm start); the start-up migrations run without the statement limit
  (3dc832b4: on a connection of their own without `statement_timeout` or node-postgres'
  `query_timeout`, closed afterwards; normal requests keep the limit; unit test against Postgres).

**The same as alone?** One client site, A (10.5), built twice from the same tinyzoo tarball (at
48589f7a, with the speed fix of 10.14): alone with `nuxt build`, and with `host build --site`. Both run
one after the other on the same port with the same env file and the same copy of its database; the
one-site app gets only `NUXT_CMS_TENANCY_MODE=multi` more. Compared with `move-proof.mjs` (two passes
each), the fixed-clock pictures of 10.14 (one shared font folder) and the health routes:

| | Result |
|---|---|
| Alone against alone (two runs) | identical in everything below: the comparison is stable |
| Pages (8: the sitemap's, a missing one, `/admin/login`) | the same status, title, description, robots, language, text, links and images; the canonical address differs (below) |
| Files the pages use | 132 of 132 the same, byte for byte |
| Content (every row the admin API lists) | 23 of 23 the same; signing in works in both |
| Pictures (home at 1440, 390 and dark; two content pages at 1440 and 390) | 7 of 7 identical to the pixel (alone against alone: 7 of 7) |
| robots.txt, sitemap | the same but for the address (below) |
| `/api/health/live`, `/ready` by host and by IP | the same |
| `/api/health/status` | 401 the same without and with a wrong token; with the token the one-site app adds the `host` block |
| Response headers | the same (no cookie on either, the same cache headers) but the home page's `Link:` (the address) |

The one difference, in 8 places (7 canonicals and the `Sitemap:` line of robots.txt): A's nuxt.config
sets `site.url` to its public domain, and the test ran at a local address. Alone started with
`NUXT_SITE_URL` set to the same local address is identical to the one-site app in everything. The
one-site app's home page is 15 KB bigger (two more stylesheet links, the design's attributes on
`<html>`) and draws the same.

**Numbers** (same machine, one server or build at a time; the one-site app's two runs, then alone's):

| | A alone | A as a one-site app |
|---|---|---|
| `nuxt build`, warm font folder, quiet machine | 22.3 s | 23.4 s |
| Peak memory of the build | 4.95 GB | 4.95 GB |
| `.output` | 69 MB | 69 MB |
| `host build --site --no-build` (pack, install, write) | | about 7 s |
| Start to the first answer | 601–616 ms | 569–605 ms |
| Memory 30 s after start | 323–324 MB | 320–324 MB |
| After the warm-up of 10.6 | 477–482 MB | 483–546 MB |
| 60 s later | 479–482 MB | 485–546 MB |
| Home page, 200 in a row, median / 95th | 10.0–10.5 / 12.9–13.3 ms | 12.2–12.6 / 14.9–18.3 ms |

The 546 MB is one run (the other gave 483 MB). The one-site app's home page costs about 2 ms more (the
designs plugin's work per request, 10.14). On a busy machine the builds took 43 and 61 s.

**C, D and E as one-site apps** (2026-12-02; the three that get @nuxt/fonts 1.2 only from an override).
Built from the same tinyzoo tarball (`feat/enclosures` at c63908e6) alone and with `host build --site`,
compared as A above: two runs alone, two as a one-site app, one port, env file and database copy each.

| | C | D | E |
|---|---|---|---|
| @nuxt/fonts in both builds | 1.2.0 (the override came through `design pack`) | 1.2.0 | 1.2.0 |
| Pages, text, links, images | the same | the same | the same |
| Files, byte for byte | 316 of 316 | 50 of 50 | 98 of 98 |
| Content rows; signing in | 54 of 54; both | 14 of 14; both | 20 of 20; both |
| Pictures (home 1440, 390, dark; two pages at 1440 and 390) | 7 of 7 identical | 7 of 7 | 7 of 7 |
| Health, status (401 / 200 with the `host` block), headers | the same | the same | the same |
| Differences | robots marks (below) | 11 canonical places | 9 canonical places |
| Build, alone / one-site (`nuxt build`) | 24.9 / 24.3 s | 25.5 / 25.6 s | 24.7 / 25.5 s |
| Peak memory of the build, alone / one-site | 4.8 / 3.5 GB | 5.2 / 3.7 GB | 5.2 / 3.7 GB |
| After the warm-up, alone / one-site | 495–571 / 503–512 MB | 512–516 / 518–519 MB | 530 / 520–522 MB |
| Home page median, alone / one-site | 14.1–14.3 / 15.0–15.3 ms | 21.5–26.1 / 24.3 ms | 29.1–29.5 / 38.3–38.5 ms |

- D and E: the canonical address only (their nuxt.config `site.url` is their public domain); alone with
  `NUXT_SITE_URL` at the test address is identical to the one-site app in everything. C sets its address
  at run time in its own server plugin, so no canonical differs.
- C: the one-site app added an `X-Robots-Tag` header and wrote the admin's robots meta `noindex, nofollow`
  for `noindex,nofollow`: C's `robots.header: false` and `robotsDisabledValue` were dropped as in a shared
  app. Fixed (6a0cf996): a host build keeps the robots marks every design sets the same, so a one-site
  build keeps its site's. Built again: the robots differences are gone. One difference stays: the 404
  page's meta description is empty in the one-site app, where alone it is the `site.description` of C's
  nuxt.config (the design's `site` options reach a page through the `site-config:init` hook of the designs
  plugin; the error page's render probably finds no design there; not traced).
- E's home page is 9 ms slower as a one-site app (38 against 29 ms; its page is 151 against 140 KB), more
  than A's 2 ms. Not looked into.
- Found on the way, fixed (388f2e5a): `host build --site` named the installed tinyzoo by its version
  number, so a site that installs a tarball before a release (the same number) got the registry's tinyzoo
  in its one-site build. It names the `file:` tarball of the site's package.json now.
- Not one of the pilot sites forces @nuxt/fonts 0.14.0: A and B ask for `^1.2.0` themselves, C, D and E
  by override. The site that forces 0.14.0 is outside the pilot.
- Since then @nuxt/fonts 1.2.2 (10.14): a range resolves to it in a fresh build, and the design's typefaces
  went missing on it until 4def7d71. Which version a range gives depends on what the site had
  installed when it was packed: with the sites' lockfiles (1.2.0) the build got 1.2.0; with A and B
  installed afresh, 1.2.2. A host build is not bound to the sites' lockfiles.

**The image of a one-site build** (built at last on 2026-12-02, below). The Dockerfile `host build --site` writes is the
tested one of 10.13, with nothing specific to many designs (unit spec `host-docker.spec.ts`); the build
folder of A holds both tarballs in `packs/` and is a complete context. One `docker build` was tried:
the install step went through, and the server bundling inside Docker Desktop's VM was still running
after an hour, while the machine was swapping (27 GB of swap, load about 40). It was stopped. Native,
the same build takes 23 s; in 10.13 the five-site image took 15 to 28 minutes in the same VM on a busy
machine. To do on a quiet machine: build it, run it read-only as user 65532 with only A's env file, and
compare it with `move-proof.mjs` as above.

Tried again 2026-12-02, and not built: Docker Desktop's VM (8 GB) had 2.5 GB available and its own swap
full; the local Pushbase cluster (kind, three nodes) holds about 4.2 GB of it. A test that touches 3 GB
inside the VM took 230 s (0.17 s natively). It was tried every 20 minutes for four hours, killed after
20 s each time; it never came under 5 s, so no image build was started (the five-site image of HEAD
neither, and the container checks of 10.13 were not run again). Each try also slowed the Postgres of
the same VM for minutes. What would free it: a larger VM in Docker Desktop's settings, or the kind cluster
stopped while building. The stale image `tinyzoo-host-one:v1` (its context held a half-written tarball;
it crashed at start) is deleted.

**Built 2026-12-02**, with Docker Desktop's VM at about 20 GB (3 GB touched in 0.7 s). Both images from
`feat/enclosures` at 1a8de1e7: a fresh `pnpm pack` of tinyzoo (its files the same, byte for byte, as the
commit's; last night's tarball differed), the designs packed again with that CLI, `host build --no-build`
(the Dockerfile runs `nuxt build`). Run as in 10.13: read-only, user 65532, one CPU, 1 GiB, a writable
`/tmp`, each site's database a copy reached at `host.docker.internal`; all five sites' media on mounted
folders this time (the local S3 server of 10.13 was not set up again).

| | A as a one-site app | The five-site app |
|---|---|---|
| `docker build` | 36 s, image 430 MB | 44 s, image 456 MB |
| Checks | home, three content pages, `/admin/login` 200; signing in (a wrong password 401); live and ready by host and by IP; status 401 without and with a wrong token, the `host` block with it | `docker-check.mjs` 71 of 71 |
| Docker's health check | healthy | healthy |
| Container memory 30 s after start / after the warm-up / 60 s later | 118 / 246 / 177 MB | 145 / 294 / 202 MB |
| Home page, 200 in a row, median / 95th | 18.2 / 57.8 ms | A 18.6 / 60, B 32.4 / 81, C 20.6 / 56, D 36.2 / 100, E 65.1 / 130 ms |

The one-site app answers under any host name (by design, above), so the 404 for other hosts does not
apply to it. It was not compared with A alone by `move-proof.mjs` in the container; the native
comparison above stands.

Rollback by image tag (`docker-switch.sh`, the five-site app, today's build and the one of 10.13), twice
each way, all sites ready after each switch and the 71 checks passing after each:

| | Stop the old | Ready | In all |
|---|---|---|---|
| today's → 10.13's | 192–193 ms | 657–781 ms | 849–974 ms |
| 10.13's → today's | 191–197 ms | 644–652 ms | 835–849 ms |

The older build predates `host.build`: its status says `host: { id, design }`, today's says
`{ id, build, sites: 5 }`. Nothing broke; one trap: inside the repository's folder, `pnpm install` in a
site copy needs `--ignore-workspace`, or it installs nothing.

**Known gaps.**

- **Overrides (fixed).** Three of the five pilot sites (C, D, E) get `@nuxt/fonts` 1.2 only from an
  override in their `pnpm-workspace.yaml`, which `design pack` used to drop, so their one-site build
  installed @nuxt/fonts 0.14 and stopped at the typefaces check (10.14). Now `design pack` carries the
  site's overrides (package.json `pnpm.overrides`, `overrides`, `resolutions` and `pnpm-workspace.yaml`;
  a `$name` is resolved, local paths are left out and named) in the design's `tinyzoo.overrides`, and
  `host build` writes the designs' overrides into the app's `pnpm.overrides` (npm: plain names only).
  When two designs force different versions the first wins and the build names the other; one client
  site forces @nuxt/fonts 0.14.0, so it cannot share an app with the others until it moves to 1.2.
  Read from all six site folders; C, D and E built as one-site apps and proven (above).
- The `--site` build folder sits inside the site's folder, so Node could find a package in the site's
  own `node_modules` that the host forgot to install: a local build can pass where the image's build
  fails. The image is the honest check.
- A design package packed without `--version` is `0.0.0-<time>`: each pack is a new file name.

**Decided (by him, 2026-12-01).**

- Editors sign in once more when their site switches to a one-site app (as on every move, 10.12).
- The canonical address comes from `NUXT_CMS_PUBLIC_URL` only. Each site's `site.url` is checked against
  its public address before its switch (the checklist of 10.12, step 1).
- The `--site` build folder stays inside the site's folder (`.tinyzoo-host/`, gitignored); the image's
  build is the check that counts.
- Overrides travel with the design (b30ff51b). The client site that forces @nuxt/fonts 0.14.0 cannot share
  an app with sites on 1.2 until it moves up; it is not in the pilot.

### 10.16 The review: what was fixed, what is left, and the comparison with the release

A review of `feat/enclosures` at 1a8de1e7 (2026-12-02) found 0 high, 5 medium and 20 low findings
(each one checked by a second reader who tried to disprove it). Fixed the same day, each with a test
that failed before the fix:

| | Finding | Fix |
|---|---|---|
| M1 | A busy but healthy site was marked "database down" and its running connections cut: a caller that waited the whole connect time in the pool's queue with nothing moving tripped the gate without asking the database | The queue path runs the same fresh-connection `select 1` check as the watchdog (one check at a time, shared). Only when that check fails is the site marked down and the stuck connections cut. The start-up migration's connection is never cut. A refused database still trips within one connect time; one that swallows connections (no answer at all) trips one check later, at most two connect times |
| M2 | The one-site app ignored `NUXT_CMS_REDIRECT_HOSTS` (every site we run uses it for the 301s from its old addresses) | `redirectHosts` is one of a site's own settings: the site made from the environment reads `NUXT_CMS_REDIRECT_HOSTS`, a directory row may carry `config.redirectHosts` (and `host add-site` takes it along). The directory serves those hosts as the site, and `cms-0-hosts` answers them as single mode does: pages 301 to the public address with the same path and query; `/api/`, `/_nuxt/`, `/__nuxt`, `/_ipx/`, `/.well-known/` and every write still answer on the old host |
| M3 | The design-file guard could be passed with a trailing slash (`/_nuxt/<another design's file>.js/`), `//host/_nuxt/…` or an absolute request line | The guard's key is made with the same ufo calls as Nitro's static handler (`parseURL`, `withoutTrailingSlash`, `withLeadingSlash`, `decodePath`); the `index.html` and compressed copies are checked too |
| M4 | The account app froze during an operator add-site: the database check ran `tinyzoo status` with `spawnSync` and no time limit | An async `spawn`, 60 s, then the child's process group is killed and the check reports that it did not finish |
| M5 | Two directory rows could share one database or one files folder | A new or changed row is refused when its database (host, port and database name; the user does not matter), its local folder (the same, inside or around) or its bucket place (endpoint, bucket and overlapping prefix) is another row's: in `host add-site` and in the account app (within the rows the enclosure can open; other apps' rows stay sealed) |
| L1 | The forwarded-header strip ran after nuxt-site-config had read the header; the changeset said patch | The strip wraps the app's handler, so it runs before every `request` hook; the changeset is minor and says who notices |
| L2 | The plain 404 for missing files took `/favicon.ico` and was not documented | `/favicon.ico` keeps Nitro's blank image; the changeset (minor) says what stops working (a Vue page or route middleware redirecting an address that ends like a file). The plain answer also says `nosniff` now |
| L4 | The move check passed when `tinyzoo status` printed no `Migrations:` line | It reports that it could not read the migrations |
| L5 | `host build --out <folder>` deleted folders there | It refuses a folder with files and no `host-build.json` |
| L6 | `remove-site --process-env` copied the shared app's tenancy and database settings into the site's env | Those keys are left out and named |
| L7 | Anyone could lock the operator out (every request counted, by the proxy's address) | Only failed tokens count, by the client's address; the right token always passes |
| L8 | The guard allowed everything when its table was missing | In production it answers 404 for the build's files and logs once; the build always writes the table and stops when Nitro's static handler was not wrapped |
| L9 | A shared file naming a design's own file was only a warning | Stops the build when the build's manifest says so (a match of the text scan alone stays a warning: it can be a chance match) |
| L10 | A template folder's `.env` reached the Docker build context | `**/.env*`, `**/.git`, `**/.data`, `**/node_modules` in `.dockerignore`; the template copy skips `.env*` and `.git` |
| L11 | Masking missed `postgres://:pw@…`, an `@` in a password and `?password=`; the bucket's key id and webhook addresses were not secrets | Addresses are parsed and masked whole when they do not parse; both settings are secrets (hidden and encrypted in a row) |
| L14 | `remove-site` without `--site` took the row out though the schema check was only a note | It refuses unless `--skip-schema-check` |

**Fixed later (2026-12-03):**

- L3: a plugin only some models have lost the hooks fired outside a site (the analytics flush when the server stops) and a `hookOnce` was used up by a site without the plugin. Work that belongs to no site now reaches the handler (which does its own per-site work), and a once is used up only by a site that has the plugin. The shared app we run has the analytics plugin in all nine designs, so it was not affected.
- L12: `host add-site` and `remove-site` took no lock on the directory file, so two at once lost one write. They now hold `<file>.lock` (process id and time; a stale one is cleared) around the whole read-check-write. The file was already written by rename with mode 0600, and the app notices a renamed-in file (it compares the file's time and size every half second).
- L19: the browser kept a failed design-chunk load until reload. A failed load is now forgotten, and the page reloads once (Nuxt's own `reloadNuxtApp` guard against a loop, plus the `app:chunkError` hook).
- L20: a throw right after the database gate let a try through could keep the site at 503. Every way out of that stretch now gives the try back.

**Known, not fixed** (low, from the same review): L13 (the account app's lock is per enclosure
while host names are unique across all), L15 (one design's pnpm overrides apply to every design), L16
(a disposed pool's draining connections stop counting against the cap, at most 3 per pool for about
5 s), L17 (the shared-state scan misses some forms), L18 (a design server plugin touching `h3App` stops
the whole enclosure at start, not at build). Also noted, not counted: the one-site app gets the many-sites pool limits (3
connections, 3 s, 30 s; documented in 10.15).

**Against today's release** (the review's biggest gap: every "same as alone" proof had built both
sides from this branch). Built alone twice each, one at a time, and compared with the kit of 10.15
(pages, files byte for byte, content rows, sign-in, health, status, headers, pictures with a fixed
clock); the release side ran twice to see what is stable:

| | A (client site): release 1.17.0 from npm against a `pnpm pack` of the branch at 1f5c6a0c, A's own lockfile | Wedding (hosted template, built alone): `origin/main` 84bcc563 against the branch at 1f5c6a0c |
|---|---|---|
| Release against release | identical in everything below | identical but one resized photo and one picture (resized copies are made in the background: noise) |
| Pages (status, title, description, canonical, robots, language, text, links, images), robots.txt, sitemap | the same | the same |
| Files byte for byte | 132 of 132 | 115 of 116 (the photo that also differs between two release runs) |
| Content rows, admin account, signing in | 23 of 23; both | 15 of 15; both |
| Pictures, fixed clock (A: home 1440, 390, dark, two pages at 1440 and 390; Wedding: home in its three looks, 404, the reply form, `/admin/login` at 1440, 390 and dark) | 7 of 7 identical | 25 of 25 identical against one release run; two photo pictures differ against the other, which also differs from the first release run on exactly those two |
| Health, status 401 and 200, headers of home and sitemap | the same | the same |
| Every built file under `/_nuxt/` asked for (the designs guard) | 359 of 359 answer 200 | 481 of 481 answer 200 |
| Build, one at a time | 24.3 s / 4.90 GB against 21–24 s / 4.84–4.87 GB | 24.6 s / 5.14 GB against 18.7–19.5 s / 4.54–4.59 GB |

Every difference, each with its cause (none is a bug):

- **A missing file** (`/x.png`, `/missing.php`, `/old.pdf`, a missing `/_nuxt/x.js`) answers a plain `404 Not found` (text, `nosniff`, `X-Robots-Tag` kept) where the release drew the site's 404 page (146 KB on A). `/favicon.ico` is unchanged on both. Intended (the plain 404). A missing page keeps the site's 404 page.
- **The page data** holds one more entry (`$scms-plugins-on`, 22 bytes on A). Intended (the plugins per model).
- **The status** has `instance.id`. Intended.
- **X-Forwarded-Host / Forwarded**: on the template run without a public address, the release wrote `evil.example` from a made-up header into the `Link:` header, the page data, robots.txt's `Sitemap:` line and the sitemap's error page; the branch ignores it. With a public address set (A, and every site we run) neither side uses it. Intended (the strip).
- **A's bundle**: client JS +662 bytes (the global route middleware), CSS identical, `.output` +0.7 MB (two new server-side dependencies); A's home page's fallback `@font-face` rules come in another order (the same 47; a rebuild alone does that). Lockfile: only tinyzoo changes; three optional peers move inside snapshot names (`oxc-parser`, `ioredis`, `magic-string`). The real upgrade should be tried once from the registry, which may resolve those peers differently.
- **The template**: @nuxt/ui 4.9.0 → 4.13.1 and tailwindcss 4.3.1 → 4.3.5 (the bump); its looks and texts in the main bundle (19 more JS files, 4 more `modulepreload` and 45 more `prefetch` links per page); entry CSS +9.6 %; the home page's HTML 157 → 171 KB, of which 9.7 KB is a `unicode-range` on the 40 fallback faces (below). No picture differs.
- Runtime config read once at start: nothing to see, as expected.

The fallback faces' `unicode-range` comes from fontless 1.4.0 (a dependency of @nuxt/fonts 1.2.0),
which the lockfile took in when the templates moved to the client sites' tool versions (25f49445);
the release has 1.3.4. A fallback face then covers only the characters its family has (10.8 notes the
same for E's arrows). Left as it is: no picture differs.

### 10.17 The release from npm, and a shared app on Pushbase

Tried 2026-12-02 with tinyzoo 1.18.0 as published on npm.

**The upgrade from the registry** (A, 10.5: a copy of its folder with its own lockfile, `pnpm up tinyzoo@1.18.0
@tinyzoo/client@1.18.0`, then `tinyzoo upgrade`; compared with its 1.17.0 build with the kit of 10.15 and 10.16):

| | Result |
|---|---|
| `tinyzoo upgrade` | `package.json` and the lockfile only; no schema change |
| Type check | one error, the same on 1.17.0 (a component of the site, not tinyzoo) |
| Lockfile | 2 145 lines of diff (the tarball install of 10.16: 1 012). The registry install also took newer versions inside their ranges: `@tiptap/*` 3.34.0 → 3.35.1 (about 33 packages), `@hocuspocus/*` 4.8.0 → 4.9.0, `ioredis` 6.1.0, `nodemailer` 10.6.2, `@nuxtjs/sitemap` 9.3.0, `image-size` 2.3.0 and a few more; five packages added beside an older copy (`@nuxt/kit` 4.7.1, …). The three optional peers of 10.16 move here too |
| Build | 25.2 s, 4.59 GB peak (1.17.0: 24.3 s, 4.90 GB) |
| Pages, files byte for byte, content rows, sign-in | 8 pages, 132 of 132 files, 23 of 23 rows; the same |
| Pictures with a fixed clock | 7 of 7 identical |
| Health, status, headers | the same but the intended differences of 10.16 (`instance.id`; the sitemap's cache counter) |
| Every built `/_nuxt/` file | 359 of 359 answer 200 |
| Bundle | client JS +2.7 KB (10.16 predicted a few hundred bytes; the newer packages above), CSS the same, `.output` +3.6 MB |

Every difference is one of 10.16's intended ones.

**The shared app on Pushbase.** A host build of tinyzoo 1.18.0 from the registry, three hosted templates
(Photographer, Wedding, Trades, from the release commit's checkout) and A packed as a design, deployed as
it is (`pushbase deploy --dir <build> --preset dockerfile`) to a new project: 2 CPUs, 768 MiB, the
platform's read-only file system with a writable `/tmp`, password protection with `/api/health` left open.
The directory in Postgres (the first time outside a laptop): `tenant_sites` in a database of its own,
read by a role that may only read it, rows encrypted with `NUXT_CMS_TENANCY_KEY`. Each site has its own
database and user on the workspace's shared Postgres (A's: a dump of its content), and its own folder in
one bucket with a key that sees only that folder (`services keys … create <folder>`; A's files copied in).
The templates were seeded over HTTP into the running app.

A Pushbase app has one platform host name (`<project>.pushbase.app`; a second one is refused, other names
need DNS). So the sites took turns on that name: a directory write moves the name to another site.

| | Result |
|---|---|
| Upload (154 MB, all templates' seed photographs included) | 40 s |
| First deploy (image build and rollout) | 4 min 10 s |
| Every site, in turn: home, sitemap pages, robots.txt, `/llms.txt`, a missing page 404, a missing file plain 404, `/admin/login`, a picture from its own bucket folder, live and ready, status 401 without a token and with another site's, 200 with its own (`host.design` its own), signing in, a wrong password 401 | all pass (A 22 of 22, each template the same) |
| Sessions across sites, on the same host name and cookie name | each site's session 401 on each of the others |
| The name moved to another site (a directory write) | 1.5–3.7 s until the new site answers, the write through a tunnel included |
| No site for the name | pages, ready and the sitemap 404; `/api/health/live` 200 |
| The name in A's `config.redirectHosts` | pages, robots.txt, the sitemap and `/llms.txt` 301 to A's public address with path and query; the API, `/_nuxt/`, `/.well-known/` and a sign-in answer on the old name |
| A directory naming one host twice | refused; the last good directory stays (logged) |
| A site added while running (an empty database) | served 1.3 s after the write, migrations included; removed: 404 within 0.95 s |
| A site whose database refuses (wrong password) | 503 in 70 ms; the others untouched |
| Restart (`pushbase restart`) | new instance within seconds; 190 of 190 requests during the roll answered 200, the slowest 2.6 s (the first page of a cold site) |
| Redeploy (the same folder) | 1 min 52 s in all (upload 38 s, build and rollout 73 s); 246 of 246 requests 200 during it, the slowest 2.9 s |
| `X-Forwarded-Host` / `Forwarded` sent by a client, with `NUXT_CMS_TENANCY_FORWARDED_HOST=true` | no effect: the gateway keeps `Host` and a client cannot pick a site. The setting is not needed on Pushbase |
| `/api/health/sites` with the operator token | answers on the platform host name |
| Memory after the warm-up, the seeding and a flood | 233–247 MB resident (the status); the platform's peak 394 MiB of 768 MiB (51 %) |
| CPU (the platform, 24 h) | peak 0.69 cores (5-minute average), throttled 4.9 % of the time |
| Page time, A, the median of five, against A's own live app (1 CPU, Node 22) | 185–221 ms against 395–434 ms to the first byte |

**A flood of one site** (20 loops on the Trades home page for 20 s, after a quiet 20 s): 4.7 pages a second,
each in 5.4 s (median); all 200. Meanwhile the process's own `/api/health/live` went from 25 to 82 ms
(median) and the site's `robots.txt` from 29 to 49 ms. The other sites' pages could not be timed during
the flood: they need a host name of their own (above). The local measurement of 10.13 (1.13–1.25 times
slower on 2 CPUs) stands until then.

**Found.**

- **A host name that moves to another site keeps the old site's sitemap for up to an hour.**
  @nuxtjs/sitemap caches by host name; `invalidateSitemap` clears it only on a content change. Seen when
  the name went from one site to the next: the next site served the first one's `sitemap.xml` (the same
  bytes, `x-sitemap-cache-remaining` counting down). A name changes sites when a site is removed and
  another takes its name, or on a move between enclosures that keeps the process. Fixed: the directory clears the
  cached sitemaps and `llms.txt` files (`clearCachedByHost`) when a reload gives a name to another site or takes it away.
- `NUXT_SESSION_PASSWORD` is no longer read (the log says so); the sites still carry it. Harmless.
- The pages of a site are about twice as fast here as on its own app; not looked into (2 CPUs and Node 24
  against 1 CPU and Node 22 are the obvious differences).

**Not done, and why** (what the Pushbase CLI cannot do; the console can):

- **Rollback to the previous deployment**: the CLI has no rollback (the console or the platform's MCP
  `rollback`). A redeploy was timed instead.
- **Several host names on one app without DNS**: refused for `*.pushbase.app`; another name needs a DNS
  record (and a domain proof) per name, or a wildcard name. Until then the flood cannot be timed site
  against site on the platform.
- **Removing a domain, stopping an environment, deleting a project or a service**: not in the CLI. A
  site's switch to a new project (moving its domain from the old project to the new one, and back) and
  stopping the old one are console steps today.
- **Liveness on `/api/health/live`**: the platform's liveness check is TCP only and not configurable, so
  a hung event loop with an open port is not restarted.
- Keeper: the app was added and removed again (uptime and the certificate only; no status token was
  handed over). Keeper sees the site that has the name at that moment, through the open `/api/health`.

**The Pushbase checklist of 10.13, as it went:**

- [x] Build: the host build folder as it is, `--preset dockerfile` (deploy it from outside a git
      checkout: inside one, an ignored folder packs as "nothing to deploy").
- [x] Environment: `NUXT_APP_SECRET`, `NUXT_CMS_TENANCY_DATABASE_URL` (a read-only role),
      `NUXT_CMS_TENANCY_TEMPLATE`, `NUXT_CMS_TENANCY_KEY`, `NUXT_CMS_TENANCY_OPERATOR_TOKEN`,
      `NUXT_CMS_TENANCY_MAX_CONNECTIONS` (20), `NUXT_CMS_MIGRATIONS_ON_START=true`, `NUXT_SITE_INDEXABLE`.
      `NUXT_CMS_TENANCY_FORWARDED_HOST` stays unset.
- [x] Media: one bucket, a folder and a folder key per site, `prefix: '<folder>/'`, delivery `proxy`.
- [x] Memory: 768 MiB holds four sites with room (peak 51 %); 512 MiB would do for four.
- [x] CPU: 2.
- [ ] Health: liveness over HTTP is not offered (above).
- [ ] Domains: one name per app without DNS (above).
- [x] Databases: a database and user each on the shared server; a project not linked to a Postgres
      server still reaches it over the network (a wrong password came back as such, not as a timeout).
- [ ] Rollback: console only (above).

### 10.18 A repeatable build and deploy

**The problem.** The host build folder is the Docker build context, and with nine designs it was about 510 MB:
the designs' tarballs in `packs/` (250 MB) and every design unpacked again in `designs/` (262 MB). Two designs
carry big public files (one 128 MB of photos, one 79 MB of videos). Pushbase refuses an upload above roughly
150 to 230 MB. The workaround of 10.17 was a hand-edited copy of the folder: `designs/` left out and unpacked in
the Dockerfile, the two big tarballs downloaded in the Dockerfile from the build bucket. It worked, and nobody
could repeat it.

**What the platform allows** (its docs): the build has no environment variables and no build secrets; storage is
S3 compatible with private objects only (no public object, no bucket policy); a signed GET address (SigV4) lives 7
days at most. So an address that never expires is impossible without putting a credential into the upload. And
the big files cannot be left out of the build to be served from storage later: the designs module makes the
smaller copies of a design's public pictures during `nuxt build` (`prepareStaticImages`).

**What was decided.**

1. `designs/` is never in the context. The build writes `host-designs.mjs` (plain Node, the id of each design with
   its package name) and the Dockerfile runs it after the install: it copies the real folder of each installed
   package to `designs/<id>`, without any `node_modules` and with links followed, as step 3 of the build does
   here. `.dockerignore` names `designs` (the root folder only; a template's own folder under `templates/` can
   have one).
2. `tinyzoo host context <build> --out <dir> [--fetch-over <size>]` writes a context with only what the
   Dockerfile needs. A pack at or above `--fetch-over` is uploaded to the build bucket under
   `packs/<sha256>/<file>` (once: not again when the object is there) and the Dockerfile downloads it before the
   install with a signed address, checking the sha256 (and the lockfile's integrity checks it again). The
   links expire by design (`--hours`, 24 by default, 168 at most), so the context is made right before each
   deploy, not kept.

**The sequence** (a folder outside any git checkout for the deploy: 10.17 found an ignored folder inside one
packed as "nothing to deploy"):

```
tinyzoo host build clients.host.json --out build/clients          # resolves, locks and builds once here: the check
export TZ_BUILD_S3_ENDPOINT=… TZ_BUILD_S3_BUCKET=… TZ_BUILD_S3_REGION=… \
       TZ_BUILD_S3_ACCESS_KEY_ID=… TZ_BUILD_S3_SECRET_ACCESS_KEY=… TZ_BUILD_S3_FORCE_PATH_STYLE=true
                                                                   # the build bucket's key (a storage link with --key TZ_BUILD_S3)
tinyzoo host context build/clients --out deploy/clients --fetch-over 50MB
npx -y pushbase@0.4.1 deploy --dir deploy/clients --preset dockerfile --project <project> --env production
```

A download that fails in the build stops it and says so ("the link is older than the --hours it was made for:
make the context again with `tinyzoo host context`"). The addresses are in the context's Dockerfile, in the build
stage only: the image has none. The context holds signed addresses, so it is not kept in version control.

**Tried on the real nine designs** (the live list of 10.17, this branch's tinyzoo packed from `packages/cms`;
MinIO standing in for the bucket; the databases restored from the local copies):

| | Result |
|---|---|
| `host build` (install and `nuxt build`, warm package store) | 118 s in all (108 s of it `nuxt build`) |
| The old context (`packs/` + `designs/` + the app) | 513 MB |
| `host context` without `--fetch-over` | 231 MB: `designs/` gone, a warning names the three biggest packs |
| `host context --fetch-over 50MB` | 23.8 MB, 24 files: the two big packs (128.2 MB and 79.1 MB) went to the bucket (the whole command took 2 s on a local MinIO, one PUT each) |
| `docker build` of that context | 3 min 7 s, image 1.12 GB |
| `designs/` in the build stage against the local build | 966 files, byte for byte the same (sha256 of every file) |
| Home page of each of the 9 sites by its host name | 9 of 9 answer 200 |
| A big public file of each big design | the photo (19.8 MB) and the video (10.3 MB) answer 200, sha256 the same as in the tarball |
| Run as production (`--cpus 2 --memory 1g --read-only --tmpfs /tmp --user 65532:65532`) | healthy, 156 MiB with the nine sites warm |

A single PUT of the 128 MB pack worked against MinIO; no multipart upload was written. Whether Pushbase's storage
accepts a single PUT of that size is not tried (the cap there is not documented); the context step says what the
bucket answered if it does not.

**Not done.** A multipart upload (not needed for the size tried). Pruning old packs in the bucket (the objects are
named by their hash and are not removed). A link longer than 7 days is not possible on the platform.

### 10.19 The page cache

In a shared app all the sites share one Node event loop, and one page costs 150 to 180 ms of it (10.13,
"Not fixed": a flood on one site made the others 1.13 to 1.5 times slower; a per-site concurrency guard
did not help). So a page that anonymous visitors ask for is kept for a few seconds per site, with
Nitro's own cache (`defineCachedEventHandler` and its storage), not one made by hand. Measured: below.

**What is kept.** The HTML of a page as the renderer made it, in memory, under its site, its host names and
its path. With `swr`, after `maxAge` (10 s) the next visitor still gets the kept page and one render
refreshes it in the background: a flood costs at most one render per page per 10 s. An entry older than ten
minutes is dropped by the store, so a quiet page is never shown hours old. Nitro already refuses to keep a
response that sets a cookie, says `private`, `no-store` or `no-cache`, or varies on a header outside
`varies`; a kept render also sees only the headers `host`, `x-forwarded-host` and `x-forwarded-proto`
(no cookies, no authorization).

**How it is put in.** Route rules cannot do it: Nitro applies them per handler at start-up with a key
without the host (two sites would share entries), and they cannot carry functions. Instead `module.ts`
replaces Nuxt's renderer (`nitro.options.renderer`, the `/**` handler) in a production build with a small
virtual module that wraps it (`server/utils/cmsPageCache.ts`); `nuxt dev` is untouched. The decision is the
wrapper's own, made before Nitro's handler: a request that may not be served from the cache goes to the
original renderer with the real request, as it always did (a bypass inside Nitro's handler would render it
with the stripped request, which is why it is not used). The error page and the island renderer are left
alone. The store is a small unstorage driver mounted at `tz-page-cache` by a Nitro plugin.

**Who is served from it** (`server/utils/cmsPageCacheRules.ts`, the first rule that holds decides):

| Bypass when | Why |
|---|---|
| the cache is off for the site, the site has no state `active` or `read-only`, or there is no current site | the settings below; a paused or moved site answers before the renderer anyway |
| the method is not GET or HEAD | writes are never answered from memory |
| the path is `/admin`, `/api/`, `/_nuxt/`, `/__nuxt…`, `/_ipx/`, `/_tz/`, `/.well-known/` or ends in `.md` | not the website's pages: signed-in, per-request or served by their own handlers |
| there is an `authorization` header, or `x-ai-ready-internal` | a token holder's page; nuxt-ai-ready asking for HTML to make Markdown |
| there is a cookie other than `tz_consent`, `_ga`, `_ga_*`, `_gid`, `_gcl_*`, `_fbp`, `_fbc` | see below |
| the query holds anything but tracking parameters (`utm_*`, `fbclid`, `gclid`, `gbraid`, `wbraid`, `msclkid`, `mc_cid`, `mc_eid`, `_ga`, `_gl`, `igshid`, `ttclid`, `yclid`) | `?preview`, `?embed=builder`, `?page=2` and the like may change the page |
| a route rule says `cache: false` | lets one site take a path out |

The cookie rule is the one that matters. A design's render may read any cookie (one client design reads its
own "look" cookie while it renders), and the sign-in cookie decides what an editor sees. Nobody can know
which cookie a render reads, so the safe default is an allowlist of cookies that no render reads: the consent
cookie (the banner and the tracker read it in the browser) and the ones advertising and measuring tools set.
Any other cookie, known or not, means the request is not served from the cache and its page is not kept. A
visitor with no cookie at all, the kind a flood is made of, is served from it. A design whose pages set a
cookie on every visit (a default for its "look") is never kept: Nitro refuses a response with `Set-Cookie`,
and the page costs what it did.

**The key.** `t<site hash>g<generation>k<hash>`: a short hash of the site id, the site's generation, and a
hash of the host, `x-forwarded-host`, `x-forwarded-proto` and the path without its query (the tracking
parameters are the only query that gets this far). Only word characters, because Nitro deletes every other
one from a custom key. Two sites, or two host names of one site, never share an entry.

**Edits show at once.** A process-wide counter hands out generations and is never reset, so a site loaded
again can never get one an older instance had. A site's generation moves on:

- on every change the site reports (`applyChangeLocally`, saved here or heard from another replica; any
  entity, because a menu or the settings show on every page), which also drops the site's entries from the
  store at once;
- after every successful write to `/api/cms/**` of the site (not sign-in): catches what does not go through
  the changes (a replaced picture, the site's settings, an import, `tinyzoo push`). It runs on Nitro's
  `beforeResponse` and `afterResponse` hooks, the first one so that the next request of the same client does
  not race it;
- when a site instance is made (a changed row of the directory, a site loaded again after idling);
- when the directory moves a host name to another site: every site.

A page whose publish time passes shows within `maxAge`. A render that was under way when the generation
moved is stored under the old key and never asked for again.

**What a visitor sees.** The same page and headers as before, plus `x-tinyzoo-cache: hit | miss | bypass`,
an `etag`, `last-modified` and `304` answers (a `304` carries no `x-tinyzoo-cache`). Nitro replaces
`cache-control` of a kept response with `s-maxage=…, stale-while-revalidate`, which would tell a CDN in
front to keep HTML; the wrapper drops Nitro's writes of it, carries the renderer's own value through the kept
entry in an internal header and puts it back, so the page has the `cache-control` it had before (or none).
`hit` is a page served from memory (a stale one too, while a render refreshes it); `miss` is a page this
request rendered.

**The limits.** The store is memory only (the platform's file system is read-only, and a memory cap is the
point): 64 MB for the process, 16 MB per site, least recently used first, and one site filling its share
never evicts another's pages (the site hash in the key says whose an entry is). A page larger than a site's
share is not kept. Sizes are string lengths, since unstorage serializes before the driver sees a value.
`/api/health/sites` shows per site the hits, misses and bypasses since the process started, and the pages and
bytes kept now.

**Settings.** `NUXT_CMS_PAGE_CACHE` (unset: on in a shared app, off for a site alone; `false` or `off`: off
for every site; `true` or `on`: on for a site alone too), `NUXT_CMS_PAGE_CACHE_MAX_AGE` (10 s),
`NUXT_CMS_PAGE_CACHE_MB` (64), `NUXT_CMS_PAGE_CACHE_SITE_MB` (16). A site's own row of the directory:
`config.pageCache`, `false` to opt the site out, or `{ "maxAge": <seconds> }`. It is one of the settings a
site inherits from the process when its row has none, and `host add-site` carries it from the site's own
`NUXT_CMS_PAGE_CACHE`; `remove-site` writes it back as `NUXT_CMS_PAGE_CACHE` (and `…_MAX_AGE`). The process
switch `off` wins over a row.

**Measured** (2026-12-03). The nine designs of the live list, built with `host build` and `host context`
from this branch, in Docker as the platform runs them (`--cpus 2 --memory 1g`, read-only, user 65532),
local copies of the sites' databases. One image, the cache switched off with `NUXT_CMS_PAGE_CACHE=off`.
The flooded site (G) is the one with the slowest home page (83 ms alone); the other eight sites' home pages
are asked by one loop each at most every 500 ms, 20 s quiet, then 20 s with the flood (`blast-radius.mjs`,
the parameters of 10.13). Medians of the other sites, in ms:

| | Cache off, run 1 | Cache off, run 2 | Cache on, run 1 | Cache on, run 2 |
|---|---|---|---|---|
| The others, quiet | 143–322 | 65–162 | 12–26 (I: 57) | 19–25 (I: 56) |
| The others, during 20 loops on G | 145–314 | 156–345 | 53–58 (I: 323) | 51–54 (I: 292) |
| G's flood: pages a second, median | 4.0, 5.6 s | 4.1, 4.8 s | 440, 39 ms | 484, 38 ms |
| A visitor of G (once a second), median | 6.4 s | 5.4 s | 86 ms | 79 ms |

Without the cache the eight quiet loops alone (16 renders a second) already fill most of the CPU, so the
quiet phase is slow and a ratio against it says little; the times themselves do. With the cache, 20 loops
that ask again the moment they are answered get 440–484 pages a second out of the app, and serving those
still takes the event loop: the others go from about 20 to about 55 ms (2.0–2.9 times their quiet median; I, never kept, 5.2–5.7). Every answer was 200.

A busy site's visitors arrive at a rate; they do not ask again because the last answer came quickly. So
the same test with G asked at a fixed rate (requests started on schedule whatever the answers do, 15 s
quiet, 15 s flood):

| G asked | Cache | The others' median, during against quiet (median of the eight, worst) | Their worst 95th percentile | G's answers |
|---|---|---|---|---|
| 2 a second | off | 1.15, 1.24 | 546 ms | 359 ms |
| 5 a second | off | 0.99, 1.02 (the others 98–257 ms both times) | 314 ms | 163 ms |
| 10 a second | off | 1.28, 1.31 | 344 ms | 4.1 s, and rising (G renders about 4 a second) |
| 10 a second | on | 0.79, 1.07 | 67 ms | 4 ms, all `hit` |
| 50 a second | on | 0.83, 1.08 | 93 ms | 3 ms |
| 100 a second | on | 0.94, 1.45 | 91 ms | 3 ms |
| 200 a second | on | 1.00, 1.70 | 193 ms | 2 ms |

With the cache on, the others' medians are 10–23 ms and move by a few milliseconds either way (the ratios
below 1 are that noise; 1.70 at 200 a second is one site going from 10 to 17 ms). So up to 100 page
requests a second on one site, the others stay where they are when quiet; at 200 a second their medians
hold and their slowest answers grow. A hit costs about 2–4 ms of the loop: an all-out flood that asks
as fast as it is answered still takes the loop, which only a rate limit in front of the app can stop.

What the cache does not cover, measured the same way:

- **A flood with a new query each time** (`/?x=<random>`): every request is a `bypass` and is rendered.
  G: 9.4 pages a second at 2 s; the others 0.84–1.5 times their quiet median.
- **A design that sets a cookie on every page** (site I sets one for its look switcher): its pages are
  never kept (Nitro keeps nothing that sets a cookie) and cost what they did before (290–350 ms during
  G's flood). Such a design should set its cookie only when a visitor changes the setting.
- A flood spread over G's seven sitemap pages: seven entries, the same as one page (432 pages a second).

**Nothing crosses** (the same run, cache on, warm): every site's home page and up to six addresses of its
sitemap, 33 addresses, asked on every one of the nine host names: 297 pairs, each asked five ways (twice,
with `Accept-Encoding: gzip`, `HEAD`, with `?utm_source=x`), 1 485 answers. Each 200 had the canonical link
and `og:url` of the host's own site and the design chunk of the host's own home page; the rest were 404
or the site's own redirects. No mismatch. A made-up session cookie, a design's own cookie, `/admin`,
`/admin/login`, `Authorization`, `?page=2`, `?preview=1` and POSTs answered `bypass`; the consent and
`_ga` cookies and `?utm_source` answered `hit`. Signed in on one site: its pages `bypass`, differ from the
anonymous page, and the anonymous page after them is the kept anonymous one. An edit of the home page's title
through the admin API showed on the very next anonymous request (`miss`, then `hit`); another site stayed
`hit` throughout. Memory: 266 MB after the fixed-rate runs with the cache on, 328 MB with it off (renders
cost more memory than kept pages).

### 10.20 What stable means

The label "experimental" goes from shared apps (`tinyzoo/designs`, `defineModels`, `tinyzoo host …`) when all
of this has held for two quiet weeks in production, the shared app of the client sites (`tinyzoo-clients`)
being the one that counts:

- [ ] **No outage of the app**: no restart that was not a deploy (Keeper's restarts for the app), no
      `appsDown`, uptime 100 % on every site but for deploys; a deploy drops no request (10.17: 246 of 246).
- [ ] **Memory**: the app's peak stays under 70 % of its limit (Keeper, the status's memory), with no
      growth from day to day after the warm-up (the page cache's caps hold: `/api/health/sites` bytes).
- [ ] **One site's trouble stays its own**: no incident where several sites were slow or down together that
      was caused by one of them. A burst on one site shows in its own `x-tinyzoo-cache: hit` counts, not
      in the others' response times (Keeper's response times per site).
- [ ] **Nothing crosses**: no report or log line of a page, a picture, a session or a status of one site on
      another's host; the leak probe of 10.19 and the checks of 10.5 repeated once on the live app after
      the last deploy of the period, with no mismatch.
- [ ] **Edits show at once**: editors of at least three sites edited during the period, and no report of a
      saved change that did not show (the page cache).
- [ ] **Two deploys done the repeatable way** (10.18: `host build`, `host context`, `pushbase deploy`),
      nothing edited by hand in the deploy folder, each checked with the smoke of 10.18.
- [ ] **A site in and a site out**: one `host add-site` and one `remove-site` on the live directory, each
      without a restart and without touching the other sites.
- [ ] **No error of the shared code** in the app's logs that a site alone would not have (the designs
      guard, the plugins per model, a site's state, the directory); errors of a design's own code are that
      design's.
- [ ] **Known, not fixed** (10.16) has nothing left that a client could notice; each item left is written
      down with why it may stay.
- [ ] **Rollback rehearsed**: the previous image redeployed once (the console) and one site moved back to an
      app of its own with `remove-site --process-env` (10.12), on a copy or a test site.
