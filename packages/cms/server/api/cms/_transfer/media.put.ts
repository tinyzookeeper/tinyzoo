// PUT /api/cms/_transfer/media?key=<storage key> — `tinyzoo push`: one file, before the archive
// that lists it. Only while the site has no content, and only under a key tinyzoo makes.
// See cmsTransfer.ts.
export default defineEventHandler(async (event) => {
  await requireTransferCaller(event)
  const key = String(getQuery(event).key ?? '')
  const body = await readRawBody(event, false)
  if (!body) throw transferRefusal(400, 'no-file', 'Send the file as the body')
  if (body.length > maxUploadBytes()) throw transferRefusal(413, 'too-large', `The file ${key} is larger than this site takes (${maxUploadBytes()} bytes)`)
  const type = String(getHeader(event, 'content-type') ?? 'application/octet-stream').split(';')[0]!.trim()
  await putPushedFile(key, body, type)
  return { key, size: body.length }
})
