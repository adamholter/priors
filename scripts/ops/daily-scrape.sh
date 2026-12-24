#!/bin/bash
# Every 15 min: the scheduled scrape (scripts/scrape/job.ts, docs/operations.md "The scrape job").
#
# An ordinary run is one process: the bundled job, which asks the publishers what changed, scrapes only that, and
# publishes when it is worth it. This script does the two things the job hands back (exit 75), a few times a day:
#   - update the checkout when main moved (or a push or `npm run scrape:now` asked), and bundle the job for that commit
#   - the first run of a day: archive the finished days from the live branch to main
# It runs in its own checkout (~/priors-scrape, marked by .scrape-checkout) that holds nothing but origin/main, so app
# work in other checkouts can never block the push.
set -uo pipefail
cd "${0%/*}/../.." || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
# Name lookups for a hundred sites at once need more than libuv's four threads.
export UV_THREADPOOL_SIZE=32
CACHE=${PRIORS_SOURCE_CACHE:-$HOME/priors/scrape-cache}
export NODE_COMPILE_CACHE="$CACHE/v8"
JOB=.scrape-bundle/current/job.mjs
# A run that failed says so itself (scripts/scrape/scheduled.ts). One that died (a signal, a crash in node) cannot, so this does.
died() { [ "$1" -lt 126 ] || { echo "The scrape process died (exit $1)."; [ "${PRIORS_NOTIFY:-}" = off ] || osascript -e 'display notification "Priors scrape process died — see logs/scrape.log" with title "Priors"' 2>/dev/null || true; }; }
if [ -z "${PRIORS_SCRAPE_ONLY:-}" ] && [ -z "${PRIORS_SCRAPE_FULL:-}" ] && [ "${1:-}" != "--shell" ] && [ -f "$JOB" ] && [ -f .scrape-checkout ]; then
  node "$JOB" --scheduled
  rc=$?
  [ "$rc" -eq 75 ] || { died "$rc"; exit "$rc"; }
  # The run began when that process did: what this script does from here is part of it.
  PRIORS_RUN_T0=$(cat "$CACHE/run-t0" 2>/dev/null) && export PRIORS_RUN_T0
  /bin/rm -f "$CACHE/run-t0"
fi

# ---- the slow path
# A caller's git environment (a hook's GIT_EXEC_PATH, GIT_DIR) must not reach this checkout's git.
for v in $(env | grep -o '^GIT_[A-Z_]*'); do unset "$v"; done
DATE=${PRIORS_DATE:-$(date +%F)}
# The text goes in as an argument, never into the AppleScript source: a message can quote a commit title.
notify() { [ "${PRIORS_NOTIFY:-}" = off ] || osascript -e 'on run argv' -e 'display notification (item 1 of argv) with title "Priors"' -e 'end run' -- "$1" 2>/dev/null || true; }
# The reset below throws away local changes, so it only ever runs in the marked checkout.
if [ ! -f .scrape-checkout ]; then
  echo "Not the scrape checkout (no .scrape-checkout here). Refusing to run."
  notify "Priors scrape did not run: wrong checkout — see logs/scrape.log"
  exit 1
fi
# One run at a time: a slow run must not overlap the next scheduled one. After the exec below this is the same process,
# so the lock is already its own: it only sets the trap again, which an exec drops.
LOCKDIR=${TMPDIR:-/tmp}/priors-scrape.lock
if [ "$(cat "$LOCKDIR/pid" 2>/dev/null)" != "$$" ]; then
  if ! mkdir "$LOCKDIR" 2>/dev/null; then
    if kill -0 "$(cat "$LOCKDIR/pid" 2>/dev/null)" 2>/dev/null; then echo "Previous run (pid $(cat "$LOCKDIR/pid")) still going; skipping."; exit 0; fi
    /bin/rm -rf "$LOCKDIR"; mkdir "$LOCKDIR" || exit 1
  fi
  echo $$ > "$LOCKDIR/pid"
