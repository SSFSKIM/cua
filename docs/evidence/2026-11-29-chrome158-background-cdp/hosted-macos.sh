#!/bin/sh
# #610 on GitHub's hosted macOS runner, the lane #606's stalls were seen on: measure.mjs's two cells that need no
# window arrangement (the first window's own tab, and a tab the host created there, which is the product's default
# tab), on Chrome for Testing builds pinned in pins/, each pass on a fresh profile.
#   sh docs/evidence/2026-11-29-chrome158-background-cdp/hosted-macos.sh versions|controls|load
#     versions   157.0.8103.78, 158.0.8127.36 and 158.0.8127.88 with the service's setup, all phases; then 157 and
#                158.0.8127.36 again, shorter, so that a drift of the runner is not read as a difference of versions
#     controls   both versions with nothing sent after attach (what Chrome itself makes of the tabs); 158 without and
#                157 with the one frame-timing feature whose default changed between them
#                (UseDisplayRefreshRateForTimer, components/viz/common/features.cc); 158 with #606's anti-throttling
#                launch flags, and with --disable-renderer-backgrounding alone
#     load       both versions under one and two CPU burners per core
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
case "$PLAN" in versions|controls|load) ;; *) echo "usage: sh hosted-macos.sh versions|controls|load" >&2; exit 2 ;; esac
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
  stop_chrome
  case "$S" in */cua610.*) rm -rf "$S" ;; esac
}
trap cleanup EXIT

say "macOS $(sw_vers -productVersion) ($(sw_vers -buildVersion)) $(uname -m), image ${ImageOS:-?} ${ImageVersion:-?}; $(sysctl -n hw.ncpu) cores; node $(node -v); python $(python3 -V 2>&1 | awk '{print $2}'); plan $PLAN"
system_profiler SPDisplaysDataType 2> /dev/null | grep -E 'Resolution|UI Looks|Display Type|Main Display|Online|Mirror|Chipset Model|Framebuffer' | sed 's/^ */hosted-610: display: /'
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
    --disable-search-engine-choice-screen $p_flags --load-extension="$R/extension" about:blank > /dev/null 2> "$ERR/chrome-$p_label" &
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
  p_code=0
  node "$HERE/measure.mjs" --tree "$R" --socket "$p_sock" --chrome "$bin" --udd "$UDD" --chrome-pid "$(ps -o pgid= -p $$ | tr -d ' ')" \
    --out "$S/$p_label.jsonl" --label "$p_label" --windows none "$@" 2> "$ERR/measure-$p_label" || p_code=$?
  stop_burners
  say "pass $p_label: $("$bin" --version 2> /dev/null), flags '${p_flags:-none}', burners per core $p_burn, host socket after ~${p_n}s, measure exited $p_code, $(wc -l < "$S/$p_label.jsonl" 2> /dev/null | tr -d ' ') rows, load $(sysctl -n vm.loadavg)"
  withheld "$ERR/measure-$p_label" measure
  python3 -I "$HERE/summarize.py" "$S/$p_label.jsonl" --states --slow 250 2> "$ERR/summarize-$p_label"
  withheld "$ERR/summarize-$p_label" summarize
  python3 -I "$HERE/pack-log.py" pack "$S/$p_label.jsonl" "$p_label" 2> "$ERR/pack-$p_label"
  withheld "$ERR/pack-$p_label" pack
  stop_chrome
  ran=$((ran + 1))
  [ "$p_code" = 0 ] || failed=$((failed + 1))
}

V157=157.0.8103.78 V158=158.0.8127.36 V158N=158.0.8127.88
FULL='--setup product --rounds 60 --quiet 20 --hunt 1 --dwell 120 --frame-rounds 30 --fixes 1'
SHORT='--setup product --rounds 40 --quiet 10 --frame-rounds 20'
BARE='--setup bare --rounds 30 --quiet 10 --frame-rounds 5'
ANTI='--disable-renderer-backgrounding --disable-backgrounding-occluded-windows --disable-background-timer-throttling'
# $FULL, $SHORT and $BARE are unquoted on purpose: each is a fixed list of options.
case "$PLAN" in
  versions)
    pass v157-a "$V157" - 0 $FULL
    pass v158-a "$V158" - 0 $FULL
    pass v158n-a "$V158N" - 0 $SHORT --hunt 1
    pass v157-b "$V157" - 0 $SHORT
    pass v158-b "$V158" - 0 $SHORT ;;
  controls)
    pass v158-bare "$V158" - 0 $BARE
    pass v157-bare "$V157" - 0 $BARE
    pass v158-timer-off "$V158" --disable-features=UseDisplayRefreshRateForTimer 0 $SHORT --hunt 1
    pass v157-timer-on "$V157" --enable-features=UseDisplayRefreshRateForTimer 0 $SHORT --hunt 1
    pass v158-anti "$V158" "$ANTI" 0 $SHORT --hunt 1
    pass v158-norb "$V158" --disable-renderer-backgrounding 0 $SHORT --hunt 1 ;;
  load)
    pass v157-cpu1 "$V157" - 1 $SHORT
    pass v158-cpu1 "$V158" - 1 $SHORT
    pass v157-cpu2 "$V157" - 2 $SHORT
    pass v158-cpu2 "$V158" - 2 $SHORT ;;
esac
say "plan $PLAN: $ran pass(es) ran, $failed failed, $(( $(date +%s) - START ))s"
[ "$failed" = 0 ]
