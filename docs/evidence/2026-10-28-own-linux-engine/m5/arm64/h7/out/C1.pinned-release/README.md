# C1 (acceptance on the pinned release)

**acceptance on the pinned release.**

- what: #264's late-take path (T14) in three freeze bands: landed inside the hold, the edge's late takes counted, refused with the hold notice past it (ruling 931)
- display: private; load: idle; estimated 4 min
- run: `pinned-C1`; the harness's output in `run/`
- checkout: /Users/owner/Developer/GitHub/cua/.claude/worktrees/t122-h7c/ at ae3fc1e80685e192fd75d01a71ac14c034992a77, clean
- candidate: /Users/owner/.local/share/cua-171/m5/home-arm64-042/engine/linux/cua-engine (sha256 25035ca1b4c8f2c4dd42568e570f54f5994da0f894a84c036d59eedc58f1092f as given)
- command: `/Users/owner/.local/share/cua-171/locked.sh m5-gate /Users/owner/.local/share/cua-171/node24/bin/node /Users/owner/Developer/GitHub/cua/.claude/worktrees/t122-h7c/scripts/linux-engine-gate/gate.mjs run C1 --pinned /Users/owner/.local/share/cua-171/m5/home-arm64-042 --out /Users/owner/.local/share/cua-171/m5/out-arm64-h7`
- started 2026-11-21T08:33:35.514Z
- finished 2026-11-21T08:35:39.879Z; exit 0; private display's watchdog: clean
- end check: clear (no cua171-run-* directory or session bus of one)
- end: clean (nothing left on the run's own side)
