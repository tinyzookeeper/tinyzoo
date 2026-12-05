---
"tinyzoo": patch
---

The home page's address is `/` everywhere, no longer `/home`. The home page is the page with the address `home` (that is how your website finds it), but visitors only ever see it at `/` (in other languages at `/en`, `/de`…). The admin now says so too: in the list of pages, in the page tree, in search, in the link picker, in "View on the website" and in the preview. Links picked for the home page point at `/`, the change notices sent to webhooks and the `cms:change` hook name `/`, and a link saved earlier as `/home` still works. In the home page's editor the address shows as `/`, cannot be changed, and a short note says why: renaming the home page or moving it under another page would leave the website's front page empty, so tinyzoo refuses it.
