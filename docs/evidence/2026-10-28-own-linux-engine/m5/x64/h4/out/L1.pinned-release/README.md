# L1 (acceptance on the pinned release)

**acceptance on the pinned release.**

- what: thumbs and ranges at 40 a side against the pinned build (T12, #265)
- display: private; load: load2; estimated 22 min
- run: `pinned-L1`; the harness's output in `run/`
- checkout: /Users/owner/Developer/GitHub/cua/.claude/worktrees/t105-x64/ at 3b5c0441b41e67ab87dd1265d2ca74325f93dec3, clean
- candidate: /Users/owner/.local/share/cua-171/m5/home-x64-041/engine/linux/cua-engine (sha256 c432c8c2bc4f905b32a171f439bd5e500724b8ff7f8f961f64a34437d9241626 as given)
- command: `/Users/owner/.local/share/cua-171/locked.sh t105-x64 /usr/bin/node /Users/owner/Developer/GitHub/cua/.claude/worktrees/t105-x64/scripts/linux-engine-gate/gate.mjs run L1 --pinned /Users/owner/.local/share/cua-171/m5/home-x64-041 --out /Users/owner/.local/share/cua-171/m5/out-x64-h4`
- started 2026-11-19T00:08:24.486Z
- finished 2026-11-19T00:37:01.771Z; exit 0; private display's watchdog: clean
- end check: clear (no cua171-run-* directory or session bus of one)
- end: clean (nothing left on the run's own side)
