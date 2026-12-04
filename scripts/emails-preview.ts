// Every e-mail tinyzoo sends, in every language, in one HTML gallery: the account app's three
// (tinyzoo's brand), the website admin's and the contact form's (a site's brand, once with a logo
// and a colour and once with neither). Rendered by the same functions the servers call
// (packages/cms/server/mail/*, packages/cms/forms/email.ts, cloud/server/mail/accountEmails.ts);
// only the pictures are inlined, so the file opens anywhere.
//
//   pnpm emails:preview            → .data/emails-preview.html
//
// The sample site is "Bistro Kmín"; nothing here is sent.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveAdminTheme } from 'tinyzoo'
import { emailChangedMail, emailConfirmMail, emailInUseMail, emailRequestedMail, emailRevertedMail, emailSetMail, inviteMail, resetMail, ROLE_NAMES, type SiteMail, type SiteMailContext } from '../packages/cms/server/mail/adminEmails'
import { escapeHtml, fromWithName, hostOf, type MailLang } from '../packages/cms/server/mail/layout'
import { siteMailBrand } from '../packages/cms/server/mail/siteBrand'
import { submissionMail, type SubmittedField } from '../packages/cms/forms/email'
import { accountMailHeaders, accountResetMail, accountSiteReadyMail, accountVerifyMail, type AccountLang, type AccountMail } from '../cloud/server/mail/accountEmails'
import { emailPictureOf } from '../cloud/shared/templates'
import { adminThroughAccount } from '../cloud/shared/account'
import { maskEmail } from '../packages/cms/server/utils/cmsEmailChangeRules'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, '.data', 'emails-preview.html')
const sharp = createRequire(join(root, 'packages/cms/package.json'))('sharp')

const ACCOUNT = 'https://account.tinyzoo.dev'
const SITE_URL = 'https://kmin.tinyzoo.site'
const SITE = 'Bistro Kmín'
const FROM_ACCOUNT = 'no-reply@notify.tinyzoo.dev'
const FROM_SITE = 'no-reply@notify.tinyzoo.dev'
const FROM_FORMS = 'no-reply@forms.tinyzoo.dev'

// ── pictures, inlined ─────────────────────────────────────────────────────────

const dataUri = (bytes: Buffer, type: string) => `data:${type};base64,${bytes.toString('base64')}`

