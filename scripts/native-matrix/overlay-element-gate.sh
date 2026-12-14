#!/bin/sh
# The overlay-element gate (#470; ./overlay-element-hosted.mjs): on a GitHub-hosted runner, the ordinary element click
# timed on main's engine and on this checkout's in turn, twice (main, branch, main, branch, so the runner's drift falls
# on both; main's second turn also runs the dedicated toolbar clicks as a control), then this checkout's cells, then the
# cells judged and the timings compared. Main's engine is built by main's own checkout (a worktree at BASE, the commit
# this fix branched from) and approved in a home of its own; the timing runs with this checkout's harness against it.
# The engines share one bundle id, so each approval takes over the TCC rows: they run one after the other, never side by
# side, and each turn approves its engine again.
#   sh scripts/native-matrix/overlay-element-gate.sh
set -eu
BASE=6c0acc11e0684a184641f75223737e3e42af77a2  # #470's base (main with #420)
OUT="$PWD/overlay-element-out"
node scripts/hosted-sittings.mjs pin-decision --decision-env "$RUNNER_TEMP/decision.env"
while IFS= read -r line; do
  case "$line" in
    CUA_HOSTED_DECISION_FILE=*|CUA_HOSTED_DECISION_SHA=*) export "${line%%=*}=${line#*=}" ;;
    *) echo "overlay-element: the decision pin holds a line it does not name" >&2; exit 1 ;;
  esac
done < "$RUNNER_TEMP/decision.env"

MAIN="$RUNNER_TEMP/oe-main"
git worktree add --detach "$MAIN" "$BASE"
ln -s "$PWD/node_modules" "$MAIN/node_modules"

# The engine of checkout $1 under home $2 approved (again: the other engine's approval took its TCC rows).
approve() {
  (cd "$1" && HOME="$2" node scripts/hosted-sittings.mjs approve) >&2 || { sh scripts/native-matrix/approve-diagnostics.sh "$2" >&2; exit 2; }
}
# One engine built from checkout $1 and approved under a fresh home, whose path it prints.
engine() {
  # A short name: the engine's socket under the home must fit sun_path's 103 characters.
  H=$(mktemp -d "$RUNNER_TEMP/cua-oe.XXXXXX")
  H=$(cd "$H" && pwd -P)
  (cd "$1" && HOME="$H" node bin/cua.mjs engine build --sign adhoc --json > "$RUNNER_TEMP/overlay-element-build-$2.json")
  approve "$1" "$H"
  echo "$H"
}
timing() {
  HOME="$1" node scripts/native-matrix/overlay-element-hosted.mjs timing --label "$2" --out "$OUT/timing-$2" || true
}
HM=$(engine "$MAIN" main)
timing "$HM" main-1
HB=$(engine "$PWD" branch)
timing "$HB" branch-1
approve "$MAIN" "$HM"
timing "$HM" main-2
HOME="$HM" node scripts/native-matrix/overlay-element-hosted.mjs control --out "$OUT/control-main" || true
approve "$PWD" "$HB"
timing "$HB" branch-2
HOME="$HB" node scripts/native-matrix/overlay-element-hosted.mjs cells --out "$OUT/cells" || true
node scripts/native-matrix/overlay-element-hosted.mjs judge --out "$OUT"
