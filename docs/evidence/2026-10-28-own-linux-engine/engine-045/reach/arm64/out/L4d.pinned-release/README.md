# L4d (acceptance on the pinned release)

**acceptance on the pinned release.**

- what: the stale-position drops at twice the load (rulings 957 and 962): Chrome's long control and the floor's cells, and Electron's long path out of the zone, any false ok and any drop at a stale position a fail
- display: private; load: load2; estimated 30 min
- run: `pinned-L4d`; the harness's output in `run/`
- checkout: /Users/owner/Developer/GitHub/cua/.claude/worktrees/t163-h10/ at 2c66966bdab7b29836779401019f43abc6cb9890, clean
- candidate: /Users/owner/.local/share/cua-171/m5/home-arm64-045/engine/linux/cua-engine (sha256 f81121552e77f50ec2d8dcf3135006a9245c411f2b67bc9cfbe408850e6e637c as given)
- command: `/Users/owner/.local/share/cua-171/locked.sh m5-gate /Users/owner/.local/share/cua-171/node24/bin/node /Users/owner/Developer/GitHub/cua/.claude/worktrees/t163-h10/scripts/linux-engine-gate/gate.mjs run L4d --pinned /Users/owner/.local/share/cua-171/m5/home-arm64-045 --out /Users/owner/.local/share/cua-171/m5/out-arm64-h10`
- started 2026-11-24T07:36:02.136Z
- finished 2026-11-24T07:59:57.598Z; exit 0; private display's watchdog: clean
- end check: clear (no cua171-run-* directory or session bus of one)
- end: clean (nothing left on the run's own side)
