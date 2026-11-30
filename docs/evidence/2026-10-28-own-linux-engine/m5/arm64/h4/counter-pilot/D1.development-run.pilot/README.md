# D1 (development run, not a release gate, pilot)

**development run, not a release gate.** A pilot: the step's smallest form, to show it starts; no verdict of it is the gate's.

- what: Chrome's drag cells: canvas and drag and drop judged on speed (Acceptance 3), the thumb at the pinned mean
- display: private; load: idle; estimated 35 min
- run: `m5-dev-D1-pilot`; the harness's output in `run/`
- checkout: /Users/owner/Developer/GitHub/cua/.claude/worktrees/t7-h4/ at 3b5c0441b41e67ab87dd1265d2ca74325f93dec3, clean
- candidate: /Users/owner/.local/share/cua-171/m5/home-arm64-041/engine/linux/cua-engine (sha256 8850abcb00d6ee47c72ff102e71cac1578bc7c5bccf7249104493a17242efaa0 as given)
- command: `/Users/owner/.local/share/cua-171/locked.sh t7-arm64 /Users/owner/.local/share/cua-171/node24/bin/node /Users/owner/Developer/GitHub/cua/.claude/worktrees/t7-h4/scripts/linux-engine-gate/gate.mjs run D1 --pinned /Users/owner/.local/share/cua-171/m5/home-arm64-041 --out /Users/owner/.local/share/cua-171/m5/pc-arm64 --dev --pilot 2 --engine-stats`
- started 2026-11-19T06:33:16.229Z
- finished 2026-11-19T06:34:57.268Z; exit 1; private display's watchdog: clean
- unjudged (a pilot takes no top-up; not passes): 2
  - chrome dnd: cua speed unjudged (a pilot takes no top-up): cua: 1 usable samples of 2, fewer than 20
  - chrome canvas: cua speed unjudged (a pilot takes no top-up): cua: 1 usable samples of 2, fewer than 20
- end check: clear (no cua171-run-* directory or session bus of one)
- end: clean (nothing left on the run's own side)
