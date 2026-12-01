---
"tinyzoo": minor
---

Experimental: `tinyzoo host add-site` and `tinyzoo host remove-site` move a site that runs alone into a shared app and back out. The site keeps its database, files and addresses; its row of the site directory is made from its environment and written back as an env file. `add-site` checks first that the host build carries the site's design and that the database is exactly what the build's tinyzoo expects (`--allow-migrate` to let it migrate), and both have `--dry-run`. Editors sign in again after a move.
