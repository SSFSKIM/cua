# F3b (acceptance on the pinned release)

**acceptance on the pinned release.**

- what: T7 revised at twice the load: click then paste, a click into another field then paste
- display: own; load: load2; estimated 15 min
- run: `pinned-F3b`; the harness's output in `run/`
- checkout: /Users/owner/Developer/GitHub/cua/.claude/worktrees/t7-h4/ at 3b5c0441b41e67ab87dd1265d2ca74325f93dec3, clean
- candidate: /Users/owner/.local/share/cua-171/m5/home-arm64-041/engine/linux/cua-engine (sha256 8850abcb00d6ee47c72ff102e71cac1578bc7c5bccf7249104493a17242efaa0 as given)
- command: `/Users/owner/.local/share/cua-171/locked.sh t7-arm64 /Users/owner/.local/share/cua-171/node24/bin/node /Users/owner/Developer/GitHub/cua/.claude/worktrees/t7-h4/scripts/linux-engine-gate/gate.mjs run F3b --pinned /Users/owner/.local/share/cua-171/m5/home-arm64-041 --out /Users/owner/.local/share/cua-171/m5/out-arm64-h4`
- started 2026-11-19T06:07:31.019Z
- finished 2026-11-19T06:22:25.845Z; exit 0
- end check: clear (no cua171-run-* directory or session bus of one)
- unclean end (the run's own side, not a verdict failure): 1
  - a process it spawned still runs: pid 1812417 openbox
