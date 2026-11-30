# L4c (development run, not a release gate)

**development run, not a release gate.**

- what: the same freeze bands at twice the load (ruling 931)
- display: private; load: load2; estimated 4 min
- run: `m5-dev-L4c`; the harness's output in `run/`
- checkout: /Users/owner/Developer/GitHub/cua/.claude/worktrees/agent-a4d8cf4660dd54f80/ at 4fffcdd314f892f5cbffe9df893cb65b09de0b09, clean
- candidate: /Users/owner/.local/share/cua-171/task121/home/.local/share/cua/engine/linux/cua-engine (sha256 a1314106a388167191670d38c0b67292617fe0f7e929f133ff7343b4a8a85a78 as given)
- command: `/Users/owner/.local/share/cua-171/locked.sh m5-h6 /usr/bin/node /Users/owner/Developer/GitHub/cua/.claude/worktrees/agent-a4d8cf4660dd54f80/scripts/linux-engine-gate/gate.mjs run L4c --pinned /Users/owner/.local/share/cua-171/task121/home/.local/share/cua --out /Users/owner/.local/share/cua-171/task121/gate-dev --dev`
- started 2026-11-20T20:07:30.326Z
- finished 2026-11-20T20:09:52.593Z; exit 0; private display's watchdog: clean
- end check: clear (no cua171-run-* directory or session bus of one)
- end: clean (nothing left on the run's own side)
