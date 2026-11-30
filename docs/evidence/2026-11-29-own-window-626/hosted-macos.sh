#!/bin/sh
# #626 on GitHub's hosted macOS runner: the window of cua's own, through the product (probe.mjs beside this file says
# what is shown and how). Chrome for Testing 158.0.8127.36 (#610's pin, pins/), placed by the run; cua's real native
# host, registered by `cua chrome register` under the runner's HOME; cua's extension from this checkout (0.4.0), loaded
# unpacked; a fresh profile. Chrome is started with its DevTools port, through which the person's windows are arranged
# and Chrome's own account is read; the product never uses it.
#   sh docs/evidence/2026-11-29-own-window-626/hosted-macos.sh [rounds per arrangement, default 40]
# The setup is #610's hosted-macos.sh (docs/evidence/2026-11-29-chrome158-background-cdp, branch 610-preflight), less
# its plans: `cua chrome register` under the real HOME (so it refuses to run anywhere but a throwaway GitHub-hosted
# macOS runner), the harness Chrome on the user-data directory register finds.
#
# Public output (the repository is public): the runner's versions and display, the probe's checks and tables, the
# host's log lines about windows and activation, and the probe's rows packed for pack-log.py (fixture data and
# timings only). Every command's stderr stays in the scratch root, which is removed at exit; the log gets only how many
# lines were withheld. The exit status is the probe's: 0 when every check held.
set -u
ROUNDS=${1:-40}
# `front` (probe branch only): front.mjs, where cua's window lands while another app is frontmost and while every
# Chrome window of the person's is minimized, instead of probe.mjs.
MODE=probe
[ "$ROUNDS" != front ] || { MODE=front; ROUNDS=0; }
# `corner` (probe branch only, ruling 1337): corner.mjs, the limits of a mostly off-screen window and its speed.
[ "$ROUNDS" != corner ] || { MODE=corner; ROUNDS=0; }
# `back` (probe branch only): back.mjs, whether a window opened with explicit bounds opens at the back and stays fast.
[ "$ROUNDS" != back ] || { MODE=back; ROUNDS=0; }
if [ "$(uname -s)" != Darwin ] || [ "${RUNNER_ENVIRONMENT:-}" != github-hosted ]; then
  echo "hosted-626: refused: it registers a native host under the real HOME, so it runs only on a GitHub-hosted macOS runner" >&2
  exit 2
fi
HERE=$(cd "$(dirname "$0")" && pwd -P)
R=$(cd "$HERE/../../.." && pwd -P)
cd "$R" || exit 2
S=$(mktemp -d "${RUNNER_TEMP:-$HOME}/cua626.XXXXXX") && S=$(cd "$S" && pwd -P) || exit 2
case "$S" in */cua626.*) ;; *) echo "hosted-626: no scratch root" >&2; exit 2 ;; esac
ERR=$S/stderr
mkdir -p "$ERR"
export CUA_HOME=$S/h
UDD="$HOME/Library/Application Support/Google/Chrome"
EXTENSION_ID=jkejaaijdfpohkdhankllbekkhmnippb
V158=158.0.8127.36
say() { echo "hosted-626: $*"; }
withheld() { w_lines=$(wc -l < "$1" 2> /dev/null | tr -d ' '); [ "${w_lines:-0}" = 0 ] || say "$2: stderr withheld ($w_lines lines)"; }

CHROME_PID=''
cleanup() {
  pkill -KILL -f "$S/mac-cover" 2> /dev/null
  pkill -KILL -x yes 2> /dev/null
  if [ -n "$CHROME_PID" ]; then kill "$CHROME_PID" 2> /dev/null; sleep 2; kill -9 "$CHROME_PID" 2> /dev/null; fi
  case "$S" in */cua626.*) rm -rf "$S" ;; esac
}
trap cleanup EXIT

