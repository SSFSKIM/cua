#!/bin/bash
# #610 follow-up: focus-linux.mjs against one Chrome for Testing build, with no extension and no code of cua's.
#   locked.sh t187 timeout -s TERM -k 60 20m bash focus-linux.sh <cft-tree> <out-dir> [rounds]
# Isolation as run.sh's: a scratch HOME under /tmp with its own Chrome user-data directory, a private Xvfb display
# with openbox, never :0; no session bus, --password-store=basic. It signals only its own Xvfb, openbox and Chrome
# process group. Chrome is run by absolute path from outside its tree.
set -u
[ $# -ge 2 ] || { echo "usage: bash focus-linux.sh <cft-tree> <out-dir> [rounds]" >&2; exit 2; }
CFT=$1/chrome-linux64/chrome OUT=$2 ROUNDS=${3:-30}
HERE=$(cd "$(dirname "$0")" && pwd -P)
[ -x "$CFT" ] || { echo "focus: no chrome at $CFT" >&2; exit 2; }
[ ! -e "$OUT" ] || { echo "focus: $OUT exists" >&2; exit 2; }
mkdir -p "$OUT"
H=$(mktemp -d /tmp/c610f.XXXX)
mkdir -p "$H/.config/google-chrome" "$H/.cache" "$H/run"
chmod 700 "$H/run"
export HOME=$H XDG_CONFIG_HOME=$H/.config XDG_CACHE_HOME=$H/.cache XDG_RUNTIME_DIR=$H/run
unset DBUS_SESSION_BUS_ADDRESS WAYLAND_DISPLAY XAUTHORITY
UDD=$H/.config/google-chrome
XVFB='' WM='' CHROME=''
cleanup() {
  if [ -n "$CHROME" ]; then
    kill -TERM -- "-$CHROME" 2> /dev/null
    for i in $(seq 50); do kill -0 "$CHROME" 2> /dev/null || break; sleep 0.2; done
    kill -KILL -- "-$CHROME" 2> /dev/null
  fi
  [ -z "$WM" ] || kill "$WM" 2> /dev/null
  [ -z "$XVFB" ] || kill "$XVFB" 2> /dev/null
  case "$H" in /tmp/c610f.*) rm -rf "$H" ;; esac
}
trap cleanup EXIT
trap 'exit 143' TERM INT HUP
N=630; while [ -e /tmp/.X11-unix/X$N ] || [ -e /tmp/.X$N-lock ]; do N=$((N + 1)); done
Xvfb :$N -screen 0 1600x1000x24 -nolisten tcp > "$OUT/xvfb.log" 2>&1 &
XVFB=$!
export DISPLAY=:$N
for i in $(seq 50); do [ -e /tmp/.X11-unix/X$N ] && break; sleep 0.1; done
openbox --sm-disable > "$OUT/openbox.log" 2>&1 &
WM=$!
sleep 1
echo "focus: display $DISPLAY; $("$CFT" --version); no extension" | tee "$OUT/run.log"
# the origin pattern is quoted: one argument, never a glob
setsid "$CFT" --user-data-dir="$UDD" --no-first-run --no-default-browser-check --disable-search-engine-choice-screen \
  --password-store=basic --remote-debugging-port=0 '--remote-allow-origins=*' --window-position=0,0 --window-size=1280,800 \
  about:blank > "$OUT/chrome.log" 2>&1 &
CHROME=$!
for i in $(seq 60); do [ -s "$UDD/DevToolsActivePort" ] && break; sleep 0.5; done
[ -s "$UDD/DevToolsActivePort" ] || { echo "focus: no DevTools port" | tee -a "$OUT/run.log"; exit 1; }
node "$HERE/focus-linux.mjs" --udd "$UDD" --out "$OUT/trials.jsonl" --rounds "$ROUNDS" 2> "$OUT/focus.err"
code=$?
echo "focus: exited $code; $(wc -l < "$OUT/trials.jsonl" 2> /dev/null || echo 0) rows" | tee -a "$OUT/run.log"
exit $code
