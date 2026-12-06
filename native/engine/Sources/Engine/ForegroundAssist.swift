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
// meta says so), since the user is left looking at another app; after a delivery that failed, that error is answered
// with the restore's failure said at its end, never hidden behind it. Whether the user's key window came back after the raise
// is read again after the restore and reported (`keyWindowRestored` in the input meta), not enforced: a window that
// refuses the raise leaves the user's app in front with another key window, which the harness's route-4 cell reads.
//
// #655: while the app is in front, the person's keys go to it, and the intervention guard sees only events attributed
// to a driven app (typing in their own app before the activation is not), from a listen-only tap (a key it sees has
// already landed). So the machine must be idle of the person's presses: a key down or a mouse button down anywhere
// within `foregroundPressIdleMs` refuses the action as still interacting. It is read before the user's window is (an
// Accessibility read, which may block up to its timeout) and again immediately before the activation, nothing activated
// or posted on a refusal; then once more at the posting boundary, by the delivery itself once only the events' posting
// is left (`run`'s `beforePosting`), where a press since refuses the events unposted, the activation named as the step
// taken, and the restore still runs. Whatever the delivery reads over Accessibility (a coordinate click's frame) is read
// before the activation, so the app is in front for no longer than the posting needs. The readings ride in the input
// meta (`foregroundIdle`). An app already frontmost takes none: nothing is activated, and the person's keys were going
// to it already.

/// How long route 4 waits for the activated app, and for the user's app on the restore, to be frontmost: route 3's
/// guard bound.
let foregroundWaitMs: Double = activationGuardTimeoutMs

/// How long the machine must have gone without a key down or a mouse button down before route 4 activates an app, and
/// again before it posts: a typist's gap between keys is well under a second, so a second without a press is a pause
/// (#655's starting proposal, until a measurement of typing gaps sets it).
let foregroundPressIdleMs: Double = 1_000

/// Route 4's machine-wide idle readings (#655), in milliseconds since the person's last key down or mouse button down:
/// the last before the activation, and the one at the posting boundary once the app was in front (nil when not reached).
struct ForegroundIdleRecord: Equatable {
  var beforeActivationMs: Int
  var beforePostMs: Int?

  var wire: [String: Any] {
    var wire: [String: Any] = ["beforeActivationMs": beforeActivationMs]
    if let beforePostMs { wire["beforePostMs"] = beforePostMs }
    return wire
  }
}

/// Route 4's refusal while the person is pressing keys or buttons on the Mac (#655): the vendor's "still interacting"
/// opening and instruction, so every reader that tells the two userIntervened answers apart reads it as that one, with
/// what route 4 did. `activated`: the press came once the app was in front, where it may have reached the app; the
/// events were not posted, and the answer is a stop part-way after the activation (`InputEffect.foregroundActivation`,
/// which the input meta adds).
func stillPressing(_ app: String, activated: Bool) -> EngineError {
  let what = activated
    ? "a key or mouse button was pressed while '\(app)' was in front for its foreground click, so no pointer event was posted, and that press may have reached '\(app)'"
    : "a key or mouse button was pressed on this Mac within the last \(Int(foregroundPressIdleMs)) ms, so '\(app)' was not brought to the front for its foreground click"
  return Interruption(phase: activated ? .inFlight : .beforeAction,
                      sentence: "The user is still interacting with '\(app)' or another app: \(what). Wait 5 seconds and retry.").error
}

/// Said at the end of a failed delivery's answer when the user's app did not come back either.
let foregroundRestoreFailedNotice = "The app that was frontmost before could not be brought back within 1 s; the user may be left looking at this app."

extension EngineError {
  /// The same answer with `sentence` at its end, its code, name and members kept: a userIntervened account's as its
  /// notice (kept through every restatement, as `keyInputError`'s), any other's appended to its message.
  func ending(with sentence: String) -> EngineError {
    guard var account = interruption else { return EngineError(code: code, errorName: errorName, message: "\(message) \(sentence)", extra: extra) }
    account.notice = [account.notice, sentence].compactMap { $0 }.joined(separator: " ")
    return account.restating(self, adding: [])
  }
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
  /// Whether `run` activated the app (a step that may have taken effect, `InputEffect.foregroundActivation`).
  private(set) var activated = false
  /// After `run`: whether the user's app was frontmost again within the bound; nil when no restore ran. Carried in the
  /// input meta (`foregroundRestored`), value-free, so a reader that withholds the message (the secret wrapper) still
  /// knows the user may be left in front of this app.
  private(set) var restored: Bool?

  init(appPid: pid_t, app: String, system: ActivationSystem = ActivationSystem()) {
    self.appPid = appPid
    self.app = app
    self.system = system
  }

  /// Brings the app to the front, runs `deliver` (the action's events) while it is there, then restores the user's app
  /// and window. `deliver` calls the check it is given (`beforePosting`) once only its events' posting is left: the
  /// last idle reading, which throws before any of them goes out. An app already frontmost is neither activated nor
  /// restored, and its check passes. A failed delivery's error comes first, ending with the restore's failure when the
  /// restore did not take either; a restore that did not take is reported after a delivery that succeeded.
  func run(_ deliver: (_ beforePosting: () throws -> Void) throws -> Void) throws {
    let previous = system.frontmost()
    guard let previous, previous != appPid else {
      try deliver {}
      return
    }
    try refuseWhilePressing()  // before the user's window is read: a refusal reads nothing of it
    let userWindow = system.userWindow(previous)
    try refuseWhilePressing()  // again immediately before the activation, after that read's wait
    activated = true
    let delivered = Result {
      _ = system.reactivate(appPid)
      guard comesToFront(appPid) else {
        throw EngineError(name: "activationFailed",
                          "The action was not performed: the app did not come to the front for its foreground click within 1 s. Nothing was clicked; try again.")
      }
      try deliver {
        let beforePost = pressIdleMs()
        idle?.beforePostMs = beforePost
        guard Double(beforePost) >= foregroundPressIdleMs else { throw stillPressing(app, activated: true) }
      }
    }
    let restored = restore(previous, window: userWindow?.element)
    self.restored = restored
    readKeyWindow(previous, before: userWindow?.id)
    if case .failure(let error) = delivered {
      guard !restored, let error = error as? EngineError else { throw error }
      throw error.ending(with: foregroundRestoreFailedNotice)
    }
    guard restored else {
      throw EngineError(name: "foregroundRestoreFailed",
                        "The click was posted with the app in front, but the app that was frontmost before could not be brought back within 1 s; the user may be left looking at this app. Do not repeat the click.")
    }
  }

  /// A reading before the activation, recorded as the latest one; throws the refusal when it is under the bound.
  private func refuseWhilePressing() throws {
    let ms = pressIdleMs()
    if idle == nil { idle = ForegroundIdleRecord(beforeActivationMs: ms) } else { idle?.beforeActivationMs = ms }
    guard Double(ms) >= foregroundPressIdleMs else { throw stillPressing(app, activated: false) }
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
