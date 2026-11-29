#!/bin/bash
# #610: single CDP commands through cua's extension route to tabs in six states, on one Chrome for Testing build.
#   locked.sh t187 timeout -s TERM -k 60 40m bash run.sh <cft-tree> <out-dir> <label> [measure.mjs options...]
# <cft-tree> is the directory fetch-cft.sh unzipped (it holds chrome-linux64/chrome); <out-dir> must not exist.
# Environment: CHROME_FLAGS (extra launch flags, split on spaces: a control, never the product's), LOAD=cpu2 (two `yes`
# burners per core while measure.mjs runs), NICE_LIMIT=1 (raise this run's RLIMIT_NICE with sudo prlimit and return it
# to nice 0, so Chrome for Linux may lower and restore a renderer's priority; without it Chrome cannot background a
# renderer here, and the whole run sits at the calling shell's nice value).
#
# The route is the product's from the host down: `cua chrome register` writes the native-messaging manifest and the
# launcher, Chrome spawns src/chrome/host.mjs for extension/ (loaded unpacked, as scripts/repl-parity/hosted/hosted.sh
# loads it), and measure.mjs is the host socket's client, where the product has its browser service.
# Isolation: a scratch HOME under /tmp (short, for the host's socket path) with its own cua home, its own Chrome
# user-data directory and an empty claude-secrets; a private Xvfb display with openbox on it, never :0; no session
# bus and --password-store=basic, so the run's Chrome asks no keyring. It signals only what it started: its Xvfb, its
# openbox, its burners and its Chrome's own process group (setsid). Chrome is run by absolute path from outside its tree.
set -u
[ $# -ge 3 ] || { echo "usage: bash run.sh <cft-tree> <out-dir> <label> [measure options]" >&2; exit 2; }
CFT_TREE=$1 OUT=$2 LABEL=$3; shift 3
HERE=$(cd "$(dirname "$0")" && pwd -P)
TREE=$(cd "$HERE/../../.." && pwd -P)
CFT=$CFT_TREE/chrome-linux64/chrome
[ -x "$CFT" ] || { echo "run: no chrome at $CFT" >&2; exit 2; }
[ ! -e "$OUT" ] || { echo "run: $OUT exists" >&2; exit 2; }
mkdir -p "$OUT"
log() { echo "run[$LABEL]: $*" | tee -a "$OUT/run.log"; }

H=$(mktemp -d /tmp/c610.XXXX)
mkdir -p "$H/.config/google-chrome" "$H/.config/claude-secrets" "$H/.local/share" "$H/.cache" "$H/run"
chmod 700 "$H/.config/claude-secrets" "$H/run"
export HOME=$H XDG_CONFIG_HOME=$H/.config XDG_DATA_HOME=$H/.local/share XDG_CACHE_HOME=$H/.cache XDG_RUNTIME_DIR=$H/run
unset CUA_HOME DBUS_SESSION_BUS_ADDRESS WAYLAND_DISPLAY XAUTHORITY
CUA_HOME_DIR=$XDG_DATA_HOME/cua
UDD=$H/.config/google-chrome
cd "$OUT" || exit 2

XVFB='' WM='' CHROME='' BURNERS=''
cleanup() {
  [ -z "$BURNERS" ] || kill $BURNERS 2> /dev/null
  if [ -n "$CHROME" ]; then
    kill -TERM -- "-$CHROME" 2> /dev/null
    for i in $(seq 50); do kill -0 "$CHROME" 2> /dev/null || break; sleep 0.2; done
    kill -KILL -- "-$CHROME" 2> /dev/null
  fi
  [ -z "$WM" ] || kill "$WM" 2> /dev/null
  [ -z "$XVFB" ] || kill "$XVFB" 2> /dev/null
  [ -d "$CUA_HOME_DIR/chrome/logs" ] && cp -r "$CUA_HOME_DIR/chrome/logs" "$OUT/host-logs" 2> /dev/null
  case "$H" in /tmp/c610.*) rm -rf "$H" ;; esac
}
trap cleanup EXIT
trap 'exit 143' TERM INT HUP

