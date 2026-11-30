# C1 (acceptance on the pinned release)

**acceptance on the pinned release.**

- what: #264's late-take path (T14) in three freeze bands: landed inside the hold, the edge's late takes counted, refused with the hold notice past it (ruling 931)
- display: private; load: idle; estimated 4 min
- run: `pinned-C1`; the harness's output in `run/`
- checkout: /Users/owner/Developer/GitHub/cua/.claude/worktrees/cua-171/.claude/worktrees/t129-x64/ at 048140a2bde0f6398cc910c1aa14ecf2e7e51004, clean
- candidate: /Users/owner/.local/share/cua-171/m5/home-x64-043/engine/linux/cua-engine (sha256 f1513e79f4efdb3dd950e108fec05ce59b090926907a3071ee65ca3899d4921f as given)
- command: `/Users/owner/.local/share/cua-171/locked.sh m5-gate /usr/bin/node /Users/owner/Developer/GitHub/cua/.claude/worktrees/cua-171/.claude/worktrees/t129-x64/scripts/linux-engine-gate/gate.mjs run C1 --pinned /Users/owner/.local/share/cua-171/m5/home-x64-043 --out /Users/owner/.local/share/cua-171/m5/out-x64-h8`
- started 2026-11-22T03:16:15.910Z
- finished 2026-11-22T03:18:25.263Z; exit 0; private display's watchdog: clean
- end check: clear (no cua171-run-* directory or session bus of one)
- end: clean (nothing left on the run's own side)
- re-judged offline at 74a5a91a by the final review's fixes (task 139, ruling 1091), nothing rerun: no verdict moved; `rejudge-final-review.txt`
