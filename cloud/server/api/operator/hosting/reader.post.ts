import { z } from 'zod'
import { hostingDriverName } from '../../../hosting'
import { enclosureReaderEnv } from '../../../hosting/enclosure'

// What the shared app of the enclosure driver needs to read its site directory: the reader's
// address, the enclosure's id and the key of its rows. Shown once: the reader is made the first
// time, and asked again it gets a new password only with `rotate: true`.
const input = z.object({ rotate: z.boolean().optional() })

export default defineEventHandler(async (event) => {
  requireOperator(event)
  if (hostingDriverName() !== 'enclosure') throw fail(409, 'notEnclosure', 'This account app does not make sites with the enclosure driver')
  const body = await readInput(event, input)
  let result: Awaited<ReturnType<typeof enclosureReaderEnv>>
  try { result = await enclosureReaderEnv(body) }
  catch (err: any) { throw fail(400, 'badEnclosure', String(err?.message ?? err)) }
  if ('refused' in result) throw fail(409, 'readerExists', result.refused)
  return result
})
