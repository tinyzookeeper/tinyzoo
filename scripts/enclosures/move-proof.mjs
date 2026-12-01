#!/usr/bin/env node
/**
 * The proof of a move (docs/enclosures-plan.md 10.12): what one site looks like from outside and
 * from its admin, kept as a snapshot, so the same site alone, in a shared app and alone again can
 * be compared. Local checks only; it signs in with an administrator of the site.
 *
 *   node scripts/enclosures/move-proof.mjs snapshot <label> <origin>   pages, files and content → <dir>/snap-<label>.json
 *   node scripts/enclosures/move-proof.mjs compare <label> <label>     the same? (exit 1 when not)
 *   node scripts/enclosures/move-proof.mjs mark <origin> <title>       a published news item with that title (a write to follow)
 *   node scripts/enclosures/move-proof.mjs session <label> <origin>    is the session of snapshot <label> still signed in at <origin>?
 *
 * Environment: MOVE_EMAIL, MOVE_PASSWORD (the site's administrator), MOVE_DIR (where snapshots go,
 * default .data/move). Pages are the site's sitemap, its robots.txt, a missing address and the
 * admin's sign-in page. A page is compared by its status, title, description, canonical address,
 * robots, visible text, its links and its images; the site's address (scheme, host and port) is
 * written as ORIGIN, so a site reached at another port compares as itself. Files are compared by
 * their bytes; content by every row the admin API lists.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const dir = resolve(process.env.MOVE_DIR || '.data/move')
const [cmd, ...args] = process.argv.slice(2)
const sha = (b) => createHash('sha256').update(b).digest('hex').slice(0, 16)

async function get(origin, path, cookie) {
  const res = await fetch(origin + path, { headers: { accept: 'text/html,application/json;q=0.9,*/*;q=0.8', ...(cookie ? { cookie } : {}) }, redirect: 'manual', signal: AbortSignal.timeout(30_000) })
  return res
}

function decode(s) {
  return s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
}

