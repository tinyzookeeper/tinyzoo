import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'

// The multi-tenant database driver (packages/cms/server/db/driver.ts) and the cap on the
// connections of all sites (cmsDb.ts): every connection is asked for through `beforeConnect`,
// which answers with room for it and is told `taken()` when the pool's own counts show it.
//
// The real node-postgres pool, with clients that connect to nothing: what is tested is the
// moment the room is given back, against what the pool does when (pg-pool hands out an idle
// connection, and opens one for a caller queued behind it, a tick AFTER `connect` returned).
const clients: FakeClient[] = []

class FakeClient extends EventEmitter {
  closed = false
  /** What the pool looks at before it keeps a released client. */
  _queryable = true
  _ending = false
  constructor() { super(); clients.push(this) }
  /** What the pool destroys to end a connection whose query hangs. */
  connection = { stream: { destroyed: false, destroy() { this.destroyed = true } } }
  /** The next connections fail with this (a database that refuses), until it is cleared. */
  static refuse: Error | null = null
  /** How long the next connections take to answer (ms), until it is cleared. */
  static delay = 0
  connect(cb: (err?: Error) => void) { const refuse = FakeClient.refuse; if (FakeClient.delay) setTimeout(() => cb(refuse ?? undefined), FakeClient.delay); else setImmediate(() => cb(refuse ?? undefined)) }
  /** Closing takes a moment, as a socket's does. */
  end(cb?: () => void) { setTimeout(() => { this.closed = true; this.emit('end'); cb?.() }, 20) }
  query() { return Promise.resolve({ rows: [] }) }
}

vi.mock('pg', async (importOriginal) => {
  const real = await importOriginal<any>()
  const RealPool = real.Pool ?? real.default.Pool
  class Pool extends RealPool { constructor(options: any) { super({ ...options, Client: FakeClient }) } }
  return { ...real, Pool, default: { ...(real.default ?? real), Pool } }
})

/** The cap's two answers, as cmsDb.ts gives them: an idle connection nobody was promised, or room for a new one. */
function capModel() {
  const state = { granted: 0, reserved: 0, grants: 0, reservations: 0 }
  const room = async (pool: any) => {
    if (pool.idleCount > state.granted) {
      state.granted++; state.grants++
      return { pool, taken: () => { state.granted-- } }
    }
    state.reserved++; state.reservations++
    return { pool, taken: () => { state.reserved-- } }
  }
  return { state, room }
}

async function poolWithOneIdleConnection() {
  const { createCmsDb } = await import('../../packages/cms/server/db/driver')
  const cap = capModel()
  const db = createCmsDb('postgres://user:pw@nowhere.invalid/db', {}, { multiTenant: true, beforeConnect: cap.room })
  const pool = (db as any).$client
  const first = await pool.connect()
  first.release()
  expect([pool.totalCount, pool.idleCount, cap.state.reservations]).toEqual([1, 1, 1])
  return { pool, cap }
}

afterEach(() => { clients.length = 0; FakeClient.refuse = null; FakeClient.delay = 0 })

