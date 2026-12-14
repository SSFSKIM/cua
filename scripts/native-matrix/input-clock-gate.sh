#!/bin/sh
# The input-clock gates (#695; ./input-clock-hosted.mjs) on a GitHub-hosted runner.
#   diagnose  this checkout's engine built and approved in a disposable home, then every action's clock movements
#   sh scripts/native-matrix/input-clock-gate.sh diagnose
set -eu
PASS="$1"
OUT="$PWD/input-clock-out"
node scripts/hosted-sittings.mjs pin-decision --decision-env "$RUNNER_TEMP/decision.env"
while IFS= read -r line; do
  case "$line" in
    CUA_HOSTED_DECISION_FILE=*|CUA_HOSTED_DECISION_SHA=*) export "${line%%=*}=${line#*=}" ;;
    *) echo "input-clock: the decision pin holds a line it does not name" >&2; exit 1 ;;
  esac
done < "$RUNNER_TEMP/decision.env"

# One engine built from checkout $1 and approved under a fresh home, whose path it prints.
engine() {
  # A short name: the engine's socket under the home must fit sun_path's 103 characters.
  H=$(mktemp -d "$RUNNER_TEMP/cua-ic.XXXXXX")
  H=$(cd "$H" && pwd -P)
  (cd "$1" && HOME="$H" node bin/cua.mjs engine build --sign adhoc --json > "$RUNNER_TEMP/input-clock-build-$2.json")
  (cd "$1" && HOME="$H" node scripts/hosted-sittings.mjs approve) >&2 || { sh scripts/native-matrix/approve-diagnostics.sh "$H" >&2; exit 2; }
  echo "$H"
}
case "$PASS" in
  diagnose)
    HB=$(engine "$PWD" branch)
    HOME="$HB" node scripts/native-matrix/input-clock-hosted.mjs diagnose --out "$OUT/diagnose"
    ;;
  *) echo "usage: input-clock-gate.sh diagnose" >&2; exit 2 ;;
esac
