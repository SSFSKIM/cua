#!/bin/sh
# The select-text gate (#214; ./select-text-hosted.mjs): this checkout's engine built and approved in a disposable home,
# ProseMirror's packages installed for the page, then the probe (the root-cause reading) on that engine.
#   sh scripts/native-matrix/select-text-gate.sh
set -eu
OUT="$PWD/select-text-out"
node scripts/hosted-sittings.mjs pin-decision --decision-env "$RUNNER_TEMP/decision.env"
while IFS= read -r line; do
  case "$line" in
    CUA_HOSTED_DECISION_FILE=*|CUA_HOSTED_DECISION_SHA=*) export "${line%%=*}=${line#*=}" ;;
    *) echo "select-text: the decision pin holds a line it does not name" >&2; exit 1 ;;
  esac
done < "$RUNNER_TEMP/decision.env"

# ProseMirror for the page (MIT; served by the harness's loopback server as ES modules).
npm install --no-save --no-audit --no-fund --prefix "$RUNNER_TEMP/pm" prosemirror-model@^1.24 prosemirror-state@^1.4 prosemirror-view@^1.37 prosemirror-transform@^1.10 orderedmap@^2.1 > /dev/null
export SELECT_TEXT_PM="$RUNNER_TEMP/pm"

# A short name: the engine's socket under the home must fit sun_path's 103 characters.
H=$(mktemp -d "$RUNNER_TEMP/cua-st.XXXXXX")
H=$(cd "$H" && pwd -P)
HOME="$H" node bin/cua.mjs engine build --sign adhoc --json > "$RUNNER_TEMP/select-text-build.json"
HOME="$H" node scripts/hosted-sittings.mjs approve || { sh scripts/native-matrix/approve-diagnostics.sh "$H"; exit 2; }
HOME="$H" node scripts/native-matrix/select-text-hosted.mjs probe --out "$OUT/probe"
