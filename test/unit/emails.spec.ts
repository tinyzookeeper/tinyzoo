import { describe, expect, it } from 'vitest'
import { resolveAdminTheme } from 'tinyzoo'
import { emailChangedMail, emailConfirmMail, emailInUseMail, emailRequestedMail, emailRevertedMail, emailSetMail, inviteMail, resetMail, ROLE_NAMES, type SiteMail, type SiteMailContext } from '../../packages/cms/server/mail/adminEmails'
import { fromWithName, MAIL_COLORS, nb, renderMail, type MailLang } from '../../packages/cms/server/mail/layout'
import { siteMailBrand } from '../../packages/cms/server/mail/siteBrand'
import { submissionMail, type SubmittedField } from '../../packages/cms/forms/email'
import { accountMailHeaders, accountResetMail, accountSiteReadyMail, accountVerifyMail } from '../../cloud/server/mail/accountEmails'
import { emailPictureOf } from '../../cloud/shared/templates'

// Every e-mail tinyzoo sends, from the plain functions the servers call: the website admin's
// (packages/cms/server/mail/adminEmails.ts), the contact form's (packages/cms/forms/email.ts) and
// the account app's (cloud/server/mail/accountEmails.ts), all in the letter of
// packages/cms/server/mail/layout.ts. `pnpm emails:preview` shows them all.

const LANGS: MailLang[] = ['cs', 'en', 'de']
const SITE_URL = 'https://kmin.example'
const LINK = `${SITE_URL}/admin/reset/abc123`
const LOGO = `${SITE_URL}/api/cms/_brand/full-email.jpg?v=1`

function ctx(lang: MailLang, o: { site?: string; colour?: string; logo?: boolean } = {}): SiteMailContext {
  const site = o.site ?? 'Bistro Kmín'
  const theme = resolveAdminTheme({ name: site, ...(o.colour ? { accent: o.colour } : {}), ...(o.logo ? { logo: { full: '/brand/logo.svg' } } : {}) })
  const brand = siteMailBrand(theme, site, SITE_URL)
  if (brand.logoUrl) brand.logoUrl = LOGO
  return { lang, site, brand, siteUrl: SITE_URL, host: 'kmin.example' }
}

const FIELDS = (withEmail: boolean): SubmittedField[] => [
  { label: 'Jméno', value: withEmail ? 'Karel Dvořák' : '' },
  { label: 'E-mail', value: withEmail ? 'karel@example.cz' : null, email: true },
  { label: 'Počet hostů', value: 20 },
  { label: 'Poznámka', value: 'krátká', multiline: true },
  { label: 'Zpráva', value: 'Dobrý den,\nšlo by zarezervovat salonek?\n\nDěkuji', multiline: true },
  { label: 'Souhlas', value: true },
]

/** Every website e-mail (admin and form) in one language. */
function siteMails(c: SiteMailContext): Array<[string, SiteMail]> {
  const to = 'petr@example.cz'
  return [
    ['invite', inviteMail(c, { to, inviter: 'Jana Nováková', role: ROLE_NAMES[c.lang].editor!, url: LINK, days: 7 })],
    ['invite + account', inviteMail(c, { to, inviter: 'Jana Nováková', role: ROLE_NAMES[c.lang].admin!, url: LINK, days: 7, account: true })],
    ['reset', resetMail(c, { to, url: LINK })],
    ['confirm', emailConfirmMail(c, { to, url: LINK, hours: 24 })],
    ['requested', emailRequestedMail(c, { to, masked: 'p…y@example.cz', url: `${SITE_URL}/admin/forgot` })],
    ['changed by the person', emailChangedMail(c, { to, masked: 'p…y@example.cz', days: 7, revertUrl: LINK })],
    ['changed by an admin', emailChangedMail(c, { to, masked: 'p…y@example.cz', days: 7 })],
    ['set', emailSetMail(c, { to, url: `${SITE_URL}/admin/login` })],
    ['reverted', emailRevertedMail(c, { to, restored: 'p…r@example.cz' })],
    ['in use', emailInUseMail(c, { to })],
    ['form', submissionMail(c, { form: 'Rezervace akce', fields: FIELDS(true), name: 'Karel Dvořák', replyTo: 'karel@example.cz', adminUrl: `${SITE_URL}/admin/booking/1` })],
    ['form, no address', submissionMail(c, { form: 'Rezervace akce', fields: FIELDS(false), adminUrl: `${SITE_URL}/admin/booking/1` })],
  ]
}

