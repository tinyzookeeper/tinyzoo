import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

// GET /api/cms/_transfer/media/:id — one file of the media library as stored, for `tinyzoo pull`
// (from the storage itself: never a redirect to a signed address). See cmsTransfer.ts.
export default defineEventHandler(async (event) => {
  await requireTransferCaller(event)
  const row = await transferMediaRow(getRouterParam(event, 'id') ?? '')
  if (!row) throw transferRefusal(404, 'no-media', 'No such file in the media library')
  const obj = await useCmsStorage().read(row.key)
  if (!obj?.body) throw transferRefusal(404, 'no-file', `The file of this media row (${row.key}) is not in storage`)
  setResponseHeader(event, 'Content-Type', row.mime)
  setResponseHeader(event, 'Cache-Control', 'no-store')
  setResponseHeader(event, 'X-Content-Type-Options', 'nosniff')
  if (obj.contentLength !== undefined) setResponseHeader(event, 'Content-Length', obj.contentLength)
  try {
    await pipeline(Readable.fromWeb(obj.body as any), event.node.res)
  }
  catch {
    // The command stopped reading (it was interrupted): nothing to answer any more.
  }
})
