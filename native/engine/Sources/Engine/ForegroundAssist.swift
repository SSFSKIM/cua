import AppKit
import ApplicationServices
import Foundation

// Route 4, the foreground assist (the spec's Design, "Input" route 4; cua's own, the vendor has no such route): activate
// the app, post, then restore the previously frontmost app and its key window. It exists so an app whose background
// delivery fails (a canvas app) still works, and is reachable only through the owner's per-app override
// (`routes: {<bundle id>: 4}` in engine.json, Config.swift): the engine never chooses it on its own. Every result it
// carries reports `inputRoute: 4`, which the non-interference metric counts as a failure outside an owner-accepted
// family. The activation is the engine's own doing, never an intervention: no tapped user event is attributed for it.
//
// The app is activated through the same seam route 3 re-activates the user's app with (ActivationSystem), and must be
// frontmost within `foregroundWaitMs`, polled at route 3's sampling step; an app that does not come to the front is
// refused as activationFailed with nothing delivered. Whatever happens after the activation, the user's app is
// re-activated and its key window raised again, and the restore is checked the same way: a user's app that is not
// frontmost again within the bound fails the action as foregroundRestoreFailed, after the click was posted (its input
// meta says so), since the user is left looking at another app. Whether the user's key window came back after the raise
// is read again after the restore and reported (`keyWindowRestored` in the input meta), not enforced: a window that
// refuses the raise leaves the user's app in front with another key window, which the harness's route-4 cell reads.
//
// #655: while the app is in front, the person's keys go to it, and the intervention guard sees only events attributed
// to a driven app (typing in their own app before the activation is not), from a listen-only tap (a key it sees has
// already landed). So before anything is activated the machine must be idle of the person's presses: a key down or a
// mouse button down anywhere within `foregroundPressIdleMs` refuses the action as still interacting, nothing activated
// or posted. The same reading is taken again once the app is in front, just before the events; a press since refuses
// the click unposted (the restore still runs). Both readings ride in the input meta (`foregroundIdle`). An app already
// frontmost takes neither: nothing is activated, and the person's keys were going to it already.

/// How long route 4 waits for the activated app, and for the user's app on the restore, to be frontmost: route 3's
/// guard bound.
let foregroundWaitMs: Double = activationGuardTimeoutMs

/// How long the machine must have gone without a key down or a mouse button down before route 4 activates an app, and
/// again before it posts: a typist's gap between keys is well under a second, so a second without a press is a pause
/// (#655's starting proposal, until a measurement of typing gaps sets it).
let foregroundPressIdleMs: Double = 1_000

/// Route 4's machine-wide idle readings (#655), in milliseconds since the person's last key down or mouse button down:
/// before the activation, and once the app was in front just before the events (nil when it was not reached).
struct ForegroundIdleRecord: Equatable {
  let beforeActivationMs: Int
  var beforePostMs: Int?

  var wire: [String: Any] {
    var wire: [String: Any] = ["beforeActivationMs": beforeActivationMs]
    if let beforePostMs { wire["beforePostMs"] = beforePostMs }
    return wire
  }
}

/// Route 4's refusal while the person is pressing keys or buttons on the Mac (#655): the vendor's "still interacting"
/// opening and instruction, so every reader that tells the two userIntervened answers apart reads it as that one, with
/// what route 4 did. `activated`: the press came once the app was in front, where it may have reached the app.
func stillPressing(_ app: String, activated: Bool) -> EngineError {
  let what = activated
    ? "a key or mouse button was pressed while '\(app)' was in front for its foreground click, so the click was not posted, and that press may have reached '\(app)'"
    : "a key or mouse button was pressed on this Mac within the last \(Int(foregroundPressIdleMs)) ms, so '\(app)' was not brought to the front for its foreground click"
  return Interruption(phase: .beforeAction, sentence: "The user is still interacting with '\(app)' or another app: \(what). Wait 5 seconds and retry.").error
}

/// One action's foreground assist for the bound app `appPid` (the app, not a panel's serving process, is activated).
final class ForegroundAssist {
  let appPid: pid_t
  /// The request's own app string, which the refusal names.
  let app: String
  private let system: ActivationSystem
  /// After `run`: whether the user's key window is the one it was before the activation (by window number), read after
  /// the restore's raise; nil when no restore ran or the user's key window could not be read before the activation.
  private(set) var keyWindowRestored: Bool?
  /// After `run`: the idle readings it took; nil when the app was already frontmost and none was taken.
  private(set) var idle: ForegroundIdleRecord?

  init(appPid: pid_t, app: String, system: ActivationSystem = ActivationSystem()) {
    self.appPid = appPid
    self.app = app
    self.system = system
  }

  /// Brings the app to the front, runs `deliver` (the action's events) while it is there, then restores the user's app
  /// and window. An app already frontmost is neither activated nor restored. A failed delivery's error comes first; a
  /// restore that did not take is reported after a delivery that succeeded.
  func run(_ deliver: () throws -> Void) throws {
    let previous = system.frontmost()
    guard let previous, previous != appPid else {
      try deliver()
      return
    }
    let beforeActivation = pressIdleMs()
    idle = ForegroundIdleRecord(beforeActivationMs: beforeActivation)
    guard Double(beforeActivation) >= foregroundPressIdleMs else { throw stillPressing(app, activated: false) }
    let userWindow = system.userWindow(previous)
    let delivered = Result {
      _ = system.reactivate(appPid)
      guard comesToFront(appPid) else {
        throw EngineError(name: "activationFailed",
                          "The action was not performed: the app did not come to the front for its foreground click within 1 s, and the frontmost app was restored. Nothing was clicked; try again.")
      }
      let beforePost = pressIdleMs()
      idle?.beforePostMs = beforePost
      guard Double(beforePost) >= foregroundPressIdleMs else { throw stillPressing(app, activated: true) }
      try deliver()
    }
    let restored = restore(previous, window: userWindow?.element)
    readKeyWindow(previous, before: userWindow?.id)
    try delivered.get()
    guard restored else {
      throw EngineError(name: "foregroundRestoreFailed",
                        "The click was posted with the app in front, but the app that was frontmost before could not be brought back within 1 s; the user may be left looking at this app. Do not repeat the click.")
    }
  }

  /// Milliseconds since the person's last press machine-wide, whole, capped so a never-pressed reading stays an Int.
  private func pressIdleMs() -> Int {
    Int(min(system.secondsSincePress() * 1000, Double(Int32.max)).rounded(.down))
  }

  /// Polls the frontmost app until it is `pid`, for at most `foregroundWaitMs`.
  private func comesToFront(_ pid: pid_t) -> Bool {
    let started = system.now()
    while system.frontmost() != pid {
      guard system.now() - started < foregroundWaitMs else { return false }
      system.sleep(activationGuardSampleMs)
    }
    return true
  }

  /// The user's app frontmost again, and its key window on top; answers whether the app is frontmost again in time.
  private func restore(_ previous: pid_t, window: AXUIElement?) -> Bool {
    if system.frontmost() != previous { _ = system.reactivate(previous) }
    let restored = comesToFront(previous)
    if let window { system.raise(window) }
    return restored
  }

  /// Whether the user's app's key window after the restore is `before` (the one read before the activation).
  private func readKeyWindow(_ previous: pid_t, before: CGWindowID?) {
    guard let before else { return }
    keyWindowRestored = system.userWindow(previous)?.id == before
  }
}
