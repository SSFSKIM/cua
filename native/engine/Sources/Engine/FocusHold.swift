import ApplicationServices
import Foundation

// The focus hold (the Decision Log's 2026-10-22 entry "route 3 for key equivalents and element actions", amending M2a's
// route table): route 3's activation for an element's own action or attribute write (a click by AXPress or AXPick,
// set_value, select_text, perform_secondary_action) and for a ⌘ chord, taken when the app does not believe it has focus.
//
// Held across the interaction, as the vendor's SyntheticAppFocusEnforcer holds its believed-active state: the enforcer
// is created at the first element interaction, and once the app believes itself active nothing re-activates it or
// withdraws it until the controller's lifecycle ends (R/F-helper-logic.md §5.1, §5.5, §16.9 item 6;
// R/sky-behaviour.md §12 and §23 item 18). So the first such action of a connection on an app runs the activation with
// its guard (the time rides in the meta as `activationGuardMs`), and the actions after it run inside it. A process
// serving a panel of the app is activated in its own process, under the same hold.
//
// The release points are cua's, since the vendor's only one is its controller's lifecycle end (instance removal, app
// termination, an AppModify deactivate whose trigger was not read): the hold ends, with route 3's deactivation (subtype
// 2, only when the app believes itself active but is not), when the connection closes (the vendor's instance removal);
// before the first request on the connection aimed at another app (the conservative reading of a silent vendor); and
// after `focusHoldIdleMs` with no request observing or acting on the held app (the menu span's bound; the vendor has
// none). An action after a release activates again. The activation is the process's: HeldActivations shares one among
// every connection's holds, menu spans and per-action activations (a synthesized click's, a drag's, a paste's, each
// leased for its action), and the last holder's release withdraws it, so neither a click amid the interaction nor a
// hold ending mid-click withdraws an activation the other relies on. A real activation or deactivation of the held app
// (the user brings it forward or leaves it) makes the hold stale (HeldActivations, observed through the workspace's
// notifications), and the next action re-establishes it with its guard.

/// How long a focus hold outlasts the last request that observed or acted on its app: the menu span's 120 s, which a
/// model's turn between two actions on the app should not outlast. A release costs only a re-activation at the next
/// action (its hooks fire again), not the action.
let focusHoldIdleMs: Double = 120_000

/// The processes one focus hold holds, each with its release; the hold's own release releases them all, from the
/// connection's thread or the idle bound's timer.
final class HeldProcesses: @unchecked Sendable {
  private let lock = NSLock()
  // A handoff drains only this process, never an unrelated helper's share.
  // A close racing the drain joins it even if it already removed the lease.
  private final class Lease {
    private let lock = NSLock()
    private var release: (() -> Bool)?
    let generation: ActivationGeneration
    init(_ generation: ActivationGeneration, _ release: @escaping () -> Bool) {
      self.generation = generation
      self.release = release
    }
    var live: Bool { lock.withLock { release != nil } }
    @discardableResult func end() -> Bool {
      lock.withLock {
        defer { release = nil }
        guard release?() == false else { return true }
        // A peer can drain this lease directly, bypassing releaseAll and the span.
        generation.cleanup?.uncertain()
        NativeStop.current?.cleanup.uncertain()
        return false
      }
    }
  }
  private var releases: [pid_t: Lease] = [:]

  func contains(_ pid: pid_t) -> Bool {
    lock.lock()
    defer { lock.unlock() }
    return releases[pid]?.live == true
  }

  func add(_ pid: pid_t, generation: ActivationGeneration = ActivationGeneration(), release: @escaping () -> Bool) {
    let lease = Lease(generation, release)
    lock.withLock { releases[pid] = lease }
    AppRequest.current?.park(lease, pid: pid) { [weak lease] in lease?.end() }
  }

  /// Release just this invocation's shares. End the span when it lost its last one.
  func stop(_ cleanup: NativeCleanup) -> Bool {
    let all = lock.withLock { Array(releases.values) }
    let matching = all.filter { $0.generation.cleanup === cleanup }
    for lease in matching { lease.end() }
    return !matching.isEmpty && !all.contains { $0.live }
  }

  /// Releases every process; false when a deactivation that was due could not post.
  func releaseAll() -> Bool {
    lock.lock()
    let all = releases
    releases = [:]
    lock.unlock()
    return all.values.reduce(true) { $1.end() && $0 }
  }
}

/// Whether a request aimed at `app` ends the connection's hold on `heldApp` before it runs: one aimed at another app does;
/// one aimed at no app (list_apps) does not.
func focusHoldEndsBefore(app: String?, heldApp: String?) -> Bool {
  guard let app, let heldApp else { return false }
  return app != heldApp
}

/// The methods whose request on the held app restarts the idle bound: its observation and every input method.
/// resolve_app and list_apps act on nothing.
private let focusHoldRenewingMethods: Set<String> = ["get_app_state", "click", "press_key", "type_text", "paste", "set_value",
                                                     "select_text", "perform_secondary_action", "scroll", "drag"]

