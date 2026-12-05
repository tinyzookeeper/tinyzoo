# tinyzoo

## 1.21.1

### Patch Changes

- The on-page editor no longer takes a design's own short label for an entry's value. On a page that loads a collection, a short label such as an age chip "15+" or a count "8 offers" could be typed into as some entry's field, because a group's age or number happened to match it. Saving would have changed that entry, not the label. Now a short figure (no letters, at most two digits) is found only inside the card of an entry the editor already recognised by the entry's other texts. A text that several entries share goes to one of them only inside that entry's card, never because the entry's other texts stand somewhere else in the same block. Phone numbers, times, longer prices and names, and the cards of entries are found as before.
- The home page's address is `/` everywhere, no longer `/home`. The home page is the page with the address `home` (that is how your website finds it), but visitors only ever see it at `/` (in other languages at `/en`, `/de`…). The admin now says so too: in the list of pages, in the page tree, in search, in the link picker, in "View on the website" and in the preview. Links picked for the home page point at `/`, the change notices sent to webhooks and the `cms:change` hook name `/`, and a link saved earlier as `/home` still works. In the home page's editor the address shows as `/`, cannot be changed, and a short note says why: renaming the home page or moving it under another page would leave the website's front page empty, so tinyzoo refuses it.

  **Upgrade**

  Nothing to do. The content API now gives the home page's address as `/` (`/en` in English) where it gave `/home` (`/en/home`): in `path`, `paths` and the first breadcrumb, and the sitemap lists the home page in another language at `/en`, no longer at `/en/home`. A website that builds its home link from these values gets the right address without the `/home` redirect.
- The Pages list in the admin now opens in a sensible order instead of "last changed": the home page first, then the pages in the order the website's menu shows them (main menu, then the footer menu), then every other page A–Z by title. On a freshly set-up website, where every page was changed at the same time, the list no longer looks shuffled. Clicking Title, Status or Changed still sorts by that column, and "Default order" next to the search brings the order back. Searching and the All / On the website / Draft tabs keep this order. A website without a menu gets the home page first and the rest A–Z; a page tree keeps its own arranged order.

## 1.21.0

### Minor Changes

- Every e-mail a website sends has a new look and new texts, in Czech, English and German: the invitation, the new password, the e-mails about a change of the sign-in address, and the contact-form message. They carry your website's brand: your logo (or your website's name in bold when there is no logo), the button in your colour with a light tint of it for boxes, and your website's name and address at the bottom. They read well on phones and in dark-mode mail apps. The sender shows your website's name ("Bistro Kmín", and "Bistro Kmín – web" for a contact form), from the address you set up. Subjects are short and end with your website's name ("Nové heslo · Bistro Kmín"); a contact-form message reads "Rezervace akce: Karel Dvořák · Bistro Kmín". The contact-form e-mail shows the message in a box of its own and the other fields below it, with a button that answers the visitor and one that opens the message in the admin. The plain-text versions say the same.

## 1.20.1

### Patch Changes

- In a block's list settings, each "More details" checkbox has its own id, so clicking its label ticks that box and screen readers name it correctly. Before, all of them shared the id of the date dropdown.
- The e-mail about a new contact-form message now always names the website in its subject (for example "Nová zpráva od Jany: Poptávka · Web"), so a mailbox that hears from several websites can tell them apart. Replying still goes to the visitor. With no mail transport set up, the log now shows the sender and reply address next to each mail it could not send, so you can check the sender settings there. Building a shared app with the hosted templates no longer copies their demo photos into the build: the app never reads them, and they made the upload very large. The same build now pins the TypeScript the templates ask for, so a first build with no lockfile no longer takes a TypeScript version that Vue cannot use yet.

## 1.20.0

### Minor Changes

- Experimental, the editor in the preview (`NUXT_CMS_BUILDER=on`) on a site's own design:

  - The preview shows drafts whatever way the design loads its content: every request to the content API from the preview frame asks for the draft, also from a generated content client made before the page loaded.
  - The editor loads the collections and globals the site may show by itself, so a page that keeps its content in its own state (fetched once) can still be changed where it stands. Collections that are not on the public content API are left alone (no more 404s in the browser console).
  - A design that keeps a copy of its content (a composable returning `data.value`) still shows every change in the preview: `<CmsBlocks>` draws the list the preview loaded last. Its blocks are also selectable now: they were left out as soon as the preview loaded the form's values again, because `<CmsBlocks>` looked their components up outside a render. A text typed in the page that the design does not draw again follows its field afterwards, so undo and redo show on the page.
  - Blocks a design draws with its own loop (instead of `<CmsBlocks>`) are selected, moved, duplicated, deleted and typed in like any other, also when the design wraps each block in a component of its own.
  - A text of a global inside a block (a phone number in a contact section) is typed where it stands on the first click; before, the click only selected the block, whose form has no such field.
  - The page outside its blocks (a header, a footer, an entry's own page with no blocks) answers a click: a text of an entry, a global or the page's own entry is typed where it stands, a value opens its box, anything else opens its field. A text made from a field without being its value (one line of an address, a number with words around it, a line put together from an entry's values) opens that field.
  - A text the design writes itself says so where it was clicked ("This text is part of the website's design and cannot be changed here"), with the name of the part of the design that draws it.
  - A block selected that the page's design does not draw (a copy on a page that shows only its first section) gets a note at the top of the preview: "This page's design does not draw this part, so it will not show on the website." A block just added whose required fields are still empty is left out of the preview until they are filled in, and the note says so instead: "It shows on the page once you fill in: Heading."
  - On a phone-sized admin with the preview's sheet open, notifications stand at the top of the screen: above the sheet they covered the selected block's toolbar, so the tap after a move hit the notification.
  - After the preview draws the form's changes it calls Nuxt's `page:finish` hook, so a design that sets up new elements when a page has finished (a scroll reveal that keeps a section hidden until it has seen it) shows a section added, copied or brought back by an undo; before, it stayed an empty area until the page was saved.
  - A click beside a short text the design writes (a heading as wide as its column) gets the design's note too, not only a click right on its letters; the note that a block is not drawn goes away once the page draws it.
  - The preview's close button is named "Close the preview", apart from the close button of a panel open beside it. The block's "…" menu in the form has "Add a block below" (the gap between two rows adds there too, but it shows only on hover). The Czech note of a block showing a global's content no longer repeats the word "nastavení".
  - The cookie banner no longer covers the page in the admin's preview.
  - A preview the design sent to another address (a redirect that drops `?preview`) is asked again with the preview kept.
  - The admin graph gains `content` (whether a collection is on the public content API); field renderers that ignore unknown keys are unaffected.

### Patch Changes

- The editor's top bar, from the second round of user testing:

  - On a phone the top bar has a "Preview" button next to the save button (it was only under "More actions", where one of two testers never found it). The form still opens first, and "More actions" still has "Preview". The details' button moves into "More actions" on a phone with a preview, so the bar keeps room for the status.
  - A global (site settings, navigation) whose design names no page for it is previewed on the home page, in the language being edited and with its prefix: the header and footer show most settings. Only globals the website shows (on the public content API) get it; one it never shows, such as who gets the form's emails, still has no preview. With the editor in the preview (`NUXT_CMS_BUILDER=on`), a global's text typed in the page beside its own form goes into that form, as an entry's own text does, instead of being kept apart as another entry's change.
  - After undo or redo brings the form back to the saved version, the status says "No changes" instead of when it was saved ("Saved 2 weeks ago" read as if nothing had happened).
  - The save button of an entry on the website says "Save" (no more "Update", read on a phone as "refresh the preview", or "Save changes" for a scheduled one), and every save button, also "Save draft" and the settings' "Save", waits while nothing changed since the last save; so does Ctrl/⌘ S. A draft keeps "Save draft" beside "Publish…": saving it keeps it off the website, which is a different thing from publishing.
- Experimental, a site's own content types (`NUXT_CMS_CUSTOM_TYPES=on`), made safer to switch on for every site of a shared app:

  - A change of structure waits at most 10 seconds for another change of the same site, then answers "busy, try again". Before, it waited until the pool's statement limit cut it off with an error, or for ever without one.
  - What the database refuses during a change is an answer an administrator can act on, not "The content types could not be changed": a table or type of the same name made outside the content types, a missing table, a statement time limit, a database user without the right to create tables (also logged for the operator). Nothing of the change is left behind in any of these cases.
  - A choice added in the field dialog can be made the default in the same save. Before, that save failed.
  - The admin's content types screen still opens when a type's table was removed from the database by hand.
  - A field can no longer be called `constructor`, `toString` or another name every JavaScript object has. Such a field made every entry of its type impossible to save.
  - A label with a zero character, half of an emoji, or only invisible characters is refused. Text with a zero character in an entry answers 422 instead of a server error, for every collection.
  - A required date sent empty is refused. Before, it was saved as 1 January 1970, for every collection.
  - A picture or file used only by a removed field or type stays in the media library until that field or type is deleted for good, so restoring it brings the picture back.
  - `tinyzoo push` into a site with content types of its own is refused before any file is sent. Before, the files stayed in the site's storage.
  - A design that does not offer the generic blocks (`customTypeBlocks()`, `customTypeCard()`) does not draw a page for an entry of a custom type. On such a design a type is made without pages, the admin does not ask about pages, and nothing lists an entry's address (the sitemap, the search, the Markdown copies, `llms.txt`). Before, those listed pages that answered 404.
  - The field dialog says why the kind of an existing field, whole or decimal numbers and the type a link points at cannot be changed, and what to do instead.
  - Removing a field says how many entries have a value in it, and that the values come back when the field is restored. Before, it said the same for a field full of values as for an empty one.
  - A field that cannot be made required yet lists the first entries without a value, each a link to its form.
  - A field cannot have the same name as another field of its type, and a new type cannot have a name that differs from one in the menu only in case, spaces, punctuation or emoji ("kytice" next to "Kytice 💐").

## 1.19.0

### Minor Changes

- Experimental, shared apps: a new `tinyzoo host context` command makes a small deploy folder from a finished shared-app build, and with `--fetch-over` keeps big design packages out of the upload (they are fetched from a bucket during the Docker build). The Dockerfile that `tinyzoo host build` writes now makes `designs/` from the installed packages instead of carrying it in the build folder, so the folder you upload is much smaller; rebuild the list to get it.
- Experimental, shared apps: pages that anonymous visitors ask for are kept for a few seconds per site (Nitro's own cache, in memory), so a busy site no longer slows the others. A page shows an edit at once: a save, or any write through the admin API, makes that site's kept pages stale. Visitors with a sign-in or any cookie other than the consent cookie and common measuring cookies, a query such as `?preview`, and the admin and the API are never served from it. Each page answer carries `x-tinyzoo-cache: hit`, `miss` or `bypass`, and `/api/health/sites` counts them per site. A site opts out with `config.pageCache: false` in its row, the whole app with `NUXT_CMS_PAGE_CACHE=off`; a site alone is unchanged unless `NUXT_CMS_PAGE_CACHE=on`. A page that sets a cookie on every visit is not kept.

### Patch Changes

- In a shared app, a page whose design failed to load in the browser (a network blip, or a new deploy that replaced the old files) no longer stays broken until it is reloaded by hand: the failed load is forgotten and the page reloads itself once.
- In a shared app, a site whose database was found down can no longer stay at 503 until a restart because of an unexpected error while it was being asked whether the database is back.
- Adding or removing sites of a shared app at the same moment no longer loses one of the writes: `tinyzoo host add-site` and `remove-site` now take a lock file beside the site directory while they work.
- In a shared app whose sites do not all have the same plugins, a plugin's work when the server stops (for example the analytics counts written on shutdown) is no longer skipped, and a one-time hook is no longer used up by a site without the plugin.

## 1.18.3

### Patch Changes

- Experimental, shared apps: a design's own static pages (`pages/contact.vue`, not dynamic or catch-all) are in its sites' `sitemap.xml`, as when the site runs alone. A design that doesn't set `ui.theme.colors` counts as Nuxt UI's full list, so another design's shorter list no longer drops colours (such as `info`) from every site. Designs that set `icon.mode` differently get a warning at `host build`, since the mode is build-wide. `design pack` and `host build` warn about a string lookup of a global component (`<component :is="'BlockHero'">`, `resolveComponent('BlockHero')`), which cannot find the design's prefixed component.
- Experimental, shared apps: nuxt-og-image now sees each design's share-image components (`app/components/OgImage`), as it does a site's own when the site runs alone. Before, it read no typeface or weight from them, so every share image was drawn from "every typeface of the build, weight 400 only": a Satori image lost the typefaces it had no static copy of (and its bold weights), and every image asked for the other designs' font files, which answer 404 on its site, logging `Failed to load font … 404` for each. nuxt-og-image's font reader also skips a font file the site's design may not read, instead of asking the app for it.

## 1.18.2

### Patch Changes

- Experimental, shared apps: three gaps closed. Share images (nuxt-og-image) are signed with each site's own key, made from its `NUXT_APP_SECRET` the same way the site does alone, so an address made before a move into a shared app keeps working instead of answering 403. A design's `public/` pictures get the same smaller WebP copies (`/_tz/img/…`) a site built alone gets, served on the design's sites only, and its pages pick them. When a reloaded directory gives a host name to another site, the cached `sitemap.xml` and `llms.txt` of that name are cleared, so the name no longer serves the old site's for up to an hour.

## 1.18.1

### Patch Changes

- Experimental, shared apps: a page of a design that lists a module the other designs don't have no longer fails with `NUXT_E1001`. Its plugins kept the app through their first `await`. A build with a design server handler or plugin, or a plugin's handler or server plugin, no longer stops at "Vue app aliases are not allowed in server runtime": the generated wrappers import from `h3`, `nitropack/runtime` and tinyzoo's own files instead of `#imports`. `tinyzoo design pack` refuses a site with files in `shared/`, which a design does not carry; move them to `app/utils` or `server/utils`.

## 1.18.0

### Minor Changes

- Experimental: designs module (`tinyzoo/designs`) for enclosures: several custom sites as designs in one build; a site's `public` settings in its directory row; `host` in the site's status in multi-tenant mode.

  A design's Nitro plugin gets a guarded app (hook removal, `beforeEach`/`afterEach`, calling hooks and replacing members are refused or guarded; `useNitroApp()` in a design's server code stops the build); a design's app config is copied per site; the carry check finds module-level `let`/`var`, `Map`/`Set`/`WeakMap`/`Array`, empty `[]`/`{}` and `ref`/`reactive` in server and app code (`// tinyzoo: shared-ok <why>` marks a constant).

  A design's blocks are registered by the design's own chunk, and a page prefetches or preloads shared chunks only (the build marks every chunk reachable only through a design, with its stylesheets, as not prefetched), so another design's code and texts are not in a page's links. A host build holds no design's `runtimeConfig.public` (each design's values reach its own sites only) and stops, naming the key and the designs, when `sitemap`, `seo`, `schemaOrg`, `image`, `ui` (but `theme.colors`), `robots` (but `disallow`) or `ogImage` differ between designs.

  A design's whole client part (routes, layouts, app plugins, route middleware, components, app.vue, error.vue, app.config) is one chunk that the shared entry does not import: the server names the request's design's chunk in the page (`data-tz-chunk`) and the browser loads it before the router is made, so the shared entry holds no design's id, route or code. A built server answers 404 for the files only other designs' pages need (`.output/designs/_assets.json`, made from the manifest and the files' names; Nitro's static handler is wrapped), and an unknown host gets none of them. Design app plugins run in three slots (`enforce` pre, none, post); named route middleware of a design is loaded with its chunk.

  A design's typefaces are drawn from its own stylesheet: a host build gives each design the names of its own `fonts.families` and drops `global` from them once the modules are set up (nuxt-og-image keeps them for share images; the admin's typefaces stay global), so a page carries only its own design's `@font-face` rules (and fallback faces), not every design's.

  Experimental: a plugin may be in only some content models of a multi-model build. Its server handlers, Nitro plugins, app plugins, admin pages, menu items, home cards, entry panels and field renderers then act only on the sites of the models that have it (a page of it answers 404 elsewhere).

  The hosted templates are designs of this module too. A design may extend layers (`layers`: a layer's pages, components, helpers, plugins and app config are the design's unless the design has its own; its server pieces are carried once, for every design that extends it), name stylesheets it links itself (`stylesheets`, its addresses from `designStylesheets()` of `tinyzoo/designs/state`) and share one stylesheet file with other designs. A design's stylesheets are linked by the server right after the app's own, where a site's own build has its main stylesheet. A design whose content model names a type with the prefix of a site's own types (`custom_`) stops the build. A host list may carry templates (`templates: { from, designs }`, from a tinyzoo checkout) beside design packages. `mergeFontOptions` (exported by `tinyzoo/designs`) unites several designs' fonts: weight ranges, default styles and subsets, Google variable axes. A host build no longer puts one design's default colour mode in the build: each design keeps its own, and one without gets the module's default.

  Each design's stylesheets get the typefaces the design declares (its weights, styles, subsets, provider or files, Google axes), even when another design of the build names the same family with other settings: a design's entry carries its own `fonts` options, and while @nuxt/fonts works on a stylesheet of one design it sees that design's families only. A stylesheet several designs share, or none owns, that uses a family they declare differently stops the build, naming the family, the designs and the file. Google variable axes stay the provider's union (Google's answers are cached per provider setting); a design whose axes for a family differ from it, or that has none, gets its own on that family.

  In a multi-model build a page carries the plugin settings of its own site only: the menu items, field renderers, home cards, entry panels and texts of plugins the site's model lacks are left out of `runtimeConfig.public.cmsPlugins`. In an enclosure the structured data and derived tags of the SEO module (`nuxt-schema-org`, `nuxt-seo-utils`) reach only the sites of designs that list it (`modules` in a design's entry, which a host build fills in): their app plugins run on those designs' pages only, their Nitro plugins' hooks and their server handlers act for those sites only.
- Experimental: the checks of moving a site into a shared app are one module, `tinyzoo/host-move` (`checkMoveIn`, `rowFromEnv`, `sealRow`, `maskedRow`, …), used by `tinyzoo host add-site` and by whatever else writes a site directory. They also check that the site's database user may run tinyzoo's migration step, which needs `CREATE` on the database at every start: `tinyzoo status` only reads, and a user without it left the site without its API in the shared app. `add-site` refuses an id tinyzoo cannot read, and a build that does not carry the design is a reason in its list, no longer a stop before the other checks.
- Experimental: `tinyzoo host add-site` and `tinyzoo host remove-site` move a site that runs alone into a shared app and back out. The site keeps its database, files and addresses; its row of the site directory is made from its environment and written back as an env file. `add-site` checks first that the host build carries the site's design and that the database is exactly what the build's tinyzoo expects (`--allow-migrate` to let it migrate), and both have `--dry-run`. Editors sign in again after a move.
- A missing file answers a plain, instant 404: under the build's assets (`/_nuxt/…`) and anywhere else an address no route takes asks for a file (`/old-logo.png`, `/wp-login.php`). The site's error page is no longer drawn for it; a missing page keeps the site's "not found" page.

  Multi-tenant mode (experimental): a site whose database cannot be reached answers 503 with `Retry-After`, quickly. Its content API answers 503 instead of 500, and its pages answer a plain 503 instead of a wrong "not found". A connection gets 3 s (`NUXT_CMS_TENANCY_CONNECT_SECONDS`), a statement 30 s (`NUXT_CMS_TENANCY_STATEMENT_SECONDS`, 0 = no limit). After a failure the database counts as down for 5 s, and its queries fail at once; then one request tries again. A database that stops answering under open connections is noticed by a fresh check connection, and the stuck queries are cut. A site that is only busy (every connection in use while the database answers) is never counted as down: the same check runs before anything is cut. The start-up migration's connection is never cut. The other sites are not affected.

  Multi-tenant mode: warm start. After the start-up sweep, every site of the directory is asked once from inside the process, one site at a time: its ready check and its status (`NUXT_CMS_TENANCY_WARM`: `data`, the default; `pages` draws each home page too; `off`). The process's ready check says `warm: running | done`.

  Multi-tenant mode: `/api/health/ready` answers 404 for a host name that is no site (a removed site no longer looks up to a watcher). Asked by IP or as `localhost` it still answers for the process; `/api/health/live` answers for the process under any host.
- Multi-tenant mode (experimental): with no site directory named (neither `NUXT_CMS_TENANCY_FILE` nor `NUXT_CMS_TENANCY_DATABASE_URL`), the process serves ONE site made from its own environment: the settings the site reads when it runs alone (`DATABASE_URL`, `NUXT_APP_SECRET`, `NUXT_CMS_*`, `NUXT_PUBLIC_*`, and its nuxt.config `cms` options). A site that runs alone can become the only site of a shared app without writing a directory. It answers under every host name, an IP and `localhost` too, as it does alone, and its files go to `.cms-uploads` unless a folder is set. Without a database address or a secret of 32 characters the start fails and names both choices.
- Experimental: `tinyzoo host build --site [<site dir>]` builds one site as a shared app of one design: it packs the site, writes the one-design host list to `<site>/.tinyzoo-host/<id>.host.json` and builds it into `<site>/.tinyzoo-host/<id>`, a folder that is also a Docker build context. The tinyzoo of the build is the one installed in the site, or `--tinyzoo <version | file:tarball>`.
- A missing file now answers a plain "Not found" (404, plain text with `nosniff`) at once, instead of the site's "not found" page: an address ending like a file (`.png`, `.php`, `.css`, `.env` and the like, `/favicon.ico` apart). This saves the work of drawing a page for scanners. What stops working: a Vue page or a route middleware that redirects an address ending like a file (the redirect never gets the chance to run). Redirects of server middleware and tinyzoo's own redirects still work. `/favicon.ico` is left out: a missing one is answered with a blank image, as Nitro does, so browsers do not log an error.
- The status (`GET /api/health/status`) says what belongs to a shared app: `instance.id`, an id the process makes when it starts (every site of one process reports the same one), and in multi-tenant mode `host.sites` (how many sites the process serves) and `host.build` (the enclosure's build, when it names one). A watching tool shows the app's memory, restarts and outages once, not once per site.
- X-Forwarded-Host and Forwarded are removed from every request, before any module reads them, unless NUXT_CMS_TENANCY_FORWARDED_HOST=true. A made-up header can no longer fill the cache of a module (the Markdown copy at /llms.txt, the sitemap) with another address. Who notices: a site with neither `cms.publicUrl` nor `site.url` set, behind a proxy that rewrites Host. Its sitemap and Markdown copies used to take the address from X-Forwarded-Host and now take the one the proxy passes as Host. Set `cms.publicUrl` (the hosted sites have it) or NUXT_CMS_TENANCY_FORWARDED_HOST=true.

### Patch Changes

- Experimental: the typefaces of a design's own stylesheet work with @nuxt/fonts 1.2.1 and later (which keeps its own set of the families flagged `global` and gives those fallback faces only, so a design's `global: true` families lost their `@font-face` rules): while the modules are set up, a lookup of a design family by name sees it without the flag. A host build now also reads its built stylesheets and stops, naming the design, the stylesheet and the family, when one uses a typeface its design declares without an `@font-face` rule for it, or when the file a page would link is not in the output.
- Experimental, enclosures: the design-file guard reads a request's path the way Nitro's static handler does (a trailing slash, `//host/path` and `http://host/path` no longer get around it; the `index.html` and compressed copies are checked too). A built server whose `designs/_assets.json` is missing answers 404 for the build's files and logs one error, instead of serving everything; the build always writes the table and stops if Nitro's static handler was not wrapped. A shared file that imports a design's own file (the build's manifest says so) stops the build.

  `tinyzoo host build --out <folder>` refuses a folder that has files but no `host-build.json`, instead of deleting folders in it. The Docker build context leaves out `.env*`, `.git`, `.data` and `node_modules` at any depth, and the template copy skips `.env*` and `.git`.
