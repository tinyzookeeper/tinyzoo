import { eq } from 'tinyzoo'
import { CMS_AI_ROBOTS_CHOICES, type CmsAiRobotsChoice } from '../../shared/ai-robots'

// The choice about AI robots (shared/ai-robots.ts), kept per site, and what the build learned.

/** Where the choice is kept (cms_state): one for the whole site. */
export const CMS_AI_ROBOTS_STATE_KEY = 'ai-robots'

/** What the build learned (module.ts): whether the site offers the choice, and the robots of each. */
export interface CmsAiRobotsConfig {
  on: boolean
  /** Why it is off, for the page that explains it. */
  why: string
  training: string[]
  all: string[]
}

export function cmsAiRobotsConfig(): CmsAiRobotsConfig {
  const c = (useRuntimeConfig() as { cmsAiRobots?: Partial<CmsAiRobotsConfig> }).cmsAiRobots
  return { on: !!c?.on, why: c?.why ?? '', training: c?.training ?? [], all: c?.all ?? [] }
}

const isChoice = (v: unknown): v is CmsAiRobotsChoice => CMS_AI_ROBOTS_CHOICES.includes(v as CmsAiRobotsChoice)

/** How long a choice read from the database is kept (another server of the site may change it). */
const KEEP_MS = 60_000
const kept = cmsSiteScoped<{ value: CmsAiRobotsChoice; until: number } | null>(() => null)

/** The site's choice; `all` when nobody chose, or when the database cannot be reached. */
export async function cmsAiRobotsChoice(): Promise<CmsAiRobotsChoice> {
  const now = Date.now()
  const k = kept()
  if (k && k.until > now) return k.value
  let value: CmsAiRobotsChoice = 'all'
  try {
    const { db, reg } = useCms()
    const [row] = await db.select().from(reg.cmsState).where(eq(reg.cmsState.key, CMS_AI_ROBOTS_STATE_KEY))
    const saved = (row?.value as { choice?: unknown } | undefined)?.choice
    if (isChoice(saved)) value = saved
  }
  catch {
    // robots.txt still answers, with what it says by default.
  }
  kept.set({ value, until: now + KEEP_MS })
  return value
}

export async function saveCmsAiRobotsChoice(choice: CmsAiRobotsChoice): Promise<void> {
  const { db, reg } = useCms()
  const s = reg.cmsState
  const value = { choice }
  await db.insert(s).values({ key: CMS_AI_ROBOTS_STATE_KEY, value })
    .onConflictDoUpdate({ target: s.key, set: { value, updatedAt: new Date() } })
  kept.set({ value: choice, until: Date.now() + KEEP_MS })
}
