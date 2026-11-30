#!/bin/sh
# #610 on GitHub's hosted macOS runner, the lane #606's stalls were seen on: measure.mjs's two cells that need no
# window arrangement (the first window's own tab, and a tab the host created there, which is the product's default
# tab), on Chrome for Testing builds pinned in pins/, each pass on a fresh profile.
#   sh docs/evidence/2026-11-29-chrome158-background-cdp/hosted-macos.sh v157|v158|v158n|m157|m158|m158n|ab157|ab158|arr157|arr158|cap|fr1|fr2
# One Chrome build per runner (v157: 157.0.8103.78, v158: 158.0.8127.36, v158n: 158.0.8127.88). The first form of this
# script ran both builds on one runner, and whichever build ran second never finished its first navigation to the
# fixture (run 46235405800: 5 of 5 and 6 of 6 passes by that rule, in either order). A plan runs, on its build:
#     the service's setup with all phases; nothing sent after attach (what Chrome itself makes of the tabs); the
#     service's setup again, shorter (a drift of the runner); one and two CPU burners per core; the frame-timing
#     feature whose default changed between 157 and 158 set the other way (UseDisplayRefreshRateForTimer,
#     components/viz/common/features.cc); #606's anti-throttling launch flags, and --disable-renderer-backgrounding
#     alone, idle and under two burners per core.
# v158 also runs the other build twice, as it is and with --use-mock-keychain: whether the second build's stall is
# the first build's Keychain item. The loaded passes come last and every pass is cut at a cap, its rows so far kept:
# run 46235405800's loaded job was still in its first passes after 50 minutes, and a pass prints only when it ends.
# The setup is scripts/repl-parity/hosted/hosted.sh's, less what the measurement does not need: `cua chrome register`
# under the real HOME (so it refuses to run anywhere but a throwaway GitHub-hosted macOS runner), the harness Chrome on
# the user-data directory register finds, cua's extension loaded unpacked. No `cua install`, no sshd, no repl-parity.
#
# Public output (the repository is public): the runner's versions and display, each pass's tables (summarize.py) and
# its rows packed for pack-log.py (fixture data and timings only). Every command's stderr stays in the scratch root,
# which is removed at exit; the log gets only how many lines were withheld. The exit status says whether every pass
# ran, never whether a stall was found.
set -u
PLAN=${1:-}
case "$PLAN" in v157|v158|v158n|m157|m158|m158n|ab157|ab158|arr157|arr158|cap|fr1|fr2) ;; *) echo "usage: sh hosted-macos.sh v157|v158|v158n|m157|m158|m158n|ab157|ab158|arr157|arr158|cap|fr1|fr2" >&2; exit 2 ;; esac
if [ "$(uname -s)" != Darwin ] || [ "${RUNNER_ENVIRONMENT:-}" != github-hosted ]; then
  echo "hosted-610: refused: it registers a native host under the real HOME, so it runs only on a GitHub-hosted macOS runner" >&2
  exit 2
fi
HERE=$(cd "$(dirname "$0")" && pwd -P)
R=$(cd "$HERE/../../.." && pwd -P)
cd "$R" || exit 2
S=$(mktemp -d "${RUNNER_TEMP:-$HOME}/cua610.XXXXXX") && S=$(cd "$S" && pwd -P) || exit 2
case "$S" in */cua610.*) ;; *) echo "hosted-610: no scratch root" >&2; exit 2 ;; esac
ERR=$S/stderr
mkdir -p "$ERR"
export CUA_HOME=$S/h
UDD="$HOME/Library/Application Support/Google/Chrome"
EXTENSION_ID=jkejaaijdfpohkdhankllbekkhmnippb
START=$(date +%s)
# No pass starts once this much of the gate's time is spent.
BUDGET=${HOSTED_610_BUDGET:-3300}
say() { echo "hosted-610: $*"; }
withheld() { w_lines=$(wc -l < "$1" 2> /dev/null | tr -d ' '); [ "${w_lines:-0}" = 0 ] || say "$2: stderr withheld ($w_lines lines)"; }

