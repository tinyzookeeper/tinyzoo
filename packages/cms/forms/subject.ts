// Plain helpers of the forms plugin's e-mail, without server globals (unit tests import them).

/**
 * The subject of the email about a submission: the form, who wrote (the form's name field,
 * when filled in) and always the site, so a mailbox that hears from several sites can tell
 * them apart. "Poptávka: Jana Nováková · Bistro Kmín"; without a name
 * "Nová zpráva: Poptávka · Bistro Kmín" (en "New message", de "Neue Nachricht").
 */
export function submissionSubject(locale: string, who: string, form: string, site: string): string {
  const lang = locale.split('-')[0]
  const where = site ? ' · ' + site : ''
  if (who) return form + ': ' + who + where
  const head = lang === 'cs' ? 'Nová zpráva' : lang === 'de' ? 'Neue Nachricht' : 'New message'
  return head + ': ' + form + where
}
