// The e-mails of the account app (account.tinyzoo.dev), in Czech and English: confirm the
// e-mail, a new password, and "your website is live". Plain functions (the unit tests and the
// preview gallery, scripts/emails-preview.ts, call them); server/utils/mail.ts gives them the
// app's address and sends them.
//
// They wear tinyzoo's brand in the letter every tinyzoo e-mail shares
// (packages/cms/server/mail/layout.ts): a cream band with the logo and one animal per e-mail,
// the charcoal button. The pictures are PNG at twice their size, served by this app
// (public/email/*.png, made from app/assets/brand/logo/logo-primary.svg and
// site/public/animals/*.svg; the website's preview is public/templates/<template>/<look>-email.jpg).
import { fromWithName, hostOf, MAIL_COLORS, renderMail, type MailBlock, type MailBrand, type MailLetter } from '../../../packages/cms/server/mail/layout'

export type AccountLang = 'cs' | 'en'

/** Who gets the e-mail. */
export interface AccountRecipient { email: string; name: string; locale: AccountLang }

/** An e-mail ready to send. */
export interface AccountMail { to: string; subject: string; text: string; html: string }

/** The display name of every account e-mail. */
export const SENDER_NAME = 'tinyzoo'

/**
 * From and Reply-To of an account e-mail: "tinyzoo" with the configured address
 * (NUXT_MAIL_FROM), and replies to NUXT_MAIL_REPLY_TO when it is set (the footer says
 * "reply to this e-mail"), else no Reply-To.
 */
export function accountMailHeaders(c: { from: string; replyTo?: string }): { from: string | { name: string; address: string }; replyTo?: string } {
  const replyTo = String(c.replyTo ?? '').trim()
  return { from: fromWithName(c.from, SENDER_NAME), ...(replyTo ? { replyTo } : {}) }
}

/** The address people write to for help: the footer names it. */
export const HELP_EMAIL = 'hello@tinyzoo.dev'
const HOME = 'https://tinyzoo.dev'

const TRAILING_SLASHES = /\/+$/

const firstName = (name: string) => name.trim().split(' ').filter(Boolean)[0] ?? ''

/** "Dobrý den," never with a name (Czech names would need the vocative); "Hi Jana," in English. */
function greeting(to: AccountRecipient): string {
  if (to.locale === 'cs') return 'Dobrý den,'
  const n = firstName(to.name)
  return n ? `Hi ${n},` : 'Hi,'
}

const HELP: Record<AccountLang, string> = {
  cs: `Potřebujete pomoct? Odpovězte na tento e-mail nebo napište na ${HELP_EMAIL}.`,
  en: `Need help? Reply to this e-mail or write to ${HELP_EMAIL}.`,
}
const FALLBACK: Record<AccountLang, string> = {
  cs: 'Tlačítko nefunguje? Zkopírujte tento odkaz do prohlížeče:',
  en: 'Button not working? Copy this link into your browser:',
}

/** tinyzoo's brand in the letter: the logo PNG from this app, charcoal, cream. */
function tinyzooBrand(base: string): MailBrand {
  return { site: 'tinyzoo', logoUrl: `${base}/email/logo.png`, primary: MAIL_COLORS.charcoal, onPrimary: MAIL_COLORS.white, link: MAIL_COLORS.charcoal, tint: MAIL_COLORS.cream }
}

type Animal = 'bird' | 'turtle' | 'frog'

function accountLetter(o: { base: string; to: AccountRecipient; animal: Animal; subject: string; reason: string } & Omit<MailLetter, 'lang' | 'brand' | 'footer' | 'animal' | 'greeting'>): AccountMail {
  const { base: rawBase, to, animal, subject, reason, ...rest } = o
  const base = rawBase.replace(TRAILING_SLASHES, '')
  const letter: MailLetter = {
    ...rest,
    lang: to.locale,
    brand: tinyzooBrand(base),
    animal: { src: `${base}/email/${animal}.png` },
    greeting: greeting(to),
    footer: { reason, help: { text: HELP[to.locale], email: HELP_EMAIL }, brand: { name: 'tinyzoo.dev', url: HOME } },
  }
  return { to: to.email, subject, ...renderMail(letter) }
}

/** Confirm the e-mail address. `base`: this app's public address. */
export function accountVerifyMail(base: string, to: AccountRecipient, url: string): AccountMail {
  const w = to.locale === 'en'
    ? {
        subject: 'Confirm your e-mail', preheader: 'One click and your tinyzoo account is ready.', title: 'Confirm your e-mail',
        body: 'Thanks for signing up for tinyzoo. Please confirm that this e-mail address is yours – then you can create your first website.',
        button: 'Confirm e-mail', note: 'This link is valid for 3 days.',
        reason: `We sent this e-mail to ${to.email} because someone created a tinyzoo account with it. If this wasn’t you, you can delete it.`,
      }
    : {
        subject: 'Potvrďte svůj e-mail', preheader: 'Jedno kliknutí a váš účet v tinyzoo je připravený.', title: 'Potvrďte svůj e-mail',
        body: 'děkujeme za registraci v tinyzoo. Potvrďte prosím, že tato e-mailová adresa patří vám – hned potom si můžete založit první web.',
        button: 'Potvrdit e-mail', note: 'Odkaz platí 3 dny.',
        reason: `Tento e-mail jsme poslali na adresu ${to.email}, protože s ní někdo založil účet v tinyzoo. Pokud jste to nebyli vy, klidně ho smažte.`,
      }
  return accountLetter({
    base, to, animal: 'bird', subject: w.subject, preheader: w.preheader, title: w.title, body: [{ p: w.body }],
    button: { label: w.button, url }, note: w.note, fallback: { label: FALLBACK[to.locale], url }, reason: w.reason,
  })
}

