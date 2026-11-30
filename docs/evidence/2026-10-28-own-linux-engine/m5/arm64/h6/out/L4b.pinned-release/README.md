# L4b (acceptance on the pinned release)

**acceptance on the pinned release.**

- what: the accept signal's false releases (the measurement lane, T14's 300 long drops and the controls)
- display: private; load: load2; estimated 25 min
- run: `pinned-L4b`; the harness's output in `run/`
- checkout: /Users/owner/Developer/GitHub/cua/.claude/worktrees/t122-h6/ at 69bd7993e1f1cb252574939bd6e8e80674bab5b8, clean
- candidate: /Users/owner/.local/share/cua-171/m5/home-arm64-042/engine/linux/cua-engine (sha256 25035ca1b4c8f2c4dd42568e570f54f5994da0f894a84c036d59eedc58f1092f as given)
- command: `/Users/owner/.local/share/cua-171/locked.sh task122-arm64 /Users/owner/.local/share/cua-171/node24/bin/node /Users/owner/Developer/GitHub/cua/.claude/worktrees/t122-h6/scripts/linux-engine-gate/gate.mjs run L4b --pinned /Users/owner/.local/share/cua-171/m5/home-arm64-042 --out /Users/owner/.local/share/cua-171/m5/out-arm64-h6`
- started 2026-11-21T04:04:50.303Z
- finished 2026-11-21T04:21:26.408Z; exit 1; private display's watchdog: clean
- end check: clear (no cua171-run-* directory or session bus of one)
- end: clean (nothing left on the run's own side)
