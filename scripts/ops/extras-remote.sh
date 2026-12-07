#!/bin/bash
# Builds the mix library and the intro cards for a published snapshot, on the machine that has the cores for it
# (scripts/scrape/extras.ts sends this file over ssh and collects ~/priors-worker/out when `out/done` names the build).
#   extras-remote.sh <code sha> <live data sha> <signature> <date> <convex url>
# Code and data come from GitHub, so the machine that asks sends nothing but this.
set -euo pipefail
SHA=$1 LIVE=$2 SIG=$3 DATE=$4 CONVEX=${5:-}
REPO=${PRIORS_REPO:-adamholter/priors}
DIR=$HOME/priors-worker
mkdir -p "$DIR" && cd "$DIR"
# One build at a time; a newer request waits its turn, and builds only if it is still the newest.
echo "$SIG" > extras.wanted
exec 9> extras.lock
flock 9
[ "$(cat extras.wanted)" = "$SIG" ] || exit 0
if [ "$(cat .code-sha 2>/dev/null)" != "$SHA" ]; then
  curl -fsSL "https://codeload.github.com/$REPO/tar.gz/$SHA" | tar xz --strip-components 1
  echo "$SHA" > .code-sha
fi
L=$(sha1sum package-lock.json | cut -d' ' -f1)
if [ "$L" != "$(cat node_modules/.lock-sha 2>/dev/null)" ]; then npm ci --no-audit --no-fund --ignore-scripts >/dev/null 2>&1; echo "$L" > node_modules/.lock-sha; fi
mkdir -p data/snapshots public/intro
for f in latest.json.gz latest.library.json.gz; do curl -fsSL "https://raw.githubusercontent.com/$REPO/$LIVE/data/snapshots/$f" -o "data/snapshots/$f"; done
echo "== $(date -Iseconds) library for $LIVE ($DATE)"
NEXT_PUBLIC_CONVEX_URL=$CONVEX PRIORS_FIT_REMOTE= PRIORS_FIT_LOCAL=${PRIORS_FIT_LOCAL:-6} nice -n 10 npx tsx scripts/scrape/library.ts
nice -n 10 npx tsx scripts/scrape/intro-cards.ts
rm -rf out.new && mkdir -p out.new/intro
cp data/snapshots/latest.library.json.gz out.new/ && cp public/intro/*.png out.new/intro/
echo "$SIG" > out.new/done
rm -rf out && mv out.new out
echo "== done $(date -Iseconds)"
