#!/bin/bash
# #620: clicks in a tab cua's browser service drives in the background, before and after the fix, on one Chrome for
# Testing, in turn: origin/main's browser service, the fix's, and the two again.
#   locked.sh t188 timeout -s TERM -k 60 20m bash run.sh <cft-tree> <out-dir> <before-tree> <after-tree> [clicks]
# <cft-tree> holds chrome-linux64/chrome (#610's fetch-cft.sh); <out-dir> must not exist; the two trees are cua
# checkouts (the host and the extension come from <after-tree>; #620 changes neither).
# Isolation, as #610's run.sh: a scratch HOME under /tmp with its own cua home and Chrome user-data directory, a private
# Xvfb display with openbox (the first free from :620, never :0), no session bus, --password-store=basic. It signals
# only what it started.
set -u
[ $# -ge 4 ] || { echo "usage: bash run.sh <cft-tree> <out-dir> <before-tree> <after-tree> [clicks]" >&2; exit 2; }
CFT_TREE=$1 OUT=$2 BEFORE=$(cd "$3" && pwd -P) AFTER=$(cd "$4" && pwd -P) CLICKS=${5:-20}
HERE=$(cd "$(dirname "$0")" && pwd -P)
CFT=$CFT_TREE/chrome-linux64/chrome
[ -x "$CFT" ] || { echo "run: no chrome at $CFT" >&2; exit 2; }
[ ! -e "$OUT" ] || { echo "run: $OUT exists" >&2; exit 2; }
mkdir -p "$OUT"
OUT=$(cd "$OUT" && pwd -P)
log() { echo "run: $*" | tee -a "$OUT/run.log"; }

H=$(mktemp -d /tmp/c620.XXXX)
mkdir -p "$H/.config/google-chrome" "$H/.config/claude-secrets" "$H/.local/share" "$H/.cache" "$H/run"
chmod 700 "$H/.config/claude-secrets" "$H/run"
export HOME=$H XDG_CONFIG_HOME=$H/.config XDG_DATA_HOME=$H/.local/share XDG_CACHE_HOME=$H/.cache XDG_RUNTIME_DIR=$H/run
unset CUA_HOME DBUS_SESSION_BUS_ADDRESS WAYLAND_DISPLAY XAUTHORITY
CUA_HOME_DIR=$XDG_DATA_HOME/cua
UDD=$H/.config/google-chrome
cd "$OUT" || exit 2

XVFB='' WM='' CHROME=''
cleanup() {
  if [ -n "$CHROME" ]; then
    kill -TERM -- "-$CHROME" 2> /dev/null
    for i in $(seq 50); do kill -0 "$CHROME" 2> /dev/null || break; sleep 0.2; done
    kill -KILL -- "-$CHROME" 2> /dev/null
  fi
  [ -z "$WM" ] || kill "$WM" 2> /dev/null
  [ -z "$XVFB" ] || kill "$XVFB" 2> /dev/null
  [ -d "$CUA_HOME_DIR/chrome/logs" ] && cp -r "$CUA_HOME_DIR/chrome/logs" "$OUT/host-logs" 2> /dev/null
  case "$H" in /tmp/c620.*) rm -rf "$H" ;; esac
}
trap cleanup EXIT
trap 'exit 143' TERM INT HUP
log "$(nproc) cores; load $(cut -d' ' -f1-3 /proc/loadavg); node $(node -v); $(uname -sr)"
log "before: $BEFORE at $(git -C "$BEFORE" rev-parse --short HEAD); after: $AFTER at $(git -C "$AFTER" rev-parse --short HEAD)"

N=620; while [ -e /tmp/.X11-unix/X$N ] || [ -e /tmp/.X$N-lock ]; do N=$((N + 1)); done
Xvfb :$N -screen 0 1600x1000x24 -nolisten tcp > "$OUT/xvfb.log" 2>&1 &
XVFB=$!
export DISPLAY=:$N
for i in $(seq 50); do [ -e /tmp/.X11-unix/X$N ] && break; sleep 0.1; done
openbox --sm-disable > "$OUT/openbox.log" 2>&1 &
WM=$!
sleep 1
kill -0 "$WM" 2> /dev/null || { log "openbox is not running"; exit 1; }
log "display $DISPLAY; $("$CFT" --version)"

node "$AFTER/bin/cua.mjs" chrome register --json > "$OUT/register.json" 2> "$OUT/register.err" || { log "register failed"; exit 1; }
setsid "$CFT" --user-data-dir="$UDD" --profile-directory=Default --no-first-run --no-default-browser-check \
  --disable-search-engine-choice-screen --password-store=basic --window-position=0,0 --window-size=1280,800 \
  --load-extension="$AFTER/extension" about:blank > "$OUT/chrome.log" 2>&1 &
CHROME=$!
sock=''
for i in $(seq 90); do
  sock=$(ls "$CUA_HOME_DIR"/chrome/b/*.sock 2> /dev/null | head -1)
  [ -n "$sock" ] && break
  sleep 1
done
[ -n "$sock" ] || { log "no host socket after 90 s"; exit 1; }
log "host socket up after ~${i}s"

code=0
for pass in 1 2; do
  for side in before after; do
    tree=$BEFORE; [ "$side" = after ] && tree=$AFTER
    timeout -s TERM 5m node "$HERE/click-measure.mjs" --tree "$tree" --socket "$sock" --out "$OUT/samples.jsonl" --label "$side-$pass" --clicks "$CLICKS" \
      2>> "$OUT/measure.err" || { log "$side-$pass exited $?"; code=1; }
  done
done
log "done: $(wc -l < "$OUT/samples.jsonl") rows; load $(cut -d' ' -f1-3 /proc/loadavg)"
exit $code
