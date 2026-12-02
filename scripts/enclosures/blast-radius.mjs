// What one site's trouble does to the other sites of the same process (an enclosure).
//
//   node scripts/enclosures/blast-radius.mjs --directory <sites.json> --base http://127.0.0.1:4710 \
//        --victim <site id> [--victim-path /] [--concurrency 20] [--seconds 20] [--pace ms] [--visitor] [--polite] [--label text] [--out result.json]
//
// Two phases of `--seconds` each. In both, every other site's home page is asked in a loop (one
// request at a time per site; with `--pace <ms>` each loop starts a request at most every `pace` ms,
// as visitors arriving at a steady rate, so the quiet phase does not fill the CPU by itself). In the
// second, the victim's `--victim-path` is asked by `--concurrency` loops at once. Reported per phase:
// the others' median and 95th percentile and how many of their answers were not 200; the victim's
// answers by status and their times, and the victim's answers per second by status.
//
// `--visitor` adds one more loop in both phases: a normal visitor of the victim, who asks the victim's
// home page (`/`) once a second on a fresh connection each time (its own agent, never the flood's),
// as a person opening the site would. Reported per phase: its answers by status, their median/95th/max
// and its success rate (share of 200).
//
// `--polite`: a flood loop that is answered 503 waits for the answer's Retry-After (seconds) before it
// asks again, as a browser, a crawler or a well-made client does; without it a refused loop asks again
// at once (the worst case: refusals themselves cost CPU).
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
const polite = process.argv.includes('--polite')
const visitorMode = process.argv.includes('--visitor')
const visitorAgent = new Agent({ keepAlive: false })
const pace = Number(arg('pace', 0))

function get(host, path, timeoutMs = 30_000, useAgent = agent) {
  return new Promise((resolve) => {
    const t = performance.now()
    const req = request(new URL(path, base), { agent: useAgent, headers: { host } }, (res) => {
      res.resume()
      res.on('end', () => resolve({ status: res.statusCode, ms: performance.now() - t, retry: Number(res.headers['retry-after']) || 0 }))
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
  const visits = []
  const loops = others.map(async (s) => {
    while (Date.now() < until) {
      const t = Date.now()
      seen[s.id].push(await get(hostOf(s), '/'))
      if (pace) await new Promise((r) => setTimeout(r, Math.max(0, pace - (Date.now() - t))))
    }
  })
  if (withVictim) for (let i = 0; i < concurrency; i++) loops.push((async () => { while (Date.now() < until) { const r = await get(hostOf(victim), victimPath); hit.push(r); if (polite && r.status === 503) await new Promise((ok) => setTimeout(ok, (r.retry || 2) * 1000)) } })())
  if (visitorMode) loops.push((async () => { while (Date.now() < until) { const t = Date.now(); visits.push(await get(hostOf(victim), '/', 30_000, visitorAgent)); await new Promise((r) => setTimeout(r, Math.max(0, 1000 - (Date.now() - t)))) } })())
  await Promise.all(loops)
  const out = { others: Object.fromEntries(Object.entries(seen).map(([id, rs]) => [id, sum(rs)])) }
  if (withVictim) { out.victim = sum(hit); out.victim.perSecond = {}; for (const [k, v] of Object.entries(out.victim.byStatus)) out.victim.perSecond[k] = Math.round((v / seconds) * 10) / 10 }
  if (visitorMode) { out.visitor = sum(visits); out.visitor.okRate = visits.length ? Math.round((visits.filter((r) => r.status === 200).length / visits.length) * 100) : null }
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
const vline = (v) => `${v.n} asks ${JSON.stringify(v.byStatus)} ok ${v.okRate} %, ${v.p50}/${v.p95} ms (max ${v.max})`
if (visitorMode) { console.log(`  visitor, before: ${vline(before.visitor)}`); console.log(`  visitor, during: ${vline(during.visitor)}`) }
console.log(`  victim per second: ${JSON.stringify(during.victim.perSecond)}`)
console.log(`  ready after: ${JSON.stringify(ready)}`)
const out = arg('out')
if (out) writeFileSync(out, `${JSON.stringify({ label, victim: victim.id, victimPath, concurrency, seconds, visitor: visitorMode, polite, before, during, ready }, null, 2)}\n`)
agent.destroy()
visitorAgent.destroy()
