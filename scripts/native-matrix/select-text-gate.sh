#!/bin/sh
# The select-text gates (#214, #715; ./select-text-hosted.mjs): on a GitHub-hosted runner, three engines, each built and
# approved in a disposable home of its own, run the same cells with this checkout's harness on the gate's lanes, one
# after the other: main's (#214's base, the control that shows the defect), #214's head's (the control that shows the
# rows #715 lifts) and this checkout's; then the three are judged together. Main's and #214's engines are built by their
# own checkouts (worktrees at BASE and PR214). The engines share one bundle id, so each approval takes over the TCC rows:
# they never run side by side. SELECT_TEXT_PHASES (default `cells`) adds `probe`, the root-cause reading, on this
# checkout's engine first. `fallback` runs instead ./select-text-fallback.mjs, the agent's own sequences and a type_text
# after select_text's own selection, on this checkout's engine alone (gate `select-text-fallback`); `attrs` the
# attribute probe.
#   sh scripts/native-matrix/select-text-gate.sh [cells [lanes]|fallback|attrs]    (lanes: chrome,electron,safari,textedit)
set -eu
BASE=0d5426aeee55f198a704e810924651f0d00605fa  # #214's base (main with #708)
PR214=cd3dc5fd9746f73e5839b85f7ad23bf00b8b3307  # #214's head (PR #717), the control #715's lifts are judged against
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

LANES="${2:-chrome,electron,safari,textedit}"
MAIN="$RUNNER_TEMP/st-main"
P214="$RUNNER_TEMP/st-214"
git worktree add --detach "$MAIN" "$BASE"
git worktree add --detach "$P214" "$PR214"
ln -s "$PWD/node_modules" "$MAIN/node_modules"
ln -s "$PWD/node_modules" "$P214/node_modules"

HB=$(engine "$PWD" branch)
case " $PHASES " in *" probe "*) HOME="$HB" node scripts/native-matrix/select-text-hosted.mjs probe --out "$OUT/probe" || true ;; esac
HM=$(engine "$MAIN" main)
HOME="$HM" node scripts/native-matrix/select-text-hosted.mjs cells --label main --reps 1 --lanes "$LANES" --out "$OUT/cells-main" || true
HP=$(engine "$P214" 214)
HOME="$HP" node scripts/native-matrix/select-text-hosted.mjs cells --label 214 --reps 1 --lanes "$LANES" --out "$OUT/cells-214" || true
approve "$PWD" "$HB"
HOME="$HB" node scripts/native-matrix/select-text-hosted.mjs cells --label branch --lanes "$LANES" --out "$OUT/cells-branch" || true
node scripts/native-matrix/select-text-hosted.mjs judge --out "$OUT"
