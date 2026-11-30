# H2 (acceptance on the pinned release)

**acceptance on the pinned release.**

- what: T17's Electron cells at the gate's window load
- display: private; load: gate-windows; estimated 25 min
- run: `pinned-H2`; the harness's output in `run/`
- checkout: /Users/owner/Developer/GitHub/cua/.claude/worktrees/cua-171/.claude/worktrees/t162-x64/ at 2c66966bdab7b29836779401019f43abc6cb9890, clean
- candidate: /Users/owner/.local/share/cua-171/m5/home-x64-045/engine/linux/cua-engine (sha256 ef714179ac244114431275580f600d9dc340b3d62142a59d7563149a76cc119a as given)
- command: `/Users/owner/.local/share/cua-171/locked.sh m5-gate /usr/bin/node /Users/owner/Developer/GitHub/cua/.claude/worktrees/cua-171/.claude/worktrees/t162-x64/scripts/linux-engine-gate/gate.mjs run H2 --pinned /Users/owner/.local/share/cua-171/m5/home-x64-045 --out /Users/owner/.local/share/cua-171/m5/out-x64-h10`
- started 2026-11-24T06:56:25.138Z
- finished 2026-11-24T07:15:00.182Z; exit 0; private display's watchdog: clean
- end check: clear (no cua171-run-* directory or session bus of one)
- end: clean (nothing left on the run's own side)
