import { brandFileUrl, type CmsAdminTheme } from 'tinyzoo'
import { MAIL_COLORS, type MailBrand } from './layout'

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

/**
 * A website's brand in its e-mails, from the admin's theme; the logo's address is made
 * absolute with `base` (null: the name as a bold wordmark). The button in the accent's light
 * colour (tinyzoo's charcoal and white without one), the written-out links in the accent as
 * text, the boxes in the accent's lightest shade (a quiet grey for the default mono look).
 * Only hexes reach the style.
 */
export function siteMailBrand(theme: CmsAdminTheme, site: string, base: string | null): MailBrand {
  const scheme = theme.accent.light
  const accent = theme.accent
  const coloured = accent.kind === 'brand' || accent.preset !== 'mono'
  const tint = coloured ? scheme.ramp?.['50'] : null
  return {
    site,
    // `files.full` is null when the server could not read the full logo: the name, not a broken picture.
    logoUrl: theme.logo.full && base && theme.logo.files?.full !== null ? base + brandFileUrl('full-email.png', theme) : null,
    primary: HEX.test(scheme.primary) ? scheme.primary : MAIL_COLORS.charcoal,
    onPrimary: HEX.test(scheme.onPrimary) ? scheme.onPrimary : MAIL_COLORS.white,
    link: HEX.test(scheme.text) ? scheme.text : HEX.test(scheme.primary) ? scheme.primary : MAIL_COLORS.charcoal,
    tint: tint && HEX.test(tint) ? tint : MAIL_COLORS.plainTint,
  }
}
