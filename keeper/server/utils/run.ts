import { FakeRunner } from '../run/fake'
import type { Runner } from '../run/types'

// The runner Keeper builds and deploys enclosures with, or null while Run is off.
// Nothing calls it yet: Run waits for the owner's decision (docs/enclosures-plan.md 6.1).
// NUXT_RUN_RUNNER: '' (off) or 'fake' (in memory, never deploys anything).

let runner: Runner | null = null
let warned = false

export function useRunner(): Runner | null {
  const name = String(useRuntimeConfig().run?.runner ?? '').trim()
  if (!name) return null
  if (name === 'fake') return (runner ??= new FakeRunner())
  if (!warned) {
    warned = true
    console.warn(`[keeper] run: unknown runner "${name}", Run stays off`)
  }
  return null
}
