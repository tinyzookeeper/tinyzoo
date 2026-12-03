# Own content types: a round of user testing

A round of four sessions on a site's own content types (`NUXT_CMS_CUSTOM_TYPES=on`). It ran on 3 December 2026, before the feature is switched on for every client site. The rules were those of [the builder's testing plan](builder-user-testing.md), section 1: a goal in an owner's words, think aloud, no help, stop after five actions without progress.

Each session ran on its own fresh copy of the playground site, in Czech, with one administrator signed in.

## The testers

| | Persona | Device | Goals |
|---|---|---|---|
| 1 | Dance school owner, first time in this admin | Wide screen, 1440 px | Make "Kurzy" with a day, time, price and description; add and publish three courses; rename the type and a field; make the day required; add a new choice and make it the default; change the price from text to a number; look at the website |
| 2 | Car service owner, does everything on the phone | Phone, 390 px, touch | Make "Služby" with a price, minutes and a yes/no; add four services; remove the minutes and bring them back with their values; find out whether removing the price warns about filled-in prices; make a type and delete it for good |
| 3 | Optician with a colleague, both in the admin | Two tabs, 1280 px | Make "Brýlové obroučky" with a choice and a price; let the colleague change the type from a tab opened earlier; both change the same type at the same moment; check whether the first tab follows |
| 4 | Florist who tries odd things | Laptop, 1366 px | A type named with an emoji and fields with brackets, dashes and slashes; a name that is already in the menu, and a blank name; make a field required while entries lack it; a 300-character title and a long text; remove the type and bring it back |

## What worked

Every goal was reached except one (the website, see below). Without help, testers:

- made a type with fields of five kinds in about 15 to 20 actions
- renamed a type and a field, and the new names showed in the heading, the field list and the list columns
- made a choice field required, added a choice and made it the default in one save (this failed before this round's fixes)
- removed a field and restored it with its values, and removed a whole type and restored it with its entries
- deleted a type for good after typing its name
- read and acted on the message for a change made meanwhile in another tab: "Typy obsahu mezitím někdo změnil. To, co vidíte teď, je aktuální. Zkuste to znovu." What they had typed stayed in the dialog, and the second save worked.

Names with an emoji, diacritics, brackets, an en dash and a slash were kept as typed. The page address and the field keys came out readable (`/kytice/…`, `cenaKc`). A blank name and a name already in the menu were refused with clear words.

Messages testers quoted as clear:

- "Typ „Kurzy“ je připravený"
- "Druh pole se po vytvoření už nedá změnit, stejně jako celá či desetinná čísla nebo typ, na který odkazuje. Chcete-li to změnit, přidejte nové pole a toto odeberte."
- "V menu už je „Stránky“. Zvolte jiný název, ať se dají rozlišit."
- "Jeho 3 záznamy zůstávají uložené. Z administrace i z webu zmizí hned. Obnovit ho můžete kdykoli."
- "Smaže se typ i jeho 1 záznam se vším, co v něm je. … Vrátit to nejde. Pro potvrzení napište „Speciální akce“."

## Findings

| # | Finding | Rated | Seen by | Now |
|---|---|---|---|---|
| 1 | Removing a field that holds values said only "Entries that have a value keep it", the same words as for an empty field, and spoke of deletion "after an hour" in the same breath. The owner could not tell that four prices were at stake. | major | 2 | **Fixed.** The dialog counts them: "Hodnotu v tomto poli mají 4 záznamy. Zůstane uložená a s obnovením pole se vrátí." An empty field says that no entry has a value, and when it will be deleted. |
| 2 | "Cannot be required yet: 2 entries have no value" did not say which. The owner found them only because the list happened to show "—". | major | 4 | **Fixed.** The dialog lists the first five such entries, newest first, each a link to its form. |
| 3 | A second field with the same name as one the type has ("Cena" next to "Cena") was accepted. For a while the type showed two identical rows, and the owner nearly removed the wrong one. | major | 1 | **Fixed.** Refused, with the advice to choose another name or remove the old field first. Case, spaces, punctuation and emoji are ignored in the comparison. |
| 4 | A new type "kytice" was accepted next to "Kytice 💐", and got the address `/kytice-2/`. | minor | 4 | **Fixed.** Names that differ only in case, spaces, punctuation or emoji count as the same name in the menu. |
| 5 | Changing a field from text to a number means a new field: the typed prices do not come across, and the owner retypes them. | major | 1 | **Open, by design.** Recorded for the owner of the product: copying values between kinds is a feature of its own (which texts are numbers?). The guide says it. |
| 6 | The playground's course pages answer 404, while the admin links to them. | major | 1, 3 | **Not a product finding.** The playground offers the generic blocks but has no entry page; the hosted templates draw it. The guide now says that a design offering the blocks must draw the entry page, and a design without them gets types without pages. |
| 7 | A tab opened before a change does not follow it: the menu lacks a new type, the heading keeps an old name until a reload. A save from that tab is refused with the clear message above, so nothing is lost. | minor | 3 | Open. |
| 8 | The message for a change made meanwhile sits at the bottom of a long dialog and may need scrolling. | minor | 3 | Open. |
| 9 | A new choice goes to the end of the list ("Neděle, Sobota dopoledne"), and choices cannot be reordered. | minor | 1 | Open. |
| 10 | The field kinds offer nothing for a time of day or a day of the week; the owner tried "Datum" for "18:00" and backed out. | minor | 1 | Open. A choice or a short text works. |
| 11 | "Delete for good" right after removing answers "it can be deleted in 53 seconds", while the button looks ready. | minor | 2 | Open. The minute's wait is on purpose (a removal by mistake can still be undone); the button could say so before it is pressed. |
| 12 | A long text with paragraphs runs on one line in the list and makes the table scroll sideways. | polish | 4 | Open. |
| 13 | On a new entry the top button changes from "Zveřejnit…" to "Uložit" as soon as one types, and the entry is saved as a draft. | minor | 2 | Open. Belongs to the editor of every collection, not to content types. |

## What a visitor sees

On the playground, nothing: it draws no entry page and no list of a type's entries (finding 6). On a hosted template the generic blocks show the entries, and each entry has its page. On a client site with a coded design, types are made without pages; their entries reach the website only through the site's own code.

## Before switching on for every site

- Client sites with a coded design get types without pages. Showing them on the website is design work per site, or the generic blocks and an entry page added to the design.
- Findings 7 to 13 are open and none of them loses content.
