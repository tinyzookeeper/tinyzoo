// The host list: the JSON document that says what one enclosure carries (docs/enclosures-plan.md
// 5.6). Hand-written and pure: Keeper's API, the MCP tools and the unit tests call it.
// It collects every problem it finds, not only the first.

export const HOST_LIST_FORMAT = 'tinyzoo-host'

export interface HostDesign {
  id: string
  package: string
  version?: string
}

export interface HostList {
  format: 'tinyzoo-host'
  version: 1
  id: string
  tinyzoo: string
  designs: HostDesign[]
  registries?: Record<string, string>
}

/** One problem: where (`''` the whole list, `id`, `designs[1].version`, `registries.@acme`) and what. */
export interface HostListIssue {
  path: string
  message: string
}

export type HostListResult =
  | { ok: true; list: HostList; warnings: HostListIssue[] }
  | { ok: false; errors: HostListIssue[]; warnings: HostListIssue[] }

/** Ids of enclosures and designs: lower case, digits and dashes, not ending in a dash. */
export const HOST_ID_RE = /^[a-z][a-z0-9-]{0,39}$/

const MAX_BYTES = 64 * 1024
const MAX_DESIGNS = 200
const EXACT_VERSION_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/
const RANGE_VERSION_RE = /^[\^~]\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/
const NPM_NAME_RE = /^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/
const SCOPE_RE = /^@[a-z0-9][a-z0-9._-]*$/
const SECRET_KEY_RE = /token|password|secret|auth/i
const TARBALL_RE = /\.(?:tgz|tar\.gz)$/i
const NO_SECRETS = 'Registry tokens never go in the list: they come from the environment of whoever builds.'

const TOP_KEYS = ['format', 'version', 'id', 'tinyzoo', 'designs', 'registries']
const DESIGN_KEYS = ['id', 'package', 'version']

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const validId = (v: unknown): v is string => typeof v === 'string' && HOST_ID_RE.test(v) && !v.endsWith('-')

