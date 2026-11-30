// A design's public/ files, served on its sites only, at the addresses they have in the site's
// own build (/favicon.ico, /brand/logo.svg). The list of files is known at build time, so a request
// for anything else costs no look at the disk. A built server keeps them next to itself
// (.output/designs/<id>/public); development reads the design's own folder.
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { dirname, extname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineEventHandler, serveStatic } from '#imports'
import { designs } from '#tz-enclosure/server'
import { enclosureDesignOf } from './state'

const TYPES: Record<string, string> = {
  '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
}

const sets = new Map(Object.entries(designs).map(([id, d]) => [id, new Set(d.publicFiles)]))

function dirOf(id: string): string {
  const dir = designs[id]!.publicDir
  if (isAbsolute(dir)) return dir
  // The built server's own folder (.output/server): Nitro's entry keeps its import.meta here.
  const entry = (globalThis as any)._importMeta_?.url as string | undefined
  return resolve(entry ? dirname(fileURLToPath(entry)) : process.cwd(), '..', dir)
}

export default defineEventHandler((event) => {
  if (event.method !== 'GET' && event.method !== 'HEAD') return
  const id = enclosureDesignOf(event)
  const files = id ? sets.get(id) : undefined
  if (!files?.size) return
  let rel: string
  try { rel = decodeURIComponent((event.path || '/').split('?')[0]!).replace(/^\/+/, '') }
  catch { return }
  if (!files.has(rel)) return
  const file = join(dirOf(id), rel)
  return serveStatic(event, {
    indexNames: [],
    getContents: () => createReadStream(file) as any,
    getMeta: async () => {
      const s = await stat(file)
      return { size: s.size, mtime: s.mtime, type: TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream' }
    },
  })
})
