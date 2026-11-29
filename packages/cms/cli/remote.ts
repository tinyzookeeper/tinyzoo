/**
 * The site a developer copies content from and to (`tinyzoo pull`, `tinyzoo push`), and how the
 * command line proves it may: `tinyzoo login <address>`.
 *
 *   tinyzoo login https://kurzy.example     sign in in the browser (OAuth, the site's own), once
 *   tinyzoo logout [address]                forget the sign-in (and end it on the site)
 *
 * `login` opens the site's admin in the browser, where an administrator allows "tinyzoo CLI" to
 * copy the site (the connect page). The command line listens on a port of this machine for the
 * answer (a loopback redirect, with PKCE), and keeps what it gets:
 *
 *  - the sign-in in `~/.config/tinyzoo/credentials.json` (`$XDG_CONFIG_HOME`, `%APPDATA%` on
 *    Windows), readable by its owner only, by the site's address. Never in the website's folder,
 *    which goes to git;
 *  - the site's address in `.tinyzoo/site.json` of the website's folder, so `tinyzoo pull` needs
 *    no argument. The folder `.tinyzoo/` ignores itself in git (its own `.gitignore`); it also
 *    holds the backups and what the last pull brought (cli/pull.ts).
 *
 * The access token lives an hour and is renewed with the refresh token when it runs out; the
 * refresh token lives 60 days from its last use. Revoking it on the account page (Access tokens)
 * ends it. For CI and scripts, `$TINYZOO_TOKEN` (a token made on the account page with the right
 * "Copy the site") is used instead, and nothing is read from or written to the credentials file.
 */
