// Checks one running enclosure (one process, many sites told apart by the Host header), as it
// runs in its container: pages, unknown hosts, the health routes, sign-in and media, per site.
//
//   node scripts/enclosures/docker-check.mjs --directory <sites.json> --base http://127.0.0.1:4710 \
//        --passwords <file: "<site id> <password>" per line> [--email admin@example.test] [--out result.json]
//
// The directory is the one the process reads (hosts, status tokens, models). Every site needs an
// active administrator with the given e-mail and its own password. Exits 1 when a check fails.
import { readFileSync, writeFileSync } from 'node:fs'
import { Agent, request } from 'node:http'

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? fallback : process.argv[i + 1]
}
const dirFile = arg('directory')
const base = arg('base', 'http://127.0.0.1:4710')
const pwFile = arg('passwords')
const email = arg('email', 'admin@example.test')
const outFile = arg('out')
if (!dirFile || !pwFile) {
  console.error('usage: docker-check.mjs --directory <sites.json> --base <url> --passwords <file> [--email <e-mail>] [--out <file>]')
  process.exit(2)
}
const sites = JSON.parse(readFileSync(dirFile, 'utf8')).sites
const passwords = Object.fromEntries(readFileSync(pwFile, 'utf8').trim().split('\n').map((l) => l.trim().split(/\s+/)))
const port = new URL(base).port
const hostOf = (site) => `${site.hosts[0]}${port ? `:${port}` : ''}`
const agent = new Agent({ keepAlive: true })

function http(path, { host, method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve) => {
    const t = performance.now()
    const req = request(new URL(path, base), { agent, method, headers: { ...(host ? { host } : {}), ...headers } }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8')
        let json
        try { json = JSON.parse(text) } catch { /* not JSON */ }
        resolve({ status: res.statusCode, headers: res.headers, text, json, ms: performance.now() - t })
      })
    })
    req.on('error', (err) => resolve({ status: 0, text: String(err), headers: {}, ms: performance.now() - t }))
    if (body) req.write(body)
    req.end()
  })
}

const results = []
let failed = 0
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail })
  if (!ok) failed++
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` (${detail})` : ''}`)
}

// A 1×1 PNG, a different colour per site, so the bytes tell whose file came back.
function png(seed) {
  const b = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
  return Buffer.concat([b, Buffer.from(`tinyzoo-docker-check:${seed}`)])
}
function multipart(file, name) {
  const boundary = `----tz${Math.random().toString(16).slice(2)}`
  const head = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: image/png\r\n\r\n`)
  const tail = Buffer.from(`\r\n--${boundary}\r\nContent-Disposition: form-data; name="library"\r\n\r\n1\r\n--${boundary}--\r\n`)
  return { body: Buffer.concat([head, file, tail]), type: `multipart/form-data; boundary=${boundary}` }
}
const cookieOf = (res) => (res.headers['set-cookie'] ?? []).map((c) => c.split(';')[0]).join('; ')

// 1. pages
for (const site of sites) {
  const host = hostOf(site)
  const home = await http('/', { host })
  const title = /<title[^>]*>([^<]*)<\/title>/i.exec(home.text)?.[1] ?? ''
  check(`${site.id}: home page`, home.status === 200 && home.text.includes('<html'), `${home.status}, "${title}"`)
  const sm = await http('/sitemap.xml', { host })
  const locs = [...sm.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname).filter((p) => p !== '/' && !p.startsWith('/admin'))
  const picked = [...new Set([locs[0], locs[Math.floor(locs.length / 2)], locs.at(-1)].filter(Boolean))]
  const pages = await Promise.all(picked.map((p) => http(p, { host })))
  check(`${site.id}: ${picked.length} content pages from its sitemap`, picked.length > 0 && pages.every((r) => r.status === 200), picked.map((p, i) => `${p} ${pages[i].status}`).join(', '))
  const admin = await http('/admin/login', { host })
  check(`${site.id}: /admin/login`, admin.status === 200, String(admin.status))
}
// The home pages differ: each host got its own site.
const titles = await Promise.all(sites.map(async (s) => /<title[^>]*>([^<]*)<\/title>/i.exec((await http('/', { host: hostOf(s) })).text)?.[1] ?? ''))
check('every host has its own home page', new Set(titles).size === sites.length, titles.join(' | '))

