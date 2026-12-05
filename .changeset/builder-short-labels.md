---
"tinyzoo": patch
---

The on-page editor no longer takes a design's own short label for an entry's value. On a page that loads a collection, a short label such as an age chip "15+" or a count "8 offers" could be typed into as some entry's field, because a group's age or number happened to match it. Saving would have changed that entry, not the label. Now a short figure (no letters, at most two digits) is found only inside the card of an entry the editor already recognised by the entry's other texts. A text that several entries share goes to one of them only inside that entry's card, never because the entry's other texts stand somewhere else in the same block. Phone numbers, times, longer prices and names, and the cards of entries are found as before.
