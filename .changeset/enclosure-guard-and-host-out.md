---
"tinyzoo": patch
---

Experimental, enclosures: the design-file guard reads a request's path the way Nitro's static handler does (a trailing slash, `//host/path` and `http://host/path` no longer get around it; the `index.html` and compressed copies are checked too). A built server whose `designs/_assets.json` is missing answers 404 for the build's files and logs one error, instead of serving everything; the build always writes the table and stops if Nitro's static handler was not wrapped. A shared file that imports a design's own file (the build's manifest says so) stops the build.

`tinyzoo host build --out <folder>` refuses a folder that has files but no `host-build.json`, instead of deleting folders in it. The Docker build context leaves out `.env*`, `.git`, `.data` and `node_modules` at any depth, and the template copy skips `.env*` and `.git`.
