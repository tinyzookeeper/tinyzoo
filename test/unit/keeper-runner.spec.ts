import { beforeEach, describe, expect, it } from 'vitest'
import type { HostList } from '../../keeper/shared/hostList'
import { FakeRunner } from '../../keeper/server/run/fake'
import { RunnerError } from '../../keeper/server/run/types'
import type { Runner, RunnerTarget } from '../../keeper/server/run/types'

// The Run seam: a contract every runner meets (run here on the in-memory FakeRunner), and the
// fake's own words. A future adapter runs `describeRunner` with its HTTP mocked.

const target: RunnerTarget = { slug: 'clients', ref: 'env-1' }
const otherTarget: RunnerTarget = { slug: 'others', ref: 'env-2' }

const list = (extra: Partial<HostList> = {}): HostList => ({
  format: 'tinyzoo-host',
  version: 1,
  id: 'clients',
  tinyzoo: '1.18.0',
  designs: [
    { id: 'alpha', package: '@acme/alpha-web', version: '^1.4.0' },
    { id: 'beta', package: 'file:../packs/beta-web-2.1.0.tgz' },
    { id: 'gamma', package: 'gamma-web', version: '2.0.1' },
  ],
  ...extra,
})

export function describeRunner(name: string, make: () => { runner: Runner; advance: () => Promise<void> }) {
  describe(`runner contract: ${name}`, () => {
    let runner: Runner
    let advance: () => Promise<void>
    beforeEach(() => ({ runner, advance } = make()))

    const buildToBuilt = async (l = list()) => {
      const { ref } = await runner.startBuild({ target, list: l })
      await advance()
      await advance()
      return ref
    }
    const code = async (promise: Promise<unknown>) => {
      try {
        await promise
      } catch (e) {
        if (e instanceof RunnerError) return e.code
        throw e
      }
      return null
    }

    it('has a kind', () => {
      expect(runner.kind).toBeTruthy()
    })

    it('builds: queued, building, built, with what was resolved and a lockfile', async () => {
      const { ref } = await runner.startBuild({ target, list: list() })
      expect((await runner.build(ref)).state).toBe('queued')
      await advance()
      expect((await runner.build(ref)).state).toBe('building')
      await advance()
      const built = await runner.build(ref)
      expect(built.state).toBe('built')
      expect(built.error).toBeNull()
      expect(built.resolved?.tinyzoo).toBe('1.18.0')
      expect(built.resolved?.designs.map((d) => d.id)).toEqual(['alpha', 'beta', 'gamma'])
      expect(built.resolved?.designs.every((d) => /^\d/.test(d.version))).toBe(true)
      expect(built.lockfile).toBeTruthy()
      expect(built.startedAt).toBeTruthy()
      expect(built.finishedAt).toBeTruthy()
      expect(built.log.length).toBeGreaterThan(0)
      expect(built.log.length).toBeLessThanOrEqual(50)
    })

    it('says why a build failed', async () => {
      const { ref } = await runner.startBuild({ target, list: list({ tinyzoo: '9.9.9' }) })
      await advance()
      await advance()
      const failed = await runner.build(ref)
      expect(failed.state).toBe('failed')
      expect(failed.error).toBeTruthy()
      expect(failed.resolved).toBeNull()
    })

    it('builds one at a time per target', async () => {
      await runner.startBuild({ target, list: list() })
      expect(await code(runner.startBuild({ target, list: list() }))).toBe('busy')
      // another target is free
      expect(await code(runner.startBuild({ target: otherTarget, list: list({ id: 'others' }) }))).toBeNull()
    })

    it('is free again once the build is done', async () => {
      await buildToBuilt()
      expect(await code(runner.startBuild({ target, list: list() }))).toBeNull()
    })

    it('cancels a build that has not finished', async () => {
      const { ref } = await runner.startBuild({ target, list: list() })
      await runner.cancelBuild(ref)
      expect((await runner.build(ref)).state).toBe('cancelled')
      await advance()
      expect((await runner.build(ref)).state).toBe('cancelled')
      expect(await code(runner.startBuild({ target, list: list() }))).toBeNull()
    })

    it('refuses to deploy a build that is not built', async () => {
      const { ref } = await runner.startBuild({ target, list: list() })
      expect(await code(runner.deploy(target, ref))).toBe('not-built')
      await runner.cancelBuild(ref)
      expect(await code(runner.deploy(target, ref))).toBe('not-built')
    })

    it('deploys a built build: queued, rolling, live', async () => {
      const buildRef = await buildToBuilt()
      expect(await runner.live(target)).toEqual({ buildRef: null, deployRef: null })
      const { ref } = await runner.deploy(target, buildRef)
      expect(await code(runner.deploy(target, buildRef))).toBe('busy')
      expect((await runner.deployment(ref)).state).toBe('queued')
      await advance()
      expect((await runner.deployment(ref)).state).toBe('rolling')
      await advance()
      const live = await runner.deployment(ref)
      expect(live).toMatchObject({ state: 'live', buildRef, error: null })
      expect(live.finishedAt).toBeTruthy()
      expect(await runner.live(target)).toEqual({ buildRef, deployRef: ref })
      expect(await runner.live(otherTarget)).toEqual({ buildRef: null, deployRef: null })
    })

    it('supersedes the previous deployment, and can deploy an older build again', async () => {
      const first = await buildToBuilt()
      const d1 = (await runner.deploy(target, first)).ref
      await advance()
      await advance()
      const second = await buildToBuilt(list({ tinyzoo: '1.18.1' }))
      const d2 = (await runner.deploy(target, second)).ref
      await advance()
      await advance()
      expect((await runner.deployment(d1)).state).toBe('superseded')
      expect((await runner.deployment(d2)).state).toBe('live')
      expect(await runner.live(target)).toEqual({ buildRef: second, deployRef: d2 })

      // back to the previous build
      const d3 = (await runner.deploy(target, first)).ref
      await advance()
      await advance()
      expect((await runner.deployment(d2)).state).toBe('superseded')
      expect(await runner.live(target)).toEqual({ buildRef: first, deployRef: d3 })
    })

    it('does not know a ref it never gave', async () => {
      expect(await code(runner.build('nope'))).toBe('not-found')
      expect(await code(runner.cancelBuild('nope'))).toBe('not-found')
      expect(await code(runner.deployment('nope'))).toBe('not-found')
      expect(await code(runner.deploy(target, 'nope'))).toBe('not-found')
    })
  })
}

