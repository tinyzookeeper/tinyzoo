---
'tinyzoo': patch
---

Adding or removing sites of a shared app at the same moment no longer loses one of the writes: `tinyzoo host add-site` and `remove-site` now take a lock file beside the site directory while they work.
