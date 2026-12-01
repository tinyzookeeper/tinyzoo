// What one site's trouble does to the other sites of the same process (an enclosure).
//
//   node scripts/enclosures/blast-radius.mjs --directory <sites.json> --base http://127.0.0.1:4710 \
//        --victim <site id> [--victim-path /] [--concurrency 20] [--seconds 20] [--label text] [--out result.json]
//
// Two phases of `--seconds` each. In both, every other site's home page is asked in a loop (one
// request at a time per site). In the second, the victim's `--victim-path` is asked by
// `--concurrency` loops at once. Reported per phase: the others' median and 95th percentile and
// how many of their answers were not 200; the victim's answers by status and their times.
import { readFileSync, writeFileSync } from 'node:fs'
import { Agent, request } from 'node:http'

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? fallback : process.argv[i + 1]
}
const sites = JSON.parse(readFileSync(arg('directory'), 'utf8')).sites
const base = arg('base', 'http://127.0.0.1:4710')
const victimId = arg('victim')
const victimPath = arg('victim-path', '/')
const concurrency = Number(arg('concurrency', 20))
const seconds = Number(arg('seconds', 20))
const port = new URL(base).port
const hostOf = (s) => `${s.hosts[0]}${port ? `:${port}` : ''}`
const victim = sites.find((s) => s.id === victimId)
if (!victim) { console.error('usage: blast-radius.mjs --directory <sites.json> --victim <site id> [...]'); process.exit(2) }
const others = sites.filter((s) => s !== victim)
const agent = new Agent({ keepAlive: true, maxSockets: 256 })

function get(host, path, timeoutMs = 30_000) {
  return new Promise((resolve) => {
    const t = performance.now()
    const req = request(new URL(path, base), { agent, headers: { host } }, (res) => {
      res.resume()
      res.on('end', () => resolve({ status: res.statusCode, ms: performance.now() - t }))
    })
    req.setTimeout(timeoutMs, () => req.destroy(new Error('timeout')))
    req.on('error', (e) => resolve({ status: e.message === 'timeout' ? 'timeout' : 0, ms: performance.now() - t }))
    req.end()
  })
}
const pct = (xs, p) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return Math.round(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]) }
const sum = (rs) => {
  const byStatus = {}
  for (const r of rs) byStatus[r.status] = (byStatus[r.status] ?? 0) + 1
  return { n: rs.length, p50: pct(rs.map((r) => r.ms), 50), p95: pct(rs.map((r) => r.ms), 95), max: pct(rs.map((r) => r.ms), 100), byStatus }
}

async function phase(withVictim) {
  const until = Date.now() + seconds * 1000
  const seen = Object.fromEntries(others.map((s) => [s.id, []]))
  const hit = []
  const loops = others.map(async (s) => { while (Date.now() < until) seen[s.id].push(await get(hostOf(s), '/')) })
  if (withVictim) for (let i = 0; i < concurrency; i++) loops.push((async () => { while (Date.now() < until) hit.push(await get(hostOf(victim), victimPath)) })())
  await Promise.all(loops)
  const out = { others: Object.fromEntries(Object.entries(seen).map(([id, rs]) => [id, sum(rs)])) }
  if (withVictim) out.victim = sum(hit)
  return out
}

const label = arg('label', '')
console.log(`[blast] ${label} victim ${victim.id} ${victimPath} x${concurrency}, ${seconds} s per phase`)
const before = await phase(false)
const during = await phase(true)
const ready = {}
for (const s of sites) ready[s.id] = (await get(hostOf(s), '/api/health/ready', 15_000)).status
const line = (o) => Object.entries(o).map(([id, r]) => `${id} ${r.p50}/${r.p95} ms${Object.keys(r.byStatus).some((k) => k !== '200') ? ` ${JSON.stringify(r.byStatus)}` : ''}`).join(', ')
console.log(`  others, before: ${line(before.others)}`)
console.log(`  others, during: ${line(during.others)}`)
console.log(`  victim, during: ${during.victim.n} answers ${JSON.stringify(during.victim.byStatus)}, ${during.victim.p50}/${during.victim.p95} ms (max ${during.victim.max})`)
console.log(`  ready after: ${JSON.stringify(ready)}`)
const out = arg('out')
if (out) writeFileSync(out, `${JSON.stringify({ label, victim: victim.id, victimPath, concurrency, seconds, before, during, ready }, null, 2)}\n`)
agent.destroy()
