import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import pg from 'pg'
import { sql } from 'drizzle-orm'
import { runUpgrade, sqlWithParams, type MigrationSource } from 'tinyzoo'
import { testDatabaseUrl } from '../setup/database'

// In multi mode a site's pool cuts a statement after NUXT_CMS_TENANCY_STATEMENT_SECONDS (the
// server's statement_timeout, and node-postgres' own query_timeout 5 s later). The start-up
// migrations run in a transaction on that pool (server/utils/cmsMigrate.ts) and must not be cut:
// they take a connection of their own without either limit (`cmsWithoutStatementLimits`).
// Normal queries keep the limit. Runs against a throwaway database next to the suite's own.
const url = new URL(testDatabaseUrl())
const dbName = `${url.pathname.replace(/^\//, '')}_stmt_limit`
url.pathname = `/${dbName}`

const LIMIT_SECONDS = '0.5'
/** A migration that takes longer than the limit. */
const source: MigrationSource = {
  journal: { entries: [{ idx: 0, version: '7', when: 1_700_000_000_000, tag: '0000_slow', breakpoints: true }] } as any,
  readSql: async () => 'select pg_sleep(1.2);--> statement-breakpoint\ncreate table slow_done (id int);',
}

let db: any
let without: (db: any, fn: (db: any) => Promise<unknown>) => Promise<unknown>
const saved = process.env.NUXT_CMS_TENANCY_STATEMENT_SECONDS

async function admin<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const a = new URL(url); a.pathname = '/postgres'
  const c = new pg.Client({ connectionString: a.toString() })
  await c.connect()
  try { return await fn(c) }
  finally { await c.end() }
}

beforeAll(async () => {
  await admin(async (c) => {
    await c.query(`drop database if exists "${dbName}"`)
    await c.query(`create database "${dbName}"`)
  })
  process.env.NUXT_CMS_TENANCY_STATEMENT_SECONDS = LIMIT_SECONDS
  const driver = await import('../../packages/cms/server/db/driver')
  without = driver.cmsWithoutStatementLimits
  db = driver.createCmsDb(url.toString(), {}, { multiTenant: true })
})

afterAll(async () => {
  if (saved === undefined) delete process.env.NUXT_CMS_TENANCY_STATEMENT_SECONDS
  else process.env.NUXT_CMS_TENANCY_STATEMENT_SECONDS = saved
  await db?.$client.end()
  await admin((c) => c.query(`drop database if exists "${dbName}"`))
})

const migrateOn = (target: any) => runUpgrade(source, (fn) => target.transaction((tx: any) =>
  fn(async (text, params = []) => {
    const res: any = await tx.execute(sqlWithParams(text, params))
    return res.rows ?? res
  })), [])

describe('start-up migrations in multi mode', () => {
  it('a normal query on a site\'s pool is cut at the limit', async () => {
    const err: any = await db.execute(sql`select pg_sleep(1.2)`).then(() => null, (e: unknown) => e)
    expect(err).toBeTruthy()
    expect(err.cause?.code ?? err.code).toBe('57014')
  })

  it('a migration longer than the limit is cut on the pool itself (the reason for the helper)', async () => {
    const err: any = await migrateOn(db).then(() => null, (e: unknown) => e)
    expect(err).toBeTruthy()
    const { rows } = await db.$client.query(`select to_regclass('slow_done') as t`)
    expect(rows[0].t).toBeNull()
  })

  it('runs to the end without the limit, on a connection that has neither limit', async () => {
    let seen: { server?: string; client?: unknown } = {}
    const result: any = await without(db, async (unlimited) => {
      const { rows } = await unlimited.execute(sql`show statement_timeout`)
      seen = { server: rows[0].statement_timeout, client: unlimited.$client.connectionParameters.query_timeout }
      return migrateOn(unlimited)
    })
    expect(seen).toEqual({ server: '0', client: false })
    expect(result.migrations).toEqual(['0000_slow'])
    const { rows } = await db.$client.query(`select to_regclass('slow_done') as t`)
    expect(rows[0].t).toBe('slow_done')
  }, 15_000)

  it('normal queries keep the limit afterwards', async () => {
    const { rows } = await db.execute(sql`show statement_timeout`)
    expect(rows[0].statement_timeout).toBe('500ms')
    const err: any = await db.execute(sql`select pg_sleep(1.2)`).then(() => null, (e: unknown) => e)
    expect(err?.cause?.code ?? err?.code).toBe('57014')
  })

  it('a pool without limits (single mode) is used as it is', async () => {
    const driver = await import('../../packages/cms/server/db/driver')
    const single = driver.createCmsDb(url.toString(), {})
    try {
      let given: unknown
      await without(single, async (d) => { given = d })
      expect(given).toBe(single)
    }
    finally { await (single as any).$client.end() }
  })
})
