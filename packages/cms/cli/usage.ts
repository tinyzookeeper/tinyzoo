import { DOCS_URL } from '../src/docs'

/**
 * What `tinyzoo` prints for `tinyzoo help`, `--help` and an unknown command, and the one
 * list of commands and flags the 1.0 freeze covers (docs/api-surface.md, "CLI"): a command or
 * flag listed here is not removed or renamed before 2.0, and is deprecated for a minor first.
 * test/unit/api-surface.spec.ts keeps the printed text in test/contracts/cli-usage.txt.
 */
export interface CliCommand {
  name: string
  /** Positional arguments, as written in the usage line. */
  args?: string
  summary: string
  /** Flags the command accepts: `[flag, what it does]`. */
  flags?: [string, string][]
}

export const CLI_COMMANDS: CliCommand[] = [
  {
    name: 'init',
    args: '<dir>',
    summary: 'a new website with the CMS inside (the starter: pages, news, menus, a contact form, search)',
    flags: [
      ['--languages <a,b>', 'the content languages, the first one is the default (default: cs,en)'],
      ['--presets <a,b|none>', 'which optional parts the site has: news, forms, redirects, search, analytics (default: all)'],
      ['--demo', 'with the demo content, a small bakery (the default when cs or en is the first language)'],
      ['--no-demo', 'an empty site instead of the demo content'],
      ['--package-manager <pm>', 'the commands to show and put in the README (default: the one that ran this)'],
    ],
  },
  {
    name: 'generate',
    summary: 'emit server/db/schema.ts from cms.config.ts and write the migration (drizzle-kit)',
    flags: [
      ['--allow-drop', 'keep a migration that drops data (a removed or renamed field)'],
      ['--allow-risky', 'keep a migration that may fail on existing rows'],
    ],
  },
  { name: 'up', summary: 'apply the migrations and upgrade steps to DATABASE_URL (what the app does at start with NUXT_CMS_MIGRATIONS_ON_START)' },
  { name: 'status', summary: 'what DATABASE_URL has applied and has pending (exit 1 when something is pending, 2 when it cannot be read)' },
  {
    name: 'upgrade',
    summary: 'after updating tinyzoo: check versions, generate, regenerate the client, show the status',
    flags: [
      ['--allow-drop', 'as for generate'],
      ['--allow-risky', 'as for generate'],
    ],
  },
  {
    name: 'client',
    args: '[out]',
    summary: 'emit the typed @tinyzoo/client bindings (default cms-content.ts)',
    flags: [
      ['--stdout', 'print instead of writing a file'],
      ['--check', 'write nothing; exit 1 when the file on disk is not what this would write'],
      ['--model <file>', "the site's own types from this model file (default cms.model.json, when it is there)"],
      ['--no-model', 'leave out the types of the model file'],
    ],
  },
  {
    name: 'openapi',
    args: '[out]',
    summary: 'emit the OpenAPI 3.1 document of the content API (default openapi.json)',
    flags: [
      ['--stdout', 'print instead of writing a file'],
      ['--model <file>', 'as for client'],
      ['--no-model', 'as for client'],
    ],
  },
  {
    name: 'content:migrate',
    summary: 'rewrite stored blocks, lists and rich text to their current versions',
    flags: [
      ['--dry-run', 'report only'],
      ['--batch <n>', 'rows per batch'],
    ],
  },
  {
    name: 'links:convert',
    summary: 'turn stored page addresses into links that follow their page',
    flags: [
      ['--dry-run', 'report only'],
      ['--batch <n>', 'rows per batch'],
    ],
  },
  {
    name: 'export',
    args: '<file.tar.gz>',
    summary: "the site's content (entries, translations, links, globals, media files) in one archive",
    flags: [
      ['--only a,b', 'only these entities (and the media they use)'],
      ['--no-media', 'media rows without the files'],
      ['--with-revisions', 'saved versions too'],
      ['--with-submissions', 'form submissions too (personal data)'],
      ['--force', 'overwrite an existing file'],
    ],
  },
  {
    name: 'import',
    args: '<file.tar.gz>',
    summary: 'put such an archive into this site (the target must be empty of content)',
    flags: [
      ['--replace', "delete this site's content first (asks)"],
      ['--merge', 'add and update entries by id, delete nothing'],
      ['--allow-mismatch', "the content models differ: skip what doesn't fit"],
      ['--dry-run', 'check and report, write nothing'],
      ['--yes', 'do not ask'],
      ['--no-search-index', 'do not rebuild the search index afterwards'],
    ],
  },
  { name: 'backup', args: '[file]', summary: 'the database (pg_dump) and the media files in one tar archive' },
  {
    name: 'restore',
    args: '<file>',
    summary: 'put such an archive back (into a clean database, all or nothing)',
    flags: [
      ['--yes', 'do not ask'],
      ['--force', 'replace a database that has tables'],
    ],
  },
  {
    name: 'seed',
    args: '[file]',
    summary: "put the site's seed content (seed/index.ts, defineSeed) into a running site through the admin API; the password is $SEED_PASSWORD",
    flags: [
      ['--url <url>', 'where the site runs (default $SEED_URL, else http://localhost:3000)'],
      ['--email <email>', 'the administrator to sign in as ($SEED_EMAIL)'],
      ['--name <name>', "the first administrator's name when the site has none yet ($SEED_NAME)"],
      ['--setup-code <code>', 'the code a new production site asks for first ($SEED_SETUP_CODE)'],
      ['--wait <sec>', 'how long to wait for the site to answer (default 30)'],
      ['--dry-run', 'say what would be created, changed or uploaded'],
      ['--reset', 'first remove what this seed made'],
      ['--yes', 'do not ask before --reset'],
      ['--verbose', 'also list what was already up to date'],
    ],
  },
  {
    name: 'login',
    args: '<address>',
    summary: 'sign in to a site in the browser (an administrator allows it there), for pull and push; remembers the site for this folder',
    flags: [['--no-browser', 'only print the address to open']],
  },
  { name: 'logout', args: '[address]', summary: 'end the sign-in on the site and forget it here' },
  {
    name: 'pull',
    summary: "make this site's content a copy of the signed-in site's (entries, globals, links, media, settings; never accounts or form submissions): shows what changes, backs up first",
    flags: [
      ['--url <address>', 'another site than the one remembered ($TINYZOO_URL)'],
      ['--only a,b', 'only this content (and the files it uses)'],
      ['--dry-run', 'show what would change, change nothing'],
      ['--yes', 'do not ask'],
      ['--allow-mismatch', "the content models differ: leave out what doesn't fit"],
      ['--allow-remote-target', 'write into a database that is not on this machine'],
    ],
  },
  {
    name: 'push',
    summary: 'fill the signed-in site, while it has no content yet, with this one (a site going live); the site refuses otherwise',
    flags: [
      ['--url <address>', 'as for pull'],
      ['--dry-run', 'show what would be sent'],
      ['--yes', 'do not ask'],
    ],
  },
  {
    name: 'model pull',
    summary: "write cms.model.json (the site's own content types) from a site; the token is $TINYZOO_TOKEN",
    flags: [
      ['--url <address>', 'the site (default $TINYZOO_MODEL_URL, else the site the file came from)'],
      ['--file <path>', 'the model file (default cms.model.json)'],
      ['--force', 'replace the file even when it has changes the site does not have'],
      ['--types <file>', "also save the site's generated types (for a frontend without cms.config.ts)"],
    ],
  },
  {
    name: 'model push',
    summary: 'send what you changed in the model file to the site, then write the file from the site',
    flags: [
      ['--url <address>', 'as for model pull'],
      ['--file <path>', 'as for model pull'],
      ['--dry-run', 'show the plan, send nothing'],
      ['--yes', 'do not ask'],
    ],
  },
  {
    name: 'model check',
    summary: 'for CI: the model file reads, and the site still has what it says (exit 1 when not)',
    flags: [
      ['--url <address>', 'as for model pull'],
      ['--file <path>', 'as for model pull'],
      ['--offline', 'check the file alone, without the site'],
      ['--strict', 'also exit 1 when the site has more or other things than the file'],
    ],
  },
  {
    name: 'model register',
    summary: 'tell the site that code built from the model file runs against it: a change that takes away what it reads is refused',
    flags: [
      ['--url <address>', 'as for model pull'],
      ['--file <path>', 'as for model pull'],
      ['--name <name>', 'the name of the registration (default web)'],
      ['--remove', 'remove the registration'],
    ],
  },
  {
    name: 'design pack',
    summary: "(experimental) make the site in this folder a design package: an npm tarball, without changing how the site builds alone",
    flags: [
      ['--id <id>', "the design's id (default: package.json tinyzoo.design, else the package name without scope and -web)"],
      ['--version <v>', "the package's version (default: package.json's, else 0.0.0-<time of packing>)"],
      ['--out <dir>', 'where the tarball goes (default .output/design)'],
    ],
  },
  {
    name: 'host build',
    args: '<list.json>',
    summary: '(experimental) one app that carries the design packages of a host list: write it, install it, build it, record what went in',
    flags: [
      ['--site [<dir>]', "instead of a list: build this site (default: this folder) as an app of one site: pack it as a design, write its list to <site>/.tinyzoo-host/<id>.host.json, build"],
      ['--tinyzoo <v>', "with --site: the tinyzoo to build with, a version or file:<tarball> (default: the one installed in the site)"],
      ['--out <dir>', 'the app folder (default .tinyzoo-host/<id> next to the list; with --site <site>/.tinyzoo-host/<id>)'],
      ['--no-build', 'write and install, do not run nuxt build'],
      ['--package-manager <pm>', 'pnpm or npm (default pnpm)'],
    ],
  },
  {
    name: 'host context',
    args: '<build folder>',
    summary: '(experimental) a small deploy folder from a finished host build: only what the Dockerfile needs, big packs fetched from a bucket',
    flags: [
      ['--out <dir>', 'where the context goes (outside the build folder; an earlier context there is replaced)'],
      ['--fetch-over <size>', 'packs of this size or more (50MB, 1GB) are uploaded to the build bucket and downloaded by the Dockerfile with a signed address'],
      ['--s3 <PREFIX>', 'the environment variables of that bucket: <PREFIX>_ENDPOINT, _BUCKET, _REGION, _ACCESS_KEY_ID, _SECRET_ACCESS_KEY, _FORCE_PATH_STYLE (default TZ_BUILD_S3)'],
      ['--hours <n>', 'how long the signed addresses are valid, 1 to 168 (default 24); after that make the context again'],
    ],
  },
  {
    name: 'host add-site',
    summary: '(experimental) move a site that runs alone into a shared app: its row of the site directory, made from its environment, after the checks',
    flags: [
      ['<sites.json>', "the site directory file (the shared app's NUXT_CMS_TENANCY_FILE)"],
      ['--build <dir>', "the shared app's host build: it must carry the site's design, and the site's database must be what it expects"],
      ['--env <file>', 'the environment the site runs alone with (database, secret, address, files, status token)'],
      ['--id <id>', "the site's id in the directory"],
      ['--design <id>', "the site's design in the build (default: the id)"],
      ['--host <name>', "the site's host names, its own first (default: the host of its address)"],
      ['--also-host <name>', 'host names it is also served at without a redirect'],
      ['--public-url <url>', "the site's address (default NUXT_CMS_PUBLIC_URL of the env file)"],
      ['--public <json>', "the site's runtimeConfig.public values (default: NUXT_PUBLIC_* of the env file)"],
      ['--allow-migrate', 'let the shared app migrate the database on its first request (a new site, or one that is behind)'],
      ['--dry-run', 'check and show the row, write nothing'],
    ],
  },
  {
    name: 'host remove-site',
    summary: '(experimental) move a site out of a shared app: its environment written back from its row, and the row taken out',
    flags: [
      ['<sites.json>', 'as for host add-site'],
      ['--id <id>', "the site's id in the directory"],
      ['--env-out <file>', 'write the environment the site runs alone with (secrets in it; never printed)'],
      ['--process-env <file>', "the shared app's own settings to add to it (migrations at start, the cookie's name, mail)"],
      ['--site <dir>', "the site's own folder, built: its database must be what its own build expects"],
      ['--keep-row', 'write the environment only; the row stays until the site answers alone'],
      ['--moved-to <url>', 'keep the row as moved: the shared app sends its visitors there'],
      ['--force', 'replace an env file that is there already'],
      ['--skip-schema-check', "take the row out although the site's database was not checked, or does not fit, its own build"],
      ['--dry-run', 'check and show the environment with its secrets hidden, write nothing'],
    ],
  },
]

/** The help text. */
export function usage(): string {
  const lines = ['usage: tinyzoo <command> [options]', '', 'Run from the root of the website. Commands:', '']
  const pad = Math.max(...CLI_COMMANDS.map((c) => `${c.name}${c.args ? ` ${c.args}` : ''}`.length))
  for (const c of CLI_COMMANDS) {
    lines.push(`  ${`${c.name}${c.args ? ` ${c.args}` : ''}`.padEnd(pad)}  ${c.summary}`)
    const flagPad = Math.max(0, ...(c.flags ?? []).map(([flag]) => flag.length))
    for (const [flag, what] of c.flags ?? []) lines.push(`  ${''.padEnd(pad)}    ${flag.padEnd(flagPad)}  ${what}`)
  }
  lines.push('', '  help, --help, -h   this text', '', `More: ${DOCS_URL}/README.md`)
  return `${lines.join('\n')}\n`
}
