// Plain helpers of the forms plugin's e-mail, without server globals (unit tests import them).

/**
 * The subject of the email about a submission: who wrote (when the form has a name or an address),
 * which form, and always the site, so a mailbox that hears from several sites can tell them apart.
 * cs: "Nová zpráva od Jana: Poptávka · Web", without a name "Nová zpráva: Poptávka · Web".
 */
export function submissionSubject(locale: string, who: string, form: string, site: string): string {
  const lang = locale.split('-')[0]
  const head = lang === 'cs' ? 'Nová zpráva' : lang === 'de' ? 'Neue Nachricht' : 'New message'
  const from = lang === 'cs' ? 'od' : lang === 'de' ? 'von' : 'from'
  const by = who ? ' ' + from + ' ' + who : ''
  const where = site ? ' · ' + site : ''
  return head + by + ': ' + form + where
}