CHROME_PID='' BURNERS=''
stop_burners() { [ -z "$BURNERS" ] || kill $BURNERS 2> /dev/null; BURNERS=''; }
stop_chrome() {
  [ -n "$CHROME_PID" ] || return 0
  kill "$CHROME_PID" 2> /dev/null
  s_n=0; while kill -0 "$CHROME_PID" 2> /dev/null && [ $s_n -lt 50 ]; do sleep 0.2; s_n=$((s_n + 1)); done
  kill -9 "$CHROME_PID" 2> /dev/null
  CHROME_PID=''
  sleep 1
}
cleanup() {
  stop_burners
  [ -z "${POLICY_TOUCHED:-}" ] || policy_clear 2> /dev/null
  pkill -KILL -f "$S/mac-cover" 2> /dev/null
  stop_chrome
  case "$S" in */cua610.*) rm -rf "$S" ;; esac
}
trap cleanup EXIT

say "macOS $(sw_vers -productVersion) ($(sw_vers -buildVersion)) $(uname -m), image ${ImageOS:-?} ${ImageVersion:-?}; $(sysctl -n hw.ncpu) cores; node $(node -v); python $(python3 -V 2>&1 | awk '{print $2}'); plan $PLAN"
system_profiler SPDisplaysDataType 2> /dev/null | grep -v '^ *$' | head -30 | sed 's/^/hosted-610: display: /'
pmset -g 2> /dev/null | grep -E 'displaysleep|^ sleep|powernap|lowpowermode' | sed 's/^ */hosted-610: pmset: /'

mkdir -p "$UDD"
node bin/cua.mjs chrome register --json > "$S/register.json" 2> "$ERR/register" || {
  # cua's own outcome and reason code, never its message
  say "FAIL cua chrome register: $(node -e 'try { const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); process.stdout.write(`ok ${r.ok} code ${String(r.code ?? r.error?.code ?? "none").replace(/[^\w.-]/g, "")}`); } catch { process.stdout.write("no JSON"); }' "$S/register.json")"
  withheld "$ERR/register" register; exit 1; }
manifest="$UDD/NativeMessagingHosts/io.github.ssfskim.cua.json"
grep -q "chrome-extension://$EXTENSION_ID/" "$manifest" 2> /dev/null || { say "FAIL the native host manifest does not name cua's extension"; exit 1; }
# Also in Chrome for Testing's own default data directory, as hosted.sh places it.
mkdir -p "$HOME/Library/Application Support/Google/Chrome for Testing/NativeMessagingHosts"
cp "$manifest" "$HOME/Library/Application Support/Google/Chrome for Testing/NativeMessagingHosts/"
say "cua chrome register: done"

# place <version> -> the placed build's executable on stdout
place() {
  node scripts/native-matrix/fixtures/chrome-for-testing.mjs --pin "$HERE/pins/mac-arm64-$1.json" --cache "$S/cft" > "$S/place-$1.json" 2> "$ERR/place-$1" || return 1
  p_app=$(node -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).appPath)' "$S/place-$1.json") || return 1
  printf '%s' "$p_app/Contents/MacOS/Google Chrome for Testing"
}