// 2. unknown hosts
for (const host of [`nobody.localhost:${port}`, `example.com`]) {
  const r = await http('/', { host })
  check(`unknown host ${host}: 404`, r.status === 404, `${r.status} ${r.text.slice(0, 40)}`)
}
const fwd = await http('/', { host: `nobody.localhost:${port}`, headers: { 'x-forwarded-host': hostOf(sites[0]) } })
check('X-Forwarded-Host is not trusted by default', fwd.status === 404, String(fwd.status))

// 3. health
const ipReady = await http('/api/health/ready')
check('/api/health/ready by IP: the process', ipReady.status === 200 && ipReady.json?.sites === sites.length, ipReady.text)
const ipLive = await http('/api/health/live')
check('/api/health/live by IP', ipLive.status === 200, ipLive.text)
for (const site of sites) {
  const host = hostOf(site)
  const ready = await http('/api/health/ready', { host })
  check(`${site.id}: /api/health/ready`, ready.status === 200 && ready.json?.ok === true, ready.text)
  const token = site.config?.status?.token
  const none = await http('/api/health/status', { host })
  const own = await http('/api/health/status', { host, headers: { authorization: `Bearer ${token}` } })
  const other = sites.find((s) => s !== site)
  const foreign = await http('/api/health/status', { host, headers: { authorization: `Bearer ${other.config?.status?.token}` } })
  check(`${site.id}: /api/health/status with its token`, own.status === 200 && own.json?.host?.design === site.model, `${own.status} host=${JSON.stringify(own.json?.host)} tinyzoo=${own.json?.tinyzoo?.version ?? own.json?.version ?? '?'}`)
  check(`${site.id}: /api/health/status without a token or with another site's`, none.status === 401 && foreign.status === 401, `${none.status}, ${foreign.status}`)
}

// 4. sign-in, per site
const cookies = {}
for (const site of sites) {
  const host = hostOf(site)
  const wrong = await http('/api/cms/_auth/login', { host, method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: passwords[sites.find((s) => s !== site).id] }) })
  check(`${site.id}: another site's password is refused`, wrong.status === 401, String(wrong.status))
  const res = await http('/api/cms/_auth/login', { host, method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: passwords[site.id] }) })
  cookies[site.id] = cookieOf(res)
  const setCookie = (res.headers['set-cookie'] ?? []).join(' ')
  check(`${site.id}: sign-in with its own password`, res.status === 200 && /__Host-/.test(setCookie), `${res.status} ${setCookie.split(';')[0].slice(0, 24)}…`)
  const me = await http('/api/cms/_overview', { host, headers: { cookie: cookies[site.id] } })
  check(`${site.id}: the session opens its admin API`, me.status === 200, String(me.status))
}
for (const [i, site] of sites.entries()) {
  const next = sites[(i + 1) % sites.length]
  const cross = await http('/api/cms/_overview', { host: hostOf(next), headers: { cookie: cookies[site.id] } })
  check(`${site.id}'s session on ${next.id}: refused`, cross.status === 401, String(cross.status))
}

// 5. media, per site
const uploaded = {}
for (const site of sites) {
  const host = hostOf(site)
  const { body, type } = multipart(png(site.id), `docker-check-${site.id}.png`)
  const res = await http('/api/cms/_media', { host, method: 'POST', headers: { cookie: cookies[site.id], 'content-type': type, 'content-length': String(body.length) }, body })
  const media = res.json?.media ?? res.json
  uploaded[site.id] = media
  const stored = (res.status === 200 || res.status === 201) && media?.id
  check(`${site.id}: upload`, stored, `${res.status} ${stored ? media.url : res.text.slice(0, 160)}`)
  if (!stored) continue
  const path = new URL(media.url, base).pathname
  const back = await http(path, { host })
  check(`${site.id}: its file comes back on its host`, back.status === 200 && back.text.includes(`tinyzoo-docker-check:${site.id}`), `${back.status} ${path}`)
  const next = sites[(sites.indexOf(site) + 1) % sites.length]
  const cross = await http(path, { host: hostOf(next) })
  check(`${site.id}: its file is not on ${next.id}'s host`, cross.status === 404 || !cross.text.includes(`tinyzoo-docker-check:${site.id}`), String(cross.status))
}

console.log(`\n${results.length - failed}/${results.length} checks passed`)
if (outFile) writeFileSync(outFile, `${JSON.stringify({ base, at: new Date().toISOString(), results, uploaded }, null, 2)}\n`)
process.exit(failed ? 1 : 0)
