import { createReadStream } from 'node:fs'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { hostname, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { eq, sql } from 'tinyzoo'
import type { CmsRegistry } from 'tinyzoo'
// The same code as `tinyzoo export` / `import` (the archive format is in cli/transfer.ts).
import { exportContent } from '../../cli/export'
import { importContent, ImportRefused, type ImportReport } from '../../cli/import'
import { refuseCustomTypes, type TransferStorage } from '../../cli/transfer'
import { cleanS3Prefix } from '../../shared/storage-delivery'

/**
 * Copying a site's content between environments (`tinyzoo pull` and `tinyzoo push`, cli/pull.ts),
 * through the site itself: no database address or storage key ever leaves the server, so it works
 * on any host.
 *
 *   GET  /api/cms/_transfer/archive          the content as an archive of `tinyzoo export`, without
 *                                            the files (?only=a,b for some content only)
 *   GET  /api/cms/_transfer/media/:id        one media file, as stored
 *   PUT  /api/cms/_transfer/media/:id        push: one file, before the archive (an empty site only)
 *   POST /api/cms/_transfer/archive          push: the archive, into a site that has no content yet
 *
 * Who: a person's access token with the right `transfer` (made by hand, or by `tinyzoo login` over
 * OAuth) whose person is an administrator now, or an administrator signed in. The archive carries
 * what `tinyzoo export` carries by default: entries, globals, links, the media library's rows and
 * the site settings, never accounts, sessions, the audit log, saved versions or form submissions.
 *
 * Push only fills a site that has no content: a site where people already work is never replaced
 * from somebody's computer.
 */

/** The person allowed to copy the site: a token with `transfer` of an administrator, or an administrator signed in. */
export async function requireTransferCaller(event: any): Promise<{ user: CmsUser; token: boolean }> {
  const header = String(getHeader(event, 'authorization') ?? '').trim()
  if (/^Bearer\s/i.test(header)) {
    // Tokens exist with the built-in sign-in and the MCP server on (requireTokenOwner).
    if (cmsAuthMode() !== 'builtin' || !cmsMcpEnabled()) throw createError({ statusCode: 401, statusMessage: 'Access tokens are not used on this site' })
    const user = await requireTokenUser(event)
    if (user.token?.rights.transfer !== true) {
      throw transferRefusal(403, 'token-cannot-transfer', 'This access token cannot copy the site. Sign in with `tinyzoo login`, or make a token with the right "Copy the site" (admin, your account, Access tokens)')
    }
    // The person's own role, not narrowed by the token (a token's role never manages).
    if (!roleOf({ role: user.role })?.manage) throw transferRefusal(403, 'not-admin', 'Only an administrator can copy the site')
    event.context.cmsUser = user
    return { user, token: true }
  }
  return { user: requireCmsAdmin(event), token: false }
}

/** A refusal with a code the command line can tell apart: `{ code, message }` in its data. */
export function transferRefusal(statusCode: number, code: string, message: string) {
  return createError({ statusCode, statusMessage: message, data: { code, message } })
}

/**
 * What identifies the place this site's files live in, the way `tinyzoo export` describes it
 * (`TransferStorage.identity`): a pull into the same storage then warns, as an import does. Null
 * when it cannot be told (a site of a shared server).
 */
export function cmsStorageIdentity(): string | null {
  if (cmsIsMultiTenant()) return null
  const cfg = (cmsSettings().storage ?? {}) as { driver?: string; local?: { dir?: string }; s3?: { endpoint?: string; bucket?: string; prefix?: string } }
  const driver = cfg.driver || 'local'
  if (driver === 'local') return `local:${hostname()}:${resolve(process.cwd(), cfg.local?.dir || '.cms-uploads')}`
  const s3 = cfg.s3 ?? {}
  if (!s3.endpoint || !s3.bucket) return null
  const prefix = cleanS3Prefix(s3.prefix ?? '')
  return `s3:${s3.endpoint.replace(/\/$/, '').toLowerCase()}/${s3.bucket}${prefix ? '/' + prefix : ''}`
}

/** The site's storage as the import writes to it. */
function siteTransferStorage(): TransferStorage {
  const s = useCmsStorage()
  return {
    describe: 'this site\'s storage',
    identity: cmsStorageIdentity() ?? 'unknown',
    async get(key) { return (await s.get(key))?.body ?? null },
    async put(key, body, contentType) { await s.put(key, body, contentType) },
    async size(key) {
      const r = await s.read(key)
      if (!r) return null
      await r.body?.cancel().catch(() => {})
      return r.contentLength ?? null
    },
    url: (key) => s.url(key),
  }
}

/** `?only=a,b` as names this site has (an unknown one is refused). */
export function transferOnly(event: any, reg: CmsRegistry): string[] | null {
  const raw = getQuery(event).only
  const text = Array.isArray(raw) ? raw.join(',') : typeof raw === 'string' ? raw : ''
  const names = text.split(',').map((s) => s.trim()).filter(Boolean)
  if (!names.length) return null
  const unknown = names.filter((n) => !reg.byName.has(n))
  if (unknown.length) throw transferRefusal(422, 'unknown-content', `This site has no content called ${unknown.join(', ')}`)
  return names
}

/** Errors of the export and import as answers: a refusal with its words, everything else as it is. */
function asRefusal(err: any): never {
  if (err instanceof ImportRefused) throw transferRefusal(err.code === 'not-empty' ? 409 : 422, err.code, err.message)
  const message = String(err?.message ?? err)
  if (/content types of its own/.test(message)) throw transferRefusal(409, 'custom-types', message)
  throw err
}

/**
 * The site's content as an archive file in a folder of its own (removed by `done`). Read in one
 * consistent snapshot, without the files: those are fetched one by one.
 */
export async function exportForTransfer(only: string[] | null): Promise<{ file: string; bytes: number; done: () => Promise<void> }> {
  const { db, reg } = useCms()
  const dir = await mkdtemp(join(tmpdir(), 'tinyzoo-pull-'))
  const file = join(dir, 'content.tar.gz')
  try {
    await exportContent({ reg, db: db as any, file, only, media: false, storageIdentity: cmsStorageIdentity() })
  }
  catch (err) {
    await rm(dir, { recursive: true, force: true })
    asRefusal(err)
  }
  return { file, bytes: (await stat(file)).size, done: () => rm(dir, { recursive: true, force: true }) }
}

export const archiveStream = (file: string) => createReadStream(file)

/**
 * Has this site no content yet? No entries, no globals saved, nothing in the media library:
 * what a push needs. Form submissions count too (a site that has had visitors is in use).
 */
export async function siteHasNoContent(): Promise<{ empty: boolean; found: string[] }> {
  const { db, reg } = useCms()
  const found: string[] = []
  for (const e of reg.entities) {
    const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(e.table)
    if (Number(row?.n ?? 0) > 0) found.push(`${e.name} (${row!.n})`)
  }
  const [media] = await db.select({ n: sql<number>`count(*)::int` }).from(reg.cmsMedia)
  if (Number(media?.n ?? 0) > 0) found.push(`media (${media!.n})`)
  return { empty: found.length === 0, found }
}

/** Refuse a push into a site that has content, or content types of its own. */
export async function requireEmptySite(): Promise<void> {
  // A site with content types of its own takes no push: refused before the first file is stored.
  try { await refuseCustomTypes(useCms().db as any, 'import') }
  catch (err) { asRefusal(err) }
  const { empty, found } = await siteHasNoContent()
  if (!empty) {
    throw transferRefusal(409, 'not-empty', `This site already has content (${found.join(', ')}). tinyzoo push only fills a site that has none: people may already be working in this one.`)
  }
}

/** A storage key as a push may write it: what tinyzoo makes at upload (`2026/01/<uuid>.png`), nothing else. */
export function pushableKey(key: string): boolean {
  return /^\d{4}\/\d{2}\/[0-9a-f-]{36}(\.[a-z0-9]{1,10})?$/i.test(key)
}

/** Put one pushed file into the site's storage (an empty site only). */
export async function putPushedFile(key: string, body: Buffer, contentType: string): Promise<void> {
  if (!pushableKey(key)) throw transferRefusal(422, 'bad-key', `"${key}" is not a storage key tinyzoo makes`)
  await requireEmptySite()
  await useCmsStorage().put(key, body, contentType)
}

/** Import a pushed archive into this site, which must have no content (checked again inside the import). */
export async function importPushed(file: string, event: any): Promise<ImportReport> {
  await requireEmptySite()
  const { db, reg } = useCms()
  let report: ImportReport
  try {
    report = await importContent({
      reg, db: db as any, storage: siteTransferStorage(), file, mode: 'strict',
      rebuildSearch: (d, r) => rebuildSearchIndex(d, r),
    })
  }
  catch (err) { asRefusal(err) }
  // What this instance derived from the content it had (none): redirects, the sitemap, the admin's name.
  for (const name of Object.keys(report.entries)) applyChangeLocally({ entity: name })
  resetAdminName()
  await audit(event, 'content.push', { meta: { entries: Object.values(report.entries).reduce((n, x) => n + x.rows, 0), media: report.media.rows } })
  return report
}

/** One media row by id, for the file route. */
export async function transferMediaRow(id: string): Promise<{ key: string; mime: string; size: number } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const { db, reg } = useCms()
  const [row] = await db.select({ key: reg.cmsMedia.key, mime: reg.cmsMedia.mime, size: reg.cmsMedia.size }).from(reg.cmsMedia).where(eq(reg.cmsMedia.id, id)).limit(1)
  return row ?? null
}

