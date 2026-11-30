import { collectPlugins, planPlugins, type CmsPlugin } from './plugin'

/** One content model of a build: its `cms.config` exports, and where its drizzle-kit migrations live. */
export interface CmsModelDef {
  /** What the model's own `cms.config.ts` exports (`import * as shop from './models/shop/cms.config'`). */
  config: Record<string, unknown>
  /** The model's drizzle-kit migrations folder, relative to the app's rootDir (like `cms.migrations.dir`). */
  migrations: string
}

/** What `defineModels` returns: the models by name. Its marker is not enumerable, so `Object.keys` gives the names only. */
export type CmsModels<T extends Record<string, CmsModelDef>> = T & { readonly __cms?: 'models' }

const MODEL_NAME = /^[a-z][a-z0-9-]{0,39}$/

/** The name of the model of the app's own `cms.config.ts` (a site whose row names no model uses it). @internal */
export const DEFAULT_MODEL = 'default'

/**
 * Experimental: may change in a minor release.
 *
 * Declares the content models one build carries, so one process can serve sites of different
 * content models (multi-tenant mode: each site's directory row names its model). Export the
 * result from the app's `cms.config.ts`:
 *
 *   export const models = defineModels({ shop: { config: shop, migrations: 'models/shop/server/db/migrations' } })
 *
 * Without it the app's `cms.config.ts` is the one model, as always.
 */
export function defineModels<T extends Record<string, CmsModelDef>>(models: T): CmsModels<T> {
  if (!models || typeof models !== 'object' || Array.isArray(models)) throw new Error('[tinyzoo] defineModels() takes an object of models by name.')
  for (const [name, def] of Object.entries(models)) {
    if (!MODEL_NAME.test(name)) throw new Error(`[tinyzoo] defineModels(): the model name "${name}" must be 1-40 characters of a-z, 0-9 and -, starting with a letter.`)
    if (name === DEFAULT_MODEL) throw new Error(`[tinyzoo] defineModels(): "${DEFAULT_MODEL}" is the model of the app's own cms.config.ts and cannot be a name here.`)
    if (!def || typeof def !== 'object' || !def.config || typeof def.config !== 'object') throw new Error(`[tinyzoo] defineModels(): the model "${name}" needs a \`config\`, the exports of its cms.config.`)
    if (Object.values(def.config).some(isCmsModels)) throw new Error(`[tinyzoo] defineModels(): the config of the model "${name}" exports defineModels() itself; models do not nest.`)
    if (typeof def.migrations !== 'string' || !def.migrations.trim()) throw new Error(`[tinyzoo] defineModels(): the model "${name}" needs \`migrations\`, its drizzle-kit migrations folder.`)
  }
  const out = { ...models } as CmsModels<T>
  Object.defineProperty(out, '__cms', { value: 'models', enumerable: false })
  return out
}

/**
 * Is this a `defineModels` value? A property check, never `instanceof`: the build reads
 * the config through jiti, which loads another copy of this module.
 *
 * @internal
 */
export function isCmsModels(v: unknown): v is CmsModels<Record<string, CmsModelDef>> {
  return !!v && typeof v === 'object' && (v as any).__cms === 'models'
}

const isEntityValue = (v: any): boolean => !!v && typeof v === 'object' && v.__cms === 'entity'

/**
 * The models of an app's config (its exports). Without `defineModels`, one model `default`
 * whose config is the app config itself. With it, the app's own exports are the model
 * `default` only when at least one of them is an entity (they come first), and the named
 * models follow in their order. `migrations` of `default` is null: it is `cms.migrations.dir`.
 *
 * @internal
 */
