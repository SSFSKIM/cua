#!/bin/bash
# #610 (ruling 1314): the reduced reproduction (repro-ext/) loaded into one Chrome for Testing build on Linux, its
# run() started without a click (repro-run.mjs), a local page in front. It shows that the extension works as
# written and that its background tab's renderer is lowered; Linux is not where the stall is.
#   locked.sh t187 timeout -s TERM -k 60 10m bash repro-linux.sh <cft-tree> <out-dir> <label> <burners per core> [chrome flags...]
# Isolation as prio-linux.sh's.
set -u
[ $# -ge 4 ] || { echo "usage: bash repro-linux.sh <cft-tree> <out-dir> <label> <burners per core> [chrome flags...]" >&2; exit 2; }
CFT=$1/chrome-linux64/chrome OUT=$2 LABEL=$3 BURN=$4
shift 4
HERE=$(cd "$(dirname "$0")" && pwd -P)
EV=$HERE
EXT=$EV/repro-ext
[ -x "$CFT" ] || { echo "repro: no chrome at $CFT" >&2; exit 2; }
mkdir -p "$OUT"
H=$(mktemp -d /tmp/c610r.XXXX)
mkdir -p "$H/.config/google-chrome" "$H/.cache" "$H/run" "$H/www"
chmod 700 "$H/run"
export HOME=$H XDG_CONFIG_HOME=$H/.config XDG_CACHE_HOME=$H/.cache XDG_RUNTIME_DIR=$H/run
unset DBUS_SESSION_BUS_ADDRESS WAYLAND_DISPLAY XAUTHORITY
UDD=$H/.config/google-chrome
XVFB='' WM='' CHROME='' WWW='' BURNERS=''
cleanup() {
  [ -z "$BURNERS" ] || kill $BURNERS 2> /dev/null
  if [ -n "$CHROME" ]; then
    kill -TERM -- "-$CHROME" 2> /dev/null
    for i in $(seq 50); do kill -0 "$CHROME" 2> /dev/null || break; sleep 0.2; done
    kill -KILL -- "-$CHROME" 2> /dev/null
  fi
  [ -z "$WWW" ] || kill "$WWW" 2> /dev/null
  [ -z "$WM" ] || kill "$WM" 2> /dev/null
  [ -z "$XVFB" ] || kill "$XVFB" 2> /dev/null
  case "$H" in /tmp/c610r.*) rm -rf "$H" ;; esac
}
trap cleanup EXIT
trap 'exit 143' TERM INT HUP
sudo -n prlimit --pid $$ --nice=40:40 || { echo "repro: prlimit failed" >&2; exit 1; }
renice -n 0 -p $$ > /dev/null || { echo "repro: renice failed" >&2; exit 1; }
N=670; while [ -e /tmp/.X11-unix/X$N ] || [ -e /tmp/.X$N-lock ]; do N=$((N + 1)); done
Xvfb :$N -screen 0 1600x1000x24 -nolisten tcp > "$OUT/$LABEL.xvfb.log" 2>&1 &
XVFB=$!
export DISPLAY=:$N
for i in $(seq 50); do [ -e /tmp/.X11-unix/X$N ] && break; sleep 0.1; done
openbox --sm-disable > "$OUT/$LABEL.openbox.log" 2>&1 &
WM=$!
sleep 1
printf '<!doctype html><title>page</title><p>page</p>\n' > "$H/www/index.html"
PORT=$((20000 + RANDOM % 20000))
python3 -I -m http.server "$PORT" --bind 127.0.0.1 --directory "$H/www" > /dev/null 2>&1 &
WWW=$!
sleep 1
echo "repro $LABEL: display $DISPLAY; $("$CFT" --version); flags '$*'; burners per core $BURN; $(nproc) cores" | tee "$OUT/$LABEL.run.txt"
setsid "$CFT" --user-data-dir="$UDD" --no-first-run --no-default-browser-check --disable-search-engine-choice-screen \
  --password-store=basic --remote-debugging-port=0 '--remote-allow-origins=*' --window-position=0,0 --window-size=1280,800 \
  --load-extension="$EXT" "$@" "http://127.0.0.1:$PORT/" > "$OUT/$LABEL.chrome.log" 2>&1 &
CHROME=$!
for i in $(seq 60); do [ -s "$UDD/DevToolsActivePort" ] && break; sleep 0.5; done
[ -s "$UDD/DevToolsActivePort" ] || { echo "repro: no DevTools port" | tee -a "$OUT/$LABEL.run.txt"; exit 1; }
sleep 2
for i in $(seq $((BURN * $(nproc)))); do sh -c 'while :; do :; done' & BURNERS="$BURNERS $!"; done
node "$EV/repro-run.mjs" --udd "$UDD" --pgid "$CHROME" --front "http://127.0.0.1:$PORT/" --label "$LABEL" --out "$OUT/$LABEL.jsonl" 2> "$OUT/$LABEL.err" | tee -a "$OUT/$LABEL.run.txt"
code=${PIPESTATUS[0]}
echo "repro $LABEL: exited $code" | tee -a "$OUT/$LABEL.run.txt"
exit $code
