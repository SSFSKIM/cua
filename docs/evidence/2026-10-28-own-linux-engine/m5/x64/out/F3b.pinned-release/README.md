# F3b (acceptance on the pinned release)

**acceptance on the pinned release.**

- what: T7 revised at twice the load: click then paste, a click into another field then paste
- display: own; load: load2; estimated 15 min
- run: `pinned-F3b`; the harness's output in `run/`
- checkout: /Users/owner/Developer/GitHub/cua/.claude/worktrees/t5-x64/ at fefe306c288956a48b6c086017f3cd1a58462a07, clean
- candidate: /Users/owner/.local/share/cua-171/m5/home-x64/engine/linux/cua-engine (sha256 751ec9be45e1f5b8e10fc3aa0a4695f785ecb12a44acd5b069374926ba383cca as given)
- command: `/Users/owner/.local/share/cua-171/locked.sh t5-x64 /usr/bin/node /Users/owner/Developer/GitHub/cua/.claude/worktrees/t5-x64/scripts/linux-engine-gate/gate.mjs run F3b --pinned /Users/owner/.local/share/cua-171/m5/home-x64 --out /Users/owner/.local/share/cua-171/m5/out-x64`
- started 2026-11-17T10:18:34.642Z
- finished 2026-11-17T10:32:30.718Z; exit 0
- end check: clear (no cua171-run-* directory or session bus of one)
- unclean end (the run's own side, not a verdict failure): 1
  - a process it spawned still runs: pid 1278214 openbox
