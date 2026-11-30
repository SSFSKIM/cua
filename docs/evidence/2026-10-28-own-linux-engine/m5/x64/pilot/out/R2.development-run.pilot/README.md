# R2 (development run, not a release gate, pilot)

**development run, not a release gate.** A pilot: the step's smallest form, to show it starts; no verdict of it is the gate's.

- what: native-baseline, three runs a lane interleaved, and compare --engines, the operations the engine answers judged by their in-cell time with the wall time beside it, which fails an operation only past a gross backstop of max(10%, 500 ms) over the vendor wall median (ruling 706); a series it leaves undetermined gets one top-up of three more runs a lane, pooled by the same rule, and one still undetermined after it fails, unless the design session declared it a gap by name: then it is unproved, listed apart from the passes
- display: own; load: idle; estimated 45 min
- run: a facade instrument or suite (no run name); the harness's output in `run/`
- checkout: /Users/owner/Developer/GitHub/cua/.claude/worktrees/t87-pilot/ at 01ff0648f3afc4a234669cd381395c91543ce3f7, clean
- candidate: /Users/owner/.local/share/cua-171/m5/pilot-x64/home/engine/linux/cua-engine (sha256 751ec9be45e1f5b8e10fc3aa0a4695f785ecb12a44acd5b069374926ba383cca as given)
- command: `/Users/owner/.local/share/cua-171/locked.sh t87-pilot /usr/bin/node /Users/owner/Developer/GitHub/cua/.claude/worktrees/t87-pilot/scripts/linux-engine-gate/gate.mjs run R2 --pinned /Users/owner/.local/share/cua-171/m5/pilot-x64/home --out /Users/owner/.local/share/cua-171/m5/pilot-x64/out --dev --pilot 2`
- started 2026-11-15T06:21:22.752Z
- finished 2026-11-15T06:43:06.589Z; exit 0
- unproved (declared gaps, not passes): none
