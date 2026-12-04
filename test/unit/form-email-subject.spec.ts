import { describe, expect, it } from 'vitest'
import { submissionSubject } from '../../packages/cms/forms/subject'

// The email about a form submission always names the site, so one mailbox can tell sites apart.
// With a name: "{form}: {name} · {site}" (no inflected "from"); without: "Nová zpráva: {form} · {site}".
describe('submissionSubject', () => {
  it('names the form, who wrote and the site, the same in each language', () => {
    expect(submissionSubject('cs', 'Jana Nováková', 'Poptávka', 'Bistro Kmín')).toBe('Poptávka: Jana Nováková · Bistro Kmín')
    expect(submissionSubject('de', 'Jana', 'Anfrage', 'Web')).toBe('Anfrage: Jana · Web')
    expect(submissionSubject('en', 'Jana', 'Enquiry', 'Web')).toBe('Enquiry: Jana · Web')
    expect(submissionSubject('cs-CZ', 'Jana', 'Poptávka', 'Web')).toBe('Poptávka: Jana · Web')
  })

  it('says it is a new message when nobody is named, and leaves the dot out without a site', () => {
    expect(submissionSubject('cs', '', 'Poptávka', 'Bistro Kmín')).toBe('Nová zpráva: Poptávka · Bistro Kmín')
    expect(submissionSubject('en', '', 'Enquiry', 'Web')).toBe('New message: Enquiry · Web')
    expect(submissionSubject('de', '', 'Anfrage', 'Web')).toBe('Neue Nachricht: Anfrage · Web')
    expect(submissionSubject('en', 'Jana', 'Enquiry', '')).toBe('Enquiry: Jana')
  })
})
