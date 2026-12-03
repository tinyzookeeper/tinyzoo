import { existsSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { addComponentsDir, addImportsDir, addPlugin, addServerHandler, addServerPlugin, addTemplate, addTypeTemplate, defineNuxtModule, extendPages, hasNuxtModule } from '@nuxt/kit'
import type { ModuleDependencies, Nuxt } from 'nuxt/schema'
import { createJiti } from 'jiti'
import { docsUrl } from './src/docs'
import { MODEL_FILE_ASSET, MODEL_FILE_NAME } from './src/model-file'
import { modelMigrationsAsset, modelPluginsUnion, modelsOf } from './src/models'
import { collectPlugins, planPlugins } from './src/plugin'
import { prepareStaticImages, STATIC_IMAGES_BASE, type StaticImageManifest } from './src/staticImages'

const layerDir = dirname(fileURLToPath(import.meta.url))

export interface CmsModuleOptions {
  /** Path to the host config, relative to rootDir. Default: 'cms.config.ts'. */
  config?: string
  /** Blob storage for uploaded media. Defaults to the local filesystem driver. */
  storage?: {
    /** 'local' (default) writes to disk; 's3'/'r2' use an S3-compatible store. */
    driver?: 'local' | 's3' | 'r2'
    local?: {
      /** Upload dir, resolved against the runtime cwd. Default '.cms-uploads'. */
      dir?: string
      /** URL base the local serving route is mounted at. */
      publicBase?: string
    }
    /**
     * S3-compatible object store (AWS S3 / Cloudflare R2 / MinIO). Secrets are
     * server-only; prefer NUXT_CMS_STORAGE_S3_* env vars over committing them.
     */
    s3?: {
      endpoint?: string
      region?: string
      bucket?: string
      accessKeyId?: string
      secretAccessKey?: string
      /** Public URL prefix for serving (CDN / r2.dev / custom domain). */
      publicBaseUrl?: string
      /**
       * How browsers get the files. `'public'`: straight from a public bucket or CDN
       * (the stored address is the bucket's). `'proxy'`: for a private bucket — the app
       * streams each file (`/api/cms/_media/raw/<key>`, with byte ranges). `'redirect'`:
       * private bucket, the app answers with a five-minute signed address; the stored
       * address is the same app path, so it never expires. Default: `'public'` when
       * `publicBaseUrl` is set, otherwise `'proxy'`. Env: NUXT_CMS_STORAGE_S3_DELIVERY.
       */
      delivery?: 'public' | 'proxy' | 'redirect'
      /**
       * A place of this site inside a bucket shared with others, e.g. `sites/7f3a`: every
       * file is stored as `<prefix>/<key>` (path segments of `a-z`, `0-9`, `-`, `_`, `.`,
       * no slash at either end). The keys in the database and the addresses under `proxy`
       * and `redirect` are the same with or without it, so a site can move between a bucket
       * of its own and a prefix by copying its files. Under `public` the stored address
       * has the prefix after `publicBaseUrl`. Default: none (the bucket's root).
       * Env: NUXT_CMS_STORAGE_S3_PREFIX.
       */
      prefix?: string
    }
    /** Max upload size in MB (per file). Default 10. */
    maxSizeMb?: number
    /**
     * How much this site may store in all, in bytes: the sizes of its media files added up
     * (the smaller copies of pictures are not counted). An upload that would go over is
     * refused with 413. 0 = no limit (default). Env: NUXT_CMS_STORAGE_MAX_BYTES.
     */
    maxBytes?: number
    /** Per-user total storage quota in bytes. 0 = unlimited (default). */
    maxBytesPerUser?: number
    /** Max uploads per user per minute. 0 = unlimited. Default 60. */
    uploadRatePerMin?: number
  }
  /**
   * Who owns sign-in. 'builtin' (default): the CMS has its own users, invites,
   * password resets and roles. 'external': the host signs people in and sets
   * `event.context.cmsUser` itself (e.g. SSO); the CMS's auth pages and team
   * management are switched off.
   */
  auth?: {
    mode?: 'builtin' | 'external'
    /**
     * Proxies in front of the app that append to X-Forwarded-For (default 1 — one
     * ingress/load balancer). The client IP for rate limits is read that many hops
     * from the end, so a client cannot choose it. 0 = use the socket address.
     */
    trustedProxies?: number
    /** Header holding the client IP when a trusted edge sets one, e.g. 'cf-connecting-ip'. */
    ipHeader?: string
    /**
     * Sign-in with the tinyzoo account, next to the built-in password sign-in (experimental).
     * The site is a client of the account service: its address, and the client id and secret
     * the account service gave this site. On only when all three are set and `mode` is 'builtin'.
     * Env: NUXT_CMS_AUTH_ACCOUNT_ISSUER, NUXT_CMS_AUTH_ACCOUNT_CLIENT_ID,
     * NUXT_CMS_AUTH_ACCOUNT_CLIENT_SECRET (set the secret in the environment, not here: an
     * option is written into the build).
     */
    account?: {
      issuer?: string
      clientId?: string
      clientSecret?: string
    }
  }
  /**
   * Absolute public URL of this app, e.g. 'https://cms.example.com'. Used for links
   * in emails (invites, password resets) — required in production. Env: NUXT_CMS_PUBLIC_URL.
   */
  publicUrl?: string
  /**
   * Host names the site used to be reached at, e.g. ['old.example.com']. A page asked for
   * on one of them is redirected (301) to `publicUrl`, path and query kept; the API still
   * answers there. Env: NUXT_CMS_REDIRECT_HOSTS (separated by commas).
   */
  redirectHosts?: string[] | string
  /**
   * Outgoing email (invites, password resets).
   *  - 'log' (default): print to the server log
   *  - 'file': write each email as JSON into `file.dir` (local development, tests)
   *  - 'smtp': any SMTP server (Node runtime only)
   * Env: NUXT_CMS_MAIL_TRANSPORT, NUXT_CMS_MAIL_FROM, NUXT_CMS_MAIL_SMTP_HOST, …
   */
  mail?: {
    transport?: 'log' | 'file' | 'smtp'
    from?: string
    smtp?: { host?: string; port?: number; secure?: boolean; user?: string; pass?: string }
    file?: { dir?: string }
  }
  /**
   * Redis for state shared by all instances (rate limits, realtime). Defaults to the
   * REDIS_URL environment variable (Pushbase sets it for a linked Redis service).
   * Env: NUXT_CMS_REDIS_URL. Without it, state lives in each instance's memory.
   * `prefix` (NUXT_CMS_REDIS_PREFIX) namespaces keys and channels; default
   * `cms:<database name>`, so environments sharing one Redis stay apart.
   */
  redis?: { url?: string; prefix?: string }
  /**
   * How often scheduled entries are checked for going live (a cron expression; **build
   * time**: it is written into the build, so a change needs a rebuild and there is no
   * `NUXT_CMS_*` variable). Their content is live on time regardless — this only sends the
   * webhooks and live updates for that moment. Default every minute.
   */
  scheduler?: { cron?: string }
  /**
   * How long personal data is kept (GDPR). A daily scheduled task enforces it.
   *  - auditDays: delete audit-log entries older than this (default 365, 0 = keep forever).
   *    Env NUXT_CMS_RETENTION_AUDIT_DAYS.
   * Form submissions have their own: `defineForm(name, { retentionDays })`.
   * The task runs daily at `cron` (a cron expression; **build time**, like `scheduler.cron`:
   * a change needs a rebuild; default '17 3 * * *').
   */
  retention?: { auditDays?: number; cron?: string }
  /** Revisions (history, compare, restore): how many to keep per entry and language. 0 = off. */
  revisions?: { keep?: number }
  /**
   * Publish webhooks: every change visible on the website is POSTed, signed, to these
   * URLs (e.g. the site's cache-purge endpoint). See server/utils/cmsWebhooks.ts.
   * Env: NUXT_CMS_WEBHOOKS_URLS (comma separated), NUXT_CMS_WEBHOOKS_SECRET.
   */
  webhooks?: { urls?: string | string[]; secret?: string }
  /**
   * Addresses on the website that are not entries (the news list, the contact page) so
   * they belong in /sitemap.xml: full addresses (language prefix included), or one object
   * per page with its address in each language, which makes them hreflang alternates:
   *
   *   sitemap: { paths: ['/kontakt', { cs: '/aktuality', en: '/en/news' }] }
   *
   * For addresses that come from data, use the `cms:sitemap` Nitro hook instead (it can
   * push entries). Both end up in /sitemap.xml (@nuxtjs/sitemap, which also lists the
   * site's own static pages) and /api/content/_sitemap.
   */
  sitemap?: { paths?: (string | Record<string, string>)[] }
  /**
   * Website forms (defineForm):
   *  - notifyTo: fallback recipients of new submissions: an address, or a list of them
   *    (env NUXT_CMS_FORMS_NOTIFY_TO, comma separated)
   *  - turnstileSecret: Cloudflare Turnstile secret; when set, every submission must
   *    pass it (env NUXT_CMS_FORMS_TURNSTILE_SECRET). The site key goes to
   *    `public.cmsTurnstileSiteKey` (env NUXT_PUBLIC_CMS_TURNSTILE_SITE_KEY).
   */
  forms?: { notifyTo?: string | string[]; turnstileSecret?: string; turnstileSiteKey?: string }
  /**
   * A public demo admin: the sign-in page shows these details, the account is created
   * (as an editor) the first time someone signs in with them, and it cannot change
   * its name or password or ask for a reset link. Both are public on purpose
   * (env NUXT_PUBLIC_CMS_DEMO_EMAIL, NUXT_PUBLIC_CMS_DEMO_PASSWORD). Leave empty on
   * real sites.
   */
  demo?: { email?: string; password?: string }
  /**
   * Database migrations bundled into the server build and applied when it starts —
   * for platforms that ship only the build output (Pushbase, containers).
   *  - dir: the drizzle-kit migrations folder, relative to rootDir (default server/db/migrations)
   *  - onStart: apply them at start (env NUXT_CMS_MIGRATIONS_ON_START=true). Default off.
   */
  migrations?: { dir?: string; onStart?: boolean }
  /**
   * The site summary at `GET /api/health/status` (CmsStatus), for a tool that watches many
   * sites: versions, health, how much the site is used. Off until `token` is set (env
   * NUXT_CMS_STATUS_TOKEN); the request then carries it as `x-api-key` or `Authorization: Bearer`.
   */
  status?: { token?: string }
  /**
   * The MCP server at `/api/mcp`: tools that read and edit the content for a program that speaks
   * MCP, with a personal access token each person makes on their account page (it acts as them,
   * with the rights they gave it). Built-in sign-in only. On by default; `false` (env
   * NUXT_CMS_MCP_ENABLED=false) turns off the route and the tokens.
   */
  mcp?: { enabled?: boolean } | false
  /**
   * Pictures. `static`: make smaller copies of the pictures in `public/` when the site is built,
   * for `<NuxtImg>` (`@nuxt/image`, when the site uses it): its default provider becomes
   * tinyzoo's, which serves those copies instead of resizing on every request with IPX.
   * Default `true`; `false` leaves `@nuxt/image` as the site configures it.
   */
  images?: { static?: boolean }
  /** Public content-delivery API (`/api/content/*`). */
  content?: {
    /** If set, every content request must carry this token (x-api-key or Bearer). Default: open. */
    token?: string
    /** Cache-Control header for content responses when open. */
    cacheControl?: string
    /**
     * Absolute public origin of this CMS (e.g. 'https://cms.example.com'), used as the
     * OpenAPI `servers[].url`. Left blank, it falls back to `cms.publicUrl`; with neither
     * set, the spec uses a relative '/' server — never the request Host (which is
     * attacker-controlled and would poison the cached spec).
     */
    publicUrl?: string
    /**
     * The interactive API reference at `/api/openapi` (Scalar, loaded from a CDN, public
     * on the admin's origin). Default: on in development, off in production; set `true`
     * (env NUXT_CMS_CONTENT_DOCS=true) to publish it. `/api/openapi.json` is not affected.
     */
    docs?: boolean
  }
}

/**
 * The content models of the host's `cms.config.ts` (one, unless it exports `defineModels`) and
 * the plugins to register: those of the one model, or the union of the models' plugins (checked
 * here, see `modelPluginsUnion`; `partial` names the plugins some models lack).
 * A plugin is `export const plugins = [...]` plus the ones an entity registers by itself, see `collectPlugins`. The config is read at build time with jiti, exactly as the CLI reads it,
 * because the admin pages, server routes and components a plugin brings have to be registered
 * before the build starts.
 */
async function loadModels(configPath: string, alias: Record<string, string>): Promise<{ models: ReturnType<typeof modelsOf>['models']; plugins: ReturnType<typeof collectPlugins>; partial: Set<string> }> {
  if (!existsSync(configPath)) return { models: new Map(), plugins: [], partial: new Set() }
  let models: ReturnType<typeof modelsOf>['models']
  let union: ReturnType<typeof modelPluginsUnion>
  try {
    const jiti = createJiti(configPath, { alias, interopDefault: true, moduleCache: false, fsCache: false })
    models = modelsOf(await jiti.import<Record<string, any>>(configPath)).models
    if (!models.size) throw new Error('the config has no content model: no entities, and defineModels() has no models')
    union = modelPluginsUnion(models.values())
  }
  catch (err: any) {
    throw new Error(`[tinyzoo] could not read the plugins from ${configPath}: ${err?.message ?? err}`, { cause: err })
  }
  // The build registers each plugin's pages, routes, components and texts once, for all models.
  if (union.problem) throw new Error(`[tinyzoo] ${union.problem}`)
  return { models, plugins: union.plugins, partial: new Set(union.partial.keys()) }
}

/** `cms.sitemap.paths` checked at build time: each is an address starting with one "/" (or a map of them per language). */
function sitemapPaths(paths: (string | Record<string, string>)[] | undefined): (string | Record<string, string>)[] {
  const ok = (p: unknown) => typeof p === 'string' && /^\/(?!\/)[^\s?#]*$/.test(p)
  for (const p of paths ?? []) {
    const all = typeof p === 'string' ? [p] : Object.values(p ?? {})
    if (!all.length || !all.every(ok)) throw new Error(`[tinyzoo] sitemap.paths: ${JSON.stringify(p)} must be an address starting with "/" (no query or fragment), or an object of them per language.`)
  }
  return paths ?? []
}

/**
 * What 0.6 deprecated and 1.0 removed, refused at build time with what to do instead: a site
 * that still sets one would otherwise build without its database address or on another schedule.
 */
function refuseRemoved(options: CmsModuleOptions): void {
  const problems: string[] = []
  if ((options as { databaseUrl?: unknown }).databaseUrl !== undefined) {
    problems.push('`cms.databaseUrl` was removed in 1.0: delete it from nuxt.config.ts and set DATABASE_URL (or NUXT_CMS_DATABASE_URL) in the environment.')
  }
  for (const [name, option] of [['CMS_SCHEDULER_CRON', 'scheduler'], ['CMS_RETENTION_CRON', 'retention']] as const) {
    if (process.env[name]) problems.push(`The variable ${name} was removed in 1.0: set \`cms: { ${option}: { cron: '${process.env[name]}' } }\` in nuxt.config.ts and remove the variable.`)
  }
  if (problems.length) throw new Error(`[tinyzoo] ${problems.join('\n[tinyzoo] ')}\nSee "From 0.7 to 1.0": ${docsUrl('from07to10')}`)
}

/** The copies of public/'s pictures for <NuxtImg>: made before the build, served as static files. */
function setupStaticImages(options: CmsModuleOptions, nuxt: Nuxt): void {
  let manifest: StaticImageManifest = {}
  // An enclosure's designs have their own pictures (designs/module.ts hands them over): `designs` is theirs by id.
  addTemplate({ filename: 'tinyzoo-static-images.mjs', getContents: () => `export default ${JSON.stringify(manifest)}\nexport const designs = ${JSON.stringify((nuxt as { _tzDesignImages?: unknown })._tzDesignImages ?? {})}\n` })
  addTypeTemplate({
    filename: 'types/tinyzoo-static-images.d.ts',
    getContents: () => `declare module '#build/tinyzoo-static-images.mjs' {\n  const images: Record<string, { h: string; width: number; height: number; w: number[] }>\n  export const designs: Record<string, Record<string, { h: string; width: number; height: number; w: number[] }>>\n  export default images\n}\nexport {}\n`,
  })
  if (options.images?.static === false) return
  // Kept between builds on this machine: only new or changed pictures cost time.
  const outDir = resolve(nuxt.options.rootDir, 'node_modules/.cache/tinyzoo/images')
  nuxt.hook('nitro:config', (nitro) => {
    nitro.publicAssets ||= []
    // fallthrough: in a shared app, a design's own copies (designs/module.ts) answer what this folder lacks.
    nitro.publicAssets.push({ dir: outDir, baseURL: STATIC_IMAGES_BASE, maxAge: 60 * 60 * 24 * 365, fallthrough: true })
  })
  // Once every module is set up (so @nuxt/image's options are final), before the app's templates
  // are written: the provider reads the list of pictures from one of them.
  nuxt.hook('modules:done', async () => {
    if (!hasNuxtModule('@nuxt/image', nuxt)) return
    const provider = (nuxt.options as { image?: { provider?: string } }).image?.provider
    if (provider !== 'tinyzoo') {
      if (!provider || provider === 'ipx' || provider === 'ipxStatic' || provider === 'auto') {
        console.warn(`[tinyzoo] @nuxt/image uses IPX here (image.provider: '${provider ?? 'ipx'}'): it resizes pictures on the server on every request, all of a page's at once, which can take a small server over its memory. Remove image.provider from nuxt.config to use tinyzoo's copies made at build. ${docsUrl('staticImages')}`)
      }
      return
    }
    mkdirSync(outDir, { recursive: true })
    manifest = await prepareStaticImages(resolve(nuxt.options.rootDir, nuxt.options.dir.public), outDir, (m) => console.info(`[tinyzoo] ${m}`))
  })
}

export default defineNuxtModule<CmsModuleOptions>({
  meta: { name: 'tinyzoo', configKey: 'cms' },
  defaults: { config: 'cms.config.ts' },
  // /sitemap.xml is @nuxtjs/sitemap's (Nuxt SEO), resolved from tinyzoo's own folder so a
  // site does not install it. tinyzoo hands it the entries and the site's address
  // (server/plugins/cms-sitemap.ts). A site changes it with `sitemap: { … }` in
  // nuxt.config; these are only the defaults.
  moduleDependencies: (nuxt: Nuxt): ModuleDependencies => ({
    '@nuxtjs/sitemap': {
      version: '>=9.2.0',
      defaults: {
        // The admin is not part of the website.
        exclude: ['/admin', '/admin/**'],
        // Kept on the server and in browsers for an hour; a content change clears the
        // server's copy at once (invalidateSitemap), so a new page is listed straight away.
        cacheMaxAgeSeconds: 60 * 60,
      },
    },
    // A Markdown copy of every page for AI tools (/<page>.md, /index.md for /), /llms.txt listing
    // the pages of /sitemap.xml with their copies, and the `Link` header and <link rel="alternate">
    // that point to both: nuxt-ai-ready (Nuxt SEO), resolved from tinyzoo's folder like the sitemap.
    // A site that also has @nuxtjs/seo gets the one copy (Nuxt sets a module up once by its
    // name), with these options under its own `aiReady`. tinyzoo's rules on top of it:
    // server/utils/cmsMarkdownCopies.ts. `aiReady: false` in nuxt.config switches all of it off; then
    // tinyzoo passes nothing (options merged into `false` would switch it back on).
    ...((nuxt.options as { aiReady?: unknown }).aiReady === false ? {} : {
      'nuxt-ai-ready': {
        version: '>=3.5.1',
        defaults: {
          // Kept for a minute (60 s, then served once more while it is made again): a change
          // in the admin reaches the copies soon, and a busy reader does not render every page anew.
          markdownCacheHeaders: { maxAge: 60, swr: true },
          llmsTxtCacheSeconds: 60,
          // It needs nuxt-ai-ready's own database or a prerendered site: on a tinyzoo site it
          // would only say "Database error".
          llmsFullTxt: false,
          // Its /sitemap.md lists the pages of that database too, so it would stay empty while
          // every copy linked to it. /llms.txt lists them.
          sitemapMd: false,
          // tinyzoo has its own MCP server (/api/mcp), not nuxt-ai-ready's.
          mcpServerCard: false,
        },
        // Its own negotiation counts `text/plain` as Markdown (axios' default Accept got the
        // copy instead of the page): tinyzoo's strict one replaces it (server/middleware/cms-y-markdown.ts).
        overrides: { contentNegotiation: false },
      },
    }),
    // nuxt-ai-ready brings @nuxtjs/robots (/robots.txt, and noindex on every page of a site that
    // may not be indexed, NUXT_SITE_INDEXABLE=false). Its default lets robots everywhere; the
    // admin is not part of the website. Only a default (`robots: { … }` in nuxt.config adds to it),
    // and `optional`: it does not install robots where nothing else does.
    // `blockAiBots: 'training'` only to learn robots' own list of AI training crawlers, which it
    // does not export: setupAiRobots takes the group back out, and each site's choice in the admin
    // decides (server/plugins/cms-ai-robots.ts). A site that sets `blockAiBots` itself keeps it.
    ...((nuxt.options as { robots?: unknown }).robots === false ? {} : {
      '@nuxtjs/robots': {
        optional: true,
        defaults: {
          disallow: ['/admin'],
          // An hour (robots' own is four): a change of the choice about AI robots reaches robots sooner.
          cacheControl: 'public, max-age=3600',
          ...((nuxt.options as { robots?: { blockAiBots?: unknown } }).robots?.blockAiBots === undefined && { blockAiBots: 'training' }),
        },
      },
    }),
    // A site that uses @nuxt/image gets tinyzoo's provider (copies made at build, see
    // src/staticImages.ts) instead of IPX, which resizes on every request. Only defaults:
    // `image: { provider: … }` in the site's nuxt.config still wins. Not installed for a site
    // that does not use @nuxt/image.
    ...((nuxt.options as { cms?: CmsModuleOptions }).cms?.images?.static === false ? {} : {
      '@nuxt/image': {
        optional: true,
        defaults: {
          provider: 'tinyzoo',
          providers: { tinyzoo: { provider: join(layerDir, 'app/image/provider') } },
        },
      },
    }),
  }),
  async setup(options, nuxt) {
    const configPath = resolve(nuxt.options.rootDir, options.config || 'cms.config.ts')
    refuseRemoved(options)
    if (!existsSync(configPath)) {
      console.warn(`[tinyzoo] No cms.config.ts found at ${configPath}. Create one with defineEntity().`)
    }

    // Pictures in public/: smaller copies made at build for <NuxtImg>, which tinyzoo's provider
    // serves (src/staticImages.ts, app/image/provider.ts) instead of IPX resizing every request.
    setupStaticImages(options, nuxt)

    // Expose the host config as a virtual alias to app and Nitro server.
    nuxt.options.alias['#cms/config'] = configPath
    // Bundle the host's migrations as server assets so they ship with .output.
    const migrationsDir = resolve(nuxt.options.rootDir, options.migrations?.dir || 'server/db/migrations')
    // The content models (one, unless the config exports defineModels) and the plugins, read once.
    const { models, plugins, partial } = await loadModels(configPath, nuxt.options.alias as Record<string, string>)
    // Each named model has its own migrations folder, bundled under its own name; a missing one is a build error.
    const modelMigrations = [...models.values()].filter((m) => m.migrations !== null).map((m) => {
      const dir = resolve(nuxt.options.rootDir, m.migrations!)
      if (!existsSync(dir)) throw new Error(`[tinyzoo] the content model "${m.name}": its migrations folder ${dir} does not exist (\`migrations\` in defineModels, relative to ${nuxt.options.rootDir}).`)
      return { baseName: modelMigrationsAsset(m.name), dir }
    })
    // A single-site app's own content types (experimental): its model file, beside cms.config.ts, goes
    // into the server build as a server asset when it is there. The server registers it at start
    // (server/utils/cmsAppModelFile.ts). Development: a change of the file restarts the server.
    const modelFile = resolve(nuxt.options.rootDir, MODEL_FILE_NAME)
    if (nuxt.options.dev && Array.isArray(nuxt.options.watch)) nuxt.options.watch.push(modelFile)
    nuxt.hook('nitro:config', (nitro) => {
      // The admin's sockets (/api/cms/_live, /api/cms/_collab/socket) need every server middleware loaded
      // with the server, not on its first request. h3 1 finds a socket's handler by walking the
      // app's layers, and it takes a lazy middleware (a layer at `/` that can be resolved) for the
      // socket's own: the upgrade is then accepted with no hooks at all, so nothing answers and
      // the sign-in check never runs. nuxt-ai-ready registers /llms.txt so. Loading them with the
      // server changes nothing else for them.
      for (const h of nitro.handlers ?? []) if (h?.middleware && h.lazy) h.lazy = false
      if (existsSync(modelFile)) {
        nitro.serverAssets = nitro.serverAssets || []
        nitro.serverAssets.push({ baseName: MODEL_FILE_ASSET, dir: dirname(modelFile), pattern: MODEL_FILE_NAME })
      }
      if (existsSync(migrationsDir)) {
        nitro.serverAssets = nitro.serverAssets || []
        nitro.serverAssets.push({ baseName: modelMigrationsAsset('default'), dir: migrationsDir })
      }
      for (const m of modelMigrations) {
        nitro.serverAssets = nitro.serverAssets || []
        nitro.serverAssets.push(m)
      }
      // Scheduled publishing: announce entries whose publish time has come.
      nitro.experimental = { ...(nitro.experimental || {}), tasks: true }
      const cron = options.scheduler?.cron || '* * * * *'
      nitro.scheduledTasks = { ...(nitro.scheduledTasks || {}), [cron]: [...((nitro.scheduledTasks as any)?.[cron] ?? []), 'cms:scheduled'] }
      // Smaller copies of pictures: catch up the ones that are missing, every minute.
      nitro.scheduledTasks = { ...nitro.scheduledTasks, '* * * * *': [...((nitro.scheduledTasks as any)?.['* * * * *'] ?? []), 'cms:media-sizes'] }
      // Retention (GDPR): delete form submissions and audit entries past their time, daily.
      const retentionCron = options.retention?.cron || '17 3 * * *'
      nitro.scheduledTasks = { ...nitro.scheduledTasks, [retentionCron]: [...((nitro.scheduledTasks as any)?.[retentionCron] ?? []), 'cms:retention'] }
      nitro.alias = nitro.alias || {}
      nitro.alias['#cms/config'] = configPath
      nitro.externals = nitro.externals || {}
      nitro.externals.inline = nitro.externals.inline || []
    })

    // The session shape the built-in sign-in stores (nuxt-auth-utils' User/UserSession),
    // so hosts get `useUserSession().user.value.role` typed without declaring it.
    addTypeTemplate({
      filename: 'types/cms-auth.d.ts',
      getContents: () => `declare module '#auth-utils' {
  interface User {
    id: string
    email: string
    name: string
    role: 'admin' | 'editor' | 'author' | (string & {})
    locale: string | null
  }
  interface UserSession {
    cms?: { uid: string; sv: number; iat: number }
  }
}
declare module 'nitropack/types' {
  interface NitroRuntimeHooks {
    /** A content change was saved (see CmsChange). Runs on the instance that saved it. */
    'cms:change': (change: import('tinyzoo').CmsChange) => void | Promise<void>
    /** The sitemap is being built: push entries for addresses that are not entries (see CmsSitemapEntry). Runs at most once a minute. */
    'cms:sitemap': (entries: import('tinyzoo').CmsSitemapEntry[]) => void | Promise<void>
    /** A server error (5xx request, failed scheduled task, webhook that gave up), after the response. See CmsErrorReport. */
    'cms:error': (report: import('tinyzoo').CmsErrorReport) => void | Promise<void>
  }
}
export {}
`,
    }, { nitro: true, nuxt: true })

    // Plugins (defineCmsPlugin): their admin pages, server routes, Nitro plugins, app plugins,
    // components, field renderers, home widgets, entry panels and admin texts, registered here;
    // their entities, tables, hooks and upgrade steps reach the server through the registry
    // (src/entity.ts, buildRegistry), and their tables reach the migrations through
    // `tinyzoo generate` (src/emitter.ts).
    const plan = planPlugins(plugins, { exists: existsSync })
    if (plan.pages.length) {
      extendPages((pages) => {
        // A page of a plugin that not every model has says whose it is: it answers 404 on a site whose model lacks the plugin.
        for (const page of plan.pages) pages.push({ name: page.name, path: page.path, file: page.file, ...(partial.has(page.plugin) ? { meta: { cmsPlugin: page.plugin } } : {}) })
      })
    }
    // A handler of a plugin that not every model has answers 404 on a site whose model lacks it
    // (a small generated wrapper; Nitro does not auto-import into the build folder, hence the imports).
    plan.handlers.forEach((h, i) => {
      if (!partial.has(h.plugin)) return addServerHandler({ method: h.method, route: h.route, handler: h.handler })
      const wrapper = addTemplate({
        filename: `tinyzoo-plugin-handlers/${i}-${h.plugin}.mjs`,
        write: true,
        getContents: () => [
          `import { createError, defineEventHandler } from 'h3'`,
          `import { useCms } from ${JSON.stringify(join(layerDir, 'server/utils/cmsDb'))}`,
          `import original from ${JSON.stringify(h.handler)}`,
          `export default defineEventHandler((event) => {`,
          `  if (!useCms().reg.plugins.some((p) => p.name === ${JSON.stringify(h.plugin)})) throw createError({ statusCode: 404, statusMessage: 'Not Found' })`,
          `  return original(event)`,
          `})`,
          ``,
        ].join('\n'),
      })
      addServerHandler({ method: h.method, route: h.route, handler: wrapper.dst })
    })
    // A Nitro plugin of a plugin that not every model has: its hooks run only in the work of sites whose model has it.
    plan.serverPlugins.forEach((file, i) => {
      const owner = plan.serverPluginOwners[i]!
      if (!partial.has(owner)) return addServerPlugin(file)
      const wrapper = addTemplate({
        filename: `tinyzoo-plugin-server/${i}-${owner}.mjs`,
        write: true,
        getContents: () => [
          `import { defineNitroPlugin } from 'nitropack/runtime'`,
          `import { cmsInSite, cmsPluginOn } from ${JSON.stringify(join(layerDir, 'server/utils/cmsPluginOn'))}`,
          `import { pluginNitroApp } from ${JSON.stringify(join(layerDir, 'shared/plugin-sites'))}`,
          `import plugin from ${JSON.stringify(file)}`,
          `export default defineNitroPlugin((nitroApp) => plugin(pluginNitroApp(nitroApp, () => cmsPluginOn(${JSON.stringify(owner)}), cmsInSite)))`,
          ``,
        ].join('\n'),
      })
      addServerPlugin(wrapper.dst)
    })
    // After the site's and tinyzoo's own, so a plugin's app plugin can use what they provide.
    // One of a plugin that not every model has runs only on pages of sites whose model has it (the
    // server's answer is in the payload: app/plugins/cms-0-site-plugins.ts).
    plan.appPlugins.forEach((app, i) => {
      if (!partial.has(app.plugin)) return addPlugin({ src: app.src, mode: app.mode }, { append: true })
      const wrapper = addTemplate({
        filename: `tinyzoo-plugin-app/${i}-${app.plugin}.mjs`,
        write: true,
        getContents: () => [
          `import { defineNuxtPlugin, useState } from '#imports'`,
          `import { applyPlugin } from '#app/nuxt'`,
          `import original from ${JSON.stringify(app.src)}`,
          `export default defineNuxtPlugin({`,
          `  name: ${JSON.stringify(`tinyzoo:plugin:${app.plugin}:${i}`)},`,
          `  async setup(nuxtApp) {`,
          `    const on = useState('cms-plugins-on')`,
          `    if (on.value && !on.value.includes(${JSON.stringify(app.plugin)})) return`,
          `    if (original.hooks) nuxtApp.hooks.addHooks(original.hooks)`,
          `    await applyPlugin(nuxtApp, original)`,
          `  },`,
          `})`,
          ``,
        ].join('\n'),
      })
      addPlugin({ src: wrapper.dst, mode: app.mode }, { append: true })
    })
    for (const path of plan.componentDirs) addComponentsDir({ path, pathPrefix: false, global: true })
    for (const path of plan.composableDirs) addImportsDir(path)
    // What the admin needs to know about plugins: the sidebar entries, the field renderers, the
    // home's widgets, the editor's panels and the texts (public runtime config: nothing secret in it).
    nuxt.options.runtimeConfig.public.cmsPlugins = {
      plugins: plan.plugins,
      navItems: plan.navItems,
      fields: plan.fields,
      dashboardWidgets: plan.dashboardWidgets,
      entityPanels: plan.entityPanels,
      messages: plan.messages,
    } as any
    // Runtime config consumed by the server.
    nuxt.options.runtimeConfig.cms = {
      // Always empty in the build: the address comes from NUXT_CMS_DATABASE_URL or DATABASE_URL
      // at runtime (useCms() reads them). Never read DATABASE_URL here: this runs at BUILD time
      // and would bake the build machine's database into the output.
      databaseUrl: '',
      migrations: { onStart: options.migrations?.onStart ?? false },
      redis: { url: options.redis?.url || '', prefix: options.redis?.prefix || '' },
      // Revisions kept per entry and language (0 = off). Env NUXT_CMS_REVISIONS_KEEP.
      revisions: { keep: options.revisions?.keep ?? 50 },
      // Audit entries older than this are deleted daily (0 = keep). Env NUXT_CMS_RETENTION_AUDIT_DAYS.
      retention: { auditDays: options.retention?.auditDays ?? 365 },
      // Empty defaults so NUXT_CMS_WEBHOOKS_URLS / NUXT_CMS_WEBHOOKS_SECRET bind at runtime.
      webhooks: {
        urls: (Array.isArray(options.webhooks?.urls) ? options.webhooks.urls.join(',') : options.webhooks?.urls) || '',
        secret: options.webhooks?.secret || '',
      },
      sitemap: { paths: sitemapPaths(options.sitemap?.paths) },
      auth: {
        mode: options.auth?.mode || 'builtin',
        trustedProxies: options.auth?.trustedProxies ?? 1,
        ipHeader: options.auth?.ipHeader || '',
        // Empty default so NUXT_CMS_AUTH_SETUP_TOKEN binds at runtime ('' = no token needed).
        setupToken: '',
        // Empty defaults so NUXT_CMS_AUTH_ACCOUNT_* bind at runtime; all three empty = no sign-in with the account.
        account: {
          issuer: options.auth?.account?.issuer || '',
          clientId: options.auth?.account?.clientId || '',
          clientSecret: options.auth?.account?.clientSecret || '',
        },
      },
      // Empty defaults so NUXT_CMS_PUBLIC_URL / NUXT_CMS_MAIL_* bind at runtime.
      publicUrl: options.publicUrl || '',
      // A text, so that NUXT_CMS_REDIRECT_HOSTS binds at runtime: host names separated by commas.
      redirectHosts: Array.isArray(options.redirectHosts) ? options.redirectHosts.join(',') : options.redirectHosts || '',
      mail: {
        transport: options.mail?.transport || 'log',
        from: options.mail?.from || '',
        smtp: {
          host: options.mail?.smtp?.host || '',
          port: options.mail?.smtp?.port ?? 587,
          secure: options.mail?.smtp?.secure ?? false,
          user: options.mail?.smtp?.user || '',
          pass: options.mail?.smtp?.pass || '',
        },
        file: { dir: options.mail?.file?.dir || '.cms-mail' },
      },
      storage: {
        driver: options.storage?.driver || 'local',
        local: {
          dir: options.storage?.local?.dir || '.cms-uploads',
          publicBase: options.storage?.local?.publicBase || '/api/cms/_media/raw',
        },
        // Empty-string defaults so NUXT_CMS_STORAGE_S3_* env vars bind at runtime.
        s3: {
          endpoint: options.storage?.s3?.endpoint || '',
          region: options.storage?.s3?.region || '',
          bucket: options.storage?.s3?.bucket || '',
          accessKeyId: options.storage?.s3?.accessKeyId || '',
          secretAccessKey: options.storage?.s3?.secretAccessKey || '',
          publicBaseUrl: options.storage?.s3?.publicBaseUrl || '',
          // '' = the default (public with a publicBaseUrl, otherwise proxy), resolved where it is used.
          delivery: options.storage?.s3?.delivery || '',
          // '' = the bucket's root (NUXT_CMS_STORAGE_S3_PREFIX).
          prefix: options.storage?.s3?.prefix || '',
        },
        maxSizeMb: options.storage?.maxSizeMb ?? 10,
        // 0 = no limit (NUXT_CMS_STORAGE_MAX_BYTES).
        maxBytes: options.storage?.maxBytes ?? 0,
        maxBytesPerUser: options.storage?.maxBytesPerUser ?? 0,
        uploadRatePerMin: options.storage?.uploadRatePerMin ?? 60,
      },
      // Empty defaults so NUXT_CMS_FORMS_* bind at runtime.
      forms: {
        notifyTo: (Array.isArray(options.forms?.notifyTo) ? options.forms.notifyTo.join(',') : options.forms?.notifyTo) || '',
        turnstileSecret: options.forms?.turnstileSecret || '',
      },
      // Empty so NUXT_CMS_STATUS_TOKEN binds at runtime; '' = /api/health/status is off.
      status: { token: options.status?.token || '' },
      // NUXT_CMS_MCP_ENABLED=false turns the MCP server (/api/mcp) and the access tokens off.
      mcp: { enabled: options.mcp === false ? false : options.mcp?.enabled !== false },
      // The page cache of a shared app (server/utils/cmsPageCache.ts). '' = on in a shared app, off for a site alone
      // (NUXT_CMS_PAGE_CACHE: false/off = off everywhere, true/on = on for a site alone too). Memory caps in MB for the
      // whole process and for one site, and how many seconds a page stays fresh (a site's row may set its own).
      pageCache: '',
      pageCacheMb: 64,
      pageCacheSiteMb: 16,
      pageCacheMaxAge: 10,
      content: {
        // Empty so NUXT_CMS_CONTENT_TOKEN can bind at runtime; '' = open API.
        token: options.content?.token || '',
        cacheControl: options.content?.cacheControl || '',
        publicUrl: options.content?.publicUrl || '',
        // '' = the default (on in development, off in production); NUXT_CMS_CONTENT_DOCS binds at runtime (as a string, like every env value).
        docs: options.content?.docs === undefined ? '' : String(options.content.docs),
      },
      ...(nuxt.options.runtimeConfig.cms as Record<string, unknown> | undefined),
    }
    // The Turnstile site key is public (it goes into the website's form).
    nuxt.options.runtimeConfig.public.cmsTurnstileSiteKey ||= options.forms?.turnstileSiteKey || ''
    // The demo admin's sign-in details are public (they are printed on the sign-in page).
    nuxt.options.runtimeConfig.public.cmsDemo ||= { email: options.demo?.email || '', password: options.demo?.password || '' }
    // Development only: the site's public/ folder, where the logo check at start looks for
    // cms.admin.logo files (server/plugins/cms-logo-check.ts). A build never carries it.
    if (nuxt.options.dev) (nuxt.options.runtimeConfig.cms as Record<string, unknown>).devPublicDir = resolve(nuxt.options.rootDir, nuxt.options.dir?.public || 'public')
    setupAiRobots(nuxt)
    setupPageCache(nuxt)
  },
})

/**
 * The page cache (server/utils/cmsPageCache.ts) works by standing in front of Nuxt's page renderer.
 * Nitro registers `options.renderer` as its `/**` handler; here it is replaced by a small module
 * that wraps the original one. A production build only: `nuxt dev` renders every request, as an
 * editor expects. The renderer's own path reaches the module as text, in a virtual module.
 */
function setupPageCache(nuxt: Nuxt): void {
  const id = '#tinyzoo/page-renderer.mjs'
  nuxt.hook('nitro:config', (nitro) => {
    if (nuxt.options.dev || !nitro.renderer || nitro.preset === 'nitro-prerender') return
    const original = nitro.renderer
    nitro.virtual = nitro.virtual || {}
    nitro.virtual[id] = () => [
      `import original from ${JSON.stringify(original)}`,
      `import { cmsPageCacheRenderer } from ${JSON.stringify(join(layerDir, 'server/utils/cmsPageCache'))}`,
      `export default cmsPageCacheRenderer(original)`,
      ``,
    ].join('\n')
    nitro.renderer = id
  })
}

/** A robots.txt route of the app's own (older starters had one), which answers instead of @nuxtjs/robots. */
function ownRobotsTxtRoute(nuxt: Nuxt): string | null {
  for (const layer of nuxt.options._layers) {
    const root = layer.config.rootDir ?? layer.cwd
    if (!root || resolve(root) === layerDir) continue
    const serverDir = layer.config.serverDir ?? join(root, 'server')
    for (const name of ['robots.txt.get.ts', 'robots.txt.ts', 'robots.txt.get.js', 'robots.txt.js']) {
      const file = join(serverDir, 'routes', name)
      if (existsSync(file)) return file
    }
  }
  return null
}

/**
 * The website's choice about AI robots, made by an administrator (Settings → Search engines
 * and AI; server/plugins/cms-ai-robots.ts writes it into robots.txt). The lists of robots are
 * @nuxtjs/robots' own, kept up to date there: every AI robot (`AiBots`), and the crawlers that
 * collect for training, which robots puts into the config as the group of
 * `blockAiBots: 'training'` (tinyzoo's default, see moduleDependencies) and does not export.
 * Off when the site has no robots module, sets `blockAiBots` itself, or answers /robots.txt itself.
 */
function setupAiRobots(nuxt: Nuxt): void {
  const off = (why: string) => {
    nuxt.options.runtimeConfig.cmsAiRobots = { on: false, why, training: [], all: [] } as any
  }
  off('no @nuxtjs/robots')
  const robots = (nuxt.options as { robots?: false | { robotsTxt?: boolean; blockAiBots?: unknown } }).robots
  if (robots === false) return
  const siteSetsIt = robots?.blockAiBots !== undefined
  // Called by @nuxtjs/robots when every module is set up; never when it is not installed.
  nuxt.hook('robots:config' as any, async (config: { groups: { userAgent?: string[]; comment?: string[]; disallow?: string[] }[] }) => {
    const at = config.groups.findIndex((g) => g.comment?.includes('Block AI Crawlers') && g.userAgent?.includes('GPTBot') && !g.userAgent.includes('ChatGPT-User'))
    const training = at >= 0 ? [...config.groups[at]!.userAgent!] : []
    // tinyzoo's default only: the site's own `blockAiBots` stays as the site wrote it.
    if (siteSetsIt) return off('the site sets robots.blockAiBots in nuxt.config')
    if (at >= 0) config.groups.splice(at, 1)
    if (robots?.robotsTxt === false) return off('the site switched robots.txt off (robots.robotsTxt: false)')
    const ownRoute = ownRobotsTxtRoute(nuxt)
    if (ownRoute) {
      console.warn(`[tinyzoo] ${ownRoute} answers /robots.txt, so the admin's choice about AI robots cannot reach it. Delete the file: tinyzoo's robots.txt keeps the admin out and lists the sitemap.`)
      return off('the site answers /robots.txt itself')
    }
    if (!training.length) return off('@nuxtjs/robots has no list of AI training crawlers')
    const { AiBots } = await import('@nuxtjs/robots/util')
    nuxt.options.runtimeConfig.cmsAiRobots = { on: true, why: '', training, all: [...AiBots] } as any
  })
}
