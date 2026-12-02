// The hosted templates as designs of tinyzoo's designs module (`tinyzoo/designs`, an enclosure).
// A template is a design like a custom site's: its own folder, with the kit's folder as the layer it
// extends (the pages, the layout, app.vue, error.vue, the kit's components and helpers, its server
// middleware). What only templates have is said here:
//
//  - one stylesheet every template shares (styles/templates.css: Tailwind, Nuxt UI and every
//    template's utilities), linked on every template's pages and on no other design's;
//  - a stylesheet per look (app/assets/css/<look>.css), a named stylesheet of the design that the
//    kit links itself on that look's pages (useLookHead);
//  - its typefaces (fonts.ts), not global: @nuxt/fonts writes a family's faces into the look's
//    stylesheet that names it, as the template declares them (another template may name the same
//    family with other weights).
//
// Used by the one app (templates/app/nuxt.config.ts) and by `tinyzoo host build` for a host list
// that names templates. Paths are absolute, from wherever the kit's folder is.
import { existsSync, readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { DesignFonts } from './fonts'

export const kitDir = dirname(fileURLToPath(import.meta.url))
/** The stylesheet every template shares in an enclosure. */
export const TEMPLATES_STYLESHEET = join(kitDir, 'styles', 'templates.css')
/** The kit's Nuxt module: an enclosure that carries templates lists it (module.ts). */
export const KIT_MODULE = join(kitDir, 'module.ts')

const isDir = (p: string) => existsSync(p) && statSync(p).isDirectory()

/** A template's looks: the folders of its app/components but `global` (and nuxt-og-image's `OgImage`). */
export function lookIds(root: string): string[] {
  const dir = join(root, 'app', 'components')
  return isDir(dir) ? readdirSync(dir).filter((n) => isDir(join(dir, n)) && n !== 'global' && n !== 'OgImage').sort() : []
}

/** The designs-module entry of one template (`tinyzooDesigns.designs`). */
export function templateDesign(id: string, fonts?: DesignFonts, templatesDir = dirname(kitDir)) {
  const root = join(templatesDir, id)
  return {
    id,
    root,
    layers: [kitDir],
    css: [TEMPLATES_STYLESHEET],
    stylesheets: Object.fromEntries(lookIds(root).map((look) => [look, join(root, 'app', 'assets', 'css', `${look}.css`)])),
    ...(fonts ? { fonts: enclosureFonts(fonts) } : {}),
  }
}

/**
 * A template's typefaces as an enclosure carries them: not global (each family's faces go into
 * the look's stylesheet that names it) and not preloaded. Several templates' are put together by
 * tinyzoo's `mergeFontOptions`.
 */
export function enclosureFonts(d: DesignFonts) {
  return {
    families: d.families.map((f) => ({ ...f, global: false })),
    ...(d.variableAxis ? { google: { experimental: { variableAxis: d.variableAxis } } } : {}),
    defaults: { preload: false },
  }
}

/** What an enclosure carrying templates needs besides their entries: the Nuxt modules and the packages to transpile. */
export const TEMPLATE_MODULES = ['@nuxt/ui', 'nuxt-auth-utils']
export const TEMPLATE_TRANSPILE = ['@tinyzoo/client', 'tinyzoo-template-kit']
