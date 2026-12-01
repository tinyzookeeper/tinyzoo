// A design's app plugins, run for its pages only. They are part of the design's chunk (not the shared
// entry), so the app has three slots that run them in the order Nuxt's `enforce` gives: before the
// others, with them, after them.
import { applyPlugin } from '#app/nuxt'
import type { NuxtApp } from '#imports'
import { applies, loadDesign } from './load'

export async function runDesignPlugins(nuxtApp: NuxtApp, slot: 'pre' | 'main' | 'post'): Promise<void> {
  const design = await loadDesign(nuxtApp)
  if (!design) return
  for (const p of design.plugins) {
    if (!applies(p.mode) || (p.enforce === 'pre' ? 'pre' : p.enforce === 'post' ? 'post' : 'main') !== slot) continue
    await applyPlugin(nuxtApp, p.plugin)
  }
}
