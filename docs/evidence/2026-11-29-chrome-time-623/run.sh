#!/bin/bash
# #623's live proof: one run of drive.mjs with one cua tree (main's limits or #623's), on its own Chrome for Testing,
# its own host (the tree's, registered by the tree's `cua chrome register`) and the tree's extension, loaded unpacked.
#   locked.sh t189 timeout -s TERM -k 60 15m bash run.sh <cft-tree> <cua-tree> <out-dir> <label> [drive.mjs options]
# The isolation is #610's pre-flight run.sh's (docs/evidence/2026-11-29-chrome158-background-cdp/run.sh on
# 610-preflight): a scratch HOME under /tmp with its own cua home, Chrome user-data directory and empty claude-secrets;
# a private Xvfb display with openbox, never :0; no session bus and --password-store=basic. It signals only what it
# started: its Xvfb, its openbox, its burners (drive.mjs writes their pids) and its Chrome's own process group.
set -u
[ $# -ge 4 ] || { echo "usage: bash run.sh <cft-tree> <cua-tree> <out-dir> <label> [drive options]" >&2; exit 2; }
CFT_TREE=$1 TREE=$2 OUT=$3 LABEL=$4; shift 4
HERE=$(cd "$(dirname "$0")" && pwd -P)
CFT=$CFT_TREE/chrome-linux64/chrome
[ -x "$CFT" ] || { echo "run: no chrome at $CFT" >&2; exit 2; }
[ ! -e "$OUT" ] || { echo "run: $OUT exists" >&2; exit 2; }
mkdir -p "$OUT"
log() { echo "run[$LABEL]: $*" | tee -a "$OUT/run.log"; }

H=$(mktemp -d /tmp/c623.XXXX)
mkdir -p "$H/.config/google-chrome" "$H/.config/claude-secrets" "$H/.local/share" "$H/.cache" "$H/run"
chmod 700 "$H/.config/claude-secrets" "$H/run"
export HOME=$H XDG_CONFIG_HOME=$H/.config XDG_DATA_HOME=$H/.local/share XDG_CACHE_HOME=$H/.cache XDG_RUNTIME_DIR=$H/run
unset CUA_HOME DBUS_SESSION_BUS_ADDRESS WAYLAND_DISPLAY XAUTHORITY
CUA_HOME_DIR=$XDG_DATA_HOME/cua
UDD=$H/.config/google-chrome
cd "$OUT" || exit 2

XVFB='' WM='' CHROME=''
cleanup() {
  [ -f "$OUT/rows.jsonl.burners" ] && kill $(cat "$OUT/rows.jsonl.burners") 2> /dev/null; sleep 0.3
  if [ -n "$CHROME" ]; then
    kill -TERM -- "-$CHROME" 2> /dev/null
    for i in $(seq 50); do kill -0 "$CHROME" 2> /dev/null || break; sleep 0.2; done
    kill -KILL -- "-$CHROME" 2> /dev/null
  fi
  [ -z "$WM" ] || kill "$WM" 2> /dev/null
  [ -z "$XVFB" ] || kill "$XVFB" 2> /dev/null
  [ -d "$CUA_HOME_DIR/chrome/logs" ] && cp -r "$CUA_HOME_DIR/chrome/logs" "$OUT/host-logs" 2> /dev/null
  case "$H" in /tmp/c623.*) rm -rf "$H" ;; esac
}
trap cleanup EXIT
trap 'exit 143' TERM INT HUP
log "tree $TREE ($(git -C "$TREE" rev-parse --short HEAD)); $(nproc) cores; load $(cut -d' ' -f1-3 /proc/loadavg); node $(node -v); $(uname -sr)"

# a private display: the first free one from :623, never :0
N=623; while [ -e /tmp/.X11-unix/X$N ] || [ -e /tmp/.X$N-lock ]; do N=$((N + 1)); done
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
setsid "$CFT" --user-data-dir="$UDD" --profile-directory=Default --no-first-run --no-default-browser-check \
  --disable-search-engine-choice-screen --password-store=basic --window-position=0,0 --window-size=1280,800 \
  --load-extension="$TREE/extension" about:blank > "$OUT/chrome.log" 2>&1 &
CHROME=$!
log "chrome pid $CHROME (its own process group)"
sock=''
for i in $(seq 90); do
  sock=$(ls "$CUA_HOME_DIR"/chrome/b/*.sock 2> /dev/null | head -1)
  [ -n "$sock" ] && break
  sleep 1
done
[ -n "$sock" ] || { log "no host socket after 90 s"; exit 1; }
log "host socket up after ~${i}s"
node "$HERE/drive.mjs" --tree "$TREE" --socket "$sock" --chrome-pid "$CHROME" --out "$OUT/rows.jsonl" --label "$LABEL" "$@" \
  2> "$OUT/drive.err" | tee -a "$OUT/run.log"
code=${PIPESTATUS[0]}
log "drive exited $code; load $(cut -d' ' -f1-3 /proc/loadavg)"
exit $code
