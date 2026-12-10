#!/bin/sh
# #656 on GitHub's hosted macOS runner: a cua extension worker older than its manifest, through the product (probe.mjs
# beside this file says what is shown). Chrome for Testing 158.0.8127.36 (#626's pin); cua's real native host,
# registered by `cua chrome register` under the runner's HOME; a fresh profile; a scratch copy of this checkout's
# extension/ whose worker is stale-background.js (extension/background.js at a138e6408), loaded unpacked. The setup is
# #626's hosted-macos.sh (docs/evidence/2026-11-29-own-window-626), less its window-server tools.
#   sh docs/evidence/2026-12-10-orphan-window-656/hosted-macos.sh
# Public output: the runner's versions, the probe's checks and notes, and the host's log lines about windows.
set -u
if [ "$(uname -s)" != Darwin ] || [ "${RUNNER_ENVIRONMENT:-}" != github-hosted ]; then
  echo "hosted-656: refused: it registers a native host under the real HOME, so it runs only on a GitHub-hosted macOS runner" >&2
  exit 2
fi
HERE=$(cd "$(dirname "$0")" && pwd -P)
R=$(cd "$HERE/../../.." && pwd -P)
cd "$R" || exit 2
S=$(mktemp -d "${RUNNER_TEMP:-$HOME}/cua656.XXXXXX") && S=$(cd "$S" && pwd -P) || exit 2
case "$S" in */cua656.*) ;; *) echo "hosted-656: no scratch root" >&2; exit 2 ;; esac
ERR=$S/stderr
mkdir -p "$ERR"
export CUA_HOME=$S/h
UDD="$HOME/Library/Application Support/Google/Chrome"
EXTENSION_ID=jkejaaijdfpohkdhankllbekkhmnippb
V158=158.0.8127.36
say() { echo "hosted-656: $*"; }
withheld() { w_lines=$(wc -l < "$1" 2> /dev/null | tr -d ' '); [ "${w_lines:-0}" = 0 ] || say "$2: stderr withheld ($w_lines lines)"; }
cleanup() {
  pkill -KILL -f "$S/cft" 2> /dev/null
  case "$S" in */cua656.*) rm -rf "$S" ;; esac
}
trap cleanup EXIT

say "macOS $(sw_vers -productVersion) ($(sw_vers -buildVersion)) $(uname -m); node $(node -v)"
say "extension $(node -p 'require("./extension/manifest.json").version'), plugin $(node -p 'require("./.claude-plugin/plugin.json").version')"
mkdir -p "$UDD"
node bin/cua.mjs chrome register --json > "$S/register.json" 2> "$ERR/register" || { say "FAIL cua chrome register"; withheld "$ERR/register" register; exit 1; }
manifest="$UDD/NativeMessagingHosts/io.github.ssfskim.cua.json"
grep -q "chrome-extension://$EXTENSION_ID/" "$manifest" 2> /dev/null || { say "FAIL the native host manifest does not name cua's extension"; exit 1; }
mkdir -p "$HOME/Library/Application Support/Google/Chrome for Testing/NativeMessagingHosts"
cp "$manifest" "$HOME/Library/Application Support/Google/Chrome for Testing/NativeMessagingHosts/"
say "cua chrome register: done"
node scripts/native-matrix/fixtures/chrome-for-testing.mjs --pin "$R/docs/evidence/2026-11-29-own-window-626/pins/mac-arm64-$V158.json" --cache "$S/cft" > "$S/place.json" 2> "$ERR/place" || { say "FAIL Chrome for Testing $V158 was not placed"; withheld "$ERR/place" place; exit 1; }
BIN="$(node -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).appPath)' "$S/place.json")/Contents/MacOS/Google Chrome for Testing"
[ -x "$BIN" ] || { say "FAIL no Chrome for Testing executable"; exit 1; }
say "$("$BIN" --version 2> /dev/null)"
find "$UDD" -mindepth 1 -maxdepth 1 ! -name NativeMessagingHosts -exec rm -rf {} + 2> /dev/null

cp -R "$R/extension" "$S/ext"
cp "$HERE/stale-background.js" "$S/ext/background.js"
code=0
perl -e 'alarm shift; exec @ARGV' 600 node "$HERE/probe.mjs" --tree "$R" --ext "$S/ext" --fresh "$R/extension/background.js" --udd "$UDD" \
  --chrome "$BIN" --home "$CUA_HOME" --out "$S/rows.jsonl" 2> "$ERR/probe" || code=$?
say "probe exited $code"
withheld "$ERR/probe" probe
[ ! -s "$ERR/probe" ] || head -20 "$ERR/probe" | grep -E '^(Error|    at )' | head -8 | sed 's/^/hosted-656: probe stderr: /'
# the host's own account of windows (window ids only)
grep -hE "window|stale|extension refused|hello" "$CUA_HOME"/chrome/logs/*.log 2> /dev/null | sed -E 's/^[^ ]+ /hosted-656: host: /' | head -60
exit $code
