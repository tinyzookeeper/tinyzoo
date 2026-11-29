// Coarse Content-Length ceiling for CMS API routes — a defense-in-depth bound
// enforced before any handler reads the body. The media upload route gets the
// configured media cap; every other JSON route gets a small cap. A chunked request
// has no Content-Length, so this cannot see it: the upload route counts the bytes
// that actually arrive (cmsUpload.ts) and h3's JSON reader does the same for the rest.
const JSON_MAX = 4 * 1024 * 1024 // 4MB
const ARCHIVE_MAX = 256 * 1024 * 1024 // 256MB

export default defineEventHandler((event) => {
  const path = event.path || ''
  if (!path.startsWith('/api/cms/')) return

  const len = Number(getHeader(event, 'content-length') || 0)
  if (!len) return

  const isUpload = (event.method === 'POST' && path.startsWith('/api/cms/_media')) || (event.method === 'PUT' && path.startsWith('/api/cms/_transfer/media'))
  // `tinyzoo push`: the content of a whole site as one archive (its files come apart, as uploads).
  const isArchive = event.method === 'POST' && path.startsWith('/api/cms/_transfer/archive')
  const max = isUpload ? maxUploadBytes() + 1024 * 1024 : isArchive ? ARCHIVE_MAX : JSON_MAX
  if (len > max) {
    throw createError({ statusCode: 413, statusMessage: 'Request body too large' })
  }
})