import { createHash, randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { parseArgs } from './transfer'

/** A stop with the words to print and an exit code: 1 needs a person, 2 the command was used wrongly. */
export class TransferStop extends Error {
  constructor(message: string, readonly code: 1 | 2 = 1) { super(message) }
}

export const SITE_FILE = '.tinyzoo/site.json'
export const CLIENT_NAME = 'tinyzoo CLI'
const TRANSFER_SCOPE = 'tinyzoo:transfer'

// ── addresses ──────────────────────────────────────────────────────────────────

/** A site's address as the command line keeps it: its origin (`https://kurzy.example`). */
export function siteOrigin(raw: string): string {
  let url: URL
  try { url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`) }
  catch { throw new TransferStop(`"${raw}" is not a web address (e.g. https://kurzy.example).`, 2) }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new TransferStop(`"${raw}" is not a web address (e.g. https://kurzy.example).`, 2)
  return url.origin
}

/** Is this the machine itself: `localhost`, `*.localhost`, 127.0.0.1, ::1? */
export function isLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  return h === 'localhost' || h.endsWith('.localhost') || h === '127.0.0.1' || h === '::1'
}

/** A token must not travel in clear text: http only to this machine. */
function assertSafeOrigin(origin: string): void {
  const url = new URL(origin)
  if (url.protocol === 'http:' && !isLoopbackHost(url.hostname)) {
    throw new TransferStop(`${origin} is plain http: the sign-in would travel unencrypted. Use the site's https address.`, 2)
  }
}

/** The site remembered for this folder by `tinyzoo login`, or null. */
export function rememberedSite(cwd: string): string | null {
  const path = join(cwd, SITE_FILE)
  if (!existsSync(path)) return null
  try {
    const url = JSON.parse(readFileSync(path, 'utf8'))?.url
    return typeof url === 'string' && url ? siteOrigin(url) : null
  }
  catch { return null }
}

/** Make `.tinyzoo/` (ignored by git through its own `.gitignore`) and return its path. */
export function projectFolder(cwd: string): string {
  const dir = join(cwd, '.tinyzoo')
  mkdirSync(dir, { recursive: true })
  const ignore = join(dir, '.gitignore')
  if (!existsSync(ignore)) writeFileSync(ignore, '# Backups, sign-in address and what the last pull brought: not for git.\n*\n')
  return dir
}

export function rememberSite(cwd: string, origin: string): void {
  projectFolder(cwd)
  writeFileSync(join(cwd, SITE_FILE), JSON.stringify({ url: origin }, null, 2) + '\n')
}

/** The site to talk to: `--url`, else `$TINYZOO_URL`, else the one `tinyzoo login` remembered here. */
export function resolveSite(cwd: string, env: Record<string, string | undefined>, flag?: string): string {
  const raw = flag ?? env.TINYZOO_URL ?? rememberedSite(cwd)
  if (!raw) throw new TransferStop('Which site? Sign in first with `tinyzoo login https://your-site.example`, or pass --url.', 2)
  const origin = siteOrigin(raw)
  assertSafeOrigin(origin)
  return origin
}

// ── the credentials file ───────────────────────────────────────────────────────

export interface SavedLogin {
  accessToken: string
  refreshToken: string
  /** When the access token runs out (ms since the epoch). */
  expiresAt: number
  clientId: string
  tokenEndpoint: string
  revocationEndpoint?: string
  /** Who allowed it, as the site said. */
  by?: string
}

export function credentialsPath(env: Record<string, string | undefined> = process.env): string {
  if (env.TINYZOO_CREDENTIALS) return env.TINYZOO_CREDENTIALS
  const base = process.platform === 'win32' && env.APPDATA ? env.APPDATA : env.XDG_CONFIG_HOME || join(homedir(), '.config')
  return join(base, 'tinyzoo', 'credentials.json')
}

function readCredentials(env: Record<string, string | undefined>): Record<string, SavedLogin> {
  const path = credentialsPath(env)
  if (!existsSync(path)) return {}
  try {
    const data = JSON.parse(readFileSync(path, 'utf8'))
    return data && typeof data === 'object' && data.sites && typeof data.sites === 'object' ? data.sites : {}
  }
  catch { return {} }
}

function writeCredentials(env: Record<string, string | undefined>, sites: Record<string, SavedLogin>): void {
  const path = credentialsPath(env)
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  writeFileSync(path, JSON.stringify({ sites }, null, 2) + '\n', { mode: 0o600 })
  try { chmodSync(path, 0o600) }
  catch { /* a file system without modes */ }
}

export function savedLogin(env: Record<string, string | undefined>, origin: string): SavedLogin | null {
  return readCredentials(env)[origin] ?? null
}

export function saveLogin(env: Record<string, string | undefined>, origin: string, login: SavedLogin | null): void {
  const sites = readCredentials(env)
  if (login) sites[origin] = login
  else delete sites[origin]
  writeCredentials(env, sites)
}

// ── the site over HTTP ─────────────────────────────────────────────────────────

/** A site's transfer routes, called with a bearer token (renewed when it runs out). */
export class TransferSite {
  private token: string | null = null

  constructor(
    readonly origin: string,
    private readonly env: Record<string, string | undefined>,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  /** Where the token comes from, for the messages. */
  get via(): 'env' | 'login' { return this.env.TINYZOO_TOKEN ? 'env' : 'login' }

  private async bearer(force = false): Promise<string> {
    if (this.env.TINYZOO_TOKEN) return this.env.TINYZOO_TOKEN
    if (this.token && !force) return this.token
    const saved = savedLogin(this.env, this.origin)
    if (!saved) throw new TransferStop(`Not signed in to ${this.origin}. Run \`tinyzoo login ${this.origin}\` (or set $TINYZOO_TOKEN).`)
    if (!force && saved.expiresAt - 60_000 > Date.now()) return (this.token = saved.accessToken)
    const renewed = await refreshLogin(saved, this.fetcher).catch((err) => {
      if (err instanceof TransferStop) throw err
      throw new TransferStop(`The sign-in to ${this.origin} could not be renewed (${err?.message ?? err}). Run \`tinyzoo login ${this.origin}\` again.`)
    })
    saveLogin(this.env, this.origin, renewed)
    return (this.token = renewed.accessToken)
  }

  /** One request; a 401 with a saved sign-in renews the token once and tries again. */
  async request(method: string, path: string, init: { body?: BodyInit; headers?: Record<string, string>; timeoutMs?: number } = {}): Promise<Response> {
    const send = async (token: string) => {
      try {
        return await this.fetcher(this.origin + path, {
          method,
          body: init.body,
          headers: { accept: 'application/json', ...init.headers, authorization: `Bearer ${token}` },
          // A redirect is not followed: the token must not travel to another address.
          redirect: 'manual',
          signal: AbortSignal.timeout(init.timeoutMs ?? 10 * 60_000),
          // Node needs this for a streamed body.
          ...(init.body && typeof (init.body as any).pipe === 'function' ? { duplex: 'half' } : {}),
        } as RequestInit)
      }
      catch (err: any) {
        const cause = err?.cause
        const reason = cause?.code ?? cause?.message ?? err?.message ?? String(err)
        throw new TransferStop(`The site at ${this.origin} does not answer (${reason}).`)
      }
    }
    let res = await send(await this.bearer())
    if (res.status === 401 && this.via === 'login') res = await send(await this.bearer(true))
    if (res.status >= 300 && res.status < 400) {
      throw new TransferStop(`The site at ${this.origin} sends the request on to ${res.headers.get('location') ?? 'another address'}. Use that address.`)
    }
    return res
  }

  /** A JSON answer, or a stop that says why the site refused. */
  async json<T = any>(method: string, path: string, init: Parameters<TransferSite['request']>[2] = {}): Promise<T> {
    const res = await this.request(method, path, init)
    if (!res.ok) throw await refusalOf(res, this.origin, this.via)
    return (await res.json()) as T
  }
}

/** What a refusal of the site says, as a stop. */
export async function refusalOf(res: Response, origin: string, via: 'env' | 'login'): Promise<TransferStop> {
  const text = await res.text().catch(() => '')
  let body: any = null
  try { body = text ? JSON.parse(text) : null }
  catch { /* not JSON */ }
  const message = String(body?.data?.message ?? body?.statusMessage ?? body?.message ?? (text.slice(0, 200) || `the site answered ${res.status}`))
  if (res.status === 401) {
    return new TransferStop(via === 'env'
      ? `${origin} does not take this token ($TINYZOO_TOKEN): ${message}`
      : `${origin} no longer takes this sign-in (${message}). Run \`tinyzoo login ${origin}\` again.`)
  }
  if (res.status === 404 && !body?.data?.code) {
    return new TransferStop(`${origin} does not know tinyzoo pull and push (it answered 404). It needs tinyzoo 1.17 or newer: upgrade the site and deploy it first.`)
  }
  return new TransferStop(`${origin}: ${message}`)
}

// ── OAuth ──────────────────────────────────────────────────────────────────────

interface Endpoints { authorize: string; token: string; register: string; revoke?: string }

async function discover(origin: string, fetcher: typeof fetch): Promise<Endpoints> {
  const fallback: Endpoints = {
    authorize: `${origin}/api/mcp/oauth/authorize`, token: `${origin}/api/mcp/oauth/token`,
    register: `${origin}/api/mcp/oauth/register`, revoke: `${origin}/api/mcp/oauth/revoke`,
  }
  try {
    const res = await fetcher(`${origin}/.well-known/oauth-authorization-server`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(20_000) })
    if (res.status === 404) throw new TransferStop(`${origin} does not offer a sign-in for programs (its MCP server is off, or it signs people in elsewhere). Make an access token with the right "Copy the site" on the account page and set $TINYZOO_TOKEN instead.`)
    if (!res.ok) return fallback
    const m = await res.json() as any
    return {
      authorize: m.authorization_endpoint ?? fallback.authorize,
      token: m.token_endpoint ?? fallback.token,
      register: m.registration_endpoint ?? fallback.register,
      revoke: m.revocation_endpoint ?? fallback.revoke,
    }
  }
  catch (err: any) {
    if (err instanceof TransferStop) throw err
    throw new TransferStop(`The site at ${origin} does not answer (${err?.cause?.code ?? err?.message ?? err}).`)
  }
}

async function tokenRequest(endpoint: string, params: Record<string, string>, fetcher: typeof fetch): Promise<any> {
  const res = await fetcher(endpoint, {
    method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(params), signal: AbortSignal.timeout(30_000),
  })
  const body = await res.json().catch(() => null) as any
  if (!res.ok || !body?.access_token) throw new Error(body?.error_description ?? body?.error ?? `the site answered ${res.status}`)
  return body
}

async function refreshLogin(saved: SavedLogin, fetcher: typeof fetch): Promise<SavedLogin> {
  const t = await tokenRequest(saved.tokenEndpoint, { grant_type: 'refresh_token', refresh_token: saved.refreshToken, client_id: saved.clientId }, fetcher)
  return { ...saved, accessToken: t.access_token, refreshToken: t.refresh_token ?? saved.refreshToken, expiresAt: Date.now() + Number(t.expires_in ?? 3600) * 1000 }
}

/** Open an address in the person's browser (best effort: the address is printed too). */
function openBrowser(url: string): void {
  const [cmd, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]]
  try {
    const child = spawn(cmd as string, args as string[], { stdio: 'ignore', detached: true })
    child.on('error', () => {})
    child.unref()
  }
  catch { /* printed below */ }
}

const page = (title: string, body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<style>:root{color-scheme:light dark}body{margin:0;min-height:100dvh;display:grid;place-items:center;padding:2rem;font:15px/1.6 ui-sans-serif,system-ui,sans-serif;background:#F9F5EF;color:#131313}@media (prefers-color-scheme:dark){body{background:#18191C;color:#F9F5EF}}main{max-width:30rem}h1{font-size:1.25rem;margin:0 0 .75rem}p{margin:0;opacity:.8}</style>
</head><body><main><h1>${title}</h1><p>${body}</p></main></body></html>`

export interface LoginIo {
  cwd: string
  env: Record<string, string | undefined>
  log: (line: string) => void
  fetch?: typeof fetch
  /** Opens the browser (tests answer the redirect themselves). */
  open?: (url: string) => void
  /** How long to wait for the person (default 10 minutes). */
  timeoutMs?: number
}

/** `tinyzoo login <address>`: sign in in the browser, keep the sign-in, remember the site for this folder. */
export async function login(argv: string[], io: LoginIo): Promise<void> {
  const args = parseArgs(argv, ['url'], ['no-browser'])
  const raw = args.positional[0] ?? args.values.url ?? io.env.TINYZOO_URL ?? rememberedSite(io.cwd)
  if (!raw || args.positional.length > 1) throw new TransferStop('usage: tinyzoo login <https://your-site.example>', 2)
  const origin = siteOrigin(raw)
  assertSafeOrigin(origin)
  const fetcher = io.fetch ?? fetch
  const endpoints = await discover(origin, fetcher)

  // The answer comes back to this machine, on a port the system picks.
  const verifier = randomBytes(48).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  const state = randomBytes(24).toString('base64url')
  let settle!: (v: { code: string } | { error: string }) => void
  const answered = new Promise<{ code: string } | { error: string }>((r) => { settle = r })
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (url.pathname !== '/callback') { res.writeHead(404).end(); return }
    const error = url.searchParams.get('error')
    const code = url.searchParams.get('code')
    if (url.searchParams.get('state') !== state) {
      res.writeHead(400, { 'content-type': 'text/html; charset=utf-8' }).end(page('This answer is not for this sign-in', 'Run tinyzoo login again.'))
      return
    }
    if (error || !code) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page('Not signed in', 'The request was declined. You can close this window.'))
      settle({ error: url.searchParams.get('error_description') ?? error ?? 'no code' })
      return
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page('Signed in', 'tinyzoo can copy this site now. You can close this window and go back to the terminal.'))
    settle({ code })
  })
  await new Promise<void>((resolveListen, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', () => resolveListen()) })
  const port = (server.address() as any).port as number
  const redirectUri = `http://127.0.0.1:${port}/callback`

  try {
    const reg = await fetcher(endpoints.register, {
      method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ client_name: CLIENT_NAME, redirect_uris: [redirectUri] }), signal: AbortSignal.timeout(30_000),
    })
    const client = await reg.json().catch(() => null) as any
    if (!reg.ok || !client?.client_id) throw new TransferStop(`${origin} did not register the command line (${client?.error_description ?? reg.status}).`)

    const authorize = new URL(endpoints.authorize)
    for (const [k, v] of Object.entries({ response_type: 'code', client_id: client.client_id, redirect_uri: redirectUri, scope: TRANSFER_SCOPE, state, code_challenge: challenge, code_challenge_method: 'S256' })) {
      authorize.searchParams.set(k, v)
    }
    io.log(`Opening ${origin} in your browser: allow "${CLIENT_NAME}" to copy the site there (an administrator's account).`)
    io.log(`If no browser opens, go to:\n  ${authorize.toString()}`)
    if (!args.flags.has('no-browser')) (io.open ?? openBrowser)(authorize.toString())

    const timeoutMs = io.timeoutMs ?? 10 * 60_000
    let timer: NodeJS.Timeout | undefined
    const answer = await Promise.race([
      answered,
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new TransferStop('Nobody answered in the browser within 10 minutes. Run tinyzoo login again.')), timeoutMs) }),
    ]).finally(() => clearTimeout(timer))
    if ('error' in answer) throw new TransferStop(`Not signed in: ${answer.error}.`)

    let tokens: any
    try {
      tokens = await tokenRequest(endpoints.token, { grant_type: 'authorization_code', code: answer.code, client_id: client.client_id, redirect_uri: redirectUri, code_verifier: verifier }, fetcher)
    }
    catch (err: any) { throw new TransferStop(`${origin} did not give a token: ${err?.message ?? err}.`) }
    if (!String(tokens.scope ?? '').split(' ').includes(TRANSFER_SCOPE)) {
      throw new TransferStop(`${origin} signed you in without the right to copy the site. Allow it with an administrator's account.`)
    }
    const saved: SavedLogin = {
      accessToken: tokens.access_token, refreshToken: tokens.refresh_token, expiresAt: Date.now() + Number(tokens.expires_in ?? 3600) * 1000,
      clientId: client.client_id, tokenEndpoint: endpoints.token, revocationEndpoint: endpoints.revoke,
    }
    // Who it is, as the site sees it (and that the site has the routes).
    const site = new TransferSite(origin, { ...io.env, TINYZOO_TOKEN: saved.accessToken }, fetcher)
    const info = await site.json<{ tinyzoo: string; by: { name: string; email: string } }>('GET', '/api/cms/_transfer')
    saved.by = info.by.email
    saveLogin(io.env, origin, saved)
    rememberSite(io.cwd, origin)
    io.log(`✓ Signed in to ${origin} as ${info.by.name} (tinyzoo ${info.tinyzoo}). \`tinyzoo pull\` copies its content here now.`)
    io.log(`  The sign-in is kept in ${credentialsPath(io.env)}; revoke it any time on the site's account page (Access tokens).`)
  }
  finally {
    server.close()
  }
}

/** `tinyzoo logout [address]`: end the sign-in on the site and forget it here. */
export async function logout(argv: string[], io: LoginIo): Promise<void> {
  const args = parseArgs(argv, ['url'], [])
  const raw = args.positional[0] ?? args.values.url ?? rememberedSite(io.cwd)
  if (!raw) throw new TransferStop('usage: tinyzoo logout [https://your-site.example]', 2)
  const origin = siteOrigin(raw)
  const saved = savedLogin(io.env, origin)
  if (!saved) { io.log(`Not signed in to ${origin}.`); return }
  if (saved.revocationEndpoint) {
    await (io.fetch ?? fetch)(saved.revocationEndpoint, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: saved.refreshToken }), signal: AbortSignal.timeout(20_000),
    }).catch(() => {})
  }
  saveLogin(io.env, origin, null)
  io.log(`✓ Signed out of ${origin}.`)
}