say "macOS $(sw_vers -productVersion) ($(sw_vers -buildVersion)) $(uname -m), image ${ImageOS:-?} ${ImageVersion:-?}; $(sysctl -n hw.ncpu) cores; node $(node -v)"
system_profiler SPDisplaysDataType 2> /dev/null | grep -E 'Resolution|Display Type|Main Display' | sed 's/^ */hosted-626: display: /'
say "extension $(node -p 'require("./extension/manifest.json").version'), plugin $(node -p 'require("./.claude-plugin/plugin.json").version')"

mkdir -p "$UDD"
node bin/cua.mjs chrome register --json > "$S/register.json" 2> "$ERR/register" || { say "FAIL cua chrome register"; withheld "$ERR/register" register; exit 1; }
manifest="$UDD/NativeMessagingHosts/io.github.ssfskim.cua.json"
grep -q "chrome-extension://$EXTENSION_ID/" "$manifest" 2> /dev/null || { say "FAIL the native host manifest does not name cua's extension"; exit 1; }
mkdir -p "$HOME/Library/Application Support/Google/Chrome for Testing/NativeMessagingHosts"
cp "$manifest" "$HOME/Library/Application Support/Google/Chrome for Testing/NativeMessagingHosts/"
say "cua chrome register: done"

for t_name in mac-windows mac-cover; do
  swiftc -O -o "$S/$t_name" "$HERE/$t_name.swift" 2> "$ERR/swiftc-$t_name" || { say "FAIL swiftc $t_name.swift: $(head -5 "$ERR/swiftc-$t_name" | tr '\n' ' ' | cut -c1-600)"; exit 1; }
done
node scripts/native-matrix/fixtures/chrome-for-testing.mjs --pin "$HERE/pins/mac-arm64-$V158.json" --cache "$S/cft" > "$S/place.json" 2> "$ERR/place" || { say "FAIL Chrome for Testing $V158 was not placed"; withheld "$ERR/place" place; exit 1; }
BIN="$(node -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).appPath)' "$S/place.json")/Contents/MacOS/Google Chrome for Testing"
[ -x "$BIN" ] || { say "FAIL no Chrome for Testing executable"; exit 1; }

