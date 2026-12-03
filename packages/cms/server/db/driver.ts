import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'

/** What the cap answers a caller that asked for room: the pool to take the connection from, and `taken()` to call once it was asked for. */
export interface CmsConnectionRoom { pool: Pool; taken: () => void }

/**
 * A site's database cannot be reached just now (multi-tenant mode): it refused, timed out, or
 * failed a moment ago. Answered 503 with Retry-After (server/plugins/cms-0-site.ts), never 500:
 * the site is fine, its database is away. drizzle wraps it (DrizzleQueryError): look for it
 * along the `cause` chain (`cmsDatabaseUnavailable`).
 */
export class CmsDatabaseUnavailableError extends Error {
  readonly statusCode = 503
  readonly cmsDatabaseUnavailable = true
  constructor(message = 'The database cannot be reached just now', cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause })
    this.name = 'CmsDatabaseUnavailableError'
  }
}

/**
 * Postgres errors that say the database is away or too slow, not that a query was wrong: a
 * statement cut off by the statement timeout (57014), the server shutting down or starting
 * (57P01–57P03), too many connections (53300).
 */
const AWAY_CODES = new Set(['57014', '57P01', '57P02', '57P03', '53300'])

/** Is `err`, or anything along its `cause` chain, a database that cannot be reached (or answer in time)? */
export function cmsDatabaseUnavailable(err: unknown): boolean {
  for (let e: any = err, depth = 0; e && typeof e === 'object' && depth < 8; e = e.cause, depth++) {
    if (e.cmsDatabaseUnavailable === true) return true
    if (typeof e.code === 'string' && AWAY_CODES.has(e.code)) return true
    if (/^(Connection terminated( unexpectedly| due to connection timeout)|Query read timeout)/.test(String(e.message ?? ''))) return true
  }
  return false
}

/**
 * The state of one site's database as its connections found it (multi-tenant mode). After a
 * connection failed, the database counts as down for `downMs`: every query in that time fails at
 * once instead of waiting for its own timeout, so a page that asks five queries waits for one.
 * Then one caller is let through to try again (the others still fail at once until it knows):
 * when it connects the database is up again.
 */
export interface CmsDatabaseGate {
  /** Throws CmsDatabaseUnavailableError while the database counts as down. Call before connecting; then `settled` once. */
  admit(): void
  /** The connection attempt let through by `admit` worked (no error) or failed. */
  settled(err?: unknown): void
  /** The attempt let through by `admit` ended without saying anything about the database (the cap refused room, the pool's queue was full). */
  release(): void
  /** Does the database count as down right now (a page need not try)? */
  down(): boolean
  /** When a connection last failed (ms since the epoch; 0 = never). */
  failedAt(): number
}

/** A gate for one site's database. `onDown` is told when it goes from up to down (for one log line). */
export function createCmsDatabaseGate(opts: { downMs?: number; onDown?: (err: unknown) => void; now?: () => number } = {}): CmsDatabaseGate {
  const downMs = opts.downMs ?? 5_000
  const now = opts.now ?? Date.now
  let downUntil = 0
  let lastFailure = 0
  let lastError: unknown
  let trying = false
  return {
    admit() {
      if (!downUntil) return
      if (now() < downUntil || trying) throw new CmsDatabaseUnavailableError(undefined, lastError)
      trying = true
    },
    settled(err) {
      trying = false
      if (err === undefined) { downUntil = 0; return }
      const wasUp = !downUntil
      lastFailure = now()
      lastError = err
      downUntil = lastFailure + downMs
      if (wasUp) opts.onDown?.(err)
    },
    release() { trying = false },
    down: () => !!downUntil && (now() < downUntil || trying),
    failedAt: () => lastFailure,
  }
}

/** Seconds from the environment, or the default; 0 turns the limit off. */
function seconds(name: string, fallback: number): number {
  const raw = typeof process !== 'undefined' ? process.env?.[name] : undefined
  const n = raw === undefined || raw === '' ? Number.NaN : Number(raw)
  return Number.isFinite(n) && n >= 0 ? n : fallback
}

/**
 * Run `fn` with a database over ONE connection of `db`'s pool that has no statement time limit:
 * neither the server's (`statement_timeout`) nor node-postgres' own (`query_timeout`). For the
 * start-up migrations of a site in multi mode, whose pool cuts a statement after
 * NUXT_CMS_TENANCY_STATEMENT_SECONDS (a long migration, or waiting for another replica's lock,
 * must not be cut half way). Normal requests keep the limit: the connection is closed afterwards
 * instead of going back to the pool, so the lifted limit never reaches one.
 *
 * The database given to `fn` carries no schema: raw SQL (`execute`) and transactions only. A pool
 * without limits (single mode) is used as it is.
 */
