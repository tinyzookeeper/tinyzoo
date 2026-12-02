---
"tinyzoo": minor
---

The status (`GET /api/health/status`) says what belongs to a shared app: `instance.id`, an id the process makes when it starts (every site of one process reports the same one), and in multi-tenant mode `host.sites` (how many sites the process serves) and `host.build` (the enclosure's build, when it names one). A watching tool shows the app's memory, restarts and outages once, not once per site.
