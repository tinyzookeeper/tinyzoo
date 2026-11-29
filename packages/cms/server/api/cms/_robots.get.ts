// GET /api/cms/_robots — what the website tells AI robots in its robots.txt (server/utils/cmsAiRobots.ts):
// the choice, whether this site can make it at all (`on`, and `why` not), and how many robots
// each choice keeps out. Administrators only.
export default defineEventHandler(async (event) => {
  requireCmsAdmin(event)
  setResponseHeader(event, 'cache-control', 'no-store')
  const config = cmsAiRobotsConfig()
  return {
    on: config.on,
    why: config.on ? null : config.why,
    choice: config.on ? await cmsAiRobotsChoice() : 'all',
    robots: { training: config.training, none: config.all },
  }
})
