# F4 (acceptance on the pinned release)

**acceptance on the pinned release.**

- what: T7 revised at twice the load: SIGTERM straight after keys and after clicks
- display: own; load: load2; estimated 10 min
- run: `pinned-F4`; the harness's output in `run/`
- checkout: /Users/owner/Developer/GitHub/cua/.claude/worktrees/t5-x64/ at fefe306c288956a48b6c086017f3cd1a58462a07, clean
- candidate: /Users/owner/.local/share/cua-171/m5/home-x64/engine/linux/cua-engine (sha256 751ec9be45e1f5b8e10fc3aa0a4695f785ecb12a44acd5b069374926ba383cca as given)
- command: `/Users/owner/.local/share/cua-171/locked.sh t5-x64 /usr/bin/node /Users/owner/Developer/GitHub/cua/.claude/worktrees/t5-x64/scripts/linux-engine-gate/gate.mjs run F4 --pinned /Users/owner/.local/share/cua-171/m5/home-x64 --out /Users/owner/.local/share/cua-171/m5/out-x64`
- started 2026-11-17T10:35:31.161Z
- finished 2026-11-17T10:40:39.251Z; exit 0
- end check: clear (no cua171-run-* directory or session bus of one)
- unclean end (the run's own side, not a verdict failure): 1
  - a process it spawned still runs: pid 1309335 openbox
