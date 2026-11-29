import { describe, expect, it } from 'vitest'
import { applyCmsAiRobots, type CmsRobotsGroup } from '../../packages/cms/shared/ai-robots'

// What robots.txt says for each choice in Settings → Search engines and AI (server/plugins/cms-ai-robots.ts).
const lists = { training: ['GPTBot', 'ClaudeBot', 'CCBot'], all: ['GPTBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-User', 'CCBot'] }
const site = (): CmsRobotsGroup[] => [{ userAgent: ['*'], disallow: ['/admin'], allow: [], contentSignal: ['search=yes, ai-input=yes'] }]

describe('applyCmsAiRobots', () => {
  it('leaves robots.txt as it is for everyone', () => {
    expect(applyCmsAiRobots(site(), 'all', lists)).toEqual(site())
  })

  it('keeps the training crawlers out and says no to training, but lets assistants and search in', () => {
    const groups = applyCmsAiRobots(site(), 'training', lists)
    expect(groups[0]).toMatchObject({ userAgent: ['*'], disallow: ['/admin'], contentSignal: ['ai-train=no, search=yes, ai-input=yes'] })
    expect(groups[1]).toMatchObject({ userAgent: lists.training, disallow: ['/'] })
    expect(groups[1]!.userAgent).not.toContain('ChatGPT-User')
    expect(groups).toHaveLength(2)
  })

  it('keeps every AI robot out, assistants too, and says no to AI input', () => {
    const groups = applyCmsAiRobots(site(), 'none', lists)
    expect(groups[0]!.contentSignal).toEqual(['ai-train=no, search=yes, ai-input=no'])
    expect(groups[1]).toMatchObject({ userAgent: lists.all, disallow: ['/'] })
  })

  it('never touches a search engine', () => {
    for (const choice of ['training', 'none'] as const) {
      const robots = applyCmsAiRobots(site(), choice, lists).flatMap((g) => g.userAgent ?? [])
      expect(robots).not.toContain('Googlebot')
      expect(robots).not.toContain('SeznamBot')
    }
  })

  it('copies the list, so one robots.txt never changes the next one', () => {
    const groups = applyCmsAiRobots(site(), 'training', lists)
    groups[1]!.userAgent!.push('Someone')
    expect(lists.training).toHaveLength(3)
  })
})
