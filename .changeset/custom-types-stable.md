---
"tinyzoo": patch
---

Experimental, a site's own content types (`NUXT_CMS_CUSTOM_TYPES=on`), made safer to switch on for every site of a shared app:

- A change of structure waits at most 10 seconds for another change of the same site, then answers "busy, try again". Before, it waited until the pool's statement limit cut it off with an error, or for ever without one.
- What the database refuses during a change is an answer an administrator can act on, not "The content types could not be changed": a table or type of the same name made outside the content types, a missing table, a statement time limit, a database user without the right to create tables (also logged for the operator). Nothing of the change is left behind in any of these cases.
- A choice added in the field dialog can be made the default in the same save. Before, that save failed.
- The admin's content types screen still opens when a type's table was removed from the database by hand.
- A field can no longer be called `constructor`, `toString` or another name every JavaScript object has. Such a field made every entry of its type impossible to save.
- A label with a zero character, half of an emoji, or only invisible characters is refused. Text with a zero character in an entry answers 422 instead of a server error, for every collection.
- A required date sent empty is refused. Before, it was saved as 1 January 1970, for every collection.
- A picture or file used only by a removed field or type stays in the media library until that field or type is deleted for good, so restoring it brings the picture back.
- `tinyzoo push` into a site with content types of its own is refused before any file is sent. Before, the files stayed in the site's storage.
- A design that does not offer the generic blocks (`customTypeBlocks()`, `customTypeCard()`) does not draw a page for an entry of a custom type. On such a design a type is made without pages, the admin does not ask about pages, and nothing lists an entry's address (the sitemap, the search, the Markdown copies, `llms.txt`). Before, those listed pages that answered 404.
- The field dialog says why the kind of an existing field, whole or decimal numbers and the type a link points at cannot be changed, and what to do instead.
- Removing a field says how many entries have a value in it, and that the values come back when the field is restored. Before, it said the same for a field full of values as for an empty one.
- A field that cannot be made required yet lists the first entries without a value, each a link to its form.
- A field cannot have the same name as another field of its type, and a new type cannot have a name that differs from one in the menu only in case, spaces, punctuation or emoji ("kytice" next to "Kytice 💐").