export async function cmsWithoutStatementLimits<T>(db: any, fn: (db: any) => Promise<T>): Promise<T> {
  const pool = db?.$client
  const options = pool?.options
  if (!pool || typeof pool.connect !== 'function' || !(options?.statement_timeout || options?.query_timeout)) return fn(db)
  // Through the pool's own `connect`: the process's cap and the site's gate count it as any query's connection.
  const client = await pool.connect()
  // The stall check (createCmsDb) never cuts it: a long migration is slow on purpose.
  client.cmsUncut = true
  try {
    if (client.connectionParameters) client.connectionParameters.query_timeout = false
    await client.query('set statement_timeout = 0')
    return await fn(drizzle(client))
  }
  finally {
    // Closed, not returned: a pooled connection must come back with the limit it left with.
    client.release(true)
  }
}

// The database driver: a node-postgres connection pool.
export function createCmsDb(url: string, schema: Record<string, unknown>, opts: { multiTenant?: boolean; beforeConnect?: (pool: Pool) => Promise<CmsConnectionRoom>; gate?: CmsDatabaseGate } = {}) {
  // A request waiting for a free connection gives up after 10 s instead of hanging.
  if (!opts.multiTenant) return drizzle(new Pool({ connectionString: url, connectionTimeoutMillis: 10_000 }), { schema })
  // One of many pools in this process: few connections each, closed after 10 s of quiet (so
  // only sites in use hold any), and an idle connection that breaks is logged instead of
  // being an unhandled error for every site.
  // One site's database that hangs must not keep its visitors waiting: a connection gets 3 s
  // (NUXT_CMS_TENANCY_CONNECT_SECONDS) and a statement 30 s (NUXT_CMS_TENANCY_STATEMENT_SECONDS;
  // 0 = no limit; the client gives up 5 s after the server should have, for a database that does
  // not answer at all), and keep-alive notices a database that went away under an open connection.
  const connectMs = Math.round(seconds('NUXT_CMS_TENANCY_CONNECT_SECONDS', 3) * 1000) || 10_000
  const statementMs = Math.round(seconds('NUXT_CMS_TENANCY_STATEMENT_SECONDS', 30) * 1000)
  const pool = new Pool({
    connectionString: url,
    connectionTimeoutMillis: connectMs,
    max: 3,
    idleTimeoutMillis: 10_000,
    keepAlive: true,
    ...(statementMs > 0 ? { statement_timeout: statementMs, query_timeout: statementMs + 5_000 } : {}),
  })
  pool.on('error', (err) => console.error('[cms] a database connection of one site failed while idle:', err?.message ?? err))
  // A database that stops answering under connections already open: nothing fails to connect,
  // the queries just never come back. The pool notices it as a stall: a caller waited its whole
  // connect time in the pool's queue while no connection came back and none was made.
  let progressAt = Date.now()
  pool.on('connect', () => { progressAt = Date.now() })
  pool.on('acquire', (client: any) => { client.cmsBusySince = Date.now() })
  pool.on('release', (_err: unknown, client: any) => { client.cmsBusySince = 0; progressAt = Date.now() })
  const stalled = () => Date.now() - progressAt >= connectMs
  /** End the connections that have been busy for the whole stall: their queries fail now (503) instead of at their timeout. */
  const cutStuck = () => {
    const now = Date.now()
    for (const client of [...((pool as any)._clients ?? [])]) {
      if (client.cmsBusySince && !client.cmsUncut && now - client.cmsBusySince >= connectMs) client.connection?.stream?.destroy?.()
    }
  }
  // Is the database there? A fresh connection asks `select 1` within the connect time. When it
  // cannot, the database counts as down and the stuck queries are cut (503 now, not at their
  // timeout); when it answers, the pool is only busy. One check at a time: a caller that asks
  // while one is out gets the same answer (the error, or undefined when the database answered).
  let probing: Promise<unknown | undefined> | null = null
  const probe = (): Promise<unknown | undefined> => {
    if (probing) return probing
    const ClientOf = (pool as any).Client
    const check = new ClientOf({ ...(pool as any).options, connectionTimeoutMillis: connectMs, query_timeout: connectMs })
    check.on?.('error', () => {})
    const run = new Promise<void>((resolve, reject) => check.connect((err: unknown) => (err ? reject(err) : resolve())))
      .then(() => check.query('select 1'))
      .then(() => {
        progressAt = Date.now()
        Promise.resolve(check.end?.()).catch(() => {})
        return undefined
      }, (err: unknown) => {
        check.connection?.stream?.destroy?.()
        opts.gate?.settled(err)
        cutStuck()
        return err ?? new Error('The database did not answer')
      })
      .finally(() => { probing = null })
    probing = run
    return run
  }
  // A query busy for the connect time while nothing else moves may be slow, or its database may
  // be gone. At most one check per connect time, only while something is stuck.
  let checkedAt = 0
  const watchdog = opts.gate
    ? setInterval(() => {
      const now = Date.now()
      if (probing || now - checkedAt < connectMs || now - progressAt < connectMs) return
      const busy = ((pool as any)._clients ?? []).some((c: any) => c.cmsBusySince && now - c.cmsBusySince >= connectMs)
      if (!busy) return
      checkedAt = now
      probe().finally(() => { checkedAt = Date.now() })
    }, Math.min(1_000, connectMs))
    : null
  ;(watchdog as any)?.unref?.()
  if (opts.beforeConnect) {
    // Every query and every transaction takes its connection through `connect` (pool.query
    // does too): the one place to wait for room under the process's cap (cmsDb.ts). The cap
    // may answer with another pool: this one was closed to make room, and the site has a new one.
    const connect = pool.connect.bind(pool) as () => Promise<any>
    ;(pool as any).cmsConnect = connect
    ;(pool as any).connect = (cb?: (err: unknown, client?: any, done?: (release?: any) => void) => void) => {
      // The room is given back once the pool's own counts show this caller. A NEW connection is
      // counted before `connect` returns. An IDLE one is handed out on the pool's next tick, and
      // so is the new connection of a caller that was queued behind an idle one: until that tick
      // the pool still shows the idle connection as free and the new one not at all. Giving the
      // room back before it let the cap promise the same idle connection to the next caller (the
      // pool then opened a connection nobody had made room for) and lend the same room twice.
      // `nextTick` runs after the pool's own, which `connect` queued first.
      const gate = opts.gate
      const client = Promise.resolve().then(() => {
        // A database that just failed: fail at once (503), without asking the cap for room.
        gate?.admit()
        // From here the gate waits to be told what the try found: a throw before `settled` or
        // `release` would keep the site at 503 until a restart, so every way out gives it back.
        try { return opts.beforeConnect!(pool).catch((err) => { gate?.release(); throw err }) }
        catch (err) { gate?.release(); throw err }
      }).then((room) => {
        let connecting: Promise<any>
        try { connecting = ((room.pool as any).cmsConnect as () => Promise<any>)() }
        catch (err) { gate?.release(); throw err }
        finally { process.nextTick(room.taken) }
        if (!gate) return connecting
        return connecting.then((c) => { gate.settled(); return c }, async (err) => {
          // Waiting in the pool's own queue behind busy connections is not the database failing,
          // unless nothing moved in the pool all that time (a stall, above) and a fresh connection
          // cannot reach the database either. Anything else (refused, timed out, a broken
          // handshake, a refused login) is: 503 either way.
          const queued = /timeout exceeded when trying to connect/i.test(String((err as Error)?.message ?? ''))
          if (!queued) gate.settled(err)
          else if (!stalled()) gate.release()
          else {
            // The probe settles the gate and cuts the stuck connections itself when the database does not answer.
            try { await probe() }
            catch { /* a probe that threw says nothing */ }
            finally { gate.release() }
          }
          throw new CmsDatabaseUnavailableError(undefined, err)
        })
      })
      if (!cb) return client
      client.then((c) => cb(undefined, c, c.release), (err) => cb(err, undefined, () => {}))
    }
    // `end()` of node-postgres' pool resolves when the pool has let go of its connections,
    // which is before their sockets are closed. The cap counts the connections of a pool it
    // closed until `end()` has finished, and a site that is unloaded is gone when its pool
    // says so: `end()` waits for the connections themselves (a few seconds at most).
    const open = new Set<any>()
    pool.on('connect', (client: any) => {
      open.add(client)
      client.once('end', () => open.delete(client))
    })
    const end = pool.end.bind(pool) as () => Promise<void>
    ;(pool as any).end = (cb?: (err?: unknown) => void) => {
      if (watchdog) clearInterval(watchdog)
      const ended = end().then(() => new Promise<void>((resolve) => {
        if (!open.size) return resolve()
        const timer = setTimeout(resolve, 5_000)
        timer.unref?.()
        for (const client of open) client.once('end', () => { if (!open.size) { clearTimeout(timer); resolve() } })
      }))
      if (!cb) return ended
      ended.then(() => cb(), cb)
    }
  }
  return drizzle(pool, { schema })
}
