import { describe, expect, it, vi } from 'vitest'
import { chunkLoader } from '../../packages/cms/designs/runtime/app/chunk-once'

// A design's chunk in the browser (packages/cms/designs/runtime/app/chunk-once.ts): a failed fetch is
// forgotten, a good one is kept.
describe('chunkLoader', () => {
  it('tries again after a failed import, and keeps the one that worked', async () => {
    const importer = vi.fn<(url: string) => Promise<string>>()
      .mockRejectedValueOnce(new Error('network blip'))
      .mockResolvedValue('design')
    const seen: unknown[] = []
    const load = chunkLoader(importer, (error) => seen.push(error))

    await expect(load('/_tz/a.js')).rejects.toThrow('network blip')
    await Promise.resolve()
    expect(seen).toHaveLength(1)

    expect(await load('/_tz/a.js')).toBe('design')
    expect(await load('/_tz/a.js')).toBe('design')
    expect(importer).toHaveBeenCalledTimes(2)
  })

  it('shares one import between callers at the same moment, per address', async () => {
    const importer = vi.fn(async (url: string) => url)
    const load = chunkLoader(importer)
    const [a, b, c] = await Promise.all([load('/a.js'), load('/a.js'), load('/b.js')])
    expect([a, b, c]).toEqual(['/a.js', '/a.js', '/b.js'])
    expect(importer).toHaveBeenCalledTimes(2)
  })
})