/** A sample logo for Bistro Kmín, as the site's /api/cms/_brand/full-email.png would be (320 px wide). */
async function sampleLogo(): Promise<string> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="84" viewBox="0 0 320 84"><text x="0" y="50" font-family="Georgia, 'Times New Roman', serif" font-size="52" fill="#1F3B2D">Kmín</text><text x="2" y="76" font-family="Helvetica, Arial, sans-serif" font-size="15" letter-spacing="4" fill="#9A7B3F">BISTRO &amp; KAVÁRNA</text></svg>`
  return dataUri(await sharp(Buffer.from(svg)).png().toBuffer(), 'image/png')
}

/** The account app's pictures (cloud/public) by their address. */
function inlineAccountPictures(html: string): string {
  return html.replace(/https:\/\/account\.tinyzoo\.dev(\/(?:email|templates)\/[\w./-]+\.png)/g, (_, path: string) => dataUri(readFileSync(join(root, 'cloud/public', path)), 'image/png'))
}

// ── the brands ────────────────────────────────────────────────────────────────

const branded = resolveAdminTheme({ name: SITE, accent: '#1F3B2D', logo: { full: '/brand/logo.svg' } })
const plain = resolveAdminTheme({ name: SITE })

function siteContext(lang: MailLang, withBrand: boolean, logo: string): SiteMailContext {
  const brand = siteMailBrand(withBrand ? branded : plain, SITE, SITE_URL)
  // The real address would be the site's /api/cms/_brand/full-email.png; the gallery inlines a sample.
  if (brand.logoUrl) brand.logoUrl = logo
  return { lang, site: SITE, brand, siteUrl: SITE_URL, host: hostOf(SITE_URL) }
}

// ── the e-mails ───────────────────────────────────────────────────────────────

interface Shown { group: string; title: string; lang: string; from: string; to: string; replyTo?: string; subject: string; html: string; text: string }

const ACCOUNT_LANGS: AccountLang[] = ['cs', 'en']
const SITE_LANGS: MailLang[] = ['cs', 'en', 'de']
const person = { email: 'jana@example.cz', name: 'Jana Nováková' }
const fromLine = (from: string, name: string) => {
  const f = fromWithName(from, name)
  return typeof f === 'string' ? f : `${f.name} <${f.address}>`
}

function accountShown(title: string, lang: AccountLang, m: AccountMail): Shown {
  const headers = accountMailHeaders({ from: FROM_ACCOUNT, replyTo: 'hello@tinyzoo.dev' })
  return { group: 'Účet tinyzoo (account.tinyzoo.dev) · značka tinyzoo', title, lang, from: fromLine(FROM_ACCOUNT, 'tinyzoo'), to: m.to, replyTo: headers.replyTo, subject: m.subject, html: inlineAccountPictures(m.html), text: m.text }
}

const LABELS: Record<MailLang, { name: string; email: string; phone: string; date: string; guests: string; message: string; consent: string; form: string }> = {
  cs: { name: 'Jméno', email: 'E-mail', phone: 'Telefon', date: 'Datum akce', guests: 'Počet hostů', message: 'Zpráva', consent: 'Souhlas se zpracováním údajů', form: 'Rezervace akce' },
  en: { name: 'Name', email: 'E-mail', phone: 'Phone', date: 'Date of the event', guests: 'Number of guests', message: 'Message', consent: 'Consent to data processing', form: 'Event booking' },
  de: { name: 'Name', email: 'E-Mail', phone: 'Telefon', date: 'Datum der Feier', guests: 'Anzahl der Gäste', message: 'Nachricht', consent: 'Einwilligung zur Datenverarbeitung', form: 'Feier reservieren' },
}
const MESSAGE: Record<MailLang, string> = {
  cs: 'Dobrý den,\nrád bych u vás oslavil 60. narozeniny tatínka. Šlo by zarezervovat zadní salonek na sobotní oběd? Jeden z hostů je vegetarián.\n\nDěkuji, Karel Dvořák',
  en: 'Hello,\nI would like to celebrate my father’s 60th birthday with you. Could we book the back room for a Saturday lunch? One of the guests is vegetarian.\n\nThank you, Karel Dvořák',
  de: 'Guten Tag,\nich möchte bei Ihnen den 60. Geburtstag meines Vaters feiern. Könnten wir den hinteren Raum für ein Mittagessen am Samstag reservieren? Ein Gast ist Vegetarier.\n\nVielen Dank, Karel Dvořák',
}

function formFields(lang: MailLang, withEmail: boolean): { fields: SubmittedField[]; name: string; replyTo?: string } {
  const l = LABELS[lang]
  const fields: SubmittedField[] = [
    { label: l.name, value: withEmail ? 'Karel Dvořák' : '' },
    { label: l.email, value: withEmail ? 'karel@example.cz' : null, email: true },
    { label: l.phone, value: '+420 777 123 456' },
    { label: l.date, value: '2026-12-14' },
    { label: l.guests, value: 20 },
    { label: l.message, value: MESSAGE[lang], multiline: true },
    { label: l.consent, value: true },
  ]
  return withEmail ? { fields, name: 'Karel Dvořák', replyTo: 'karel@example.cz' } : { fields, name: '' }
}

async function main() {
  const logo = await sampleLogo()
  const shown: Shown[] = []

  for (const lang of ACCOUNT_LANGS) {
    const to = { ...person, locale: lang }
    shown.push(accountShown('Potvrzení e-mailu', lang, accountVerifyMail(ACCOUNT, to, `${ACCOUNT}/verify?token=Q2x8hT0pLw`)))
    shown.push(accountShown('Nové heslo', lang, accountResetMail(ACCOUNT, to, `${ACCOUNT}/reset?token=Q2x8hT0pLw`)))
    shown.push(accountShown('Web je online', lang, accountSiteReadyMail(ACCOUNT, to, { name: SITE, publicUrl: SITE_URL, picture: emailPictureOf('restaurant', 'talir') }, adminThroughAccount(SITE_URL))))
  }

  for (const withBrand of [true, false]) {
    const group = withBrand ? 'Weby · značka webu: logo a barva' : 'Weby · značka webu: bez loga a barvy'
    for (const lang of SITE_LANGS) {
      const ctx = siteContext(lang, withBrand, logo)
      const to = 'petr@example.cz'
      const site = (title: string, m: SiteMail, mailTo = to): Shown => ({ group, title, lang, from: fromLine(FROM_SITE, m.fromName), to: mailTo, subject: m.subject, html: m.html, text: m.text })
      shown.push(site('Pozvánka', inviteMail(ctx, { to, inviter: 'Jana Nováková', role: ROLE_NAMES[lang].editor!, url: `${SITE_URL}/admin/accept/Zx81kd0aQ`, days: 7 })))
      shown.push(site('Pozvánka (web s přihlášením přes účet tinyzoo)', inviteMail(ctx, { to, inviter: 'Jana Nováková', role: ROLE_NAMES[lang].admin!, url: `${SITE_URL}/admin/accept/Zx81kd0aQ`, days: 7, account: true })))
      shown.push(site('Nové heslo', resetMail(ctx, { to, url: `${SITE_URL}/admin/reset/Zx81kd0aQ` })))
      shown.push(site('Potvrzení nového e-mailu (na novou adresu)', emailConfirmMail(ctx, { to: 'petr.novy@example.cz', url: `${SITE_URL}/admin/email/Zx81kd0aQ`, hours: 24 }), 'petr.novy@example.cz'))
      shown.push(site('Žádost o změnu e-mailu (na starou adresu)', emailRequestedMail(ctx, { to, masked: maskEmail('petr.novy@example.cz'), url: `${SITE_URL}/admin/forgot` })))
      shown.push(site('E-mail se změnil – změnil ho sám (s vrácením)', emailChangedMail(ctx, { to, masked: maskEmail('petr.novy@example.cz'), days: 7, revertUrl: `${SITE_URL}/admin/email/revert/Zx81kd0aQ` })))
      shown.push(site('E-mail se změnil – změnil ho administrátor', emailChangedMail(ctx, { to, masked: maskEmail('petr.novy@example.cz'), days: 7 })))
      shown.push(site('Administrátor nastavil e-mail (na novou adresu)', emailSetMail(ctx, { to: 'petr.novy@example.cz', url: `${SITE_URL}/admin/login` }), 'petr.novy@example.cz'))
      shown.push(site('E-mail byl vrácen (na novější adresu)', emailRevertedMail(ctx, { to: 'petr.novy@example.cz', restored: maskEmail(to) }), 'petr.novy@example.cz'))
      shown.push(site('Adresa už účet má', emailInUseMail(ctx, { to })))
    }
  }

  for (const withBrand of [true, false]) {
    const group = withBrand ? 'Formuláře · značka webu: logo a barva' : 'Formuláře · značka webu: bez loga a barvy'
    for (const lang of SITE_LANGS) {
      const ctx = siteContext(lang, withBrand, logo)
      for (const withEmail of [true, false]) {
        const f = formFields(lang, withEmail)
        const m = submissionMail(ctx, { form: LABELS[lang].form, ...f, adminUrl: `${SITE_URL}/admin/eventBooking/42` })
        shown.push({ group, title: withEmail ? 'Zpráva z formuláře (s e-mailem návštěvníka)' : 'Zpráva z formuláře (bez e-mailu a jména)', lang, from: fromLine(FROM_FORMS, m.fromName), to: 'kmin@example.cz', replyTo: f.replyTo, subject: m.subject, html: m.html, text: m.text })
      }
    }
  }

  const groups = [...new Set(shown.map((m) => m.group))]
  const card = (m: Shown, i: number) => `<section class="mail" id="m${i}">
