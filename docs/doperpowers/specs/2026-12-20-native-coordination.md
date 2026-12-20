# Coordinating native work on a shared Mac

Parent: `2026-10-18-own-native-engine-design.md` (#117) and `2026-10-14-own-repl-host-design.md` (#116). Baseline `c72858f25`, including `2026-12-20-held-input-design.md`. These are three independent follow-ups, not a new backend or an engine switch.

## Purpose and parent acceptance

A host should be able to distinguish whose actions might still affect an app. Looking up available apps must not leave a browser user waiting indefinitely. Any change to the lifetime of the user's clipboard needs evidence of what actually reached the target, not just a callback. These are separate deliverables: an ownership/stop contract, a bounded discovery implementation and a controlled restore experiment. None depends on adoption of a speculative clipboard policy.

The integration check is a browser inventory during a slow native lookup, followed by cancellation or teardown. Tabs and the native lookup error must be usable without the delayed result changing another request's metadata, task ownership or cleanup. No new observers of the person's clipboard, desktop activity, window titles or page contents. A stopped task may still owe restoration; it cannot be declared clean merely because the client stopped listening.

## Children and order

**O — App ownership and stop (#724, relevant part of #369), spec.** Define trusted attribution of native work, conflict handling for concurrent sessions, stop scope and observable release. Prove with two connections, interruption during a mutating sequence and late replies after handoff. The owner chose protection during an action and its cleanup, not a task-long lock. After another session acts on the app, observe it again before acting. Stop revokes native actions of the cancelled call, including pending ones, not its computation, other calls or the whole task. A cancellation request and an acknowledged end are separate facts. A host UI, automatic turn hooks and control of other devices are not included by implication. No dependency on P or D.

**P — Paste restore (#256), spike.** Compare current behavior with fixed and read-relative delays using an independent clock, synthetic previous and newer copies, observers, concurrent or cached reads and a busy target. Score what was inserted, confirmation, ownership, exposure time and queue delay. Record promote/discard and limitations. No shipping change or live clipboard access in this experiment. No prerequisites.

**D — Discovery (#725, bounded discovery only), direct.** When a browser surface is available, a slow macOS application list must not prevent `getState()` returning the browser inventory and an actionable partial error after a five-second native budget. Share concurrent work only within the correct client. Preserve explicit `listApps()`, native-only and Linux behavior. Verify late responses, rejection, teardown and a subsequent call. No dependency on O or P.

## Shared contracts

- **X1 (O/D):** Lookup is not authority to act. D owns the native lookup's budget and result; O owns cancellation and the lifetime of effects. An abandoned lookup never earns an input reservation or discharges an outstanding one. A timeout on discovery must not tear down someone else's action.
- **X2 (O/P):** A request to stop prevents new input, not the cleanup owed by effects already sent. P's synthetic results cannot be treated as production release acknowledgement. O retains the actual clipboard ownership check, ordered restoration and uncertainty reporting.

## Verification and tracking

Keep the production changes independent of probes. Architecture review for O; focused review of D with the real worker's completion semantics, hosted PR checks for shipping changes. Check both interfaces above before claiming integration. All child baselines are the shipped tree; record any later contract revisions affecting work already under way.

| Child | Base | Artifact | Status |
| --- | --- | --- | --- |
| O | c72858f25 | #724 / #369 | Design |
| P | c72858f25 | #256 | Synthetic comparison |
| D | c72858f25 | #725 | Bounded lookup |

## Outcomes & Retrospective

Pending the child evidence and integration check.
