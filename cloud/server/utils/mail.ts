import nodemailer, { type Transporter } from 'nodemailer'
import { adminThroughAccount } from '#shared/account'
import { emailPictureOf, type Locale } from '#shared/templates'
import { accountMailHeaders, accountResetMail, accountSiteReadyMail, accountVerifyMail } from '../mail/accountEmails'

/**
 * How the cloud sends e-mail (runtimeConfig.mail), as Keeper does: NUXT_MAIL_TRANSPORT=smtp
 * sends through an SMTP server, `log` (the default) only prints each e-mail to the server log.
 * NUXT_MAIL_REPLY_TO: where replies go (hello@tinyzoo.dev in production); empty, none is set.
 */
interface MailConfig {
  transport: 'smtp' | 'log'
  from: string
  replyTo: string
  smtp: { host: string; port: number; secure: boolean; requireTls: boolean; tlsRejectUnauthorized: boolean; user: string; pass: string; name: string }
}

const flag = (v: unknown, fallback: boolean) => (v === undefined || v === null || v === '' ? fallback : String(v) === 'true')

function mailConfig(): MailConfig {
  const m = (useRuntimeConfig().mail ?? {}) as any
  const smtp = m.smtp ?? {}
  return {
    transport: m.transport === 'smtp' ? 'smtp' : 'log',
    from: String(m.from || smtp.user || ''),
    replyTo: String(m.replyTo || '').trim(),
    smtp: {
      host: String(smtp.host || ''),
      port: Number(smtp.port) || 587,
      secure: flag(smtp.secure, false),
      requireTls: flag(smtp.requireTls, false),
      tlsRejectUnauthorized: flag(smtp.tlsRejectUnauthorized, true),
      user: String(smtp.user || ''),
      pass: String(smtp.pass || ''),
      name: String(smtp.name || ''),
    },
  }
}

let transporter: Transporter | undefined

function smtpTransport(c: MailConfig): Transporter {
  transporter ??= nodemailer.createTransport({
    host: c.smtp.host,
    port: c.smtp.port,
    secure: c.smtp.secure,
    requireTLS: !c.smtp.secure && c.smtp.requireTls,
    auth: c.smtp.user ? { user: c.smtp.user, pass: c.smtp.pass } : undefined,
    tls: { rejectUnauthorized: c.smtp.tlsRejectUnauthorized },
    ...(c.smtp.name ? { name: c.smtp.name } : {}),
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  })
  return transporter
}

export interface Mail { to: string; subject: string; text: string; html?: string }
export type MailResult = { status: 'sent' } | { status: 'logged' } | { status: 'failed'; error: string }

/** Send one e-mail (smtp), or print it (log). Never throws. */
export async function sendMail(mail: Mail): Promise<MailResult> {
  const c = mailConfig()
  if (c.transport !== 'smtp') {
    console.info(`[cloud] mail (log) to ${mail.to} (reply-to ${c.replyTo || 'none'}): ${mail.subject}\n${mail.text}`)
    return { status: 'logged' }
  }
  try {
    if (!c.smtp.host) throw new Error('NUXT_MAIL_SMTP_HOST is not set')
    if (!c.from) throw new Error('NUXT_MAIL_FROM is not set')
    // "tinyzoo" as the display name, the configured address; replies to NUXT_MAIL_REPLY_TO when set.
    await smtpTransport(c).sendMail({ ...accountMailHeaders(c), to: mail.to, subject: mail.subject, text: mail.text, html: mail.html })
    return { status: 'sent' }
  }
  catch (err: any) {
    const error = String(err?.message ?? err)
    console.error('[cloud] mail failed', error)
    return { status: 'failed', error }
  }
}

// ── the e-mails, in both languages (../mail/accountEmails.ts) ───────────────────

type Recipient = { email: string; name: string; locale: Locale }

export function verifyEmail(to: Recipient, url: string): Mail {
  return accountVerifyMail(publicUrl(), to, url)
}

export function resetEmail(to: Recipient, url: string): Mail {
  return accountResetMail(publicUrl(), to, url)
}

/**
 * "Your website is live". The button goes into the site's admin through the account when the
 * owner's e-mail is confirmed (the site lets a person in by a confirmed address only), else to
 * the website's page in the account (`pageUrl`), which says to confirm it first.
 */
export function siteReadyEmail(to: Recipient & { emailVerifiedAt?: Date | null }, site: { name: string; publicUrl: string; template: string; look: string | null }, pageUrl: string): Mail {
  const adminUrl = to.emailVerifiedAt ? adminThroughAccount(site.publicUrl) : pageUrl
  return accountSiteReadyMail(publicUrl(), to, { name: site.name, publicUrl: site.publicUrl, picture: emailPictureOf(site.template, site.look) }, adminUrl)
}

// ── development: the links, to open by hand ─────────────────────────────────────

const devLinks = new Map<string, { verify?: string; reset?: string }>()

/** Remember a link for the page to show. Only where showsMailLinks() holds (development, e-mail only printed). */
export function rememberDevLink(userId: string, kind: 'verify' | 'reset', url: string): void {
  if (!showsMailLinks()) return
  devLinks.set(userId, { ...devLinks.get(userId), [kind]: url })
  if (devLinks.size > 500) devLinks.delete(devLinks.keys().next().value!)
}
export function devLink(userId: string, kind: 'verify' | 'reset'): string | null {
  return showsMailLinks() ? devLinks.get(userId)?.[kind] ?? null : null
}
export function forgetDevLink(userId: string, kind: 'verify' | 'reset'): void {
  const links = devLinks.get(userId)
  if (links) delete links[kind]
}