describe('the multi-tenant driver gives room back when the pool shows the connection', () => {
  it('one idle connection goes to one caller: the next caller, a moment later, is counted as a new connection', async () => {
    const { pool, cap } = await poolWithOneIdleConnection()
    // The first caller is answered "take the idle one". Right after that answer was acted on, and
    // before the pool has handed the idle connection out (its next tick), a second caller asks.
    const one = pool.connect()
    let two: Promise<any>
    await new Promise<void>((resolve) => queueMicrotask(() => { two = pool.connect(); resolve() }))
    const held = await Promise.all([one, two!])
    // Two connections exist now. The second one was opened by the pool: the cap must have made room for it.
    expect(pool.totalCount).toBe(2)
    expect(clients).toHaveLength(2)
    expect(cap.state.reservations, 'connections the cap made room for').toBe(2)
    expect(cap.state.grants, 'callers told to take the idle connection').toBe(1)
    expect([cap.state.granted, cap.state.reserved]).toEqual([0, 0])
    for (const c of held) c.release()
    await pool.end()
  })

  it('room for a new connection is not given back before the pool counts that connection', async () => {
    const { pool, cap } = await poolWithOneIdleConnection()
    // Two callers in the same breath: the first is given the idle connection, the second room for a new one.
    const one = pool.connect()
    const two = pool.connect()
    // What the cap adds up for this pool (its connections and the room it holds for new ones), looked
    // at microtask after microtask, as another site's caller would, until both have their connection.
    const counted: number[] = []
    for (let i = 0; i < 6; i++) { await Promise.resolve(); counted.push(pool.totalCount + cap.state.reserved) }
    const held = await Promise.all([one, two])
    counted.push(pool.totalCount + cap.state.reserved)
    // Two connections were going to exist from the moment the second caller was answered: never fewer are counted.
    expect(Math.min(...counted), `counted: ${counted.join(', ')}`).toBe(2)
    expect(pool.totalCount).toBe(2)
    expect([cap.state.granted, cap.state.reserved]).toEqual([0, 0])
    for (const c of held) c.release()
    await pool.end()
  })

  it('a pool that was ended is done when its connections are closed, not when it let go of them', async () => {
    const { pool } = await poolWithOneIdleConnection()
    const held = [await pool.connect(), await pool.connect()]
    for (const c of held) c.release()
    expect(clients).toHaveLength(2)
    await pool.end()
    // The cap counts a closed pool's connections until `end()` has finished (cmsDb.ts, `closing`).
    expect(clients.map((c) => c.closed)).toEqual([true, true])
  })
})

