import { EMAIL_CHANGE_TTL_MS, EMAIL_REVERT_TTL_MS, INVITE_TTL_MS } from './cmsAuth'
import { cmsAdminSettings } from './cmsAdminTheme'
import { maskEmail } from './cmsEmailChangeRules'
import { resolveRole, resolveText, type CmsAdminTheme } from 'tinyzoo'
import { emailChangedMail, emailConfirmMail, emailInUseMail, emailRequestedMail, emailRevertedMail, emailSetMail, inviteMail, resetMail, ROLE_NAMES, type SiteMailContext } from '../mail/adminEmails'
import { hostOf, type MailBrand } from '../mail/layout'
import { siteMailBrand } from '../mail/siteBrand'

// The emails the CMS sends: an invitation, a password-reset link, and the ones about a
// change of email address (the link to the new address, notices to the old one). Czech,
// English and German, chosen by the recipient's interface language (or the admin's default).
// The words and the letters are in ../mail/adminEmails.ts and ../mail/layout.ts (plain
// functions); this file gives them the site of the request that sends the email.
//
// They carry the client's brand from the admin's theme (cmsAdminSettings, for the request
// that sends the email: a per-site theme would come from it): the site's name, the full logo
// at the top (as PNG, GET /api/cms/_brand/full-email.png, because Gmail and Outlook do not
// show SVG) or the name as a bold wordmark, the button in the brand colour and a light tint
// of it for boxes. From shows the site's name. Never tinyzoo's signature.

type Locale = 'cs' | 'en' | 'de'

const SUPPORTED: Locale[] = ['cs', 'en', 'de']

/**
 * The language of the person whose request this is: the language they chose in the admin
 * (the `cms_admin_locale` cookie), else the first of their browser's languages we write
 * in (Accept-Language, by weight). Null when neither says. Used when the recipient has no
 * saved language: a reset link goes to whoever asked, in their language, and an
 * invitation in the inviting administrator's.
 */
export function requestLocale(event: any): Locale | null {
  const pick = (code: string): Locale | null => {
    const base = code.trim().toLowerCase().split('-')[0] as Locale
    return SUPPORTED.includes(base) ? base : null
  }
  const chosen = pick(String(getCookie(event, 'cms_admin_locale') ?? ''))
  if (chosen) return chosen
  const header = String(getRequestHeader(event, 'accept-language') ?? '')
  const ranked = header.split(',').map((part, i) => {
    const [code, ...params] = part.split(';')
    const q = Number(/q=([\d.]+)/.exec(params.join(';'))?.[1] ?? 1)
    return { code: (code ?? '').trim(), q: Number.isFinite(q) ? q : 0, i }
  }).filter((x) => x.code && x.q > 0).sort((a, b) => b.q - a.q || a.i - b.i)
  for (const { code } of ranked) {
    const found = pick(code)
    if (found) return found
  }
  return null
}

/**
 * The admin's settings that emails need, for the site of `event` (the request that sends the
 * email): the site's name (from the theme), the language, and the theme itself.
 */
export async function emailContext(event: unknown, locale?: string | null): Promise<{ locale: Locale; site: string; theme: CmsAdminTheme }> {
  const { theme, defaultLocale } = await cmsAdminSettings(event)
  const wanted = (locale || defaultLocale || 'en') as string
  const base = wanted.toLowerCase().split('-')[0]
  const lang: Locale = base === 'cs' || base === 'de' ? base : 'en'
  return { locale: lang, site: resolveText(theme.name, lang, ['en']) || 'CMS', theme }
}

const TRAILING_SLASHES = /\/+$/

/**
 * The site's public address for images in emails: `cms.publicUrl` (NUXT_CMS_PUBLIC_URL),
 * which the emails' links use too (adminLink). Without it (development) the origin of the
 * email's own link, which then came from the request. Null when neither is known: the
 * email shows the site's name instead of its logo.
 */
export function emailPublicBase(link?: string): string | null {
  const configured = String(cmsSettings().publicUrl || '').trim().replace(TRAILING_SLASHES, '')
  if (configured) return configured
  if (!link) return null
  try {
    const url = new URL(link)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.origin : null
  }
  catch {
    return null
  }
}

/** What an email shows of the brand (the letter's MailBrand). */
export type EmailBrand = MailBrand

/**
 * The brand of one email, from the theme; the logo's address is made absolute with `base`
 * (../mail/siteBrand.ts): the full logo or the name, the button in the accent, a light tint of
 * it for boxes, charcoal without a colour.
 */
export function emailBrand(theme: CmsAdminTheme, site: string, base: string | null): EmailBrand {
  return siteMailBrand(theme, site, base)
}