- Multi-tenant mode (experimental): a site's start-up migrations run on a connection of their own without the statement time limit of its pool (`NUXT_CMS_TENANCY_STATEMENT_SECONDS`, and node-postgres' own read timeout); normal requests keep the limit.
- Experimental: a site in multi-tenant mode whose start-up migrations failed because its database could not be reached (also a site made again while its database still counted as down) is migrated again a few seconds later, once the database answers; a migration that fails for its own reasons stays failed.
- Experimental, moving a site into a shared app: the database check (`tinyzoo status` of the build) no longer blocks the process that runs it and gives up after 60 seconds, and it does not pass when `tinyzoo status` printed no migrations. A new or changed site is refused when its database, its files' folder or its place in a bucket is the same as, or overlaps, another site's. `remove-site` refuses to take the row out when the site's database was not checked against its own build or does not fit it (`--skip-schema-check` goes on anyway), and no longer copies the shared app's directory and database settings from `--process-env`. Passwords are masked in more shapes of a database address (no user, an `@` in the password, `password=`), and a bucket's access key id and the webhook addresses count as secrets: hidden in listings and encrypted in a row.
- A site that runs as one site of a multi-tenant process (the site made from the environment, or a directory row) now sends its old addresses to its public address like a site on its own does. `NUXT_CMS_REDIRECT_HOSTS` is read by the site made from the environment, a directory row may carry `config.redirectHosts` (a list or a text with commas), and `tinyzoo host add-site` takes it along. Pages on an old address answer 301; the API, `/.well-known`, build assets and writes still answer there.
- Multi-tenant mode: the JSON line of a server error names its site (`"site"` was `null` for an error thrown inside a site's request, the common case).
- `tinyzoo host build --site` names the tinyzoo tarball the site installs (a build before a release) instead of the registry version with the same number, and a host build keeps the `robots.header` and `robots.robotsDisabledValue` its designs agree on, so a one-site build marks its pages as the site alone does.

## 1.17.0

### Minor Changes

- The account page has a new section, **Connect an AI assistant**. It tells people that an assistant can sign in to the site's MCP server (`/api/mcp`) with OAuth, so they no longer need to make a token and paste it somewhere.

  - **In the admin.** The section shows the site's MCP address with a copy button. It then explains how signing in works: you sign in as yourself, choose what the assistant may do, and it never gets more than your role. The role is named and described, for example "Edits all content. Publishes." A connection is listed under Access tokens, and **Revoke** there ends it. One row per client says how to add the server:
    - **Claude** (claude.ai and the desktop app): its steps.
    - **ChatGPT**: its steps.
    - **Claude Code**: the `claude mcp add --transport http` command and `.mcp.json`.
    - **Cursor**: an **Add to Cursor** button (Cursor's documented `cursor://` install link) and `mcp.json`.
    - **VS Code**: an **Add to VS Code** button (`vscode:mcp/install`) and `.vscode/mcp.json`.
    - **Other assistants**: what any other MCP client needs.

    Claude and ChatGPT connect from their own servers. The section warns when the site's address is on this computer or the local network, or is not https. Everyone who can sign in sees the section. The demo account and a site without the MCP server do not.
  - **Access tokens** is now described as the option for scripts and programs that cannot sign in. The MCP address moved up into the new section.
  - **For a developer.** `GET /api/cms/_auth/tokens` also returns `mcpUrl` and `role`. `mcpUrl` is the address the OAuth documents name: `cms.publicUrl`, otherwise the request's own address. `role` is the person's role as the Team page describes it.
  - **New text** in English, Czech and German.
- Every page of the website has a copy in Markdown for AI tools, and a site adds nothing for it. The guide is "Markdown for AI tools" in `docs/guide/content-api.md`.

  - **The copies.** `/<page>.md` is the page as Markdown, and `/index.md` is the copy of `/`. A copy is made from the page's own HTML, so it says what the page shows, the words the page itself writes included. It is kept for a minute.
  - **`/llms.txt`** lists the pages of `/sitemap.xml` with the addresses of their copies. The published entries are in it too.
  - **Links.** Each page names its copy and `/llms.txt` in a `Link` header and in `<link rel="alternate" type="text/markdown">`.
  - **Strict about who gets Markdown.** A page's own address answers with Markdown (a `307` to the copy, with `Vary: Accept`) only to a client whose `Accept` names `text/markdown` and ranks it at least as high as `text/html`. `text/plain` and `*/*` get the page. Before, a site with `@nuxtjs/seo` sent axios' default `Accept: application/json, text/plain, */*` to the copy, so link previews built on axios found no meta tags.
  - **Not indexed means not indexed.** With `NUXT_SITE_INDEXABLE=false` the copies and `/llms.txt` say `X-Robots-Tag: noindex, nofollow`, as the pages do.
  - **No copy of the admin.** `/admin.md` is a `404`, and the admin's pages name no copy. `/api` and the addresses under `/_` have none either.
  - **Fixed: the admin's live updates and shared editing on a site with `@nuxtjs/seo`.** `nuxt-ai-ready` loads its `/llms.txt` handler on the first request, and Nitro then took that handler for the admin's sockets: they opened, but nothing answered on them. tinyzoo now loads every such handler with the server.

  The copies come from `nuxt-ai-ready` (Nuxt SEO), installed with tinyzoo like `@nuxtjs/sitemap`. It brings `@nuxtjs/robots`, so every site now serves `/robots.txt` (with `Disallow: /admin` by default) and says `noindex` on the pages of a site that may not be indexed. `@nuxtjs/sitemap` is `^9.2.0` now: `@nuxtjs/seo` 6.1 asks for it.

  **Upgrade**

  Nothing, for most sites.

  - **A site with `@nuxtjs/seo`** already had the copies, with the loose negotiation. It now has tinyzoo's rule instead. Its `llms-full.txt` and `sitemap.md` are gone: without a database of the module's own, the first said "Database error" and the second was empty. Its `robots.txt` gets `Disallow: /admin`. `aiReady.contentNegotiation` in its config no longer does anything: tinyzoo always switches it off.
  - **A site that switched the module off** (`aiReady: false` or `aiReady: { enabled: false }`) stays without copies.
  - **A site with a `public/robots.txt`**: `@nuxtjs/robots` reads it, merges its rules, and the build moves the file to `public/_robots.txt`. A `server/routes/robots.txt.get.ts` of the site's own (the starter has one) still answers `/robots.txt`.
  - To turn it all off, set `aiReady: false` in `nuxt.config.ts`.
- An administrator chooses what the website tells AI robots, in the admin under **Settings → Search engines and AI**:

  - **Everyone** (the default): every robot may read the website, and AI assistants can answer with it.
  - **Everyone except AI training**: the crawlers that collect text for training AI (GPTBot, ClaudeBot, Google-Extended, CCBot and others) are asked to stay away. AI assistants still open a page when somebody asks them, so the website stays in their answers.
  - **No AI at all**: every AI robot is asked to stay away, assistants too.

  Search engines are never affected. `robots.txt` says it with a group that keeps those robots out and with its `Content-Signal` line. The lists of robots come from `@nuxtjs/robots` (now a dependency of tinyzoo), so new crawlers arrive with its updates. Each site of a multi-site server keeps its own choice.

  **Upgrade**

  - **A site with its own `server/routes/robots.txt.get.ts`** (older starters had one): delete it. While it is there, it answers `/robots.txt` instead of tinyzoo, the build warns, and the admin does not offer the choice. tinyzoo's `robots.txt` keeps the admin out and names the sitemap too. A site whose route said `Disallow: /` on a test address uses `NUXT_SITE_INDEXABLE=false` instead.
  - **A site that sets `robots.blockAiBots`** in `nuxt.config.ts` keeps its own rule, and the admin does not offer the choice.
  - The starter and the template kit no longer have the route.
- A page block can show the entries of one of the site's own content types with a card made of small blocks, each of which names the field it shows. Experimental, like the site's own content types: the admin offers such a block only with `NUXT_CMS_CUSTOM_TYPES=on`; without it, and for every block that does not use the new fields, nothing changes.

  - **For a developer.** `customTypeCard()` is the field of a page block that holds which type the block shows, the order and how many at most (a `CmsBinding` with `type`, `order` and `limit`). The card is the block's own list of small blocks, and a small block names the field it shows with `customTypeFieldRef({ takes })`, where `takes` lists the kinds of field it shows. A reference is stored as a text (the field's key, `slug` for the entry's own page, empty for none), so the stored blocks, the generated types, OpenAPI and the client treat it as one. It is a field of a block inside a block that holds a card, or of a block in a list inside one of those; anywhere else the config does not load, and the error names the path. A block holds one card.
  - **The kinds.** `customFieldKind(field)` says what a field of a site's own type is for a block: `text`, `longText`, `richText`, `number`, `date`, `choice`, `yesNo`, `picture`, `gallery`, `file`, `link`, `email`, `color`, `relation`, and `page` for the entry's own page. `CUSTOM_FIELD_KINDS` lists them and `CUSTOM_PAGE_FIELD` is `slug`. `GET /api/content/_types` gives each field its `kind`.
  - **Saving.** The server checks a new reference against the site's types: a field the type does not have, a hidden one, one whose kind the block does not take, or any field while the block has no type yet is refused with its path, as the other errors of a block are. An empty reference is accepted. A reference that is already stored is kept as it is, so a page stays saveable after its type changed.
  - **The type editor.** Where a field or a type is used, the blocks that name something the site does not have, and the refusal to remove a field or a type that blocks still show count the references of a card's blocks, at both levels, as they count the other blocks that show a type. A small block whose field is gone (the section now shows another type) says so in the form.
  - **For an owner.** The card's block asks for the content type, the order and how many entries. A small block asks which field it shows: it offers only the type's fields that fit it, each with its name and the icon of its kind. A field that was removed from the type, or one that no longer fits, says so under the choice and can be replaced or cleared.
  - **New text:** *Choose what the section shows first.*, *Choose a field*, *This field is no longer in {type}: {key}*, *{name} does not fit this block.*, *{type} has no field this block can show.* and *Clear*, in English, Czech and German.
- A card bound to one of the site's own content types is designed in the admin, starting from the type's fields. Experimental, behind `NUXT_CMS_BUILDER=on` and `NUXT_CMS_CUSTOM_TYPES=on`; without them nothing changes.

  - **For a developer.** `customTypeCard({ starter, groups })` (`CustomCardOptions`, `CustomCardStep`, `CustomCardGroup`, `CustomCardValue`) says, in the design's own block names, which card the admin designs from a type's fields when a person adds the section, and which groups it offers inside the card. `customTypeFieldRef({ takes, own, only })` (`CustomFieldRefOptions`) names the block's own text and the fields that matter only for one kind of field. Both are optional; a step, a group or a name that the card's blocks do not have stops the config from loading, with the path.
  - **In the admin.** Adding a section offers the site's own types first (*Your content*, with how many entries each has); choosing one adds the section with a card designed from the type's fields, which can be undone. The section's panel shows what it shows as one row with *Change*, the card's blocks with the field each one shows, how many blocks show nothing (*Remove unbound*, *Design the card again*) and, for a type with no entries, *Add the first entry*. A block of the card chooses its field from rows with an example from an entry; *Add to the card* starts from the type's fields. Changing the type keeps what still fits, in one step that can be undone.
  - **New text** in English, Czech and German.
- A card bound to one of the site's own content types is designed and edited right in the preview. Experimental, behind `NUXT_CMS_BUILDER=on` and `NUXT_CMS_CUSTOM_TYPES=on`; without them nothing changes.

  - **In the preview.** A click on a block of a card selects that block of the design: its outline is solid in the card that was clicked and dashed in every other card, and the panel's examples come from the clicked card's entry. The section's toolbar names the type and how often the card repeats; a block's toolbar and name say what it shows. While the section is selected, the card under the pointer names what each of its blocks shows. Adding, dragging, moving, duplicating and deleting act on the design, in the clicked card, and every card follows. A double click on a value changes that entry: a text is typed where it stands, a number, a date, a choice or a rich text opens its own control, and a picture opens the whole entry beside the page; one save stores the page and the entries. The block's toolbar opens the whole entry of its card.
  - **In the panel.** Pointing at a field a block could show draws it in every card at once, without a change; choosing it brings the values in card by card.
  - **For a developer.** `useCmsEditingTry()` gives the field the panel tries on a block of a card, for a site's own card to draw. `customTypeCard({ heading })` names the section's field that takes the type's name when a person adds the section from the type.
  - **Fixed.** A section added from the page's "+" no longer opens its panel scrolled down.
  - **New text** in English, Czech and German.
- A page can show the admin's words in the placeholders of a card that an owner designs. Experimental, behind `NUXT_CMS_BUILDER=on`; without it nothing changes.

  - **For a developer.** `useCmsEditingWords()`, new in the frontend kit: `chooseField`, `emptyCard` and `sampleCard`, and the functions `fieldMissing(name)` and `fieldUnfit(name)`, in the admin's language while an editor works on the page in the preview; every word is `''` on the live site, on the server and in a preview without the switch. `cms:builder:on` carries five new optional `texts` for them (`chooseField`, `fieldMissing`, `fieldUnfit`, `emptyCard`, `sampleCard`); a message without them is still accepted.
  - **New text:** *Choose a field*, *Field {name} is missing*, *Field {name} does not fit here*, *The card is empty. Add a field or a block to it.* and *Sample card: this type has no entries yet*, in English, Czech and German.
- The editor in the preview knows where a block's content comes from when it is not the block's own: entries of a collection and a global's values. Experimental, behind `NUXT_CMS_BUILDER=on`; without it the admin and the page are as before.

  - **For an owner.** In a selected block, an entry it shows (a notice, a dish, a person of the team) shows its outline and its name when the pointer is over it (*Notices · Closed from 21 to 31 December*). A click selects it, with *Edit* and, under *…*, *Open in Notices*. A double click on one of its texts edits it with that field ready. *Edit* opens the entry's own form in a sheet beside the page, with its checks, languages, *Save* and publishing; what is typed there shows in the preview at once, and closing with unsaved changes asks first. The page's own changes and its selection stay as they were. A global's values drawn in a block (opening hours, the site's settings) work the same way. The panel of a selected block now says, under *Content from elsewhere*, which collections and globals it shows and lists the entries it shows now; a click on one edits it, *Add entry* adds one, *All entries* opens the list in a new tab. When a saved entry does not show in the section (a notice not valid today), a quiet line says so. A block's description in the panel is shown in full.
  - **For a developer.** A block's component needs nothing for it. While an editor works on the page, the page keeps what it loads through the content API in the browser (`useFetch`, `$fetch` or `fetch` of `/api/content/…`), asks it with `?preview`, and loads once more what the server drew. The page sends the selected block's sources with `cms:builder:sources` and asks for an entry with `cms:builder:entry`; the admin sends the collections and globals with `entities` (and the entry being edited as `self`) on `cms:builder:on`. The entry's editor opens at its own address with `?embed=builder`, which the admin may frame only from its own origin and only with the setting on.
  - **New text:** *Content from elsewhere*, *Add entry*, *All entries*, *Edit*, *Open in {name}* and a few more, in English, Czech and German.
- The editor in the preview shows the selected block alone in the form, draws a desktop page at a desktop width, and has undo and redo. Experimental, behind `NUXT_CMS_BUILDER=on`; without it the admin is as before.

  - **For an owner.** While the preview is beside the form, a block selected in the page or in the list fills the form on its own: a way back to all sections, the path as a breadcrumb (each part selects that level), the block's fields, its settings under *Layout*, its own blocks as rows that each go a level deeper, and *Duplicate* and *Delete*. The rest of the page's fields are behind *All sections*, which keeps the place the form was scrolled to. An error the form does not show is counted on the way back and on the breadcrumb. A desktop page is laid out 1280 px wide and drawn scaled to fit, with its scale shown (*72 %*); the tools in the page keep their size. *Undo* and *Redo* sit above the preview, with Ctrl/⌘ Z and Ctrl/⌘ ⇧ Z outside a text field: every change to the page's blocks while the editor is open, typing in a field as one step per pause, at most 50 steps. The *Undo* of a toast is the same undo.
  - **In the page.** A small block's toolbar stands where it hides the least. In a grid the other blocks close the gap of a dragged one and open one where it lands. A group takes a dragged block only in its middle, or after a moment over it, and its outline lights when it will. An empty heading shows its name in the admin's language, and a block that draws nothing has a quiet placeholder with its name, so it can be selected.
  - **For a developer.** `useCmsEditingLabel(type)`, new in the frontend kit: a block type's name in the admin's language while an editor works on the page, `''` on the live site. The admin tells the page its scale (`cms:builder:view`, and `scale` on `cms:builder:on`); the page passes Ctrl/⌘ Z on (`cms:builder:history`). In the preview with the setting on, `<CmsBlocks>` draws a placeholder, marked like a block, for a block whose component draws no element.
  - **New text:** *All sections*, *Delete section*, *Delete block*, *Undo*, *Redo* and a few more, in English, Czech and German.
- Experimental: an editor in the preview (`NUXT_CMS_BUILDER=on`). It may change in a minor release.

  - **For an owner.** On a page built from blocks, the preview beside the form now has tools of its own: select a block, move it, duplicate it, delete it, or add one between two others. The form follows, the block's row opens, and a moved or deleted block can be brought back with *Undo*.
  - **For a developer.** `NUXT_CMS_BUILDER=on` in the server's environment switches it on; it is read at run time, not at build time. Without it nothing runs and the admin is as before. In the preview with it on, `<CmsBlocks>` marks each block's root element with `data-cms-block`, `data-cms-block-type` and `data-cms-block-list`; the live site never gets them. A page in the preview now says `cms:builder:ready` to the admin once it listens, with the setting or without it.
  - **The live preview, for everyone.** In a list of blocks, a block that is not filled in yet (one just added) no longer sends the preview back to the saved list: the other blocks show as they are in the form, in their new order.
  - **New text:** *Block moved*, in English, Czech and German.
- The editor in the preview works inside a block's lists, `f.blocks()` takes a `max`, and `useCmsEditing()`.

  - **For an owner (experimental, `NUXT_CMS_BUILDER=on`).** Inside a layout section, each click in the preview goes one level deeper: the first selects the section, the next a block in it, the next a block in a group. Escape goes back up a level, then lets go. A block inside a section has the same small toolbar, with arrows that point the way its list runs (left and right in a row). It can be dragged within its list, or into a group or another section that takes it; the line shows where it lands, in a row and in a grid too. A selected section or group has a "+" at each place of its list. An empty section or group says *Add a block*. The form opens the selected block's row at every level, and a row opened in the form is selected in the preview. Escape and Alt with an arrow work after a block was selected in the form too.
  - **For a developer.** The `cms:builder:*` messages name a block inside another one by its `path` (the ids from the page's list down) and a place in its list with `in`, or `{ end: true, in }` for the end of a list; the messages without them read as before. The admin sends the page what each list takes (`lists`), and passes on Escape and Alt with an arrow (`cms:builder:key`). In the preview, `<CmsBlocks>` marks each root element of a block whose component has several, so such a block can be selected too.
  - **`useCmsEditing()`**, new in the frontend kit: `true` while an editor works on the page in the preview with `NUXT_CMS_BUILDER=on`, `false` on the live site. A site uses it to draw an empty block as a quiet placeholder that only an editor sees. Experimental, like the switch.
  - **`f.blocks(blocks, { max })`**: at most this many blocks in the list. The server refuses more, at any depth, and the admin offers no *Add block* or *Duplicate* once the list is full.
  - **The admin's form.** Duplicating a block gives every block inside it a new id too. A row of a layout that holds only pictures is summed up by its blocks' names (*Picture · Picture*) instead of nothing.
  - **New text:** *Move left*, *Move right*, in English, Czech and German.
- The editor in the preview works on a phone-sized admin. Experimental, behind `NUXT_CMS_BUILDER=on`; without it nothing changes.

  - **The sheet.** On a screen narrower than 1024 px the preview fills the screen, starts at a phone's width, and the selected block's panel is a sheet at the bottom of it, for every kind of block. Its handle names the block and says what it shows; a tap or a drag opens and closes it. With nothing selected it lists the page's sections. A block picked in the page opens it, and the page keeps the block and its tools above it. Typing a text in the page puts it aside for the keyboard. Escape goes up a level, then closes it.
  - **Touch.** A tap selects, a second tap goes a level deeper, a double tap on a text types into it, and the toolbar's buttons are at least 40 px to the finger.
  - **Fixed.** A block's toolbar no longer takes the second press of a double click meant for the text under it, and in a card it stands over the picture rather than over the card's rows. A section made for one of the site's own types is called by that type (*Courses*) in the panel and the list of sections. In a list drawn as rows, an entry without a picture keeps the picture's column empty, so the texts line up.
  - **New text** in English, Czech and German.
- Typing in the page works in every block, without the block's component marking its texts. Experimental, behind `NUXT_CMS_BUILDER=on`; without it the admin and the page are as before.

  - **For an owner.** With a block selected, one more click on one of its texts puts the cursor there, in a template's own blocks too, and in the rows of a block's own list (a step, a price, an opening-hours row). A double click on a text types into it at once, at any depth, with the cursor where the double click was. Over a text that can be typed in, the pointer is a text cursor and the text has a faint dotted outline; over a rich text or a picture of the selected block, the field's name shows. A click on a rich text puts the cursor in its editor in the panel, a click on a picture brings its field into view, and a double click on a picture opens its chooser. Clicks in the page no longer leave its text highlighted.
  - **For a developer.** The page finds the element that shows a field by comparing its text with the block's values: white space collapsed, non-breaking spaces read as spaces, a look's `*marked*` words without their asterisks, quotes or a period a look adds around a value left aside. A picture is found by its address. One text in two fields is offered only when the order tells them apart (one field of the items of one list, shown as many times as there are items). `cmsField()` is now needed only where the page cannot find a field (an empty one, one the component changes before drawing it), and a mark wins over what the page finds. `cmsField('off')` keeps an element and all inside it out. The admin sends each field's name with `lists` (`label`).
- The editor in the preview lets an owner type a page's texts right in the page, and `cmsField()`. Experimental, behind `NUXT_CMS_BUILDER=on`; without it the admin and the page are as before.

  - **For an owner.** With a block selected, one more click on its heading or another short text puts the cursor there. The form follows at once, and the page follows the form. Enter ends a text of one line and starts a new line in a longer one; Escape or a click elsewhere ends it and keeps the text. A paste comes in as plain text, and a field's maximum holds. Typing in the page is one step of *Undo* per field per pause, as in the form. A click on a rich text, a picture or a link selects its block and brings that field into view in the panel; a rich text gets the cursor there, and a double click on a picture opens its chooser. While the preview is narrow, *Larger preview* in the preview's bar gives it the form's room; a selected block then opens in a panel over the page's left edge. A block that is carried smaller while it is dragged now shrinks in 150 ms.
  - **For a developer.** `cmsField(field, item?)`, new in the frontend kit: bind it on the element that shows a field of the block (`v-bind="cmsField('heading')"`), with the item's id for a field of an item of the block's own list. It gives `data-cms-field` (and `data-cms-item`) while an editor works on the page in the preview, and nothing on the live site or on the server. The page sends a typed text with `cms:builder:text` and a click on another field with `cms:builder:field`; the admin sends each block type's fields with `lists`. With the setting off, the HTML of a live page is again exactly as it was before the editor in the preview: `<CmsBlocks>` no longer leaves an empty comment where a placeholder could be.
  - **The admin's panel.** Opened from the list with the keyboard, the panel takes the keyboard focus, and *All sections* gives it back to the row. Inside the panel, the rich-text editor's own undo says that it undoes the text only.
  - **New text:** *Larger preview*, *Smaller preview*, *Undo in this text*, *Redo in this text*, in English, Czech and German.
- The editor in the preview changes an entry's and a global's values where they stand in the page, and one save stores the page with them. Experimental, behind `NUXT_CMS_BUILDER=on`; without it the admin and the page are as before.

  - **For an owner.** A plain text of an entry or a global that a block shows (a notice's title, a note in the opening hours, a dish's name) is typed right in the page, as the block's own texts are: a double click puts the cursor where it was, and so does a click in the text of a selected card. While it is typed, a quiet line says whose it is and that the change shows everywhere it appears. A value that is no plain text gets a small box over the page, at the element, with the field's own control: a number (a price drawn with its unit), a date, a choice, a rich text, a text with a form, and several values one element shows together (*7:00–8:00* opens *From* and *To* side by side; a day's hours written from the start of its first row to the end of its last open the two rows' values, each under its row's name). A value opens its box on the first click in the selected block. The box follows the page as it scrolls and closes on Escape, on Enter in a field of one line, on a press elsewhere, or when its element leaves the screen; *Whole entry* opens the entry's own form beside the page.
  - **One save.** These changes wait in the page's editor with the page's own. The preview shows them at once, undo and redo hold them in the order they were made, and the editor's save stores the page and every changed entry and global, each through its own update route with the version it was loaded at. Beside the save button a line says what is saved when it is more than the page (*Page and 2 entries*); a click lists them, with the fields that changed, *Edit* and *Discard*. A save that is refused (a required field emptied, a newer version) says which entry and why, and keeps that change waiting; the others are saved. An entry's status is not changed. Leaving with such changes asks, as for the page's own.
  - **The sheet beside the page.** An entry has one place where its changes are: when its own form opens beside the page, what was changed of it in the page goes into that form, and so does what is changed of it in the page while the form is open. A press elsewhere no longer asks to close the sheet; its own button and Escape do. A link in it to another admin page opens in a new tab.
  - **Finding a value.** The page compares an element's text with the forms a value may be drawn in: a number plain, grouped and with a decimal comma, with a unit or a short word around it; a date and a time as the page's language writes them; a choice by an option's name; several values of one entry, or of one row of a list, in a row; and values of several entries in a row, taken only from the entries found around the text and only when one way makes it. It is conservative: a value by its form counts only for what the block loads, a text several entries could have made is decided by the texts around it (the day beside the hours), a choice found alone needs more of its row in the block, and what stays unclear selects the card, where *Edit* works as before.
  - **For a developer.** Additions to the `cms:builder:*` messages: `cms:builder:entry-text` (a typed text of an entry, with where it is inside the entry: a field, or an item of a list by its id), `cms:builder:value` (with `also` for values of other entries of the same collection) and `cms:builder:anchor` (a box for values, and where its element is) to the admin; `cms:builder:pending` (what waits in the editor) and `cms:builder:box` to the page; on `cms:builder:on`, each collection's fields now say what a plain text takes, what a value is and what is inside a list and a group. The sheet's editor takes values with `cms:entry:set`.
  - **New text:** *What will be saved*, *{page} and {others}*, *Changed: {fields}*, *Discard*, *Whole entry*, *Done* and a few more, in English, Czech and German.
- `tinyzoo pull` makes the content of the site on your computer a copy of a running site's: entries, globals, links, the media library with its files, and the site settings. It goes through the site itself, so it works on any host and needs neither the site's database nor its storage keys. It shows what changes first, lists what you changed since the last pull, backs your content up into `.tinyzoo/backups/`, downloads only the files you do not have yet, and refuses a database that is not on your computer. Afterwards both sites have the same ids, so later pulls line up even when the two were seeded apart. `--dry-run` only shows, `--only team,faq` pulls just that content. Accounts, form submissions, saved versions and analytics are never copied.

  `tinyzoo push` fills a site that has no content yet with yours, for a site going live. The site refuses it when it already has content.

  Sign in once with `tinyzoo login <address>`: an administrator allows "tinyzoo CLI" in the browser. For CI, an access token with the new right "Copy the site" goes in `TINYZOO_TOKEN`. The site needs this version for both. `tinyzoo export` now also carries the order of the admin's menu, and `import` puts it back.
- Lists two levels deep inside a block, settings of a block, and a choice drawn as segments.

  - **Lists two levels deep.** An item of a block's list (`f.list()` or `f.blocks()`) can now hold a list of its own: a layout section with small blocks and groups, each group with small blocks. A third level is refused when the config loads, with the path it found. Every part of tinyzoo that reads a block's lists works at that depth: the checks on write (an item of a type that is gone, or behind its `version`, is kept only when it is stored there already), upgrades and `tinyzoo content:migrate`, media in the content API and media cleanup, links that follow their page, search, seeding, export and import, the generated client types and OpenAPI (the inner list is an array of its own block types), and the admin's form. Stored pages need no migration.
  - **`.setting()`** marks a field of a block or a list item as a setting, not content. The block's form in the admin shows its content first and its settings after it, under the heading *Layout*. A block with no settings has a form as before.
  - **`f.select({ segments: true })`** draws two to four options as one row of segments, each with its label and its icon from `icons`. It wraps on a narrow screen and works with the arrow keys. With more options the choice is drawn as before. The stored value does not change.
  - **The admin's form of a list inside a block.** A row that says nothing itself (a layout that only holds small blocks) is summed up by the texts of its items, and its settings are left out of that line. An empty list of blocks inside a block says *Nothing here yet* in one line, with *Add block* under it, instead of the large empty state of a page.
  - **The live preview.** A small block not filled in yet, inside a block's list, is left out of the preview on its own; the block that holds it stays.
  - **Fixed:** restoring an older version of an entry now finds the pictures inside the lists of its blocks, so a picture that was deleted since is emptied there too.
  - **New text:** *Layout*, in English, Czech and German.
- Analytics: "Who else reads your website?" The server now counts the pages robots load, by robot, in four groups: AI assistants opening a page for a person who asked them (ChatGPT, Claude, Perplexity…), search engines, AI crawlers and other robots. The Visitors page shows them in a new card: in Simple, a sentence about the AI assistants and the four numbers; in Detailed, also every robot by name. They are never in the visitor numbers.

  - Only the robot's name and the day are kept, as rows of `analytics_daily` with the dimension `robot`. No migration: the table is there already. The nightly totals leave these rows alone.
  - A person's page costs one look at its user agent; robots are counted after the response is sent.
  - On by default; `analyticsPlugin({ countRobots: false })` switches it off. Switching counting off in the admin stops it too.
  - The rollups for a fleet monitor are unchanged.

### Patch Changes

- With the editor in the preview on (`NUXT_CMS_BUILDER=on`), the picker of a block shows its choices as tiles: an icon and a name, the site's own types first. The search stays. What a choice is for shows under the tiles for the one pointed at or focused. Without the setting the picker is the list it was.
- With own content types on, a person who manages them finds "New content type…" in two more places: as the last row of the menu's Content group, and in the overview's "More" menu beside what they add. Both open the dialog for a new type at once (`/admin/_model?new=1`).
- Own content types, after a round of user testing:

  - An entry of a site's own type shows every field open. None waits behind "+ Add …": its owner made each field to fill it in.
  - A new type cannot take a name the menu already shows (a design's collection or another own type). The dialog says so and names it.
  - When a list with the owner's card changes its type, its heading follows: the new type's name replaces the old type's name, or an empty heading. A heading the owner wrote stays.
- The editor in the preview, after a round of user testing:

  - On a touch screen the "+" between a page's blocks in the form is always shown, with room to tap it. Before, it showed only under a mouse pointer.
  - A card's block that shows an entry's field says where the value is ("Hodnota je v záznamu …") and opens that entry with "Upravit záznam". It also says that a double click in the preview changes the value.
  - In the full-screen preview on a phone-sized admin, unsaved changes can be saved from the preview's bar.
  - A field the card already shows, picked inside one of the card's groups, moves that block into the group with its own settings. Before, a second block was added.
  - The field kinds name a web address: "Short text" says it takes one. "Link to another type" is "Entry of another type".
- Follow-ups to the changes after the round of user testing:

  - "New content type…" opens its dialog when the page is loaded in a new tab or reloaded too. At the type limit the address goes back to the page, with its notice.
  - The menu's "New content type…" row shows wherever an administrator has put "Content types", and in an empty content group.
  - On an entry's page, a link field reads an address as a card does: "www.example.cz", "//example.cz" and "tel:" are links too.
  - Picking a field the card shows beside a group adds a new block when the old one cannot be moved (a locked block). Before, nothing happened.
  - The save in the phone preview has the words of the editor bar's own save ("Save draft" for an author who cannot publish).
  - Changing a list's type no longer fills a heading the owner cleared.
  - A new type's name is refused only when the menu shows that name.
  - A card's value line names an entry without a title as such.
  - The starter's pages forward the editor's cookies when the server draws them, so a page never published can be previewed.
  - After an entry is saved beside the page, "Saved. Not shown in this section now." appears only when the page had said the selected block shows that entry, or the entry is new. A card's number or date block (a price) is not told which entry it shows, so the note appeared there although the entry was on the page.

## 1.16.0

### Minor Changes

- Experimental: the developer's side of a site's own content types (`NUXT_CMS_CUSTOM_TYPES=on`). It may change in a minor release. The guide is `docs/guide/custom-types.md`.

  - **A single-site app can have them.** `NUXT_CMS_CUSTOM_TYPES=on` now works without multi-tenant mode: the site's administrators make content types in the admin, under *Settings › Content types*. A site without the switch runs as before.
  - **The model file.** `tinyzoo model pull` writes a site's own types into `cms.model.json`, beside `cms.config.ts`. `tinyzoo model push` sends what you changed in the file to the site. `tinyzoo model check` is for CI: it fails when code built from the file would break. `tinyzoo model register` tells a site which file a separate frontend was built against. All four read an access token from `TINYZOO_TOKEN`.
  - **Types.** `tinyzoo client` and `tinyzoo openapi` read `cms.model.json` when it is there (`--model <file>`, `--no-model`), so the generated file holds the custom types with no network. `tinyzoo client --check` fails when the generated file on disk is out of date. Without a model file the output is what it was.
  - **The lock.** Code registers the model file it was built against. A single-site app does it by itself at start (`NUXT_CMS_MODEL_FILE`, `NUXT_CMS_MODEL_CODE`); a separate frontend with `tinyzoo model register`. The site then refuses a change that takes away what that code reads (`409 breaks-code`, with the registration's name), and the admin says why. An administrator can remove a registration on the *Content types* screen.
  - **`NUXT_CMS_MODEL_FILE=follow`** adds to the database what the app's model file has and the database lacks, at start, and never removes anything: for a developer's own machine and a CI database.
  - **Access tokens** have a new right, *Content types*, which only an administrator can give. It reads the types, changes them and registers code, at the new routes under `/api/cms/_model`. It never deletes for good.
  - **Changed:** a choice field of a custom type is typed as its known values or any other text (`'a' | 'b' | (string & {})`), and the OpenAPI document names its values as examples. An administrator can add a choice at any time. Choice fields written in `cms.config.ts` are typed as before.
  - **Fixed:** the dialog that makes an access token on the account page offers "Create and edit" and its three rights again.

### Patch Changes

- The links to the documentation point to the website's new address, https://tinyzoo.dev (the starter's `AGENTS.md`, `llms.txt`). The old address redirects there.

## 1.15.0

### Minor Changes

- Experimental: in multi-tenant mode a site can have content types of its own (`NUXT_CMS_CUSTOM_TYPES=on`). Its administrators make and change them in the admin, under *Settings › Content types*, and each type is a real table in the site's own database. A site's directory row may switch them off for that site or set its limits (`config.customTypes`). The feature may change in a minor release.

  - `customTypeBlocks()` gives a design's pages two blocks that show such types: a list of entries and entries picked by hand. Spread it into the blocks of `definePages`. What the blocks store is typed as `CmsBinding`.
  - A type with pages gives each entry its own address, in the sitemap and the site search.
  - `GET /api/content/_types` lists a site's own types with their labels and fields; `{ types: [] }` for every other site. `GET /api/health/sites` names each site's `loads` and the version of its own types.
  - Removing a field or a type hides it, with its content, for good: it leaves the admin, the API, search, the sitemap and the generated types, and can be restored at any time. An administrator deletes a removed thing for good, by hand, in the admin (*Delete for good*) or with `POST /api/cms/_model` and the operation `purge`, at the earliest a minute after it was removed. The server deletes by itself only what held nothing when it was removed, after an hour. Removed things do not count toward the limits; a site keeps at most as many removed types as its type limit, a type at most as many removed fields as its field limit.
  - `tinyzoo export` and `import` refuse a site with types of its own; `tinyzoo backup` and `restore` copy them with the rest of the database.

  A site without the switch runs as before.

### Patch Changes

- A rich-text field of a site's own content type that is removed and then restored shows its saved text again in shared editing. A working copy made while the field was removed had no text for it, so the field could show empty and be saved empty.

## 1.14.0

### Minor Changes

- The cookie banner (`<CmsConsent />`) looks calmer, and no longer looks selected when a page opens. It took the focus on arrival (so a keyboard or screen reader reaches it first) and the browser drew a focus ring around it for every visitor; it still takes the focus, without the ring, and the next Tab shows the ring on its first button. On a large screen it is now a small card in the bottom right corner (`--cms-consent-width` defaults to 25rem); at phone width it runs along the bottom edge and the settings rise from the bottom. "Accept all" and "Reject all" stay side by side, the same size and style, with "Settings" as a quieter line under them; the settings dialog has softer switches and a calmer footer. The `--cms-consent-*` variables work as before.
- Experimental: one build can carry several content models, and in multi-tenant mode each site uses the model its directory row names. The app's `cms.config.ts` exports `models = defineModels({ shop: { config: shop, migrations: 'models/shop/server/db/migrations' } })`, where `config` is what a model's own `cms.config.ts` exports and `migrations` is its migrations folder. A site's row gets the field `model` (in the JSON file and in the `row` of `tenant_sites`); a row without it uses the app's own `cms.config.ts`, and a row naming a model the build does not have is refused like any other bad row. `defineModels` may change in a minor release.

  - `useCms().reg`, the admin graph, `/api/content-types.ts`, `/api/openapi.json`, the search, the sitemap and the forms follow the site's model. Sites of one model share one registry.
  - Each model's migrations are bundled with the build, and each site is migrated with its own model's.
  - Every model of a build must register the same plugins with the same options, in the same order: the build registers their pages, routes and texts once. When they differ, the build stops with a message that names the models, and so does a server start in production.
  - Two models may now have a relation table of the same name: each gets its own table object, with foreign keys to its own tables.

  A site whose `cms.config.ts` does not export `defineModels` runs as before.

## 1.13.0

### Minor Changes

- A site that moves to another address can redirect its old one. Name the old host names in `cms.redirectHosts` (`NUXT_CMS_REDIRECT_HOSTS`, separated by commas): a page asked for on one of them is redirected for good (301) to the same path and query on `cms.publicUrl`. The API, build assets and `/.well-known/` still answer on the old name, so a monitor or a connected tool that calls it with a token keeps working.

### Patch Changes

- The link to the documentation in a new project's `AGENTS.md` points to the website's new address, https://tinyzoo.site. The old address still works.

## 1.12.0

### Minor Changes

- Experimental: people can sign in to the admin with their tinyzoo account, next to the site's own password. With `cms.auth.account` (`NUXT_CMS_AUTH_ACCOUNT_ISSUER`, `_CLIENT_ID`, `_CLIENT_SECRET`) the sign-in page gets a button for the account, and the site's name at the top of the admin becomes a menu of the person's other websites of the same owner, with their role in each. Roles and people stay on the site: the account says who the person is, and the site lets in a user connected to that account, or an active or invited user with the account's verified email address. Somebody accepted this way has no password on the site and can set one from their account page. Without the three settings nothing changes. The admin guide describes it; the settings and the behaviour can change in a minor release.
- The admin can take its name from the site's own content. With `cms.admin.nameFrom: 'siteSettings.siteName'` (a global and one of its text fields) the sidebar, the tab title, the sign-in pages and the emails show that field's value, read when the site runs: renaming the site in *Site settings* renames the admin, and one build can serve sites with different names. While the field is empty the admin keeps `cms.admin.name`. A site without `nameFrom` behaves as before.
- Experimental: one running app can serve many sites that share its content model (`NUXT_CMS_TENANCY_MODE=multi`). Each site is found by its host name and has its own database and database user, its own files, sessions, settings and caches; work that names no site gets an error instead of a default site. The mode is not documented for use yet and may change without notice: `docs/multi-tenant-plan.md` holds its design and what was measured.

  - The site directory is a JSON file (`NUXT_CMS_TENANCY_FILE`) or a table in Postgres (`NUXT_CMS_TENANCY_DATABASE_URL`, `NUXT_CMS_TENANCY_TEMPLATE`), reread when it changes. With `NUXT_CMS_TENANCY_KEY` set, the database address and the secret of every site are stored encrypted.
  - A site has a main host, hosts that redirect to it and hosts it is served on without a redirect, and a state: active, paused, read-only, or moved (every request is redirected to its new address).
  - One cap on the database connections of all sites together (`NUXT_CMS_TENANCY_MAX_CONNECTIONS`), sites that give their memory back after 15 minutes without use (`NUXT_CMS_TENANCY_IDLE_MINUTES`), scheduled tasks that open a site's database only when that site has work due, and a list of the sites for whoever runs the process (`GET /api/health/sites` with `NUXT_CMS_TENANCY_OPERATOR_TOKEN`).

  A site that does not set the variable runs as before, with one site per app. Inside the package, everything a site keeps in memory is now declared per site (`cmsSiteScoped`) or shared on purpose (`cmsProcessWide`), and a unit test refuses undeclared module-level state in the server code.
- A choice can follow another choice. `f.select({ optionsBy: { field: 'look', options: { atelier: ['bronz', 'oliva'], negativ: ['mosaz'] } } })` makes the admin offer only the options listed under the other field's value, and move the value to the first of them when the other field changes and the chosen one is no longer offered. `swatches` (`{ bronz: ['#7a5a3a', '#faf8f4'] }`) shows a few colours as dots beside an option's name, for a palette. The stored value is still any of `options`; a select without `optionsBy` behaves as before.
- Two storage settings.

  - `cms.storage.s3.prefix` (`NUXT_CMS_STORAGE_S3_PREFIX`): a place of the site's own inside a bucket, such as `sites/7f3a`. Every object is stored under it; the keys in the database and the addresses under `proxy` and `redirect` stay as they are. `tinyzoo backup`, `restore`, `export` and `import` use the same place.
  - `cms.storage.maxBytes` (`NUXT_CMS_STORAGE_MAX_BYTES`): how much the whole site may store. An upload that would go over is refused with `413` and the admin says there is not enough space left. The status route reports the limit as `media.limitBytes`.

  The limit is checked again when the file's row is inserted, under a lock per site, so uploads that arrive together cannot all see room. `maxBytesPerUser` is checked the same way now. With neither set, uploads work as before.

## 1.11.0

### Minor Changes

- Analytics follow the cookie banner by default. Without `mode`, a site whose consent plugin asks about `analytics` now counts in the `consent` mode: a visitor who allows statistics is also known from one visit to the next (the reports "Among visitors who agreed to cookies"), and one who rejects them is counted without a cookie. A site without a banner stays `cookieless`, and a `mode` set by hand is kept. To keep a banner site's statistics cookieless, set `analyticsPlugin({ mode: 'cookieless' })`.

## 1.10.0

### Minor Changes

- **Pictures no longer take a small server down.** A page full of new photos used to resize them all at once on the server; on an instance with 256 MB of memory that was enough for the host to kill it. Now:

  - The smaller copies of an uploaded picture are made right after the upload, in the background, so no visitor waits for one. The server works on one picture at a time (decoded once, every width drawn from it, the original read as it is decoded); a width a visitor asks for before it exists is made on the spot and goes before the background work.
  - More widths, closer to real screens: 320, 480, 640, 750, 828, 960, 1080, 1280, 1440, 1920 and 2560 px. `<CmsImage>` lists them by itself.
  - Pictures uploaded before are caught up by a new scheduled task, `cms:media-sizes` (every minute, newest first). Nothing to do; the site's status says how far it is (`media.sizes`).
  - A site that uses `@nuxt/image` gets tinyzoo's provider by default: the pictures in `public/` get their copies when the site is built, and `<NuxtImg>` picks one instead of resizing with IPX on every request. `cms: { images: { static: false } }` or an `image: { provider }` of the site's own keeps the old behaviour.
  - The status (`GET /api/health/status`) also says how much memory the instance holds and, in a container, its limit and peak (`instance.memory`).

  **Upgrade**

  1. Run `tinyzoo upgrade` and commit the migration it writes: it adds the table `cms_media_sizes`.
  2. Deploy. With `NUXT_CMS_MIGRATIONS_ON_START=true` the migration is applied at start; otherwise run `tinyzoo up`. The copies of existing pictures are then made in the background within minutes.
  3. Only if the site sets `image: { provider: 'ipx' }` in `nuxt.config.ts`: remove it to use the copies made at build (the build warns while it is there).

## 1.9.0

### Minor Changes

- The status route (`GET /api/health/status`) now tells the client's brand: the name, brand colour and logo addresses from `cms.admin`, and a PNG of the mark. A fleet monitor such as Keeper can show each site with its own logo.

## 1.8.0

### Minor Changes

- The admin's menu is shorter and in an order that makes sense. The forms' messages are one row beside Home ("Messages from the website", with the forms as a row on the page), collections sit under "Content", pages, the site's globals and the media library under "Website", and everything else is behind one "Settings" row that swaps the menu for the settings' pages. A site says what comes first with `defineAdminMenu` in `cms.config.ts`, and an administrator can rearrange the menu for everyone in the admin (Settings → "Arrange the menu"). Nothing has to change in a site: without `defineAdminMenu` the rows keep the order of their names.

## 1.7.0

### Minor Changes

- **Analytics: a friendlier Visitors page, with a Simple and a Detailed view.**

  - The Analytics page is now called Visitors in English and German (Czech keeps Návštěvnost). It opens in a **Simple** view: one number and a few sentences in plain words on a cream moment ("1 284 people visited the website in the last 7 days. That's 179 more than the 7 days before. The busiest day was Tuesday…"), who is on the website right now, visitors as one warm line with the period before dashed, three numbers said the way a person would ("4 in 10 leave after one page"), and the lists as questions: What do they read? How do they find you? What do they use? Where are they from?
  - The **Detailed** view has the usual terms (unique visitors, pageviews, bounce rate, average time), both lines, every list and tab (entry pages, websites, campaigns, UTM, browsers, systems, languages) and the comparison switch. Changes are shown as percentages without red or green: a quieter week is not an error.
  - Each person's choice is remembered (cookie `cms_analytics_view`). Clicking a row still filters the whole page, in both views.
  - The home page card says it in a sentence too, shows who is on the website now, and lists the most read pages by title.
  - Visitors are drawn in a warm terracotta and pageviews in blue (checked for colour-blind readers and contrast in light and dark). The lists have a thin bar under each row, with room between rows, and their hover colour works again.

  **Upgrade**

  Nothing to do.

## 1.6.0

### Minor Changes

- **Analytics: sites share today's visits live with Keeper.**

  - `GET /api/content/_analytics/live` answers today's visits so far for a tool that watches many sites: who is on the site now (the last five minutes), today's totals, visitors and pageviews by hour, today's top pages, sources, countries and devices, and yesterday up to the same time to compare with. It is read with the status token and guarded like `/api/health/status` and the daily totals (format `tinyzoo-analytics-live`, version 1; `AnalyticsLive` in `tinyzoo/analytics`).
  - The `analytics` key of `/api/health/status` says where: `livePath`.
  - The numbers are counted the way the admin's Analytics page counts them, so both agree. Nothing in the answer tells one visitor from another.

  **Upgrade**

  Nothing to do.

## 1.5.0

### Minor Changes

- **Admin: an About page that says which version the site runs.**

  - **Settings → About** (`/admin/about`) shows the tinyzoo version, since when the server runs (the last deploy or restart), Node.js, the state of the database migrations and the plugins with their versions. Everyone signed in sees it, also an author without any settings.
  - **Copy details** puts these facts on the clipboard as plain lines, ready for a message to whoever looks after the website. The editors' guide says so under "When you're stuck".
  - A site that turned tinyzoo's signature off (`cms.admin.signature: false`) shows its own name there instead of tinyzoo's.
  - `GET /api/cms/_about` answers the page, for anyone signed in. It carries no content and no personal data.

  **Upgrade**

  Nothing to do.

## 1.4.0

### Minor Changes

- **New sites count their visits.** `tinyzoo init` and `pnpm create tinyzoo` have a new part, `analytics`, on by default like the others: the site's `cms.config.ts` lists `analyticsPlugin()` (cookieless), the first migration makes its tables, and the README points at the sentence for the privacy policy. `--presets` without `analytics` leaves it out.

  **Upgrade**

  Nothing to do. A site made earlier switches analytics on as in "Switching it on" in `docs/analytics.md`.

### Patch Changes

- **Analytics: clearer about who is counted, and no switch to stop it by accident.**

  - The Analytics page says under "On the website now" that your own visits are not counted while you are signed in to the admin. Opening the website in the same browser no longer looks like counting is broken.
  - The "Counting visits" switch is gone from the top of the Analytics page. Counting is switched off in Settings → Counting visits, and the admin asks first. While it is off, the Analytics page says so and links to the setting.
  - `f.boolean({ confirmOff })`: a switch whose "off" stops something asks before it is saved switched off, with your text. Analytics uses it for "Count visits".

  **Upgrade**

  Nothing to do.

## 1.3.0

### Minor Changes

- **Analytics for a fleet monitor.** With the analytics plugin, a tool that looks after many sites (tinyzoo's Keeper) can read the daily totals with the site's status token:

  ```sh
  curl -H "x-api-key: $NUXT_CMS_STATUS_TOKEN" "https://example.com/api/content/_analytics/rollups?from=2026-10-01&to=2026-10-31"
  ```

  - It is guarded like `/api/health/status`: off (`404`) without `NUXT_CMS_STATUS_TOKEN`, the token as `x-api-key` or `Authorization: Bearer`, 30 requests a minute per address. At most 400 days at once.
  - The answer has a format of its own, `tinyzoo-analytics-rollups` version 1 (`AnalyticsRollups` in `tinyzoo/analytics`), frozen like the status: per day the visitors, visits, pageviews, bounces and engaged time, and the 10 pages (with entry titles), sources, countries and devices with the most visitors. Never a single page view, a visitor hash or a consent id.
  - `/api/health/status` gets an `analytics` key when the site uses the plugin: `{ enabled, collecting, since, rollupsPath }` (`CmsStatusAnalytics`). Keys are only added, so the status stays version 1.

  See "For a fleet monitor" in `docs/analytics.md`.

  **Upgrade**

  Nothing to do.
- **Website analytics in the site's own admin: `tinyzoo/analytics`.** A new first-party plugin counts the website's visits without cookies and without storing anything in the visitor's browser, so the site needs no consent banner for it:

  ```ts
  import { analyticsPlugin } from 'tinyzoo/analytics'

  export const plugins = [analyticsPlugin()]
  ```

  - **The tracker** (about 1.3 KB, 0.8 KB compressed, no dependencies) sends a page view on load and on every route change, and how long the page was visible. It skips the admin, its preview and automated browsers. The server skips robots and signed-in editors, answers at once and writes the views in batches.
  - **Visitors** are a daily hash of a random salt, the site, the address and the user agent. The salt is replaced and deleted every day. The address is never stored.
  - **The Analytics page** shows the headline numbers against the period before (visitors, visits, pageviews, views per visit, bounce rate, average time, and who is on the website now), visitors and pageviews over time, and lists of pages (by entry title, linked to the editor), entry pages, sources and campaigns, countries, devices, browsers, systems and languages. A click on any row filters the whole page; the filters live in the address.
  - **The admin's home** gets a card with the last 7 days and the most read pages. **The entry editor** gets a "Visits" panel with the last 30 days of the entry.
  - **Countries** come from the CDN's header, or from a country database file (`NUXT_CMS_ANALYTICS_GEOIP_FILE`, MaxMind format, such as DB-IP's free "IP to Country Lite").
  - **Storage.** Single page views are kept `keepRawDays` (default 90) and turned into daily totals every night, which stay. Administrators can stop counting in the admin; `NUXT_CMS_ANALYTICS_ENABLED=false` stops it on a server.

  `docs/analytics.md` describes it, with a sentence for the site's privacy policy in English, Czech and German. New public exports in `tinyzoo/analytics`: `analyticsPlugin`, `AnalyticsOptions`, `dailyRollups`, `DailyRollup`.

  The entry editor now also leaves out a plugin's panel, heading included, when its component renders nothing. On touch screens, switches (a yes/no field, for one) keep their drawn size; the 44 px minimum for controls had stretched them into a large circle. They get the 44 px as an invisible tap area instead.

  **Upgrade**

  Nothing to do for a site that does not add the plugin. A site that adds it runs `tinyzoo generate` and `tinyzoo up` once, for its three tables.
- **A cookie banner: `tinyzoo/consent`.** A new first-party plugin asks visitors which cookies the website may use, keeps the answer in a first-party cookie and logs it, so the site can show that a consent was given:

  ```ts
  import { consentPlugin } from 'tinyzoo/consent'

  export const plugins = [consentPlugin()]
  // app.vue: <CmsConsent />
  ```

  - **`useConsent()`** gives the site's code `granted(category)`, `choice`, `decided`, `ready`, `open()` (a "Cookie settings" link) and `onChange(cb)`, to load a video, a map or a pixel only after a yes. It is also everything a banner of the site's own needs, with its own markup and styles: `bannerVisible`, `settingsOpen`, `close()`, the `texts` from the admin, the `categories` with their services and whether each is granted, the settings' switches `draft` (`v-model`) and `set()`, `acceptAll()`, `rejectAll()`, `save(choice?)`, and `saving` and `error` for the request that logs the choice and sets the cookie. It works without `<CmsConsent>` on the page, the analytics modes included.
  - **`<CmsConsent />`** is the ready-made banner and a settings dialog with a switch per category, built on `useConsent()`. Optional: a site that leaves it out gets none of its markup or CSS. "Reject all" and "Accept all" are the same size and style. It works with the keyboard (focus, Escape) and at phone width, uses no Tailwind classes, and is themed with `--cms-consent-*` variables. `unstyled` leaves the default styles out. Slots replace its parts, each given the whole `useConsent()`: `banner`, `actions`, `settings`, `category`, `settings-actions`, or `default` for everything.
  - **Categories:** `necessary` (always on), `analytics`, `marketing`, and a site's own with localized texts (`categories`). Editors can change every category's name and description in the admin, the site's own too.
  - **Services and cookies:** `services` lists, per category, the services behind it: name, provider, purpose, cookie names, duration and a privacy link. The settings show them folded under each category. The plugin describes its own cookie, and the analytics plugin in the `consent` and `strict` modes what it keeps.
  - **The cookie** `tz_consent` holds the categories, the version of the texts, the day and a random consent id. `SameSite=Lax`, `Secure` in production, `cookieDays` (365, at most 395). Nothing else is stored on the device.
  - **The texts** are editable in Settings → Cookie banner (per language with `localized: true`), with standard texts in Czech, English and German. **Ask everyone again** raises their version, and everyone is asked anew.
  - **The consent log** `consent_log` keeps the consent id, the time, the choice, the version and the action (`given`, `changed`, `withdrawn`), with no address and no browser, for `keepLogDays` (three years). The Cookie consent page shows the answers in counts only.

  **Analytics with a cookie banner.** `analyticsPlugin({ mode })` takes `'cookieless'` (the default, as before), `'consent'` or `'strict'`. `consent` keeps the consent id with the views of visitors who allowed statistics, and adds a section "Among visitors who agreed to cookies (N % of visits)": unique visitors over the whole period, new and returning, how often they come back. When someone takes statistics back, their consent id is removed from their views. `strict` sends nothing until statistics are allowed. The headline numbers count the daily hash in every mode. Both need the consent plugin; the build stops with a message without it. `docs/analytics.md` explains when each fits, with privacy-policy sentences.

  **Plugins can bring composables:** `defineCmsPlugin({ composables })`, auto-imported in the website and the admin.

  New public exports: `consentPlugin`, `ConsentOptions`, `ConsentCategoryDef`, `ConsentServiceDef` in `tinyzoo/consent`; `AnalyticsMode` in `tinyzoo/analytics`; `CmsConsentProps`, `CmsConsentChoice`, `CmsConsentApi`, `CmsConsentTexts`, `CmsConsentCategory`, `CmsConsentService`, `CmsReadonlyRef` in `tinyzoo`. `docs/consent.md` has a complete banner of a site's own, the slots, and the reference of `useConsent()`. `<CmsConsent>` and `useConsent()` join the frontend kit.

  **Upgrade**

  Nothing to do for a site that does not add the plugin, and the analytics plugin keeps counting as before. A site that adds the consent plugin runs `tinyzoo generate` and `tinyzoo up` once, for its tables.
- **Plugins can bring tables, app plugins, home widgets and editor panels.** Four new options of `defineCmsPlugin`:

  - `tables` and `tablesSource`: plain Drizzle tables that are not entries (a log of events, totals per day), named `<plugin>` or `<plugin>_…` like entities. `tinyzoo generate` writes them into the site's `schema.ts`, so they get migrations with the site's own tables, and refuses source that differs from the tables the server queries. On the server they are in `useCms().reg.pluginTables`.
  - `appPlugins`: Nuxt app plugins (`defineNuxtPlugin`) for the website and the admin, with `mode: 'client' | 'server' | 'all'`.
  - `dashboardWidgets`: cards on the admin's home page, from the plugin's `components`, sorted by `order`, optionally for administrators only. A widget with nothing to show leaves no gap.
  - `entityPanels`: panels in the side column of the entry editor, for every collection or the ones named. The component gets `entity`, `id` and `locale`.

  New exported types: `CmsPluginAppPlugin`, `CmsDashboardWidget`, `CmsEntityPanel`. `docs/plugins.md` and `docs/plugin-reference.md` describe each option.

  **Upgrade**

  Nothing to do. A site without plugins that use these options gets the same `schema.ts` and the same admin as before.

## 1.2.0

### Minor Changes

- **An MCP server at `/api/mcp`, with personal access tokens.** A program that speaks MCP can read and edit the site's content: describe the collections, list, read, create and change entries and globals, publish and unpublish, delete, search, and upload files. Rich-text fields can be written and read as Markdown.

  **A program signs in with OAuth: the address is the whole setup.** It finds the sign-in from the server's 401, registers itself, and sends its person to a new admin page, `/admin/connect`, to choose what it may do. It then gets an access token for an hour and a refresh token that lasts 60 days from its last use (PKCE required; RFC 8414, 9728, 7591, 7009). Each connection is listed on the person's account page and revoked there.

  A program that cannot sign in, or a script, takes a token made by hand (`tzp_…`): each person makes their own on their account page, picks what each may do (edit, publish, delete, change files, only some collections) and can revoke them there. A token never does more than its person's role, and every tool goes through the admin's own server code, so validation, publishing rules, field access, revisions, webhooks and the audit log apply as in the admin. Changes are recorded under the person, with `via: 'mcp'` in the audit log. Only the SHA-256 of a token is stored.

  It needs the built-in sign-in. `cms.mcp: false` (`NUXT_CMS_MCP_ENABLED=false`) turns it off. See `docs/guide/mcp.md`.

  **Upgrade**

  Run `pnpm exec tinyzoo upgrade` as on every upgrade: it writes a migration that adds the tables `cms_access_tokens`, `cms_oauth_clients`, `cms_oauth_requests` and `cms_oauth_codes`. Commit it with the update; nothing else changes.

  A site whose own app already serves `/.well-known/oauth-authorization-server` or `/.well-known/oauth-protected-resource`: those addresses are now tinyzoo's while `cms.mcp` is on.

## 1.1.1

### Patch Changes

- **Fields in the admin stand out from the page.** A field was a white box on the white workspace with a 1.5:1 outline, so a form read as one white sheet. Inputs, textareas, selects, date pickers, a switch's row, a rich-text field and the options not chosen now have the raised grey as their fill, and their outline reads at 3:1 on the page, on a card and on the fill (WCAG 1.4.11), in light and dark mode and with every accent. The field with the cursor and the chosen option take the page colour, so the one in use stands out. A field someone may not change keeps reading as locked: no fill, a dashed outline and the lock.

  **Upgrade**

  Nothing to do. A site that drew its own fill or outline on the admin's fields can remove it.

## 1.1.0

### Minor Changes

- **`GET /api/health/status`: a summary of the site for a tool that watches many sites.** It answers with the tinyzoo and Node.js versions, whether the database answers and how big it is, the state of start-up migrations, every collection with its entry count and last edit, how many entries wait for a translation, how many accounts are active and signed in lately, media files and their size, webhooks, the server errors of the last 24 hours and the plugins (`CmsStatus`). It holds numbers, dates and versions only: never content, names, emails or secrets.

  The route is off (`404`) until `NUXT_CMS_STATUS_TOKEN` (`cms.status.token`) is set, and then asks for that token as `x-api-key` or `Authorization: Bearer`.

  **Upgrade**

  Nothing to do. To use it, set `NUXT_CMS_STATUS_TOKEN` to a long random value. `docs/deploying.md` has the details (Site status).

## 1.0.1

### Patch Changes

- **The admin keeps its own colours when the site sets Nuxt UI's.** A site whose stylesheet sets `--ui-bg` (or another Nuxt UI role) for its own pages no longer changes the admin. Before, a cream page colour turned the admin's page cream too, and the cream welcome card and the current page in the sidebar disappeared into it. The admin now declares every Nuxt UI role itself and paints `<html>` with its own page colour. A site's `:root.dark` no longer changes the admin's radius in dark mode either.

  **Upgrade**

  Nothing to do.
- **Indigo's links and text in dark mode read as well as the other colours'.** With `accent: 'indigo'`, dark mode drew links, the current page in the sidebar and the buttons in a shade that read at 4.27:1 on charcoal, under the 4.5:1 that text needs and the other built-in colours reach. Dark mode now draws a slightly lighter indigo (4.76:1). Its soft buttons and the search's matched letters get a little more colour too, as they still read on it. Light mode is unchanged.

  **Upgrade**

  Nothing to do.
- **Changing a picture's alt text works when a global holding it has no `titleField`.** `PATCH /api/cms/_media/:id` answered 500 (`Cannot convert undefined or null to object`) when the picture was used by a global without a `titleField`, or by an entry whose `titleField` is a picture. The file's usage list ("Used in") now shows such an entry without a title instead of failing.

  **Upgrade**

  Nothing to do. A `titleField` added only to get around this can stay or go.
- **`tinyzoo generate` refuses a `content.populate` or `content.hidden` key that is not a field, as the types do.** A nested key such as `populate: ['sister.logo']` was a type error (TS2322), but `generate` accepted it without a word and the content API ignored it. Now `generate` stops and says why: `populate` and `hidden` take the entity's own fields, and a picture inside a group, a list or blocks is always delivered without `populate`. A misspelt `hidden` key is caught the same way, instead of leaving the field it meant public. The server still ignores such a key, so a site already running with one keeps working.

  **Upgrade**

  If `tinyzoo generate` stops on `content.populate names "…"`: remove that key. A picture inside a group comes in the response anyway.
- **The four built-in colours tint the whole admin, as a brand colour does.** With `accent: 'indigo'`, `'blue'`, `'violet'` or `'emerald'`, the moments (the sign-in pages, the welcome card, the current page in the sidebar and in a form's section menu) are now a faint tint of that colour instead of tinyzoo's cream. In dark mode they are charcoal leaning toward it, and the animals take one muted shade of it. Before, a preset coloured only the buttons and links, and the pink animal on a cream card looked half-branded next to them. The page and cards stay white (dark in dark mode), and every text on the tinted moments still reads. `mono`, the default, keeps cream and the colourful animals.

  **Upgrade**

  Nothing to do. `animals: false` still hides the animals for any accent.
- **A redirect to an address with a `#anchor` keeps the visitor's query.** The query of the old address was put after the anchor (`/merch#shop?utm_source=x`), where the browser takes it as part of the anchor and the page never sees it. It now goes before the anchor (`/merch?utm_source=x#shop`). A target with a query of its own is still kept as it is.

  **Upgrade**

  Nothing to do.
- **Two parts of the content model with the same name are refused when the config loads, with both named.** An entity `courseSignup` and the choice field `signup` of `course` both became `courseSignup` in the generated `schema.ts` (and `course_signup` in the database). Nothing said so until drizzle-kit failed with `Multiple exports with the same name "courseSignup"`. tinyzoo now checks every table, translation table, many-to-many junction and choice field when it reads `cms.config.ts`, and names the two that clash and how to rename one.

  **Upgrade**

  Nothing to do. Such a config never got a migration, so no running site has one.
- **`tinyzoo seed` compares decimals by their value.** The site gives a decimal (`f.number({ int: false })`) back as text (`"2.50"`, or `"49.13504"` inside a group), and the seed compared that with its own number (`2.5`). So every run printed `✓ updated …` and saved a new version. Now `2.5`, `"2.5"` and `"2.50"` are the same decimal, in a field, a group, a list or a block, and a second run saves nothing, as the seeding guide says.

  **Upgrade**

  Nothing to do. A seed that writes decimals as text (`toFixed(2)`, `String(…)`) only to get around this can write plain numbers again.
- **`tinyzoo seed` gives the items of a list inside a group their ids.** A seed that wrote a list inside a group (on a global or an entry) failed with `422 … tagline.0.id: Invalid input: expected string, received undefined`. The seed now makes stable ids for those items as it does for blocks and other lists, so the items need no `id` and a second run changes nothing.

  **Upgrade**

  Nothing to do.
- **`tinyzoo seed` refuses a file folder the site would rename, instead of uploading the files again on every run.** The media library's folders have one level. The site files `Lektoři/fotky` as `Lektoři fotky`, so the seed's second run looked under the name it was given, found nothing and uploaded every file again. The seed now stops on such a folder (`/`, `\`, doubled spaces or spaces at the ends) before uploading anything, says how the site would file it, and suggests a name. An empty folder (`folder: ''`) counts as no folder, as on the site.

  **Upgrade**

  A seed that stops with `the folder "…" cannot be used`: write the folder without `/`, for example `Lektoři – fotky`. Files uploaded earlier under the renamed folder stay in the library. Remove the duplicates there, or move them to the new folder name.

## 1.0.0

### Major Changes

- tinyzoo 1.0: the public API is frozen and follows semver ([docs/stability.md](https://github.com/tinyzookeeper/tinyzoo/blob/main/docs/stability.md)). An update within 1.x does not break your site, and a breaking change waits for 2.0. What is frozen is listed by name in [docs/api-surface.md](https://github.com/tinyzookeeper/tinyzoo/blob/main/docs/api-surface.md): the config API, the content API and `@tinyzoo/client`, the `cms` options and `NUXT_CMS_*` variables, the webhook and the Nitro hooks, the CLI, the frontend kit and the admin's extension points. Before the freeze, 1.0 removes what 0.6 deprecated; the entries below say what.

  **Upgrade**

  Follow "From 0.7 to 1.0" in [docs/upgrading.md](https://github.com/tinyzookeeper/tinyzoo/blob/main/docs/upgrading.md#from-07-to-10), and name the version: `pnpm up tinyzoo@^1.0.0 @tinyzoo/client@^1.0.0`. A site that saw no `[tinyzoo] deprecated:` line on 0.6 or 0.7 only updates its packages. From 1.0 on, a plain `pnpm up tinyzoo @tinyzoo/client` takes every 1.x release.
- An entity's `insertSchema` and `updateSchema` (zod) are `@internal`. They follow zod's own major versions, so 1.0 does not freeze them. An entity's `table` is frozen for reading: one column per field under its config key (a relation's as `<field>Id`), plus `id`, `createdAt`, `updatedAt`, `createdBy` and `updatedBy`. The SQL names behind them are not frozen.

  **Upgrade**

  Nothing to do for most sites. Access rules and plugin queries that read `table` keep working. Code that validates with `insertSchema` or `updateSchema` keeps working, but may need a change when tinyzoo moves to a new zod.
- Names that belong to tinyzoo are refused where they are written, so what tinyzoo adds in 1.x can never collide with a site's own names; and the addresses tinyzoo writes into content are frozen.

  - **Field names**: like entity names, a letter first, then letters, digits and `_` (no spaces, dashes or accents). Names starting with `_` are tinyzoo's. `path`, `paths`, `breadcrumbs` and `preview` are reserved in every entity (tinyzoo writes `path` and `breadcrumbs` onto the items of a page tree and `paths` onto translated items, overwriting a field of that name; `preview` is a parameter of the content API), next to `id`, `createdAt`, `updatedAt`, `createdBy`, `updatedBy`, `parentId`, `locale` and `locales`.
  - **Entity names**: `email` and `privacy` are reserved (admin pages), and so is every name starting with `cms`, in any case (tinyzoo's own `cms_*` tables and `Cms*` schema names).
  - **Plugins**: a plugin's `contentPath` starts with `_<plugin name>` (`_shop/feed` for the plugin `shop`; the forms plugin keeps `_form`). `_tree` and `_form` join `_global`, `_search` and `_sitemap` as content API addresses no plugin may take.
  - **`@tinyzoo/client`**: root members added after 1.0 start with `$`, which no collection name can, so a new member never hides a collection. `collection`, `global`, `openapi` and `search` stay as they are.
  - **Frozen addresses under `/api/cms`**: `/api/cms/_media/raw/<key>` (a file's stored address, and the `src` of pictures in rich text), `/api/cms/_media/img/<id>/<width>.webp` (the smaller copies `<CmsImage>` lists in srcset, cached a year) and `/api/cms/_brand/<file>` (the logo in e-mails already sent) keep working within a major, and the widths (320, 640, 960, 1280, 1920) may only grow. The rest of `/api/cms/**` stays the admin's own API.

  **Upgrade**

  Nothing to do unless `defineEntity` or `defineSingleton` (or `defineCmsPlugin`) now stops your site at start or at `tinyzoo generate` with a message naming the field, entity or route:

  1. A field named `path`, `paths`, `breadcrumbs` or `preview`, starting with `_`, or with a character other than letters, digits and `_`: rename it in `cms.config.ts`. A rename is a migration: follow [Renaming a field](https://github.com/tinyzookeeper/tinyzoo/blob/main/docs/upgrading.md#renaming-a-field), then run `tinyzoo generate` and `tinyzoo client`.
  2. An entity named `email`, `privacy` or starting with `cms`: rename it, following [Renaming an entity](https://github.com/tinyzookeeper/tinyzoo/blob/main/docs/upgrading.md#renaming-an-entity).
  3. A plugin whose `contentPath` does not start with `_<plugin name>`: move the route there, and update the website code that calls it.
- What 0.6 deprecated is removed. Each one now stops the build or the config with a message that says what to write instead.

  - **`cms.databaseUrl`** in `nuxt.config.ts` is gone. The build stops if it is still set. The database address comes from `DATABASE_URL` (or `NUXT_CMS_DATABASE_URL`) in the environment, at runtime. The CLI no longer reads it from `nuxt.config.ts` either.
  - **`defineEntity(name, { singleton: true })`** is gone. It is a type error, and `defineEntity` throws. `defineSingleton(name, { … })` stays.
  - **`FormOptions` from `tinyzoo`** is gone. Import it from `tinyzoo/forms`.
  - **`CMS_SCHEDULER_CRON` and `CMS_RETENTION_CRON`** are no longer read. The build stops if one is set, and names the option to use.
  - **A field named `page`, `limit`, `sort`, `dir` or `q`** in a public collection is now an error, not a warning.

  **Upgrade**

  A site that saw no deprecation warning on 0.6 or 0.7 has nothing to do. The warning is a line that starts with `[tinyzoo] deprecated: …`, in the output of `nuxt build` or in the server's log. Otherwise, follow "From 0.7 to 1.0" in [docs/upgrading.md](https://github.com/tinyzookeeper/tinyzoo/blob/main/docs/upgrading.md#from-07-to-10):

  1. In `nuxt.config.ts`, delete `cms.databaseUrl`. Set `DATABASE_URL` (or `NUXT_CMS_DATABASE_URL`) where the site runs, and in `.env` for the CLI.
  2. In `cms.config.ts`, change `defineEntity('x', { singleton: true, … })` to `defineSingleton('x', { … })`. Same table, same address, same admin.
  3. Change `import type { FormOptions } from 'tinyzoo'` to `from 'tinyzoo/forms'`.
  4. If your build sets `CMS_SCHEDULER_CRON` or `CMS_RETENTION_CRON`, write `cms: { scheduler: { cron: '…' }, retention: { cron: '…' } }` in `nuxt.config.ts` instead, and remove the variables.
  5. Rename a field called `page`, `limit`, `sort`, `dir` or `q` in a public collection. A rename is a migration: see "Renaming a field" in `docs/upgrading.md`.
  6. Run `pnpm typecheck` and build. Both name anything left over.
- `searchTerms`, `matchEntry`, `highlightRanges`, `SEARCH_MAX_QUERY` and `SearchMatch` are `@internal` again. 0.6 made them public. They are no longer part of the frozen API, because the search may change how it matches (Postgres `pg_trgm`). They are still exported, and can change in any release.

  `useCmsSearch()`, `<CmsHighlight>` and the `GET /api/content/_search` route stay public and work as before.

  **Upgrade**

  Nothing to do for most sites. If your own code imports one of these five names from `tinyzoo`, it still works for now. Move to `useCmsSearch()` and `<CmsHighlight>`, or copy the few lines you need into your site.

### Minor Changes

- Two server helpers for plugins are now part of the frozen API: `useCms()` and `requireCmsUser(event)`. A plugin's route uses them to reach the database and the signed-in person, so a plugin with `"tinyzoo": "^1.0.0"` can rely on them.

  - `useCms()` returns at least `{ db, reg }`: the site's drizzle database and the `CmsRegistry`.
  - `requireCmsUser(event)` returns the signed-in person (`id`, `role`, `email`, `name`, `locale`). It throws 401 when nobody is signed in, and 403 `role-removed` when the person's role is no longer in the config.

  The other server helpers (`audit`, `parseOr422`, `rateLimit`, `clientIp`, `sendCmsMail` and the rest) stay internal.

  **Drizzle's types follow drizzle-orm.** The query helpers (`eq`, `and`, `sql` and the rest), the columns of an entity's `table` and the `db` of `useCms()` are drizzle's. Their names and what they do are frozen. Their TypeScript types come from drizzle-orm, which is still 0.x. When tinyzoo moves to a new drizzle major, the changelog says so, with an Upgrade section.

  **Upgrade**

  Nothing to do. Plugins that call these two helpers keep working, and now within semver.
- Requirements written down, and the CLI follows the site's package manager.

  - `engines.node` is Nuxt 4.6's: `^22.22.3 || ^24.15.0 || >=26.0.0` (the starter's too).
  - `drizzle-orm` is a peer dependency of `tinyzoo` (`^0.45.4`): the site installs it (sites made by `tinyzoo init` always have), so the site and tinyzoo share one copy.
  - `tinyzoo status` and `tinyzoo upgrade` check `drizzle-kit` too, against `>=0.31 <1`: tinyzoo 1.x writes migrations with drizzle-kit 0.x, and moves to drizzle 1.0 in 2.0. `tinyzoo status` now names packages that do not fit (a warning; the exit code is unchanged).
  - `tinyzoo generate` runs drizzle-kit, and `tinyzoo upgrade` runs `cms:client`, with the site's package manager (told by its lockfile, its `packageManager` field, or the one that started the command), not always pnpm; the commands they print are that package manager's.
  - The starter's scripts call the `tinyzoo` bin (`tinyzoo generate`, `tinyzoo up`, `tinyzoo seed`, `tinyzoo client …`) instead of `tsx node_modules/tinyzoo/cli/index.ts …`.

  **Upgrade**

  1. Run Node 22.22.3 or newer (22.x), 24.15.0 or newer (24.x), or 26 or later; Nuxt 4.6 asks for the same.
  2. Keep `drizzle-orm` (`^0.45.4`) and `drizzle-kit` (`^0.31.11`) in your `package.json`, as sites made by `tinyzoo init` have them. If `tinyzoo status` warns about drizzle-kit 1.0, go back to 0.x: `pnpm add -D "drizzle-kit@^0.31.11"`.
  3. Optional: in `package.json`, change scripts like `tsx node_modules/tinyzoo/cli/index.ts generate` to `tinyzoo generate` (the same for `up`, `seed` and `client`). The old form keeps working.

### Patch Changes

- Accessibility fixes in the admin.

  - **Readable tints.** With the built-in `blue`, `violet` or `emerald` accent (and `indigo` in dark mode), accent text on its own pale tint read 3.9–4.4:1: a soft button under the pointer, the search's matched letters, a hovered day in the calendar. Those tints are now drawn lighter, so the text reads at 4.5:1 or more. The accent colours and their text are unchanged. `mono` and a brand colour look as before.
  - **Visible keyboard focus.** Items in dropdowns, selects, select menus and the search now show the admin's focus ring when the keyboard reaches them, not only a faint grey. The mouse sees them as before, also after Escape closed a menu. A rich-text field in the form now shows a ring when it has the cursor, like the other fields. In the Write layout, the big title, the summary under it and the text show a ring only when you reach them with the keyboard. A click into them stays quiet while you type.
  - **The publish review on a phone.** When Tab went round from the last button to the first, the focused button could sit off screen. It now scrolls into view, with room for its focus ring at the edge of the screen. The "now or later" choice is one stop for Tab, and the arrow keys change it.

  **Upgrade**

  Nothing to do. While someone uses the keyboard, the admin puts `data-cms-keys` on `<html>`, and `data-cms-key-focus` while the keyboard put the focus where it is. The new rules in the admin's stylesheet apply only inside the admin (`html[data-cms-admin]`). A site's own admin component that uses Nuxt UI's tint classes (`bg-primary/10` with `hover:bg-primary/15`, and the like) gets the lighter tints too.
- `@tiptap/extension-collaboration-caret` takes the same `^3.34.0` range as the other TipTap packages, instead of exactly 3.34.0.
- What upgrading two real sites to 1.0 turned up:

  - **Files uploaded on 0.1 stay in the media library.** Going from 0.1 adds `cms_media.in_library` as `false` for every file, so an old library file was deleted the first time an editor replaced or cleared it. A new upgrade step, `media-in-library`, puts the existing files in the library in the run that adds the column. It does nothing on any other site.
  - **One `x-default` per sitemap entry.** When a site's `cms:sitemap` hook already adds an `x-default` alternate, tinyzoo no longer adds a second one.
  - **The upgrade guide** now says to move a site made with 0.1 to `vue-tsc` 3 (version 2 does not check the templates), that every site needs 0.2's migration, how to keep the old files in the library when stopping at 0.2 to 0.7, to drop a hook's own `x-default` from 0.5, and to update `engines.node` and list `@internationalized/date` for 1.0.

  **Upgrade**

  Nothing to do. On a site from 0.1, `tinyzoo up` (or the start with `NUXT_CMS_MIGRATIONS_ON_START`) runs the new step by itself.
- Fixes before 1.0.

  - **A global may have a field named `page`, `limit`, `sort`, `dir` or `q`.** 1.0 stops at such a field in a public collection, because those are parameters of the content API's list. It stopped at a public global too, which has no list. 0.6 and 0.7 warned about a global by mistake as well.
  - **The search treats a non-breaking space as a space.** A title written with one (Czech typography, or text pasted from a word processor) now ranks as high as the same title with plain spaces when a visitor types it.
  - **`tinyzoo backup`, `restore`, `export` and `import` say when `cms.databaseUrl` is still in `nuxt.config.ts`.** It was removed in 1.0 and is not read. Without `DATABASE_URL`, the message now says so and links the upgrade guide, instead of only "No database".

  **Upgrade**

  Nothing to do. A global you renamed after the 0.6 or 0.7 warning can stay as it is.
- Errors about what 1.0 removed link the upgrade guide on GitHub. The build error for `cms.databaseUrl` or an old cron variable, and the error for `singleton: true` on `defineEntity`, used to name `docs/upgrading.md`, a path that leads nowhere from a site's terminal. They now give the address of "From 0.7 to 1.0". The error for a field named like a list parameter links "Renaming a field". The `AGENTS.md` of a new site says how to update within 1.x: `pnpm up tinyzoo @tinyzoo/client`, and to a new major only by naming it, never with `--latest`.

  **Upgrade**

  Nothing to do. A site made before keeps its own `AGENTS.md`. To update it, replace `--latest` in its "After updating tinyzoo" paragraph as the starter's now says.
- A new site with the Search part keeps its search page out of `/sitemap.xml`. The page says `noindex`, but the sitemap listed it. `tinyzoo init` and `pnpm create tinyzoo` now write `sitemap: { exclude: [...] }` in `nuxt.config.ts` with the search page's address in each language.

  **Upgrade**

  Nothing to do for a new site. An existing site with the starter's search page adds the exclusion itself, with the page's address in every language (`sitemap: { exclude: ['/hledat', '/en/search'] }` for a Czech and English site), as step 6 of "From 0.4 to 0.5" in `docs/upgrading.md` says.

## 0.7.0

### Minor Changes

- `cms.admin.accent` takes any hex. Set it to the client's brand colour (`accent: '#B4532A'`) and the admin uses it for main buttons, the current page in the menu, links and focus rings, in light and dark mode. tinyzoo derives the shades, a lighter version for dark mode, a button's colour under the pointer and the text colour on buttons: white or ink, whichever reads better, so mid tones such as `#3B82F6` get ink text (5.0:1 against 3.7:1 for white). A contrast guard keeps everything readable (4.5:1 for text, at rest and under the pointer; 3:1 for focus rings): a colour that falls short is moved to the nearest readable one, and development prints what changed and why, in the server log at start and once per browser session in the console. A light colour keeps its buttons (yellow buttons with ink text) while links use a darker shade. Built-in names are read in any case. An accent tinyzoo cannot read falls back to `mono` with a warning in development.

  Accessibility fixes for every accent, built-in ones included:

  - **Focus rings** are a solid 2 px ring in the accent's link colour, 3:1 or more on every surface. They were the accent at 25 % (1.1–1.6:1 on white), and a yellow brand's ring was a pale yellow.
  - **Buttons under the pointer** take a shade of their own, one step away from their text, instead of the button colour at 75 %, which took white text down to 2.9:1.
  - **In dark mode the colour presets' buttons** (`indigo`, `blue`, `violet`, `emerald`) now carry dark text, readable at 6:1 or more; white was 1.9–3.1:1. Light mode and `mono` look as before.

  **Upgrade**

  Nothing to do. The hex is optional and `mono` stays the default.

  - A site on `indigo`, `blue`, `violet` or `emerald` sees dark text on its main buttons in dark mode.
  - An accent that is neither a built-in name nor a hex (a typo) now gives `mono`; before, it gave mono greys with an odd dark-mode button.
  - `data-cms-accent` on the admin's `<html>` is only `mono`, `indigo`, `blue`, `violet`, `emerald` or `brand`. Host CSS keyed to another value (a capitalised name, a hex) stops matching.
  - With a hex accent, host CSS that sets `--ui-primary` or `--ui-color-primary-*` under `html[data-cms-admin]` loses to the brand's own `<style>`. Nothing checks the contrast of what a host sets.
  - A site that styled the admin's focus rings or button hover itself in its own CSS should check that its rules still apply.
- Emails carry the client's logo and colour; the admin can be added to a phone's home screen. Invitations, password resets and the emails about a changed sign-in address show the full logo at the top (as a PNG, since Gmail and Outlook do not show SVG), or the site's name when there is no full logo. Their button is in the accent colour, and the link under it is now readable. They never carry tinyzoo's signature. tinyzoo makes PNG versions of the logo on the server (`/api/cms/_brand/full-email.png`, `mark-32.png`, `mark-180.png`, `mark-192.png`, `mark-512.png`) and a web manifest for the admin (`/api/cms/_brand/admin.webmanifest`). Without a mark, or with one that cannot be read, the icons are tinyzoo's own; a full logo that cannot be read leaves the name in the emails. The files' addresses carry a hash of the logo file, so they can be cached for a year and change as soon as the logo does, even under the same name; tinyzoo reads each logo again every 15 minutes. An `https://` logo is downloaded only from hosts on the public internet, with at most two redirects, each to `https://`.

  **Upgrade**

  Nothing to do for most sites.

  - The logo in emails is loaded from `NUXT_CMS_PUBLIC_URL`, which production already needs for the links in them. Mail clients must reach it from the internet.
  - `GET /api/cms/_brand/<file>` (and `GET /api/cms/_theme`, which the admin reads) need no sign-in. A proxy, basic auth or IP rule in front of `/api/cms` must let them through.
  - A logo in `public/` must be a picture file (`.svg`, `.png`, `.webp`, `.jpg`, `.jpeg` or `.avif`). A logo on a server inside your own network cannot be made into the PNG versions, so put it in `public/`; an `http://` logo is never downloaded.
  - A replaced logo reaches the icons and new emails within 15 minutes in production.
  - The server-side email builders are now async and take the request first. They are internal; only a site that calls them from its own server code has to change that call.
- With a brand colour (`cms.admin.accent: '#B4532A'`) the whole admin follows it, not only the accent. The moments that are cream in tinyzoo's own look (the sign-in, setup, reset and invitation pages, the welcome card, the current page in the sidebar and in a form's section menu, the section tiles) become a faint tint of the brand in light mode and charcoal leaning toward it in dark mode, and every text on them stays readable at 4.5:1. tinyzoo's animals are drawn in one muted shade of the brand with a near-white face. A near-grey brand gives near-grey moments and animals. `mono` and the built-in colour accents keep cream and the colourful animals, exactly as before.

  New option **`cms.admin.animals`** (default `true`): `animals: false` hides the animals everywhere, for any accent (sign-in, welcome, empty places, the review before publishing, the card after it, first-run setup), and each place closes up around them. With your logo, colour and `signature: false`, nothing of tinyzoo's own look is left.

  **Upgrade**

  Nothing to do. Sites with a hex accent see brand-tinted moments and animals after the upgrade; sites on `mono` or a built-in colour accent see no change. `animals: false` is new and optional.
- The admin carries the client's logo. Give `cms.admin.logo` a full logo and a square mark (`logo: { full: '/brand/logo.svg', mark: '/brand/mark.svg' }`, files in the site's `public/` folder or `https://` URLs), and optionally `fullDark` and `markDark`. The full logo shows in the open sidebar, the phone's menu and on the sign-in pages; the mark in the folded sidebar, the phone's top bar, the browser tab and the phone's home screen. In dark mode a logo without its dark version, or whose dark version does not load, sits on a small light tile (cream, or the brand's light tint with a hex accent), so it never disappears. A logo that does not load gives way to the mark or the initials. Without a mark the initials stay. `cms.admin.signature: false` hides tinyzoo's quiet signature under the sidebar and on the sign-in pages. In development, tinyzoo warns at start about a logo address it cannot use, a missing file, a mark that is not square, a picture too small to stay sharp and an SVG with text in it (convert the text to outlines: the PNG versions are drawn with the server's fonts).

  **Upgrade**

  Nothing to do. `logo` and `signature` are optional; without them the admin looks as before. Set `name` with a logo: it is the logo's text for screen readers. The server now decides the admin's name, colour and logos and sends them to the admin, so changing `cms.admin` in the browser at run time (`updateAppConfig`) no longer changes them.

### Patch Changes

- The folded sidebar stays folded after a reload. The admin did not recognise its own saved choice when the cookie held a plain `1`, and the sidebar could open on the first frame and fold a moment later (or the other way round) on editor pages and after an editor tab was closed. The server and the browser now draw the same sidebar from the start.

  **Upgrade**

  Nothing to do. The admin's sidebar cookie for Nuxt UI was renamed, so a sidebar width someone dragged in the current browser session is forgotten once.

## 0.6.0

### Minor Changes

- The admin is easier to use with roles and languages:

  - **Roles say what they do.** A role you define without a `description` is described from its definition, in the admin's language ("Edits Posts and Pages. Only reads Authors and Tags. Cannot publish: drafts only. Changes only the files they uploaded."): in the invitation, in "Change role", and in a new **What can each role do?** overview on the Team page that shows every role side by side, the built-in ones too, with how many people have each.
  - **A field someone may not change looks locked**: a grey fill, a lock in the field, and one sentence saying who can change it ("Only Editor and Administrator can change this").
  - **Translating with the original in view.** An empty translated field shows the default language's text greyed inside it, with "Use it as a start" right at the field; one line at the top of the translation says what the grey text is. On a wide screen the main text can show the original beside it.
  - **Every state names its language and uses the same words everywhere**: "English · Draft", "English · On the website", "English · Waiting for Czech", in the editor's bar, the language menu, the list, the home page and the search (a search result found in another language opens in it). On a phone the status is the language switcher.
  - **Publishing one language**: the review is titled for it ("Publish the English version"), says that visitors see the default language's text in an empty translated field (and no longer blocks on it), and, while the default language is a draft, says the version goes live together with it.
  - **The list shows each language's state in words** (a tooltip, and for screen readers), on phones too.
  - **An address that is not on the website yet** is no longer drawn as a link: it says so and offers the preview.

  **Upgrade**

  Nothing to do.
- **Breaking:** a decimal (`f.number({ int: false })`) is typed `string` in `Row`, as the database and the content API have always returned it (`"19.99"`); `Insert` and `Update` take `number | string`. Typed code that read a decimal as a number stops compiling: use `Number(row.price)`. The column, the content API, the OpenAPI document and the generated client types do not change, and a decimal sent to a write may now be a number or a numeric string (the admin used to fail on one it had not touched).

  API refinements before the 1.0 freeze:

  - The frontend kit is part of the frozen API: `<CmsBlocks>`, `<CmsImage>`, `<CmsContent>`, `<CmsNav>`, `<CmsHighlight>`, `<CmsForm>`, `useCmsSeo()`, `useCmsSearch()` and `useCmsUiLocale()` are listed with their props, slots, events and return values in `docs/api-surface.md` and guarded by a golden file (`frontend-kit.txt`). Their props are exported types (`CmsImageProps`, `CmsBlocksProps`, `CmsBlockProps` for a site's own block components, `CmsContentProps`, `CmsNavProps`, `CmsHighlightProps`, `CmsFormProps`…). Every other `Cms*` component is the admin's and internal.
  - `createClient` (generated, typed for your config) and `createCmsClient` (the untyped runtime of `@tinyzoo/client`) keep their names, and the docs now say which is which.
  - `cms.content.publicUrl` falls back to `cms.publicUrl` for the OpenAPI `servers[].url`.
  - New options `cms.retention.cron` (and `cms.scheduler.cron`, which existed) for the build-time cron of the scheduled tasks. `CMS_SCHEDULER_CRON` and `CMS_RETENTION_CRON` still work as deprecated aliases (a warning names them; removed in 1.0). They are read at build time.
  - `defineEntity(name, { singleton: true })` is deprecated (a warning at start; removed in 1.0): use `defineSingleton(name, …)`.
  - `defineForm` returns an `Entity` typed from the form's fields and its `status`, so `Row<typeof ContactForm>` is no longer loose (new type `FormStatusField`).
  - `cms.forms.notifyTo` also takes a list of addresses.
  - An `access` rule's `user` is typed `CmsAccessUser` (`id`, `email`, `name`, `role`, `base`, `locale`, and what an external sign-in adds as `unknown`), exported from `tinyzoo`. With external sign-in, `email`, `name` and `locale` are `''`, `''` and `null` where the sign-in sent none.
  - `NUXT_CMS_AUTH_SETUP_TOKEN` stays an environment variable only (a secret: an option would be written into the build) and `CMS_ALLOW_REQUEST_ORIGIN` is documented, both with their reasons. The guides write `Entity`; `CmsEntity` is for plugin hooks only.
  - One line in the roles guide: publish rights are role-wide, so a role cannot be allowed to publish one language only.

  **Upgrade**

  1. **Run your type check after updating** (`tsc`, `nuxt typecheck`) and wrap every decimal you read as a number: `Number(row.price)`, `Number(price).toFixed(2)`. A decimal inside a block, list or group is typed `string` too; items saved before 0.6 may still hold a number there, which `Number(...)` also covers. A `.withDefault()` on a decimal takes a string (`.withDefault('0')`). Nothing changes at run time, and there is no migration.
  2. Replace `defineEntity('name', { singleton: true, … })` with `defineSingleton('name', { … })` (same options, same table).
  3. Replace the variables `CMS_SCHEDULER_CRON` / `CMS_RETENTION_CRON` with `cms: { scheduler: { cron }, retention: { cron } }` in `nuxt.config.ts`. They are still build time: a change needs a rebuild.
  4. If an `access` rule reads a claim your external sign-in adds to the person, it is `unknown` now: check it (`typeof user.tenant === 'string'`) before you use it. Rules that read `id`, `email`, `name`, `role`, `base` or `locale` compile unchanged.
  5. Nothing else needs a change: the rest is documentation, types and fallbacks. See "A decimal is a string in your types", "An `access` rule's `user` is typed" and "Smaller changes, nothing to do" under "From 0.5 to 0.6" in docs/upgrading.md.
- The public API is written down before 1.0 ([docs/api-surface.md](https://github.com/tinyzookeeper/tinyzoo/blob/main/docs/api-surface.md)): the config API, the `cms` options and `NUXT_CMS_*` variables, the content API and client, the webhook and the Nitro hooks, the CLI, and the admin's extension points. They follow semver from 1.0; everything else is internal and can change in any minor. Nothing in the content API or the generated client types changes.

  - Exports of `tinyzoo` that only the server, the admin and the CLI use (the tree, search, link and migration helpers, the system tables, `buildRegistry`, `snake`, `buildColumn`…) are tagged `@internal`. They are still exported and still work, but are not promised: use what the page above lists.
  - New types: `CmsWebhookPayload` and `CMS_WEBHOOK_HEADERS` (the body and headers of a publish webhook), `CmsAdminField`, `CmsFieldEditProps` and `CmsFieldCellProps` (what a custom field renderer in `cms.fields` receives). `SqlRunner`, the type of an upgrade step's `ctx.run`, is now documented as public.
  - `tinyzoo help` (also `--help` and `-h`) prints every command and flag.
  - The contract snapshots grew from the two files of the content API to the whole frozen surface (what each entry point exports, the `cms` options with their defaults, the hooks, the webhook, the CLI, a typed config that uses every field): a change to any of them fails a test until it is accepted on purpose, and its changeset says whether it breaks sites.
  - Deprecated, removed in 1.0 (a warning at build or start names each): `cms.databaseUrl` in `nuxt.config.ts` (it writes the database address, password included, into the build: set `DATABASE_URL` in the environment); importing the `FormOptions` type from `tinyzoo` (import it from `tinyzoo/forms`); a field named `page`, `limit`, `sort`, `dir` or `q` in a collection of the public content API (it has the name of a parameter of the list, so it cannot be a filter: rename the field).

  **Upgrade**

  Nothing is required. During 0.6, change what the warnings name, so 1.0 does not stop your site:

  1. Delete `cms.databaseUrl` from `nuxt.config.ts` and set `DATABASE_URL` (or `NUXT_CMS_DATABASE_URL`) in the environment.
  2. Replace `import type { FormOptions } from 'tinyzoo'` with `import type { FormOptions } from 'tinyzoo/forms'`.
  3. Rename a field called `page`, `limit`, `sort`, `dir` or `q` in a public collection (a rename needs a migration: see "Renaming a field" in docs/upgrading.md).
  4. If your code imports an `@internal` name from `tinyzoo`, use the documented API instead, or tell us what is missing.
- **Breaking:** a production server (`NODE_ENV=production`) refuses to start when `NUXT_APP_SECRET` is the example value of the starter's `.env.example`, `change-me-to-a-long-random-string-32-chars-min`. Anyone can read that value, so a site that kept it sealed its sign-in cookies with a key the whole world knows, and anyone could forge an administrator's session. The start check names the variable and says how to make a real one (`openssl rand -base64 32`). A development server still starts and prints a warning. `tinyzoo init` and `pnpm create tinyzoo` now write a `.env` with a random `NUXT_APP_SECRET` of its own, so a new site does not have the problem (`.env.example` stays as the documentation and is no longer copied: the next steps do not tell you to). An existing `.env` is never overwritten.

  **Upgrade**

  1. Look at the `NUXT_APP_SECRET` your server runs with (the platform's environment, not only `.env`). If it is `change-me-to-a-long-random-string-32-chars-min`, **set a new one before you deploy 0.6**: `openssl rand -base64 32`, at least 32 characters. This includes a `NUXT_SESSION_PASSWORD` with that value that you rename to `NUXT_APP_SECRET` for 0.6: keep the value of the old variable only when it is a secret of your own.
  2. Changing the secret signs everyone out once; accounts and passwords are not touched. Any other value is accepted as before.
  3. In development nothing breaks: if your `.env` was copied from the old `.env.example`, replace its `NUXT_APP_SECRET` to get rid of the warning.
- **Breaking:** `NUXT_SESSION_PASSWORD` no longer stands in for `NUXT_APP_SECRET`: the server needs `NUXT_APP_SECRET` (at least 32 characters) and refuses to start without it. 0.4 and 0.5 used the old variable (or `runtimeConfig.session.password` in `nuxt.config.ts`) as the app secret when no other was set, and warned; that stand-in is removed, with the Rollup transform that did it. A site that has only the old variable now stops at start with a message that says `NUXT_APP_SECRET is not set`, names the old variable, and says to rename it. The value is never printed.

  **Upgrade**

  1. If the log of your deploy shows `[tinyzoo] deprecated: NUXT_SESSION_PASSWORD is used as the app secret…`, or your site has `NUXT_SESSION_PASSWORD` and no `NUXT_APP_SECRET`: **before you deploy 0.6**, rename the variable on your platform and in `.env`, keeping its value: `NUXT_SESSION_PASSWORD=…` becomes `NUXT_APP_SECRET=…`. Nobody is signed out.
  2. If you set `runtimeConfig.session.password` in `nuxt.config.ts`, move the value to `NUXT_APP_SECRET` in the environment and remove it from the config.
  3. If your site already sets `NUXT_APP_SECRET`, there is nothing to do; delete the old `NUXT_SESSION_PASSWORD`, which is ignored now.
  4. The value must be at least 32 characters (`openssl rand -base64 32` makes one).
- `pnpm create tinyzoo` makes a new website. It asks for the languages of the content, which parts the site has (news, a contact form, redirects, a search page), whether to add the demo content, and whether to install the dependencies, then copies the starter with those choices. Every question has an option (`--languages cs,en,de`, `--presets news,forms`, `--no-demo`, `--install`, `--package-manager`, `--yes`), so it also runs in CI. `npm create tinyzoo@latest` and `yarn create tinyzoo` work too.

  `tinyzoo init <folder>` takes the same options (except installing and `--yes`, which only `create-tinyzoo` has) and makes the same site: `--languages` (the first one is the default), `--presets news,forms,redirects,search` or `none`, `--no-demo`, `--package-manager`. Without options it makes what it always did. Both work in the current folder when it is empty (`pnpm create tinyzoo .`, `tinyzoo init .`): the folder itself is kept, the site is made inside it. A site made with other languages or parts than the starter's own (Czech and English, every part) needs `pnpm db:generate` and `pnpm cms:client` before its first `pnpm db:migrate`; `create-tinyzoo --install` and the next steps `init` prints say so.

  The starter's website now takes its languages from `app/utils/site.ts` (with the words it draws itself in Czech, English and German, and English for any other language), and its search page is `app/pages/search.vue`. The demo content is in Czech and English, so a new site gets it only when its first language is Czech or English (`--demo` with any other first language stops with a message).

  **Upgrade**

  Nothing. A site you already have is not changed: the starter's files are yours. To see what a fresh starter looks like now, `pnpm dlx tinyzoo init ../scratch` and compare.
- **Breaking:** roles of your own and per-field permissions. `defineRoles({ translator: { from: 'editor', entities: { post: ['read', 'update'] }, publish: false, media: 'own' } })` adds a role that extends the built-in editor or author and narrows it (or, for an author, widens it) per collection, with its own `publish` setting and `media` access (`'all'`, `'own'` or `'none'`); only the built-in admin manages people, and a role can never be or extend it. `.access({ read: ['editor'], edit: ['editor', roles.translator] })` on a field says who reads and who edits it: the server leaves a field a role may not read out of every admin answer (lists, entries, history, CSV export, search results and excerpts, "used by", the schema the admin loads, the draft preview) and refuses with `403 field_forbidden` a write that names a field the role may not edit, without ever overwriting an omitted field; the admin shows such a field read-only, or not at all. A rich-text field with a rule is edited alone instead of together with others in real time. A role is offered **Publish** only if it may also edit the entity's status field and its publish date (a publish writes both): with `.access({ edit })` on one of them the editor does not show a button the server would refuse. Administrators assign the new roles in Team and in invitations (with the role's own, translated name). A role removed from the config fails closed: the person signs in and sees "Your role no longer exists", gets `403 role-removed` everywhere else, is flagged in Team, and `tinyzoo status` warns. The public content API is not changed. Guide: `docs/guide/roles.md`.

  **Upgrade**

  Nothing, if you define no roles and no field rules: a site behaves as before, and there is no migration (`cms_users.role` is a text column). To use them, see "From 0.5 to 0.6" in `docs/upgrading.md`. Four details:

  1. Your own row-level `access` rules now also get `user.base`, the built-in role a person has or extends. A rule that tests `user.role === 'author'` does not see a custom role built on author: test `user.base === 'author'` once you add one.
  2. An account whose stored role is not `admin`, `editor` or `author` (only possible by editing the database by hand, or after you remove a role) now has no access. Before, anything but `author` acted as an editor. `tinyzoo status` lists such accounts.
  3. With `cms.auth.mode: 'external'`: on a site that defines roles, a role name from your sign-in that you did not define has no access; a site that defines none keeps the old behaviour.
  4. If you put an `.access({ edit })` rule on an entity's publish status or date field, a role that is not in it is not offered Publish (a publish writes both fields, and a save that names a field the role may not edit is `403 field_forbidden`). Add the role to the rule if it should publish.
- A custom field renderer is told when it must not change its value. `CmsAdminField` has `readOnly` (set when the person's role may read the field but not edit it, `.access({ edit })`), and `CmsFieldEditProps` has a `readOnly` prop, `true` when that is so or when the whole entry is read-only for the person. Every renderer the registry resolves gets it, the built-in ones too; the built-in gallery and blocks fields no longer let a read-only field be reordered by dragging. This is part of the admin extension points that 1.0 freezes (`test/contracts/api-tinyzoo.txt`: two optional members added).

  **Upgrade**

  Nothing is required: a renderer that does not declare the prop works as before. If your renderer is made of anything but native form controls (buttons that are not disabled, a drag handle, a canvas), declare `readOnly` (`defineProps<CmsFieldEditProps>()`) and stop editing when it is set; the server refuses a write to a field the role may not edit in any case ([the admin guide](https://github.com/tinyzookeeper/tinyzoo/blob/main/docs/guide/admin.md#extensibility--the-field--view-registry)).
- Entities can publish each language on its own: add `perLocale: true` to an entity's `publish`. A translation then has a state and a schedule of its own (draft, published, scheduled), and the editor's Publish, Unpublish and Schedule act on the language being edited. The default language keeps its state on the entry, and a translation **follows it until someone publishes or unpublishes that language**, so turning the option on changes nothing on the website, for entries with a translation and for entries without one (served in other languages through the fallback) alike.

  **A translation that has never been published is being translated.** Start the translation of an entry that is already live, and it is a draft of its own that has never been on the website: visitors keep getting exactly what they got before (the default language through fallback, while that one is live); the item, the lists and filters, the search, the sitemap, `hreflang` and link addresses treat it as if there were no translation, and no webhook reports a change. An editor's `?preview` shows it. Whoever may edit the entry can start, write and remove it, a role with `publish: false` included (field rules still apply); publishing it (or its date coming) makes it that language's own published state, sent as `entry.published` with its `locale` and `paths`. A language taken off the website on purpose (a draft after it was on the website, also one that was there through the default language) stays a `404`. Through the API: a first translation of an entry whose status is published, written without a status, is being translated; `"status": null` with it makes it follow the default language instead (a seed's translation without a status does that). The admin calls it "Being translated" ("Překládá se", "Wird übersetzt") in the editor, the language menu, the list's marks, the dashboard, the search and the review step.

  A language that is not published is not there: the item answers `404` with `?locale=` for it, and it is left out of that language's list, of the sitemap and its `hreflang` alternates, of the website search and of links (a link to it is `null` there, as for a draft). Inside a published translation, fields left empty still show the default language's text. An editor's `?preview` (or the content token) still sees the draft. **The default language gates every language:** a translation is on the website only while the default language is live too, so unpublishing the default language takes every language off (a language keeps its own state and applies it again when the default language is published), and a translation of a draft never shows the draft's shared fields or fallback text. A language can still be unpublished or scheduled on its own, and is then live from the later of its date and the default language's; a language that follows is live exactly when the default language is. Scheduled go-lives and unpublishing are announced per language: `entry.published` and `entry.unpublished` carry that language in `locale` and only its addresses in `paths` (the payload keeps its shape; fields are only added); a change to the default language names every language it takes along that has a translation or a state of its own, and when the default language goes live on its date the scheduler announces each language that was waiting for it too. The admin shows each language's state in the editor, the list, the dashboard and the search (a published language held back by a draft default language reads "Waiting for the default language"); whoever may not publish cannot publish, unpublish or reschedule a language, cannot remove a translation that holds a state of its own unless it is being translated (the language would follow the default language and could go live), and cannot change a language that is marked published; the editor's read-only switch, shared editing and the save all judge a translation by its own state. Export and import, seeds (`translations: { en: { status: 'draft' } }`), the history of a language and its restore carry the state; an archive's content model says which entities publish per language, an archive without states (from 0.5) leaves the states already in a site alone on `--merge`, and one with states into a site that cannot keep them is reported (an archive from 0.6 with per-language states cannot be imported into 0.5 faithfully). `definePages({ perLocale: true })` turns it on for pages (not yet for page trees: the config check says so). `PATCH /api/cms/<entity>/<id>?locale=en` takes the entry's own status and date keys for it (`{ "status": null }` follows the default language again).

  **Nothing changes for an entity that does not set `perLocale`**, and the content API's shape and `@tinyzoo/client`'s types are the same (the contract snapshots did not change).

  **Upgrade**

  1. Only if you want it: add `perLocale: true` to the `publish` of an entity that has `.localized()` fields, run `tinyzoo generate` and commit the migration (three nullable columns on its `<entity>_locales` table: `published`, `published_at` and `first_live_at`), then `tinyzoo up`. There is no data to move and no upgrade step: every language starts by following the default one, so every page, list, sitemap entry and `hreflang` alternate stays as it is.
  2. Without it, nothing: no migration, no change. If you do turn it on, note the default language's gate above: a language published while the default language is a draft waits for it, and a webhook receiver that purges by `paths` needs nothing new (unpublishing the default language names every language that went off).
  3. Export and import between two sites: keep both on 0.6 when states are involved (0.5 drops them without a word).
- `searchTerms`, `matchEntry`, `highlightRanges` and `SEARCH_MAX_QUERY` (and the `SearchMatch` type) are public: a site can search its own content outside the CMS, such as static pages or documentation, with the same matching as the website search (words in any order, accents and small typos forgiven). They were exported before, marked internal.

  **Upgrade**

  Nothing to do.
- Every new site has an `AGENTS.md`: a short guide for the coding assistant a developer works with. It says where the content model is and that it is code-first, the field types and options, the change workflow (`db:generate`, review the migration, `db:migrate`, `cms:client`; `tinyzoo upgrade` after updating), roles and `.access()`, `publish.perLocale`, the typed client and the frontend kit, what 1.0 freezes and what is `@internal`, and what not to do (`drizzle-kit push`, editing generated files, importing internals). `tinyzoo init` and `pnpm create tinyzoo` copy it with the rest of the starter. The repository also has an `llms.txt` that indexes the docs.

  **Upgrade**

  Nothing is required. To give an existing site the same guide, copy `AGENTS.md` from the starter (`node_modules/tinyzoo/starter/AGENTS.md` after updating) into the site's root, and add your own project's notes to it.
- Translators find their work:

  - **Needs translating** on the admin's home page: entries that are on the website (or scheduled) in the default language but not yet in another one, with the language and its state ("English · Not translated", "Being translated", "Draft"), newest first, each opening that language's editor. It shows only what the person may translate (their role, the collection's own rules, the fields they may edit, and for someone who may not publish, a language that is not live). People who may publish see translations someone has started in it too, with **Review**. The greeting says how many texts need translating instead of "Everything is on the website." Nothing changes on a site with one language.
  - **Filter by language** in every list of translated content (the Filter panel, one choice per language: Needs translating, Not translated, Being translated, Draft, On the website), done on the server, so counts, pages and the CSV export follow it: `filter.lang:en=missing` in the admin API. "View all" on the home page opens the list filtered this way.
  - Whether a language counts as translated is judged by the fields the person may read: a field hidden from them by `.access({ read })` no longer marks a row as translated in the list's Languages column.

  **Upgrade**

  Nothing to do.

### Patch Changes

- Quotes in rich text no longer have a line down their left side, on the website (`CmsContent`) or in the editor. They are now indented and set in italics. A site that styles `.cms-content blockquote` itself is not affected, and there is nothing to do.
- Polish for the translation editor:

  - **"Saved … ago" is the translation's own time.** It used to show the original's: a translation saved a moment ago said "Saved 38 seconds ago" (or "weeks ago"), and one nobody had saved yet said "saved" too. The bar now shows when the translation itself was saved, and nothing until it is.
  - **On a phone the language's state fits in the bar.** It is the state's mark and the language code ("○ EN ▾") instead of words that were cut off ("EN · Kon…"); the full words ("English · Draft") are the button's name and the lines of the language menu.
  - **What the grey text is, said once.** The line "Shown in Czech until you translate it" no longer repeats under every empty field. One line at the top of the translation says it ("Empty fields show the Czech text in grey until you translate them"), and each empty field keeps only "Use it as a start".

  **Upgrade**

  Nothing to do.

## 0.5.0

### Minor Changes

- The admin no longer has a design system page: `/admin/styleguide` and its "Design system" entry in the account menu are gone. It was a reference for whoever builds tinyzoo itself, not for the people running a site, and it now lives on the tinyzoo website at `/design-system`. `styleguide` is no longer a reserved entity name.
- `/sitemap.xml` is now served by `@nuxtjs/sitemap` (Nuxt SEO), which tinyzoo installs itself. tinyzoo hands it the same entries as before: published items at their website address in every language, `cms.sitemap.paths` and what the `cms:sitemap` hook adds. The module adds the site's own static pages, leaves out pages that robots rules keep from search engines (and the admin), can split a large sitemap, and shows a readable table in the browser. The language versions now name the default language as `x-default`. The sitemap is cached for an hour, and a content change clears the server's copy at once. Its addresses start with `NUXT_SITE_URL` (or `site.url`) when set, otherwise `NUXT_CMS_PUBLIC_URL`; in production without either it is a `404`, as before. `/api/content/_sitemap` is unchanged.

  **Upgrade**

  1. If your `nuxt.config.ts` has `sitemap: { enabled: false }` (for example next to `@nuxtjs/seo`, because tinyzoo served the sitemap), remove it: it now turns off the only sitemap. If your site has its own `server/routes/sitemap.xml*`, remove it, or keep it and set `sitemap: { enabled: false }`.
  2. Open `/sitemap.xml` on the live site. Your static pages are listed now too; leave one out with `sitemap: { exclude: ['/path'] }` or a `robots: false` route rule.

## 0.4.0

### Minor Changes

- tinyzoo runs on nuxt-auth-utils 0.6 and Nuxt 4.6 (it needs both now: `nuxt` ^4.6.4, `nuxt-auth-utils` ^0.6.2). nuxt-auth-utils 0.6 seals the admin's sign-in cookie with a key derived from Nuxt's app secret, `NUXT_APP_SECRET`, and no longer reads `NUXT_SESSION_PASSWORD`. **Everyone is signed out once** by this update: the cookie has a new name (`nuxt-auth-session`, was `nuxt-session`) and a new format, so sessions from before it no longer open the admin. Accounts and passwords stay as they are; people sign in again with the same password.

  A site that still has only `NUXT_SESSION_PASSWORD` keeps starting and signing people in: until 0.5 its value stands in for `NUXT_APP_SECRET` when that is not set, and the log says once, at start, that the old name is deprecated. nuxt-auth-utils prints its own warning next to it, that `NUXT_SESSION_PASSWORD` "is not used anymore": until you rename the variable, that line can be ignored, as tinyzoo still uses it. The same goes for a `runtimeConfig.session.password` set in `nuxt.config` (0.3 accepted it). A site that already sets `NUXT_APP_SECRET` (for `nuxt-og-image`, say) keeps using it; `NUXT_SESSION_PASSWORD` is then ignored. A production server with no app secret, or with one under 32 characters, does not start and names the variable. `tinyzoo upgrade` now checks the site's `nuxt-auth-utils` version too.

  An admin session still ends 14 days (`runtimeConfig.session.maxAge`) after signing in, however often it is written again since: nuxt-auth-utils 0.6 counts a session's age from its last write, so tinyzoo keeps the time of the sign-in in the session and checks it.

  Nuxt 4.6 builds with Vite 8 (was 7) and Nitro 2.13.6. On Nuxt 4.6 with tinyzoo 0.3, every anonymous response (content API, pages, media) got a session cookie, because Nuxt 4.6 adds modules' server plugins later than before; with 0.4 such responses carry no cookie again, as with Nuxt 4.4.

  **Upgrade**

  1. In your `package.json`, set `nuxt` to `^4.6.4` and `nuxt-auth-utils` to `^0.6.2`, then run `pnpm install`. If your own `nuxt.config.ts` has Vite or Rollup options, check them against Vite 8's migration guide. If your site uses nuxt-auth-utils itself (member sign-in, OAuth, WebAuthn), read its [migration guide from 0.5](https://github.com/atinux/nuxt-auth-utils#migrate-from-v05) and [0.6.0 release notes](https://github.com/atinux/nuxt-auth-utils/releases/tag/v0.6.0): sessions are read-only in WebSocket handlers, the cookie is renamed, a session's `maxAge` counts from its last write, and the `seal`, `crypto`, `generateId` and session header options are gone.
  2. Rename `NUXT_SESSION_PASSWORD` to `NUXT_APP_SECRET` on your platform and in `.env`, **keeping the value**. With the same value nobody is signed out by the rename. If you set `runtimeConfig.session.password` in `nuxt.config.ts`, move that value to `NUXT_APP_SECRET` in the environment and remove it from the config. Recommended now, required from 0.5: until then the old variable keeps working, with a warning in the log.
  3. If the site already has a `NUXT_APP_SECRET`, remove `NUXT_SESSION_PASSWORD` and check the length: it must be **at least 32 characters**. A shorter one (enough for `nuxt-og-image`, say) stops the server from starting: replace it with a new one (`openssl rand -base64 32`). Whatever else signs with it changes too: `nuxt-og-image`'s signed image URLs change, and everyone signs in again.
  4. Deploy, and tell the people who use the admin that they have to sign in again, once.
- `defineForm` and `defineFormSettings` are no longer exported from `tinyzoo`. They were deprecated in 0.2, when forms moved to the forms plugin, and printed a deprecation line since; import them from `tinyzoo/forms` instead. Nothing changes in the tables, the endpoints or `<CmsForm>`.

  **Upgrade**

  1. Only if your `cms.config.ts` still has `import { defineForm, defineFormSettings } from 'tinyzoo'` (`pnpm typecheck` tells you): import them from `tinyzoo/forms`, together with `formsPlugin`, and add `export const plugins = [formsPlugin()]` next to your entities. No migration.

### Patch Changes

- `tinyzoo upgrade` no longer tells you to read a new migration when the update brought none: its next steps now say there is no new migration (and name the file when there is one).

## 0.3.0

### Minor Changes

- People can change the email address they sign in with. On **Your account**, a person enters the new address and their current password; a confirmation link goes to the new address (it works for 24 hours, once) and a notice to the old one, and the change is made when the link is opened. A new password cancels a pending change. Once the change is made, the old address gets a notice with an **Undo the change** link (7 days, once): it gives the account its old address back, sets a new password and signs everyone else out — so someone who only knew the password cannot keep an account by moving it to their own mailbox. While that link works, the old address stays reserved for the account (nobody can be invited with it or move to it), and when it is used the newer address is told. An administrator's change in Team ends these links. An administrator can also change someone's email in **Team**, with their own password (it takes effect at once, ends the person's sessions and tells both addresses, except for a disabled account; for someone who has not accepted yet, the invitation goes to the new address). Requests are limited per account, per address written to and per client. Everything is in the audit log with the old and the new address, and **Privacy** finds, exports and erases it by either address (an export leaves out the other address when it belongs to someone else).

  Nothing to do for a site: no migration. The emails use the mail settings and `cms.publicUrl` that invitations and password resets already need. If your privacy policy lists what the audit log keeps, add that a change of sign-in email keeps the old and the new address.
- tinyzoo now runs on drizzle-orm 0.45 (was 0.44) and drizzle-kit 0.31.11. drizzle-orm 0.45 escapes the names passed to `sql.identifier()` and `sql.as()` properly; before, a name with a double quote in it could break out of the SQL (tinyzoo only passes its own column and collation names there, but your own code may not). Your schema and migrations do not change: `tinyzoo generate` writes no new migration after the update, and the migration history stays readable by both versions.

  **Upgrade**

  1. In your `package.json`, set `drizzle-orm` to `^0.45.4` and `drizzle-kit` to `^0.31.11`, then run `pnpm install`. Until you do, `tinyzoo upgrade` warns that drizzle-orm 0.44 does not fit, and your site ends up with two copies of drizzle-orm.

### Patch Changes

- The admin's Vue templates are now type-checked together with the rest of tinyzoo, and the places the check found are tidied: click handlers on buttons, the labels of the calendar's month arrows and the colour field's input. Nothing changes in what the admin shows or does.
- Shared editing: when the last person closed a document at the moment the server was checking who has it open, the document could stay marked as "being edited" after everyone had left. A later change to the entry made elsewhere then did not start the shared text afresh until the 90-second window ran out. The check now waits for that moment to pass.
- Shared editing in the admin runs on Hocuspocus 4 (was 3). Nothing changes for editors or for your site: an admin tab that was open during the deploy keeps working against the new server (the two versions speak the same protocol) and reconnects as before. Messages from one editor are now applied strictly in the order they arrive, and a tab that is open but quiet in the background stays connected.
- The shared store (rate limits shared by replicas, realtime updates) and shared editing talk to Redis through ioredis 6 (was 5). Nothing changes for your site: the same `REDIS_URL` / `cms.redis.url` works, and tinyzoo keeps speaking the same Redis protocol as before (RESP2), so a managed Redis, Valkey or a proxy in front of them that worked with tinyzoo 0.2 keeps working.
- Emails over SMTP (invitations, password resets, form notifications) are sent with nodemailer 10 (was 7). Nothing changes in your mail settings: the same `cms.mail.smtp` host, port, `secure`, user and password work as before. nodemailer 10 brings its own types, so tinyzoo no longer installs `@types/nodemailer`; if your own code imports nodemailer, it gets the types from nodemailer itself. One thing you may notice in the logs: an SMTP server that asks for a password when none is configured now fails with the error code `ENOAUTH` (was `NoAuth`).

## 0.2.2

### Patch Changes

- Image sizes are made with sharp 0.35 (was 0.34), which brings a newer libvips with its security fixes. A site that also uses `nuxt-og-image` (or anything else on sharp 0.35) now ends up with one sharp instead of two. With two, the server build put each in its own folder and sharp's Linux binary could not find libvips, so the server stopped on start with `ERR_DLOPEN_FAILED`. Sites that pinned sharp to 0.34.5 to avoid that can drop the pin. sharp 0.35 needs Node 20.9 or later; tinyzoo already needs 22.

## 0.2.1

### Patch Changes

- Uploads are parsed with `@fastify/busboy`, the Fastify team's maintained fork of `busboy` (also what Node's own `fetch` uses), instead of `busboy` 1.6, which has had no release since 2022. Its types are built in, so `@types/busboy` is gone. The upload size cap is enforced by tinyzoo's own byte count, independent of the parser. Nothing changes for sites.
- An upload on a server whose temporary folder cannot be created (a read-only container filesystem with no writable `/tmp`) now logs what to do, once: point `TMPDIR` at a writable volume, or at `/dev/shm` for small files. The upload itself answers 500 "The server has no writable folder for uploads" instead of a bare server error. The deploy guide's Media and Pushbase sections describe the setting.

## 0.2.0

### Minor Changes

- The interactive API reference at `/api/openapi` is off in production unless `cms.content.docs: true` (`NUXT_CMS_CONTENT_DOCS=true`). It was public on the admin's origin, showed the content model and loaded `@scalar/api-reference@1` from jsDelivr with `'unsafe-inline'` allowed for scripts. It now loads one pinned version (`1.76.0`) checked by its hash (Subresource Integrity), the page's Content-Security-Policy allows scripts only from this origin and that one file, and it stays a `404` behind a content token. In development it is on as before. `/api/openapi.json` is not affected: it describes only what the public content API returns, the docs tell people to feed it to code generators, and a content token closes it.

  **Upgrade**

  If your site publishes the reference on purpose, add `content: { docs: true }` to the `cms` options in `nuxt.config.ts` (or set `NUXT_CMS_CONTENT_DOCS=true`). Otherwise nothing: it is simply no longer there.
- Form messages are personal data, so by default only administrators and editors can read them. Authors could list, open and export (CSV) every message of every form, and read the recipients in the Forms settings. Now `defineForm` and `defineFormSettings` (from `tinyzoo/forms`) give `read` access to administrators and editors only: the list, a message, its history, the CSV export, search and the form's entry in the admin menu are closed to authors. `defineForm('x', { access })` widens or narrows that with the usual entity rules (`read`, `update`, `delete`; a `read` of yours replaces the default), `defineFormSettings({ access })` likewise. Documented in the forms docs and in the editors' manual (`zpravy-z-formularu.md`, `prihlaseni-a-ucet.md`).

  **Upgrade**

  If authors (or a custom role of an external sign-in) must keep reading a form's messages, say so in that form: `defineForm('contactForm', { …, access: { read: () => true } })`, or a rule that names who. Nothing else changes for administrators and editors.
- `tinyzoo generate` also stops on statements that may fail on rows that already exist: a required column without a default, `SET NOT NULL`, a new unique constraint or unique index, a new `CHECK`. The new version would otherwise fail to migrate at start and restart in a loop. Keep such a migration with `--allow-risky` (`--allow-drop` still covers statements that lose data, and does not cover these). See "Adding a required field" in `docs/upgrading.md`, which also says why `drizzle-kit push` is not supported on a tinyzoo site and how to fix an out-of-order migration that already ran in production.

  The `cms:error` report's `error` is now a scrubbed `Error` (the message and causes without the bound values of a failed database query, stack frames kept); the error as thrown moved to `report.rawError`, which can contain personal data and should not be sent to a tracker. A webhook address in the report and in the log is its origin plus a short hash of the path (Slack and Discord keep their secret in the path).

  Erasing a person in Settings → Privacy no longer strips other people's details from the audit entries they appear on: an administrator's `user.invite` entries keep the invitees' addresses.

  **Upgrade**

  If your `cms:error` plugin sends `report.error` to a tracker, nothing changes except that it is now safe to do so. Code that read the thrown error's own properties (`statusCode`, `data`) from `report.error` should read them from `report.rawError`.
- `f.group({ fields })`: a named object of fields kept together (an address, a contact) in one jsonb column, drawn as a fieldset in the admin, checked field by field, typed in `Row` / `Insert` and in the generated client, and delivered by the content API as one object with every field present (`null` when empty, media resolved). It supports `.optional()` and `.localized()` (each language has its own whole group), works inside blocks and list items, and can hold a list when it sits directly on an entry. Media, search, `content:migrate`, export and import cover it.

  Links follow their target. The link picker now stores a picked page or entry as a reference, `cms:<entity>/<id>`, instead of its address, in link fields (`format: 'link'`, menus, a block's button), in rich-text links and in redirect targets, so renaming a page or changing its address no longer breaks a menu or a link. Visitors never see a reference: the content API (lists, single items, globals and menus, entries populated into other entries, rich text, lists, blocks and groups) turns each one into the target's current address in the language asked for, with the website's language fallback, or into `null` (a link field) / an unlinked text (rich text) when the target is gone, not published or not public. Addresses typed by hand (`/path`, `https://…`, `mailto:`, `tel:`) work as before. The admin shows the target's title and address next to a link and warns when it is broken. A page that is linked to cannot be deleted (409 `in_use`, naming what links to it). `tinyzoo links:convert [--dry-run]` turns existing stored addresses that match exactly one entry into references and reports the rest. The publish webhook now also lists, in `paths`, the entries that link to an entry whose address changed (or that stopped being reachable) and names the public globals that link to it in the new optional `globals` field. `cmsMenuTree` (`@tinyzoo/client`) and `<CmsNav>` leave out menu links without an address.

  **Breaking for TypeScript, not at run time:** every `format: 'link'` field can be `null` in the content API (its target may be gone), so the generated types and the OpenAPI document change from `string` to `string | null` for a required link field (the menus' `url`; optional link fields already were). `CmsMenuLink.url` is `string | null`. The shape of the response is otherwise unchanged, and a site that never uses a reference gets a string exactly as before.

  **Upgrade**

  1. Run `tinyzoo client` (or `pnpm cms:client`) to regenerate the typed client, and fix the type errors it points at: a menu link's `url` (and any required link field you render) is now `string | null`. Render a link only when it has an address; `cmsMenuTree(nav.main)` and `<CmsNav>` already skip links without one.
  2. Nothing else is needed for the new links to work, and nothing is converted for you: links picked from now on follow their page. To convert the addresses already stored, run `tinyzoo links:convert --dry-run`, read what it would change and what it could not match (it leaves those as they are), then run it without `--dry-run` and purge the website's cache. Run `tinyzoo content:migrate` first if it reports blocks stored at an older version.
  3. If a CDN caches the content API, follow the webhook: when an entry's address changes it lists the addresses of the entries that link to it in `paths`, and names the public globals that link to it (menus, settings) in the new `globals` array. A menu is on every page, so purge everything that renders a global named there.
  4. Adding an `f.group` to an existing entity: make it `.optional()` so the new column is nullable and the migration is safe on existing rows; a required group needs a default first ("Adding a required field" in `docs/upgrading.md`).
- Page tree: `definePages({ tree: true })` lets pages sit under pages (`/o-nas/tym`). Opt-in: a site that does not set it is unchanged, and the content API of its collections does not change. For a collection that turns it on:

  - Pages get a `parent` and a `position`; the address is the chain of ancestors' address parts, each language with its own translated parts (falling back to the default). The whole address is unique per language; a loop, a tree deeper than `maxDepth` (4, up to 10) and deleting a page that has subpages are refused (422 / 422 / 409).
  - Moving a page or changing its address part changes the address of every page below it, in every language. Redirects old → new are written through `defineRedirects()` (a site without it gets none), and the change report (`cms:change`, publish webhooks) gets `moved: [{ id, locale, from, to }]` and every old and new address in `paths`.
  - A page under an unpublished page is not reachable (the content API, the sitemap, search and webhooks follow).
  - Content API: items carry `parent`, `position`, `path` and `breadcrumbs`; a page is found by its whole address (`GET /api/content/page/o-nas%2Ftym`); `GET /api/content/_tree/page` returns the published tree. `@tinyzoo/client`: `cms.page.get('o-nas/tym')` and `cms.page.tree()`. The generated types and the OpenAPI document gain these only for a tree collection (additive, not breaking).
  - Admin: the pages list is a tree (fold, drag, "Move…", the whole address); the parent picker leaves out the page and its subpages.

  Sitemap: `cms.sitemap.paths` (fixed addresses, one per language if wanted) and the `cms:sitemap` Nitro hook add addresses that are not entries to `/sitemap.xml` and `/api/content/_sitemap`; `lastmod` may be `null`.

  Also: `localePaths()` gives an address for sites without languages (key `''`); a table that points at itself is emitted with the type annotation TypeScript needs.

  **Upgrade**

  Nothing is needed unless you want the page tree:

  1. Add `tree: true` to `definePages({ … })` in `cms.config.ts`.
  2. Run `tinyzoo generate` and commit the migration. It drops the unique constraints on the page's address part (`page_slug_unique`, `page_locales_slug_unique`), adds `parent_id` (with a foreign key to the page itself) and `position` (default 0). It contains no `DROP TABLE` / `DROP COLUMN`, so it passes the guard without `--allow-drop`.
  3. Apply it with `tinyzoo up` (or at start). Existing pages stay at the top level, at the same addresses. Run `tinyzoo client` if you use the typed client.
  4. If you have no `defineRedirects()` yet, add it: without it a moved page's old address stops working.
  5. A website that fetches a page by its address passes the **whole** address, slashes escaped as one path segment (`encodeURIComponent('o-nas/tym')`; the client does it). The starter's `[...slug].vue` shows it.
- Plugin API: `defineCmsPlugin()` lets a package or a folder of the site add collections, admin pages with sidebar entries, server routes, field editors, admin texts, retention and upgrade steps, each under the plugin's own name. Register plugins in `cms.config.ts` with `export const plugins = [...]`. Website forms are now the first plugin, `tinyzoo/forms` (`formsPlugin()`, `defineForm`, `defineFormSettings`; `<CmsForm>`, the form endpoints, spam protection, notifications and retention come with it). The tables, the endpoints and `<CmsForm>` are unchanged. `tinyzoo up` and `tinyzoo status` include the upgrade steps of the registered plugins (recorded as `<plugin>:<id>`). How to write one: `docs/plugins.md`.

  `defineForm` and `defineFormSettings` imported from `tinyzoo` are deprecated (removed in 0.4). They keep working and register the forms plugin by themselves.

  The module now reads `cms.config.ts` while building (with jiti, as the CLI does) to find the plugins.

  **Upgrade**

  Nothing is required: a site keeps working as it is, and logs one deprecation line per helper. To move forms to the plugin (needed before 0.4):

  1. In `cms.config.ts`, import `defineForm` and `defineFormSettings` from `tinyzoo/forms` instead of `tinyzoo`, and import `formsPlugin` from there as well.
  2. Add `export const plugins = [formsPlugin()]`.

  No migration: the tables do not change (`tinyzoo generate` reports no changes).
- Private S3 buckets: `cms.storage.s3.delivery` (env `NUXT_CMS_STORAGE_S3_DELIVERY`) says how browsers get the files — `'public'` (straight from a public bucket or CDN, as before), `'proxy'` (the app streams them from a private bucket) or `'redirect'` (the app answers 302 to a signed address valid five minutes). Made for Pushbase Storage, whose objects are private; works with any S3-compatible store.

  - Under `proxy` and `redirect` the stored address is the app's own `/api/cms/_media/raw/<key>` — the local driver's, so moving from local disk to S3 keeps old rows working — and a signed address is made per request and never stored, returned by an API or put in cached HTML. Picture sizes stay `/api/cms/_media/img/<id>/<width>.webp`.
  - The raw route streams (S3 and local disk): `Range` / `206` / `Content-Range` / `Accept-Ranges` (Safari plays video), `ETag` / `If-None-Match` / `304`, `HEAD`, never the whole file in memory. A missing object is 404, any other answer of the bucket 502 without its address or credentials. The safety headers (`nosniff`, sandboxing CSP, inline, immutable caching) are unchanged. `redirect` answers with `Cache-Control: private, max-age=240`.
  - `StorageDriver` gains `read(key, { range, ifNoneMatch })` (a stream) next to `get()`, and optionally `presign(key, seconds)`.
  - Storage keys that would leave the bucket (`..`, empty segments) are refused. Requests to the bucket are retried twice, not ten times, so a failing bucket does not hold a visitor for half a minute.
  - `NUXT_CMS_STORAGE_S3_FORCE_PATH_STYLE` (injected by Pushbase) is accepted and ignored: addresses are always path-style.
  - Under `public` with a bucket that is in fact private, the first upload logs one line saying so.
  - `tinyzoo export` / `import` write the address the running app would (app path for `proxy` / `redirect`); `backup` / `restore` and the seed already read and wrote with signed requests.
  - Docs: "Pushbase / private buckets" in `docs/deploying.md`; the storage section of the README.

  **Upgrade**

  Sites on `driver: 's3'` / `'r2'` **with** `publicBaseUrl` change nothing: delivery stays `public`.

  Sites on S3/R2 **without** `publicBaseUrl` now default to `proxy` (before, the stored address was `<endpoint>/<bucket>/<key>`, which only works for a public bucket). New uploads get the app path and are served through the app; rows made earlier keep their bucket address. To keep serving straight from a public bucket, set `delivery: 'public'` (or `NUXT_CMS_STORAGE_S3_DELIVERY=public`).

  On a private bucket (Pushbase): link the storage with `--key NUXT_CMS_STORAGE_S3`, set `NUXT_CMS_STORAGE_DRIVER=s3` and nothing else.
- Seeding: `tinyzoo seed` puts the content a site starts with, written in `seed/index.ts` with `defineSeed`, into a running site.

  ```ts
  export default defineSeed(async (s) => {
    const hero = await s.upload('seed/media/hero.jpg', { alt: 'The shop front' })
    const home = await s.upsert(Page, { title: 'Home', slug: 'home', status: 'published', sections: [] }, { translations: { en: { title: 'Home' } } })
    await s.global(Navigation, { main: [s.link('Home', home)], footer: [] })
  })
  ```

  The seed goes through the admin's own API with an administrator's session, so every write meets the rules an editor's save does (validation, translations, media sizes, the search index, saved versions) and it works against a deployed site. Running it twice changes nothing: an entry is recognised by a key field (the address field by default, or `by`), a file by its name, folder and size, and only a real difference is written. `s.create` leaves an existing entry as editors have it, `s.upsert` brings it up to the seed; `--dry-run` reports what would change, `--reset` first removes what the seed owns, and a site with no account yet gets its first administrator from `SEED_EMAIL` / `SEED_PASSWORD` (and `SEED_SETUP_CODE` in production). Typed from `cms.config.ts` when you pass the entity.

  `tinyzoo init` now includes demo content for the starter (a small bakery in Czech and English, with pictures) and a `pnpm seed` script; its next steps mention it.

  `defineSeed` and its types are exported from `tinyzoo`. Nothing in the content API, the typed client or the config changes.
- Search for the website and the admin, on Postgres only.

  Every entry with an address is indexed (`cms_search`, a `pg_trgm` index with a typo check on top), kept up to date on every save, and rebuilt by the `cms:search-reindex` task. The public API answers `GET /api/content/_search`, the admin has a search box (⌘K), and `@tinyzoo/client` gets `client.search(query, { locale, limit, collections })`, which returns each hit with its `path`, an `excerpt` and highlight ranges.

  **Upgrade**

  1. Run `tinyzoo generate` and commit the new migration. It adds the `cms_search` table and its indexes, and enables the `pg_trgm` extension (in every standard Postgres image; the database user needs the right to run `CREATE EXTENSION`, otherwise ask the database owner to do it once).
  2. Apply it with `tinyzoo up`, or let the site do it at start with `NUXT_CMS_MIGRATIONS_ON_START=true`.
  3. The index fills by itself on the next start, no manual step.
  4. A site that does not want an entity searched sets `content: { search: false }` on it.
- Breaking: table, enum, index and generated many-to-many table names are `snake_case` (`site_settings`, `site_settings_locales`, `site_settings_to_tag`), the way the columns already were. Entity names, API paths and the TypeScript names in `schema.ts` don't change. Entities named with one lowercase word (`post`, `page`) keep their tables as they are.

  **Upgrade**

  1. Run `tinyzoo generate` **in a terminal**. For every table and enum whose name changes, drizzle-kit asks whether it was **renamed** from another one or is new. Answer *renamed* every time, and choose the old table or enum whose name matches the new one: `siteSettings` → `site_settings`, `siteSettings_locales` → `site_settings_locales`, `siteSettings_to_tag` → `site_settings_to_tag`, `contactForm_status` → `contact_form_status`. drizzle-kit lists every table that no longer exists as a possible source (for `form_settings` it also offers `siteSettings` and `siteSettings_locales`), and the first entry, *create*, is highlighted: pick the matching one with the arrow keys. Answering *created* drops the old table and its content, and picking the wrong source moves one table's rows into another.
  2. Open the new migration. It should contain the renames (`ALTER TABLE "siteSettings" RENAME TO "site_settings"`, `ALTER TYPE … RENAME TO …`), plus for the tables that have foreign keys or unique indexes a `DROP CONSTRAINT` / `ADD CONSTRAINT … FOREIGN KEY` and a `DROP INDEX` / `CREATE UNIQUE INDEX` pair under the new names. That is expected and safe: the rows are not touched. It must **not** contain `DROP TABLE`, `CREATE TABLE` for one of these tables or `DROP COLUMN`. If it does, delete the migration (its `.sql` file, `meta/<number>_snapshot.json` and its entry in `meta/_journal.json`) and start over from step 1.
  3. `tinyzoo generate` lists the renames in plain words and asks whether to keep the migration; this is the guard against statements the running version cannot cope with, and here the renames are what you want: answer `y` (`--allow-drop` keeps it without asking). If it lists anything else (a dropped table or column), stop and start over as in step 2.
  4. Apply it with `tinyzoo up`, or at start with `NUXT_CMS_MIGRATIONS_ON_START=true`.
  5. Search the site's own code for raw SQL that names a table or enum by its old camelCase name.
  6. Stop the old instances before the new one migrates: the old version doesn't find the renamed tables.

  Writing the migration by hand is possible but does not replace step 1: `drizzle-kit generate --custom` makes an empty migration whose snapshot still describes the old names, so the next `tinyzoo generate` asks the same questions again. Run `tinyzoo generate` in a terminal as above and change the SQL it wrote if you need to.
- A production server that cannot work now refuses to start, and says which variable is wrong, instead of answering "ready" and failing the first request: `NUXT_SESSION_PASSWORD` missing or shorter than 32 characters (the first sign-in used to answer 500), and no database address (the message now names `DATABASE_URL` and `NUXT_CMS_DATABASE_URL`, not `cms.databaseUrl`). A missing `NUXT_CMS_PUBLIC_URL` is one clear warning at start (the sitemap and the links in emails need it). Development is unchanged.

  **Upgrade**

  A site that already signs people in has a long enough `NUXT_SESSION_PASSWORD` and a database address, and needs nothing. If a deploy now stops at start with `[tinyzoo] the server cannot start`, set the variable it names (`openssl rand -base64 32` makes a session password) and deploy again; changing the password signs everyone out once.
- Starter site (what `tinyzoo init` creates), from the 0.2 audit:

  - **Languages and search engines.** `useCmsSeo()` writes `<link rel="canonical">`, `hreflang` alternates (with `x-default`), `og:url` and `og:locale` from the item's `paths` (new options `defaultLocale`, `path`, `ogLocales`); addresses start with `cms.publicUrl`, in development with the address the site is opened at. The starter's header has a language switcher that goes to the same page in the other language, else that language's home.
  - **Sitemap and robots.** The home page is `/` (and `/en`) in `/sitemap.xml`, not `/home`; the news list is in it (`cms.sitemap.paths`); `/robots.txt` keeps crawlers out of `/admin` and names the sitemap.
  - **Draft preview of the home page.** `/home?preview` keeps `?preview` when it redirects to `/`.
  - **Header and footer.** A menu with more than five links gets its own row instead of squeezing the header; nested footer links are a small column each. Menu links and buttons to the home page lead to `/`, not `/home`.
  - **Pictures.** The hero, picture block, news list and news cover say how wide they show (`sizes`), so a phone no longer downloads a 1600 px copy for a 480 px slot.
  - **Opening hours are per language.** The seeded list is `.localized()` (migration `0002_opening_hours_per_language`), with Czech and English texts; before, both languages were written into every row.
  - **Block components are typed from the generated client** (`app/lib/cms-content.ts`, now shipped in the starter): rename or remove a block field in `cms.config.ts`, run `pnpm cms:client`, and the component that still uses the old name fails `pnpm typecheck` instead of silently showing nothing. The starter's `pnpm typecheck` is now `scripts/typecheck.mjs` with vue-tsc 3: `nuxt typecheck` with vue-tsc 2 did not check templates at all (a planted error in a template passed), and vue-tsc 3 also reports findings in the CMS's own admin components, so the script keeps only this site's files.
  - The seed writes buttons to its own pages as references (they follow the page, and a second run no longer writes a typed address over a link `links:convert` converted).

  `<CmsForm>` and website forms:

  - A choice with a `default` starts on it (no empty option); a required choice has a required marker. The server words every refused field in the visitor's language (`_locale`, sent by `<CmsForm>`): "Vyberte jednu z možností." instead of "Zkontrolujte prosím tuto hodnotu.". A choice sent as `null` counts as not given: its default applies.
  - A refused field gets its red border (the rule was out-ranked by the input's own); the defaults follow the text colour, so the form reads on a dark page too (the submit button was dark on dark).
  - `f.boolean({ mustBeTrue: true })`: a consent that must be ticked. A form refuses it unticked with "Pro odeslání je potřeba toto políčko zaškrtnout." and marks it required.

  Messages that cite the docs (`tinyzoo generate`, `status`, `upgrade`, `backup`, `restore`, the migration order error and two storage warnings) give the address on GitHub, since the npm package carries no docs; a guarded column type change links the `USING` cast recipe. `tinyzoo links:convert` says fixed pages (the home page, a list) are not entries and can stay as typed. `tinyzoo` and `@tinyzoo/client` now ship a README.

  **Upgrade**

  Nothing is needed for an existing site. A site made from the starter can copy what it wants from the new starter; to type its block components from the client, import the block's type from `~/lib/cms-content` as the starter does.

### Patch Changes

- Admin shell, accessibility, phone layout and the media library (final 0.2 audit):

  - **Language.** Nuxt UI's own words (close, previous month, show password, the notifications area) follow the admin language. **One line in the site's `app.vue`:** `const uiLocale = useCmsUiLocale()` and `<UApp :locale="uiLocale">` (the starter does it; a site made from an earlier starter adds it, and without it those words stay English as before). More strings in the page's language: the invitation page's password rule, the account page's empty name (the field is marked, not a "Validation failed" toast), the select boxes' names, the breadcrumb, the design-system page's headings. The design system page is for administrators only (a link typed by anyone else goes home); "správci" and "administrátoři" are one word now.
  - **Screen readers and the keyboard.** Every admin screen is a `<main>` with a "Skip to content" link, one `<h1>` (the page's title; the editor's title field gets a hidden one), named `nav` landmarks, a named text box for every rich-text field and a named role choice in the invite dialog. Form errors are announced (`role="alert"`) and, after a failed submit, the cursor goes to the first wrong field (sign-in, setup, invitation, reset, account, invite dialog, the editor's Save); the editor's title and the redirect's "From" point at their error. Date fields no longer repeat an `id` on the page.
  - **Contrast.** `text-dimmed` (placeholders, "Optional", counts) is AA in light (54 % grey, was 2.6:1) and dark (`#A09D97`, was 3.8:1) — words are never lighter than that; `text-muted` is a step darker. Green, amber and blue status colours read as text and under white button text in light mode. `test/unit/admin-contrast.spec.ts` checks the pairs.
  - **Touch.** On a phone every control is at least 44 px: one `pointer: coarse` rule in `cms-admin.css` (`.cms-dense` opts out, `.cms-hit` widens a tap area) instead of a class per button.
  - **First frame.** The sidebar's width and fold live in a cookie instead of localStorage, so the server and the browser draw the same page (the hydration warnings on the editors and lists are gone).
  - **Signed out under an open admin.** A disabled or removed account, a changed role or password, an expired session: the next list that fails with 401 sends the person to sign-in ("You were signed out") and back to the same page afterwards; a refusal (403) says "You don't have permission for this" without a useless "Try again".
  - **Phone lists** show every row's state (new / read / done on form messages; draft, hidden, published and the missing language in the page tree); the "In progress" strip no longer repeats the rows on a phone; the bulk-action bar stays in view while scrolling; "Disable access" asks first.
  - **Navigation rows** name the page they link to (title and address) instead of `cms:page/<id>`.
  - **Media library.** Video and audio get real players (`<video controls>`, `<audio controls>`) in the panel and in media fields, and the type filter offers Video and Audio. Tiles load the 320 px copy, not the original. Gallery controls are always visible and 44 px on touch; removing a photo has "Undo". The focal point can be set with the keyboard (arrow keys; Shift for small steps). Search finds a file by its description in any language. "Too large" names the limit; uploads over the server's rate limit wait and continue (one message, not one error per file); the English "still in use" message uses English quotes; an empty library on a phone says "Upload", not "Drag".
- The sign-in form (and setup, password-reset request and reset, invitation and the account's name and password forms) is a `method="post"` form. Submitted before the page had hydrated, a form without a method is a native GET: the browser put the password in the address (`/admin/login?email=…&password=…`), the history and any proxy's or server's log. Now such a submit sends its fields in the body and the page ignores them.
- Installs cleanly into a fresh app: the type declarations for `busboy` now come with the package, and the SEO links and the API reference setting typecheck under a site's own Nuxt types. Left-over text from a closed tab is also recognised with several replicas on Redis: each replica lists the documents it has open in Redis (expiring after 90 seconds if it dies), so the last tab leaving any replica marks the document idle straight away, and an editor who opens an entry while its old copy is still waiting to be unloaded gets the current one instead of being refused.
- `tinyzoo links:convert` and `tinyzoo content:migrate` now find `DATABASE_URL` in the site's `.env`, as `tinyzoo up`, `status` and `upgrade` already did (they only read the environment and answered "DATABASE_URL is not set" on a site whose database address lives in `.env`). The development server's search index no longer fails with a bare "relation … does not exist" between saving a new collection in `cms.config.ts` and running `pnpm db:migrate`: the line now says a table is missing and what to run.
- With `NUXT_CMS_CONTENT_TOKEN` set, the website's own pages no longer render empty. The site's server-side `useFetch('/api/content/…')` got `401` and nothing was logged. Requests Nitro answers inside the server (server rendering: `useFetch`, `$fetch`, `event.$fetch`; no network hop, built from Nitro's own request object, which a request over a socket can never be) are the site itself and are let through, so the token never has to be in the site's code, its HTML or a browser; an outside request without the token still gets `401`, and `?preview` still needs the token or a session. A refusal for a missing or wrong token is logged as one line at most once a minute (with a count and what to do). A browser that calls the API itself (client-side navigation) is outside and has no token: see "Content API token" in `docs/deploying.md`.
- Text typed in a tab that closed or crashed without saving no longer turns up in the next editor's form as "Unsaved changes". When someone opens an entry and nobody else is in it, the shared document starts from the saved entry, and the left-over text waits aside with who typed it and when: a notice offers Keep (into the form as their own unsaved change) or Discard. The publish review lists unsaved shared text it would publish, and says when left-over text is still waiting for a decision. A published entry no longer opens as "unsaved" because the editor added an empty paragraph after a last heading or list, or filled in attribute defaults. Uses two side rows in `cms_collab` (names ending `~by` and `~unsaved`); no migration needed.
- Editor, history and search fixes:

  - Pasting from Word: bullet and numbered paragraphs (`mso-list`) become real lists, with nested levels; a table becomes one readable line per row (cells apart, nothing run together); pictures with a `file://`, `data:` or missing source are dropped with a notice to use the media library, instead of empty image nodes.
  - On a phone a draft with unsaved changes shows Save in the top bar (Publish moves into the menu then).
  - History shows files and related entries by name (and a thumbnail), never by id; list items stay on their own lines in the text comparison, and a one-line legend explains the highlight and strike-through.
  - Admin list search matches every word in any order, ignoring accents, and forgives a typo in longer words (trigram word similarity, as the admin search). Filters, sort and paging are unchanged.
  - The link picker searches the titles and addresses of the language being edited (and still the default language's), and puts a title that is exactly what was typed first.
  - "Take it off the website" in the editor and the page tree names how many pages under it go offline too.
- Forms a person cannot save now open read-only, with the reason. The entry and settings endpoints tell the form whether this person may save (`can: { update, why }`, the same rules a save applies: the role, someone else's entry, an entry that is live); an author opening someone else's post, the site settings, navigation, a redirect or a new tag sees a lock badge and a sentence ("Only its author or an editor can change this.") instead of fields that cannot be saved, and no Save button. A refused save shows a message in the admin's language for any status (not found, conflict, invalid, refused), never the server's English.

  Saving an empty translation no longer makes the language count as translated ("Missing: EN" and the publish warning stay); a translation emptied entirely is removed. Language names inside sentences come in the admin's own language and are phrased so no declension is needed ("Remove the translation: English?"). The German "saved … ago" no longer runs together. Switching the language on Navigation or Site settings reloads that language's values and version (no false conflict on Save translation); "The other fields are shared" shows only when there are other fields.
- Smaller editing fixes: the slug in the details panel wraps instead of being cut off; a group, list or block shows a field's problem once, on the field itself; a decimal in a whole-number field says a whole number is expected; publishing several entries from the list asks first and names them; an invitation the mail transport could not really send (`cms.mail.transport` "log") says "Invitation link for …" and shows the link (`sendCmsMail` now returns whether it was sent); removing a translation no longer toasts your own change back at you; the first item of a menu no longer offers "under the link above" (`f.boolean({ needsPrevious: true })` hides a switch on the first block of a list); the parent picker leaves out pages with no room under them; a save that changed an address says how many redirects it left (`redirects` in the save answer, `__redirects` for a translation); a redirect from the address of a live page warns in the form.
- Fixes in links that follow their target:

  - A redirect whose target is a page no longer loops when that page takes over the redirect's own address (renaming a page to the address of a redirect that led to it answered `301` to itself, forever). Such a redirect is skipped, and a redirect that leaves from an address an entry goes live at is removed when the entry is saved (any collection with an address, a translation too, or when a scheduled entry goes live), as moving a page in a tree already did.
  - A redirect whose target is a page now leads to the page in the language of the old address: `/en/old` goes to the English page, not the Czech one (by the site's `defineLocales` prefix rule; the default language otherwise). The loop check on saving a redirect uses the same rule.
  - `tinyzoo links:convert` converts an address only when it is the address of one published entry in the language the link is served in (an entry's own row: the default language; a translation: its language). Another language's address and the address of an entry that is not published are left as typed and reported (`other-language`, `draft`), instead of changing which version a link points to or turning it into nothing.
  - The publish webhook also names the pages and menus that link to the pages below a page that was moved, renamed or unpublished in a page tree (`paths`, `globals`), not only those that link to the page itself.
  - A preview (`?preview`) of a signed-in person resolves a link to a draft only when that person may read the draft; a row-level `access.read` rule is respected.
  - The link details the admin asks for no longer tell an entry that exists but may not be read from one that is gone (both are `missing`; the `restricted` state is removed), and refusing a delete because something still uses the entry names only the entries the person may read and counts the rest (`hidden` in the 409 answer).
- Invitation and password-reset mails are written in the right language. They came out in the site's default (Czech for the playground) for anyone who had not saved a language, even with an English browser. Now: the recipient's saved language; otherwise the language of the request that caused the mail (the language chosen in the admin, else the browser's `Accept-Language`) — for an invitation that is the inviting administrator's, for a reset the person asking's; only then the site's default. The invitation now names the role ("…as an editor" / "…jako editor" / "…als Redakteur"), also when it is sent again. (The language is not stored on the invitation: a re-sent invitation uses the language of whoever re-sends it.)
- A visitor who is not signed in no longer gets a `nuxt-session` cookie. Every anonymous response (the public content API, `/sitemap.xml`, the website's pages, media files, even 404s) carried `Set-Cookie: nuxt-session=…`, so a CDN would not cache it and a cookie banner became necessary. Two things caused it: nuxt-auth-utils adds a Nitro plugin when WebSockets are on (the admin's live socket is one) that reads the session on every request, which creates one; the layer now removes that plugin (the admin socket checks the session itself, and only when the request has one), and the built-in session middleware only looks at the session when the request carries the cookie. Signing in sets the cookie exactly as before.
- Security: `/api/cms/_media/raw/<key>` served any object in the storage bucket, including ones other tools had put there (with a shared bucket, anyone could read them anonymously; redirect delivery even signed them). It now serves only keys that belong to a `cms_media` row, and the resized copies of those; everything else is a `404`. PDFs are now served with their file name (`Content-Disposition: inline; filename="…"`, also in the signed address of `redirect` delivery) instead of the uuid of the stored key.
- Page tree fixes from review:

  - Moving a page no longer rewrites other people's pages. Positions are now spaced 1024 apart, so a move writes the moved page only; when two neighbours have no number between them the siblings are renumbered, and only their order changes (their version, author and saved versions stay as they were, so an open editor gets no conflict). An author can move their own draft among live pages.
  - `tinyzoo import` checks every page tree it wrote (no loops, not deeper than allowed, one page per address in each language) in the same transaction and refuses a broken tree with the pages named; with `--merge` only problems that involve imported pages count.
  - A rename or move that lands between a request reading a page and taking the tree lock can no longer slip a duplicate address through: what the request does not set is read under the lock (move, edit and translation writes).
  - A page below a draft is no longer served, listed or put in the sitemap and search when it sits deeper than `maxDepth` allows today (the limit was lowered after it was made): the whole chain of ancestors is checked, and a visitor's breadcrumbs only name live pages.
  - Titles of pages a person may not read (row-level `access.read`) are left out of parent-picker labels and of the loop and "address taken" refusals; addresses of such pages are left out of the admin tree. A page cannot be put under a parent the person may not read.
  - A visitor asking for a page by address in a language is no longer answered 404 because a draft has that address as its translation: only live pages are matched.
  - `definePages({ access })` passes row-level rules to the pages entity.
- Security: a plugin route declared `access: 'admin'` could be called by any signed-in person by adding a trailing slash to its address (the router reaches the same handler; the access check compared the exact address). The check now reads the address the way the router does, supports `**` routes, and an address in a plugin's namespace that no route declares gets the strictest rule that plugin uses anywhere.
- `tinyzoo restore` now works when the PostgreSQL client tools are newer than the database server, as they usually are on a laptop or a CI runner. A backup made by `pg_dump` 17 or 18 starts with `SET transaction_timeout = 0;`, which a PostgreSQL 16 server rejects: the restore stopped there, after it had already emptied the database. The restore now turns the dump into SQL with `pg_restore -f -`, leaves out the session settings the server does not know (and prints which), and runs it through `psql`, with the dropping of the old schemas and the loading of the backup in one transaction. If anything fails, the database is exactly as it was before, instead of empty.

  Before it changes anything, the restore now also checks that `psql` is installed (`TINYZOO_PSQL` points at another binary, like `TINYZOO_PG_DUMP` and `TINYZOO_PG_RESTORE`), and refuses a backup made by a newer `pg_dump` than the `pg_restore` it has, saying which version to install. `docs/deploying.md` ("Backups and restore") has the table of which tool version works with which server.
- `s.link(label, entry)` in a seed now stores a reference to the entry (`cms:<entity>/<id>`), as the admin's link picker does, instead of an address worked out when the seed ran. A menu made by the seed follows its page when the page is renamed or moved under another, a page under a page gets its real address (`/o-nas/tym`), and running the seed again after `tinyzoo links:convert` no longer writes plain addresses back over the references. The comparison that keeps a second run quiet treats a stored reference and the seed's as the same link. A dry run still shows a readable address for a page that does not exist yet. A seed that ran before this stores addresses in its menus: the next run brings them over to references once.

  `tinyzoo seed --reset` only removes entries the seed made: it needs proof (the entry was created by the account the seed signs in with, and after `s.create` not changed by anybody else), so a page an editor made with the same slug, or one that existed before the seed, stays. It lists every entry and file by name before it asks. It no longer stops half-way: menus and settings the seed writes lose their links to the pages that go first, entries are removed in an order the site accepts (an entry that links to or points at another goes first), and when something would still be refused, such as a page you made by hand that links to one of the seed's pages, it says which and removes nothing.

  `tinyzoo seed` warns about an `http://` address only when it really is not the machine itself: the hostname is compared whole (`localhost`, `*.localhost`, `127.0.0.1`, `::1`), so `http://localhost.example.com` and `http://127.attacker.example` are no longer taken for local. Passing the setup code as `--setup-code` prints a line saying it shows in the process list; `SEED_SETUP_CODE` is the way to give it.
- Smaller fixes from the 0.2 audit:

  - Signing in successfully no longer counts towards the sign-in limits (only failed attempts do; an office behind one address could lock itself out). Every `429` of the CMS (sign-in, forms, uploads, resets, search…) now carries `Retry-After`.
  - A form's honeypot and "too fast" answers are the same `201` as a stored message, so a robot cannot tell. `_t` stays optional, documented why.
  - CSV export: a phone number like `+420 777 123 456` is no longer prefixed with `'`; `=`, `@`, a leading tab or CR, and `+`/`-` that are not followed by a number are still neutralised.
  - The content API takes `?locale=en-US` or `EN` for the closest language the site has (`en`) instead of `400`; a language it does not have is still `400`.
  - A `404` of an unmatched route (a signed-in probe of `/api/cms/_p/…`, or a page that throws a fatal 404) is one info line without a stack, not `level: error`.
  - `tinyzoo backup` streams each media file to disk instead of reading it whole (a 400 MB video took 1.5 GB of memory).
  - Reading a file from disk for a slow visitor no longer queues the whole file in memory (`Readable.toWeb` counts its queue in chunks, so 64 KB meant 4 GB), and an upload to a bucket is sent with a plain pipe instead of `fetch`, whose request stream (undici) read most of a 300 MB file ahead of the socket.
  - `defineEntity` refuses a name that is not letters, digits and underscores (a name with a space or a dash made the generated `schema.ts` fail to compile).
- Uploads no longer pass through the server's memory. A 9.9 MB file used to cost 426 MB of RAM (about 33 times its size, so one video or a few parallel uploads killed a 256 MiB pod), and a chunked upload without `Content-Length` skipped the size cap altogether (100 MB took 1.6 GB and ended in a 500). The body is now parsed as it arrives (`busboy`), written to a temporary file and moved or streamed on to the store (local disk: a rename; S3: one signed streaming PUT). The cap counts the bytes that really come in and answers `413` as soon as it is crossed, chunked or not. The upload's quota, rate limit and type checks are unchanged.

  Also: the first bytes of a PDF, MP4, WebM or MP3 are checked like pictures were (a renamed text file called `video/mp4` is refused with 415); a picture over 80 megapixels is refused at upload with a message that states the limit (it used to upload and then answer 500 at every resized size), and a stored one that cannot be resized now answers with the original; a media field's `accept` is enforced when saving (422).
- A server error no longer reaches the log through Nitro's own dump: in production an unhandled error is hushed before Nitro sees it (the message becomes the plain "Server Error" the client already got, the causes are scrubbed copies, and it is no longer marked unhandled, which is what makes Nitro print it), so the only line written is tinyzoo's JSON line. That dump carried a failed query's bound values (emails, form text, password hashes) and the request URL with its query string. The answer to the client is unchanged; `report.rawError` of `cms:error` is a copy of the original taken first. Other `console.error(err)` calls in the package print scrubbed errors too, and a failed mail logs `<email>` instead of the address a mail server repeats. In `nuxt dev` Nitro's output stays. "Logs" in `docs/deploying.md` says what can still appear.

  Admin: the "block no longer exists" and "could not be brought up to date" cards show what the block holds, name the block when removing it, and a block removed for good asks first; the server's refusal of a whole block (newer version, unknown fields, unknown type) is shown on the block itself and unknown keys read as a sentence; the Privacy page no longer starts with an invalid-looking email field, the delete question lists what this lookup found, choices read by their label; the setup page's errors are in the page's language, its code field has the cursor and a format hint; muted and error text meet AA contrast (also on the cream sign-in page); sign-in, setup and Privacy controls are 44 px tall on touch screens.

## 0.1.0

The first version, used on the first client site. What exists:

- **Code-first content model.** `defineEntity`, `defineSingleton`, `defineBlock` and the `f.*` field factories (text, rich text, numbers, dates, select, media, gallery, relations, lists, localized fields). One definition drives the database schema, validation, the content API and the admin, with no runtime schema editor.
- **Database.** Drizzle on Postgres. `tinyzoo generate` writes `server/db/schema.ts` and the migration, `tinyzoo up` applies it, and migrations can run at start (`NUXT_CMS_MIGRATIONS_ON_START`).
- **Admin.** An automatic `/admin` with lists (search, filters, bulk actions, manual order), forms with tabs and live preview, dashboard, media library, revisions with compare and restore, scheduled publishing, dark mode, and Czech, English and German interface languages.
- **Editing.** TipTap rich text with co-editing, presence and overwrite protection in the admin.
- **Accounts.** First-run setup, invitations, password reset, admin / editor / author roles, entity- and row-level access rules, API tokens and an audit log.
- **Pages and sites.** Pages with blocks, navigation, redirects, SEO, forms with submissions, several languages with an address per language, and globals.
- **Media.** Upload with a pluggable storage driver (local disk or S3-compatible), image previews and focal points.
- **Content API.** A public, read-only content API for the site's frontend, an OpenAPI 3.1 document, and generated TypeScript types for `@tinyzoo/client`.
- **CLI.** `tinyzoo generate`, `up`, `client`, `openapi` and `init` (a new website from the starter).
- **Runs on Node 22+** (Pushbase, Docker or any VM).
