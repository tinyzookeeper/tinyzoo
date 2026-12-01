// Nitro gives each request its own copy of the runtime config (`useRuntimeConfig(event)`) and makes it
// by reading the environment again for every key of the config. A page drawn on the server asks
// tinyzoo's API about sixty times, each an internal request with its own event, so a template page
// spent about half its time there: 40 of 83 ms in the templates' shared app, 69 of 114 ms in a host
// with client designs too, whose config is three times bigger (their plugins' admin texts).
// The environment is read once, when the process starts (`useRuntimeConfig()` without an event, the
// same values); each request still gets its own copy to change, made only when something asks for it.
type Value = unknown

function copy(value: Value): Value {
  if (Array.isArray(value)) return value.map(copy)
  if (value && typeof value === 'object') {
    const out: Record<string, Value> = {}
    for (const key in value) out[key] = copy((value as Record<string, Value>)[key])
    return out
  }
  return value
}

export default defineNitroPlugin((nitroApp) => {
  const shared = useRuntimeConfig()
  const handle = nitroApp.h3App.handler
  nitroApp.h3App.handler = (event: any) => {
    const nitro = (event.context.nitro ||= { errors: [] })
    if (!('runtimeConfig' in nitro)) {
      let own: Value
      Object.defineProperty(nitro, 'runtimeConfig', {
        configurable: true,
        enumerable: true,
        get: () => (own ??= copy(shared)),
        set: (value: Value) => { own = value },
      })
    }
    return handle(event)
  }
})
