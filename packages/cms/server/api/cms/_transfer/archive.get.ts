// GET /api/cms/_transfer/archive — the site's content as an archive of `tinyzoo export`, without
// the files (`tinyzoo pull` fetches those one by one). ?only=a,b for some content only.
// See cmsTransfer.ts.
export default defineEventHandler(async (event) => {
  await requireTransferCaller(event)
  const { reg } = useCms()
  const only = transferOnly(event, reg)
  const archive = await exportForTransfer(only)
  setResponseHeader(event, 'Content-Type', 'application/gzip')
  setResponseHeader(event, 'Content-Length', archive.bytes)
  setResponseHeader(event, 'Cache-Control', 'no-store')
  event.node.res.once('close', () => { void archive.done() })
  await audit(event, 'content.pull', { meta: { only, bytes: archive.bytes } })
  return sendStream(event, archiveStream(archive.file))
})
