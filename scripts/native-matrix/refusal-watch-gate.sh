#!/bin/sh
# The refusal-watch gates (#671; ./refusal-watch-hosted.mjs): one pass on a GitHub-hosted runner, main's engine first and
# then this checkout's, each built and approved in a disposable home of its own, then the two compared. Main's engine is
# built by main's own checkout (a worktree at BASE, the commit this fix was measured against), and its cells run there
# with this checkout's harness and fixture copied in, so nothing of this branch reaches main's run. The engines share one
# bundle id, so the second approval takes over the TCC rows: they run one after the other, never side by side.
#   sh scripts/native-matrix/refusal-watch-gate.sh steal|ordinary
set -eu
PASS="$1"
BASE=810d6eb7bdb3f0a2d854de8871c09c429a20f29c
OUT="$PWD/refusal-watch-out"
node scripts/hosted-sittings.mjs pin-decision --decision-env "$RUNNER_TEMP/decision.env"
while IFS= read -r line; do
  case "$line" in
    CUA_HOSTED_DECISION_FILE=*|CUA_HOSTED_DECISION_SHA=*) export "${line%%=*}=${line#*=}" ;;
    *) echo "refusal-watch: the decision pin holds a line it does not name" >&2; exit 1 ;;
  esac
done < "$RUNNER_TEMP/decision.env"

MAIN="$RUNNER_TEMP/rw-main"
git worktree add --detach "$MAIN" "$BASE"
ln -s "$PWD/node_modules" "$MAIN/node_modules"
for f in scripts/native-matrix/refusal-watch-hosted.mjs scripts/native-matrix/fixtures/steal-fixture.swift; do cp "$f" "$MAIN/$f"; done

# One engine's cells: built, approved and run from checkout $1 under a fresh home, labelled $2.
cells() {
  # A short name: the engine's socket under the home must fit sun_path's 103 characters.
  H=$(mktemp -d "$RUNNER_TEMP/cua-rw.XXXXXX")
  H=$(cd "$H" && pwd -P)
  (cd "$1" && HOME="$H" node bin/cua.mjs engine build --sign adhoc --json > "$RUNNER_TEMP/refusal-watch-build-$2.json")
  (cd "$1" && HOME="$H" node scripts/hosted-sittings.mjs approve) || { sh scripts/native-matrix/approve-diagnostics.sh "$H"; exit 2; }
  # A run that fails is judged as NO VERDICT below, with its problem.
  (cd "$1" && HOME="$H" node scripts/native-matrix/refusal-watch-hosted.mjs run --pass "$PASS" --engine "$2" --out "$OUT/$2") || true
}
cells "$MAIN" main
cells "$PWD" branch
node scripts/native-matrix/refusal-watch-hosted.mjs judge --pass "$PASS" --out "$OUT"
