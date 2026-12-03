// Which public files only some designs' sites may fetch (the file `.output/designs/_assets.json`,
// written by the designs module when the server is built: ../../assets.ts). A request for such a
// file on another design's site (or on no site) answers 404 as a file that does not exist would.
// Nitro's static handler is the first handler of the server and cannot be reached by a request hook
// (h3 puts the path back for every handler), so the module wraps it when the server is built.
import { readFileSync } from 'node:fs'
import { createError, eventHandler, removeResponseHeader, type EventHandler } from 'h3'
import { useRuntimeConfig } from '#imports'
import { enclosureDesignOf } from './state'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ASSET_OWNERS, assetAllowed, type AssetOwners } from '../../assets'

let loaded: AssetOwners | null | undefined
let reported = false

/** The table of the built server, or null (development, or a build without designs' own files). */
export function assetOwnersOfBuild(): AssetOwners | null {
  if (loaded !== undefined) return loaded
  try {
    // The built server's own folder (.output/server): Nitro's entry keeps its import.meta here.
    const entry = (globalThis as any)._importMeta_?.url as string | undefined
    const file = resolve(entry ? dirname(fileURLToPath(entry)) : process.cwd(), '..', 'designs', ASSET_OWNERS)
    loaded = JSON.parse(readFileSync(file, 'utf8')) as AssetOwners
  }
  catch {
    loaded = null
    // A built server cannot say whose a file is without its table: it answers 404 for the build's files (mayFetchAsset).
    if (!import.meta.dev && !reported) {
      reported = true
      console.error(`[tinyzoo] designs/${ASSET_OWNERS} is missing or unreadable next to the built server: every file of the build's assets folder answers 404 until it is there`)
    }
  }
  return loaded
}

export function mayFetchAsset(pathname: string, design: string, baseURL: string, assetsDir: string): boolean {
  return assetAllowed(assetOwnersOfBuild() ?? undefined, pathname, design, baseURL, import.meta.dev ? undefined : assetsDir)
}

type FontFileReader = (event: any, font: { src?: string, localPath?: string } & Record<string, any>) => Promise<unknown>

/**
 * nuxt-og-image's font reader (`resolve(event, font)`), which skips a file the request's site may not
 * read: it answers nothing, as nuxt-og-image's reader does for a file it cannot use, instead of asking
 * the app for it twice (its own address, then in-process) and getting 404 both times. The same rule as
 * the static handler's (guardStatic), so a file is skipped only where it would answer 404.
 */
export function guardOgFontFiles(read: FontFileReader): FontFileReader {
  return (event, font) => {
    const path = font?.src || font?.localPath
    if (typeof path === 'string' && path) {
      const app = useRuntimeConfig(event).app as { baseURL?: string, buildAssetsDir?: string } | undefined
      if (!mayFetchAsset(path, enclosureDesignOf(event), String(app?.baseURL || '/'), String(app?.buildAssetsDir || '/_nuxt/'))) return Promise.resolve(null)
    }
    return read(event, font)
  }
}

/** Nitro's static handler, answering 404 (as for any file under the build's assets that is not there) for a file the request's site may not read. */
export function guardStatic(handler: EventHandler): EventHandler {
  return eventHandler((event) => {
    if (event.method === 'GET' || event.method === 'HEAD') {
      const app = useRuntimeConfig(event).app as { baseURL?: string, buildAssetsDir?: string } | undefined
      const base = String(app?.baseURL || '/')
      if (!mayFetchAsset(event.path || '/', enclosureDesignOf(event), base, String(app?.buildAssetsDir || '/_nuxt/'))) {
        removeResponseHeader(event, 'Cache-Control')
        throw createError({ statusCode: 404 })
      }
    }
    return handler(event)
  })
}
