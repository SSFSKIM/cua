#!/bin/sh
# The input-clock gates (#695; ./input-clock-hosted.mjs) on a GitHub-hosted runner.
#   diagnose  main's engine (built by main's own checkout, a worktree at BASE) approved in a disposable home, then every
#             action's clock movements: the engine's own actions as main has them (#695 changes what the watches read,
#             not what the engine posts)
#   watches   main's engine (built by main's own checkout, a worktree at BASE, the commit this fix branched from) and this
#             checkout's, each built and approved in a home of its own, each running the watches' cells with this
#             checkout's harness, then the timing cell again on each in turn (#192), then the two judged. The engines
#             share one bundle id, so each approval takes over the TCC rows: they run one after the other, and each turn
#             approves its engine again. This checkout's engine's debug lines (why each after-action watch ended) are kept.
#   inhold    (#697) main's engine and this checkout's, each running the in-hold cells (the person's switch at set moments
#             after route 3's events) with this checkout's harness, then the two judged; this checkout's watch ends kept
#   sh scripts/native-matrix/input-clock-gate.sh diagnose|watches|inhold
set -eu
PASS="$1"
BASE=97ac3d7f35983423441b49115371b242ff9bbbc1  # #695's base (main with #470)
OUT="$PWD/input-clock-out"
node scripts/hosted-sittings.mjs pin-decision --decision-env "$RUNNER_TEMP/decision.env"
while IFS= read -r line; do
  case "$line" in
    CUA_HOSTED_DECISION_FILE=*|CUA_HOSTED_DECISION_SHA=*) export "${line%%=*}=${line#*=}" ;;
    *) echo "input-clock: the decision pin holds a line it does not name" >&2; exit 1 ;;
  esac
done < "$RUNNER_TEMP/decision.env"

# The engine of checkout $1 under home $2 approved (again: the other engine's approval took its TCC rows).
approve() {
  (cd "$1" && HOME="$2" node scripts/hosted-sittings.mjs approve) >&2 || { sh scripts/native-matrix/approve-diagnostics.sh "$2" >&2; exit 2; }
}
# One engine built from checkout $1 and approved under a fresh home, whose path it prints.
engine() {
  # A short name: the engine's socket under the home must fit sun_path's 103 characters.
  H=$(mktemp -d "$RUNNER_TEMP/cua-ic.XXXXXX")
  H=$(cd "$H" && pwd -P)
  (cd "$1" && HOME="$H" node bin/cua.mjs engine build --sign adhoc --json > "$RUNNER_TEMP/input-clock-build-$2.json")
  approve "$1" "$H"
  echo "$H"
}
MAIN="$RUNNER_TEMP/ic-main"
git worktree add --detach "$MAIN" "$BASE"
ln -s "$PWD/node_modules" "$MAIN/node_modules"
case "$PASS" in
  diagnose)
    HM=$(engine "$MAIN" main)
    HOME="$HM" node scripts/native-matrix/input-clock-hosted.mjs diagnose --out "$OUT/diagnose"
    ;;
  watches)
    HM=$(engine "$MAIN" main)
    HOME="$HM" node scripts/native-matrix/input-clock-hosted.mjs watches --label main --out "$OUT/watches-main" || true
    HB=$(engine "$PWD" branch)
    sudo log config --subsystem io.github.ssfskim.cua.engine --mode "level:debug,persist:debug" || true
    FROM=$(date '+%Y-%m-%d %H:%M:%S')
    HOME="$HB" node scripts/native-matrix/input-clock-hosted.mjs watches --label branch --out "$OUT/watches-branch" || true
    log show --debug --style ndjson --start "$FROM" --predicate 'subsystem == "io.github.ssfskim.cua.engine" AND category == "watch"' > "$OUT/watch-ends.ndjson" 2>&1 || true
    grep -c 'after-action watch ended' "$OUT/watch-ends.ndjson" || true
    approve "$MAIN" "$HM"
    HOME="$HM" node scripts/native-matrix/input-clock-hosted.mjs timing --label main-2 --out "$OUT/timing-1-main" || true
    approve "$PWD" "$HB"
    HOME="$HB" node scripts/native-matrix/input-clock-hosted.mjs timing --label branch-2 --out "$OUT/timing-2-branch" || true
    node scripts/native-matrix/input-clock-hosted.mjs judge --out "$OUT" --log "$OUT/watch-ends.ndjson"
    ;;
  inhold)
    ONLY="--only switch-before,switch-before-short"  # #701's measurement pass: the cells before the events alone
    HM=$(engine "$MAIN" main)
    HOME="$HM" node scripts/native-matrix/input-clock-hosted.mjs inhold --label main --out "$OUT/inhold-main" $ONLY || true
    HB=$(engine "$PWD" branch)
    sudo log config --subsystem io.github.ssfskim.cua.engine --mode "level:debug,persist:debug" || true
    FROM=$(date '+%Y-%m-%d %H:%M:%S')
    HOME="$HB" node scripts/native-matrix/input-clock-hosted.mjs inhold --label branch --out "$OUT/inhold-branch" $ONLY || true
    log show --debug --style ndjson --start "$FROM" --predicate 'subsystem == "io.github.ssfskim.cua.engine" AND category == "watch"' > "$OUT/watch-ends.ndjson" 2>&1 || true
    grep -c 'after-action watch ended' "$OUT/watch-ends.ndjson" || true
    node scripts/native-matrix/input-clock-hosted.mjs judge-inhold --out "$OUT" --log "$OUT/watch-ends.ndjson"
    ;;
  *) echo "usage: input-clock-gate.sh diagnose|watches|inhold" >&2; exit 2 ;;
esac
