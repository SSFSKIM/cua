#!/bin/sh
# What a hosted gate prints when `hosted-sittings.mjs approve` fails (focus-anchor, space-minimized; .github/ci-kit.yml):
# the engine's log, the home's cua directories, any engine process alive, crash reports, and the engine's own stderr
# from a direct run on a scratch socket for 8 s. Hosted runners only; reads nothing secret.
#   sh scripts/native-matrix/approve-diagnostics.sh <home>
set -u
H=$1
[ "${RUNNER_ENVIRONMENT:-}" = github-hosted ] || { echo "approve-diagnostics: hosted runners only" >&2; exit 2; }
echo "== log show (the engine, last 5 minutes)"
/usr/bin/log show --last 5m --info --debug --predicate 'subsystem == "io.github.ssfskim.cua.engine" OR process CONTAINS "cua Engine"' 2>&1 | tail -n 300
echo "== ls"
ls -la "$H/.config/cua" "$H/Library/Application Support/cua/engine" 2>&1
echo "== engine processes"
pgrep -lf "cua Engine" 2>&1
for pid in $(pgrep -f "cua Engine"); do ps -o pid,stat,etime,command -p "$pid"; done
echo "== crash reports"
for f in "$(id -P | cut -d: -f9)"/Library/Logs/DiagnosticReports/*ngine*; do [ -f "$f" ] && { echo "-- $f"; head -c 8000 "$f"; }; done
echo "== direct run on a scratch socket (8 s)"
APP="$H/Library/Application Support/cua/engine/cua Engine.app"
EXE="$APP/Contents/MacOS/$(/usr/bin/plutil -extract CFBundleExecutable raw -o - "$APP/Contents/Info.plist")"
D=$(mktemp -d /tmp/cua-diag.XXXXXX)
HOME="$H" CUA_ENGINE_SOCKET="$D/s" "$EXE" > "$D/out.txt" 2> "$D/err.txt" &
P=$!
sleep 8
[ -S "$D/s" ] && echo "socket appeared" || echo "no socket after 8 s"
ps -o pid,stat,etime,command -p "$P" 2>&1
kill "$P" 2>/dev/null
sleep 1
echo "-- stdout"; head -c 4000 "$D/out.txt"
echo "-- stderr"; head -c 8000 "$D/err.txt"
exit 0
