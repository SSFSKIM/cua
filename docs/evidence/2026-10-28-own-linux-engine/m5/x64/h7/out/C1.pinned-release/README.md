# C1 (acceptance on the pinned release)

**acceptance on the pinned release.**

- what: #264's late-take path (T14) in three freeze bands: landed inside the hold, the edge's late takes counted, refused with the hold notice past it (ruling 931)
- display: private; load: idle; estimated 4 min
- run: `pinned-C1`; the harness's output in `run/`
- checkout: /Users/owner/Developer/GitHub/cua/.claude/worktrees/cua-171/.claude/worktrees/t129-x64/ at ae3fc1e80685e192fd75d01a71ac14c034992a77, clean
- candidate: /Users/owner/.local/share/cua-171/m5/home-x64-042/engine/linux/cua-engine (sha256 a1314106a388167191670d38c0b67292617fe0f7e929f133ff7343b4a8a85a78 as given)
- command: `/Users/owner/.local/share/cua-171/locked.sh m5-gate /usr/bin/node /Users/owner/Developer/GitHub/cua/.claude/worktrees/cua-171/.claude/worktrees/t129-x64/scripts/linux-engine-gate/gate.mjs run C1 --pinned /Users/owner/.local/share/cua-171/m5/home-x64-042 --out /Users/owner/.local/share/cua-171/m5/out-x64-h7`
- started 2026-11-21T07:56:08.689Z
- finished 2026-11-21T07:58:18.655Z; exit 0; private display's watchdog: clean
- end check: clear (no cua171-run-* directory or session bus of one)
- end: clean (nothing left on the run's own side)
