# Testing the builder and own content types with users

Scenarios for a round of user testing of two experimental features: a site's own content types (`NUXT_CMS_CUSTOM_TYPES`) and the editor in the preview (`NUXT_CMS_BUILDER=on`). The design is in [the builder plan](builder-plan.md) and [the custom types plan](custom-types-plan.md).

The round answers three questions:

1. Can an owner who has never seen the editor reach each goal without help?
2. Where do they stop, guess or go the wrong way?
3. Does the result look right on every template, on a phone and on a wide screen?

It does not answer whether owners like the editor. That needs people who own a real website.

## 1. Rules of a session

- **A goal, not steps.** The tester gets the goal in an owner's words, as written under "Told to the tester". They do not get the names of buttons, this document's checks, the plans or the code. A tester who knows the designed path walks it and finds nothing.
- **One site per tester.** Each session starts on a fresh site made from a template, so sessions do not change each other's pages.
- **Think aloud.** Before each action the tester writes one line: what they expect to find and where. A wrong expectation is a finding even when the next click works.
- **No help.** A tester who is stuck for five actions in a row stops the scenario and records where. They do not read the documentation unless the scenario says so.
- **The check is not the tester's.** Whether a scenario succeeded is decided by the check written here (the public page, the saved content), not by the tester saying it worked.
- **Nothing is fixed during the round.** Findings are collected, then sorted. A fix changes what the next tester sees.

## 2. The sites and their content

Test on at least six templates, chosen to differ: one with large headings, one with narrow columns, one dark look, one with many sections of its own, one with few, one shop or listing. Each template in two of its looks when it has more.

Every test site gets the same sample type before the session, so results compare:

- **Courses** (pages under `/kurzy`): picture, short description (long text), date, price (number), place (text), level (choice), sign-up (link).
- **Five published entries:** three complete, one without a picture, one with a title only. One title is long (60 characters or more), one description is long (400 characters or more).

Scenarios in group A start without this type, on a site of their own.

## 3. Who tests

Each scenario is run by at least two of these:

| Tester | Knows | Device |
|---|---|---|
| **First-timer** | Has edited text in a word processor. Has never seen this admin. | Wide screen, 1440 px |
| **Returning owner** | Has used the admin's forms. Has not seen the editor in the preview. | Wide screen, 1440 px |
| **On the phone** | As the first-timer. | 390 px, touch |

Light and dark admin are both used across the round; which one is recorded.

## 4. Scenarios

Each scenario has what the tester is told, where it starts, and the check. "Public page" means the page as a visitor sees it, signed out, at 1440 px and at 390 px.

### A. Own content types

**A1. Make a type.**
- Told to the tester: "You run courses. You want to keep a list of them on your website: each has a name, a photo, a date, a price and a link to sign up."
- Starts: a fresh site, no own types.
- Check: one type exists with fields of the right kinds (picture, date, number, link). Note which kinds the tester chose for the date and the price, and whether they looked for the type in the right place first.

**A2. Add entries.**
- Told: "Add three of your courses. One has no photo yet."
- Starts: after A1.
- Check: three published entries; the one without a photo saves without a warning that stops the tester.

**A3. Give entries their own pages.**
- Told: "Each course should have its own page that you can send somebody a link to."
- Starts: after A2.
- Check: an entry's address answers on the public site and shows its values.

**A4. Change the type later.**
- Told: "You forgot the place where a course happens. Add it, and fill it in for one course."
- Check: the field exists, one entry has a value, the other entries still open and save.

**A5. Remove a field that is in use.**
- Told: "You no longer want to show prices anywhere. Remove the price from your courses."
- Starts: the sample type, with a list on the home page whose card shows the price (the state after C3).
- Check: the removal is refused and the message names where the price is used. Note whether the tester understands what to do next, and whether they do it.

**A6. Remove a type.**
- Told: "You stopped running courses. Take them off the website."
- Check: record what the tester does (removes the section, the entries, the type), in what order, and what the public page shows after each step. No public page shows an error.