describe('a site whose database cannot be reached fails at once, with 503', () => {
  it('after one failed connection, the next queries fail without waiting until one caller finds it back', async () => {
    const { createCmsDb, createCmsDatabaseGate, cmsDatabaseUnavailable } = await import('../../packages/cms/server/db/driver')
    let now = 1_000
    const downs: unknown[] = []
    const gate = createCmsDatabaseGate({ downMs: 5_000, now: () => now, onDown: (err) => downs.push(err) })
    const cap = capModel()
    const db = createCmsDb('postgres://user:pw@nowhere.invalid/db', {}, { multiTenant: true, beforeConnect: cap.room, gate })
    const pool = (db as any).$client

    FakeClient.refuse = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), { code: 'ECONNREFUSED' })
    const first = await pool.connect().catch((err: any) => err)
    expect(first.statusCode).toBe(503)
    expect(cmsDatabaseUnavailable(first)).toBe(true)
    // What drizzle throws wraps it: still found along the causes.
    expect(cmsDatabaseUnavailable({ message: 'Failed query', cause: first })).toBe(true)
    expect(gate.down()).toBe(true)
    expect(downs, 'told once, when it went down').toHaveLength(1)

    // Within the window: no new connection is tried, and the cap is not asked for room.
    const tried = clients.length
    const asked = cap.state.reservations + cap.state.grants
    const again = await pool.connect().catch((err: any) => err)
    expect(again.statusCode).toBe(503)
    expect(clients.length).toBe(tried)
    expect(cap.state.reservations + cap.state.grants).toBe(asked)

    // After the window, one caller tries; another caller in the same moment still fails at once.
    now += 5_001
    FakeClient.refuse = null
    const probe = pool.connect()
    const meanwhile = await pool.connect().catch((err: any) => err)
    expect(meanwhile.statusCode).toBe(503)
    const client = await probe
    expect(gate.down()).toBe(false)
    expect(gate.failedAt()).toBe(1_000)
    client.release()
    // Up again: the next caller connects as always.
    ;(await pool.connect()).release()
    expect(downs).toHaveLength(1)
    await pool.end()
  })

  it('a database that stops answering under open connections: a caller that waited with nothing moving trips it, and the stuck connections are cut', async () => {
    vi.stubEnv('NUXT_CMS_TENANCY_CONNECT_SECONDS', '0.05')
    try {
      const { createCmsDb, createCmsDatabaseGate } = await import('../../packages/cms/server/db/driver')
      const gate = createCmsDatabaseGate({ downMs: 5_000 })
      const cap = capModel()
      const db = createCmsDb('postgres://user:pw@nowhere.invalid/db', {}, { multiTenant: true, beforeConnect: cap.room, gate })
      const pool = (db as any).$client
      // Three connections handed out whose queries never come back (the pool's maximum).
      const stuck = [await pool.connect(), await pool.connect(), await pool.connect()]
      expect(gate.down()).toBe(false)
      // The database is gone: new connections fail too.
      FakeClient.refuse = new Error('connect ETIMEDOUT')
      await new Promise((r) => setTimeout(r, 60))
      // A fourth caller waits in the pool's queue; nothing comes back in its whole connect time.
      const fourth = await pool.connect().catch((err: any) => err)
      expect(fourth.statusCode).toBe(503)
      expect(gate.down(), 'a stall counts as the database failing').toBe(true)
      expect(stuck.map((c: any) => c.connection.stream.destroyed)).toEqual([true, true, true])
      for (const c of stuck) c.release(new Error('cut'))
      await pool.end()
    }
    finally { vi.unstubAllEnvs() }
  })

  it('a busy site whose database answers: a caller that times out in the queue gets 503, and nothing is marked down or cut', async () => {
    vi.stubEnv('NUXT_CMS_TENANCY_CONNECT_SECONDS', '0.1')
    try {
      const { createCmsDb, createCmsDatabaseGate } = await import('../../packages/cms/server/db/driver')
      const gate = createCmsDatabaseGate({ downMs: 5_000 })
      const db = createCmsDb('postgres://user:pw@nowhere.invalid/db', {}, { multiTenant: true, beforeConnect: capModel().room, gate })
      const pool = (db as any).$client
      const stuck = [await pool.connect(), await pool.connect(), await pool.connect()]
      // The database answers, a little slowly: the watchdog's check is still out when the fourth caller's wait ends.
      FakeClient.delay = 40
      await new Promise((r) => setTimeout(r, 30))
      // The fourth caller waits its whole connect time in the queue while nothing moves; the database answers (the fake connects).
      const fourth = await pool.connect().catch((err: any) => err)
      expect(fourth.statusCode).toBe(503)
      expect(gate.down(), 'the database answered: not down').toBe(false)
      expect(stuck.map((c: any) => c.connection.stream.destroyed)).toEqual([false, false, false])
      // The gate is free again: the next caller is not refused by it.
      FakeClient.delay = 0
      expect(() => (gate as any).admit()).not.toThrow()
      gate.release()
      for (const c of stuck) c.release()
      await pool.end()
    }
    finally { vi.unstubAllEnvs() }
  })

  it('a database that is gone trips the gate within about the connect time of the waiting caller', async () => {
    vi.stubEnv('NUXT_CMS_TENANCY_CONNECT_SECONDS', '0.2')
    try {
      const { createCmsDb, createCmsDatabaseGate } = await import('../../packages/cms/server/db/driver')
      const gate = createCmsDatabaseGate({ downMs: 5_000 })
      const db = createCmsDb('postgres://user:pw@nowhere.invalid/db', {}, { multiTenant: true, beforeConnect: capModel().room, gate })
      const pool = (db as any).$client
      const stuck = [await pool.connect(), await pool.connect(), await pool.connect()]
      FakeClient.refuse = Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' })
      await new Promise((r) => setTimeout(r, 210))
      const started = Date.now()
      const fourth = await pool.connect().catch((err: any) => err)
      const took = Date.now() - started
      expect(fourth.statusCode).toBe(503)
      expect(took, 'one connect time, not two').toBeLessThan(400)
      expect(gate.down()).toBe(true)
      expect(stuck.map((c: any) => c.connection.stream.destroyed)).toEqual([true, true, true])
      for (const c of stuck) c.release(new Error('cut'))
      await pool.end()
    }
    finally { vi.unstubAllEnvs() }
  })

  it('the start-up migration connection is never cut, another stuck connection is', async () => {
    vi.stubEnv('NUXT_CMS_TENANCY_CONNECT_SECONDS', '0.05')
    try {
      const { createCmsDb, createCmsDatabaseGate, cmsWithoutStatementLimits } = await import('../../packages/cms/server/db/driver')
      const gate = createCmsDatabaseGate({ downMs: 5_000 })
      const db = createCmsDb('postgres://user:pw@nowhere.invalid/db', {}, { multiTenant: true, beforeConnect: capModel().room, gate })
      const pool = (db as any).$client
      let finish: () => void = () => {}
      const migration = cmsWithoutStatementLimits(db, () => new Promise<void>((resolve) => { finish = resolve }))
      await new Promise((r) => setTimeout(r, 10))
      const stuck = [await pool.connect(), await pool.connect()]
      FakeClient.refuse = new Error('connect ECONNREFUSED')
      await new Promise((r) => setTimeout(r, 60))
      const fourth = await pool.connect().catch((err: any) => err)
      expect(fourth.statusCode).toBe(503)
      expect(gate.down()).toBe(true)
      expect(stuck.map((c: any) => c.connection.stream.destroyed)).toEqual([true, true])
      expect(clients[0]!.connection.stream.destroyed, 'the migration connection').toBe(false)
      finish()
      await migration
      for (const c of stuck) c.release(new Error('cut'))
      await pool.end()
    }
    finally { vi.unstubAllEnvs() }
  })

  it('one query stuck with nothing else moving: a fresh connection checks the database, and when it cannot answer the stuck query is cut', async () => {
    vi.stubEnv('NUXT_CMS_TENANCY_CONNECT_SECONDS', '0.05')
    try {
      const { createCmsDb, createCmsDatabaseGate } = await import('../../packages/cms/server/db/driver')
      const gate = createCmsDatabaseGate({ downMs: 5_000 })
      const db = createCmsDb('postgres://user:pw@nowhere.invalid/db', {}, { multiTenant: true, beforeConnect: capModel().room, gate })
      const pool = (db as any).$client
      const stuck = await pool.connect()
      // The database is gone: the check's connection is refused.
      FakeClient.refuse = new Error('connect ECONNREFUSED')
      // Wait for the outcome rather than a fixed time: a slow CI runner may need longer than 200 ms.
      await vi.waitFor(() => {
        expect(gate.down()).toBe(true)
        expect(stuck.connection.stream.destroyed).toBe(true)
      }, { timeout: 3_000, interval: 20 })
      stuck.release(new Error('cut'))
      await pool.end()
    }
    finally { vi.unstubAllEnvs() }
  })

  it('one slow query on a database that answers is left alone', async () => {
    vi.stubEnv('NUXT_CMS_TENANCY_CONNECT_SECONDS', '0.05')
    try {
      const { createCmsDb, createCmsDatabaseGate } = await import('../../packages/cms/server/db/driver')
      const gate = createCmsDatabaseGate({ downMs: 5_000 })
      const db = createCmsDb('postgres://user:pw@nowhere.invalid/db', {}, { multiTenant: true, beforeConnect: capModel().room, gate })
      const pool = (db as any).$client
      const slow = await pool.connect()
      // Let at least one check run (they open their own connections), then look.
      await vi.waitFor(() => expect(clients.length).toBeGreaterThan(1), { timeout: 3_000, interval: 20 })
      await new Promise((r) => setTimeout(r, 200))
      expect(gate.down()).toBe(false)
      expect(slow.connection.stream.destroyed).toBe(false)
      slow.release()
      // The checks' own connections are closed again. A check may still be in flight at any given
      // moment, so wait for them to settle instead of looking at one fixed instant.
      await vi.waitFor(() => {
        expect(clients.slice(1).every((c) => c.closed || c.connection.stream.destroyed)).toBe(true)
      }, { timeout: 3_000, interval: 20 })
      await pool.end()
    }
    finally { vi.unstubAllEnvs() }
  })

  it('waiting in the queue while connections do come back is not a failure', async () => {
    vi.stubEnv('NUXT_CMS_TENANCY_CONNECT_SECONDS', '0.05')
    try {
      const { createCmsDb, createCmsDatabaseGate } = await import('../../packages/cms/server/db/driver')
      const gate = createCmsDatabaseGate({ downMs: 5_000 })
      const cap = capModel()
      const db = createCmsDb('postgres://user:pw@nowhere.invalid/db', {}, { multiTenant: true, beforeConnect: cap.room, gate })
      const pool = (db as any).$client
      const busy = [await pool.connect(), await pool.connect(), await pool.connect()]
      // One of them comes back halfway through the next caller's wait... and is taken by another caller first.
      const other = pool.connect()
      setTimeout(() => busy[0].release(), 25)
      const waited = pool.connect().catch((err: any) => err)
      const [got, late] = await Promise.all([other, waited])
      expect(late.statusCode).toBe(503)
      expect(gate.down(), 'the pool moved: busy, not down').toBe(false)
      expect(busy.slice(1).map((c: any) => c.connection.stream.destroyed)).toEqual([false, false])
      got.release(); busy[1].release(); busy[2].release()
      await pool.end()
    }
    finally { vi.unstubAllEnvs() }
  })

  it('a failed retry keeps it down for another window; a refusal of the cap says nothing about the database', async () => {
    const { createCmsDatabaseGate, CmsDatabaseUnavailableError } = await import('../../packages/cms/server/db/driver')
    let now = 0
    const gate = createCmsDatabaseGate({ downMs: 1_000, now: () => now })
    gate.admit()
    gate.settled(new Error('timeout'))
    expect(() => gate.admit()).toThrow(CmsDatabaseUnavailableError)
    now = 1_001
    gate.admit()
    expect(gate.down(), 'one caller is trying: the others need not').toBe(true)
    gate.release()
    // The window is over and nobody is trying: the next caller may (pages are not refused any more).
    expect(gate.down()).toBe(false)
    gate.admit()
    gate.settled(new Error('timeout again'))
    now = 1_500
    expect(() => gate.admit()).toThrow(CmsDatabaseUnavailableError)
    now = 2_002
    gate.admit()
    gate.settled()
    expect(gate.down()).toBe(false)
    expect(() => gate.admit()).not.toThrow()
  })

  it('a throw right after the gate let a try through gives the try back: the site is not stuck at 503', async () => {
    const { createCmsDb, createCmsDatabaseGate } = await import('../../packages/cms/server/db/driver')
    for (const where of ['beforeConnect', 'the pool\'s own connect'] as const) {
      let now = 1_000
      const gate = createCmsDatabaseGate({ downMs: 5_000, now: () => now })
      const cap = capModel()
      let boom = false
      // A function that throws before it returns anything, not a rejected promise.
      const room = ((pool: any) => {
        if (boom && where === 'beforeConnect') throw new Error('thrown at once')
        if (boom) return Promise.resolve({ pool: { cmsConnect: () => { throw new Error('thrown at once') } }, taken: () => {} })
        return cap.room(pool)
      }) as any
      const db = createCmsDb('postgres://user:pw@nowhere.invalid/db', {}, { multiTenant: true, beforeConnect: room, gate })
      const pool = (db as any).$client

      FakeClient.refuse = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), { code: 'ECONNREFUSED' })
      await pool.connect().catch(() => {})
      expect(gate.down()).toBe(true)
      FakeClient.refuse = null

      // The window is over: the next caller is let through, and what it ran into is not the database's doing.
      now += 5_001
      boom = true
      await expect(pool.connect(), where).rejects.toThrow('thrown at once')
      boom = false
      const client = await pool.connect()
      expect(gate.down(), where).toBe(false)
      client.release()
      await pool.end()
    }
  })

  it('a statement cut off by its timeout, or a server shutting down, counts as away; a wrong query does not', async () => {
    const { cmsDatabaseUnavailable } = await import('../../packages/cms/server/db/driver')
    expect(cmsDatabaseUnavailable({ cause: { code: '57014', message: 'canceling statement due to statement timeout' } })).toBe(true)
    expect(cmsDatabaseUnavailable({ cause: { code: '57P01' } })).toBe(true)
    expect(cmsDatabaseUnavailable({ cause: new Error('Connection terminated unexpectedly') })).toBe(true)
    expect(cmsDatabaseUnavailable({ cause: { code: '42P01', message: 'relation "x" does not exist' } })).toBe(false)
    expect(cmsDatabaseUnavailable(new Error('boom'))).toBe(false)
  })
})
