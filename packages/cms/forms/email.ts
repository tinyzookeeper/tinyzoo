import { renderMail, type MailBlock, type MailLang } from '../server/mail/layout'
import type { SiteMail, SiteMailContext } from '../server/mail/adminEmails'
import { submissionSubject } from './subject'

// The e-mail about a form submission, in the site's brand (server/mail/layout.ts). A plain
// function: server/forms.ts gives it the site and the submitted fields, the unit tests and the
// preview gallery call it directly. It goes to the site's own people, so it names only the site.

/** One submitted field as the e-mail shows it: its label and value (a choice already as its label). */
export interface SubmittedField {
  label: string
  value: string | number | boolean | null | undefined
  /** A multi-line text field: the longest one is the message, shown in a box of its own. */
  multiline?: boolean
  /** An e-mail address field: its value links (mailto). */
  email?: boolean
}

const YES: Record<MailLang, string> = { cs: 'Ano', en: 'Yes', de: 'Ja' }
const NO: Record<MailLang, string> = { cs: 'Ne', en: 'No', de: 'Nein' }
const EMPTY = '–'
const EXCERPT = 140
const SPACES = /\s+/g

/** The value as a line of the e-mail: Ano/Ne for a box, a dash for nothing. */
function shown(lang: MailLang, value: SubmittedField['value']): string {
  if (value === null || value === undefined || value === '') return EMPTY
  if (typeof value === 'boolean') return value ? YES[lang] : NO[lang]
  return String(value)
}

/** The first words of the message, for the preheader. */
function excerpt(text: string): string {
  const flat = text.replace(SPACES, ' ').trim()
  if (flat.length <= EXCERPT) return flat
  const cut = flat.slice(0, EXCERPT)
  const space = cut.lastIndexOf(' ')
  return (space > EXCERPT / 2 ? cut.slice(0, space) : cut).trimEnd() + '…'
}

/** mailto: the address, and the subject of the answer. */
function mailto(address: string, subject: string): string {
  return 'mailto:' + encodeURIComponent(address).replace('%40', '@') + '?subject=' + encodeURIComponent('Re: ' + subject)
}

/**
 * The e-mail about one submission. `name`: who wrote (the form's name field), `replyTo`: the
 * visitor's address (replies go there), `adminUrl`: the entry in the admin.
 */
export function submissionMail(ctx: SiteMailContext, o: { form: string; fields: SubmittedField[]; name?: string; replyTo?: string; adminUrl: string | null }): SiteMail {
  const { lang, site } = ctx
  const { form } = o
  const name = (o.name ?? '').trim()
  const subject = submissionSubject(lang, name, form, site)

  // The message: the longest multi-line text that was filled in.
  const message = o.fields
    .filter((f) => f.multiline && typeof f.value === 'string' && f.value.trim())
    .sort((a, b) => String(b.value).length - String(a.value).length)[0]
  const rows = o.fields.filter((f) => f !== message).map((f) => {
    const value = shown(lang, f.value)
    return f.email && value !== EMPTY ? { label: f.label, value, href: mailto(value, subject) } : { label: f.label, value }
  })

  const w = {
    cs: {
      fromName: `${site} – web`,
      preheader: `Nová zpráva z formuláře „${form}“.`,
      eyebrow: `Formulář · ${form}`,
      title: name ? `${name} vám píše` : 'Nová zpráva z webu',
      reply: 'Odpovědět',
      open: 'Otevřít v administraci',
      reason: o.replyTo
        ? `Zprávu poslal formulář „${form}“ na vašem webu. Když odpovíte, odpověď půjde rovnou na ${o.replyTo}. Kdo tyto zprávy dostává, nastavíte v administraci.`
        : `Zprávu poslal formulář „${form}“ na vašem webu. Kdo tyto zprávy dostává, nastavíte v administraci.`,
    },
    en: {
      fromName: `${site} – website`,
      preheader: `New submission from “${form}”.`,
      eyebrow: `Form · ${form}`,
      title: name ? `Message from ${name}` : 'New message from your website',
      reply: 'Reply',
      open: 'Open in the admin',
      reason: o.replyTo
        ? `Sent from the “${form}” form on your website. Replying goes straight to ${o.replyTo}. You can choose who gets these messages in the admin.`
        : `Sent from the “${form}” form on your website. You can choose who gets these messages in the admin.`,
    },
    de: {
      fromName: `${site} – Website`,
      preheader: `Neue Nachricht über das Formular „${form}“.`,
      eyebrow: `Formular · ${form}`,
      title: name ? `Nachricht von ${name}` : 'Neue Nachricht von Ihrer Website',
      reply: 'Antworten',
      open: 'In der Verwaltung öffnen',
      reason: o.replyTo
        ? `Gesendet über das Formular „${form}“ auf Ihrer Website. Ihre Antwort geht direkt an ${o.replyTo}. Wer diese Nachrichten erhält, legen Sie in der Verwaltung fest.`
        : `Gesendet über das Formular „${form}“ auf Ihrer Website. Wer diese Nachrichten erhält, legen Sie in der Verwaltung fest.`,
    },
  }[lang]

  const body: MailBlock[] = []
  if (message) body.push({ quote: String(message.value).trim() })
  if (rows.length) body.push({ rows })
  const open = o.adminUrl ? { label: w.open, url: o.adminUrl } : undefined
  const reply = o.replyTo ? { label: w.reply, url: mailto(o.replyTo, subject) } : undefined
  const button = reply ?? open
  const secondButton = reply ? open : undefined

  const letter = renderMail({
    lang,
    brand: ctx.brand,
    preheader: message ? excerpt(String(message.value)) : w.preheader,
    eyebrow: w.eyebrow,
    title: w.title,
    greeting: undefined,
    body,
    button,
    secondButton,
    footer: { reason: w.reason, brand: { name: site, url: ctx.siteUrl, host: ctx.host } },
  })
  return { subject, fromName: w.fromName, ...letter }
}
