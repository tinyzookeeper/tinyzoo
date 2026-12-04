import { describe, expect, it } from 'vitest'
import { submissionSubject } from '../../packages/cms/forms/server/forms'

// The email about a form submission always names the site, so one mailbox can tell sites apart.
describe('submissionSubject', () => {
  it('says who wrote, the form and the site, in each language', () => {
    expect(submissionSubject('cs', 'Jana', 'Poptávka', 'Web')).toBe('Nová zpráva od Jana: Poptávka · Web')
    expect(submissionSubject('de', 'Jana', 'Anfrage', 'Web')).toBe('Neue Nachricht von Jana: Anfrage · Web')
    expect(submissionSubject('en', 'Jana', 'Enquiry', 'Web')).toBe('New message from Jana: Enquiry · Web')
    expect(submissionSubject('cs-CZ', 'Jana', 'Poptávka', 'Web')).toBe('Nová zpráva od Jana: Poptávka · Web')
  })

  it('names the site also when nobody is named, and leaves the dot out without a site', () => {
    expect(submissionSubject('cs', '', 'Poptávka', 'Web')).toBe('Nová zpráva: Poptávka · Web')
    expect(submissionSubject('en', 'Jana', 'Enquiry', '')).toBe('New message from Jana: Enquiry')
  })
})
