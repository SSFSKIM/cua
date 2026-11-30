# C1 (acceptance on the pinned release)

**acceptance on the pinned release.**

- what: #264's real late takes (T14), which the gate's device scene cannot produce
- display: private; load: idle; estimated 4 min
- run: `pinned-C1`; the harness's output in `run/`
- checkout: /Users/owner/Developer/GitHub/cua/.claude/worktrees/t7-arm64/ at f6275fb600ae719f29cf32b206676e1a70a02e26, clean
- candidate: /Users/owner/.local/share/cua-171/m5/home-arm64/engine/linux/cua-engine (sha256 0cbde8f06ca2f70a1ea962fd49452591a2ca16961c746f5d90bfccf53e890d42 as given)
- command: `/Users/owner/.local/share/cua-171/locked.sh t7-arm64 /Users/owner/.local/share/cua-171/node24/bin/node /Users/owner/Developer/GitHub/cua/.claude/worktrees/t7-arm64/scripts/linux-engine-gate/gate.mjs run C1 --pinned /Users/owner/.local/share/cua-171/m5/home-arm64 --out /Users/owner/.local/share/cua-171/m5/out-arm64`
- started 2026-11-18T20:14:02.429Z
- finished 2026-11-18T20:15:39.549Z; exit 0; private display's watchdog: clean
- end check: clear (no cua171-run-* directory or session bus of one)
- end: clean (nothing left on the run's own side)
