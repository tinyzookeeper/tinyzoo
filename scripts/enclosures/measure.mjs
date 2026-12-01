// What one running server costs: the memory of its process and how fast it answers, for one site
// or for several sites served by the same process (told apart by Host header). The method is that of
// templates/app/scripts/measure.mjs, so the numbers compare:
//   - the process's resident memory (ps) 30 s after it answers, before any request;
//   - after the warm-up: for every site, 50 rounds of its home page, up to three of its content
//     pages (from its /sitemap.xml, unless `paths` lists them), a missing address, /sitemap.xml,
//     /robots.txt and /admin/login;
//   - 60 s after the warm-up.
// Also the first answer of each site's home page after the start, and the median and 95th
// percentile of 200 home pages in a row per site.
//
//   node scripts/enclosures/measure.mjs --sites <sites.json> --pid <pid> --out <result.json>
//        [--started-at <epoch ms the server began to answer>] [--settle-ms 30000] [--after-ms 60000]
//   (--container <name> instead of --pid: the server runs as PID 1 of that Docker container; its
//    resident memory is read inside it, and the container's own memory use is recorded beside it)
//
// sites.json: [{ "name": "a", "baseUrl": "http://127.0.0.1:4601", "hostHeader": "a.example.test", "paths": ["/x", "/y"] }]
// `hostHeader` is sent as the Host header (one process, several sites); `paths` is optional.
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { Agent, request } from 'node:http'
import { dirname } from 'node:path'

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? fallback : process.argv[i + 1]
}
const sitesFile = arg('sites')
const container = arg('container')
const pid = container ? 1 : Number(arg('pid'))
const outFile = arg('out')
if (!sitesFile || !pid || !outFile) {
  console.error('usage: measure.mjs --sites <sites.json> (--pid <pid> | --container <name>) --out <result.json> [--started-at <ms>] [--settle-ms 30000] [--after-ms 60000]')
  process.exit(2)
}
const sites = JSON.parse(readFileSync(sitesFile, 'utf8'))
const settleMs = Number(arg('settle-ms', 30_000))
const afterMs = Number(arg('after-ms', 60_000))
const startedAt = Number(arg('started-at', Date.now()))

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const inContainer = (...cmd) => spawnSync('docker', ['exec', container, ...cmd], { encoding: 'utf8' }).stdout.trim()
const rssKb = () => container
  ? Number(/VmRSS:\s+(\d+)/.exec(inContainer('cat', '/proc/1/status'))?.[1]) || 0
  : Number(spawnSync('ps', ['-o', 'rss=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim()) || 0
/** The container's memory as its limit counts it (cgroup v2), in kB; null outside a container. */
const cgroupKb = () => (container ? Math.round(Number(inContainer('cat', '/sys/fs/cgroup/memory.current')) / 1024) || null : null)
const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] }
const agent = new Agent({ keepAlive: true })

// One request, the whole body read; the Host header is the site's when it has one.
function timed(site, path) {
  return new Promise((resolve) => {
    const t = performance.now()
    const url = new URL(path, site.baseUrl)
    const headers = site.hostHeader ? { host: site.hostHeader } : {}
    const req = request(url, { agent, headers }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => resolve({ ms: performance.now() - t, status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }))
      res.on('error', () => resolve({ ms: performance.now() - t, status: 0, body: '' }))
    })
    req.on('error', () => resolve({ ms: performance.now() - t, status: 0, body: '' }))
    req.end()
  })
}

// Up to three content pages from the sitemap: first, middle and last of what is not the home page or the admin.
async function contentPages(site) {
  if (site.paths?.length) return site.paths
  const res = await timed(site, '/sitemap.xml')
  const locs = [...res.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => { try { return new URL(m[1]).pathname } catch { return null } })
  const paths = [...new Set(locs.filter((p) => p && p !== '/' && !p.startsWith('/admin')))]
  if (paths.length <= 3) return paths
  return [paths[0], paths[Math.floor(paths.length / 2)], paths[paths.length - 1]]
}

const result = { started: new Date().toISOString(), node: process.version, pid, ...(container ? { container } : {}), sites: {} }
const log = (m) => console.log(`[measure] ${m}`)

const wait = startedAt + settleMs - Date.now()
if (wait > 0) await sleep(wait)
result.rssAfterStartKb = rssKb()
if (container) result.cgroupAfterStartKb = cgroupKb()
log(`rss 30 s after start: ${result.rssAfterStartKb} kB`)

for (const s of sites) {
  const first = await timed(s, '/')
  result.sites[s.name] = { firstMs: Math.round(first.ms * 10) / 10, firstStatus: first.status, homeBytes: first.body.length }
}

log('warm-up')
for (const s of sites) {
  const pages = await contentPages(s)
  result.sites[s.name].warmupPages = pages
  const paths = ['/', ...pages, '/tady-nic-neni', '/sitemap.xml', '/robots.txt', '/admin/login']
  for (let i = 0; i < 50; i++) for (const p of paths) await timed(s, p)
}
result.rssAfterWarmupKb = rssKb()
if (container) result.cgroupAfterWarmupKb = cgroupKb()
log(`rss after warm-up: ${result.rssAfterWarmupKb} kB`)
await sleep(afterMs)
result.rssSettledKb = rssKb()
if (container) result.cgroupSettledKb = cgroupKb()
log(`rss 60 s later: ${result.rssSettledKb} kB`)

for (const s of sites) {
  const ms = []
  let bad = 0
  for (let i = 0; i < 200; i++) { const r = await timed(s, '/'); ms.push(r.ms); if (r.status !== 200) bad++ }
  Object.assign(result.sites[s.name], { p50Ms: Math.round(pct(ms, 50) * 10) / 10, p95Ms: Math.round(pct(ms, 95) * 10) / 10, notOk: bad })
}

mkdirSync(dirname(outFile), { recursive: true })
writeFileSync(outFile, JSON.stringify(result, null, 2))
log(`-> ${outFile}`)
agent.destroy()
process.exit(0)