const accountMails = (lang: 'cs' | 'en') => {
  const to = { email: 'jana@example.cz', name: 'Jana Nováková', locale: lang }
  const base = 'https://account.tinyzoo.dev'
  return [
    ['verify', accountVerifyMail(base, to, `${base}/verify?token=x`)],
    ['reset', accountResetMail(base, to, `${base}/reset?token=x`)],
    ['ready', accountSiteReadyMail(base, to, { name: 'Bistro Kmín', publicUrl: 'https://kmin.tinyzoo.site', picture: emailPictureOf('restaurant', 'talir') }, 'https://kmin.tinyzoo.site/api/cms/_auth/account/start?next=/admin')],
  ] as const
}

/** Every attribute value of the HTML. */
const attributes = (html: string) => [...html.matchAll(/\s[\w:-]+="([^"]*)"/g)].map((m) => m[1]!)

describe('the subjects', () => {
  it('follow the approved patterns: "<topic> · {site}" for the website e-mails', () => {
    const subjects = (lang: MailLang) => Object.fromEntries(siteMails(ctx(lang)).map(([k, m]) => [k, m.subject]))
    expect(subjects('cs')).toEqual({
      'invite': 'Pozvánka ke správě · Bistro Kmín',
      'invite + account': 'Pozvánka ke správě · Bistro Kmín',
      'reset': 'Nové heslo · Bistro Kmín',
      'confirm': 'Potvrďte nový e-mail · Bistro Kmín',
      'requested': 'Žádost o změnu e-mailu · Bistro Kmín',
      'changed by the person': 'Přihlašovací e-mail se změnil · Bistro Kmín',
      'changed by an admin': 'Přihlašovací e-mail se změnil · Bistro Kmín',
      'set': 'Váš přihlašovací e-mail · Bistro Kmín',
      'reverted': 'Přihlašovací e-mail byl vrácen · Bistro Kmín',
      'in use': 'Vaše e-mailová adresa · Bistro Kmín',
      'form': 'Rezervace akce: Karel Dvořák · Bistro Kmín',
      'form, no address': 'Nová zpráva: Rezervace akce · Bistro Kmín',
    })
    expect(subjects('en')).toMatchObject({ 'invite': 'You’re invited to Bistro Kmín', 'reset': 'Reset password · Bistro Kmín', 'reverted': 'Sign-in e-mail restored · Bistro Kmín', 'form, no address': 'New message: Rezervace akce · Bistro Kmín' })
    expect(subjects('de')).toMatchObject({ 'invite': 'Einladung zu Bistro Kmín', 'reset': 'Neues Passwort · Bistro Kmín', 'changed by an admin': 'Anmelde-E-Mail geändert · Bistro Kmín', 'form': 'Rezervace akce: Karel Dvořák · Bistro Kmín' })
  })

  it('of the account e-mails', () => {
    expect(accountMails('cs').map(([, m]) => m.subject)).toEqual(['Potvrďte svůj e-mail', 'Nové heslo k účtu tinyzoo', 'Bistro Kmín je online'])
    expect(accountMails('en').map(([, m]) => m.subject)).toEqual(['Confirm your e-mail', 'Reset your tinyzoo password', 'Bistro Kmín is live'])
  })
})