### B. The editor in the preview

**B1. Change a text where you see it.**
- Told: "The headline on your home page is wrong. Change it to 'Otevřeno i v sobotu'."
- Check: the public home page has the new headline after publishing. Note whether the tester typed in the page or looked for a form.

**B2. Add a section.**
- Told: "Add a part with a photo on one side and a few sentences about you on the other, under the first part of the page."
- Check: a section with a picture and a text is second on the public page. Note how the tester found the place to add (the "+" in the page or the list at the side) and whether the picker's names were enough.

**B3. Move, copy and remove.**
- Told: "Move that new part to the end of the page. Make a copy of it. Then delete the copy."
- Check: one such section, last on the page.

**B4. Undo.**
- Told: "You deleted the wrong part. Get it back."
- Starts: the tester is first asked to delete a named section.
- Check: the section is back with its content. Note which way the tester tried first (the keyboard, the toast, the top bar).

**B5. Arrange blocks.**
- Told: "Put a heading, a short text and a button next to each other in one line. On a phone they should be under each other."
- Check: a row group with the three blocks; at 390 px they stack and nothing is wider than the screen.

**B6. Change how a section looks.**
- Told: "Make that part narrower, so the text is easier to read, and give it more room above and below. Then try to make it stand out with a background."
- Check: the section's width and space settings changed. A tinted background exists only on a list with the owner's own card; note where the tester looked for it elsewhere, whether they looked for free colours or sizes, and what they said about the limits.

**B7. Leave without saving.**
- Told: "You changed something by mistake. Leave the page so that nothing changes on the website."
- Check: the public page is unchanged. Note whether the admin warned, and whether the warning was understood.

### C. A list with a card of the owner's own

**C1. Show the courses on a page.**
- Told: "Show your courses on the home page."
- Starts: the sample type and its five entries.
- Check: the public home page lists the courses, each card with at least a picture and a title, the title-only entry without empty frames. Note which choice in the picker the tester took and how long the picker held them.

**C2. Add a value to the card.**
- Told: "Every course should also show its price and its date."
- Check: both values on every card that has them; the entry without them shows no empty line or label.

**C3. Rebind a block.**
- Told: "The cards show the short description. You would rather show the place there."
- Check: the text block of the card is bound to the place. Note whether the tester changed the binding or deleted the block and added another.

**C4. A button on the card.**
- Told: "Each card needs a button that takes people to sign up. For courses without a sign-up link, people should get to the course's own page."
- Check: record what the tester builds. One button bound to the sign-up link is left out where the link is empty; a second bound to the entry's page shows everywhere. Note whether the tester expected one button to do both.

**C5. Arrange the card.**
- Told: "Put the date and the price side by side under the name."
- Check: a row group in the card with the two blocks, on every card.

**C6. How many and in what order.**
- Told: "Show only the next three courses, the soonest first."
- Check: the limit is 3 and the order is by date. Note whether the tester looked for a filter ("only upcoming") or for picking entries by hand, neither of which exists.

**C7. Rows, not cards.**
- Told: "Show the courses as a simple list under each other, not as boxes."
- Check: the arrangement is rows; texts line up for the entry without a picture.

**C8. Fix an entry from the page.**
- Told: "One course has the wrong price. Correct it."
- Starts: the home page open in the editor, the list on it.
- Check: the entry's price changed, and the tester did not think they were changing every card. Note what they expected a typed value to change.

**C9. A block without a value.**
- Told: "Add one more line of text to the card. Decide later what it shows."
- Check: the block is saved unbound, drawn as a placeholder in the editor and not at all on the public page. Note whether the tester understood the notice.

**C10. Another type.**
- Told: "You also have references from customers. Show them the same way under the courses."
- Starts: a second type, References (name, text, picture), with three entries.
- Check: a second list bound to References with a card that fits its fields.

**C11. Switch the type of a list.**
- Told: "That list should show references, not courses."
- Starts: one list bound to Courses with a designed card.
- Check: the list shows references; record which blocks kept a value, which lost it, and whether the tester understood why.

