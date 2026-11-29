// What the website tells AI robots in its robots.txt: the choices, and the groups of robots.txt
// for each. No imports of anything server-side: unit tests read it as it is.

/**
 * What the website tells AI robots in its robots.txt, as an administrator chose it (Settings →
 * Search engines and AI). Search engines are never affected.
 *  - `all`: every robot may read the website (the default);
 *  - `training`: the crawlers that collect for training AI may not; AI assistants still open a
 *    page somebody asked them about, and AI search still finds it;
 *  - `none`: no AI robot may, so the website is not in AI answers either.
 *
 * robots.txt asks; well-behaved robots follow it. The lists of robots are @nuxtjs/robots' own
 * (module.ts, setupAiRobots), so a new crawler arrives with an update of that module.
 */
export type CmsAiRobotsChoice = 'all' | 'training' | 'none'
export const CMS_AI_ROBOTS_CHOICES: readonly CmsAiRobotsChoice[] = ['all', 'training', 'none']

export interface CmsRobotsGroup { userAgent?: string[]; disallow?: string[]; allow?: string[]; comment?: string[]; contentSignal?: unknown }

/** The `Content-Signal` of the website's `User-agent: *` group for each choice (contentsignals.org). */
const SIGNAL: Record<CmsAiRobotsChoice, string | null> = {
  // nuxt-ai-ready's own (search=yes, ai-input=yes) stays.
  all: null,
  training: 'ai-train=no, search=yes, ai-input=yes',
  none: 'ai-train=no, search=yes, ai-input=no',
}

/**
 * The groups of robots.txt with the choice in them (@nuxtjs/robots' `robots:config`, per
 * request): a group that keeps the chosen robots out of the whole website, and the
 * `Content-Signal` that says the same to whoever reads it.
 */
export function applyCmsAiRobots<G extends CmsRobotsGroup>(groups: G[], choice: CmsAiRobotsChoice, lists: { training: string[]; all: string[] }): G[] {
  if (choice === 'all') return groups
  const robots = choice === 'training' ? lists.training : lists.all
  const star = groups.find((g) => !g.userAgent?.length || (g.userAgent.length === 1 && g.userAgent[0] === '*'))
  if (star) star.contentSignal = [SIGNAL[choice]!]
  if (robots.length) {
    groups.push({
      userAgent: [...robots],
      comment: [choice === 'training' ? 'No AI training (the website\'s settings)' : 'No AI robots (the website\'s settings)'],
      disallow: ['/'],
      allow: [],
    } as unknown as G)
  }
  return groups
}
