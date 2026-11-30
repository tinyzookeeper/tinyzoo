// A runner that lives in memory, for tests and local tries. Nothing moves by itself: `tick()`
// advances every job one step. It never builds or deploys anything for real.
import type { HostList } from '../../shared/hostList'
import { RunnerError } from './types'
import type { BuildRequest, BuildStatus, DeployStatus, Runner, RunnerTarget } from './types'

export interface FakeRunnerOptions {
  /** The clock (default: the real one). */
  now?: () => Date
  /** Return a message to make the build of this list fail at the building step. */
  fail?: (list: HostList) => string | null
}

interface BuildJob extends BuildStatus {
  slug: string
  list: HostList
}

interface DeployJob extends DeployStatus {
  slug: string
}

const bare = (version: string) => version.replace(/^[\^~]/, '')

export class FakeRunner implements Runner {
  readonly kind = 'fake'
  private readonly now: () => Date
  private readonly failWith: (list: HostList) => string | null
  private readonly builds = new Map<string, BuildJob>()
  private readonly deploys = new Map<string, DeployJob>()
  private readonly liveBy = new Map<string, { buildRef: string; deployRef: string }>()
  private buildCount = 0
  private deployCount = 0

  constructor(options: FakeRunnerOptions = {}) {
    this.now = options.now ?? (() => new Date())
    this.failWith = options.fail ?? (() => null)
  }

  private stamp() {
    return this.now().toISOString()
  }

  async startBuild(req: BuildRequest) {
    for (const job of this.builds.values()) {
      if (job.slug === req.target.slug && (job.state === 'queued' || job.state === 'building')) {
        throw new RunnerError('busy', `A build of ${req.target.slug} is already running.`)
      }
    }
    const ref = `b${++this.buildCount}`
    this.builds.set(ref, {
      ref,
      slug: req.target.slug,
      list: req.list,
      state: 'queued',
      resolved: null,
      lockfile: null,
      error: null,
      startedAt: null,
      finishedAt: null,
      log: ['Queued'],
    })
    return { ref }
  }

  async build(ref: string): Promise<BuildStatus> {
    const job = this.buildJob(ref)
    return { ref: job.ref, state: job.state, resolved: job.resolved, lockfile: job.lockfile, error: job.error, startedAt: job.startedAt, finishedAt: job.finishedAt, log: job.log.slice(-50) }
  }

  async cancelBuild(ref: string) {
    const job = this.buildJob(ref)
    if (job.state !== 'queued' && job.state !== 'building') return
    job.state = 'cancelled'
    job.finishedAt = this.stamp()
    job.log.push('Cancelled')
  }

  async deploy(target: RunnerTarget, buildRef: string) {
    const build = this.buildJob(buildRef)
    if (build.slug !== target.slug) throw new RunnerError('refused', `Build ${buildRef} belongs to ${build.slug}, not ${target.slug}.`)
    if (build.state !== 'built') throw new RunnerError('not-built', `Build ${buildRef} is ${build.state}, not built.`)
    for (const job of this.deploys.values()) {
      if (job.slug === target.slug && (job.state === 'queued' || job.state === 'rolling')) {
        throw new RunnerError('busy', `A deployment of ${target.slug} is already running.`)
      }
    }
    const ref = `d${++this.deployCount}`
    this.deploys.set(ref, { ref, slug: target.slug, buildRef, state: 'queued', error: null, startedAt: null, finishedAt: null })
    return { ref }
  }

  async deployment(ref: string): Promise<DeployStatus> {
    const job = this.deploys.get(ref)
    if (!job) throw new RunnerError('not-found', `No deployment ${ref}.`)
    return { ref: job.ref, buildRef: job.buildRef, state: job.state, error: job.error, startedAt: job.startedAt, finishedAt: job.finishedAt }
  }

  async live(target: RunnerTarget) {
    const live = this.liveBy.get(target.slug)
    return { buildRef: live?.buildRef ?? null, deployRef: live?.deployRef ?? null }
  }

  /** Advance every job one step. */
  tick() {
    for (const job of this.builds.values()) {
      if (job.state === 'queued') {
        job.state = 'building'
        job.startedAt = this.stamp()
        job.log.push(`Installing ${job.list.designs.length} designs`)
      } else if (job.state === 'building') {
        const message = this.failWith(job.list)
        job.finishedAt = this.stamp()
        if (message !== null) {
          job.state = 'failed'
          job.error = message
          job.log.push(message)
        } else {
          job.state = 'built'
          job.resolved = this.resolve(job.list)
          job.lockfile = this.lockfile(job.resolved)
          job.log.push('Built')
        }
      }
    }
    for (const job of this.deploys.values()) {
      if (job.state === 'queued') {
        job.state = 'rolling'
        job.startedAt = this.stamp()
      } else if (job.state === 'rolling') {
        job.state = 'live'
        job.finishedAt = this.stamp()
        const before = this.liveBy.get(job.slug)
        if (before) {
          const previous = this.deploys.get(before.deployRef)
          if (previous) previous.state = 'superseded'
        }
        this.liveBy.set(job.slug, { buildRef: job.buildRef, deployRef: job.ref })
      }
    }
  }

  private buildJob(ref: string): BuildJob {
    const job = this.builds.get(ref)
    if (!job) throw new RunnerError('not-found', `No build ${ref}.`)
    return job
  }

  private resolve(list: HostList) {
    return {
      tinyzoo: list.tinyzoo,
      designs: list.designs.map((d) => ({ id: d.id, package: d.package, version: d.version ? bare(d.version) : '0.0.0-local' })),
    }
  }

  private lockfile(resolved: { tinyzoo: string; designs: { package: string; version: string }[] }) {
    return ['tinyzoo@' + resolved.tinyzoo, ...resolved.designs.map((d) => `${d.package}@${d.version}`)].join('\n') + '\n'
  }
}
