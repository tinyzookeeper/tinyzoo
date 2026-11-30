// A design's layouts are registered as `<design>--<name>`: a page of the design that asks for
// `default` (or names none) gets its design's `default`. Layouts the design does not have (the
// admin's) are left as they are.
import { defineNuxtRouteMiddleware } from '#imports'
import { layouts } from '#tz-enclosure/designs'
import { currentDesignId } from './state'

export default defineNuxtRouteMiddleware((to) => {
  const id = currentDesignId()
  const own = id ? layouts[id] : undefined
  if (!own?.length) return
  const want = to.meta.layout ?? 'default'
  if (typeof want === 'string' && own.includes(want)) to.meta.layout = `${id}--${want}` as any
})
