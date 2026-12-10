#!/bin/sh
# The windowless gate (#659, and #683's menu cells; ./windowless-hosted.mjs): on a GitHub-hosted runner, main's engine first, timed alone, then
# this checkout's, its cells and the same timing, then the two compared. Main's engine is built by main's own checkout (a
# worktree at BASE, the commit this fix branched from) and approved in a home of its own; the timing runs with this
# checkout's harness against it. The engines share one bundle id, so the second approval takes over the TCC rows: they
# run one after the other, never side by side.
#   sh scripts/native-matrix/windowless-gate.sh
set -eu
BASE=bd9f2db6ff428d4a50c8d3a29f3aeaf4c61aa390  # #683's base (main with #659)
OUT="$PWD/windowless-out"
node scripts/hosted-sittings.mjs pin-decision --decision-env "$RUNNER_TEMP/decision.env"
while IFS= read -r line; do
  case "$line" in
    CUA_HOSTED_DECISION_FILE=*|CUA_HOSTED_DECISION_SHA=*) export "${line%%=*}=${line#*=}" ;;
    *) echo "windowless: the decision pin holds a line it does not name" >&2; exit 1 ;;
  esac
done < "$RUNNER_TEMP/decision.env"

MAIN="$RUNNER_TEMP/wl-main"
git worktree add --detach "$MAIN" "$BASE"
ln -s "$PWD/node_modules" "$MAIN/node_modules"

# One engine built from checkout $1 and approved under a fresh home, whose path it prints.
engine() {
  # A short name: the engine's socket under the home must fit sun_path's 103 characters.
  H=$(mktemp -d "$RUNNER_TEMP/cua-wl.XXXXXX")
  H=$(cd "$H" && pwd -P)
  (cd "$1" && HOME="$H" node bin/cua.mjs engine build --sign adhoc --json > "$RUNNER_TEMP/windowless-build-$2.json")
  (cd "$1" && HOME="$H" node scripts/hosted-sittings.mjs approve) >&2 || { sh scripts/native-matrix/approve-diagnostics.sh "$H" >&2; exit 2; }
  echo "$H"
}
HM=$(engine "$MAIN" main)
HOME="$HM" node scripts/native-matrix/windowless-hosted.mjs timing --label main --out "$OUT/timing-main" || true
HB=$(engine "$PWD" branch)
# #683: the engine's after-action debug lines (why each menu press's watch ended) kept and collected with the cells.
sudo log config --subsystem io.github.ssfskim.cua.engine --mode "level:debug,persist:debug" || true
CELLS_FROM=$(date '+%Y-%m-%d %H:%M:%S')
HOME="$HB" node scripts/native-matrix/windowless-hosted.mjs cells --out "$OUT/cells" || true
log show --debug --style compact --start "$CELLS_FROM" --predicate 'subsystem == "io.github.ssfskim.cua.engine" AND category == "menu" AND eventMessage CONTAINS "menu press watch"' > "$OUT/cells/after-action.log" 2>&1 || true
cat "$OUT/cells/after-action.log" | tail -40 || true
HOME="$HB" node scripts/native-matrix/windowless-hosted.mjs timing --label branch --out "$OUT/timing-branch" || true
node scripts/native-matrix/windowless-hosted.mjs judge --out "$OUT"
