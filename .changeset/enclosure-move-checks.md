---
"tinyzoo": minor
---

Experimental: the checks of moving a site into a shared app are one module, `tinyzoo/host-move` (`checkMoveIn`, `rowFromEnv`, `sealRow`, `maskedRow`, …), used by `tinyzoo host add-site` and by whatever else writes a site directory. They also check that the site's database user may run tinyzoo's migration step, which needs `CREATE` on the database at every start: `tinyzoo status` only reads, and a user without it left the site without its API in the shared app. `add-site` refuses an id tinyzoo cannot read, and a build that does not carry the design is a reason in its list, no longer a stop before the other checks.
