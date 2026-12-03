---
'tinyzoo': minor
---

Experimental, shared apps: a new `tinyzoo host context` command makes a small deploy folder from a finished shared-app build, and with `--fetch-over` keeps big design packages out of the upload (they are fetched from a bucket during the Docker build). The Dockerfile that `tinyzoo host build` writes now makes `designs/` from the installed packages instead of carrying it in the build folder, so the folder you upload is much smaller; rebuild the list to get it.