if [ "${NICE_LIMIT:-}" = 1 ]; then
  sudo -n prlimit --pid $$ --nice=40:40 || { log "prlimit failed"; exit 1; }
  renice -n 0 -p $$ > /dev/null || { log "renice failed"; exit 1; }
fi
log "RLIMIT_NICE soft $(ulimit -e) hard $(ulimit -H -e), nice $(nice); $(nproc) cores; load $(cut -d' ' -f1-3 /proc/loadavg); node $(node -v); $(uname -sr)"

# a private display: the first free one from :610, never :0
N=610; while [ -e /tmp/.X11-unix/X$N ] || [ -e /tmp/.X$N-lock ]; do N=$((N + 1)); done
Xvfb :$N -screen 0 1600x1000x24 -nolisten tcp > "$OUT/xvfb.log" 2>&1 &
XVFB=$!
export DISPLAY=:$N
for i in $(seq 50); do [ -e /tmp/.X11-unix/X$N ] && break; sleep 0.1; done
openbox --sm-disable > "$OUT/openbox.log" 2>&1 &
WM=$!
sleep 1
kill -0 "$WM" 2> /dev/null || { log "openbox is not running"; exit 1; }
log "display $DISPLAY, openbox pid $WM; $("$CFT" --version)"

node "$TREE/bin/cua.mjs" chrome register --json > "$OUT/register.json" 2> "$OUT/register.err" || { log "register failed"; exit 1; }
# CAPTURE_BUILD=1: the run-owned build of the extension that may ask for a tab capture (capture-ext.mjs), its id added
# to this run's own native-messaging manifest. Only to try the harness here; the measurement's venue is hosted macOS.
EXT=$TREE/extension
if [ "${CAPTURE_BUILD:-}" = 1 ]; then
  node "$HERE/capture-ext.mjs" "$TREE" "$H/ext-capture" > "$OUT/capture-ext.json" 2> "$OUT/capture-ext.err" || { log "capture-ext failed"; exit 1; }
  EXT=$H/ext-capture
  python3 -I "$HERE/allow-origin.py" "$(node -p 'require(process.argv[1]).id' "$OUT/capture-ext.json")" "$UDD/NativeMessagingHosts/io.github.ssfskim.cua.json" || { log "allow-origin failed"; exit 1; }
  log "capture build loaded in place of the repository's extension"
fi
# $CHROME_FLAGS is unquoted on purpose: split into its flags.
setsid "$CFT" --user-data-dir="$UDD" --profile-directory=Default --no-first-run --no-default-browser-check \
  --disable-search-engine-choice-screen --password-store=basic --window-position=0,0 --window-size=1280,800 \
  ${CHROME_FLAGS:-} --load-extension="$EXT" about:blank > "$OUT/chrome.log" 2>&1 &
CHROME=$!
log "chrome pid $CHROME (its own process group); flags: ${CHROME_FLAGS:-none}"
sock=''
for i in $(seq 90); do
  sock=$(ls "$CUA_HOME_DIR"/chrome/b/*.sock 2> /dev/null | head -1)
  [ -n "$sock" ] && break
  sleep 1
done
[ -n "$sock" ] || { log "no host socket after 90 s"; exit 1; }
log "host socket up after ~${i}s"

if [ "${LOAD:-}" = cpu2 ]; then
  for i in $(seq $(( $(nproc) * 2 ))); do yes > /dev/null & BURNERS="$BURNERS $!"; done
  log "load: $(( $(nproc) * 2 )) burners on $(nproc) cores"
fi
node "$HERE/measure.mjs" --tree "$TREE" --socket "$sock" --chrome "$CFT" --udd "$UDD" --chrome-pid "$CHROME" \
  --out "$OUT/samples.jsonl" --label "$LABEL" "$@" 2> "$OUT/measure.err"
code=$?
log "measure exited $code; $(wc -l < "$OUT/samples.jsonl" 2> /dev/null || echo 0) rows; load $(cut -d' ' -f1-3 /proc/loadavg)"
exit $code