<div class="meta"><div class="t"><b>${escapeHtml(m.title)}</b> <span class="lang">${m.lang}</span></div>
<div><span class="k">Od</span> ${escapeHtml(m.from)}</div>
<div><span class="k">Komu</span> ${escapeHtml(m.to)}${m.replyTo ? ` <span class="k2">Odpověď na</span> ${escapeHtml(m.replyTo)}` : ''}</div>
<div><span class="k">Předmět</span> <b>${escapeHtml(m.subject)}</b></div></div>
<iframe title="${escapeHtml(m.title)}" srcdoc="${escapeHtml(m.html)}" loading="lazy"></iframe>
<details><summary>Textová verze</summary><pre>${escapeHtml(m.text)}</pre></details>
</section>`
  let n = 0
  const page = `<!doctype html><html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>E-maily tinyzoo</title>
<style>
:root{color-scheme:light;--line:#E4E2DD;--muted:#6E6F75}
body{margin:0;font:14px/1.5 -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;background:#FBFAF8;color:#131313}
header{position:sticky;top:0;z-index:2;background:#fff;border-bottom:1px solid var(--line);padding:12px 16px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}
header h1{font-size:16px;margin:0}header label{color:var(--muted)}nav{padding:12px 16px;display:flex;flex-wrap:wrap;gap:8px}nav a{color:#131313;background:#fff;border:1px solid var(--line);border-radius:99px;padding:3px 10px;text-decoration:none;font-size:13px}
main{padding:0 16px 40px;max-width:1500px;margin:0 auto}h2{font-size:13px;margin:28px 0 12px;text-transform:uppercase;letter-spacing:.07em;color:var(--muted)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,640px),1fr));gap:18px}
.mail{border:1px solid var(--line);border-radius:12px;overflow:hidden;background:#fff}.meta{padding:10px 14px;border-bottom:1px solid var(--line);font-size:13px}.meta .t{margin-bottom:4px}.meta .k{display:inline-block;width:64px;color:var(--muted)}.meta .k2{color:var(--muted);margin-left:10px}.lang{font-size:11px;text-transform:uppercase;background:#F3F2EF;border-radius:99px;padding:1px 7px;margin-left:6px;color:var(--muted)}
iframe{display:block;border:0;width:100%;height:900px;margin:0 auto;background:#F3F2EF}body.phone iframe{width:375px;border-left:1px solid var(--line);border-right:1px solid var(--line)}
details{border-top:1px solid var(--line);padding:8px 14px}summary{cursor:pointer;color:var(--muted)}pre{white-space:pre-wrap;font:12px/1.5 ui-monospace,Menlo,monospace;margin:8px 0 0}
</style></head><body>
<header><h1>E-maily tinyzoo · ${shown.length} e-mailů</h1><label><input type="checkbox" id="phone"> Šířka telefonu (375 px)</label><span style="color:var(--muted)">Vykresleno ${new Date().toISOString().slice(0, 16).replace('T', ' ')} z kódu (pnpm emails:preview)</span></header>
<nav>${groups.map((g, i) => `<a href="#g${i}">${escapeHtml(g)}</a>`).join('')}</nav>
<main>${groups.map((g, gi) => `<h2 id="g${gi}">${escapeHtml(g)}</h2><div class="grid">${shown.filter((m) => m.group === g).map((m) => card(m, n++)).join('')}</div>`).join('')}</main>
<script>
const fit = (f) => { try { const d = f.contentDocument; if (d && d.body) f.style.height = (d.documentElement.scrollHeight + 4) + 'px' } catch {} }
document.querySelectorAll('iframe').forEach((f) => f.addEventListener('load', () => { fit(f); setTimeout(() => fit(f), 300) }))
document.getElementById('phone').addEventListener('change', (e) => { document.body.classList.toggle('phone', e.target.checked); document.querySelectorAll('iframe').forEach((f) => setTimeout(() => fit(f), 50)) })
</script>
</body></html>`
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, page)
  console.log(`${shown.length} e-mails → ${out}`)
}

await main()
