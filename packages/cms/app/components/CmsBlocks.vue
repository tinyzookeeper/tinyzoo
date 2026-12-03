<script setup lang="ts">
// A page's blocks on the website, each drawn by the site's own component, by name:
// a block of type `hero` → <BlockHero :block="…" />, `text` → <BlockText>, and so on
// (components/blocks/Hero.vue gives BlockHero with Nuxt's default naming). A block
// with no component yet is skipped, with a note in development. Only a type spelled
// the way a definition spells it is drawn (not `Hero`, `_hero`, `-hero`), so a stray
// type never lands on the component of a known one.
//
//   <CmsBlocks :blocks="page.sections" />
//   <CmsBlocks :blocks="page.sections" prefix="Section" />   // → <SectionHero>
import { defineComponent, Fragment, getCurrentInstance, h, inject, onBeforeUnmount, onMounted, onUpdated, resolveDynamicComponent, shallowRef, watch } from 'vue'
import type { ComponentPublicInstance, PropType } from 'vue'
import type { CmsBlock } from '../../src/blocks'
import type { CmsBlocksProps } from '../../src/frontend'
import { cmsBuilderBlocks, cmsBuilderInstances, cmsBuilderMarkers, cmsBuilderOn, cmsBuilderWords } from '../builder/state'

// In an enclosure a design provides its prefix (`AlphaBlock…`); outside one nothing is provided.
const designPrefix = inject<string>('tinyzoo:blocks-design', '')
const props = withDefaults(defineProps<CmsBlocksProps>(), { prefix: 'Block' })
const pascal = (s: string) => s.replace(/(^|[-_])(\w)/g, (_m, _s, c: string) => c.toUpperCase())
// The app's global components, for a list read outside a render: the editor in the preview reads it when it
// marks the blocks, and a design that keeps a copy of its content changes it with no render of its own, where
// resolveDynamicComponent finds nothing (no component is rendering) and every block would be left out.
const appComponents = getCurrentInstance()?.appContext.components ?? {}
function componentFor(type: string) {
  if (!renderableBlockType(type)) return null
  const name = designPrefix + props.prefix + pascal(type)
  const c = appComponents[name] ?? resolveDynamicComponent(name)
  if (typeof c === 'string') {
    if (import.meta.dev) console.warn(`[CmsBlocks] no component "${name}" for block type "${type}" (add components/${props.prefix.toLowerCase()}s/${pascal(type)}.vue and make it global)`)
    return null
  }
  return c
}
const blocks = freshBlocks()
const items = computed(() => (blocks.value ?? []).map((block, index) => ({ block, index, is: componentFor(block.type) })).filter((x) => x.is))

/**
 * The page's blocks as the preview last loaded them, while the editor in the preview is on. A design that
 * keeps a copy of its content (`return data.value` from a composable) hands <CmsBlocks> the list it loaded
 * first, also after the preview loaded the form's changes again: the list is then taken from where Nuxt keeps
 * what it loaded (the same answer of the content API, so the same shape), at the place it was found. Only
 * when the design's list is still the one found there first; a design that draws a list of its own making
 * (other objects) is never matched, and off the preview nothing of this runs.
 */
function freshBlocks() {
  const nuxtApp = useNuxtApp() as unknown as { _asyncData?: Record<string, { data: { value: unknown } } | undefined> }
  let found: { key: string; path: (string | number)[]; list: readonly CmsBlock[]; given: readonly CmsBlock[] } | null = null
  const at = (value: unknown, path: (string | number)[]) => path.reduce<unknown>((v, k) => (v && typeof v === 'object' ? (v as Record<string | number, unknown>)[k] : undefined), value)
  /** Where the list given is in what Nuxt loaded (the same array), or null. */
  function locate(given: readonly CmsBlock[]): typeof found {
    const seen = new Set<unknown>()
    let budget = 4000
    let hit: (string | number)[] | null = null
    const walk = (v: unknown, path: (string | number)[], depth: number) => {
      if (hit || !v || typeof v !== 'object' || depth > 6 || seen.has(v) || --budget < 0) return
      seen.add(v)
      if (v === given) { hit = path; return }
      if (Array.isArray(v)) v.forEach((x, i) => walk(x, [...path, i], depth + 1))
      else for (const [k, x] of Object.entries(v)) walk(x, [...path, k], depth + 1)
    }
    for (const [key, entry] of Object.entries(nuxtApp._asyncData ?? {})) {
      walk(entry?.data.value, [], 0)
      if (hit) return { key, path: hit, list: given, given }
    }
    return null
  }
  return computed<readonly CmsBlock[] | null | undefined>(() => {
    const given = props.blocks
    if (!cmsBuilderOn.value || !given?.length) return given
    try {
      if (!found || found.given !== given) found = locate(given)
      if (!found) return given
      const now = at(nuxtApp._asyncData?.[found.key]?.data.value, found.path)
      if (Array.isArray(now) && now !== found.list && now.every((b) => b && typeof b === 'object' && typeof b.id === 'string')) found.list = now as CmsBlock[]
      return found.list
    }
    catch {
      return given
    }
  })
}

