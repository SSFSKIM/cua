#!/bin/sh
# #683's spike (probe/683-menu-front only; ./menu-front-spike.mjs): this checkout's engine built and approved in a fresh
# home, then the spike's rows.
set -eu
OUT="$PWD/menu-front-out"
node scripts/hosted-sittings.mjs pin-decision --decision-env "$RUNNER_TEMP/decision.env"
while IFS= read -r line; do
  case "$line" in
    CUA_HOSTED_DECISION_FILE=*|CUA_HOSTED_DECISION_SHA=*) export "${line%%=*}=${line#*=}" ;;
    *) echo "menu-front: the decision pin holds a line it does not name" >&2; exit 1 ;;
  esac
done < "$RUNNER_TEMP/decision.env"
H=$(mktemp -d "$RUNNER_TEMP/cua-mf.XXXXXX")
H=$(cd "$H" && pwd -P)
HOME="$H" node bin/cua.mjs engine build --sign adhoc --json > "$RUNNER_TEMP/menu-front-build.json"
HOME="$H" node scripts/hosted-sittings.mjs approve >&2 || { sh scripts/native-matrix/approve-diagnostics.sh "$H" >&2; exit 2; }
HOME="$H" node scripts/native-matrix/menu-front-spike.mjs --out "$OUT"
