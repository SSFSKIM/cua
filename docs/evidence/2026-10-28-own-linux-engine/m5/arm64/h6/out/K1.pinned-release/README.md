# K1 (acceptance on the pinned release)

**acceptance on the pinned release.**

- what: the hold canary on the gate's Chrome: a draggable press reads slow, a plain drag fast, Chrome identified, the engine sandboxed as in service
- display: private; load: idle; estimated 15 min
- run: `pinned-K1`; the harness's output in `run/`
- checkout: /Users/owner/Developer/GitHub/cua/.claude/worktrees/t122-h6/ at 69bd7993e1f1cb252574939bd6e8e80674bab5b8, clean
- candidate: /Users/owner/.local/share/cua-171/m5/home-arm64-042/engine/linux/cua-engine (sha256 25035ca1b4c8f2c4dd42568e570f54f5994da0f894a84c036d59eedc58f1092f as given)
- command: `/Users/owner/.local/share/cua-171/locked.sh task122-arm64 /Users/owner/.local/share/cua-171/node24/bin/node /Users/owner/Developer/GitHub/cua/.claude/worktrees/t122-h6/scripts/linux-engine-gate/gate.mjs run K1 --pinned /Users/owner/.local/share/cua-171/m5/home-arm64-042 --out /Users/owner/.local/share/cua-171/m5/out-arm64-h6`
- started 2026-11-21T00:24:47.001Z
- finished 2026-11-21T00:27:42.216Z; exit 0; private display's watchdog: clean
- end check: clear (no cua171-run-* directory or session bus of one)
- end: clean (nothing left on the run's own side)
