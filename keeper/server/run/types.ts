// The Run seam: what Keeper needs from whatever builds and deploys an enclosure (a Pushbase
// environment, an SSH target, a fake for tests). Pure types: nothing here talks to a service.
// Run is not live yet; it waits for the owner's decision (docs/enclosures-plan.md 6.1).
import type { HostList } from '../../shared/hostList'
import type { HostBuildResolved } from '../../shared/types/hosts'

export type RunnerBuildState = 'queued' | 'building' | 'built' | 'failed' | 'cancelled'
export type RunnerDeployState = 'queued' | 'rolling' | 'live' | 'failed' | 'superseded'

/** Where an enclosure runs on a runner: its slug, and the runner's own name for the place (a Pushbase environment id, an SSH target's name). */
export interface RunnerTarget {
  slug: string
  ref: string
}

export interface BuildRequest {
  target: RunnerTarget
  list: HostList
  /** The lockfile of the build the enclosure runs now, so only what the list changed moves. */
  lockfile?: string | null
}

export interface BuildStatus {
  ref: string
  state: RunnerBuildState
  /** The exact versions that went in; null until the build is built. */
  resolved: HostBuildResolved | null
  lockfile: string | null
  error: string | null
  startedAt: string | null
  finishedAt: string | null
  /** The last lines of its log, at most 50. */
  log: string[]
}

export interface DeployStatus {
  ref: string
  buildRef: string
  state: RunnerDeployState
  error: string | null
  startedAt: string | null
  finishedAt: string | null
}

export type RunnerErrorCode = 'not-found' | 'not-built' | 'busy' | 'refused' | 'unavailable'

/** What a runner says when it cannot do what was asked. `code` tells Keeper what to tell the person. */
export class RunnerError extends Error {
  constructor(
    readonly code: RunnerErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'RunnerError'
  }
}

export interface Runner {
  /** Which kind of runner this is ('fake', later 'pushbase', 'ssh'). */
  readonly kind: string
  /** Start a build of the list. One build at a time per target: 'busy' otherwise. */
  startBuild(req: BuildRequest): Promise<{ ref: string }>
  build(ref: string): Promise<BuildStatus>
  cancelBuild(ref: string): Promise<void>
  /** Put a built build live: the newest one, or an older one again (deploy the previous build). 'not-built' unless it is built. */
  deploy(target: RunnerTarget, buildRef: string): Promise<{ ref: string }>
  deployment(ref: string): Promise<DeployStatus>
  /** What the target serves now. */
  live(target: RunnerTarget): Promise<{ buildRef: string | null; deployRef: string | null }>
}