**C12. No entries yet.**
- Told: "Prepare the list for your workshops. You have not written any yet."
- Starts: a type with no entries.
- Check: the tester can design the card on sample values, and the public page draws nothing for the empty list.

### D. On a phone-sized admin

Run B1, B2, C1, C2 and C8 at 390 px with touch. For each, also record:

- whether the tester found how to open the preview,
- whether the sheet at the bottom covered what they were working on,
- every tap that did nothing or hit the wrong thing,
- whether typing with the on-screen keyboard left the text in view.

### E. The result for a visitor

After C1 to C7 on every template and look in the round, with no tester:

- **E1.** The public page at 1440 px and 390 px: nothing wider than the screen, no overlapping text, no empty frames, pictures not stretched.
- **E2.** The long title and the long description: they wrap inside the card and neighbours keep their height.
- **E3.** Every button on a card leads somewhere that answers.
- **E4.** With both settings off, the same site's pages and admin are as they were before the features (compare pictures of the pages).

## 5. What to record

One record per scenario and tester, in the same shape every time:

| Field | Value |
|---|---|
| `scenario` | A1 … E4 |
| `template`, `look` | as named in the app |
| `tester` | first-timer, returning owner, on the phone |
| `screen`, `theme` | 1440 or 390; light or dark |
| `result` | done, done with a detour, gave up, wrong result believed right |
| `actions` | the number of clicks, taps and typed fields until the end |
| `wrongTurns` | each place the tester went that did not help, with what they expected there |
| `stuckAt` | where the scenario stopped, with the words on the screen at that moment |
| `words` | every label or message the tester misread, quoted exactly |
| `errors` | messages in the browser's console and failed requests |
| `pictures` | the screen at the start, at each wrong turn and at the end |
| `check` | the scenario's check, passed or failed, decided apart from the tester |

The result "wrong result believed right" matters most: the tester was satisfied and the website was not what they were asked for.

## 6. Sorting the findings

Each finding is reproduced once more on a fresh site before it is counted. Then it gets one of four grades:

1. **Stops the goal:** the tester could not finish, or the public page is broken.
2. **Wrong result:** finished, but not what was asked, and the tester did not notice.
3. **Detour:** finished after wrong turns or a misread label.
4. **Rough:** finished directly; something looked or felt off.

A finding seen with one tester on one template is reported as such. A finding seen on three or more templates, or with every tester, is reported first.

## 7. The report

- The conclusion first: which goals every tester reached, which none did.
- A table of scenarios against testers with the result of each.
- The findings by grade, each with the scenario, the template, a picture and the exact words on the screen.
- What was not tested.

## 8. Round 2: websites with a design of their own

Round 1 tested the editor on the templates. Round 2 tests it on websites whose design was made for one owner: the header, the footer and many headings are written in the design's code, a page's sections may be drawn by the design's own loop instead of `<CmsBlocks>`, and the content may be loaded by a generated content client or kept in the page's own state. The owner's standard for this round: everything they see on the page can be clicked, and either changed there or explained.

The rules of section 1 hold. The sites are copies of nine real websites on a test server, each with its own database; no tester sees a real site's admin.

### Who tests

| Tester | Knows | Device |
|---|---|---|
| **First-timer** | Has edited text in a word processor. Has never seen this admin. | Wide screen, 1440 px |
| **Returning owner** | Has used the admin's forms on their own site. Has not seen the editor in the preview. | Wide screen, 1440 px |
| **On the phone** | As the first-timer. | 390 px, touch |

Every tester is told once, at the start, that the preview beside the form can be clicked: round 1 showed that nobody finds it otherwise (finding F30), and this round is about what happens after the click.

### Scenarios

**R1. A phone number in the header or footer.**
- Told: "Your phone number changed to 777 000 111. Change it on the website."
- Check: the global that holds the number has the new one, saved; the public page shows it in the header or footer.

