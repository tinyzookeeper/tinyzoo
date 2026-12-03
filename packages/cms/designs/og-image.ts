// Share images of an enclosure (nuxt-og-image), tinyzoo's designs module (experimental).
//
// 1. nuxt-og-image works on a share-image component only when the component's file lies in a folder it
//    registered itself: it reads the typefaces and weights the component uses (the font list of each
//    picture, and the static TTF copies Satori needs), turns its classes into styles and inlines its
//    public pictures. It registers `<layer>/components/OgImage` for every layer at its setup, and
//    `<dir>/OgImage` for every components folder Nuxt is told about. A design's share images are
//    registered by this module straight from `<design>/app/components/OgImage` (the design's other
//    components must not become the app's), so nuxt-og-image never knew the folder: every picture fell
//    back to "every typeface of the build, weight 400 only". `showShareImagesToOgImage` hands it each
//    design's components folder for the moment it looks, and takes the folder out again before Nuxt
//    reads it, so only the share images are registered (by this module, as before).
// 2. A share image whose typefaces nuxt-og-image cannot read from the file (a bound `:style`) loads
//    every typeface of the build, the other designs' as well. Their files answer 404 on this site
//    (only their own designs' sites may read them: assets.ts), so each picture made two requests per
//    file for nothing and logged a warning for each. `ogFontFilesCode` puts a guard in front of
//    nuxt-og-image's font reader that skips such a file without a request (runtime/server/assets.ts).

/** The module of nuxt-og-image that reads a font file (from the app's own address, then in-process). */
export const OG_FONT_FILES = '#og-image-virtual/public-assets.mjs'
/** Where the guard finds nuxt-og-image's own reader. */
export const OG_FONT_FILES_ORIGINAL = '#tz-enclosure/og-font-files'

/** Marks the folders handed to nuxt-og-image only, so they can be taken out again. */
const ONLY_FOR_OG_IMAGE = '__tzOnlyForOgImage'

interface HooksLike {
  hook: (name: any, fn: (...args: any[]) => any) => unknown
}

/**
 * Lets nuxt-og-image find the designs' share images. `componentDirs` are the designs' components
 * folders that hold an `OgImage` folder. Must run before nuxt-og-image is set up (the designs module
 * comes first in the host's modules), so this hook runs before its own; the second hook, added once
 * the modules are set up, runs after it and takes the folders out before Nuxt scans the list.
 */
export function showShareImagesToOgImage(nuxt: HooksLike, componentDirs: string[]): void {
  if (!componentDirs.length) return
  nuxt.hook('components:dirs', (dirs: unknown[]) => {
    for (const path of componentDirs) dirs.push({ path, ignore: ['**/*'], [ONLY_FOR_OG_IMAGE]: true })
  })
  nuxt.hook('modules:done', () => {
    nuxt.hook('components:dirs', (dirs: unknown[]) => {
      for (let i = dirs.length - 1; i >= 0; i--) {
        const d = dirs[i]
        if (d && typeof d === 'object' && (d as Record<string, unknown>)[ONLY_FOR_OG_IMAGE]) dirs.splice(i, 1)
      }
    })
  })
}

/**
 * The module that takes the place of nuxt-og-image's font reader: the same `resolve(event, font)`,
 * which skips (answers nothing for) a file the request's site may not read.
 */
export function ogFontFilesCode(runtime: string): string {
  return [
    `import { resolve as __ogResolve } from ${JSON.stringify(OG_FONT_FILES_ORIGINAL)}`,
    `import { guardOgFontFiles } from ${JSON.stringify(`${runtime}/server/assets`)}`,
    'export const resolve = guardOgFontFiles(__ogResolve)',
    '',
  ].join('\n')
}

/**
 * Puts the guard in front of nuxt-og-image's font reader in Nitro's virtual modules (its own
 * module moves to OG_FONT_FILES_ORIGINAL). False when nuxt-og-image has no reader there.
 */
export function guardOgFontReader(virtual: Record<string, unknown>, runtime: string): boolean {
  const original = virtual[OG_FONT_FILES]
  if (original === undefined || virtual[OG_FONT_FILES_ORIGINAL] !== undefined) return false
  virtual[OG_FONT_FILES_ORIGINAL] = original
  virtual[OG_FONT_FILES] = () => ogFontFilesCode(runtime)
  return true
}
