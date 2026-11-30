#!/bin/bash
# Task 136: the H8 steps copied from the VM into the evidence (m5/arm64/h8/out/, the step dirs with their raw rows,
# route-audit traces left out, files over 1 MB gzipped, logs kept as .log.txt, decoy sockets and pidfiles left out), the
# launchers and records into h8/scripts/, and the host lock's h8-arm64 lines.
set -u
VM=cua-171-arm64
D=/Users/owner/.local/share/cua-171
T=$D/task136
DST=/Users/owner/Developer/GitHub/cua/.claude/worktrees/cua-171/docs/evidence/2026-10-28-own-linux-engine/m5/arm64/h8
X='--exclude decoy/ --exclude *.sock --exclude STOP --exclude *.pid'
rm -rf "$DST"; mkdir -p "$DST"
rsync -a --no-specials --no-devices $X --exclude 'run/audit-traces/' "$VM:$D/m5/out-arm64-h8/" "$DST/out/"
rsync -a --no-specials --no-devices --exclude 'item9/desktop/' --exclude 'vm-copy/' "$VM:$T/" "$DST/scripts/"
scp -q "$VM:$D/host-lock.log" "$T/host-lock-h8.log"
grep -a ' h8-arm64 ' "$T/host-lock-h8.log" > "$DST/scripts/lock-lines.txt"
find "$DST" -type f -name '*.log' -exec mv {} {}.txt \;
find "$DST" -type f -size +1M ! -name '*.gz' -print0 | xargs -0 -r gzip -9
find "$DST" -type s -delete 2>/dev/null
du -sh "$DST"/*
