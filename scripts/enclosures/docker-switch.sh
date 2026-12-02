#!/bin/bash
# Switch an enclosure that runs in plain Docker to another build of it, or back to the one before.
#
#   scripts/enclosures/docker-switch.sh <state dir> <tag>     run the image <repo>:<tag>
#   scripts/enclosures/docker-switch.sh <state dir> --back    run the image that ran before the live one
#
# The state dir holds what the switch needs and remembers:
#   config      shell variables: REPO (image name without tag), NAME (container), PORT (host port),
#               DIRECTORY (site directory file), ENV_FILE (NUXT_APP_SECRET and the rest), MEDIA (folder for
#               sites on local storage, or empty), MEMORY (limit, e.g. 1g), CHECK_HOST (a site's host name)
#   live        the tag running now (written by this script)
#   previous    the tag that ran before it (written by this script)
#
# Each build is its own image tag, kept until it is deleted by hand: going back needs no build.
# The old container is stopped (10 s for requests under way), then the other image is started with
# the same settings, and the script waits until the process and one site answer /api/health/ready.
# A process start takes about 2 s; the sites are unavailable from the stop until then.
# The database is not touched: a build whose migrations the older one does not know cannot be
# switched back without restoring the databases (see docs/enclosures-plan.md).
set -euo pipefail
STATE=${1:?state dir}
WANT=${2:?tag or --back}
# shellcheck source=/dev/null
source "$STATE/config"
LIVE=$(cat "$STATE/live" 2>/dev/null || true)
if [ "$WANT" = "--back" ]; then
  WANT=$(cat "$STATE/previous" 2>/dev/null || true)
  [ -n "$WANT" ] || { echo "no previous build is recorded in $STATE/previous" >&2; exit 1; }
fi
docker image inspect "$REPO:$WANT" >/dev/null 2>&1 || { echo "no image $REPO:$WANT" >&2; exit 1; }
[ "$WANT" != "$LIVE" ] || { echo "$REPO:$WANT is already live"; exit 0; }

now() { python3 -c 'import time;print(int(time.time()*1000))'; }
t0=$(now)
if docker container inspect "$NAME" >/dev/null 2>&1; then
  docker stop -t 10 "$NAME" >/dev/null
  docker rm "$NAME" >/dev/null
fi
t1=$(now)
args=(--read-only --tmpfs /tmp:rw,size=256m,uid=65532,gid=65532 --memory "${MEMORY:-1g}"
  -p "127.0.0.1:$PORT:3000" --add-host host.docker.internal:host-gateway --restart unless-stopped
  -v "$DIRECTORY:/etc/tinyzoo/sites.json:ro" -e NUXT_CMS_TENANCY_FILE=/etc/tinyzoo/sites.json
  --env-file "$ENV_FILE" --label "tinyzoo.build=$WANT")
[ -z "${MEDIA:-}" ] || args+=(-v "$MEDIA:/data/media")
docker run -d --name "$NAME" "${args[@]}" "$REPO:$WANT" >/dev/null
for _ in $(seq 1 600); do
  a=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/api/health/ready" || true)
  b=$(curl -s -o /dev/null -w '%{http_code}' -H "Host: $CHECK_HOST" "http://127.0.0.1:$PORT/api/health/ready" || true)
  [ "$a" = 200 ] && [ "$b" = 200 ] && break
  sleep 0.1
done
t2=$(now)
[ "$a" = 200 ] && [ "$b" = 200 ] || { echo "$REPO:$WANT did not become ready; docker logs $NAME" >&2; exit 1; }
if [ -n "$LIVE" ]; then echo "$LIVE" > "$STATE/previous"; fi
echo "$WANT" > "$STATE/live"
echo "live: $REPO:$WANT (was ${LIVE:-nothing}); stopped in $((t1 - t0)) ms, ready in $((t2 - t1)) ms, $((t2 - t0)) ms in all"
