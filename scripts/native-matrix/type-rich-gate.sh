#!/bin/sh
# The type-rich gate (#716, #719; ./type-rich-hosted.mjs): on a GitHub-hosted runner, main's engine and this checkout's, each
# built and approved in a disposable home of its own, run the same cells on #214's stage with this checkout's harness,
# main's first (one rep, the control); then the two are judged together. Main's engine is built by main's own checkout
# (a worktree at BASE). The engines share one bundle id, so each approval takes over the TCC rows: they run one after the
# other, never side by side. `probe` runs instead the reading the fix is built on, on this checkout's engine alone.
#   sh scripts/native-matrix/type-rich-gate.sh [probe]
set -eu
BASE=3f838e3588360fbdb021b6ff8f4e4819bacb8043  # main under #719 (#716, #715, #736, #737, #709 and #741 merged): its read-back is main's
MODE="${1:-cells}"
OUT="$PWD/type-rich-out"
node scripts/hosted-sittings.mjs pin-decision --decision-env "$RUNNER_TEMP/decision.env"
while IFS= read -r line; do
  case "$line" in
    CUA_HOSTED_DECISION_FILE=*|CUA_HOSTED_DECISION_SHA=*) export "${line%%=*}=${line#*=}" ;;
    *) echo "type-rich: the decision pin holds a line it does not name" >&2; exit 1 ;;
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
  H=$(mktemp -d "$RUNNER_TEMP/cua-tr.XXXXXX")
  H=$(cd "$H" && pwd -P)
  (cd "$1" && HOME="$H" node bin/cua.mjs engine build --sign adhoc --json > "$RUNNER_TEMP/type-rich-build-$2.json")
  approve "$1" "$H"
  echo "$H"
}
case "$MODE" in
  probe)
    HB=$(engine "$PWD" branch)
    HOME="$HB" node scripts/native-matrix/type-rich-hosted.mjs probe --out "$OUT/probe"
    ;;
  cells)
    MAIN="$RUNNER_TEMP/tr-main"
    git worktree add --detach "$MAIN" "$BASE"
    ln -s "$PWD/node_modules" "$MAIN/node_modules"
    HM=$(engine "$MAIN" main)
    HB=$(engine "$PWD" branch)
    approve "$MAIN" "$HM"
    HOME="$HM" node scripts/native-matrix/type-rich-hosted.mjs cells --label main --reps 1 --out "$OUT/cells-main" || true
    approve "$PWD" "$HB"
    HOME="$HB" node scripts/native-matrix/type-rich-hosted.mjs cells --label branch --out "$OUT/cells-branch" || true
    node scripts/native-matrix/type-rich-hosted.mjs judge --out "$OUT"
    ;;
  *) echo "type-rich: unknown mode $MODE" >&2; exit 64 ;;
esac