/** A new password. */
export function accountResetMail(base: string, to: AccountRecipient, url: string): AccountMail {
  const w = to.locale === 'en'
    ? {
        subject: 'Reset your tinyzoo password', preheader: 'The link to set a new password is valid for 1 hour.', title: 'Set a new password',
        body: 'We received a request to reset the password for your tinyzoo account. Use the button below to choose a new one.',
        button: 'Set a new password', note: 'This link is valid for 1 hour. If you didn’t ask for a new password, you can ignore this e-mail – your password stays the same.',
        reason: `We sent this e-mail to ${to.email} because someone asked to reset the password for this tinyzoo account.`,
      }
    : {
        subject: 'Nové heslo k účtu tinyzoo', preheader: 'Odkaz na nastavení nového hesla platí 1 hodinu.', title: 'Nastavte si nové heslo',
        body: 'dostali jsme žádost o nové heslo k vašemu účtu v tinyzoo. Nové heslo si nastavíte přes tlačítko níže.',
        button: 'Nastavit nové heslo', note: 'Odkaz platí 1 hodinu. Pokud jste o nové heslo nežádali, nic se neděje – vaše heslo zůstává stejné.',
        reason: `Tento e-mail jsme poslali na adresu ${to.email}, protože někdo požádal o nové heslo k účtu v tinyzoo.`,
      }
  return accountLetter({
    base, to, animal: 'turtle', subject: w.subject, preheader: w.preheader, title: w.title, body: [{ p: w.body }],
    button: { label: w.button, url }, note: w.note, fallback: { label: FALLBACK[to.locale], url }, reason: w.reason,
  })
}

/**
 * "Your website is live": the website's preview card, the first steps, a button into its admin
 * (`adminUrl`) and a link to the website itself. `picture`: the preview's path in this app
 * (emailPictureOf), or null: no card.
 */
export function accountSiteReadyMail(base: string, to: AccountRecipient, site: { name: string; publicUrl: string; picture: string | null }, adminUrl: string): AccountMail {
  const cleanBase = base.replace(TRAILING_SLASHES, '')
  const host = hostOf(site.publicUrl) ?? site.publicUrl
  const en = to.locale === 'en'
  const w = en
    ? {
        subject: `${site.name} is live`, preheader: `${host} – and what to do first.`, title: 'Your website is live',
        body: `Your new website ${site.name} is live and anyone can visit it now.`, alt: `Preview of ${site.name}`,
        next: 'What to do next',
        steps: ['Replace the sample text and upload your own photos.', 'Add your contact details, logo, and key information.', 'Invite colleagues who will edit the website with you.'],
        button: 'Open the admin', line: { before: 'Or ', label: 'view your website', after: ' the way visitors see it.' },
        reason: `We sent this e-mail to ${to.email} because you created the website ${site.name} in tinyzoo.`,
      }
    : {
        subject: `${site.name} je online`, preheader: `${host} – a co udělat jako první.`, title: 'Váš web je online',
        body: `váš nový web ${site.name} je online a kdokoli ho teď může otevřít.`, alt: `Náhled webu ${site.name}`,
        next: 'Co dál',
        steps: ['Přepište ukázkové texty a nahrajte vlastní fotky.', 'Doplňte kontakty, logo a základní informace.', 'Pozvěte kolegy, kteří budou web upravovat s vámi.'],
        button: 'Otevřít administraci', line: { before: 'Nebo ', label: 'zobrazte web', after: ' tak, jak ho vidí návštěvníci.' },
        reason: `Tento e-mail jsme poslali na adresu ${to.email}, protože jste v tinyzoo založili web ${site.name}.`,
      }
  const body: MailBlock[] = [{ p: w.body }]
  if (site.picture) body.push({ card: { img: cleanBase + site.picture, alt: w.alt, name: site.name, url: site.publicUrl, host } })
  body.push({ heading: w.next }, { steps: w.steps })
  return accountLetter({
    base: cleanBase, to, animal: 'frog', subject: w.subject, preheader: w.preheader, title: w.title, body,
    button: { label: w.button, url: adminUrl }, linkLine: { ...w.line, url: site.publicUrl },
    fallback: { label: FALLBACK[to.locale], url: adminUrl }, reason: w.reason,
  })
}
