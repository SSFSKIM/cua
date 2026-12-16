#!/bin/sh
# The recreated-label gates (#521; ./recreated-label-hosted.mjs, ./recreated-label-web-hosted.mjs): on a GitHub-hosted
# runner, main's engine first and then this checkout's, each built and approved in a disposable home of its own, then the
# two compared. Main's engine is built by main's own checkout (a worktree at BASE, the commit #521 branched from), and its
# cells run there with this checkout's harness and fixture copied in, so nothing of this branch reaches main's engine.
# The engines share one bundle id, so the second approval takes over the TCC rows: they run one after the other.
#   sh scripts/native-matrix/recreated-label-gate.sh appkit|web
set -eu
PASS="$1"
case "$PASS" in
  appkit) HARNESS=scripts/native-matrix/recreated-label-hosted.mjs; OUT="$PWD/recreated-label-out" ;;
  web) HARNESS=scripts/native-matrix/recreated-label-web-hosted.mjs; OUT="$PWD/recreated-label-web-out" ;;
  *) echo "recreated-label: appkit or web" >&2; exit 2 ;;
esac
BASE=1dbcf4eeeec7d93a54bca6a31ee581490949c148
node scripts/hosted-sittings.mjs pin-decision --decision-env "$RUNNER_TEMP/decision.env"
while IFS= read -r line; do
  case "$line" in
    CUA_HOSTED_DECISION_FILE=*|CUA_HOSTED_DECISION_SHA=*) export "${line%%=*}=${line#*=}" ;;
    *) echo "recreated-label: the decision pin holds a line it does not name" >&2; exit 1 ;;
  esac
done < "$RUNNER_TEMP/decision.env"

MAIN="$RUNNER_TEMP/rl-main"
git worktree add --detach "$MAIN" "$BASE"
ln -s "$PWD/node_modules" "$MAIN/node_modules"
for f in scripts/native-matrix/recreated-label-hosted.mjs scripts/native-matrix/recreated-label-web-hosted.mjs \
  scripts/native-matrix/fixtures/recreate-fixture.swift; do cp "$f" "$MAIN/$f"; done

# One engine's cells: built, approved and run from checkout $1 under a fresh home, labelled $2.
cells() {
  # A short name: the engine's socket under the home must fit sun_path's 103 characters.
  H=$(mktemp -d "$RUNNER_TEMP/cua-rl.XXXXXX")
  H=$(cd "$H" && pwd -P)
  (cd "$1" && HOME="$H" node bin/cua.mjs engine build --sign adhoc --json > "$RUNNER_TEMP/recreated-label-build-$2.json")
  (cd "$1" && HOME="$H" node scripts/hosted-sittings.mjs approve) || { sh scripts/native-matrix/approve-diagnostics.sh "$H"; exit 2; }
  # A run that fails is judged as NO VERDICT below, with its problem.
  (cd "$1" && HOME="$H" node "$HARNESS" run --engine "$2" --out "$OUT/$2") || true
}
cells "$MAIN" main
cells "$PWD" branch
node "$HARNESS" judge --out "$OUT"
