import { z } from 'zod'
import { placeSite } from '#shared/enclosures'
import { buildDirOf, enclosureConfig, enclosureStore } from '../../../../hosting/enclosures'

// Move a site that runs alone into an enclosure (docs/enclosures-plan.md 10.12): its row is made
// from the environment it runs alone with, after every check of `tinyzoo host add-site`.
// A dry run unless `dryRun: false`; 422 with the reasons when a check fails.
const input = z.object({
  id: z.string().min(1).max(63),
  design: z.string().min(1).max(100).optional(),
  env: z.record(z.string(), z.string()),
  hosts: z.array(z.string().max(253)).max(20).optional(),
  alsoHosts: z.array(z.string().max(253)).max(20).optional(),
  publicUrl: z.string().max(300).optional(),
  public: z.record(z.string(), z.unknown()).optional(),
  allowMigrate: z.boolean().optional(),
  dryRun: z.boolean().optional(),
})

export default defineEventHandler(async (event) => {
  requireOperator(event)
  const app = getRouterParam(event, 'app') ?? ''
  const body = await readInput(event, input)
  let buildDir: string
  try { buildDir = buildDirOf(app) }
  catch (err: any) { throw fail(400, 'badEnclosure', String(err?.message ?? err)) }
  const result = await placeSite(app, body, { store: enclosureStore(), directoryKey: enclosureConfig().directoryKey, buildDir })
  if (!result.ok) setResponseStatus(event, 422)
  return result
})
