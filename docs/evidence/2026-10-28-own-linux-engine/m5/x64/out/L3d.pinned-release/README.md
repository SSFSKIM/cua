# L3d (acceptance on the pinned release)

**acceptance on the pinned release.**

- what: the settle's observations: kate, Qt Creator, Writer, gnome-terminal
- display: own; load: load2; estimated 32 min
- run: `pinned-L3d`; the harness's output in `run/`
- checkout: /Users/owner/Developer/GitHub/cua/.claude/worktrees/t5-x64/ at fefe306c288956a48b6c086017f3cd1a58462a07, clean
- candidate: /Users/owner/.local/share/cua-171/m5/home-x64/engine/linux/cua-engine (sha256 751ec9be45e1f5b8e10fc3aa0a4695f785ecb12a44acd5b069374926ba383cca as given)
- command: `/Users/owner/.local/share/cua-171/locked.sh t5-x64 /usr/bin/node /Users/owner/Developer/GitHub/cua/.claude/worktrees/t5-x64/scripts/linux-engine-gate/gate.mjs run L3d --pinned /Users/owner/.local/share/cua-171/m5/home-x64 --out /Users/owner/.local/share/cua-171/m5/out-x64`
- started 2026-11-17T07:44:55.604Z
- finished 2026-11-17T08:24:56.861Z; exit 0
- end check: clear (no cua171-run-* directory or session bus of one)
- unclean end (the run's own side, not a verdict failure): 1
  - a process it spawned still runs: pid 1012699 openbox
