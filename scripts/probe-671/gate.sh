#!/bin/sh
# #671 spike only (probe/671-steal-after-guard): one pass of scripts/probe-671/steal-hosted.mjs on a hosted runner, after
# the run's own engine is built and approved in a disposable home (as the guard-layer gate does).
#   sh scripts/probe-671/gate.sh rate|steal|ordinary
set -eu
PASS="$1"
node scripts/hosted-sittings.mjs pin-decision --decision-env "$RUNNER_TEMP/decision.env"
while IFS= read -r line; do
  case "$line" in
    CUA_HOSTED_DECISION_FILE=*|CUA_HOSTED_DECISION_SHA=*) export "${line%%=*}=${line#*=}" ;;
    *) echo "probe-671: the decision pin holds a line it does not name" >&2; exit 1 ;;
  esac
done < "$RUNNER_TEMP/decision.env"
# A short name: the engine's socket under the home must fit sun_path's 103 characters.
H=$(mktemp -d "$RUNNER_TEMP/cua-st.XXXXXX")
H=$(cd "$H" && pwd -P)
HOME="$H" node bin/cua.mjs engine build --sign adhoc --json > "$RUNNER_TEMP/steal671-build.json"
HOME="$H" node scripts/hosted-sittings.mjs approve || { sh scripts/native-matrix/approve-diagnostics.sh "$H"; exit 2; }
HOME="$H" node scripts/probe-671/steal-hosted.mjs --out steal671-out --pass "$PASS"
