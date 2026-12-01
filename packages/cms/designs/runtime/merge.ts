// How a design's app.config meets the shared one: the way Nuxt merges a site's app.config over
// its layers' in the site's own build (defu): the design's value wins, a value it leaves out
// (undefined or null) comes from the shared one, objects merge key by key, and arrays are the
// design's items followed by the shared ones. So a site's app config in an enclosure is the one
// it has alone.
type Obj = Record<string, any>
const isPlain = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null)

function over(design: Obj, base: Obj): Obj {
  const out: Obj = { ...base }
  for (const [key, value] of Object.entries(design)) {
    if (value === undefined || value === null) continue
    const had = out[key]
    if (Array.isArray(value) && Array.isArray(had)) out[key] = [...value, ...had]
    else if (isPlain(value) && isPlain(had)) out[key] = over(value, had)
    else out[key] = value
  }
  return out
}

/** The data of an object, copied (plain objects and arrays; anything else, such as a Date or a class instance, is kept as it is). */
function copy<V>(value: V): V {
  if (Array.isArray(value)) return value.map(copy) as V
  if (isPlain(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, copy(v)])) as V
  return value
}

/**
 * The design's values over the shared ones. The result is a copy all the way down: the design's
 * defaults are one object for every site of the design, and the shared app config is the process's,
 * so a change made to one site's app config (updateAppConfig, a plugin) must not reach another's.
 */
export function designOver(design: Obj, base: Obj): Obj {
  return copy(over(design, base))
}

/** Put `merged` into `target` in place (the app's app config object, reactive in the browser). */
export function replaceInPlace(target: Obj, merged: Obj): void {
  for (const key of Object.keys(target)) if (!(key in merged)) delete target[key]
  for (const [key, value] of Object.entries(merged)) target[key] = value
}
