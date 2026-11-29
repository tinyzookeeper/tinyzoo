---
"tinyzoo": minor
---

An administrator chooses what the website tells AI robots, in the admin under **Settings → Search engines and AI**:

- **Everyone** (the default): every robot may read the website, and AI assistants can answer with it.
- **Everyone except AI training**: the crawlers that collect text for training AI (GPTBot, ClaudeBot, Google-Extended, CCBot and others) are asked to stay away. AI assistants still open a page when somebody asks them, so the website stays in their answers.
- **No AI at all**: every AI robot is asked to stay away, assistants too.

Search engines are never affected. `robots.txt` says it with a group that keeps those robots out and with its `Content-Signal` line. The lists of robots come from `@nuxtjs/robots` (now a dependency of tinyzoo), so new crawlers arrive with its updates. Each site of a multi-site server keeps its own choice.

### Upgrade

- **A site with its own `server/routes/robots.txt.get.ts`** (older starters had one): delete it. While it is there, it answers `/robots.txt` instead of tinyzoo, the build warns, and the admin does not offer the choice. tinyzoo's `robots.txt` keeps the admin out and names the sitemap too. A site whose route said `Disallow: /` on a test address uses `NUXT_SITE_INDEXABLE=false` instead.
- **A site that sets `robots.blockAiBots`** in `nuxt.config.ts` keeps its own rule, and the admin does not offer the choice.
- The starter and the template kit no longer have the route.
