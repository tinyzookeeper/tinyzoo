// The pure parts of the enclosure hosting driver (server/hosting/enclosure.ts): a site made
// inside a shared app that is already running somewhere else (on Pushbase, in tinyzoo's
// multi-tenant mode). The cloud starts no process; it makes a database, a place for the
// uploads and a row of the site directory, and the app serves the site within a second.
// Nothing here touches a disk, a database or the network, so all of it is covered by unit specs.
import { siteUrlFor, siteUrlPattern } from './address'
import {
  assertSiteId, sharedDatabaseNameFor, sharedDatabasePrefix, sharedSiteRow, splitSiteEnv,
  type SharedSiteConfig, type SharedSiteRow, type SharedSiteState, type SiteCustomTypes,
} from './sharedHosting'
import { appOf, TEMPLATES, type TemplateDef } from './templates'

export const ENCLOSURE_DEFAULT_ID = 'templates'
export const ENCLOSURE_DEFAULT_PREFIX = 'tzh'

/** The bucket's settings, as Pushbase injects them for a storage link (the driver's runtime config `hosting.enclosure.s3`). */
export interface EnclosureS3Settings { endpoint: string; bucket: string; region: string; accessKeyId: string; secretAccessKey: string; forcePathStyle: boolean }

/** Where one site's uploads are: a prefix inside the shared bucket, or a folder of this machine. */
export type EnclosureStorage =
  | { kind: 's3'; settings: EnclosureS3Settings; prefix: string }
  | { kind: 'local'; dir: string }

/** The enclosure's id from settings, or the default: it is the app's id (`NUXT_CMS_TENANCY_TEMPLATE`) and the `template` column of the rows. */
export function enclosureId(value: unknown): string {
  const id = String(value ?? '').trim() || ENCLOSURE_DEFAULT_ID
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || id.length > 40) throw new Error(`Not a usable enclosure id: ${JSON.stringify(id)}`)
  return id
}

export const enclosureDatabasePrefix = (value: unknown): string => sharedDatabasePrefix(String(value ?? '').trim() || ENCLOSURE_DEFAULT_PREFIX)

/** A site's database and database user (one name for both): `<prefix>_<the site's id>`. */
export const enclosureDatabaseName = (siteId: string, prefix: string): string => sharedDatabaseNameFor(siteId, prefix)

/** The templates this enclosure serves: those whose app is the enclosure's own (the one app; `basic` is another). */
export const enclosureServes = (template: TemplateDef | null | undefined, enclosure: string): boolean => !!template && template.ready && appOf(template)?.id === enclosure

/** The ids of the ready templates the enclosure serves, in the gallery's order. */
export const enclosureTemplateIds = (enclosure: string): string[] => TEMPLATES.filter((t) => enclosureServes(t, enclosure)).map((t) => t.id)

/**
 * The address pattern from settings (`https://{slug}.tinyzoo.site`), or null when it is unset
 * or would not give an http(s) address with the slug in its host. (`siteUrlPattern` falls back
 * to a local default; a hosted enclosure must never answer with one by mistake.)
 */
export function enclosurePattern(value: unknown): string | null {
  const raw = String(value ?? '').trim().replace(/\/+$/, '')
  if (!raw) return null
  return siteUrlPattern(raw) === raw ? raw : null
}

/** A site's public address from the pattern: `https://pekarna.tinyzoo.site`. */
export const enclosureSiteUrl = (pattern: string, slug: string): string => siteUrlFor(pattern, slug, 0)

/** What follows the slug in the public address: `.tinyzoo.site`. */
export { siteHostSuffix as enclosureHostSuffix } from './address'

/**
 * The bucket's settings, or null when none are given. All of endpoint, bucket and the two keys
 * are needed; a bucket that is only half set is an error, not a quiet fall back to local files.
 */
export function enclosureS3(value: unknown): EnclosureS3Settings | null {
  const s = (value ?? {}) as Record<string, unknown>
  const text = (v: unknown) => String(v ?? '').trim()
  const settings = {
    endpoint: text(s.endpoint).replace(/\/+$/, ''), bucket: text(s.bucket), region: text(s.region) || 'auto',
    accessKeyId: text(s.accessKeyId), secretAccessKey: text(s.secretAccessKey), forcePathStyle: /^(1|true|yes|on)$/i.test(text(s.forcePathStyle)),
  }
  const given = [settings.endpoint, settings.bucket, settings.accessKeyId, settings.secretAccessKey].filter(Boolean).length
  if (given === 0) return null
  if (given !== 4) throw new Error('The bucket needs all of NUXT_HOSTING_ENCLOSURE_S3_ENDPOINT, _BUCKET, _ACCESS_KEY_ID and _SECRET_ACCESS_KEY')
  return settings
}