// The editor in the preview finds a block's element by these attributes. They are written
// only once the preview has switched the tool on, so a visitor's page never carries them.
// A block whose component has several elements at its root (a fragment) has each of them
// marked, and the tool draws around them together. One that draws no element at all (a list of a
// site's entries with nothing to show) gets a calm placeholder with its name while the tool is on, so
// it can be selected, moved and deleted; a visitor never sees it.
const listId = String(getCurrentInstance()?.uid)
const instances = new Map<string, Element | ComponentPublicInstance>()
function keep(id: string, instance: Element | ComponentPublicInstance | null) {
  if (instance) instances.set(id, instance)
  else instances.delete(id)
}
/** The elements a block's component draws at its root: its one element, or those of its fragment. */
function rootElements(instance: Element | ComponentPublicInstance | undefined): Element[] {
  if (!instance) return []
  if (!('$el' in instance)) return instance.nodeType === 1 ? [instance] : []
  const el = instance.$el as Node | null
  if (el?.nodeType === 1) return [el as Element]
  // A fragment: Vue keeps the nodes between its start and its end anchor.
  const tree = (instance.$ as { subTree?: { type: unknown; el: Node | null; anchor: Node | null } }).subTree
  if (!tree || tree.type !== Fragment || !tree.el || !tree.anchor) return []
  const out: Element[] = []
  for (let n = tree.el.nextSibling; n && n !== tree.anchor; n = n.nextSibling) if (n.nodeType === 1) out.push(n as Element)
  return out
}
/** The blocks that draw nothing, while the tool is on. */
const blank = shallowRef<ReadonlySet<string>>(new Set())
/** The keys this list put in `cmsBuilderBlocks`, to take them out again. */
let kept = new Set<string>()
function mark() {
  if (!cmsBuilderOn.value) return
  const none = new Set<string>()
  const now = new Set<string>()
  for (const x of items.value) {
    // The block's values, for a text the editor finds by itself (it compares the page's text with them).
    const key = `${listId}\n${x.block.id}`
    cmsBuilderBlocks.set(key, x.block as Record<string, unknown>)
    now.add(key)
    // Its component, for what it loads from elsewhere (since 2f).
    const instance = instances.get(x.block.id)
    if (instance && '$' in instance) cmsBuilderInstances.set(key, instance.$)
    else cmsBuilderInstances.delete(key)
    const els = rootElements(instance)
    if (!els.length && instances.has(x.block.id)) none.add(x.block.id)
    for (const el of els) {
      el.setAttribute('data-cms-block', x.block.id)
      el.setAttribute('data-cms-block-type', x.block.type)
      el.setAttribute('data-cms-block-list', listId)
    }
  }
  for (const key of kept) {
    if (now.has(key)) continue
    cmsBuilderBlocks.delete(key)
    cmsBuilderInstances.delete(key)
  }
  kept = now
  if (none.size !== blank.value.size || [...none].some((id) => !blank.value.has(id))) blank.value = none
}
const BLANK = 'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:0.2rem;box-sizing:border-box;min-height:5rem;width:min(100% - 2rem, 72rem);margin:1.5rem auto;padding:1rem;border:1.5px dashed color-mix(in srgb, currentColor 26%, transparent);border-radius:10px;text-align:center;font:500 0.875rem/1.4 system-ui,sans-serif;color:inherit'
/** The placeholder of a block that draws nothing (only while the tool is on). */
const Blank = defineComponent({
  props: { block: { type: Object as PropType<CmsBlock>, required: true }, list: { type: String, required: true } },
  setup(p) {
    return () => h('div', { 'style': BLANK, 'aria-hidden': 'true', 'data-cms-blank': '', 'data-cms-block': p.block.id, 'data-cms-block-type': p.block.type, 'data-cms-block-list': p.list }, [
      h('span', { style: 'opacity:0.75' }, cmsBuilderWords.value.names[p.block.type] ?? p.block.type),
      cmsBuilderWords.value.blank ? h('span', { style: 'font-size:0.8125rem;opacity:0.5' }, cmsBuilderWords.value.blank) : null,
    ])
  },
})
// One list for the template, with the placeholders in it only while the tool is on: off, it is the
// blocks alone and the page's HTML is what it was before the tool (no empty comment for a placeholder).
const entries = computed(() => {
  if (!cmsBuilderOn.value || !blank.value.size) return items.value.map((x) => ({ key: x.block.id, is: x.is, props: { block: x.block, index: x.index }, id: x.block.id }))
  return items.value.flatMap((x) => {
    const own = { key: x.block.id, is: x.is, props: { block: x.block, index: x.index } as Record<string, unknown>, id: x.block.id as string | null }
    return blank.value.has(x.block.id) ? [own, { key: `${x.block.id}:blank`, is: Blank, props: { block: x.block, list: listId }, id: null }] : [own]
  })
})
onMounted(() => {
  mark()
  cmsBuilderMarkers.add(mark)
})
onBeforeUnmount(() => {
  cmsBuilderMarkers.delete(mark)
  for (const key of kept) {
    cmsBuilderBlocks.delete(key)
    cmsBuilderInstances.delete(key)
  }
})
onUpdated(mark)
watch(cmsBuilderOn, mark, { flush: 'post' })
</script>

<template>
  <component :is="x.is" v-for="x in entries" :key="x.key" :ref="(i: any) => x.id && keep(x.id, i)" v-bind="x.props" />
</template>