# a fresh profile (the native host manifest stays), so a second invocation in one job starts clean
find "$UDD" -mindepth 1 -maxdepth 1 ! -name NativeMessagingHosts -exec rm -rf {} + 2> /dev/null
rm -f "$CUA_HOME"/chrome/b/*.sock "$CUA_HOME"/chrome/b/*.json 2> /dev/null
"$BIN" --user-data-dir="$UDD" --profile-directory=Default --no-first-run --no-default-browser-check --use-mock-keychain \
  --disable-search-engine-choice-screen --remote-debugging-port=0 --remote-allow-origins='*' \
  --load-extension="$R/extension" about:blank > /dev/null 2> "$ERR/chrome" &
CHROME_PID=$!
sock='' n=0
while [ $n -lt 90 ]; do
  sock=$(ls "$CUA_HOME"/chrome/b/*.sock 2> /dev/null | head -1)
  [ -z "$sock" ] || [ ! -s "$UDD/DevToolsActivePort" ] || break
  sleep 1; n=$((n + 1))
done
[ -n "$sock" ] || { say "FAIL no host socket after 90 s"; withheld "$ERR/chrome" chrome; exit 1; }
say "host socket after ~${n}s; $("$BIN" --version 2> /dev/null)"

code=0
# the screenshots a run took, as JPEG through the log (the screen holds this job's fixture windows only)
pack_shots() {
  for shot in "$S"/shot-*.png; do
    [ -e "$shot" ] || continue
    sips -s format jpeg -s formatOptions 60 "$shot" --out "${shot%.png}.jpg" > /dev/null 2>&1 \
      && python3 -I "$HERE/pack-log.py" pack-file "${shot%.png}.jpg" "$(basename "${shot%.png}.jpg")" \
      || say "screenshot $(basename "$shot"): not converted"
  done
}
swiftc -O -o "$S/mac-screen" "$HERE/mac-screen.swift" 2> "$ERR/swiftc-screen" || { say "FAIL swiftc mac-screen.swift: $(head -5 "$ERR/swiftc-screen" | tr '\n' ' ' | cut -c1-600)"; exit 1; }
if true; then
  # the fixture app as an app bundle, so that `open` launches it as a person does and LaunchServices activates it
  APPB="$S/cua626fixture.app"
  mkdir -p "$APPB/Contents/MacOS"
  swiftc -O -o "$APPB/Contents/MacOS/cua626fixture" "$HERE/mac-app.swift" 2> "$ERR/swiftc-app" || { say "FAIL swiftc mac-app.swift: $(head -5 "$ERR/swiftc-app" | tr '\n' ' ' | cut -c1-600)"; exit 1; }
  cat > "$APPB/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>cua626fixture</string>
<key>CFBundleIdentifier</key><string>io.github.ssfskim.cua626fixture</string>
<key>CFBundleName</key><string>cua626fixture</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>NSPrincipalClass</key><string>NSApplication</string>
</dict></plist>
PLIST
  if [ "$MODE" = corner ]; then
    perl -e 'alarm shift; exec @ARGV' 900 node "$HERE/corner.mjs" --tree "$R" --socket "$sock" --udd "$UDD" --chrome "$BIN" \
      --winlist-bin "$S/mac-windows" --screen-bin "$S/mac-screen" --app "$APPB" --out "$S/rows.jsonl" --shots "$S/shot" 2> "$ERR/probe" || code=$?
    pack_shots
  elif [ "$MODE" = back ]; then
    perl -e 'alarm shift; exec @ARGV' 2400 node "$HERE/back.mjs" --tree "$R" --socket "$sock" --udd "$UDD" --chrome "$BIN" \
      --winlist-bin "$S/mac-windows" --screen-bin "$S/mac-screen" --app "$APPB" --out "$S/rows.jsonl" --shots "$S/shot" 2> "$ERR/probe" || code=$?
    pack_shots
  elif [ "$MODE" = front ]; then
    perl -e 'alarm shift; exec @ARGV' 600 node "$HERE/front.mjs" --tree "$R" --socket "$sock" --udd "$UDD" --chrome "$BIN" \
      --winlist-bin "$S/mac-windows" --app "$APPB" --out "$S/rows.jsonl" 2> "$ERR/probe" || code=$?
  else
    # the whole proof, the person working in another app (ruling 1340's panel)
    perl -e 'alarm shift; exec @ARGV' 1800 node "$HERE/probe.mjs" --tree "$R" --socket "$sock" --udd "$UDD" --chrome "$BIN" \
      --winlist-bin "$S/mac-windows" --cover-bin "$S/mac-cover" --out "$S/rows.jsonl" --rounds "$ROUNDS" --burn 1 \
      --app "$APPB" --screen-bin "$S/mac-screen" --shots "$S/shot" 2> "$ERR/probe" || code=$?
    pack_shots
  fi
  [ ! -s "$S/rows.jsonl.app.txt" ] || sed 's/^/hosted-626: fixture app: /' "$S/rows.jsonl.app.txt" | head -40
fi
say "probe exited $code"
withheld "$ERR/probe" probe
[ ! -s "$ERR/probe" ] || head -20 "$ERR/probe" | grep -E '^(Error|    at )' | head -8 | sed 's/^/hosted-626: probe stderr: /'
# the host's own account of windows and activation (tab and window ids only)
grep -hE "window|tabs\.activate|extension refused" "$CUA_HOME"/chrome/logs/*.log 2> /dev/null | sed -E 's/^[^ ]+ /hosted-626: host: /' | head -60
python3 -I "$HERE/pack-log.py" pack "$S/rows.jsonl" own-window-626 2> "$ERR/pack"
withheld "$ERR/pack" pack
exit $code
