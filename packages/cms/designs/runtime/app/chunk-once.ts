// Fetch a chunk once, but only keep a fetch that worked: a failed one (a network blip, a deploy
// that took the old file away) is forgotten, so asking again tries again. No Nuxt imports here, so
// it can be tested on its own.
export function chunkLoader<T>(importer: (url: string) => Promise<T>, onError?: (error: unknown, url: string) => void): (url: string) => Promise<T> {
  const kept = new Map<string, Promise<T>>()
  return (url) => {
    let load = kept.get(url)
    if (!load) {
      load = importer(url)
      kept.set(url, load)
      load.catch((error) => {
        if (kept.get(url) === load) kept.delete(url)
        onError?.(error, url)
      })
    }
    return load
  }
}