failed=0 ran=0
# pass <label> <version> <chrome flags, or -> <burners per core> <measure.mjs options...>
pass() {
  p_label=$1 p_version=$2 p_flags=$3 p_burn=$4; shift 4
  p_elapsed=$(( $(date +%s) - START ))
  if [ "$p_elapsed" -gt "$BUDGET" ]; then say "SKIP $p_label (${p_elapsed}s of the gate's time spent)"; return 0; fi
  [ "$p_flags" != - ] || p_flags=''
  bin=$(place "$p_version") && [ -x "$bin" ] || { say "FAIL $p_label: Chrome for Testing $p_version was not placed"; withheld "$ERR/place-$p_version" place; failed=$((failed + 1)); return 1; }
  # a fresh profile for every pass; the native host manifest stays
  find "$UDD" -mindepth 1 -maxdepth 1 ! -name NativeMessagingHosts -exec rm -rf {} + 2> /dev/null
  rm -f "$CUA_HOME"/chrome/b/*.sock "$CUA_HOME"/chrome/b/*.json 2> /dev/null
  # $p_flags is unquoted on purpose: split into its flags.
  "$bin" --user-data-dir="$UDD" --profile-directory=Default --no-first-run --no-default-browser-check \
    --disable-search-engine-choice-screen $p_flags --load-extension="${EXT:-$R/extension}" about:blank > /dev/null 2> "$ERR/chrome-$p_label" &
  CHROME_PID=$!
  p_sock='' p_n=0
  while [ $p_n -lt 90 ]; do
    p_sock=$(ls "$CUA_HOME"/chrome/b/*.sock 2> /dev/null | head -1)
    [ -z "$p_sock" ] || break
    sleep 1; p_n=$((p_n + 1))
  done
  if [ -z "$p_sock" ]; then
    say "FAIL $p_label: no host socket after 90 s"; withheld "$ERR/chrome-$p_label" chrome
    stop_chrome; failed=$((failed + 1)); return 1
  fi
  if [ "$p_burn" -gt 0 ]; then
    p_i=0 p_total=$(( $(sysctl -n hw.ncpu) * p_burn ))
    while [ $p_i -lt $p_total ]; do yes > /dev/null & BURNERS="$BURNERS $!"; p_i=$((p_i + 1)); done
  fi
  # The measurement is cut after $CAP seconds (perl's alarm: macOS has no timeout), so a pass whose commands stall
  # still leaves the rows it wrote, and the gate's time is not spent on one pass. A cut pass exits 142.
  p_code=0
  perl -e 'alarm shift; exec @ARGV' "$CAP" node "$HERE/measure.mjs" --tree "$R" --socket "$p_sock" --chrome "$bin" --udd "$UDD" \
    --chrome-pid "$(ps -o pgid= -p $$ | tr -d ' ')" --out "$S/$p_label.jsonl" --label "$p_label" --windows "${WIN:-none}" "$@" 2> "$ERR/measure-$p_label" || p_code=$?
  stop_burners
  say "pass $p_label: $("$bin" --version 2> /dev/null), flags '${p_flags:-none}', burners per core $p_burn, host socket after ~${p_n}s, measure exited $p_code (cap ${CAP}s), $(wc -l < "$S/$p_label.jsonl" 2> /dev/null | tr -d ' ') rows, load $(sysctl -n vm.loadavg)"
  withheld "$ERR/measure-$p_label" measure
  python3 -I "$HERE/summarize.py" "$S/$p_label.jsonl" --states --slow 250 2> "$ERR/summarize-$p_label"
  withheld "$ERR/summarize-$p_label" summarize
  python3 -I "$HERE/pack-log.py" pack "$S/$p_label.jsonl" "$p_label" 2> "$ERR/pack-$p_label"
  withheld "$ERR/pack-$p_label" pack
  # the screenshots a pass took (measure.mjs --shot), as JPEG through the log
  for p_shot in "$S/$p_label"-*.png; do
    [ -e "$p_shot" ] || continue
    sips -s format jpeg -s formatOptions 55 "$p_shot" --out "${p_shot%.png}.jpg" > /dev/null 2> "$ERR/sips-$p_label" \
      && python3 -I "$HERE/pack-log.py" pack-file "${p_shot%.png}.jpg" "$(basename "${p_shot%.png}.jpg")" \
      || say "screenshot $(basename "$p_shot"): not converted ($(head -2 "$ERR/sips-$p_label" | tr '\n' ' ' | cut -c1-200))"
  done
  # a pass cut at its cap cannot stop the cover it started
  pkill -KILL -f "$S/mac-cover" 2> /dev/null
  stop_chrome
  ran=$((ran + 1))
  [ "$p_code" = 0 ] || failed=$((failed + 1))
}

V157=157.0.8103.78 V158=158.0.8127.36 V158N=158.0.8127.88
FULL='--setup product --rounds 60 --quiet 20 --hunt 1 --dwell 120 --frame-rounds 30 --fixes 1'
SHORT='--setup product --rounds 40 --quiet 10 --frame-rounds 20'
BARE='--setup bare --rounds 30 --quiet 10 --frame-rounds 3'
ANTI='--disable-renderer-backgrounding --disable-backgrounding-occluded-windows --disable-background-timer-throttling'
NORB=--disable-renderer-backgrounding
LOADED='--setup product --rounds 25 --quiet 0 --frame-rounds 8'
# $FULL, $SHORT, $BARE and $LOADED are unquoted on purpose: each is a fixed list of options.
# idle <label prefix> <version> <the frame-timing feature set the other way>: the passes on an idle runner
idle() {
  b_p=$1 b_v=$2 b_timer=$3
  CAP=1200 pass "$b_p-a" "$b_v" - 0 $FULL
  CAP=420 pass "$b_p-bare" "$b_v" - 0 $BARE
  CAP=300 pass "$b_p-b" "$b_v" - 0 $SHORT
  CAP=300 pass "$b_p-timer" "$b_v" "$b_timer" 0 $SHORT --hunt 1
  CAP=300 pass "$b_p-norb" "$b_v" "$NORB" 0 $SHORT
  CAP=300 pass "$b_p-anti" "$b_v" "$ANTI" 0 $SHORT
  CAP=300 pass "$b_p-c" "$b_v" - 0 $SHORT
}
# loaded <label prefix> <version> <the feature the other way>: under CPU burners, last: a loaded pass can stall throughout
loaded() {
  b_p=$1 b_v=$2 b_timer=$3
  CAP=420 pass "$b_p-cpu1" "$b_v" - 1 $LOADED
  CAP=420 pass "$b_p-cpu2" "$b_v" - 2 $LOADED
  CAP=420 pass "$b_p-norb-cpu2" "$b_v" "$NORB" 2 $LOADED
  CAP=420 pass "$b_p-timer-cpu2" "$b_v" "$b_timer" 2 $LOADED
}
# more <label prefix> <version>: what run 46240028745 left open. A tab's first seconds (the churn), idle and under
# burners, with and without renderer backgrounding; and the remedies tried while the burners run, where that run
# tried them only on an idle runner.
CHURN='--setup product --rounds 5 --quiet 0'
more() {
  b_p=$1 b_v=$2
  CAP=420 pass "$b_p-churn" "$b_v" - 0 $CHURN --churn 40
  CAP=600 pass "$b_p-fixes-cpu2" "$b_v" - 2 $CHURN --fixes 1
  CAP=420 pass "$b_p-churn-cpu1" "$b_v" - 1 $CHURN --churn 30
  CAP=420 pass "$b_p-churn-cpu2" "$b_v" - 2 $CHURN --churn 30
  CAP=420 pass "$b_p-norb-churn-cpu2" "$b_v" "$NORB" 2 $CHURN --churn 30
  CAP=600 pass "$b_p-fixes-cpu1" "$b_v" - 1 $CHURN --fixes 1
}
# settle: waits until the runner's own start is over (its one-minute load under 4), at most 6 minutes. Run
# 46242949467 put burners on in a job's third minute and its passes stood still; run 46240028745's loaded passes came
# a quarter of an hour in and ran.
settle() {
  s_n=0
  while [ $s_n -lt 72 ]; do
    s_load=$(sysctl -n vm.loadavg | awk '{print $2}')
    [ "$(printf '%s' "$s_load" | awk '{print ($1 < 4) ? 1 : 0}')" = 1 ] && break
    sleep 5; s_n=$((s_n + 1))
  done
  say "settled after $((s_n * 5))s: load $(sysctl -n vm.loadavg)"
}
# ab <first version> <its label> <second version> <its label>: the two builds in turn on one runner, so that a
# runner's own speed and load are not read as a difference of versions. Every pass with --use-mock-keychain (see the
# header: without it the second build waits on the first's Keychain item), one burner per core, and a second window
# (cell win2). Then each build's remedies under the same load.
AB='--setup product --rounds 40 --quiet 0 --frame-rounds 6 --churn 10'
ab() {
  settle
  for ab_i in 1 2 3; do
    CAP=300 WIN=second pass "ab$ab_i-$2" "$1" --use-mock-keychain 1 $AB
    CAP=300 WIN=second pass "ab$ab_i-$4" "$3" --use-mock-keychain 1 $AB
  done
  CAP=480 pass "abfix-$2" "$1" --use-mock-keychain 1 --setup product --rounds 3 --quiet 0 --fixes 1
  CAP=480 pass "abfix-$4" "$3" --use-mock-keychain 1 --setup product --rounds 3 --quiet 0 --fixes 1
}
# arr <first version> <its label> <second version> <its label>: ruling 1302's follow-up. A window of cua's own, the tab
# being driven its active tab (cell win2), in four arrangements: as the second window's opening leaves it (none),
# fully covered by another application's window (covered), fully covered by the Chrome window in use
# (covered-chrome), and minimized. The builds in turn on one runner under one burner per core. Windows are arranged
# through Chrome's DevTools port and a small window of this job's own, and read back from the window server
# (mac-windows.swift, mac-cover.swift, measure.mjs --arrange): no Apple event and no Accessibility permission is
# asked of the runner. First, idle and with nothing sent after attach, each arrangement once on 158: there the page's
# own visibilityState says what Chrome makes of it, and an arrangement that does not hold stops the plan.
DBG='--use-mock-keychain --remote-debugging-port=0 --remote-allow-origins=*'
ARR='--setup product --rounds 60 --quiet 0 --frame-rounds 6 --no-press 1 --press-test 1'
tools() {
  for t_name in mac-windows mac-cover; do
    swiftc -O -o "$S/$t_name" "$HERE/$t_name.swift" 2> "$ERR/swiftc-$t_name" || {
      say "FAIL swiftc $t_name.swift: $(head -5 "$ERR/swiftc-$t_name" | tr '\n' ' ' | cut -c1-600)"; return 1; }
  done
  "$S/mac-windows" > "$S/windows.json" 2> "$ERR/mac-windows" || { say "FAIL mac-windows: exit $?: $(head -3 "$ERR/mac-windows" | tr '\n' ' ' | cut -c1-400)"; return 1; }
  say "window tools built; the window server lists $(python3 -I -c 'import json,sys; print(len(json.load(open(sys.argv[1]))))' "$S/windows.json") window(s) on screen; $(swiftc --version 2>&1 | head -1)"
}
arr() {
  tools || { say "the window tools are not available; stopping"; failed=$((failed + 1)); return 1; }
  set -- "$@" --winlist-bin "$S/mac-windows" --cover-bin "$S/mac-cover"
  for arr_a in none covered covered-chrome minimized; do
    CAP=180 WIN=second pass "see-$arr_a" "$V158" "$DBG" 0 --setup bare --rounds 2 --quiet 0 --no-press 1 --press-test 1 --arrange "$arr_a" "$5" "$6" "$7" "$8"
  done
  [ "$failed" = 0 ] || { say "an arrangement did not hold, or a pass did not run, with the runner idle; stopping before the measurement"; return 1; }
  settle
  for arr_a in none covered covered-chrome minimized; do
    CAP=330 WIN=second pass "arr-$arr_a-$2" "$1" "$DBG" 1 $ARR --arrange "$arr_a" "$5" "$6" "$7" "$8"
    CAP=330 WIN=second pass "arr-$arr_a-$4" "$3" "$DBG" 1 $ARR --arrange "$arr_a" "$5" "$6" "$7" "$8"
  done
}
# cap: ruling 1304. Whether Chrome lets cua's extension start a tab capture at all the way the product would have
# to ask: from the extension's service worker, with no click of the person's, on a tab the host created, on the
# active tab of a window of cua's own, and on the tab in front; then again after chrome.action.openPopup(). The
# extension is a run-owned build (capture-ext.mjs) under a key made in this job. Both builds on one runner, idle.
cap() {
  node "$HERE/capture-ext.mjs" "$R" "$S/ext-capture" > "$S/ext-capture.json" 2> "$ERR/capture-ext" || {
    say "FAIL capture-ext: $(head -3 "$ERR/capture-ext" | tr '\n' ' ' | cut -c1-400)"; failed=$((failed + 1)); return 1; }
  cap_id=$(node -p 'require(process.argv[1]).id' "$S/ext-capture.json")
  python3 -I "$HERE/allow-origin.py" "$cap_id" "$UDD/NativeMessagingHosts/io.github.ssfskim.cua.json" \
    "$HOME/Library/Application Support/Google/Chrome for Testing/NativeMessagingHosts/io.github.ssfskim.cua.json" 2> "$ERR/allow-origin" || {
    say "FAIL allow-origin: $(head -3 "$ERR/allow-origin" | tr '\n' ' ' | cut -c1-400)"; failed=$((failed + 1)); return 1; }
  say "run-owned capture build $cap_id: cua's extension plus the tabCapture and offscreen permissions, under a key made in this job"
  cap_try='--setup product --rounds 3 --quiet 0 --no-press 1 --capture inactive,win2,active --capture-popup 1'
  CAP=240 WIN=second EXT="$S/ext-capture" pass cap-try-v158 "$V158" "$DBG" 0 $cap_try --shot "$S/cap-try-v158"
  CAP=240 WIN=second EXT="$S/ext-capture" pass cap-try-v157 "$V157" "$DBG" 0 $cap_try --shot "$S/cap-try-v157"
}
# --- ruling 1314: the feature-request draft's reproduction, the loading voter, and the two force-foreground policies.
# All on one runner, under one burner per core, every Chrome with --use-mock-keychain and a DevTools port.
burn() { u_i=0 u_total=$(( $(sysctl -n hw.ncpu) * $1 )); while [ $u_i -lt $u_total ]; do yes > /dev/null & BURNERS="$BURNERS $!"; u_i=$((u_i + 1)); done; }
# rpass <label> <version> <chrome flags, or -> <burners per core>: the reduced reproduction (repro-ext/: the two files
# the draft prints) loaded alone into the build, with https://example.org/ in front. repro-run.mjs calls the
# extension's run() as a click on its button does, and reads which renderer each of its two tabs runs in.
rpass() {
  r_label=$1 r_version=$2 r_flags=$3 r_burn=$4
  r_elapsed=$(( $(date +%s) - START ))
  if [ "$r_elapsed" -gt "$BUDGET" ]; then say "SKIP $r_label (${r_elapsed}s of the gate's time spent)"; return 0; fi
  [ "$r_flags" != - ] || r_flags=''
  bin=$(place "$r_version") && [ -x "$bin" ] || { say "FAIL $r_label: Chrome for Testing $r_version was not placed"; withheld "$ERR/place-$r_version" place; failed=$((failed + 1)); return 1; }
  find "$UDD" -mindepth 1 -maxdepth 1 ! -name NativeMessagingHosts -exec rm -rf {} + 2> /dev/null
  # $DBG and $r_flags are unquoted on purpose: split into their flags.
  "$bin" --user-data-dir="$UDD" --profile-directory=Default --no-first-run --no-default-browser-check \
    --disable-search-engine-choice-screen $DBG $r_flags --load-extension="$HERE/repro-ext" https://example.org/ > /dev/null 2> "$ERR/chrome-$r_label" &
  CHROME_PID=$!
  r_n=0
  while [ ! -s "$UDD/DevToolsActivePort" ] && [ $r_n -lt 60 ]; do sleep 1; r_n=$((r_n + 1)); done
  if [ ! -s "$UDD/DevToolsActivePort" ]; then
    say "FAIL $r_label: no DevTools port after 60 s"; withheld "$ERR/chrome-$r_label" chrome
    stop_chrome; failed=$((failed + 1)); return 1
  fi
  sleep 5
  [ "$r_burn" -gt 0 ] && burn "$r_burn"
  r_code=0
  perl -e 'alarm shift; exec @ARGV' "$CAP" node "$HERE/repro-run.mjs" --udd "$UDD" --pgid "$(ps -o pgid= -p $$ | tr -d ' ')" \
    --front https://example.org/ --out "$S/$r_label.jsonl" --label "$r_label" > "$S/$r_label.line" 2> "$ERR/repro-$r_label" || r_code=$?
  stop_burners
  say "repro $r_label: $("$bin" --version 2> /dev/null), flags '${r_flags:-none}', burners per core $r_burn, exited $r_code (cap ${CAP}s): $(head -c 900 "$S/$r_label.line" 2> /dev/null | tr '\n' ' ')"
  withheld "$ERR/repro-$r_label" repro
  [ -s "$S/$r_label.jsonl" ] && python3 -I "$HERE/pack-log.py" pack "$S/$r_label.jsonl" "$r_label" 2> "$ERR/pack-$r_label"
  stop_chrome
  ran=$((ran + 1))
  [ "$r_code" = 0 ] || failed=$((failed + 1))
}
repros() {
  CAP=180 rpass repro-v158 "$V158" - 1
  CAP=180 rpass repro-v158-noconfig "$V158" --disable-field-trial-config 1
  CAP=180 rpass repro-v158-v1 "$V158" --enable-features=PMLoadingPageVoter 1
  CAP=180 rpass repro-v158-norb "$V158" --disable-renderer-backgrounding 1
}
# voters: the harness's cells plus a tab whose load never ends (cell hang) and a second plain one (cell other), with
# the field-trial testing config a Chrome for Testing applies by itself, without it, and with the loading voter's
# first form; each pass ends by telling the cells' renderers apart and reading their standing (--map-cells).
FR='--setup product --rounds 30 --quiet 0 --churn 8 --extra hang,other --map-cells 1'
voters() {
  CAP=300 pass fr-v158 "$V158" "$DBG" 1 $FR
  CAP=300 pass fr-v158-noconfig "$V158" "$DBG --disable-field-trial-config" 1 $FR
  CAP=300 pass fr-v158-v1 "$V158" "$DBG --enable-features=PMLoadingPageVoter" 1 $FR
  CAP=300 pass fr-v157-noconfig "$V157" "$DBG --disable-field-trial-config" 1 $FR
  CAP=300 pass fr-v157 "$V157" "$DBG" 1 $FR
}
# policies: ForceForegroundPriorityForUrls (for cell inactive's site only: cell other is the tab it leaves out) and
# ForceForegroundPriorityForAllTabs, each set the two ways a Mac has: a plain `defaults write` by the user, and the
# same key in /Library/Managed Preferences, which needs an administrator (here the runner's `sudo -n`). The domain is
# the one a Chrome for Testing reads, com.google.ChromeForTesting; a branded Chrome reads com.google.Chrome
# (chrome/browser/policy/chrome_browser_policy_connector.cc). policy-probe says what macOS tells Chrome of each key,
# and each pass ends by reading chrome://policy (--policy-read). Last, the feature the all-tabs policy shares its
# switch with, by launch flag.
POLICY_DOMAIN=com.google.ChromeForTesting
MANAGED="/Library/Managed Preferences/$POLICY_DOMAIN"
POL='--setup product --rounds 30 --quiet 0 --extra other --map-cells 1 --policy-read 1'
policy_report() {
  [ -x "$S/policy-probe" ] || return 0
  "$S/policy-probe" "$POLICY_DOMAIN" ForceForegroundPriorityForUrls ForceForegroundPriorityForAllTabs 2> "$ERR/probe-$1" | sed "s/^/hosted-610: policy $1: macOS says /"
}
policy_clear() {
  defaults delete "$POLICY_DOMAIN" > /dev/null 2>&1
  sudo -n rm -f "$MANAGED.plist" 2> /dev/null
  sudo -n killall cfprefsd 2> /dev/null
  killall cfprefsd 2> /dev/null
  sleep 1
}
policy_user() {
  defaults write "$POLICY_DOMAIN" "$@" 2> "$ERR/defaults-user" || { say "FAIL defaults write as the user"; withheld "$ERR/defaults-user" defaults; return 1; }
  sleep 1
  killall cfprefsd 2> /dev/null
  sleep 1
}
policy_managed() {
  sudo -n mkdir -p "/Library/Managed Preferences" 2> "$ERR/managed" && sudo -n defaults write "$MANAGED" "$@" 2>> "$ERR/managed" \
    && sudo -n chmod 644 "$MANAGED.plist" 2>> "$ERR/managed" || { say "FAIL managed preferences: sudo -n was refused or the write failed"; withheld "$ERR/managed" managed; return 1; }
  sleep 1
  sudo -n killall cfprefsd 2> /dev/null
  killall cfprefsd 2> /dev/null
  sleep 1
}
policies() {
  POLICY_TOUCHED=1
  swiftc -O -o "$S/policy-probe" "$HERE/policy-probe.swift" 2> "$ERR/swiftc-policy-probe" || say "policy-probe was not built: $(head -3 "$ERR/swiftc-policy-probe" | tr '\n' ' ' | cut -c1-300)"
  say "policy domain $POLICY_DOMAIN; this runner's enrollment: $(profiles status -type enrollment 2>&1 | tr '\n' ';' | cut -c1-200)"
  policy_clear
  policy_report none
  CAP=240 pass pol-none "$V158" "$DBG" 1 $POL
  policy_user ForceForegroundPriorityForUrls -array inactive.localhost && { policy_report urls-user; CAP=240 pass pol-urls-user "$V158" "$DBG" 1 $POL; }
  policy_clear
  policy_user ForceForegroundPriorityForAllTabs -bool true && { policy_report all-user; CAP=240 pass pol-all-user "$V158" "$DBG" 1 $POL; }
  policy_clear
  policy_managed ForceForegroundPriorityForUrls -array inactive.localhost && { policy_report urls-managed; CAP=240 pass pol-urls-managed "$V158" "$DBG" 1 $POL; }
  policy_clear
  policy_managed ForceForegroundPriorityForAllTabs -bool true && { policy_report all-managed; CAP=240 pass pol-all-managed "$V158" "$DBG" 1 $POL; }
  policy_clear
  policy_report cleared
  CAP=240 pass pol-all-feature "$V158" "$DBG --enable-features=ForceForegroundPriorityForAllTabs" 1 $POL
}
case "$PLAN" in
  fr1)
    BUDGET=${HOSTED_610_BUDGET:-4200}
    settle
    CAP=180 rpass repro-v158-idle "$V158" - 0
    repros; voters; policies ;;
  fr2)
    BUDGET=${HOSTED_610_BUDGET:-4200}
    settle
    CAP=180 rpass repro-v158-idle "$V158" - 0
    policies; voters; repros ;;
  cap) cap ;;
  arr157) arr "$V157" v157 "$V158" v158 ;;
  arr158) arr "$V158" v158 "$V157" v157 ;;
  ab157) ab "$V157" v157 "$V158" v158 ;;
  ab158) ab "$V158" v158 "$V157" v157 ;;
  m157) more m157 "$V157" ;;
  m158) more m158 "$V158" ;;
  m158n) more m158n "$V158N" ;;
  v157)
    idle v157 "$V157" --enable-features=UseDisplayRefreshRateForTimer
    loaded v157 "$V157" --enable-features=UseDisplayRefreshRateForTimer ;;
  v158)
    idle v158 "$V158" --disable-features=UseDisplayRefreshRateForTimer
    CAP=120 pass other-build "$V157" - 0 $SHORT
    CAP=300 pass other-build-mock-keychain "$V157" --use-mock-keychain 0 $SHORT
    loaded v158 "$V158" --disable-features=UseDisplayRefreshRateForTimer ;;
  v158n)
    idle v158n "$V158N" --disable-features=UseDisplayRefreshRateForTimer
    loaded v158n "$V158N" --disable-features=UseDisplayRefreshRateForTimer ;;
esac
say "plan $PLAN: $ran pass(es) ran, $failed failed, $(( $(date +%s) - START ))s"
[ "$failed" = 0 ]
