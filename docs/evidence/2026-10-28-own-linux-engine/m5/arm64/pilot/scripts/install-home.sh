#!/bin/bash
# Task 96 (from task 89's install-home.sh): the arm64 pilot's run home. Its own `cua install` (from the pilot checkout
# at the VM's head) places the pinned runtime and linux-engine-v0.4.0 in CUA_HOME, under a HOME and XDG directories of
# the run's with an empty secret store, as suites.sh's run_home does. Then the engine's hash against the pin, its
# --version, `file`, the install record, and the pinned rule alone (gate.mjs check --pinned).
set -euo pipefail
G=/Users/owner/Developer/GitHub/cua/.claude/worktrees/t96-arm64
D=/Users/owner/.local/share/cua-171/m5
ACC=$D/pilot-arm64/home
R=$D/pilot-arm64/install-home
[ -e "$ACC" ] && { echo "$ACC exists: the pilot home is installed once"; exit 2; }
mkdir -p "$R/.config" "$R/.local/share" "$R/.local/state" "$R/.cache" "$ACC"
mkdir -m 700 "$R/.config/claude-secrets"
cd "$G"
echo "== head $(git rev-parse HEAD), $(date -u +%FT%TZ), $(uname -m)"
env -u CUA_LINUX_ENGINE_BIN -u CUA_NATIVE_ENGINE HOME="$R" XDG_CONFIG_HOME="$R/.config" XDG_DATA_HOME="$R/.local/share" \
  XDG_STATE_HOME="$R/.local/state" XDG_CACHE_HOME="$R/.cache" CUA_HOME="$ACC" node bin/cua.mjs install
E=$ACC/engine/linux/cua-engine
echo "--- engine"
ls -la "$E"
sha256sum "$E"
node -e 'const p=require(process.argv[1]);console.log("pin arm64", JSON.stringify(p.assets.arm64), p.release ?? "")' "$G/runtime/engine/linux-engine.json"
"$E" --version
file "$E"
cat "$ACC/engine/linux/install.json"
echo
ls "$ACC/runtimes"
echo "--- the secret store is empty: $(ls -A "$R/.config/claude-secrets" | wc -l) entries"
echo "--- gate.mjs check --pinned"
node scripts/linux-engine-gate/gate.mjs check --pinned "$ACC"
echo "check exit $?"
