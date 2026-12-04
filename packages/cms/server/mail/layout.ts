// The look of every e-mail tinyzoo sends: the website's admin e-mails and form messages
// (server/utils/cmsEmails.ts, forms/email.ts) and the account app's e-mails
// (cloud/server/utils/mail.ts, which imports this file by path). Plain functions, no
// server globals: the unit tests and the preview gallery (scripts/emails-preview.ts) call them.
//
// What mail apps need: tables and inline styles, at most 560 px wide and fluid below that,
// PNG pictures with alt texts, a hidden preheader, no web fonts (the font stacks fall back to
// the system's), `color-scheme: light`, and every value escaped here. One <style> block only
// helps the apps that read it (phones: narrower padding, the form's rows stacked).
//
// Czech text gets a non-breaking space after one-letter words (`nb`), in text only, never
// inside an attribute.

export type MailLang = 'cs' | 'en' | 'de'

/** Colours of the letter (the brand's are on `MailBrand`). */
export const MAIL_COLORS = { ink: '#131313', text: '#3A3C41', muted: '#6E6F75', line: '#ECEAE6', outer: '#F3F2EF', cream: '#F9F5EF', charcoal: '#2E3035', white: '#FFFFFF', plainTint: '#F4F4F2' } as const

const SANS = 'Inter,-apple-system,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif'
const HEAD = 'Manrope,Inter,-apple-system,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif'
const C = MAIL_COLORS

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }
const ESCAPED = /[&<>"']/g

/** HTML-escaped: for text and attribute values alike. */
export const escapeHtml = (s: string): string => String(s).replace(ESCAPED, (c) => ESCAPES[c]!)

// After a one-letter word (v, k, s, z, o, u, a, i) that starts the text or follows a space,
// an opening bracket or quote: the space that follows it.
const ONE_LETTER = /(?<=^|[\s („“])([vkszouaiVKSZOUAI]) (?=\S)/g
const NBSP = / /g

/** Czech typography: a non-breaking space after one-letter words. Plain text in, plain text out (with U+00A0). */
export const nb = (s: string): string => s.replace(ONE_LETTER, '$1 ')

/** A text for HTML: escaped, and in Czech with non-breaking spaces (`&nbsp;`). Never for attributes. */
export function textHtml(s: string, lang: MailLang): string {
  const escaped = escapeHtml(s)
  return lang === 'cs' ? nb(escaped).replace(NBSP, '&nbsp;') : escaped
}

/** What a website's (or the account's) e-mail shows of its brand. */
export interface MailBrand {
  /** The name: the wordmark without a logo, the logo's alt text, the footer. */
  site: string
  /** The absolute address of the full logo as PNG (320 px wide, shown at 160), or null: the name as a bold wordmark. */
  logoUrl: string | null
  /** The button's fill and its text. */
  primary: string
  onPrimary: string
  /** Links written out as text (readable on white). */
  link: string
  /** A light tint for boxes (the message, the facts, the steps' numbers). */
  tint: string
}

/** One piece of the letter's body, in order. Every string is plain text (escaped here). */
export type MailBlock =
  | { p: string }
  /** A short bold heading inside the body ("Nebyli jste to vy?", "Co dál"). */
  | { heading: string }
  /** Label and value rows in a tinted box (the summary of an address change). */
  | { facts: Array<[string, string]> }
  /** Numbered steps. */
  | { steps: string[] }
  /** A longer text in a tinted box, line breaks kept (a form's message). */
  | { quote: string }
  /** Label and value rows, two columns, stacked on phones (a form's fields). A value may link (`href`). */
  | { rows: Array<{ label: string; value: string; href?: string }> }
  /** A website's picture card: its preview, its name and its address. */
  | { card: { img: string; alt: string; name: string; url: string; host: string } }

export interface MailButton { label: string; url: string }

export interface MailLetter {
  lang: MailLang
  brand: MailBrand
  /** The account's cream band: the animal on the right of the logo. Absolute PNG address (shown 92 px wide). */
  animal?: { src: string }
  /** The hidden line mail apps show after the subject. */
  preheader: string
  eyebrow?: string
  title: string
  /** "Dobrý den," */
  greeting?: string
  body: MailBlock[]
  /** The main button (in the brand's colour). */
  button?: MailButton
  /** A second button beside it (outlined). */
  secondButton?: MailButton
  /** A line under the buttons with a link inside: before + link + after ("Nebo [zobrazte web] tak, jak ho vidí návštěvníci."). */
  linkLine?: { before: string; label: string; url: string; after: string }
  /** The small text under the button. */
  note?: string
  /** The button's link written out, for when the button does not work. */
  fallback?: { label: string; url: string }
  footer: {
    /** Why this e-mail came. */
    reason: string
    /** Account e-mails: the help line with an address to write to. */
    help?: { text: string; email: string }
    /** The last line: a name that links, and a quiet address after it ("Bistro Kmín · kmin.tinyzoo.site"). */
    brand: { name: string; url?: string | null; host?: string | null }
  }
}

const p = (html: string, last = false) => `<p style="margin:0 0 ${last ? '0' : '14px'};font-family:${SANS};font-size:15px;line-height:1.6;color:${C.text}">${html}</p>`

function headerHtml(m: MailLetter): string {
  const b = m.brand
  const site = escapeHtml(b.site)
  if (m.animal) {
    // The account's cream band: the logo on the left, the e-mail's animal on the right, sitting on the band's edge.
    const logo = b.logoUrl
      ? `<img src="${escapeHtml(b.logoUrl)}" width="112" alt="${site}" style="display:block;width:112px;height:auto;border:0;outline:none;text-decoration:none">`
      : `<span style="font-family:${HEAD};font-size:19px;font-weight:800;color:${C.ink}">${textHtml(b.site, m.lang)}</span>`
    return `<tr><td class="tz-band" style="background:${C.cream};padding:28px 36px 0;border-radius:16px 16px 0 0">`
      + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>`
      + `<td valign="top" style="padding:0 0 20px">${logo}</td>`
      + `<td align="right" valign="bottom"><img class="tz-animal" src="${escapeHtml(m.animal.src)}" width="92" alt="" style="display:block;width:92px;height:auto;border:0;outline:none;text-decoration:none"></td>`
      + `</tr></table></td></tr>`
  }
  const top = b.logoUrl
    ? `<img src="${escapeHtml(b.logoUrl)}" width="160" alt="${site}" style="display:block;width:160px;max-width:100%;height:auto;border:0;outline:none;text-decoration:none">`
    : `<span style="font-family:${HEAD};font-size:19px;line-height:1.3;font-weight:800;letter-spacing:-0.01em;color:${C.ink}">${textHtml(b.site, m.lang)}</span>`
  return `<tr><td class="tz-px" style="padding:32px 36px 0">${top}</td></tr>`
}

function blockHtml(block: MailBlock, m: MailLetter, last: boolean): string {
  const b = m.brand
  const t = (s: string) => textHtml(s, m.lang)
  if ('p' in block) return p(t(block.p), last)
  if ('heading' in block) return `<p style="margin:6px 0 6px;font-family:${HEAD};font-size:16px;line-height:1.4;font-weight:800;color:${C.ink}">${t(block.heading)}</p>`
  if ('facts' in block) {
    const rows = block.facts.map(([k, v], i) => {
      const line = i ? `border-top:1px solid ${C.line};` : ''
      return `<tr><td class="tz-stack tz-stack-label" width="38%" valign="top" style="${line}padding:10px 12px 10px 0;font-family:${SANS};font-size:13px;line-height:1.5;color:${C.muted}">${t(k)}</td>`
        + `<td class="tz-stack tz-stack-value" valign="top" style="${line}padding:10px 0;font-family:${SANS};font-size:14px;line-height:1.5;font-weight:600;color:${C.ink};word-break:break-word">${t(v)}</td></tr>`
    }).join('')
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 18px;background:${b.tint};border-radius:12px;border-collapse:separate"><tr><td style="padding:6px 16px">`
      + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows}</table></td></tr></table>`
  }
  if ('steps' in block) {
    const rows = block.steps.map((s, i) => `<tr><td valign="top" width="36" style="padding:8px 0"><div style="width:26px;height:26px;border-radius:13px;background:${b.tint};color:${C.ink};font-family:${HEAD};font-weight:800;font-size:13px;line-height:26px;text-align:center">${i + 1}</div></td>`
      + `<td valign="top" style="padding:8px 0;font-family:${SANS};font-size:15px;line-height:1.5;color:${C.text}">${t(s)}</td></tr>`).join('')
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:2px 0 6px">${rows}</table>`
  }
  if ('quote' in block) {
    const html = block.quote.split('\n').map(t).join('<br>')
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 20px;background:${b.tint};border-radius:12px;border-collapse:separate"><tr>`
      + `<td style="padding:18px 20px;font-family:${SANS};font-size:15px;line-height:1.65;color:${C.ink};word-break:break-word">${html}</td></tr></table>`
  }
  if ('rows' in block) {
    const rows = block.rows.map((r, i) => {
      const line = i ? `border-top:1px solid ${C.line};` : ''
      const value = r.value.split('\n').map(t).join('<br>')
      const shown = r.href ? `<a href="${escapeHtml(r.href)}" style="color:${b.link};text-decoration:underline">${value}</a>` : value
      return `<tr><td class="tz-stack tz-stack-label" width="34%" valign="top" style="${line}padding:10px 12px 10px 0;font-family:${SANS};font-size:13px;line-height:1.5;color:${C.muted}">${t(r.label)}</td>`
        + `<td class="tz-stack tz-stack-value" valign="top" style="${line}padding:10px 0;font-family:${SANS};font-size:15px;line-height:1.5;color:${C.ink};word-break:break-word">${shown}</td></tr>`
    }).join('')
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 6px">${rows}</table>`
  }
  const c = block.card
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 22px;border:1px solid ${C.line};border-radius:12px;border-collapse:separate"><tr>`
    + `<td style="padding:0"><a href="${escapeHtml(c.url)}" style="text-decoration:none"><img src="${escapeHtml(c.img)}" width="486" alt="${escapeHtml(c.alt)}" style="display:block;width:100%;max-width:486px;height:auto;border:0;border-radius:12px 12px 0 0"></a></td></tr>`
    + `<tr><td style="padding:14px 16px"><span style="display:block;font-family:${HEAD};font-weight:800;font-size:16px;line-height:1.4;color:${C.ink}">${t(c.name)}</span>`
    + `<a href="${escapeHtml(c.url)}" style="font-family:${SANS};font-size:14px;line-height:1.5;color:${C.muted};text-decoration:none">${escapeHtml(c.host)}</a></td></tr></table>`
}

function buttonsHtml(m: MailLetter): string {
  const b = m.brand
  if (!m.button) return ''
  const main = `<td align="center" class="tz-btn" style="border-radius:10px;background:${b.primary}"><a href="${escapeHtml(m.button.url)}" style="display:inline-block;padding:14px 24px;font-family:${SANS};font-size:15px;font-weight:600;line-height:1.2;color:${b.onPrimary};text-decoration:none;border-radius:10px">${textHtml(m.button.label, m.lang)}</a></td>`
  const second = m.secondButton
    ? `<td class="tz-gap" width="12" style="width:12px;font-size:0;line-height:0">&nbsp;</td><td align="center" class="tz-btn" style="border-radius:10px;border:1px solid ${C.line};background:${C.white}"><a href="${escapeHtml(m.secondButton.url)}" style="display:inline-block;padding:13px 20px;font-family:${SANS};font-size:15px;font-weight:600;line-height:1.2;color:${C.ink};text-decoration:none;border-radius:10px">${textHtml(m.secondButton.label, m.lang)}</a></td>`
    : ''
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" class="tz-buttons" style="margin:24px 0 8px"><tr>${main}${second}</tr></table>`
}

/** The HTML of one letter. */
export function mailHtml(m: MailLetter): string {
  const b = m.brand
  const t = (s: string) => textHtml(s, m.lang)
  const blocks = m.body.map((block, i) => blockHtml(block, m, i === m.body.length - 1 && !m.button)).join('\n')
  const linkLine = m.linkLine
    ? `<p style="margin:12px 0 0;font-family:${SANS};font-size:14px;line-height:1.5;color:${C.muted}">${t(m.linkLine.before)}<a href="${escapeHtml(m.linkLine.url)}" style="color:${b.link};font-weight:600;text-decoration:underline">${t(m.linkLine.label)}</a>${t(m.linkLine.after)}</p>`
    : ''
  const note = m.note ? `<p style="margin:12px 0 0;font-family:${SANS};font-size:14px;line-height:1.5;color:${C.muted}">${t(m.note)}</p>` : ''
  const fallback = m.fallback
    ? `<tr><td class="tz-px" style="padding:0 36px 28px"><div style="border-top:1px solid ${C.line};padding-top:16px;font-family:${SANS};font-size:12px;line-height:1.55;color:${C.muted}">${t(m.fallback.label)}<br><a href="${escapeHtml(m.fallback.url)}" style="color:${b.link};word-break:break-all">${escapeHtml(m.fallback.url)}</a></div></td></tr>`
    : ''
  const f = m.footer
  const help = f.help
    ? `<br>${t(f.help.text.split(f.help.email)[0] ?? '')}<a href="mailto:${escapeHtml(f.help.email)}" style="color:${C.muted}">${escapeHtml(f.help.email)}</a>${t(f.help.text.split(f.help.email).slice(1).join(f.help.email))}`
    : ''
  const name = f.brand.url
    ? `<a href="${escapeHtml(f.brand.url)}" style="color:${C.muted};text-decoration:none;font-weight:600">${t(f.brand.name)}</a>`
    : `<span style="font-weight:600">${t(f.brand.name)}</span>`
  const brandLine = `<br>${name}${f.brand.host ? ` · ${escapeHtml(f.brand.host)}` : ''}`
  const eyebrow = m.eyebrow ? `<p style="margin:0 0 8px;font-family:${SANS};font-size:12px;line-height:1.4;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:${C.muted}">${t(m.eyebrow)}</p>` : ''
  const greeting = m.greeting ? p(t(m.greeting)) : ''
  const htmlLang = m.lang

  return `<!doctype html>
<html lang="${htmlLang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><meta name="x-apple-disable-message-reformatting">
<title>${escapeHtml(m.title)}</title>
<style>:root{color-scheme:light;supported-color-schemes:light}body{margin:0;padding:0;-webkit-text-size-adjust:100%}
@media (max-width:600px){.tz-outer{padding:16px 10px!important}.tz-px{padding-left:24px!important;padding-right:24px!important}.tz-band{padding:22px 24px 0!important}.tz-animal{width:64px!important}.tz-h1{font-size:22px!important}.tz-stack{display:block!important;width:100%!important;box-sizing:border-box}.tz-stack-label{padding-bottom:2px!important}.tz-stack-value{border-top:0!important;padding-top:0!important}.tz-buttons,.tz-buttons tr{width:100%!important}.tz-btn{display:block!important;width:100%!important;box-sizing:border-box;margin:0 0 10px}.tz-btn a{display:block!important}.tz-gap{display:none!important}}</style>
</head>
<body style="margin:0;padding:0;background:${C.outer}">
<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:${C.outer}">${escapeHtml(m.preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.outer}"><tr><td align="center" class="tz-outer" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;margin:0 auto;background:${C.white};border:1px solid ${C.line};border-radius:16px;border-collapse:separate">
${headerHtml(m)}
<tr><td class="tz-px" style="padding:28px 36px 24px;font-family:${SANS};color:${C.text}">
${eyebrow}<h1 class="tz-h1" style="margin:0 0 14px;font-family:${HEAD};font-size:25px;line-height:1.25;font-weight:800;letter-spacing:-0.015em;color:${C.ink}">${t(m.title)}</h1>
${greeting}${blocks}
${buttonsHtml(m)}${linkLine}${note}
</td></tr>
${fallback}
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;margin:0 auto"><tr><td style="padding:20px 24px 4px;text-align:center;font-family:${SANS};font-size:12px;line-height:1.6;color:${C.muted}">${t(f.reason)}${help}${brandLine}</td></tr></table>
</td></tr></table>
</body></html>`
}

/** The plain-text version of one letter: the same words, links written out, no brand picture. */
export function mailText(m: MailLetter): string {
  const out: string[] = []
  if (m.eyebrow) out.push(m.eyebrow.toUpperCase())
  out.push(m.title, '')
  if (m.greeting) out.push(m.greeting, '')
  for (const block of m.body) {
    if ('p' in block) out.push(block.p, '')
    else if ('heading' in block) out.push(block.heading)
    else if ('facts' in block) out.push(...block.facts.map(([k, v]) => `${k}: ${v}`), '')
    else if ('steps' in block) out.push(...block.steps.map((s, i) => `${i + 1}. ${s}`), '')
    else if ('quote' in block) out.push(block.quote, '')
    else if ('rows' in block) out.push(...block.rows.map((r) => `${r.label}: ${r.value}`), '')
    else out.push(`${block.card.name}: ${block.card.url}`, '')
  }
  if (m.button) out.push(`${m.button.label}: ${m.button.url}`)
  if (m.secondButton) out.push(`${m.secondButton.label}: ${m.secondButton.url}`)
  if (m.linkLine) out.push(`${m.linkLine.before}${m.linkLine.label}${m.linkLine.after} ${m.linkLine.url}`)
  if (m.note) out.push(m.note)
  if (m.button || m.linkLine || m.note) out.push('')
  out.push('—', m.footer.reason)
  if (m.footer.help) out.push(m.footer.help.text)
  out.push([m.footer.brand.name, m.footer.brand.host].filter(Boolean).join(' · '))
  return out.join('\n') + '\n'
}

/** Both versions of one letter. */
export function renderMail(m: MailLetter): { html: string; text: string } {
  return { html: mailHtml(m), text: mailText(m) }
}

/** "kmin.tinyzoo.site" from "https://kmin.tinyzoo.site/…": what the footer shows; null for anything else. */
export function hostOf(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    const u = new URL(url)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.host : null
  }
  catch {
    return null
  }
}

/**
 * The From header with the e-mail's own display name and the configured address, when the
 * configured sender is a bare address (a sender configured with a name of its own stays as it is):
 * `{ name, address }` for nodemailer, which quotes and encodes the name itself. The name loses
 * line breaks and control characters and is cut at 120 characters; without a name or an
 * address in `from`, `from` as it is.
 */
export function fromWithName(from: string, name: string | undefined): string | { name: string; address: string } {
  const cleanName = String(name ?? '').replace(CONTROL, ' ').replace(SPACES, ' ').trim().slice(0, 120)
  if (!cleanName) return from
  const angled = ANGLED.exec(from)
  // A sender configured with its own name ("Alpha Bakery <hello@alpha.test>") is the site's choice: kept.
  if (angled && from.slice(0, angled.index).replace(QUOTES, '').trim()) return from
  const address = (angled ? angled[1]! : from).trim()
  if (!PLAIN_ADDRESS.test(address)) return from
  return { name: cleanName, address }
}

const CONTROL = /[\u0000-\u001F\u007F]/g
const SPACES = /\s+/g
const ANGLED = /<([^<>]+)>\s*$/
const QUOTES = /"/g
const PLAIN_ADDRESS = /^[^\s@<>"]+@[^\s@<>"]+$/
