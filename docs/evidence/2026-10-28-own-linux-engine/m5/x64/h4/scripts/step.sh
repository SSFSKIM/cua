#!/bin/bash
# Task 105 (from task 99's step.sh): one private step at H'''' inside its hold of the host lock (drive.sh runs it under
# locked.sh t105-x64). It waits, inside the hold, up to 6 minutes for a quiet host (no stress-ng, the 1-minute load below
# 1.0; a previous holder's load lags in the average after its stress ended), records the load it starts at, then runs
# the step as the gate gives it, capped at 45 minutes (SIGTERM, which gate.mjs forwards to the harness; SIGKILL 2 min
# later). Extra gate flags (the counter pilot's `--dev --pilot 2 --engine-stats`) follow the out root.
# Its own lines start with "step.sh " so the driver can lift them into its log.
# usage: step.sh <step> <out root> [gate flags...]
set -u
D=/Users/owner/.local/share/cua-171
T=$D/task105
ACC=$D/m5/home-x64-041
step=$1; OUT=$2; shift 2
[ -e "$D/hold-sittings" ] && { echo "step.sh hold-sittings present inside the hold: $step not started"; exit 5; }
start=$(date +%s)
while [ $(( $(date +%s) - start )) -lt 360 ]; do
  if ! pgrep -x stress-ng > /dev/null && awk -v l="$(cut -d' ' -f1 /proc/loadavg)" 'BEGIN{exit !(l < 1.0)}'; then break; fi
  sleep 10
done
s=none; pgrep -x stress-ng > /dev/null && s=RUNNING
echo "step.sh $(date -u +%FT%TZ) start $step $* after $(( $(date +%s) - start )) s quiet wait: load=$(cut -d' ' -f1-3 /proc/loadavg) stress-ng=$s"
timeout -s TERM -k 120 45m "$T/g.sh" run "$step" --pinned "$ACC" --out "$OUT" --holder t105-x64 "$@"
code=$?
echo "step.sh $(date -u +%FT%TZ) end $step exit $code load=$(cut -d' ' -f1-3 /proc/loadavg)"
exit $code
