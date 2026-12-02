import { z } from 'zod'
import { enclosureReader } from '../../../../hosting/enclosures'

// What an enclosure's process needs to read its directory from the table: the reader's address,
// the enclosure's id and the key of its rows. Shown once: the reader is made the first time, and
// asked again it gets a new password only with `rotate: true`.
const input = z.object({ rotate: z.boolean().optional() })

export default defineEventHandler(async (event) => {
  requireOperator(event)
  const app = getRouterParam(event, 'app') ?? ''
  const body = await readInput(event, input)
  let result: Awaited<ReturnType<typeof enclosureReader>>
  try { result = await enclosureReader(app, body) }
  catch (err: any) { throw fail(400, 'badEnclosure', String(err?.message ?? err)) }
  if ('refused' in result) throw fail(409, 'readerExists', result.refused)
  return result
})
