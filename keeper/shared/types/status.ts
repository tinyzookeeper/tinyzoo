// What a tinyzoo site answers at GET /api/health/status (tinyzoo 1.1+), copied from tinyzoo's
// own type (packages/cms/src/status.ts). The answer is versioned: within `version: 1` keys are
// only added, so Keeper keeps its own copy and ignores keys it does not know.

/**
 * What `GET /api/health/status` answers: a summary of one site for a tool that watches
 * many of them (versions, whether it is healthy, how much it is used). Only numbers,
 * dates, versions and names from the config: never content, never anyone's name or
 * email. The route is off until `cms.status.token` (NUXT_CMS_STATUS_TOKEN) is set, and
 * asks for that token.
 *
 * `format` and `version` say how to read the rest. Within `version: 1` keys are only
 * added (ignore the ones you do not know); a change that breaks readers is `version: 2`.
 */
export interface CmsStatus {
  format: 'tinyzoo-status'
  version: 1
  /** When this answer was made (ISO 8601). */
  at: string
  /** The tinyzoo version the site runs. */
  tinyzoo: string
  /** The Node.js version (`process.version`), or null on a runtime without one. */
  node: string | null
  /**
   * The instance that answered: a site with several replicas has one of these per replica. For a
   * site in a shared app (`host`), the app's process, the same for all its sites.
   */
  instance: {
    /** When it started (ISO 8601). */
    startedAt: string
    /** A random id the process makes when it starts (sites of one shared app report the same one); absent from an older tinyzoo. */
    id?: string
    /** Its memory now, and the container's limit and peak; absent before tinyzoo 1.10. */
    memory?: CmsStatusMemory
  }
  site: {
    /** `cms.publicUrl`, or null when it is not set. */
    publicUrl: string | null
    /** Where the admin is, relative to the site (`/admin`). */
    admin: string
    /** `builtin` (tinyzoo's own sign-in) or `external` (the host signs people in). */
    auth: 'builtin' | 'external'
    /** The content languages, the default first; null for a site in one language. */
    locales: string[] | null
  }
  database: {
    /** The database answered. When it did not, the counts below are empty. */
    ok: boolean
    /** Start-up migrations: `idle` (not run at start), `running`, `done` or `failed`. */
    migrations: 'idle' | 'running' | 'done' | 'failed'
    /** The database's size on disk, or null when it could not be read. */
    bytes: number | null
  }
  content: {
    /** Every collection and global of the config (plugins' included), in config order. */
    collections: CmsStatusCollection[]
    /** The last time anything was saved (ISO 8601), or null for an empty site. */
    lastEditAt: string | null
    /** Entries waiting for a translation, over all languages (0 for a site in one language). */
    untranslated: number
  }
  /** Accounts of the built-in sign-in (all 0 with `auth: 'external'`). */
  people: {
    active: number
    /** Invited, not signed in yet. */
    invited: number
    disabled: number
    /** Accounts that signed in during the last 30 days. */
    signedInLast30Days: number
    /** The last sign-in of anyone (ISO 8601), or null. */
    lastSignInAt: string | null
  }
  media: {
    files: number
    bytes: number
    /**
     * The pictures' smaller copies: how many have all of theirs, wait for them, or could not be
     * resized. Absent before tinyzoo 1.10, and before the site applied its migration.
     */
    sizes?: { done: number; waiting: number; failed: number }
  }
  webhooks: {
    /** How many publish webhook addresses are set. */
    urls: number
    /** Whether a secret signs them (in production none are sent without one). */
    signed: boolean
  }
  /**
   * Server errors this instance reported (the `cms:error` hook) in the last 24 hours, by
   * where they happened. Counted in memory: a restart starts again from 0.
   */
  errors: {
    last24h: { request: number; task: number; webhook: number }
    /** The newest of them (ISO 8601), or null. */
    lastAt: string | null
  }
  /** The site's plugins (`defineCmsPlugin`) and their versions. */
  plugins: { name: string; version: string }[]
  /** Website analytics (the `tinyzoo/analytics` plugin), when the site uses it; absent on an older tinyzoo. */
  analytics?: {
    /** The server may count visits (`NUXT_CMS_ANALYTICS_ENABLED` is not `false`). */
    enabled: boolean
    /** It counts them now (enabled, and not switched off in the admin). */
    collecting: boolean
    /** The first day with totals, or null before the first night. */
    since: string | null
    /** Where the daily totals are read with the status token (`/api/content/_analytics/rollups`). */
    rollupsPath: string
    /** Where today's visits are read live with the status token (`/api/content/_analytics/live`); absent before tinyzoo 1.6. */
    livePath?: string
  }
  /** The client's brand as the site's admin shows it (`cms.admin`); absent before tinyzoo 1.9. */
  brand?: CmsStatusBrand
  /**
   * The enclosure the site runs in and the design that draws it. Only in multi mode (a site in an
   * enclosure, docs/enclosures-plan.md); absent for a site that runs alone or on an older tinyzoo.
   */
  host?: {
    id: string
    design: string
    /** The enclosure's build the process runs, when its build named one. */
    build?: string
    /** How many sites the app serves, this one included; absent from an older tinyzoo. */
    sites?: number
  }
}

/** Memory of the instance that answered, in bytes. */
export interface CmsStatusMemory {
  /** What the process holds now (resident set size). */
  rss: number
  /** The most the container may use (cgroup `memory.max`), or null without a limit or outside a container. */
  limit: number | null
  /** The most the container has used since it started (cgroup `memory.peak`), or null when it cannot be read. */
  peak: number | null
}

/**
 * The client's name, colour and logos. Logo addresses are as the site gave them: a path on the
 * site (`/brand/mark.svg`, from the site's address) or an `https://` URL; `null` when not set.
 */
export interface CmsStatusBrand {
  /** The client's name in the admin's language (`cms.admin.name`); `tinyzoo` when not set. */
  name: string
  /** The brand colour (`#rrggbb`), or null for one of tinyzoo's own accents. */
  accent: string | null
  /** The full logo (wide, with the name). */
  full: string | null
  /** The full logo for dark backgrounds; null when the site has none of its own. */
  fullDark: string | null
  /** The square mark. */
  mark: string | null
  /** The mark for dark backgrounds; null when the site has none of its own. */
  markDark: string | null
  /** A 180 px square PNG of the mark on white (the admin's home-screen icon), relative to the site; null without a mark. */
  icon: string | null
}

export interface CmsStatusCollection {
  name: string
  /** `collection` or `global`. */
  kind: 'collection' | 'global'
  /** How many entries it holds (a global: 1 once it was saved, else 0). */
  count: number
  /** When an entry was last saved (ISO 8601), or null. */
  lastEditAt: string | null
}
