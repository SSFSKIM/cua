#!/bin/bash
# task 79 (copied from task77/setup-gate.sh): the candidate 3 gate checkout's install: npm ci, Electron's binary
# (electron 44.9.0 ships no install script), xprobe
set -euo pipefail
G=/Users/owner/Developer/GitHub/cua/.claude/worktrees/t79-gate
cd "$G"
git rev-parse HEAD
npm ci --no-audit --no-fund
node node_modules/electron/install.js
node_modules/electron/dist/electron --version || true
git status --porcelain | head
/Users/owner/.local/share/cua-171/bin/cargo build --release --manifest-path "$G/scripts/linux-engine-diff/xprobe/Cargo.toml"
ls -la "$G/scripts/linux-engine-diff/xprobe/target/release/xprobe"
git status --porcelain | wc -l