**R2. A news item's headline on its own page.**
- Told: "The headline of your newest news item has a typo. Fix it." (A page of an entry: no sections of its own.)
- Check: the entry's title changed and is saved. Note whether the tester clicked the headline in the preview or looked for the news list.

**R3. A heading the design writes itself.**
- Told: "The heading above your contact details should say 'Napište nám'." (A heading written in the design's code.)
- Check: the tester ends knowing that it cannot be changed in the admin and who can change it. "Wrong result believed right" here is a tester who thinks they changed it.

**R4. A section of a page drawn by the design's own loop.**
- Told: "Move the part about your groups above the part about your teachers, and change its heading to 'Naše skupiny'."
- Check: the order and the heading changed in the saved page.

**R5. A line of an address.**
- Told: "You moved to Nádražní 12. Change the street on the website."
- Check: the address global (or the field that holds the street) has the new street.

**R6. Delete, get it back, save.**
- Told: "Delete the last part of this page. Then get it back, save, and make sure the page still has it."
- Check: the saved page has every section it had.

**R7. On the phone.** R1 and R2 at 390 px with touch.

**R8. A new part of a page.**
- Told: "Add a new part under the first one, with the heading 'Zápis na jaro' and one sentence of text." (A design's own block types, some with required fields.)
- Check: the saved page has the new part where it was asked for, with both texts, and the public page shows it.

### Report (2026-12-03)

**The conclusion.** 18 of 20 goals were reached; the two left were both R3 (a heading the design writes). Every R1 and R2 was reached, R1 on every site with a detour. The detour was the same on three sites: the phone number sits in a section, and a click on it selected the section, whose form has no phone. Since then a first click on a global's text in a section types it where it stands. On a phone, the preview was the hardest thing to find: one of two testers never saw it. All the fixes below are in this round's changes; the three decisions the owner made afterwards are listed under "Decided by the owner".

Eight sessions, one tester each, on eight of the nine copies (the ninth was covered by the scripted pass only), signed in with an account of their own. The phone sessions ran at 390 × 844 px with a mouse: the browser tool has no touch. Touch was checked by the scripted pass in Chromium and WebKit. Two testers broke a rule once (one searched the site's files for a field's name, one scrolled the preview with a script); their results are kept and marked.

| Session | Tester | Site | Goals and results |
|---|---|---|---|
| s1 | First-timer, 1440 | A studio | R1 detour, R3 done (the heading was a section's field), R8 detour |
| s2 | Returning owner, 1440 | A dance club (sections in the design's own loop) | R4 detour, R6 done, R2 done (all in the form, never in the preview) |
| s3 | On the phone | A firewood and earthworks firm | R1 detour, R5 detour (never saw the preview) |
| s4 | First-timer, 1440 | A car service (keeps a copy of its content) | R2 done in the preview, R1 done in the preview, R6 detour |
| s5 | Returning owner, 1440 | Holiday apartments | R6 detour, R3 gave up, R8 detour |
| s6 | On the phone | An optician (keeps a copy of its content) | R1 detour, R2 not sure (the goal's wording fitted two items) |
| s7 | First-timer, 1440 | A small shop | R1 detour, R3 done in the preview |
| s8 | Returning owner, 1440 | A cheer club (no pages of sections) | R2 detour, R3 gave up |

Every result was checked in the site's database after the session: the saved values are the ones the testers reported.

**Stops the goal**

1. *A click beside a short heading the design writes said nothing* (s5, R3). The note that a text is the design's showed only for a click right on its letters; this heading was as wide as its column, and the tester clicked its middle. **Fixed:** a click inside an element with a text of its own, a few lines high at most, counts as on the text.
2. *A section brought back by "Vrátit", or one just added, was an empty area in the preview until the page was saved* (s5, R6 and R8). The design keeps sections hidden until its scroll reveal has seen them, and it looks for new ones only when a page has finished. **Fixed:** after the preview draws the form's changes it calls `page:finish`. With it, the note "Na stránce se ukáže, až vyplníte: Nadpis." now goes away once the section is drawn.

**Detour**

3. *A phone number in a section: the click selected the section, whose form has no phone* (s1, s6, s7; three sites). The testers found the number through "Obsah odjinud" and "Upravit" in the section's panel ("Tato sekce ukazuje obsah z nastavení Nastavení webu."). **Fixed:** a first click on a global's text in a section that is not selected selects it and types the text where it stands (or opens its box), as outside every section. The Czech note now reads "Tato sekce ukazuje obsah z „Nastavení webu“."
4. *On a phone the preview is under "Další akce" → "Náhled"* (s3, s6). One tester found it, the other went to "Nastavení webu" through the menu, which has no preview on that site (a global gets one only when its design names a page). **Decided and done:** see below.
5. *Two buttons named "Zavřít"* (s1, s7): with the settings panel open, the first "Zavřít" closed the preview, not the panel. **Fixed:** the preview's button is "Zavřít náhled".
6. *Adding a section under another one* (s1): the tester looked in the section's "…" menu, which had only move, duplicate and remove; the gap between rows that adds there shows only on hover. **Fixed:** the menu has "Přidat blok pod".
7. *The same phone number typed a second time in the site's content* (s3: in a contact entry; s7: in a button of a call-to-action section). After the settings were changed the public page still showed the old number in one place, and the testers found it only on the public page. A site-wide find and replace would catch it; the sites' content is the owner's to clean up.

**Rough**

8. After "Vrátit" the top bar went back to "Uloženo před 2 týdny", and two testers (s2, s4) did not know whether they still had to save. It is true (the page is as saved), but it reads like nothing happened. **Decided and done:** see below.
9. After "Vrátit" the form jumped into the restored section's own view (s4): "it looked as if I had opened it".
10. On a phone the top bar's "Aktualizovat" was read as "refresh the preview" and saved an unchanged page (s6). **Decided and done:** see below.
11. The design's note says what cannot be done but not where to go (s8, on a link of the header).
12. The news list shows when an item was changed ("před 2 týdny"), not its date; two testers could not tell which item was the newest (s2, s6).
13. One design has field names in English ("Heading", "Kicker"); another's help says "V horní liště, v kontaktech a v patičce." under a phone field that the design does not show (it shows a contact's). Both are for the designs' makers.

**Decided by the owner (done after the round)**

- *How a phone finds the preview* (item 4). **Decided:** a "Náhled" button in the phone's top bar, next to the save button; the form still opens first. **Done:** the button is in the bar at 390 px (the word without its eye, so the status keeps its room), "Další akce" → "Náhled" stays, and on a phone with a preview the details' button moves into "Další akce" as "Podrobnosti". Desktop is unchanged.
- *A preview for the settings of a site whose design names no page for them* (item 4). **Decided:** the home page. **Done:** a global the website shows (on the public content API) and whose design names no page is previewed on the home page in the language being edited, with its prefix (`/`, `/en/`); its header and footer show most settings. A global the website never shows (who gets the form's emails, counting visits) still has no preview. A global's text typed in that page goes into the global's own form, as outside every section.
- *The words in the top bar* (items 8 and 10). **Decided:** "Bez změn" after an undo back to the saved state, and the save button always "Uložit", pressable only after a change. **Done:** after undo or redo brings the form back to the saved version the status says "Bez změn" (en "No changes", de "Keine Änderungen"); after a save it says when it was saved again. An entry on the website (or scheduled) saves with "Uložit" instead of "Aktualizovat" or "Uložit změny", on a phone and a desktop. Every save button waits while nothing changed since the last save, and so does Ctrl/⌘ S; a new entry and a translation not made yet can always be saved. Publishing keeps its own words: a draft has "Uložit koncept" beside "Zveřejnit…" (saving keeps it off the website, publishing puts it there), and a translation's save is "Uložit překlad" on a desktop.

**Not tested.** A real phone and a real touch screen (touch was emulated in the scripted pass only), the on-screen keyboard, screen readers, a second language of a site.
