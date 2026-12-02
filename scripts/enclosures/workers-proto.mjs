// Several processes per shared app: the prototype measured in plan 10.13. For measuring only; not
// shipped, and not safe to run a site on (see the plan for what two processes would break).
//
// Mount it into the host image and run it instead of the server:
//   docker run … -v $PWD/scripts/enclosures/workers-proto.mjs:/app/workers-proto.mjs:ro \
//     -e TZ_MODE=pin -e TZ_WORKERS=2 tinyzoo-host-<id>:<build> node /app/workers-proto.mjs
//
//   TZ_MODE=single  the built server, as the image's own command.
//   TZ_MODE=rr      node:cluster: the primary hands out connections round-robin.
//   TZ_MODE=conn    the primary reads a connection's first request, takes its Host and hands the whole
//                   connection to the site's process. Does not pin: a client or router that keeps a
//                   connection open sends requests of several sites over it.
//   TZ_MODE=pin     a front process routes each request by Host to the site's process (an HTTP proxy
//                   over unix sockets), passing the visitor's address on.
// A site's process: the directory's sites sorted by id, index % TZ_WORKERS (NUXT_CMS_TENANCY_FILE).
import cluster from 'node:cluster'
import http from 'node:http'
import net from 'node:net'
import { readFileSync } from 'node:fs'

const ENTRY = process.env.TZ_ENTRY || '/app/.output/server/index.mjs'
const mode = process.env.TZ_MODE || 'single'
const n = Number(process.env.TZ_WORKERS || 2)
const PEER = 'x-tinyzoo-peer'
const socketOf = (i) => `/tmp/tz-w${i}.sock`

if (mode === 'single') {
  await import(ENTRY)
} else if (cluster.isPrimary) {
  const workers = []
  const fork = (i) => {
    const w = cluster.fork({ TZ_WORKER: String(i), ...(mode === 'rr' ? {} : { NITRO_UNIX_SOCKET: socketOf(i) }) })
    w.on('exit', () => setTimeout(() => { workers[i] = fork(i) }, 500))
    return w
  }
  for (let i = 0; i < n; i++) workers[i] = fork(i)
  if (mode !== 'rr') {
    const owner = new Map()
    const sites = JSON.parse(readFileSync(process.env.NUXT_CMS_TENANCY_FILE, 'utf8')).sites
    ;[...sites].sort((a, b) => a.id.localeCompare(b.id)).forEach((s, i) => { for (const h of s.hosts) owner.set(h.toLowerCase(), i % n) })
    const pick = (host) => owner.get(String(host || '').trim().replace(/:\d+$/, '').toLowerCase()) ?? 0
    console.log(`[workers] ${mode}`, JSON.stringify(Object.fromEntries(owner)))
    const port = Number(process.env.PORT || 3000)
    const host = process.env.HOST || '0.0.0.0'
    if (mode === 'conn') {
      net.createServer((socket) => {
        let head = Buffer.alloc(0)
        const onData = (chunk) => {
          head = Buffer.concat([head, chunk])
          const end = head.indexOf('\r\n\r\n')
          if (end === -1 && head.length < 16384) return
          socket.off('data', onData)
          socket.pause()
          const m = /\r\nhost:[ \t]*([^\r\n]+)/i.exec(head.subarray(0, end === -1 ? head.length : end).toString('latin1'))
          workers[pick(m?.[1])].send({ tz: 'conn', head: head.toString('base64') }, socket, { keepOpen: false })
        }
        socket.on('data', onData)
        socket.on('error', () => {})
      }).listen(port, host)
    } else {
      const agents = Array.from({ length: n }, () => new http.Agent({ keepAlive: true, maxSockets: 256 }))
      const front = http.createServer((req, res) => {
        const i = pick(req.headers.host)
        const headers = { ...req.headers, [PEER]: req.socket.remoteAddress || '' }
        const up = http.request({ socketPath: socketOf(i), agent: agents[i], method: req.method, path: req.url, headers }, (ur) => {
          res.writeHead(ur.statusCode, ur.rawHeaders)
          ur.pipe(res)
        })
        up.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end() })
        req.pipe(up)
      })
      front.keepAliveTimeout = 65_000
      front.listen(port, host)
    }
  }
} else {
  // In a site's process: catch the server Nitro creates (it listens on its unix socket).
  let nitro
  const listen = http.Server.prototype.listen
  http.Server.prototype.listen = function (...args) {
    nitro ??= this
    if (mode === 'pin') {
      this.prependListener('request', (req) => {
        const ip = req.headers[PEER]
        if (ip === undefined) return
        delete req.headers[PEER]
        Object.defineProperty(req.socket, 'remoteAddress', { value: ip || undefined, configurable: true })
      })
    }
    return listen.apply(this, args)
  }
  if (mode === 'conn') {
    process.on('message', (msg, socket) => {
      if (msg?.tz !== 'conn' || !socket) return
      nitro.emit('connection', socket)
      socket.emit('data', Buffer.from(msg.head, 'base64'))
      socket.resume()
    })
  }
  await import(ENTRY)
}