func focusHoldRenews(method: String, app: String?, heldApp: String?) -> Bool {
  app != nil && app == heldApp && focusHoldRenewingMethods.contains(method)
}

/// Holds route 3's activation of `pid` for the connection's interaction with `app`: nothing when the hold already has
/// the process; else the process's held activation acquired (HeldActivations: the in-flight intervention check under its
/// lock first, then `activation()`'s run with its guard time into `meta`, or another holder's shared), joining the
/// connection's hold on the app or starting a new one, which releases a hold on another app first. A user event or a
/// failed guard (activationFailed, the activation undone) throws with nothing held.
func holdFocus(app key: String, pid: pid_t, connection: ConnectionState, activations: HeldActivations,
               activation: () -> FakeActivation, beforeActivating: () throws -> Void, meta: inout InputMeta) throws {
  let joining = connection.focusHold.app == key
  if joining && connection.focusHeld.contains(pid) {
    // Held already; re-established when a real activation cycle cleared it since, and its arm consumed if still set.
    try activations.refresh(pid: pid, watches: connection.afterAction, beforeActivating: beforeActivating, make: activation, meta: &meta)
    return
  }
  let generation = ActivationGeneration()
  let release = try activations.acquire(pid: pid, holder: ActivationHolder(connection: connection.id, generation: generation), watches: connection.afterAction,
                                        beforeActivating: beforeActivating, make: activation, meta: &meta)
  if joining {
    connection.focusHeld.add(pid, generation: generation, release: release)
    return
  }
  let processes = HeldProcesses()
  processes.add(pid, generation: generation, release: release)
  connection.focusHeld = processes
  connection.focusHold.hold(app: key) { processes.releaseAll() }
}

extension ConnectionState {
  /// The hold ends: every process it holds released.
  func endFocusHold() { focusHold.end() }
}

extension Engine {
  /// An element action's route: 3 when the process serving the element does not believe it has focus, unless the
  /// connection's recorded menu of the app already holds its activation (MenuSpan.swift).
  func actionRoute(for target: ElementTarget, app: ResolvedApp, connection: ConnectionState) -> InputRoute {
    actionRoute(owner: target.owner, app: app, connection: connection)
  }

  /// `actionRoute(for:)` for the element served by `owner`.
  func actionRoute(owner: pid_t, app: ResolvedApp, connection: ConnectionState) -> InputRoute {
    elementActionRoute(believesFocus: ActivationSystem().believesItHasFocus(owner), insideHeldMenu: connection.menuSpan.app == app.key)
  }

  /// The focus hold for an element action: the process serving the element, activated for the element's own window (a
  /// panel's is its serving process's; the app's primary window when it has none), the user's window kept on top by
  /// AXRaise as route 3's clicks keep it.
  func holdElementFocus(_ target: ElementTarget, app: ResolvedApp, appPid: pid_t, guarding: InterventionGuard,
                        context: ExecutionContext, meta: inout InputMeta) throws {
    try holdElementFocus(element: target.element, owner: target.owner, app: app, appPid: appPid, guarding: guarding, context: context, meta: &meta)
  }

  /// `holdElementFocus` for `element`, served by `owner`.
  func holdElementFocus(element: AXUIElement, owner: pid_t, app: ResolvedApp, appPid: pid_t, guarding: InterventionGuard,
                        context: ExecutionContext, meta: inout InputMeta) throws {
    try holdingFocus(pid: owner, app: app, guarding: guarding, context: context, meta: &meta) {
      if let window = elementAttribute(element, kAXWindowAttribute) {
        return FakeActivation(pid: owner, appPid: appPid, window: window)
      }
      let application = prepare(AXUIElementCreateApplication(appPid))
      return FakeActivation(pid: owner, appPid: appPid, window: primaryWindow(of: application) ?? application)
    }
  }

  /// The focus hold for a key equivalent: the app, activated for its primary window, as paste's activation is.
  func holdKeyFocus(_ app: ResolvedApp, pid: pid_t, application: AXUIElement, guarding: InterventionGuard,
                    context: ExecutionContext, meta: inout InputMeta) throws {
    try holdingFocus(pid: pid, app: app, guarding: guarding, context: context, meta: &meta) {
      FakeActivation(pid: pid, window: primaryWindow(of: application) ?? application)
    }
  }

  private func holdingFocus(pid: pid_t, app: ResolvedApp, guarding: InterventionGuard, context: ExecutionContext, meta: inout InputMeta,
                            activation: () -> FakeActivation) throws {
    meta.inputRoute = .activation
    try holdFocus(app: app.key, pid: pid, connection: context.connection, activations: heldActivations, activation: activation,
                  beforeActivating: guarding.checkInFlight, meta: &meta)
  }
}
