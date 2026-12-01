---
"tinyzoo": minor
---

Experimental: `tinyzoo host build --site [<site dir>]` builds one site as a shared app of one design: it packs the site, writes the one-design host list to `<site>/.tinyzoo-host/<id>.host.json` and builds it into `<site>/.tinyzoo-host/<id>`, a folder that is also a Docker build context. The tinyzoo of the build is the one installed in the site, or `--tinyzoo <version | file:tarball>`.