/** How a package is fetched: from a registry (`name`, `@scope/name`), a `file:` tarball, or an http(s) tarball. */
export function packageKind(pkg: string): 'registry' | 'file' | 'url' {
  if (pkg.startsWith('file:')) return 'file'
  if (/^https?:\/\//i.test(pkg)) return 'url'
  return 'registry'
}

/** The list as the text that is stored and shown: two-space JSON and a final newline. */
export function hostListText(list: HostList): string {
  return JSON.stringify(list, null, 2) + '\n'
}

/** A string is parsed as JSON first. Collects every problem, not only the first. */
export function parseHostList(input: unknown): HostListResult {
  const errors: HostListIssue[] = []
  const warnings: HostListIssue[] = []
  const error = (path: string, message: string) => errors.push({ path, message })
  const warn = (path: string, message: string) => warnings.push({ path, message })
  const fail = () => ({ ok: false as const, errors, warnings })

  let value = input
  if (typeof input === 'string') {
    if (input.length > MAX_BYTES) {
      error('', 'The host list is larger than 64 KB.')
      return fail()
    }
    try {
      value = JSON.parse(input)
    } catch {
      error('', 'The host list is not valid JSON.')
      return fail()
    }
  }
  if (!isObject(value)) {
    error('', 'The host list must be a JSON object.')
    return fail()
  }
  const obj = value

  // Keys that look like secrets, anywhere.
  const scanKeys = (o: Record<string, unknown>, path: string) => {
    for (const key of Object.keys(o)) {
      if (SECRET_KEY_RE.test(key)) error(path ? `${path}.${key}` : key, NO_SECRETS)
    }
  }
  scanKeys(obj, '')

  if (obj.format !== HOST_LIST_FORMAT) error('format', `The format must be "${HOST_LIST_FORMAT}".`)

  if (obj.version !== 1) {
    if (typeof obj.version === 'number' && obj.version > 1) {
      error('version', `This Keeper reads version 1 host lists; this one is version ${obj.version}.`)
    } else {
      error('version', 'The version must be 1.')
    }
  }

  if (!validId(obj.id)) {
    error('id', 'The id is lower case letters, digits and dashes, starts with a letter, has at most 40 characters and does not end in a dash.')
  }

  if (typeof obj.tinyzoo !== 'string' || !EXACT_VERSION_RE.test(obj.tinyzoo)) {
    error('tinyzoo', 'tinyzoo must be an exact version such as 1.18.0, not a range.')
  }

  for (const key of Object.keys(obj)) {
    if (!TOP_KEYS.includes(key) && !SECRET_KEY_RE.test(key)) warn(key, `Keeper does not know \`${key}\`; it is kept and ignored.`)
  }

  // Designs.
  const usedScopes = new Set<string>()
  if (!Array.isArray(obj.designs)) {
    error('designs', 'designs must be a list.')
  } else if (obj.designs.length < 1 || obj.designs.length > MAX_DESIGNS) {
    error('designs', `A host list carries 1 to ${MAX_DESIGNS} designs; this one has ${obj.designs.length}.`)
  } else {
    const ids = new Map<string, number>()
    const packages = new Map<string, number>()
    obj.designs.forEach((design: unknown, i) => {
      const at = `designs[${i}]`
      if (!isObject(design)) {
        error(at, 'A design must be an object.')
        return
      }
      scanKeys(design, at)
      for (const key of Object.keys(design)) {
        if (!DESIGN_KEYS.includes(key) && !SECRET_KEY_RE.test(key)) warn(`${at}.${key}`, `Keeper does not know \`${key}\`; it is kept and ignored.`)
      }

      if (!validId(design.id)) {
        error(`${at}.id`, 'The id is lower case letters, digits and dashes, starts with a letter, has at most 40 characters and does not end in a dash.')
      } else if (ids.has(design.id)) {
        error(`${at}.id`, `The design id "${design.id}" is already used by designs[${ids.get(design.id)}].`)
      } else {
        ids.set(design.id, i)
      }

      const version = design.version
      if (version !== undefined && typeof version !== 'string') error(`${at}.version`, 'The version must be text.')

      const pkg = design.package
      if (typeof pkg !== 'string' || !pkg) {
        error(`${at}.package`, 'A design needs a package: an npm name, a file: tarball or an https tarball.')
        return
      }
      if (packages.has(pkg)) error(`${at}.package`, `The package "${pkg}" is already used by designs[${packages.get(pkg)}].`)
      else packages.set(pkg, i)

      const kind = packageKind(pkg)
      if (kind === 'registry') {
        if (pkg.length > 214 || !NPM_NAME_RE.test(pkg)) {
          error(`${at}.package`, 'That is not an npm package name (lower case, `name` or `@scope/name`, at most 214 characters).')
        } else if (pkg.startsWith('@')) {
          usedScopes.add(pkg.slice(0, pkg.indexOf('/')))
        }
        if (typeof version === 'string') {
          if (RANGE_VERSION_RE.test(version)) {
            warn(`${at}.version`, 'A range moves by itself: pin an exact version so two builds of the same list carry the same code.')
          } else if (!EXACT_VERSION_RE.test(version)) {
            error(`${at}.version`, 'The version must be exact (1.4.0) or a ^ or ~ range.')
          }
        } else if (version === undefined) {
          error(`${at}.version`, 'A package from a registry needs a version.')
        }
      } else if (kind === 'file') {
        const path = pkg.slice('file:'.length)
        if (!path || !TARBALL_RE.test(path)) error(`${at}.package`, 'A file: package must point to a .tgz or .tar.gz file.')
      } else {
        let url: URL | null = null
        try {
          url = new URL(pkg)
        } catch {
          error(`${at}.package`, 'That is not a valid address.')
        }
        if (url) {
          const local = url.protocol === 'http:' && url.hostname === 'localhost'
          if (url.protocol !== 'https:' && !local) error(`${at}.package`, 'A tarball address must be https:// (http:// only for localhost).')
          else if (url.username || url.password) error(`${at}.package`, 'A package address has no user name or password.')
          else if (!TARBALL_RE.test(url.pathname)) error(`${at}.package`, 'A tarball address must end in .tgz or .tar.gz.')
        }
      }
    })
  }

  // Registries.
  if (obj.registries !== undefined) {
    if (!isObject(obj.registries)) {
      error('registries', 'registries must be an object of @scope: address.')
    } else {
      for (const [scope, url] of Object.entries(obj.registries)) {
        const at = `registries.${scope}`
        if (SECRET_KEY_RE.test(scope)) {
          error(at, NO_SECRETS)
          continue
        }
        if (!SCOPE_RE.test(scope)) error(at, 'A registry is named by a scope such as @acme.')
        let parsed: URL | null = null
        if (typeof url === 'string') {
          try {
            parsed = new URL(url)
          } catch {
            parsed = null
          }
        }
        if (!parsed || (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')) {
          error(at, 'A registry address must be an http(s) address.')
          continue
        }
        if (parsed.username || parsed.password || parsed.search || parsed.hash) error(at, NO_SECRETS)
        else if (!(url as string).endsWith('/')) warn(at, 'A registry address should end in a slash.')
        if (SCOPE_RE.test(scope) && !usedScopes.has(scope)) warn(at, `No design uses the scope ${scope}.`)
      }
    }
  }

  if (errors.length) return fail()
  return { ok: true, list: obj as unknown as HostList, warnings }
}
