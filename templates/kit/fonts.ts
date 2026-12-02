// The typefaces of a design's looks (templates/<id>/fonts.ts).
//
// In a template's own build the families are `global`: their @font-face rules go into every
// page. An enclosure carries many designs' families, so there they are not global (designs.ts,
// `enclosureFonts`): @nuxt/fonts writes a family's @font-face rules into the stylesheet that names
// it (in `font-family` or a `--font-*` variable), which is the look's own file. A visitor loads
// only the faces of the look the site shows. Several designs' settings are put together by
// tinyzoo's `mergeFontOptions` (tinyzoo/designs).

export interface FontFamily {
  name: string
  provider: 'google'
  /** Static weights (`[400, 700]`) or one range of a variable face (`['300 500']`). */
  weights: (number | string)[]
  styles?: ('normal' | 'italic')[]
}

export interface DesignFonts {
  families: FontFamily[]
  /** Axes beyond weight, asked of Google: `{ Archivo: { wdth: [['62', '125']] } }`. */
  variableAxis?: Record<string, Record<string, [string, string][]>>
}

/** A design's families as its own build declares them: global, so their faces are in every page as before. */
export function ownFonts(d: DesignFonts) {
  return {
    families: d.families.map((f) => ({ ...f, global: true })),
    ...(d.variableAxis ? { google: { experimental: { variableAxis: d.variableAxis } } } : {}),
  }
}
