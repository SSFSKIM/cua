#!/bin/sh
# The select-text gate (#214; ./select-text-hosted.mjs): on a GitHub-hosted runner, main's engine and this checkout's,
# each built and approved in a disposable home of its own, run the same cells with this checkout's harness, main's
# first; then the two are judged together. Main's engine is built by main's own checkout (a worktree at BASE, the commit
# this fix branched from). The engines share one bundle id, so each approval takes over the TCC rows: they run one after
# the other, never side by side. SELECT_TEXT_PHASES (default `cells`) adds `probe`, the root-cause reading, on this
# checkout's engine first. `fallback` runs instead ./select-text-fallback.mjs, the agent's own sequences where select_text
# refuses or cannot confirm, on this checkout's engine alone (gate `select-text-fallback`); `attrs` the attribute probe.
#   sh scripts/native-matrix/select-text-gate.sh [fallback|attrs]
set -eu
BASE=0d5426aeee55f198a704e810924651f0d00605fa  # #214's base (main with #708)
PHASES="${SELECT_TEXT_PHASES:-cells}"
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

# The engine of checkout $1 under home $2 approved (again: the other engine's approval took its TCC rows).
approve() {
  (cd "$1" && HOME="$2" node scripts/hosted-sittings.mjs approve) >&2 || { sh scripts/native-matrix/approve-diagnostics.sh "$2" >&2; exit 2; }
}
# One engine built from checkout $1 and approved under a fresh home, whose path it prints.
engine() {
  # A short name: the engine's socket under the home must fit sun_path's 103 characters.
  H=$(mktemp -d "$RUNNER_TEMP/cua-st.XXXXXX")
  H=$(cd "$H" && pwd -P)
  (cd "$1" && HOME="$H" node bin/cua.mjs engine build --sign adhoc --json > "$RUNNER_TEMP/select-text-build-$2.json")
  approve "$1" "$H"
  echo "$H"
}
if [ "${1:-}" = fallback ]; then
  HB=$(engine "$PWD" branch)
  HOME="$HB" node scripts/native-matrix/select-text-fallback.mjs --out "$PWD/select-text-fallback-out"
  exit $?
fi
# `attrs`: the attribute probe and the last round's rows on this checkout's engine alone (a probe run's own commit
# points the gate here; no verdict).
if [ "${1:-}" = attrs ]; then
  HB=$(engine "$PWD" branch)
  HOME="$HB" node scripts/native-matrix/select-text-hosted.mjs attrs --out "$OUT/attrs"
  exit $?
fi

MAIN="$RUNNER_TEMP/st-main"
git worktree add --detach "$MAIN" "$BASE"
ln -s "$PWD/node_modules" "$MAIN/node_modules"

HB=$(engine "$PWD" branch)
case " $PHASES " in *" probe "*) HOME="$HB" node scripts/native-matrix/select-text-hosted.mjs probe --out "$OUT/probe" || true ;; esac
HM=$(engine "$MAIN" main)
HOME="$HM" node scripts/native-matrix/select-text-hosted.mjs cells --label main --reps 1 --out "$OUT/cells-main" || true
approve "$PWD" "$HB"
HOME="$HB" node scripts/native-matrix/select-text-hosted.mjs cells --label branch --out "$OUT/cells-branch" || true
node scripts/native-matrix/select-text-hosted.mjs judge --out "$OUT"