describeRunner('FakeRunner', () => {
  const runner = new FakeRunner({ fail: (l) => (l.tinyzoo === '9.9.9' ? 'tinyzoo 9.9.9 does not exist' : null) })
  return { runner, advance: async () => runner.tick() }
})

describe('FakeRunner', () => {
  it('moves only when ticked, with a clock it was given', async () => {
    const runner = new FakeRunner({ now: () => new Date('2026-12-01T10:00:00.000Z') })
    const { ref } = await runner.startBuild({ target, list: list() })
    expect(ref).toBe('b1')
    expect((await runner.build(ref)).state).toBe('queued')
    runner.tick()
    runner.tick()
    const built = await runner.build(ref)
    expect(built.finishedAt).toBe('2026-12-01T10:00:00.000Z')
    expect(built.log).toContain('Installing 3 designs')
    expect(built.log).toContain('Built')
  })

  it('resolves versions: a range loses its mark, a tarball without a version is local', async () => {
    const runner = new FakeRunner()
    const { ref } = await runner.startBuild({ target, list: list() })
    runner.tick()
    runner.tick()
    const built = await runner.build(ref)
    expect(built.resolved?.designs).toEqual([
      { id: 'alpha', package: '@acme/alpha-web', version: '1.4.0' },
      { id: 'beta', package: 'file:../packs/beta-web-2.1.0.tgz', version: '0.0.0-local' },
      { id: 'gamma', package: 'gamma-web', version: '2.0.1' },
    ])
    expect(built.lockfile).toContain('@acme/alpha-web@1.4.0')
    // the same list gives the same lockfile
    const again = await runner.startBuild({ target, list: list() })
    runner.tick()
    runner.tick()
    expect((await runner.build(again.ref)).lockfile).toBe(built.lockfile)
  })

  it('gives refs b1, b2 and d1', async () => {
    const runner = new FakeRunner()
    await runner.startBuild({ target, list: list() })
    runner.tick()
    runner.tick()
    expect((await runner.startBuild({ target, list: list() })).ref).toBe('b2')
    runner.tick()
    runner.tick()
    expect((await runner.deploy(target, 'b1')).ref).toBe('d1')
  })
})
