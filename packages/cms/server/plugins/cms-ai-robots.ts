import { applyCmsAiRobots } from '../../shared/ai-robots'

// The website's choice about AI robots (server/utils/cmsAiRobots.ts) in its robots.txt.
// @nuxtjs/robots calls `robots:config` for every robots.txt it answers, inside the site that
// was asked (and once at start, without a request: that one is left as it is).
export default defineNitroPlugin((nitro) => {
  const config = cmsAiRobotsConfig()
  if (!config.on) return
  nitro.hooks.hook('robots:config' as any, async (ctx: { context?: string; event?: unknown; groups: any[] }) => {
    if (ctx.context !== 'robots.txt' || !ctx.event || !currentCmsSite()) return
    applyCmsAiRobots(ctx.groups, await cmsAiRobotsChoice(), config)
  })
})
