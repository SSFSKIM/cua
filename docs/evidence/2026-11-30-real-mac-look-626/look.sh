#!/bin/bash
# #626 real-Mac look: where a window opened as cua's extension opens its own (unfocused, no bounds) lands on a real
# Mac's screen, and what Chrome says of its visibility. Run by hand from ~/.local/share/cua-626-look/, the kit's place:
#   bash ~/.local/share/cua-626-look/look.sh
# It activates, raises and hides nothing: whatever app you have in front stays in front. It uses its own Chrome for
# Testing 158.0.8127.88 in a throwaway profile; it never touches Google Chrome.app or your Chrome profiles, and
# --use-mock-keychain keeps it out of your login keychain.
# At the end it removes the download, the kit and the profile, and keeps only ~/.local/share/cua-626-look/records/
# (the text record and screenshots, which stay on this Mac). screencapture may ask macOS for Screen Recording
# permission for the terminal the first time; without it the screenshots are skipped and window names print as "-".
set -u
K=~/.local/share/cua-626-look
R=$K/records
P="$HOME/.claude/jobs/1ea561bc/tmp/626-look"
URL=https://storage.googleapis.com/chrome-for-testing-public/158.0.8127.88/mac-arm64/chrome-mac-arm64.zip
SHA=6caf16b007aafaf6d4a4db252262be8ebbf0d91a2af005257e388996dbe463d6
APP="$K/chrome-mac-arm64/Google Chrome for Testing.app"
VS=$R/visibility.log
OUT=$R/look.txt
mkdir -p "$R" "$P"
: > "$VS"
say() { echo "$*" | tee -a "$OUT"; }

# --- Chrome for Testing, checked
curl -fsSL -o "$K/cft.zip" "$URL" || { say "download failed"; exit 1; }
echo "$SHA  $K/cft.zip" | shasum -a 256 -c - > /dev/null || { say "sha256 mismatch: not run"; exit 1; }
unzip -q -o "$K/cft.zip" -d "$K"

# --- the tools: the window list (needs swiftc), the visibility listener (needs python3)
LIST=""
if command -v swiftc > /dev/null && swiftc -O -o "$K/look-windows" "$K/look-windows.swift" 2> /dev/null; then LIST="$K/look-windows"; fi
command -v python3 > /dev/null && { python3 "$K/listen.py" "$VS" & LISTENER=$!; } || LISTENER=""

moment() {   # moment <label>: the frontmost app, the window list, the latest visibility per window, a screenshot
  say "== $1 ($(date '+%H:%M:%S'))"
  say "frontmost: $(lsappinfo info -only name "$(lsappinfo front)" 2> /dev/null | sed 's/.*"LSDisplayName"="\(.*\)"/\1/')"
  if [ -n "$LIST" ]; then say "windows, front to back:"; "$LIST" | tee -a "$OUT"; else say "window list unavailable (no swiftc)"; fi
  for role in person cua; do say "visibility $role: $(grep " $role " "$VS" 2> /dev/null | tail -1 || true)"; done
  screencapture -x "$R/$(echo "$1" | tr ' +' '_p').png" 2> /dev/null || say "(no screenshot)"
}
wait_for() {   # wait_for <role>: until its page has reported, at most 60 s
  for _ in $(seq 1 120); do grep -q " $1 " "$VS" 2> /dev/null && return 0; sleep 0.5; done
  say "no report from the $1 window after 60 s"; return 1
}

moment "before"
# in the background, with no window of its own (--keep-alive-for-test keeps it running windowless, as Chrome on macOS
# does anyway); the extension opens the person stand-in at +5 s and cua's window at +15 s
open -g -n -a "$APP" --args --no-startup-window --keep-alive-for-test --user-data-dir="$P/profile" --load-extension="$K/ext" \
  --no-first-run --no-default-browser-check --use-mock-keychain
if wait_for person; then sleep 1; moment "person window +1 s"; fi
if wait_for cua; then
  sleep 1; moment "cua window +1 s"
  sleep 4; moment "cua window +5 s"
fi

# --- quit this Chrome for Testing only (matched by its own profile path), stop the listener, clean up
pkill -TERM -f -- "--user-data-dir=$P/profile"
sleep 3
pkill -KILL -f -- "--user-data-dir=$P/profile" 2> /dev/null
[ -n "$LISTENER" ] && kill "$LISTENER" 2> /dev/null
rm -rf "$P"
find "$K" -mindepth 1 -maxdepth 1 ! -name records -exec rm -rf {} +
say "record: $OUT (screenshots beside it, on this Mac only)"
