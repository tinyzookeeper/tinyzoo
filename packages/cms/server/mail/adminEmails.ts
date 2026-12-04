import { renderMail, type MailBlock, type MailBrand, type MailLang, type MailLetter } from './layout'

// The words of every e-mail a website's admin sends, in Czech, English and German, and the
// letters made of them (layout.ts). Plain functions: server/utils/cmsEmails.ts gives them the
// site's name, brand and language; the unit tests and the preview gallery call them directly.
//
// The site's e-mails carry only the site: its name, its logo or wordmark, its colour, its
// address. Never tinyzoo, except the one optional sentence of an invitation about signing in
// with a tinyzoo account.

/** What every e-mail of one site needs. */
export interface SiteMailContext {
  lang: MailLang
  /** The site's name, in the e-mail's language. */
  site: string
  brand: MailBrand
  /** The site's public address (https://…), or null when unknown: the footer shows the name alone. */
  siteUrl: string | null
  /** Its host for the footer ("kmin.tinyzoo.site"), or null. */
  host: string | null
}

/** An e-mail ready to send (the recipient is the caller's). `fromName`: the display name of From. */
export interface SiteMail { subject: string; html: string; text: string; fromName: string }

// ── numbers ──────────────────────────────────────────────────────────────────

/** cs: 1 den / 2–4 dny / 5+ dní. */
const csDays = (n: number) => `${n} ${n === 1 ? 'den' : n >= 2 && n <= 4 ? 'dny' : 'dní'}`
/** cs genitive ("do 7 dní"): 1 dne / n dní. */
const csDaysGen = (n: number) => `${n} ${n === 1 ? 'dne' : 'dní'}`
/** cs: 1 hodinu / 2–4 hodiny / 5+ hodin. */
const csHours = (n: number) => `${n} ${n === 1 ? 'hodinu' : n >= 2 && n <= 4 ? 'hodiny' : 'hodin'}`
const enDays = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`
const enHours = (n: number) => `${n} ${n === 1 ? 'hour' : 'hours'}`
const deDays = (n: number) => `${n} ${n === 1 ? 'Tag' : 'Tage'}`
/** de dative ("innerhalb von 7 Tagen"). */
const deDaysDat = (n: number) => `${n} ${n === 1 ? 'Tag' : 'Tagen'}`
const deHours = (n: number) => `${n} ${n === 1 ? 'Stunde' : 'Stunden'}`

// ── shared words ─────────────────────────────────────────────────────────────

const HELLO: Record<MailLang, string> = { cs: 'Dobrý den,', en: 'Hello,', de: 'Guten Tag,' }
const FALLBACK: Record<MailLang, string> = {
  cs: 'Tlačítko nefunguje? Zkopírujte tento odkaz do prohlížeče:',
  en: 'Button not working? Copy this link into your browser:',
  de: 'Funktioniert die Schaltfläche nicht? Kopieren Sie diesen Link in Ihren Browser:',
}
const SECURITY: Record<MailLang, string> = { cs: 'Bezpečnostní upozornění', en: 'Security notice', de: 'Sicherheitshinweis' }
const NOT_YOU: Record<MailLang, string> = { cs: 'Nebyli jste to vy?', en: 'Wasn’t you?', de: 'Waren Sie das nicht?' }

/** The role as an invitation names it, built-in roles in the sentence's language. */
export const ROLE_NAMES: Record<MailLang, Record<string, string>> = {
  cs: { admin: 'administrátor', editor: 'editor', author: 'autor' },
  en: { admin: 'an administrator', editor: 'an editor', author: 'an author' },
  de: { admin: 'Administrator', editor: 'Redakteur', author: 'Autor' },
}

/** One site letter: the context's brand, footer and language around the e-mail's own words. */
function siteLetter(ctx: SiteMailContext, subject: string, m: Omit<MailLetter, 'lang' | 'brand' | 'footer'> & { reason: string }): SiteMail {
  const { reason, ...rest } = m
  const letter: MailLetter = {
    ...rest,
    lang: ctx.lang,
    brand: ctx.brand,
    greeting: rest.greeting ?? HELLO[ctx.lang],
    footer: { reason, brand: { name: ctx.site, url: ctx.siteUrl, host: ctx.host } },
  }
  return { subject, fromName: ctx.site, ...renderMail(letter) }
}

const action = (lang: MailLang, label: string, url: string) => ({ button: { label, url }, fallback: { label: FALLBACK[lang], url } })

// ── the e-mails ──────────────────────────────────────────────────────────────

/** An invitation into the admin. `role`: as the sentence names it (ROLE_NAMES, or a custom role's label). `account`: the site lets people sign in with a tinyzoo account. */
export function inviteMail(ctx: SiteMailContext, o: { to: string; inviter: string; role: string; url: string; days: number; account?: boolean }): SiteMail {
  const { lang, site } = ctx
  const { inviter, role, days } = o
  const w = {
    cs: {
      subject: `Pozvánka ke správě · ${site}`,
      preheader: `${inviter} vás zve do administrace webu ${site}.`,
      title: 'Pozvánka do administrace',
      body: `${inviter} vás zve do administrace webu ${site}. V administraci budete mít přístup jako ${role} – můžete v ní upravovat obsah webu.`,
      account: 'Pokud máte účet tinyzoo se stejnou e-mailovou adresou, můžete se přihlásit rovnou přes něj.',
      button: 'Přijmout pozvánku',
      note: `Pozvánka platí ${csDays(days)}.`,
      reason: `Tento e-mail jsme poslali na adresu ${o.to}, protože vás ${inviter} zve ke správě webu ${site}. Pokud pozvánku nečekáte, klidně ho smažte.`,
    },
    en: {
      subject: `You’re invited to ${site}`,
      preheader: `${inviter} invited you to the admin of ${site}.`,
      title: `You’re invited to manage ${site}`,
      body: `${inviter} invited you to manage the content of ${site} as ${role}.`,
      account: 'If your tinyzoo account uses this e-mail address, you can sign in with it straight away.',
      button: 'Accept invitation',
      note: `This invitation is valid for ${enDays(days)}.`,
      reason: `We sent this e-mail to ${o.to} because ${inviter} invited you to manage ${site}. If you weren’t expecting this, you can delete it.`,
    },
    de: {
      subject: `Einladung zu ${site}`,
      preheader: `${inviter} lädt Sie in die Verwaltung von ${site} ein.`,
      title: 'Einladung zur Website-Verwaltung',
      body: `${inviter} lädt Sie ein, die Inhalte von ${site} als ${role} zu verwalten.`,
      account: 'Wenn Ihr tinyzoo-Konto diese E-Mail-Adresse verwendet, können Sie sich direkt damit anmelden.',
      button: 'Einladung annehmen',
      note: `Die Einladung ist ${deDays(days)} gültig.`,
      reason: `Diese E-Mail ging an ${o.to}, weil ${inviter} Sie zur Verwaltung von ${site} einlädt. Wenn Sie keine Einladung erwarten, können Sie sie einfach löschen.`,
    },
  }[lang]
  const body: MailBlock[] = [{ p: w.body }]
  if (o.account) body.push({ p: w.account })
  return siteLetter(ctx, w.subject, { preheader: w.preheader, title: w.title, body, ...action(lang, w.button, o.url), note: w.note, reason: w.reason })
}

/** A password-reset link. */
export function resetMail(ctx: SiteMailContext, o: { to: string; url: string }): SiteMail {
  const { lang, site } = ctx
  const w = {
    cs: {
      subject: `Nové heslo · ${site}`,
      preheader: 'Odkaz na nastavení nového hesla platí 1 hodinu.',
      title: 'Nastavte si nové heslo',
      body: `dostali jsme žádost o nové heslo k vašemu účtu na webu ${site}. Nové heslo si nastavíte přes tlačítko níže.`,
      button: 'Nastavit nové heslo',
      note: 'Odkaz platí 1 hodinu. Pokud jste o nové heslo nežádali, nic se neděje – vaše heslo zůstává stejné.',
      reason: `Tento e-mail jsme poslali na adresu ${o.to}, protože někdo požádal o nové heslo do administrace webu ${site}.`,
    },
    en: {
      subject: `Reset password · ${site}`,
      preheader: 'The link to set a new password is valid for 1 hour.',
      title: 'Set a new password',
      body: `Someone asked to reset the password for your account at ${site}. Use the button below to choose a new one.`,
      button: 'Set a new password',
      note: 'This link is valid for 1 hour. If you didn’t ask for this, you can ignore this e-mail – your password stays the same.',
      reason: `We sent this e-mail to ${o.to} because someone asked to reset the password for ${site}.`,
    },
    de: {
      subject: `Neues Passwort · ${site}`,
      preheader: 'Der Link für ein neues Passwort ist 1 Stunde gültig.',
      title: 'Neues Passwort festlegen',
      body: `für Ihr Konto bei ${site} wurde ein neues Passwort angefordert. Über die Schaltfläche unten legen Sie ein neues fest.`,
      button: 'Neues Passwort festlegen',
      note: 'Der Link ist 1 Stunde gültig. Wenn Sie das nicht angefordert haben, können Sie diese E-Mail ignorieren – Ihr Passwort bleibt unverändert.',
      reason: `Diese E-Mail ging an ${o.to}, weil für Ihr Konto bei ${site} ein neues Passwort angefordert wurde.`,
    },
  }[lang]
  return siteLetter(ctx, w.subject, { preheader: w.preheader, title: w.title, body: [{ p: w.body }], ...action(lang, w.button, o.url), note: w.note, reason: w.reason })
}

/** To the new address: the link that makes the change. */
export function emailConfirmMail(ctx: SiteMailContext, o: { to: string; url: string; hours: number }): SiteMail {
  const { lang, site } = ctx
  const { hours } = o
  const w = {
    cs: {
      subject: `Potvrďte nový e-mail · ${site}`,
      preheader: `Odkaz platí ${csHours(hours)}. Dokud ho neotevřete, nic se nemění.`,
      title: 'Potvrďte nový přihlašovací e-mail',
      body: [`požádali jste o změnu přihlašovacího e-mailu na webu ${site} na tuto adresu.`, 'Potvrďte ji prosím přes tlačítko níže. Dokud adresu nepotvrdíte, přihlašujete se dál tou původní.'],
      button: 'Potvrdit nový e-mail',
      note: `Odkaz platí ${csHours(hours)}.`,
      reason: `Tento e-mail jsme poslali na adresu ${o.to}, protože ji někdo zadal jako nový přihlašovací e-mail na webu ${site}. Pokud jste to nebyli vy, klidně ho smažte.`,
    },
    en: {
      subject: `Confirm your new e-mail · ${site}`,
      preheader: `Valid for ${enHours(hours)}. Nothing changes until you confirm.`,
      title: 'Confirm your new sign-in e-mail',
      body: [`You asked to use this e-mail address to sign in to ${site}.`, 'Confirm it with the button below. Until you do, you keep signing in with your current address.'],
      button: 'Confirm new e-mail',
      note: `This link is valid for ${enHours(hours)}.`,
      reason: `We sent this e-mail to ${o.to} because someone entered it as the new sign-in address for ${site}. If this wasn’t you, you can delete it.`,
    },
    de: {
      subject: `Neue E-Mail bestätigen · ${site}`,
      preheader: `Gültig für ${deHours(hours)}. Bis zur Bestätigung ändert sich nichts.`,
      title: 'Neue Anmelde-E-Mail bestätigen',
      body: [`Sie möchten sich bei ${site} künftig mit dieser E-Mail-Adresse anmelden.`, 'Bestätigen Sie die Adresse über die Schaltfläche unten. Bis dahin melden Sie sich weiter mit Ihrer bisherigen Adresse an.'],
      button: 'Neue E-Mail bestätigen',
      note: `Der Link ist ${deHours(hours)} gültig.`,
      reason: `Diese E-Mail ging an ${o.to}, weil sie als neue Anmelde-E-Mail für ${site} angegeben wurde. Wenn Sie das nicht waren, können Sie sie einfach löschen.`,
    },
  }[lang]
  return siteLetter(ctx, w.subject, { preheader: w.preheader, title: w.title, body: w.body.map((p) => ({ p })), ...action(lang, w.button, o.url), note: w.note, reason: w.reason })
}

/** To the old address when a change is asked for. `masked`: the new address, masked. `url`: the reset page. */
export function emailRequestedMail(ctx: SiteMailContext, o: { to: string; masked: string; url: string }): SiteMail {
  const { lang, site } = ctx
  const { masked } = o
  const w = {
    cs: {
      subject: `Žádost o změnu e-mailu · ${site}`,
      preheader: `Někdo chce změnit váš přihlašovací e-mail na ${masked}.`,
      title: 'Žádost o změnu přihlašovacího e-mailu',
      body: `někdo přihlášený k vašemu účtu na webu ${site} požádal o změnu přihlašovacího e-mailu na ${masked}. Dokud nová adresa není potvrzená, nic se nemění.`,
      alert: 'Někdo zná vaše heslo. Nastavte si hned nové – dokud nová adresa není potvrzená, změna se tím zruší a všichni ostatní se odhlásí.',
      after: 'Pokud už změna mezitím proběhla, přijde vám na tuto adresu další e-mail s odkazem pro její vrácení.',
      button: 'Nastavit nové heslo',
      note: 'Pokud jste o změnu žádali vy, nemusíte nic dělat.',
      reason: `Tento e-mail posíláme na vaši současnou adresu ${o.to}, abyste o žádosti věděli.`,
    },
    en: {
      subject: `E-mail change requested · ${site}`,
      preheader: `Someone asked to change your sign-in e-mail to ${masked}.`,
      title: 'Sign-in e-mail change requested',
      body: `Someone signed in to your account at ${site} asked to change the sign-in e-mail to ${masked}. Nothing changes until the new address is confirmed.`,
      alert: 'Someone knows your password. Set a new password right away – while the new address is still unconfirmed, this cancels the change and signs everyone else out.',
      after: 'If the change has already been confirmed, we will send another e-mail to this address with a link to undo it.',
      button: 'Set a new password',
      note: 'If this was you, you don’t need to do anything.',
      reason: `We sent this e-mail to your current address ${o.to} so you know about the request.`,
    },
    de: {
      subject: `E-Mail-Änderung angefordert · ${site}`,
      preheader: `Ihre Anmelde-E-Mail soll in ${masked} geändert werden.`,
      title: 'Änderung der Anmelde-E-Mail angefordert',
      body: `jemand, der in Ihrem Konto bei ${site} angemeldet ist, möchte die Anmelde-E-Mail in ${masked} ändern. Bis die neue Adresse bestätigt ist, ändert sich nichts.`,
      alert: 'Dann kennt jemand Ihr Passwort. Legen Sie sofort ein neues Passwort fest – solange die neue Adresse noch nicht bestätigt ist, wird die Änderung damit abgebrochen und alle anderen werden abgemeldet.',
      after: 'Falls die neue Adresse bereits bestätigt wurde, erhalten Sie an diese Adresse eine weitere E-Mail mit einem Link zum Rückgängigmachen.',
      button: 'Neues Passwort festlegen',
      note: 'Wenn Sie das selbst waren, müssen Sie nichts tun.',
      reason: `Diese E-Mail ging an Ihre bisherige Adresse ${o.to}, damit Sie über die Anfrage informiert sind.`,
    },
  }[lang]
  return siteLetter(ctx, w.subject, {
    preheader: w.preheader, eyebrow: SECURITY[lang], title: w.title,
    body: [{ p: w.body }, { heading: NOT_YOU[lang] }, { p: w.alert }, { p: w.after }],
    ...action(lang, w.button, o.url), note: w.note, reason: w.reason,
  })
}

/**
 * To the old address once the change is made. `revertUrl` (a change the person made): the
 * link that undoes it; without it, an administrator made the change.
 */
export function emailChangedMail(ctx: SiteMailContext, o: { to: string; masked: string; days: number; revertUrl?: string }): SiteMail {
  const { lang, site } = ctx
  const { masked, days } = o
  const byAdmin = !o.revertUrl
  const w = {
    cs: {
      subject: `Přihlašovací e-mail se změnil · ${site}`,
      preheader: byAdmin ? `Administrátor změnil váš přihlašovací e-mail na ${masked}.` : `Pokud jste to nebyli vy, změnu můžete do ${csDaysGen(days)} vrátit.`,
      title: 'Přihlašovací e-mail se změnil',
      body: byAdmin
        ? `administrátor změnil přihlašovací e-mail vašeho účtu na webu ${site}. Odteď se přihlašujete novou adresou.`
        : `přihlašovací e-mail vašeho účtu na webu ${site} se změnil. Odteď se přihlašujete novou adresou.`,
      facts: [['Původní adresa', o.to], ['Nová adresa', masked], ['Kdo ji změnil', byAdmin ? 'administrátor webu' : 'vy, v nastavení účtu']] as Array<[string, string]>,
      alert: `Změnu vraťte do ${csDaysGen(days)}. Účet dostane zpět vaši původní adresu, nastavíte si nové heslo a všichni ostatní se odhlásí.`,
      adminAfter: `Pokud jste tuto změnu nečekali, obraťte se na administrátora webu ${site}.`,
      button: 'Vrátit změnu',
      note: 'Pokud jste to byli vy, nemusíte nic dělat. Tento e-mail ale nikomu nepřeposílejte – kdo odkaz otevře, získá účet zpět.',
      reason: `Tento e-mail posíláme na vaši původní adresu ${o.to}, abyste o změně věděli.`,
    },
    en: {
      subject: `Sign-in e-mail changed · ${site}`,
      preheader: byAdmin ? `An administrator changed your sign-in e-mail to ${masked}.` : `If this wasn’t you, you can undo the change within ${enDays(days)}.`,
      title: 'Your sign-in e-mail changed',
      body: byAdmin
        ? `An administrator changed the sign-in e-mail for your account at ${site}. From now on, sign in with the new address.`
        : `The sign-in e-mail for your account at ${site} was changed. From now on, sign in with the new address.`,
      facts: [['Previous address', o.to], ['New address', masked], ['Changed by', byAdmin ? 'site administrator' : 'you, in account settings']] as Array<[string, string]>,
      alert: `Undo the change within ${enDays(days)}. Your account gets this address back, you set a new password, and everyone else is signed out.`,
      adminAfter: `If you didn’t expect this change, contact the administrator of ${site}.`,
      button: 'Undo the change',
      note: 'If this was you, you don’t need to do anything. Do not forward this e-mail – anyone who opens the link gets the account back.',
      reason: `We sent this e-mail to your previous address ${o.to} so you know about the change.`,
    },
    de: {
      subject: `Anmelde-E-Mail geändert · ${site}`,
      preheader: byAdmin ? `Ein Administrator hat Ihre Anmelde-E-Mail in ${masked} geändert.` : `Wenn Sie das nicht waren, können Sie die Änderung innerhalb von ${deDaysDat(days)} rückgängig machen.`,
      title: 'Ihre Anmelde-E-Mail wurde geändert',
      body: byAdmin
        ? `ein Administrator hat die Anmelde-E-Mail für Ihr Konto bei ${site} geändert. Melden Sie sich ab jetzt mit der neuen Adresse an.`
        : `die Anmelde-E-Mail für Ihr Konto bei ${site} wurde geändert. Melden Sie sich ab jetzt mit der neuen Adresse an.`,
      facts: [['Bisherige Adresse', o.to], ['Neue Adresse', masked], ['Geändert durch', byAdmin ? 'Administrator der Website' : 'Sie selbst in den Kontoeinstellungen']] as Array<[string, string]>,
      alert: `Machen Sie die Änderung innerhalb von ${deDaysDat(days)} rückgängig. Ihr Konto erhält diese Adresse zurück, Sie legen ein neues Passwort fest und alle anderen werden abgemeldet.`,
      adminAfter: `Wenn Sie diese Änderung nicht erwartet haben, wenden Sie sich an den Administrator von ${site}.`,
      button: 'Änderung rückgängig machen',
      note: 'Wenn Sie das selbst waren, müssen Sie nichts tun. Leiten Sie diese E-Mail aber nicht weiter – wer den Link öffnet, erhält das Konto zurück.',
      reason: `Diese E-Mail ging an Ihre bisherige Adresse ${o.to}, damit Sie über die Änderung informiert sind.`,
    },
  }[lang]
  const head = { preheader: w.preheader, eyebrow: SECURITY[lang], title: w.title, reason: w.reason }
  if (!o.revertUrl) return siteLetter(ctx, w.subject, { ...head, body: [{ p: w.body }, { facts: w.facts }, { p: w.adminAfter }] })
  return siteLetter(ctx, w.subject, {
    ...head,
    body: [{ p: w.body }, { facts: w.facts }, { heading: NOT_YOU[lang] }, { p: w.alert }],
    ...action(lang, w.button, o.revertUrl), note: w.note,
  })
}

/** To the new address when an administrator set it. `url`: the sign-in page. */
export function emailSetMail(ctx: SiteMailContext, o: { to: string; url: string }): SiteMail {
  const { lang, site } = ctx
  const w = {
    cs: {
      subject: `Váš přihlašovací e-mail · ${site}`,
      preheader: 'Odteď se do administrace přihlašujete touto adresou.',
      title: 'Nový přihlašovací e-mail',
      body: [`administrátor webu ${site} nastavil tuto adresu jako váš přihlašovací e-mail.`, 'Přihlásíte se s ní a se svým obvyklým heslem.'],
      button: 'Přihlásit se',
      note: `Pokud jste tuto změnu nečekali, obraťte se na administrátora webu ${site}.`,
      reason: `Tento e-mail jsme poslali na adresu ${o.to}, protože byla nastavena jako váš přihlašovací e-mail na webu ${site}.`,
    },
    en: {
      subject: `Your sign-in e-mail · ${site}`,
      preheader: 'You can now sign in with this e-mail address.',
      title: 'Your new sign-in e-mail',
      body: [`An administrator set this address as the sign-in e-mail for your account at ${site}.`, 'Sign in using this address and your usual password.'],
      button: 'Sign in',
      note: `If you didn’t expect this change, contact the administrator of ${site}.`,
      reason: `We sent this e-mail to ${o.to} because it was set as your sign-in address for ${site}.`,
    },
    de: {
      subject: `Ihre Anmelde-E-Mail · ${site}`,
      preheader: 'Sie können sich ab jetzt mit dieser Adresse anmelden.',
      title: 'Ihre neue Anmelde-E-Mail',
      body: [`ein Administrator von ${site} hat diese Adresse als Ihre Anmelde-E-Mail festgelegt.`, 'Melden Sie sich damit und mit Ihrem gewohnten Passwort an.'],
      button: 'Anmelden',
      note: `Wenn Sie diese Änderung nicht erwartet haben, wenden Sie sich an den Administrator von ${site}.`,
      reason: `Diese E-Mail ging an ${o.to}, weil sie als Ihre Anmelde-E-Mail für ${site} festgelegt wurde.`,
    },
  }[lang]
  return siteLetter(ctx, w.subject, { preheader: w.preheader, title: w.title, body: w.body.map((p) => ({ p })), ...action(lang, w.button, o.url), note: w.note, reason: w.reason })
}

/** To the address a way back replaced (the newer one). `restored`: the old address, masked. */
export function emailRevertedMail(ctx: SiteMailContext, o: { to: string; restored: string }): SiteMail {
  const { lang, site } = ctx
  const { restored } = o
  const w = {
    cs: {
      subject: `Přihlašovací e-mail byl vrácen · ${site}`,
      preheader: `Účet se vrátil na adresu ${restored} a všude se odhlásil.`,
      title: 'Přihlašovací e-mail byl vrácen',
      body: [`přihlašovací e-mail vašeho účtu na webu ${site} byl vrácen zpět na ${restored}. Stalo se tak přes odkaz pro vrácení změny, který na ni přišel.`, 'Zároveň bylo nastaveno nové heslo a účet byl všude odhlášen.', `Pokud jste to nečekali, obraťte se na administrátora webu ${site}.`],
      reason: `Tento e-mail posíláme na adresu ${o.to}, která byla dříve nastavená jako přihlašovací e-mail na webu ${site}.`,
    },
    en: {
      subject: `Sign-in e-mail restored · ${site}`,
      preheader: `Your account was restored to ${restored} and signed out everywhere.`,
      title: 'Your sign-in e-mail was restored',
      body: [`The sign-in e-mail for your account at ${site} was set back to ${restored} using the undo link sent to that address.`, 'A new password was set and everyone was signed out.', `If you didn’t expect this, contact the administrator of ${site}.`],
      reason: `We sent this e-mail to ${o.to} because it was previously the sign-in address for ${site}.`,
    },
    de: {
      subject: `Anmelde-E-Mail zurückgesetzt · ${site}`,
      preheader: `Das Konto wurde auf ${restored} zurückgesetzt und überall abgemeldet.`,
      title: 'Ihre Anmelde-E-Mail wurde zurückgesetzt',
      body: [`die Anmelde-E-Mail für Ihr Konto bei ${site} wurde über den Link zum Rückgängigmachen wieder auf ${restored} zurückgesetzt.`, 'Dabei wurde ein neues Passwort festgelegt und alle Sitzungen wurden abgemeldet.', `Wenn Sie das nicht erwartet haben, wenden Sie sich an den Administrator von ${site}.`],
      reason: `Diese E-Mail ging an ${o.to}, weil diese Adresse zuvor als Anmelde-E-Mail für ${site} hinterlegt war.`,
    },
  }[lang]
  return siteLetter(ctx, w.subject, { preheader: w.preheader, eyebrow: SECURITY[lang], title: w.title, body: w.body.map((p) => ({ p })), reason: w.reason })
}

/** To an address someone asked to move to that already has an account. */
export function emailInUseMail(ctx: SiteMailContext, o: { to: string }): SiteMail {
  const { lang, site } = ctx
  const w = {
    cs: {
      subject: `Vaše e-mailová adresa · ${site}`,
      preheader: 'Někdo chtěl použít vaši adresu pro jiný účet. Nic se nezměnilo.',
      title: 'Tato adresa už účet má',
      body: [`někdo chtěl tuto e-mailovou adresu použít pro jiný účet na webu ${site}. K této adrese ale už účet patří, takže se nic nezměnilo.`, 'Pokud jste to byli vy, přihlaste se rovnou touto adresou. Jinak tento e-mail klidně smažte.'],
      reason: `Tento e-mail jsme poslali na adresu ${o.to}, protože ji někdo zadal v nastavení jiného účtu na webu ${site}.`,
    },
    en: {
      subject: `Your e-mail address · ${site}`,
      preheader: 'Someone tried to use your address for another account. Nothing changed.',
      title: 'This address already has an account',
      body: [`Someone asked to use this e-mail address for another account at ${site}. Because it already belongs to an account there, nothing was changed.`, 'If this was you, sign in with this address instead. Otherwise, you can delete this e-mail.'],
      reason: `We sent this e-mail to ${o.to} because someone entered it in another account’s settings at ${site}.`,
    },
    de: {
      subject: `Ihre E-Mail-Adresse · ${site}`,
      preheader: 'Jemand wollte Ihre Adresse für ein anderes Konto verwenden. Nichts wurde geändert.',
      title: 'Diese Adresse hat bereits ein Konto',
      body: [`jemand wollte diese E-Mail-Adresse für ein anderes Konto bei ${site} verwenden. Sie gehört dort aber schon zu einem Konto – es wurde nichts geändert.`, 'Wenn Sie das selbst waren, melden Sie sich einfach mit dieser Adresse an. Andernfalls können Sie diese E-Mail löschen.'],
      reason: `Diese E-Mail ging an ${o.to}, weil sie in den Einstellungen eines anderen Kontos bei ${site} eingegeben wurde.`,
    },
  }[lang]
  return siteLetter(ctx, w.subject, { preheader: w.preheader, title: w.title, body: w.body.map((p) => ({ p })), reason: w.reason })
}
