import type pg from 'pg'
import { directoryKey } from '../../shared/directorySecret'
import { assertEnclosureId, enclosureBuildDir, enclosureDirectoryKey, type EnclosureStore, type StoredSite } from '../../shared/enclosures'
import { sharedDatabasePrefix, sharedReaderRole, sharedReaderUrl } from '../../shared/sharedHosting'
import { ensureReader } from './directory'

// The enclosures' rows in the cloud's table `tenant_sites` (what is written: shared/enclosures.ts).
// One writer per enclosure at a time (the same advisory lock the shared driver takes for an
// app's rows), and every write sets `updated_at` to the wall clock: that is how the enclosure's
// process notices (packages/cms/server/utils/cmsSite.ts, readRemoteDirectory).

interface EnclosureConfig { buildsDir: string; directoryKey: string; databasePrefix: string }

export function enclosureConfig(): EnclosureConfig {
  const hosting = (useRuntimeConfig().hosting ?? {}) as Record<string, any>
  return {
    buildsDir: String(hosting.enclosures?.builds ?? ''),
    directoryKey: directoryKey(hosting.shared?.directoryKey),
    databasePrefix: sharedDatabasePrefix(hosting.shared?.databasePrefix),
  }
}

export const buildDirOf = (enclosure: string): string => enclosureBuildDir(enclosureConfig().buildsDir, enclosure)

type Query = { query: (text: string, values?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }> }

const readAll = async (client: Query): Promise<StoredSite[]> =>
  (await client.query('select id, template as app, row from tenant_sites order by id')).rows
    .filter((r) => r.row && typeof r.row === 'object')
    .map((r) => ({ id: r.id, app: r.app, row: r.row }))

/** Where the rows are kept: a pool, and the check an enclosure's id passes (the pilot's driver keeps its table on a server of its own, and its enclosure is the one app). */
export interface EnclosureStoreSource { pool: () => Pick<pg.Pool, 'query' | 'connect'>; assertId?: (enclosure: string) => string }

export function enclosureStore(source: EnclosureStoreSource = { pool: usePool }): EnclosureStore {
  const assertId = source.assertId ?? assertEnclosureId
  return {
    all: () => readAll(source.pool()),
    async turn(enclosure, fn) {
      assertId(enclosure)
      const client = await source.pool().connect()
      try {
        await client.query('begin')
        await client.query('select pg_advisory_xact_lock(hashtext($1))', [`tinyzoo-cloud:directory:${enclosure}`])
        const out = await fn(await readAll(client), {
          async put(id, row) {
            // The update applies only to a row of this enclosure: an id another app holds is never taken over.
            const res = await client.query(
              `insert into tenant_sites (id, template, row, updated_at) values ($1, $2, $3, clock_timestamp())
               on conflict (id) do update set row = excluded.row, updated_at = clock_timestamp() where tenant_sites.template = excluded.template`,
              [id, enclosure, JSON.stringify(row)],
            )
            if (res.rowCount !== 1) throw new Error(`the id "${id}" is another app's in the site directory`)
          },
          async remove(id) {
            await client.query('delete from tenant_sites where template = $1 and id = $2', [enclosure, id])
          },
        })
        await client.query('commit')
        return out
      }
      catch (err) {
        await client.query('rollback').catch(() => {})
        throw err
      }
      finally {
        client.release()
      }
    },
  }
}

/**
 * What the enclosure's process needs to read its directory: the address of a role that may read
 * `tenant_sites` and nothing else, the enclosure's id, and the key its rows are encrypted with.
 * The role is made the first time; asked again, its password is changed only with `rotate`
 * (a process that runs keeps its open connection; give it the new address before its next start).
 */
export async function enclosureReader(enclosure: string, opts: { rotate?: boolean } = {}): Promise<{ env: Record<string, string>; made: boolean } | { refused: string }> {
  const c = enclosureConfig()
  if (c.directoryKey.length < 32) return { refused: 'the site directory in Postgres needs a key: set NUXT_HOSTING_SHARED_DIRECTORY_KEY (32 or more characters)' }
  const role = sharedReaderRole(assertEnclosureId(enclosure), c.databasePrefix)
  const pool = usePool()
  const exists = !!(await pool.query('select 1 from pg_roles where rolname = $1', [role])).rowCount
  if (exists && !opts.rotate) return { refused: `the enclosure has its reader (${role}) already: pass rotate to give it a new password` }
  const { password } = await ensureReader(role, undefined)
  const { rows: [db] } = await pool.query<{ name: string }>('select current_database() as name')
  return {
    made: !exists,
    env: {
      NUXT_CMS_TENANCY_DATABASE_URL: sharedReaderUrl(databaseUrl(), db!.name, role, password),
      NUXT_CMS_TENANCY_TEMPLATE: enclosure,
      NUXT_CMS_TENANCY_KEY: enclosureDirectoryKey(c.directoryKey, enclosure),
    },
  }
}
