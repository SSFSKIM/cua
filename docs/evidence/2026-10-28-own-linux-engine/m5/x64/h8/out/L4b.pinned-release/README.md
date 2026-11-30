# L4b (acceptance on the pinned release)

**acceptance on the pinned release.**

- what: the accept signal's false releases (the measurement lane, T14's 300 long drops and the controls)
- display: private; load: load2; estimated 25 min
- run: `pinned-L4b`; the harness's output in `run/`
- checkout: /Users/owner/Developer/GitHub/cua/.claude/worktrees/cua-171/.claude/worktrees/t129-x64/ at 048140a2bde0f6398cc910c1aa14ecf2e7e51004, clean
- candidate: /Users/owner/.local/share/cua-171/m5/home-x64-043/engine/linux/cua-engine (sha256 f1513e79f4efdb3dd950e108fec05ce59b090926907a3071ee65ca3899d4921f as given)
- command: `/Users/owner/.local/share/cua-171/locked.sh m5-gate /usr/bin/node /Users/owner/Developer/GitHub/cua/.claude/worktrees/cua-171/.claude/worktrees/t129-x64/scripts/linux-engine-gate/gate.mjs run L4b --pinned /Users/owner/.local/share/cua-171/m5/home-x64-043 --out /Users/owner/.local/share/cua-171/m5/out-x64-h8`
- started 2026-11-22T04:13:20.387Z
- finished 2026-11-22T04:27:11.792Z; exit 0; private display's watchdog: clean
- end check: clear (no cua171-run-* directory or session bus of one)
- end: clean (nothing left on the run's own side)
- re-judged offline at 74a5a91a by the final review's fixes (task 139, ruling 1091), nothing rerun: no verdict moved; `rejudge-final-review.txt`