export function modelsOf(appConfig: Record<string, any>): { models: Map<string, { name: string; config: Record<string, any>; migrations: string | null }>; hasDefault: boolean } {
  const models = new Map<string, { name: string; config: Record<string, any>; migrations: string | null }>()
  const found = Object.entries(appConfig).filter(([, v]) => isCmsModels(v))
  if (!found.length) {
    models.set(DEFAULT_MODEL, { name: DEFAULT_MODEL, config: appConfig, migrations: null })
    return { models, hasDefault: true }
  }
  if (found.length > 1) throw new Error(`[tinyzoo] cms.config exports defineModels() more than once (${found.map(([key]) => `\`${key}\``).join(', ')}): a build has one set of models.`)
  const [key, declared] = found[0]!
  // The app's own exports, without the models themselves.
  const own = Object.fromEntries(Object.entries(appConfig).filter(([k]) => k !== key))
  const hasDefault = Object.values(own).some(isEntityValue)
  if (hasDefault) models.set(DEFAULT_MODEL, { name: DEFAULT_MODEL, config: own, migrations: null })
  for (const [name, def] of Object.entries(declared as Record<string, CmsModelDef>)) {
    models.set(name, { name, config: def.config as Record<string, any>, migrations: def.migrations })
  }
  return { models, hasDefault }
}

/** The server asset a model's migrations are bundled under: `cms-migrations` for `default` (as always). @internal */
export function modelMigrationsAsset(name: string): string {
  return name === DEFAULT_MODEL ? 'cms-migrations' : `cms-migrations-${name}`
}

/**
 * The plugins a build with these models registers, and what is wrong with them, if anything.
 *
 * One model: its plugins, as always. Several models (experimental): the union of their plugins,
 * in order of first appearance. A plugin in several models must have the same plan in each (the
 * same version and what it makes the build register); two plugins that are in the same models
 * keep their relative order. A plugin that is not in every model may only bring what can be
 * switched off per site at run time: components, texts, hooks, the graph, server handlers.
 * `partial` lists the models that lack each such plugin. Throws when one model's plugins
 * cannot be collected or planned (the error names the model).
 *
 * @internal
 */
export function modelPluginsUnion(models: Iterable<{ name: string; config: Record<string, any> }>): { plugins: CmsPlugin[]; partial: Map<string, string[]>; problem: string | null } {
  const list = [...models]
  const each = list.map((model) => {
    try {
      const plugins = collectPlugins(model.config)
      planPlugins(plugins)
      return { name: model.name, plugins }
    }
    catch (err: any) {
      throw new Error(`the plugins of the content model "${model.name}": ${err?.message ?? err}`, { cause: err })
    }
  })
  if (each.length < 2) return { plugins: each[0]?.plugins ?? [], partial: new Map(), problem: null }

  const first = new Map<string, { model: string; plugin: CmsPlugin; plan: string }>()
  const union: CmsPlugin[] = []
  for (const model of each) {
    for (const p of model.plugins) {
      const plan = JSON.stringify(planPlugins([p]))
      const seen = first.get(p.name)
      if (!seen) { first.set(p.name, { model: model.name, plugin: p, plan }); union.push(p); continue }
      if (seen.plan === plan) continue
      const same = seen.plugin.version === p.version
      return { plugins: union, partial: new Map(), problem: `the plugin "${p.name}" differs between the content models "${seen.model}" (${p.name}@${seen.plugin.version}) and "${model.name}" (${p.name}@${p.version}): `
        + (same ? 'the versions are equal, so it is registered with options that change what the build registers (pages, routes, texts…). ' : 'the build registers a plugin once, for all models that have it. ')
        + 'Use the same plugin, with the same options, in every model that has it.' }
    }
  }

  // Models that both have two plugins must list them in the same order.
  for (let i = 0; i < each.length; i++) {
    for (let j = i + 1; j < each.length; j++) {
      const mine = each[i]!.plugins.map((p) => p.name)
      const theirs = each[j]!.plugins.map((p) => p.name)
      const a = mine.filter((n) => theirs.includes(n))
      const b = theirs.filter((n) => mine.includes(n))
      const at = a.findIndex((n, k) => n !== b[k])
      if (at < 0) continue
      return { plugins: union, partial: new Map(), problem: `the plugins "${b[at]}" and "${a[at]}" are in a different order in the content model "${each[j]!.name}" than in "${each[i]!.name}" (${a.join(', ')} against ${b.join(', ')}): `
        + 'the build registers them once, so models that have both must list them in the same order.' }
    }
  }

  const partial = new Map<string, string[]>()
  for (const p of union) {
    const lacking = each.filter((m) => !m.plugins.some((q) => q.name === p.name)).map((m) => m.name)
    if (!lacking.length) continue
    partial.set(p.name, lacking)
    const plan = planPlugins([p])
    const brings = [
      plan.pages.length && 'admin pages', plan.navItems.length && 'nav items', plan.serverPlugins.length && 'Nitro server plugins',
      plan.appPlugins.length && 'app plugins', plan.dashboardWidgets.length && 'dashboard widgets', plan.entityPanels.length && 'entry panels',
      Object.keys(plan.fields).length && 'field renderers',
    ].filter(Boolean)
    if (brings.length) {
      return { plugins: union, partial, problem: `the plugin "${p.name}" is not in every content model (missing from ${lacking.map((n) => `"${n}"`).join(', ')}) but brings ${brings.join(', ')}: `
        + 'a plugin that only some models have may bring components, texts, hooks, the graph and server handlers only, because the other things cannot be switched off per site yet. '
        + 'Add the plugin to every model, or leave it out.' }
    }
  }

  try { planPlugins(union) }
  catch (err: any) { throw new Error(`the plugins of the content models together: ${err?.message ?? err}`, { cause: err }) }
  return { plugins: union, partial, problem: null }
}

/**
 * What is wrong with the plugins of these models, or null: see `modelPluginsUnion` for the rule.
 *
 * @internal
 */
export function modelPluginsProblem(models: Iterable<{ name: string; config: Record<string, any> }>): string | null {
  return modelPluginsUnion(models).problem
}
