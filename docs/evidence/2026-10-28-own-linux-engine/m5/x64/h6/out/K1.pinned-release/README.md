# K1 (acceptance on the pinned release)

**acceptance on the pinned release.**

- what: the hold canary on the gate's Chrome: a draggable press reads slow, a plain drag fast, Chrome identified, the engine sandboxed as in service
- display: private; load: idle; estimated 15 min
- run: `pinned-K1`; the harness's output in `run/`
- checkout: /Users/owner/Developer/GitHub/cua/.claude/worktrees/t123-x64/ at 69bd7993e1f1cb252574939bd6e8e80674bab5b8, clean
- candidate: /Users/owner/.local/share/cua-171/m5/home-x64-042/engine/linux/cua-engine (sha256 a1314106a388167191670d38c0b67292617fe0f7e929f133ff7343b4a8a85a78 as given)
- command: `/Users/owner/.local/share/cua-171/locked.sh task123-x64 /usr/bin/node /Users/owner/Developer/GitHub/cua/.claude/worktrees/t123-x64/scripts/linux-engine-gate/gate.mjs run K1 --pinned /Users/owner/.local/share/cua-171/m5/home-x64-042 --out /Users/owner/.local/share/cua-171/m5/out-x64-h6`
- started 2026-11-20T22:32:19.209Z
- finished 2026-11-20T22:35:21.069Z; exit 0; private display's watchdog: clean
- end check: clear (no cua171-run-* directory or session bus of one)
- end: clean (nothing left on the run's own side)
