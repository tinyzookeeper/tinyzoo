import { z } from 'zod'

// PUT /api/cms/_robots { choice: 'all' | 'training' | 'none' } — an administrator chooses what the
// website tells AI robots (server/utils/cmsAiRobots.ts). robots.txt says it from the next request
// on this server (other servers of the site within a minute); robots read it again when they come back.
const body = z.object({ choice: z.enum(['all', 'training', 'none']) })

export default defineEventHandler(async (event) => {
  requireCmsAdmin(event)
  const config = cmsAiRobotsConfig()
  if (!config.on) throw createError({ statusCode: 409, statusMessage: 'This website does not offer the choice', data: { why: config.why } })
  const { choice } = parseOr422(body, await readBody(event))
  await saveCmsAiRobotsChoice(choice)
  await audit(event, 'settings.update', { meta: { setting: 'ai-robots', choice } })
  return { choice }
})
