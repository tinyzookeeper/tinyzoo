// The one app of the hosted templates: one build, every template's frontend in it. It is an
// enclosure of tinyzoo's designs module (tinyzoo/designs) that carries the templates: each
// template is a design whose folder stays where it is (templates/<id>) and extends the template
// kit's folder (templates/kit/designs.ts says what else a template brings: the stylesheet the
// templates share, one per look, its typefaces). A site is drawn in the design its content model
// names (cms.config.ts lists the models, designs.ts the designs; the two lists are the same).
//
// It runs in multi-tenant mode only: the app has no content model of its own. To work on one
// template: `pnpm dev photographer` (scripts/dev.mjs).
import { mergeFontOptions } from 'tinyzoo/designs'
import { enclosureFonts, KIT_MODULE, TEMPLATE_MODULES, TEMPLATE_TRANSPILE, templateDesign } from 'tinyzoo-template-kit/designs'
import { DESIGNS } from './designs'

// TZ_DESIGNS=photographer,wedding: a build or a development server with only these designs.
const only = process.env.TZ_DESIGNS?.split(',').map((id) => id.trim()).filter(Boolean)
const ids = Object.keys(DESIGNS).filter((id) => !only || only.includes(id))
if (only?.some((id) => !(id in DESIGNS))) throw new Error(`TZ_DESIGNS names a design this app does not have: ${only.filter((id) => !(id in DESIGNS)).join(', ')} (it has: ${Object.keys(DESIGNS).join(', ')})`)

const warnings: string[] = []
// Every design's typefaces, downloaded from Google at build time and served by the site itself.
// None is global: each family's @font-face rules go into the stylesheet of the look that names it,
// so a visitor loads only the faces of the look the site shows.
const fonts = mergeFontOptions(ids.map((id) => ({ id, value: enclosureFonts(DESIGNS[id]!) })), warnings)
for (const w of warnings) console.warn(`[tinyzoo] ${w}`)

export default defineNuxtConfig({
  extends: ['tinyzoo/layer'],
  modules: [...TEMPLATE_MODULES, 'tinyzoo/designs', KIT_MODULE],
  tinyzooDesigns: { designs: ids.map((id) => templateDesign(id, DESIGNS[id])) },
  build: { transpile: TEMPLATE_TRANSPILE },
  devtools: { enabled: false },
  // A folder of its own for each design's type check (scripts/typecheck.mjs), so checks can run side by side.
  ...(process.env.TZ_BUILD_DIR ? { buildDir: process.env.TZ_BUILD_DIR } : {}),
  // A server built into a folder of its own (TZ_OUTPUT_DIR), so a check never builds over the `.output` a running server uses.
  ...(process.env.TZ_OUTPUT_DIR ? { nitro: { output: { dir: process.env.TZ_OUTPUT_DIR } } } : {}),
  fonts,
  compatibilityDate: '2025-06-01',
})
