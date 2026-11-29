import { writeFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// POST /api/cms/_transfer/archive — `tinyzoo push`: an archive of `tinyzoo export` (made without
// the files, which came first through PUT /api/cms/_transfer/media) into this site, which must
// have no content yet. Answers what was imported. See cmsTransfer.ts.
export default defineEventHandler(async (event) => {
  await requireTransferCaller(event)
  await requireEmptySite()
  const body = await readRawBody(event, false)
  if (!body?.length) throw transferRefusal(400, 'no-archive', 'Send the archive as the body (application/gzip)')
  const dir = await mkdtemp(join(tmpdir(), 'tinyzoo-push-'))
  try {
    const file = join(dir, 'content.tar.gz')
    await writeFile(file, body, { mode: 0o600 })
    const report = await importPushed(file, event)
    return {
      entries: report.entries,
      media: report.media.rows,
      relations: report.relations,
      settings: report.settings,
      skipped: report.skipped,
      warnings: report.warnings,
      searchIndex: report.searchIndex,
    }
  }
  finally {
    await rm(dir, { recursive: true, force: true })
  }
})
