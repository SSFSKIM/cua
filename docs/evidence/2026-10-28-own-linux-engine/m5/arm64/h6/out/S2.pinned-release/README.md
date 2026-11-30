# S2 (acceptance on the pinned release)

**acceptance on the pinned release.**

- what: the settle: Firefox's and gedit's cells
- display: own; load: idle; estimated 25 min
- run: `pinned-S2`; the harness's output in `run/`
- checkout: /Users/owner/Developer/GitHub/cua/.claude/worktrees/t122-h6/ at 69bd7993e1f1cb252574939bd6e8e80674bab5b8, clean
- candidate: /Users/owner/.local/share/cua-171/m5/home-arm64-042/engine/linux/cua-engine (sha256 25035ca1b4c8f2c4dd42568e570f54f5994da0f894a84c036d59eedc58f1092f as given)
- command: `/Users/owner/.local/share/cua-171/locked.sh task122-arm64 /Users/owner/.local/share/cua-171/node24/bin/node /Users/owner/Developer/GitHub/cua/.claude/worktrees/t122-h6/scripts/linux-engine-gate/gate.mjs run S2 --pinned /Users/owner/.local/share/cua-171/m5/home-arm64-042 --out /Users/owner/.local/share/cua-171/m5/out-arm64-h6`
- started 2026-11-21T04:29:43.648Z
- finished 2026-11-21T04:54:56.115Z; exit 0
- end check: clear (no cua171-run-* directory or session bus of one)
- unclean end (the run's own side, not a verdict failure): 1
  - a process it spawned still runs: pid 526772 openbox