fi
# The job this script starts runs under this lock.
export PRIORS_LOCK_HELD=1
trap '[ "$(cat "$LOCKDIR/pid" 2>/dev/null)" = "$$" ] && /bin/rm -rf "$LOCKDIR"' EXIT
mkdir -p "$CACHE"
# The checkout moves to origin/main when a push or the job's own check said main moved, when someone runs this by hand,
# and when there is no bundle yet. The first run of a day alone needs no update.
if [ "${1:-}" != "--synced" ] && [ "${2:-}" != "--synced" ] && { [ -f "$CACHE/sync-code" ] || [ "${1:-}" = "--shell" ] || [ ! -f "$JOB" ]; }; then
  echo "== $(date -Iseconds) updating the scrape checkout"
  WAS=$(git rev-parse HEAD 2>/dev/null)
  if ! git fetch -q origin main || ! git checkout -q -f --detach origin/main; then
    notify "Priors scrape could not update to origin/main — see logs/scrape.log"
    exit 1
  fi
  /bin/rm -f "$CACHE/sync-code"
  # New code: this run is deploying it, which the job does not hold against its budget.
  [ "$WAS" = "$(git rev-parse HEAD)" ] || export PRIORS_SYNCED=1
  LOCK=$(shasum package-lock.json | cut -d' ' -f1)
  if [ "$LOCK" != "$(cat node_modules/.scrape-lock 2>/dev/null)" ]; then
    if ! npm ci --no-audit --no-fund >/dev/null 2>&1; then notify "Priors scrape: npm ci failed — see logs/scrape.log"; exit 1; fi
    echo "$LOCK" > node_modules/.scrape-lock
  fi
  # This file may just have changed underneath the running shell: start over on the new copy.
  exec /bin/bash "$0" --shell --synced
fi

LIVE=${PRIORS_LIVE_BRANCH:-data-live}
# Days that are over move from the live branch to main (their final copy, plus the latest files so a fresh build
# starts close to today), so main grows by one commit a day instead of one per scrape.
HAVE_LIVE=
archive_finished_days() {
  # The live branch as this machine published it is on disk beside the cache (scripts/scrape/publish.ts); the remote is the fallback.
  { git fetch -q "$CACHE/live.git" "+refs/priors/live:refs/remotes/origin/$LIVE" 2>/dev/null || git fetch -q origin "+refs/heads/$LIVE:refs/remotes/origin/$LIVE" 2>/dev/null; } \
    && git rev-parse -q --verify "origin/$LIVE" >/dev/null && HAVE_LIVE=1
  [ -n "$HAVE_LIVE" ] || return 0
  local f d files=()
  for f in $(git ls-tree --name-only "origin/$LIVE" data/snapshots/ | grep -E '/[0-9]{4}-[0-9]{2}-[0-9]{2}(\.library)?\.json\.gz$'); do
    d=$(basename "$f" | cut -c1-10)
    [ "$d" \< "$DATE" ] || continue
    git diff --quiet HEAD "origin/$LIVE" -- "$f" || files+=("$f")
  done
  [ ${#files[@]} -gt 0 ] || return 0
  files+=(data/snapshots/latest.json.gz data/snapshots/latest.library.json.gz public/intro)
  git checkout -q "origin/$LIVE" -- "${files[@]}" || return 1
  git diff --cached --quiet && return 0
  git commit -q -m "data: archive finished days" -- "${files[@]}" || return 1
  local pushed=
  for _ in 1 2 3; do
    if git push -q origin HEAD:main; then pushed=1; break; fi
    git fetch -q origin main && git rebase -q origin/main || { git rebase --abort 2>/dev/null; break; }
  done
  [ -n "$pushed" ]
}
if [ "$(cat "$CACHE/day" 2>/dev/null)" != "$DATE" ]; then
  if ! archive_finished_days; then
    notify "Priors: archiving finished days to main failed — see logs/scrape.log"
  fi
  # The costs on /support follow the bills. Once a day is enough, and a bill it cannot read keeps its last figure.
  node_modules/.bin/tsx scripts/ops/update-costs.mts || notify "Priors: the costs on the support page need a look — see logs/scrape.log"
  # Pages that gained a result since yesterday, for Bing and DuckDuckGo. Missing a day costs nothing: they also read the sitemap.
  node scripts/ops/index-now.mjs || echo "IndexNow did not take the list."
  echo "$DATE" > "$CACHE/day"
fi

# The job, bundled for this code (scripts/scrape/bundle.mjs): made once per change to scripts, src or the lockfile (a data
# commit changes none of them), kept for the last three.
CODE=$(git rev-parse HEAD:scripts HEAD:src HEAD:package-lock.json | shasum | cut -c1-16)
if [ ! -f ".scrape-bundle/$CODE/job.mjs" ]; then
  if ! node scripts/scrape/bundle.mjs ".scrape-bundle/$CODE"; then
    notify "Priors scrape: bundling the job failed — see logs/scrape.log"
    exit 1
  fi
fi
ln -sfn "$CODE" .scrape-bundle/current
for old in $(ls -t .scrape-bundle | grep -v -e '^current$' -e "^$CODE$" | tail -n +3); do /bin/rm -rf ".scrape-bundle/$old"; done
node "$JOB" --scheduled --after-shell ${PRIORS_SCRAPE_ONLY:+--only "$PRIORS_SCRAPE_ONLY"} ${PRIORS_SCRAPE_FULL:+--full}
rc=$?
died "$rc"
exit "$rc"
