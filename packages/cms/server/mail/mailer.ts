import type { CmsMailConfig, CmsMailMessage } from '../utils/cmsMail'
import { fromWithName } from './layout'

// Node mail transports: smtp (nodemailer), file (one JSON file per email — for tests
// and for looking at emails locally without a mail server) and log (stdout).

// The transport is the site's own (its smtp login), so it is kept per site.
const mailState = cmsSiteScoped(() => ({ transporter: undefined as any, key: '' }), { dispose: (s) => s.transporter?.close?.() })

/** Who the mail would come from and whom a reply would reach, for the log: an operator checks the sender settings there (no password or body). */
function logSender(msg: CmsMailMessage, cfg: CmsMailConfig): string {
  return `from ${shownFrom(msg, cfg)}, reply-to ${msg.replyTo || 'none'}`
}

/** From as a line of text: the message's display name (quoted) with the configured address, or the configured From. */
function shownFrom(msg: CmsMailMessage, cfg: CmsMailConfig): string {
  const from = fromWithName(cfg.from, msg.fromName)
  return typeof from === 'string' ? from : `${JSON.stringify(from.name)} <${from.address}>`
}

/** Sends the message; false when the transport could not really send it (it only logs), so callers can say so. */
export async function deliverMail(msg: CmsMailMessage, cfg: CmsMailConfig): Promise<boolean> {
  if (cfg.transport === 'smtp') {
    const key = JSON.stringify(cfg.smtp)
    const state = mailState()
    if (!state.transporter || key !== state.key) {
      const nodemailer = await import('nodemailer')
      state.transporter = nodemailer.createTransport({
        host: cfg.smtp.host,
        port: Number(cfg.smtp.port) || 587,
        secure: !!cfg.smtp.secure,
        auth: cfg.smtp.user ? { user: cfg.smtp.user, pass: cfg.smtp.pass } : undefined,
      })
      state.key = key
    }
    // The site's name as the display name, the configured address (nodemailer quotes and encodes the name).
    await state.transporter.sendMail({ from: fromWithName(cfg.from, msg.fromName), to: msg.to, subject: msg.subject, text: msg.text, html: msg.html, ...(msg.replyTo ? { replyTo: msg.replyTo } : {}) })
    return true
  }
  if (cfg.transport === 'file') {
    const { mkdir, writeFile } = await import('node:fs/promises')
    const { join, resolve } = await import('node:path')
    const dir = resolve(process.cwd(), cfg.file.dir || '.cms-mail')
    await mkdir(dir, { recursive: true })
    const name = `${new Date().toISOString().replace(/[:.]/g, '-')}-${crypto.randomUUID()}.json`
    const { fromName: _name, ...rest } = msg
    await writeFile(join(dir, name), JSON.stringify({ from: shownFrom(msg, cfg), ...rest }, null, 2))
    return true
  }
  // In production the body stays out of the logs: it holds one-time sign-in links,
  // and logs are read by more people (and systems) than the inbox is.
  if (process.env.NODE_ENV === 'production') {
    console.warn(`[cms] email to ${msg.to} (${logSender(msg, cfg)}) not sent — no mail transport configured (cms.mail.transport is "log"). Subject: ${msg.subject}`)
    return false
  }
  console.info(`[cms] email to ${msg.to} (${logSender(msg, cfg)}): ${msg.subject}\n${msg.text}`)
  return false
}
