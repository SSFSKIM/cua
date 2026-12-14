#!/bin/sh
# The nonbmp-keys gate (#420; ./nonbmp-keys-hosted.mjs): on a GitHub-hosted runner, main's engine timed alone first, then
# this checkout's, timed the same way and then its cells, then the two compared and the cells judged. Main's engine is
# built by main's own checkout (a worktree at BASE, the commit this fix branched from) and approved in a home of its own;
# the timing runs with this checkout's harness against it. The engines share one bundle id, so the second approval takes
# over the TCC rows: they run one after the other, never side by side.
#   sh scripts/native-matrix/nonbmp-keys-gate.sh
set -eu
BASE=dfca35328696cc562154ae03ed19af1d8452305e  # #420's base (main with #658)
OUT="$PWD/nonbmp-keys-out"
node scripts/hosted-sittings.mjs pin-decision --decision-env "$RUNNER_TEMP/decision.env"
while IFS= read -r line; do
  case "$line" in
    CUA_HOSTED_DECISION_FILE=*|CUA_HOSTED_DECISION_SHA=*) export "${line%%=*}=${line#*=}" ;;
    *) echo "nonbmp-keys: the decision pin holds a line it does not name" >&2; exit 1 ;;
  esac
done < "$RUNNER_TEMP/decision.env"

# The page's React input (React 18's UMD builds, served by the harness's loopback server).
npm install --no-save --no-audit --no-fund --prefix "$RUNNER_TEMP/react" react@18.3.1 react-dom@18.3.1 > /dev/null
export NONBMP_REACT="$RUNNER_TEMP/react/node_modules"

MAIN="$RUNNER_TEMP/nb-main"
git worktree add --detach "$MAIN" "$BASE"
ln -s "$PWD/node_modules" "$MAIN/node_modules"

# One engine built from checkout $1 and approved under a fresh home, whose path it prints.
engine() {
  # A short name: the engine's socket under the home must fit sun_path's 103 characters.
  H=$(mktemp -d "$RUNNER_TEMP/cua-nb.XXXXXX")
  H=$(cd "$H" && pwd -P)
  (cd "$1" && HOME="$H" node bin/cua.mjs engine build --sign adhoc --json > "$RUNNER_TEMP/nonbmp-keys-build-$2.json")
  (cd "$1" && HOME="$H" node scripts/hosted-sittings.mjs approve) >&2 || { sh scripts/native-matrix/approve-diagnostics.sh "$H" >&2; exit 2; }
  echo "$H"
}
HM=$(engine "$MAIN" main)
HOME="$HM" node scripts/native-matrix/nonbmp-keys-hosted.mjs timing --label main --out "$OUT/timing-main" || true
HB=$(engine "$PWD" branch)
HOME="$HB" node scripts/native-matrix/nonbmp-keys-hosted.mjs timing --label branch --out "$OUT/timing-branch" || true
HOME="$HB" node scripts/native-matrix/nonbmp-keys-hosted.mjs cells --out "$OUT/cells" || true
node scripts/native-matrix/nonbmp-keys-hosted.mjs judge --out "$OUT"
