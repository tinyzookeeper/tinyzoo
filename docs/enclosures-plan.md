# Enclosures: many custom sites in one running app, each in its own repository

Status: plan, 2026-11-30. Nothing here is built yet. It builds on the one app (`docs/one-app-plan.md`,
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
of the one app (no picture may change).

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

## 6. The Map and running enclosures (Keeper)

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
4. **The kit on the generic module**, the 376 pictures unchanged.
5. **Keeper Run**, after his decision.
6. **A first live enclosure** with one or two of our own sites, the old deployments kept running as a
   fallback for a week. Then the rest, one by one.

## 9. Open decisions (his)

1. One enclosure or two to start (templates, clients). Proposal: two, grouped by how often their
   code changes.
2. A site moving in keeps its current database (a database user of its own is added). Proposal: keep.
3. Keeper gets Run (section 6).
4. Names: Enclosure and Map, or Hosts and Placement.
5. Where our design packages live first. Proposal: the self-hosted GitLab's package registry, or
   tarballs for the pilot; nothing is tied to either.
