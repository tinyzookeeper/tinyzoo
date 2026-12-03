// The editor in the preview, for a design that draws a page's blocks with a loop of its own instead of
// <CmsBlocks> (`<component :is="…" v-for="block in page.sections" :block="block" />`): its blocks are found
// in the page's components and marked as <CmsBlocks> marks its own, so they are selected, moved, typed in
// and deleted the same way. A block is a component given one of the page's blocks as a prop: an object
// with the `id` of a block in the form's values and a `type` the admin knows. Nothing of this runs outside
// the admin's preview with the tools on; a block <CmsBlocks> marked is left as it is.
import { Fragment } from 'vue'
import type { ComponentInternalInstance, VNode } from 'vue'
import { cmsBuilderBlocks, cmsBuilderInstances } from './state'

/**
 * The ids of every block in the form's values (at any depth), with the block's values and the list it is in:
 * the field that holds it, named from the top (`sections`), or from the block that holds it (`<id>.items`).
 */
export function cmsDraftBlocks(data: unknown, types: ReadonlySet<string>): Map<string, Record<string, unknown>> {
  return new Map([...cmsDraftBlockLists(data, types)].map(([id, x]) => [id, x.block]))
}

export function cmsDraftBlockLists(data: unknown, types: ReadonlySet<string>): Map<string, { block: Record<string, unknown>; list: string }> {
  const out = new Map<string, { block: Record<string, unknown>; list: string }>()
  const seen = new Set<unknown>()
  const isBlock = (o: Record<string, unknown>) => typeof o.id === 'string' && !!o.id && typeof o.type === 'string' && types.has(o.type)
  const walk = (v: unknown, where: string, depth: number) => {
    if (!v || typeof v !== 'object' || depth > 12 || seen.has(v)) return
    seen.add(v)
    if (Array.isArray(v)) {
      for (const x of v) walk(x, where, depth + 1)
      return
    }
    const o = v as Record<string, unknown>
    const block = isBlock(o)
    if (block) out.set(o.id as string, { block: o, list: where })
    for (const [k, x] of Object.entries(o)) walk(x, block ? `${o.id as string}.${k}` : where ? `${where}.${k}` : k, depth + 1)
  }
  walk(data, '', 0)
  return out
}

/** The block a component is given as a prop, when it is one of the page's blocks. */
export function cmsBlockProp(props: Record<string, unknown> | null | undefined, blocks: ReadonlyMap<string, unknown>): Record<string, unknown> | null {
  if (!props) return null
  for (const v of Object.values(props)) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) continue
    const id = (v as { id?: unknown }).id
    if (typeof id === 'string' && blocks.has(id) && typeof (v as { type?: unknown }).type === 'string') return v as Record<string, unknown>
  }
  return null
}

/** The elements a component draws at its root: its one element, or those of its fragment. */
function rootElements(instance: ComponentInternalInstance): Element[] {
  const tree = instance.subTree as VNode | null
  if (!tree) return []
  const el = tree.el as Node | null
  if (tree.type !== Fragment) {
    if (el?.nodeType === 1) return [el as Element]
    // A component drawing another component at its root: that one's element.
    return tree.component ? rootElements(tree.component) : []
  }
  if (!el || !tree.anchor) return []
  const out: Element[] = []
  for (let n = (el as Node).nextSibling; n && n !== tree.anchor; n = n.nextSibling) if (n.nodeType === 1) out.push(n as Element)
  return out
}

/**
 * The page's root component. Vue keeps it on the app only in development; in production the element the app
 * is mounted in keeps the rendered tree (`_vnode`).
 */
export function cmsVueRoot(): ComponentInternalInstance | null {
  type Mounted = { _vnode?: VNode; __vue_app__?: { _instance?: ComponentInternalInstance | null } }
  // Nuxt mounts in #__nuxt (its `rootId`, which a site may change); Vue marks a container it mounted itself.
  const el = ([document.getElementById('__nuxt'), document.querySelector('[data-v-app]'), ...Array.from(document.querySelectorAll('body > *'))] as unknown as (Mounted | null)[])
    .find((x) => x?._vnode?.component || x?.__vue_app__?._instance)
  return el?._vnode?.component ?? el?.__vue_app__?._instance ?? null
}

let kept = new Set<string>()
let types: ReadonlySet<string> = new Set()

/** The block types the admin knows (their names): only these are taken for blocks. */
export function setOwnBlockTypes(names: Iterable<string>) {
  types = new Set(names)
}

/**
 * Find the blocks a design draws with its own loop, and mark them. Called whenever the page's elements change.
 * `values`: the entry's values as the form last sent them, else as the page loaded them.
 */
export function markOwnBlocks(values: unknown) {
  const root = cmsVueRoot()
  if (!root || !types.size) return
  const lists = cmsDraftBlockLists(values, types)
  if (!lists.size) return
  const blocks = new Map([...lists].map(([id, x]) => [id, x.block]))
  const now = new Set<string>()
  let budget = 20000
  // `claimed`: the blocks of the components around this one (a block's component handing its block on to
  // a part of its own is the same block, not one inside it).
  const visitVNode = (vnode: VNode | null | undefined, parent: ComponentInternalInstance, claimed: ReadonlySet<string>) => {
    if (!vnode || --budget < 0) return
    if (vnode.component) return visit(vnode.component, parent, claimed)
    const suspense = (vnode as unknown as { suspense?: { activeBranch?: VNode | null } }).suspense
    if (suspense) visitVNode(suspense.activeBranch, parent, claimed)
    if (Array.isArray(vnode.children)) for (const child of vnode.children) if (child && typeof child === 'object') visitVNode(child as VNode, parent, claimed)
  }
  const visit = (instance: ComponentInternalInstance, parent: ComponentInternalInstance | null, claimed: ReadonlySet<string>) => {
    if (--budget < 0) return
    const found = parent ? cmsBlockProp(instance.props, blocks) : null
    const block = found && !claimed.has(found.id as string) ? found : null
    if (block) claimed = new Set([...claimed, block.id as string])
    if (block) {
      const els = rootElements(instance)
      // <CmsBlocks> marked it already: its own list stands.
      if (els.length && !els.some((el) => el.hasAttribute('data-cms-block') && !el.hasAttribute('data-cms-own'))) {
        // The list the block is in, by where it is in the values: the blocks of one loop are siblings, also
        // when the design wraps each of them in a component of its own.
        const list = `own-${lists.get(block.id as string)?.list ?? parent!.uid}`
        const id = block.id as string
        const key = `${list}\n${id}`
        cmsBuilderBlocks.set(key, block)
        cmsBuilderInstances.set(key, instance)
        now.add(key)
        for (const el of els) {
          if (el.getAttribute('data-cms-block') !== id) el.setAttribute('data-cms-block', id)
          if (el.getAttribute('data-cms-block-type') !== block.type) el.setAttribute('data-cms-block-type', block.type as string)
          if (el.getAttribute('data-cms-block-list') !== list) el.setAttribute('data-cms-block-list', list)
          el.setAttribute('data-cms-own', '')
        }
      }
    }
    visitVNode(instance.subTree, instance, claimed)
  }
  visit(root, null, new Set())
  for (const key of kept) {
    if (now.has(key)) continue
    cmsBuilderBlocks.delete(key)
    cmsBuilderInstances.delete(key)
  }
  kept = now
}
