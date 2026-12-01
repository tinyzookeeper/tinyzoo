import type { HostList } from '../hostList'
import type { LogoRef } from '../logo'
import type { PlacementProblem } from '../placement'
import type { SiteState } from './keeper'
import type { MemoryGlance } from '../restarts'

// Enclosures ("hosts" in code): one running app that carries several designs, each drawing one or
// more sites (docs/enclosures-plan.md). What the Map shows and the MCP tools read.

export type { HostList, PlacementProblem }

/** A build of an enclosure, as Keeper knows it: from the runner, or recorded by whoever built it. */
export type HostBuildState = 'queued' | 'building' | 'built' | 'failed' | 'cancelled'

/** What a build actually put in: the exact versions resolved from the list. */
export interface HostBuildResolved {
  tinyzoo: string
  designs: { id: string; package: string; version: string }[]
}

export interface HostBuild {
  id: string
  /** 1, 2, 3, … per enclosure. */
  number: number
  state: HostBuildState
  error: string | null
  /** The tinyzoo version it carries: resolved, else the list's. */
  tinyzoo: string
  resolved: HostBuildResolved | null
  startedAt: string | null
  finishedAt: string | null
  /** Who started or recorded it (a name), or null when unknown. */
  by: string | null
  /** recorded: told to Keeper (CI, a laptop); runner: started by Keeper on a runner (Run, later). */
  source: 'recorded' | 'runner'
  /** The build the enclosure serves now. */
  live: boolean
  /** When it last went live. */
  deployedAt: string | null
}

/** A site in an enclosure, and how Keeper knows it is there. */
export interface PlacedSite {
  /** Keeper's site, or null for an address on the enclosure's list that Keeper does not watch. */
  siteId: string | null
  /** The site's name; null for one not watched, or one this person does not see. */
  name: string | null
  url: string | null
  /** The host name (example.com). Empty for a site this person does not see. */
  address: string
  /** The design that draws it: the site's own word, else the list's. */
  design: string | null
  /** status: the site says so itself (its status's `host`); list: the enclosure's list of addresses. */
  by: ('status' | 'list')[]
  /** The row on the enclosure's list of addresses, when there is one (to remove it). */
  placementId: string | null
  /** The enclosure the site itself names, when it names one. */
  reportedHost: string | null
  problems: PlacementProblem[]
  state: SiteState | null
  /** The site's tinyzoo version. */
  version: string | null
  workspace: { slug: string; name: string } | null
  team: { slug: string; name: string } | null
  logo: LogoRef | null
}

/** One design of an enclosure's list, with the version live and how many sites it draws. */
export interface HostDesignLine {
  id: string
  package: string
  /** The list's version (a registry package), or null (a tarball, a file). */
  version: string | null
  /** The version in the live build, when it differs or the list has none; null without a live build. */
  liveVersion: string | null
  /** Sites it draws (that this person sees, and the ones they do not). */
  sites: number
}

export type HostActionKind = 'create' | 'rename' | 'list' | 'place' | 'unplace' | 'record-build' | 'mark-live' | 'delete'

/** One line of an enclosure's action log: who did what, and when. */
export interface HostAction {
  id: string
  at: string
  /** The person's name (or e-mail), or null for one since removed. */
  who: string | null
  via: 'session' | 'token'
  action: HostActionKind
  /** What changed, in a few keys (no secrets ever). */
  detail: Record<string, unknown>
  outcome: 'ok' | 'refused' | 'failed'
}

export interface HostSummary {
  id: string
  /** The list's `id`: what sites name in their status, and the directory's `template`. Never changes. */
  slug: string
  name: string
  notes: string
  workspace: { id: string; slug: string; name: string }
  /** The list's tinyzoo version. */
  tinyzoo: string
  /** The live build's, when it differs from the list's. */
  liveTinyzoo: string | null
  designs: HostDesignLine[]
  sites: { total: number; up: number; down: number; hidden: number }
  /**
   * The running app as its sites report it (each site's status says which enclosure it runs in):
   * its memory (the fullest reading of its sites), when it last started and how many sites it serves.
   * Null before any site of it reported.
   */
  app: { memory: MemoryGlance | null; startedAt: string | null; sites: number | null } | null
  /** Placements with a problem, plus a list that differs from the live build. */
  problems: number
  liveBuild: HostBuild | null
  lastBuild: HostBuild | null
  updatedAt: string
  /** May change it: an owner or admin of its workspace. */
  canManage: boolean
}

export interface HostDetail extends HostSummary {
  list: HostList
  listUpdatedAt: string | null
  listUpdatedBy: string | null
  placed: PlacedSite[]
  /** The newest first, at most 20. */
  builds: HostBuild[]
  /** The newest first, at most 30. */
  actions: HostAction[]
}

/** A site this person sees that is in no enclosure Keeper knows: it runs alone. */
export interface AloneSite {
  id: string
  name: string
  url: string
  state: SiteState
  workspace: { slug: string; name: string }
  team: { slug: string; name: string }
  /** It names an enclosure Keeper does not know. */
  reportedHost: string | null
}

/** GET /api/hosts: the Map of one workspace, or of every workspace one works in. */
export interface MapResponse {
  hosts: HostSummary[]
  alone: AloneSite[]
  /** The newest tinyzoo release, to mark an enclosure behind it. */
  latest: string | null
}