/** What a reader and a crawler get from a page, with the site's own address made neutral. */
function pageFacts(html, origin) {
  const o = (s) => s.split(origin).join('ORIGIN')
  const attr = (re) => decode(html.match(re)?.[1] ?? '')
  const body = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<template[\s\S]*?<\/template>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
  const text = o(decode(body).replace(/\s+/g, ' ').trim())
  const links = [...new Set([...html.matchAll(/<a\b[^>]*\bhref="([^"]*)"/gi)].map((m) => o(decode(m[1]))))].sort()
  const images = [...new Set([...html.matchAll(/<img\b[^>]*\bsrc="([^"]*)"/gi)].map((m) => o(decode(m[1]))))].sort()
  const srcsets = [...html.matchAll(/\bsrcset="([^"]*)"/gi)].flatMap((m) => decode(m[1]).split(',').map((p) => p.trim().split(/\s+/)[0]))
  return {
    title: o(attr(/<title[^>]*>([^<]*)<\/title>/i)),
    description: o(attr(/<meta[^>]*name="description"[^>]*content="([^"]*)"/i)),
    canonical: o(attr(/<link[^>]*rel="canonical"[^>]*href="([^"]*)"/i)),
    robots: attr(/<meta[^>]*name="robots"[^>]*content="([^"]*)"/i),
    lang: attr(/<html[^>]*\blang="([^"]*)"/i),
    text,
    textHash: sha(text),
    links,
    images,
    media: [...new Set([...images, ...srcsets.map(o)].filter((s) => s.includes('/_media/')))].sort(),
  }
}

async function signIn(origin) {
  const email = process.env.MOVE_EMAIL
  const password = process.env.MOVE_PASSWORD
  if (!email || !password) throw new Error('set MOVE_EMAIL and MOVE_PASSWORD (an administrator of the site)')
  const res = await fetch(`${origin}/api/cms/_auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', origin }, body: JSON.stringify({ email, password }), redirect: 'manual' })
  if (res.status !== 200) throw new Error(`sign-in at ${origin}: ${res.status} ${await res.text()}`)
  return (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ')
}

async function api(origin, path, cookie) {
  const res = await fetch(origin + path, { headers: { accept: 'application/json', cookie, origin } })
  return { status: res.status, json: res.status === 200 ? await res.json() : null }
}

/** Every row the admin lists, without the times a read may change. */
async function content(origin, cookie) {
  const out = {}
  for (const entity of ['page', 'news', 'redirect']) {
    const rows = []
    for (let page = 1; page < 50; page++) {
      const r = await api(origin, `/api/cms/${entity}?limit=100&page=${page}&sort=createdAt&dir=asc`, cookie)
      if (r.status !== 200) { out[entity] = `HTTP ${r.status}`; break }
      rows.push(...r.json.rows)
      if (!r.json.rows.length || rows.length >= r.json.total) { out[entity] = rows; break }
    }
  }
  for (const single of ['siteSettings']) {
    for (const locale of ['cs', 'en']) {
      const r = await api(origin, `/api/cms/_singleton/${single}?locale=${locale}`, cookie)
      out[`${single}.${locale}`] = r.json?.row ?? `HTTP ${r.status}`
    }
  }
  const media = await api(origin, '/api/cms/_media?limit=100&page=1', cookie)
  out.media = media.json?.items?.map((m) => ({ id: m.id, key: m.key, size: m.size, mime: m.mime, alt: m.alt })) ?? `HTTP ${media.status}`
  return JSON.parse(JSON.stringify(out).split(origin).join('ORIGIN'))
}

async function snapshot(label, origin) {
  origin = origin.replace(/\/+$/, '')
  const sitemap = await (await get(origin, '/sitemap.xml')).text()
  const paths = [...new Set([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname))].sort()
  if (!paths.length) throw new Error(`no addresses in ${origin}/sitemap.xml`)
  const pages = {}
  for (const path of [...paths, '/tahle-stranka-neni', '/admin/login']) {
    const res = await get(origin, path)
    const html = await res.text()
    pages[path] = { status: res.status, ...pageFacts(html, origin) }
  }
  const robots = (await (await get(origin, '/robots.txt')).text()).split(origin).join('ORIGIN')
  const sitemapPaths = paths
  const files = {}
  for (const src of [...new Set(Object.values(pages).flatMap((p) => p.media))].sort()) {
    const res = await get(origin, src.replace('ORIGIN', ''))
    files[src] = { status: res.status, type: res.headers.get('content-type'), bytes: sha(Buffer.from(await res.arrayBuffer())) }
  }
  const cookie = await signIn(origin)
  const me = (await api(origin, '/api/cms/_auth/me', cookie)).json?.user ?? null
  const rows = await content(origin, cookie)
  const status = await fetch(`${origin}/api/health/status`, { headers: process.env.MOVE_STATUS_TOKEN ? { authorization: `Bearer ${process.env.MOVE_STATUS_TOKEN}` } : {} })
  const statusJson = status.status === 200 ? await status.json() : null
  const snap = { label, origin, takenAt: new Date().toISOString(), pages, robots, sitemap: sitemapPaths, files, admin: { me: me && { email: me.email, role: me.role, name: me.name } }, content: rows, status: statusJson && { tinyzoo: statusJson.tinyzoo ?? statusJson.version, host: statusJson.host ?? null } }
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, `snap-${label}.json`), JSON.stringify(snap, null, 2))
  writeFileSync(join(dir, `cookie-${label}.txt`), cookie, { mode: 0o600 })
  const notOk = Object.entries(pages).filter(([p, v]) => v.status !== 200 && p !== '/tahle-stranka-neni').map(([p, v]) => `${p} ${v.status}`)
  const missing = Object.entries(files).filter(([, f]) => f.status !== 200).map(([s, f]) => `${s} ${f.status}`)
  console.log(`✓ ${label}: ${Object.keys(pages).length} pages${notOk.length ? ` (not 200: ${notOk.join(', ')})` : ''}, ${Object.keys(files).length} files${missing.length ? ` (missing: ${missing.join(', ')})` : ''}, signed in as ${me?.email ?? 'nobody'}, ${Object.values(rows).filter(Array.isArray).reduce((n, r) => n + r.length, 0)} rows (with the media list)${snap.status?.host ? `, served by ${snap.status.host.id} as design ${snap.status.host.design}` : ''}`)
}

function compare(a, b) {
  const A = JSON.parse(readFileSync(join(dir, `snap-${a}.json`), 'utf8'))
  const B = JSON.parse(readFileSync(join(dir, `snap-${b}.json`), 'utf8'))
  const diffs = []
  const same = (what, x, y) => { if (JSON.stringify(x) !== JSON.stringify(y)) diffs.push({ what, [a]: x, [b]: y }) }
  same('sitemap', A.sitemap, B.sitemap)
  same('robots.txt', A.robots, B.robots)
  for (const path of new Set([...Object.keys(A.pages), ...Object.keys(B.pages)])) {
    const x = A.pages[path]
    const y = B.pages[path]
    if (!x || !y) { diffs.push({ what: `page ${path}`, [a]: !!x, [b]: !!y }); continue }
    for (const key of ['status', 'title', 'description', 'canonical', 'robots', 'lang', 'textHash', 'links', 'images']) same(`page ${path} ${key}`, x[key], y[key])
    if (x.textHash !== y.textHash) {
      let i = 0
      while (i < x.text.length && x.text[i] === y.text[i]) i++
      diffs.push({ what: `page ${path} text, first difference`, [a]: x.text.slice(Math.max(0, i - 60), i + 80), [b]: y.text.slice(Math.max(0, i - 60), i + 80) })
    }
  }
  same('files', A.files, B.files)
  same('admin account', A.admin, B.admin)
  for (const key of new Set([...Object.keys(A.content), ...Object.keys(B.content)])) same(`content ${key}`, A.content[key], B.content[key])
  const pages = Object.keys(A.pages).length
  const files = Object.keys(A.files).length
  const rows = Object.values(A.content).filter(Array.isArray).reduce((n, r) => n + r.length, 0)
  if (!diffs.length) {
    console.log(`✓ ${a} = ${b}: ${pages} pages (status, title, description, canonical, robots, lang, visible text, links, images), robots.txt, sitemap, ${files} files byte for byte, the admin account, ${rows} rows of content`)
    return 0
  }
  console.log(`✗ ${a} ≠ ${b}: ${diffs.length} difference(s)`)
  for (const d of diffs.slice(0, 30)) console.log(JSON.stringify(d, null, 2).slice(0, 1500))
  return 1
}

async function mark(origin, title) {
  origin = origin.replace(/\/+$/, '')
  const cookie = await signIn(origin)
  const res = await fetch(`${origin}/api/cms/news`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', cookie, origin }, body: JSON.stringify({ title, slug: title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), status: 'published', publishedAt: new Date().toISOString(), perex: title, body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: title }] }] } }) })
  if (res.status >= 300) throw new Error(`creating the news item: ${res.status} ${await res.text()}`)
  const row = (await res.json()).row
  console.log(`✓ news item "${title}" (${row.id}, /aktuality/${row.slug}) on ${origin}`)
}

async function session(label, origin) {
  const cookie = readFileSync(join(dir, `cookie-${label}.txt`), 'utf8')
  const r = await api(origin.replace(/\/+$/, ''), '/api/cms/_auth/me', cookie)
  const user = r.json?.user
  console.log(user ? `signed in: the session of ${label} works at ${origin} (${user.email})` : `signed out: the session of ${label} does not work at ${origin} (HTTP ${r.status}); the editor signs in again`)
  return user ? 0 : 3
}

if (cmd === 'snapshot' && args.length === 2) await snapshot(args[0], args[1])
else if (cmd === 'compare' && args.length === 2) process.exitCode = compare(args[0], args[1])
else if (cmd === 'mark' && args.length === 2) await mark(args[0], args[1])
else if (cmd === 'session' && args.length === 2) process.exitCode = await session(args[0], args[1])
else {
  console.error('usage: move-proof.mjs snapshot <label> <origin> | compare <a> <b> | mark <origin> <title> | session <label> <origin>')
  process.exitCode = 2
}
