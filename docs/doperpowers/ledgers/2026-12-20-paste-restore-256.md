# #256 — discard rolling quiet as a production restore rule

2026-12-20 · `docs/doperpowers/specs/2026-12-20-native-coordination.md` (design commit `d330e9671`), P and X2 · engine base `c72858f25`.

**Keep the current policy pending isolated scene evidence.** Extra time rescues some synthetic pastes. A callback-relative delay does not reliably outperform the same time spent after the effect check. Neither delay proves that the target handled the key. The current policy is **not** proven safe either.

## Matched comparison

[Headless experiment](../../../native/engine/Tests/EngineTests/PasteRestoreProbeTests.swift). Half the cases are ordinary 10 ms pastes. In the other half a competing reader takes plain text at 2 ms, an unrelated trusted notification arrives at 5 ms, and the engine sees it at 27 ms. A non-inserting request (cached plain or fresh HTML) starts at 10/30/45 ms and spans 0/30 ms if visible. The target looks up plain text either 2.5–47.5 ms in 5 ms steps after that scheduled completion (paired), or at the same set of times crossed independently with every request (independent). These are stress cases, **not incident rates**.

All policies retain the normal stage checks. Rolling waits through active requests, at least 50 ms from post and 25 ms from the latest successful completion of this item. Failed requests release activity without renewing quiet. Extra waits stop on ownership loss, request deadline or 150 ms from post. Both fixed controls match rolling's mean time exactly before rounding: a floor from post, or a constant addition after the effect check. No copy or timeout in this matrix; all restores succeeded. Every reply was confirmed, so **every previous-item insertion was a false confirmation**, all other insertions exact.

| Policy | Previous / 240 paired | Previous / 1,440 independent | Mean / p95 ms | Paired FIFO >60 ms |
| --- | ---: | ---: | ---: | ---: |
| Current | 114 | 684 | 18.50 / 27 | 0 |
| Fixed post floor | 82 | 492 | 55.21 / 55.21 | 0 |
| Fixed +36.71 ms after effect | 66 | 396 | 55.21 / 63.71 | 120 |
| Rolling | 72 | 441 | 55.21 / 85 | 40 |

Time here is simultaneously board exposure, reply latency and serial occupancy: a second paste arriving at the first post waits that long. Rolling beats fixed-after-effect on paired HTML (27 vs 33 misses), loses on cached plain (45 vs 33). A 50 ms quiet interval wins paired overall (45 vs 50) but loses independent (351 vs 300), p95 110 vs 74.83 ms. Assuming **every** repeat read re-arms, 25 ms quiet wins narrowly (54 vs 58 paired, 342 vs 348 independent), but also waits after the target; paired mean rises to 63.54 ms, p95 to 102.5 ms. Re-arming is a counterfactual, not an AppKit observation.

## Separate failure checks

- A newer copy at 38 ms during an outstanding request ends the extra hold; restore skips on changed ownership. Current already restored at 27 ms. All preserve the new copy **and** the delayed key inserts it. A copy at 15 ms blocks every restore.
- A failed outer callback spanning a successful inner one holds rolling to 95 ms, enough for a 90 ms target. A failed repeat alone buys no quiet. A completion after the cap on line A does not extend B.
- With two distinct lines and late A, current inserts B for A and the previous item for B. Rolling avoids both but inserts A after Return. Both answer `typeUnconfirmed`, occupying 1,060 / 1,150 ms including final polling; a 60 ms fixed post floor gets both right in 145 ms. A stop at the next input gate or a short deadline withholds the next key, not the restore or the already-posted key's late effect.
- **Negative control:** if only the first post-restore field read releases the queued key, every policy inserts the previous item. Read-back rejects it but cannot undo it. A first lookup at 2,010 ms also misses every policy's read budget.

## Scope and reproduction

Real `runPaste`, local lazy items, `PasteEffect`, Return settle and `TypeReadback`; fake board, field and posts. A virtual queue drives independent events through waits and past reply; ties run before restore. The real semaphore is polled at zero after advancing the first-read budget in the post seam, so internal post/read diagnostic durations are **not** measured. Occupancy excludes activation, real scheduling and lock overhead. This cannot establish app timing, provider caching/re-entry, stale item lifetime, real contention or risk on TextEdit, Chrome or Electron. Before reconsidering, measure actual synthetic insertions and cost on isolated hosted fixtures; never treat quiet as release acknowledgement.

From the repo root on macOS, in a subshell:

```sh
(
  scratch=$(mktemp -d) || exit 1
  trap 'rm -rf "$scratch"' EXIT
  export HOME="$scratch" CFFIXED_USER_HOME="$scratch"
  swift test --package-path native/engine --scratch-path "$scratch/build" --jobs 4 --filter PasteRestoreProbeTests
)
```
