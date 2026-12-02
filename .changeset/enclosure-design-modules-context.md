---
"tinyzoo": patch
---

Experimental, shared apps: a page of a design that lists a module the other designs don't have no longer fails with `NUXT_E1001`. Its plugins kept the app through their first `await`. A build with a design server handler or plugin, or a plugin's handler or server plugin, no longer stops at "Vue app aliases are not allowed in server runtime": the generated wrappers import from `h3`, `nitropack/runtime` and tinyzoo's own files instead of `#imports`. `tinyzoo design pack` refuses a site with files in `shared/`, which a design does not carry; move them to `app/utils` or `server/utils`.
