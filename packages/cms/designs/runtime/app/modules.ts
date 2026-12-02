// An app plugin of a Nuxt module that only some designs list (designs/modules.ts): it runs on the
// pages of those designs only. The plugin keeps its name, order and dependencies; its `hooks` are
// added when it runs (on other designs' pages, never).
//
// Which designs list which module is in the server's bundle only (`#tz-enclosure/modules`; the
// browser's build gets an empty table, so no page names a design): the server says which of these
// modules are on for the page in its state, and the browser reads that.
import type { NuxtApp } from '#app'
import { tryUseNuxtApp, useState } from '#imports'
import { scoped } from '#tz-enclosure/modules'
import { currentDesignId } from './state'

export const MODULES_ON_STATE = 'tz-design-modules'

/** The modules (of those only some designs list) that the page's design has: on the server from the table, in the browser from the page. */
export function designModulesOn(nuxtApp: NuxtApp): string[] {
  // A build where every design has the same modules has nothing to say (and the page carries nothing).
  if (import.meta.server && !Object.keys(scoped).length) return []
  const read = () => useState<string[] | null>(MODULES_ON_STATE, () => null)
  // Inside a plugin's setup the app is already the current one. Entering it again would clear it on
  // the way out, and the plugin's code after its first await would run without its app.
  const state = tryUseNuxtApp() === nuxtApp ? read() : nuxtApp.runWithContext(read)
  if (import.meta.server && !state.value) {
    const id = currentDesignId(nuxtApp)
    state.value = Object.entries(scoped as Record<string, string[]>).filter(([, ids]) => ids.includes(id)).map(([pkg]) => pkg)
  }
  return state.value ?? []
}

export function designsOnly<T>(plugin: T, pkg: string): T {
  if (typeof plugin !== 'function') return plugin
  const original = plugin as unknown as ((nuxtApp: NuxtApp) => unknown) & { hooks?: Record<string, any> }
  const wrapped = function (this: unknown, nuxtApp: NuxtApp) {
    if (!designModulesOn(nuxtApp).includes(pkg)) return
    if (original.hooks) nuxtApp.hooks.addHooks(original.hooks)
    return original.call(this, nuxtApp)
  }
  Object.assign(wrapped, original)
  delete (wrapped as { hooks?: unknown }).hooks
  return wrapped as unknown as T
}