describe('the sender', () => {
  it('is the site’s name for the admin e-mails and "{site} – web" for a form', () => {
    expect(siteMails(ctx('cs')).map(([, m]) => m.fromName)).toEqual([...Array(10).fill('Bistro Kmín'), 'Bistro Kmín – web', 'Bistro Kmín – web'])
    expect(siteMails(ctx('en')).at(-1)![1].fromName).toBe('Bistro Kmín – website')
    expect(siteMails(ctx('de')).at(-1)![1].fromName).toBe('Bistro Kmín – Website')
  })

  it('keeps the configured address and only sets the display name, without line breaks', () => {
    expect(fromWithName('CMS <no-reply@notify.example>', 'Bistro Kmín')).toBe('CMS <no-reply@notify.example>')
    expect(fromWithName('<no-reply@notify.example>', 'Bistro Kmín')).toEqual({ name: 'Bistro Kmín', address: 'no-reply@notify.example' })
    expect(fromWithName('no-reply@notify.example', 'Bistro "Kmín"')).toEqual({ name: 'Bistro "Kmín"', address: 'no-reply@notify.example' })
    expect(fromWithName('no-reply@notify.example', 'Evil\r\nBcc: x@y.z')).toEqual({ name: 'Evil Bcc: x@y.z', address: 'no-reply@notify.example' })
    expect(fromWithName('no-reply@notify.example', '  ')).toBe('no-reply@notify.example')
    expect(fromWithName('not an address', 'Bistro')).toBe('not an address')
  })
})

describe('Reply-To of the account e-mails', () => {
  it('is NUXT_MAIL_REPLY_TO when set, with "tinyzoo" as the sender’s name', () => {
    expect(accountMailHeaders({ from: 'tinyzoo <no-reply@notify.tinyzoo.dev>', replyTo: 'hello@tinyzoo.dev' })).toEqual({ from: 'tinyzoo <no-reply@notify.tinyzoo.dev>', replyTo: 'hello@tinyzoo.dev' })
  })

  it('is left out when not configured (the default)', () => {
    const headers = accountMailHeaders({ from: 'no-reply@notify.tinyzoo.dev', replyTo: '' })
    expect(headers).toEqual({ from: { name: 'tinyzoo', address: 'no-reply@notify.tinyzoo.dev' } })
    expect('replyTo' in headers).toBe(false)
  })
})

describe('website e-mails never mention tinyzoo', () => {
  it('except the one sentence of an invitation about the tinyzoo account', () => {
    const sentence: Record<MailLang, string> = {
      cs: 'Pokud máte účet tinyzoo se stejnou e-mailovou adresou, můžete se přihlásit rovnou přes něj.',
      en: 'If your tinyzoo account uses this e-mail address, you can sign in with it straight away.',
      de: 'Wenn Ihr tinyzoo-Konto diese E-Mail-Adresse verwendet, können Sie sich direkt damit anmelden.',
    }
    for (const lang of LANGS) {
      for (const withBrand of [true, false]) {
        for (const [kind, m] of siteMails(ctx(lang, withBrand ? { colour: '#1F3B2D', logo: true } : {}))) {
          const all = [m.subject, m.fromName, m.html, m.text].join('\n')
          if (kind === 'invite + account') {
            expect(m.text, kind).toContain(sentence[lang])
            expect(all.split(sentence[lang]).join('').replace(/ |&nbsp;/g, ' ').split(sentence[lang]).join(''), `${lang} ${kind}`).not.toMatch(/tinyzoo/i)
          }
          else expect(all, `${lang} ${kind}`).not.toMatch(/tinyzoo/i)
        }
      }
    }
  })
})