/** `s3` or `local`: what is set, else `s3` when a bucket is given and `local` when not. */
export function enclosureStorageKind(value: unknown, s3: EnclosureS3Settings | null): 's3' | 'local' {
  const kind = String(value ?? '').trim() || (s3 ? 's3' : 'local')
  if (kind !== 's3' && kind !== 'local') throw new Error(`NUXT_HOSTING_ENCLOSURE_STORAGE must be "s3" or "local", got ${JSON.stringify(kind)}`)
  if (kind === 's3' && !s3) throw new Error('NUXT_HOSTING_ENCLOSURE_STORAGE is "s3", but no bucket is set (NUXT_HOSTING_ENCLOSURE_S3_*)')
  return kind
}

/** The prefix of a site's files inside the bucket: its id and a slash (an id is never a prefix of another). */
export const enclosureS3Prefix = (siteId: string): string => `${assertSiteId(siteId)}/`

export interface EnclosureRowInput {
  siteId: string
  slug: string
  /** The site's public address (from the pattern). */
  publicUrl: string
  /** The site's own database address (its role, its password). */
  databaseUrl: string
  /** The site's environment as the cloud decided it (siteEnv). */
  env: Record<string, string>
  storage: EnclosureStorage
  state?: SharedSiteState
  movedTo?: string | null
  /** The site's plan: the largest upload (MB) and everything it may store (bytes). */
  limits?: { maxSizeMb: number; maxBytes: number }
  /** The content model the site uses (the template's id). */
  model?: string | null
  customTypes?: SiteCustomTypes | null
  /** The owner's e-mail address: the messages of the site's contact forms go there. */
  notifyTo?: string | null
}

/**
 * The row of one site in the shared app's directory. It is the shared driver's row (the same
 * order of keys, the same states) with the pilot's differences: the site is at its public
 * address only (the host name is the one of the pattern), its files are under a prefix of one
 * bucket (or in a folder of this machine), and its contact forms mail the owner.
 */
export function enclosureSiteRow(input: EnclosureRowInput): SharedSiteRow {
  const publicUrl = input.publicUrl.replace(/\/+$/, '')
  const host = new URL(publicUrl).hostname.toLowerCase()
  // The shared row builder checks the id, the environment, the state and the limits; it is asked for a local folder that is replaced below.
  const base = sharedSiteRow({
    siteId: input.siteId, slug: input.slug, port: 1, env: input.env, databaseUrl: input.databaseUrl, siteDir: '/unused',
    state: input.state, movedTo: input.movedTo, limits: input.limits, model: input.model, customTypes: input.customTypes,
  })
  const split = splitSiteEnv(input.env)
  const limits = input.limits ? { maxSizeMb: input.limits.maxSizeMb, maxBytes: input.limits.maxBytes } : {}
  const storage: SharedSiteConfig['storage'] = input.storage.kind === 's3'
    ? {
        driver: 's3',
        s3: {
          endpoint: input.storage.settings.endpoint, region: input.storage.settings.region, bucket: input.storage.settings.bucket,
          accessKeyId: input.storage.settings.accessKeyId, secretAccessKey: input.storage.settings.secretAccessKey,
          // The prefix is the site's own place in the bucket; the files are served through the site (never a public bucket).
          prefix: input.storage.prefix, delivery: 'proxy',
        },
        ...limits,
      }
    : { driver: 'local', local: { dir: input.storage.dir }, ...limits }
  const notifyTo = String(input.notifyTo ?? '').trim()
  const config: SharedSiteConfig = {
    auth: { setupToken: split.site.setupToken, ...(split.site.account ? { account: split.site.account } : {}) },
    status: { token: split.site.statusToken },
    storage,
    ...(notifyTo ? { forms: { notifyTo } } : {}),
    ...(base.config.customTypes ? { customTypes: base.config.customTypes } : {}),
  }
  return { ...base, hosts: [host], publicUrl, config }
}