/** What the letters need of the site: its language, name, brand, and its address for the images and the footer. */
export function siteMailContext(ctx: { locale: Locale; site: string; theme: CmsAdminTheme }, link?: string | null): SiteMailContext {
  const base = emailPublicBase(link ?? undefined)
  return { lang: ctx.locale, site: ctx.site, brand: emailBrand(ctx.theme, ctx.site, base), siteUrl: base, host: hostOf(base) }
}

/** The role as the invitation names it: the built-ins in the sentence's language, a custom role by its own label. */
function roleInSentence(locale: Locale, role: string | undefined): string {
  if (role && ROLE_NAMES[locale][role]) return ROLE_NAMES[locale][role]!
  let own: ReturnType<typeof resolveRole> = null
  try { own = role ? resolveRole(useCms().reg.roles, role) : null } catch { /* outside the server: the built-in wording */ }
  if (own?.custom) return resolveText(own.label, locale) ?? own.name
  return ROLE_NAMES[locale].editor!
}

/** `account`: the site lets people sign in with the tinyzoo account, so the invitation says that this works too. */
export async function inviteEmail(event: unknown, opts: { to: string; inviter: string; url: string; role?: string; locale?: string | null; account?: boolean }) {
  const ctx = await emailContext(event, opts.locale)
  const days = Math.round(INVITE_TTL_MS / 86_400_000)
  const role = roleInSentence(ctx.locale, opts.role)
  return { to: opts.to, ...inviteMail(siteMailContext(ctx, opts.url), { to: opts.to, inviter: opts.inviter, role, url: opts.url, days, account: opts.account }) }
}

export async function resetEmail(event: unknown, opts: { to: string; url: string; locale?: string | null }) {
  const ctx = await emailContext(event, opts.locale)
  return { to: opts.to, ...resetMail(siteMailContext(ctx, opts.url), { to: opts.to, url: opts.url }) }
}

// ── a change of email address ──────────────────────────────────────────────────

/** To the new address: the link that makes the change. */
export async function emailConfirmEmail(event: unknown, opts: { to: string; url: string; locale?: string | null }) {
  const ctx = await emailContext(event, opts.locale)
  const hours = Math.round(EMAIL_CHANGE_TTL_MS / 3_600_000)
  return { to: opts.to, ...emailConfirmMail(siteMailContext(ctx, opts.url), { to: opts.to, url: opts.url, hours }) }
}

/**
 * To the old address when a change is asked for: if it was not them, somebody knows the
 * password — a new one cancels the change while it waits; once it is made, the next
 * notice carries the way back.
 */
export async function emailRequestedNotice(event: unknown, opts: { to: string; newEmail: string; url: string; locale?: string | null }) {
  const ctx = await emailContext(event, opts.locale)
  return { to: opts.to, ...emailRequestedMail(siteMailContext(ctx, opts.url), { to: opts.to, masked: maskEmail(opts.newEmail), url: opts.url }) }
}

/**
 * To the old address once the change is made (by the person, or by an administrator).
 * With `revertUrl` (a change the person made), it carries the link that undoes it.
 */
export async function emailChangedNotice(event: unknown, opts: { to: string; newEmail: string; byAdmin?: boolean; revertUrl?: string; locale?: string | null }) {
  const ctx = await emailContext(event, opts.locale)
  const days = Math.round(EMAIL_REVERT_TTL_MS / 86_400_000)
  return { to: opts.to, ...emailChangedMail(siteMailContext(ctx, opts.revertUrl), { to: opts.to, masked: maskEmail(opts.newEmail), days, revertUrl: opts.revertUrl }) }
}

/** To the new address when an administrator set it: from now on this is how they sign in. */
export async function emailSetNotice(event: unknown, opts: { to: string; url: string; locale?: string | null }) {
  const ctx = await emailContext(event, opts.locale)
  return { to: opts.to, ...emailSetMail(siteMailContext(ctx, opts.url), { to: opts.to, url: opts.url }) }
}

/**
 * To the address a way back replaced (the newer one): the account went back to the old
 * address. Whoever reads this mailbox may be the owner, locked out by someone who reads
 * the old one now; they must hear of it.
 */
export async function emailRevertedNotice(event: unknown, opts: { to: string; restoredEmail: string; locale?: string | null }) {
  const ctx = await emailContext(event, opts.locale)
  return { to: opts.to, ...emailRevertedMail(siteMailContext(ctx), { to: opts.to, restored: maskEmail(opts.restoredEmail) }) }
}

/**
 * To an address someone asked to move to that already has an account: the person asking
 * is not told (it would tell them who has an account), the owner of the address is.
 */
export async function emailInUseNotice(event: unknown, opts: { to: string; locale?: string | null }) {
  const ctx = await emailContext(event, opts.locale)
  return { to: opts.to, ...emailInUseMail(siteMailContext(ctx), { to: opts.to }) }
}