describe('escaping', () => {
  it('escapes every value: the site, the inviter, the role, the addresses, a form’s fields', () => {
    const evil = '<script>alert(1)</script> & "q"'
    const c = ctx('en', { site: evil })
    const mails = [
      inviteMail(c, { to: 'a@x.test', inviter: evil, role: evil, url: `${SITE_URL}/a?b=1&c="d"`, days: 7 }),
      emailChangedMail(c, { to: evil, masked: evil, days: 7, revertUrl: LINK }),
      submissionMail(c, { form: evil, fields: [{ label: evil, value: evil }, { label: 'Message', value: evil, multiline: true }, { label: 'E-mail', value: 'a"b@x.test', email: true }], name: evil, replyTo: 'a"b@x.test', adminUrl: `${SITE_URL}/admin/x?y="z"` }),
    ]
    for (const m of mails) {
      expect(m.html).not.toContain('<script>')
      expect(m.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;q&quot;')
      for (const value of attributes(m.html)) expect(value).not.toMatch(/[<>"]/)
    }
    expect(mails[0]!.html).toContain('href="https://kmin.example/a?b=1&amp;c=&quot;d&quot;"')
    expect(mails[0]!.subject).toBe(`You’re invited to ${evil}`) // the subject is plain text
  })
})

describe('Czech typography', () => {
  it('puts a non-breaking space after one-letter words', () => {
    expect(nb('v lese a v poli')).toBe('v lese a v poli')
    expect(nb('K webu (s heslem) i „z domova“')).toBe('K webu (s heslem) i „z domova“')
    expect(nb('Vánoce a')).toBe('Vánoce a') // nothing follows: nothing to bind
  })

  it('in the text of Czech HTML, never inside an attribute, never in English or German', () => {
    const c = ctx('cs', { site: 'Kavárna u Nováků', logo: true })
    for (const [kind, m] of siteMails(c)) {
      for (const value of attributes(m.html)) expect(value, `${kind}: ${value}`).not.toMatch(/&nbsp;| /)
      expect(m.html, kind).toContain('Kavárna u&nbsp;Nováků')
      expect(m.html, kind).toContain('alt="Kavárna u Nováků"')
      expect(m.text, kind).not.toMatch(/&nbsp;| /)
    }
    expect(inviteMail(c, { to: 'a@x.test', inviter: 'Jana', role: 'editor', url: LINK, days: 7 }).html).toContain('V&nbsp;administraci budete mít přístup jako editor – můžete v&nbsp;ní upravovat obsah webu.')
    for (const lang of ['en', 'de'] as const) {
      for (const [kind, m] of siteMails(ctx(lang, { site: 'Café a la Carte' }))) expect(m.html, `${lang} ${kind}`).not.toContain('a&nbsp;la')
    }
    for (const [kind, m] of accountMails('cs')) for (const value of attributes(m.html)) expect(value, `${kind}: ${value}`).not.toMatch(/&nbsp;| /)
  })
})

describe('the brand at the top', () => {
  it('is the logo (PNG, 160 px, the name as alt) when the site has one', () => {
    const m = resetMail(ctx('cs', { logo: true, colour: '#1F3B2D' }), { to: 'a@x.test', url: LINK })
    expect(m.html).toContain(`<img src="${LOGO}" width="160" alt="Bistro Kmín"`)
  })

  it('is the site’s name as a bold wordmark without a logo, in charcoal without a colour', () => {
    const c = ctx('cs')
    expect(c.brand).toMatchObject({ logoUrl: null, primary: MAIL_COLORS.charcoal, onPrimary: '#FFFFFF', tint: MAIL_COLORS.plainTint })
    for (const [kind, m] of siteMails(c)) {
      expect(m.html, kind).not.toContain('<img')
      expect(m.html, kind).toMatch(/font-weight:800;letter-spacing:-0\.01em;color:#131313">Bistro Kmín<\/span>/)
    }
  })

  it('the footer names the site and its host, the name linking to the site', () => {
    const m = emailInUseMail(ctx('de'), { to: 'a@x.test' })
    expect(m.html).toContain(`<a href="${SITE_URL}" style="color:#6E6F75;text-decoration:none;font-weight:600">Bistro Kmín</a> · kmin.example`)
    expect(m.text.trimEnd().split('\n').at(-1)).toBe('Bistro Kmín · kmin.example')
    const unknown = emailInUseMail({ ...ctx('de'), siteUrl: null, host: null }, { to: 'a@x.test' })
    expect(unknown.text.trimEnd().split('\n').at(-1)).toBe('Bistro Kmín')
  })
})

describe('the contact-form e-mail', () => {
  it('puts the longest multi-line field in a tinted box and the rest in rows, the address as a link', () => {
    const c = ctx('cs', { colour: '#1F3B2D' })
    const m = submissionMail(c, { form: 'Rezervace akce', fields: FIELDS(true), name: 'Karel Dvořák', replyTo: 'karel@example.cz', adminUrl: `${SITE_URL}/admin/booking/1` })
    expect(m.html).toContain(`background:${c.brand.tint};border-radius:12px`)
    expect(m.html).toContain('Dobrý den,<br>šlo by zarezervovat salonek?<br><br>Děkuji')
    expect(m.html).toContain('>Poznámka</td>') // a shorter multi-line field stays a row
    expect(m.html).not.toContain('>Zpráva</td>')
    expect(m.html).toContain('<a href="mailto:karel@example.cz?subject=Re%3A%20Rezervace%20akce%3A%20Karel%20Dvo%C5%99%C3%A1k%20%C2%B7%20Bistro%20Km%C3%ADn"')
    expect(m.html).toContain('>Ano</td>')
    expect(m.html).toContain('Formulář · Rezervace akce')
    expect(m.html).toContain('Karel Dvořák vám píše')
    expect(m.html).toContain('>Dobrý den, šlo by zarezervovat salonek? Děkuji&#8199;') // the preheader: the message's first words
  })

  it('replies to the visitor with the main button and opens the admin with the second', () => {
    const m = submissionMail(ctx('en'), { form: 'Booking', fields: FIELDS(true), name: 'Karel', replyTo: 'karel@example.cz', adminUrl: `${SITE_URL}/admin/booking/1` })
    expect(m.html.indexOf('>Reply</a>')).toBeLessThan(m.html.indexOf('>Open in the admin</a>'))
    expect(m.text).toContain(`Open in the admin: ${SITE_URL}/admin/booking/1`)
    expect(m.text).toContain('Sent from the “Booking” form on your website. Replying goes straight to karel@example.cz.')
  })

  it('without the visitor’s address: the admin is the main button, the footer says no more', () => {
    const m = submissionMail(ctx('cs'), { form: 'Rezervace akce', fields: FIELDS(false), adminUrl: `${SITE_URL}/admin/booking/1` })
    expect(m.html).not.toContain('mailto:')
    expect(m.html).toContain('>Otevřít v&nbsp;administraci</a>')
    expect(m.html).toContain('Nová zpráva z&nbsp;webu')
    expect(m.text).toContain('Zprávu poslal formulář „Rezervace akce“ na vašem webu. Kdo tyto zprávy dostává, nastavíte v administraci.')
    expect(m.html).toContain('>–</td>') // an empty field
  })

  it('without any message: the preheader names the form', () => {
    const m = submissionMail(ctx('de'), { form: 'Kontakt', fields: [{ label: 'Name', value: 'Jana' }], name: 'Jana', adminUrl: null })
    expect(m.html).toContain('>Neue Nachricht über das Formular „Kontakt“.&#8199;')
  })
})

describe('the account e-mails', () => {
  it('greet without a name in Czech and with the first name in English', () => {
    for (const [, m] of accountMails('cs')) expect(m.text).toMatch(/\n\nDobrý den,\n\n/)
    for (const [, m] of accountMails('en')) expect(m.text).toMatch(/\n\nHi Jana,\n\n/)
    expect(accountVerifyMail('https://a.test', { email: 'x@y.z', name: '', locale: 'en' }, 'https://a.test/v').text).toContain('\n\nHi,\n\n')
  })

  it('wear tinyzoo’s cream band with the logo and one animal per e-mail, as PNGs from the app', () => {
    const [verify, reset, ready] = accountMails('cs').map(([, m]) => m.html)
    for (const html of [verify!, reset!, ready!]) {
      expect(html).toContain(`background:${MAIL_COLORS.cream};padding:28px 36px 0`)
      expect(html).toContain('<img src="https://account.tinyzoo.dev/email/logo.png" width="112" alt="tinyzoo"')
      expect(html).toContain('Potřebujete pomoct? Odpovězte na tento e-mail nebo napište na <a href="mailto:hello@tinyzoo.dev"')
    }
    expect(verify).toContain('src="https://account.tinyzoo.dev/email/bird.png"')
    expect(reset).toContain('src="https://account.tinyzoo.dev/email/turtle.png"')
    expect(ready).toContain('src="https://account.tinyzoo.dev/email/frog.png"')
  })

  it('“your website is live” shows the template’s picture, the steps, the admin button and the website’s link', () => {
    const [, , [, m]] = accountMails('cs')
    expect(m.html).toContain('<img src="https://account.tinyzoo.dev/templates/restaurant/talir-email.jpg" width="486" alt="Náhled webu Bistro Kmín"')
    expect(m.html).toContain('href="https://kmin.tinyzoo.site/api/cms/_auth/account/start?next=/admin"')
    expect(m.text).toContain('1. Přepište ukázkové texty a nahrajte vlastní fotky.')
    expect(m.text).toContain('Otevřít administraci: https://kmin.tinyzoo.site/api/cms/_auth/account/start?next=/admin')
    expect(m.html).toContain('Nebo <a href="https://kmin.tinyzoo.site"')
  })

  it('the picture of a look, or of the first look when the site names none', () => {
    expect(emailPictureOf('restaurant', 'talir')).toBe('/templates/restaurant/talir-email.jpg')
    expect(emailPictureOf('restaurant', null)).toMatch(/^\/templates\/restaurant\/[\w-]+-email\.jpg$/)
    expect(emailPictureOf('basic', null)).toBe('/templates/basic/basic-email.jpg')
    expect(emailPictureOf('nothing', null)).toBeNull()
  })
})

describe('what mail apps need', () => {
  const every = () => [
    ...LANGS.flatMap((l) => [...siteMails(ctx(l)), ...siteMails(ctx(l, { colour: '#1F3B2D', logo: true }))]).map(([k, m]) => [k, m.html] as const),
    ...(['cs', 'en'] as const).flatMap((l) => accountMails(l).map(([k, m]) => [`account ${k}`, m.html] as const)),
  ]

  it('a viewport, light colours only, 560 px at most, a hidden preheader, no web fonts, PNG or JPEG pictures with alt texts', () => {
    for (const [kind, html] of every()) {
      expect(html, kind).toContain('<meta name="viewport" content="width=device-width,initial-scale=1">')
      expect(html, kind).toContain('<meta name="color-scheme" content="light">')
      expect(html, kind).toContain('max-width:560px')
      expect(html, kind).toMatch(/<div style="display:none;max-height:0;[^"]*">[^<]+&#8199;/)
      expect(html, kind).not.toMatch(/<link|@import|@font-face|fonts\.googleapis/)
      expect(html, kind).toContain('font-family:Manrope,Inter,-apple-system,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif')
      for (const img of html.match(/<img [^>]+>/g) ?? []) {
        expect(img, kind).toMatch(/ alt="[^"]*"/)
        expect(img, kind).toMatch(/src="[^"]+\.(png|jpg)(\?[^"]*)?"/)
      }
    }
  })

  it('the text version has every link of the HTML’s buttons', () => {
    for (const lang of LANGS) {
      for (const [kind, m] of siteMails(ctx(lang))) {
        const buttons = [...m.html.matchAll(/class="tz-btn"[^>]*><a href="([^"]+)"/g)].map((x) => x[1]!.replace(/&amp;/g, '&'))
        for (const url of buttons) expect(m.text, `${lang} ${kind}`).toContain(url)
      }
    }
  })

  it('renders a letter with nothing but a title and a footer', () => {
    const { html, text } = renderMail({ lang: 'en', brand: ctx('en').brand, preheader: 'p', title: 'Just this', body: [], footer: { reason: 'why', brand: { name: 'Site' } } })
    expect(html).toContain('>Just this</h1>')
    expect(text).toBe('Just this\n\n—\nwhy\nSite\n')
  })
})
