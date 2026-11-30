# R1 (acceptance on the pinned release)

**acceptance on the pinned release.**

- what: repl-parity's native suite on both engine lanes, and the diff against its expected differences
- display: own; load: idle; estimated 40 min
- run: a facade instrument or suite (no run name); the harness's output in `run/`
- checkout: /Users/owner/Developer/GitHub/cua/.claude/worktrees/t5-x64/ at fefe306c288956a48b6c086017f3cd1a58462a07, clean
- candidate: /Users/owner/.local/share/cua-171/m5/home-x64/engine/linux/cua-engine (sha256 751ec9be45e1f5b8e10fc3aa0a4695f785ecb12a44acd5b069374926ba383cca as given); candidate: sha256 751ec9be45e1f5b8e10fc3aa0a4695f785ecb12a44acd5b069374926ba383cca, x86_64-unknown-linux-musl static-pie, cua-engine 0.4.0 (c55c8e08d9cb); the pin's x64 asset of linux-engine-v0.4.0; native/linux-engine as at c55c8e08d9cbbb057b8b95434787b1e45d41184c, the checkout at fefe306c288956a48b6c086017f3cd1a58462a07; attestation verified: .github/workflows/linux-engine.yml run https://github.com/SSFSKIM/cua/actions/runs/43637317960/attempts/1, built from c55c8e08d9cbbb057b8b95434787b1e45d41184c (refs/heads/release/linux-engine-v0.4.0) on a github-hosted runner; .github/workflows/linux-engine.yml run https://github.com/SSFSKIM/cua/actions/runs/43608161213/attempts/1, built from c55c8e08d9cbbb057b8b95434787b1e45d41184c (refs/heads/feat/171-m4) on a github-hosted runner
- command: `/Users/owner/.local/share/cua-171/locked.sh t5-x64 /usr/bin/node /Users/owner/Developer/GitHub/cua/.claude/worktrees/t5-x64/scripts/linux-engine-gate/gate.mjs run R1 --pinned /Users/owner/.local/share/cua-171/m5/home-x64 --out /Users/owner/.local/share/cua-171/m5/out-x64`
- started 2026-11-16T16:31:04.978Z
- finished 2026-11-16T17:08:48.873Z; exit 0
- end check: clear (no cua171-run-* directory or session bus of one)
- end: clean (nothing left on the run's own side)
