import AppKit
import CoreGraphics
import Foundation
import XCTest
@testable import Engine

// M2a.1's routes (the own native engine spec, Design "Input" route 4; Interfaces, InputRoute and the input meta): route
// 4, the foreground assist, reachable only through the owner's per-app override; `routeAdvice` after route 3's guard has
// failed three actions in a row for an app; the intervention check between the activation and the click's events; and
// the new meta keys. Everything runs over the recorded seam: nothing is posted, activated or raised.

// MARK: The route choice with the override

final class RouteFourChoiceTests: XCTestCase {
  func testRouteFourIsFourOnTheWire() {
    XCTAssertEqual(String(data: encodeJSON(["r": InputRoute.foreground.wire])!, encoding: .utf8), #"{"r":4}"#)
  }

  func testOnlyAnAppTheOwnerNamedGetsRouteFour() {
    let routes = ["com.example.canvas": 4]
    XCTAssertTrue(routeFourOverride("com.example.canvas", routes: routes))
    XCTAssertFalse(routeFourOverride("com.apple.TextEdit", routes: routes))
    XCTAssertFalse(routeFourOverride(nil, routes: routes), "an app without a bundle id is never named")
    XCTAssertFalse(routeFourOverride("com.example.canvas", routes: [:]))
  }

  func testTheOverrideTurnsEverySynthesizedClickIntoRouteFourAndLeavesRouteOneAlone() throws {
    XCTAssertEqual(synthesizedClickRoute(forced: nil, foreground: false), .activation)
    XCTAssertEqual(synthesizedClickRoute(forced: nil, foreground: true), .foreground)
    XCTAssertEqual(synthesizedClickRoute(forced: .plainPost, foreground: true), .plainPost, "a spike cell's forced route wins")
    XCTAssertEqual(coordinateClickRoute(forced: nil, foreground: true), .foreground)
    XCTAssertEqual(coordinateClickRoute(forced: nil), .activation)
    let synthesized = synthesizedClickRoute(forced: nil, foreground: true)
    XCTAssertEqual(try elementClickPlan(forced: nil, button: .right, count: 1, role: "AXButton", actions: ["AXPress"], synthesized: synthesized) { .element },
                   .synthesized(.foreground))
    XCTAssertEqual(try elementClickPlan(forced: nil, button: .left, count: 1, role: "AXButton", actions: ["AXPress"], synthesized: synthesized) { .element },
                   .action("AXPress"), "an advertised action needs no front: route 1 stays")
  }
}

// MARK: Route 4's delivery

final class ForegroundAssistTests: XCTestCase {
  private let target: pid_t = 990_021, user: pid_t = 990_022
  private let frame = CGRect(x: 80, y: 60, width: 610, height: 860)

  private func clickTarget() -> ClickTarget {
    ClickTarget(point: CGPoint(x: 300, y: 400), windowFrame: frame, windowID: 41, pid: target)
  }

  private func meta() -> InputMeta {
    InputMeta(ExecutionContext(connection: ConnectionState(id: 1, fd: -1), receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
  }

  /// Activate the app, post, then restore the previously frontmost app and its key window (Design, route 4).
  func testTheAppIsBroughtToTheFrontThenTheUsersAppAndWindowAreRestored() throws {
    let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
    var order: [String] = []
    try ForegroundAssist(appPid: target, app: "x", system: seam.system).run { _ in
      order.append("deliver with \(seam.frontmost.map(String.init) ?? "none") in front")
    }
    XCTAssertEqual(order, ["deliver with \(target) in front"])
    XCTAssertEqual(seam.reactivated, [target, user], "the app, then the user's app again")
    XCTAssertEqual(seam.frontmost, user)
    XCTAssertEqual(seam.raises, 1, "the user's key window raised again")
  }

  /// The key window read again after the restore (tech-debt-tracker's route-4 row): the same window reads restored,
  /// another or none reads not restored; the meta carries it, on a restore failure too.
  func testTheUsersKeyWindowIsReadAgainAfterTheRestoreAndReported() throws {
    let same = GuardSeam(frontmost: user, reactivationTakesFront: true)
    let assist = ForegroundAssist(appPid: target, app: "x", system: same.system)
    try assist.run { _ in }
    XCTAssertEqual(assist.keyWindowRestored, true)

    for after in [CGWindowID(43), nil] {
      let other = GuardSeam(frontmost: user, reactivationTakesFront: true)
      other.keyWindowAfterFirstRead = after
      var meta = meta()
      try deliverClick(clickTarget(), route: .foreground, button: .left, count: 1, activation: nil,
                       foreground: ForegroundAssist(appPid: target, app: "x", system: other.system), targetActive: { true }, post: other.system.post, meta: &meta)
      XCTAssertEqual(meta.keyWindowRestored, false)
      XCTAssertEqual(meta.wire["keyWindowRestored"] as? Bool, false)
    }

    let failing = GuardSeam(frontmost: user, reactivationTakesFront: true)
    failing.reactivationRefused = [user]
    var meta = meta()
    XCTAssertThrowsError(try deliverClick(clickTarget(), route: .foreground, button: .left, count: 1, activation: nil,
                                          foreground: ForegroundAssist(appPid: target, app: "x", system: failing.system), targetActive: { true },
                                          post: failing.system.post, meta: &meta))
    XCTAssertEqual(meta.keyWindowRestored, true, "read after a restore that failed its activation check too")
  }

  /// No restore ran (the app was in front already) or no key window was read before: nothing is reported.
  func testNoRestoreReportsNoKeyWindow() throws {
    let inFront = GuardSeam(frontmost: target, reactivationTakesFront: true)
    let assist = ForegroundAssist(appPid: target, app: "x", system: inFront.system)
    try assist.run { _ in }
    XCTAssertNil(assist.keyWindowRestored)
    var meta = meta()
    try deliverClick(clickTarget(), route: .activation, button: .left, count: 1, activation: nil, targetActive: { true },
                     post: inFront.system.post, meta: &meta)
    XCTAssertNil(meta.wire["keyWindowRestored"], "only route 4 reports it")
  }

  func testAnAppAlreadyInFrontIsNeitherActivatedNorRestored() throws {
    let seam = GuardSeam(frontmost: target, reactivationTakesFront: true)
    var delivered = 0
    try ForegroundAssist(appPid: target, app: "x", system: seam.system).run { _ in delivered += 1 }
    XCTAssertEqual(delivered, 1)
    XCTAssertEqual(seam.reactivated, [])
    XCTAssertEqual(seam.raises, 0)
  }

  /// An app that never comes to the front is refused as activationFailed with nothing delivered, and the user's app is
  /// restored.
  func testAnAppThatNeverComesToTheFrontIsRefusedAndNothingIsDelivered() {
    let seam = GuardSeam(frontmost: user, reactivates: false)
    var delivered = 0
    XCTAssertThrowsError(try ForegroundAssist(appPid: target, app: "x", system: seam.system).run { _ in delivered += 1 }) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, "activationFailed")
      XCTAssertTrue((error as? EngineError)?.message.contains("front") == true)
    }
    XCTAssertEqual(delivered, 0)
    XCTAssertEqual(seam.reactivated.first, target)
    XCTAssertGreaterThanOrEqual(seam.clock, foregroundWaitMs, "the wait is bounded")
    XCTAssertLessThan(seam.clock, foregroundWaitMs + 100)
  }

  func testADeliveryThatFailsStillRestoresTheUsersApp() {
    let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
    XCTAssertThrowsError(try ForegroundAssist(appPid: target, app: "x", system: seam.system).run { _ in throw userChanged("x") })
    XCTAssertEqual(seam.reactivated, [target, user])
  }

  /// The activation takes and the click is posted, but the user's app does not come back: the action fails
  /// foregroundRestoreFailed, within the bound, and its meta still says the click was posted.
  func testARestoreThatDoesNotTakeIsReportedWithTheClickPosted() {
    let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
    seam.reactivationRefused = [user]
    var meta = meta()
    XCTAssertThrowsError(try deliverClick(clickTarget(), route: .foreground, button: .left, count: 1, activation: nil,
                                          foreground: ForegroundAssist(appPid: target, app: "x", system: seam.system), targetActive: { true },
                                          post: seam.system.post, meta: &meta)) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, "foregroundRestoreFailed")
      XCTAssertTrue((error as? EngineError)?.message.contains("Do not repeat the click") == true)
    }
    XCTAssertEqual(seam.posts.map(\.kind), [.mouse(.leftMouseDown), .mouse(.leftMouseUp)])
    XCTAssertNotNil(meta.startedAt, "the click was posted")
    XCTAssertNotNil(meta.endedAt)
    XCTAssertEqual(meta.inputRoute, .foreground)
    XCTAssertEqual(seam.reactivated, [target, user])
    XCTAssertEqual(seam.raises, 1, "the user's window is still raised")
    XCTAssertGreaterThanOrEqual(seam.clock, foregroundWaitMs, "the restore's read is bounded")
    XCTAssertLessThan(seam.clock, foregroundWaitMs + 100)
  }

  /// The deferred settle is armed by what was posted, not by success: a click posted before route 4's restore failed
  /// arms it; a click refused before its events does not.
  func testAFailureAfterThePostingStillArmsTheSettleAndARefusalBeforeItDoesNot() {
    let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
    seam.reactivationRefused = [user]
    var meta = meta(), acted = 0
    XCTAssertThrowsError(try armingSettle(&meta, acted: { acted += 1 }) { meta in
      try deliverClick(clickTarget(), route: .foreground, button: .left, count: 1, activation: nil,
                       foreground: ForegroundAssist(appPid: target, app: "x", system: seam.system), targetActive: { true }, post: seam.system.post, meta: &meta)
    }) { error in XCTAssertEqual((error as? EngineError)?.errorName, "foregroundRestoreFailed") }
    XCTAssertNotNil(meta.startedAt)
    XCTAssertEqual(acted, 1, "the click changed the app: its next observation settles first")

    let refusing = GuardSeam(frontmost: user, reactivates: false)   // the app never comes to the front
    var refused = self.meta()
    XCTAssertThrowsError(try armingSettle(&refused, acted: { acted += 1 }) { meta in
      try deliverClick(clickTarget(), route: .foreground, button: .left, count: 1, activation: nil,
                       foreground: ForegroundAssist(appPid: target, app: "x", system: refusing.system), targetActive: { true }, post: refusing.system.post, meta: &meta)
    }) { error in XCTAssertEqual((error as? EngineError)?.errorName, "activationFailed") }
    XCTAssertNil(refused.startedAt)
    XCTAssertEqual(acted, 1, "nothing was posted: no settle")
  }

  /// A delivery that failed is the error reported, even when the restore did not take either.
  func testADeliverysFailureComesBeforeTheRestores() {
    let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
    seam.reactivationRefused = [user]
    XCTAssertThrowsError(try ForegroundAssist(appPid: target, app: "x", system: seam.system).run { _ in throw userChanged("x") }) { error in
      let error = error as? EngineError
      XCTAssertEqual(error?.errorName, "userIntervened")
      XCTAssertTrue(error?.message.hasPrefix(userChanged("x").message) == true, error?.message ?? "")
      XCTAssertTrue(error?.message.hasSuffix(foregroundRestoreFailedNotice) == true, "the restore's failure is said, not hidden")
      XCTAssertEqual(error?.interruption?.notice, foregroundRestoreFailedNotice, "kept through the meta's restatement")
    }
    let refusing = GuardSeam(frontmost: user, reactivates: false)
    XCTAssertThrowsError(try ForegroundAssist(appPid: target, app: "x", system: refusing.system).run { _ in }) { error in
      XCTAssertFalse((error as? EngineError)?.message.hasSuffix(foregroundRestoreFailedNotice) == true, "the user's app stayed in front")
    }
  }

  func testRouteFourPostsThePlainClickWhileTheAppIsInFront() throws {
    let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
    var meta = meta()
    var frontAtPost: [pid_t?] = []
    var system = seam.system
    let post = system.post
    system.post = { event, pid in frontAtPost.append(seam.frontmost); post(event, pid) }
    try deliverClick(clickTarget(), route: .foreground, button: .left, count: 1, activation: nil,
                     foreground: ForegroundAssist(appPid: target, app: "x", system: seam.system), targetActive: { true }, post: system.post, meta: &meta)
    XCTAssertEqual(seam.posts.map(\.kind), [.mouse(.leftMouseDown), .mouse(.leftMouseUp)], "no fake activation, no ⌘")
    XCTAssertEqual(seam.posts.compactMap(\.flags), [[], []])
    XCTAssertEqual(frontAtPost, [target, target])
    XCTAssertEqual(meta.inputRoute, .foreground)
    XCTAssertNotNil(meta.startedAt)
    XCTAssertEqual(seam.frontmost, user)
  }
}

// MARK: Route 4's machine-wide idle check (#655)

final class ForegroundIdleTests: XCTestCase {
  private let target: pid_t = 990_041, user: pid_t = 990_042
  private let frame = CGRect(x: 80, y: 60, width: 610, height: 860)

  private func click(_ seam: GuardSeam, system: ActivationSystem? = nil, beforePosting: () throws -> Void = {}, meta: inout InputMeta) throws {
    let system = system ?? seam.system
    try deliverClick(ClickTarget(point: CGPoint(x: 300, y: 400), windowFrame: frame, windowID: 41, pid: target),
                     route: .foreground, button: .left, count: 1, activation: nil,
                     foreground: ForegroundAssist(appPid: target, app: "/Applications/Discord.app", system: system),
                     targetActive: { true }, beforePosting: beforePosting, post: system.post, meta: &meta)
  }

  private func meta() -> InputMeta {
    InputMeta(ExecutionContext(connection: ConnectionState(id: 1, fd: -1), receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
  }

  /// A key down or a button press anywhere within the bound: refused as still interacting before anything is
  /// activated, read or posted; the reading rides in the meta, and the answer says the input was refused before its
  /// first step.
  func testARecentPressRefusesBeforeAnythingIsActivated() {
    for seconds in [0.0, 0.3, (foregroundPressIdleMs - 1) / 1000] {
      let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
      seam.secondsSincePress = seconds
      var meta = meta()
      XCTAssertThrowsError(try click(seam, meta: &meta)) { error in
        let error = withMeta(error as! EngineError, meta)
        XCTAssertEqual(error.errorName, "userIntervened")
        XCTAssertTrue(error.message.hasPrefix("The user is still interacting with '/Applications/Discord.app'"), error.message)
        XCTAssertTrue(error.message.contains("was not brought to the front"), error.message)
        XCTAssertTrue(error.message.hasSuffix("The requested input was refused before its first step."), error.message)
        let wire = error.extra["meta"] as? [String: Any]
        XCTAssertEqual((wire?["interruption"] as? [String: Any])?["phase"] as? String, "beforeAction")
        XCTAssertEqual((wire?["interruption"] as? [String: Any])?["effects"] as? [String], [])
        XCTAssertEqual(wire?["foregroundIdle"] as? [String: Int], ["beforeActivationMs": Int(seconds * 1000)])
      }
      XCTAssertEqual(seam.reactivated, [], "nothing activated")
      XCTAssertEqual(seam.posts.count, 0, "nothing posted")
      XCTAssertEqual(seam.raises, 0)
      XCTAssertEqual(seam.frontmost, user)
      XCTAssertNil(meta.startedAt)
    }
  }

  /// The user's window is read over Accessibility before the activation, which may block: a press during that read
  /// refuses on the reading taken again immediately before the activation, nothing activated.
  func testAPressDuringTheUsersWindowReadRefusesBeforeTheActivation() {
    let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
    var system = seam.system
    var pressed = false
    system.userWindow = { _ in pressed = true; return nil }
    system.secondsSincePress = { pressed ? 0.02 : 30 }
    var meta = meta()
    XCTAssertThrowsError(try click(seam, system: system, meta: &meta)) { error in
      let error = withMeta(error as! EngineError, meta)
      XCTAssertTrue(error.message.contains("was not brought to the front"), error.message)
      XCTAssertEqual(((error.extra["meta"] as? [String: Any])?["interruption"] as? [String: Any])?["phase"] as? String, "beforeAction")
    }
    XCTAssertEqual(seam.reactivated, [], "nothing activated")
    XCTAssertEqual(seam.posts.count, 0)
    XCTAssertEqual(meta.foregroundIdle, ForegroundIdleRecord(beforeActivationMs: 20, beforePostMs: nil), "the latest reading")
  }

  /// Idle for the bound: the activation, the second reading just before the events, the click, the restore.
  func testAnIdleMachineProceedsAndBothReadingsAreReported() throws {
    let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
    seam.secondsSincePress = foregroundPressIdleMs / 1000
    var meta = meta()
    try click(seam, meta: &meta)
    XCTAssertEqual(seam.posts.map(\.kind), [.mouse(.leftMouseDown), .mouse(.leftMouseUp)])
    XCTAssertEqual(seam.reactivated, [target, user])
    // #654: and the reading once the user's app is in front again, with the stretch since the last one.
    XCTAssertEqual(meta.foregroundIdle, ForegroundIdleRecord(beforeActivationMs: 1_000, beforePostMs: 1_000, afterRestoreMs: 1_000_000, gapMs: 0))
    XCTAssertEqual(meta.wire["foregroundIdle"] as? [String: Int],
                   ["beforeActivationMs": 1_000, "beforePostMs": 1_000, "afterRestoreMs": 1_000_000, "gapMs": 0])
    XCTAssertEqual(meta.wire["foregroundPressedInFront"] as? Bool, false)
  }

  /// The check runs again once the app is in front, just before the events: a press during the activation refuses the
  /// click unposted, the user's app is restored, and the answer is a stop part-way after the activation, which may have
  /// let the press reach the app.
  func testAPressWhileTheAppComesToTheFrontRefusesTheClickBeforeItsEvents() {
    let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
    var system = seam.system
    var readings: [pid_t?] = []
    system.secondsSincePress = {
      readings.append(seam.frontmost)
      return seam.frontmost == self.target ? 0.05 : 30
    }
    var meta = meta()
    XCTAssertThrowsError(try click(seam, system: system, meta: &meta)) { error in
      let error = withMeta(error as! EngineError, meta)
      XCTAssertEqual(error.errorName, "userIntervened")
      XCTAssertTrue(error.message.hasPrefix("The user is still interacting with '/Applications/Discord.app'"), error.message)
      XCTAssertTrue(error.message.contains("may have reached"), error.message)
      XCTAssertTrue(error.message.contains("The action was stopped part-way. What may have taken effect: the app brought to the front for its foreground click."),
                    error.message)
      let account = (error.extra["meta"] as? [String: Any])?["interruption"] as? [String: Any]
      XCTAssertEqual(account?["phase"] as? String, "inFlight")
      XCTAssertEqual(account?["effects"] as? [String], ["foregroundActivation"])
    }
    XCTAssertEqual(readings, [user, user, target], "twice before the activation, once with the app in front")
    XCTAssertEqual(seam.posts.count, 0, "the click never posted")
    XCTAssertEqual(seam.reactivated, [target, user], "the user's app restored")
    XCTAssertEqual(seam.frontmost, user)
    XCTAssertNil(meta.startedAt)
    XCTAssertEqual(meta.foregroundIdle, ForegroundIdleRecord(beforeActivationMs: 30_000, beforePostMs: 50, afterRestoreMs: 1_000_000, gapMs: 0))
  }

  /// The last reading is at the posting boundary, after the delivery's own preparation (the in-flight check, a
  /// coordinate click's reads): a press during it refuses the events unposted.
  func testThePostingBoundaryReadingComesAfterThePreparation() {
    let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
    var system = seam.system
    var pressed = false
    system.secondsSincePress = { pressed ? 0.1 : 30 }
    var meta = meta()
    XCTAssertThrowsError(try click(seam, system: system, beforePosting: { pressed = true }, meta: &meta)) { error in
      XCTAssertTrue((error as? EngineError)?.message.contains("may have reached") == true)
    }
    XCTAssertEqual(seam.posts.count, 0)
    XCTAssertEqual(meta.foregroundIdle?.beforePostMs, 100)
    XCTAssertEqual(seam.reactivated, [target, user])
  }

  /// The refusal after the activation, with a restore that does not take: the restore's failure ends the answer.
  func testARefusalAfterTheActivationSaysWhenTheRestoreFailed() {
    let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
    seam.reactivationRefused = [user]
    var system = seam.system
    system.secondsSincePress = { seam.frontmost == self.target ? 0.05 : 30 }
    var meta = meta()
    XCTAssertThrowsError(try click(seam, system: system, meta: &meta)) { error in
      let error = withMeta(error as! EngineError, meta)
      XCTAssertEqual(error.errorName, "userIntervened")
      XCTAssertTrue(error.message.hasSuffix(foregroundRestoreFailedNotice), error.message)
      XCTAssertTrue(error.message.contains("What may have taken effect: the app brought to the front"), error.message)
      XCTAssertEqual((error.extra["meta"] as? [String: Any])?["foregroundRestored"] as? Bool, false,
                     "value-free, for a reader that withholds the message")
    }
    XCTAssertEqual(seam.posts.count, 0)
  }

  /// A restore that took is reported too; an app already in front runs none and reports nothing.
  func testTheRestoreIsReportedInTheMeta() throws {
    let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
    var meta = meta()
    try click(seam, meta: &meta)
    XCTAssertEqual(meta.wire["foregroundRestored"] as? Bool, true)
    var inFront = self.meta()
    try click(GuardSeam(frontmost: target, reactivationTakesFront: true), meta: &inFront)
    XCTAssertNil(inFront.wire["foregroundRestored"])
  }

  /// `beforeActivating` (a coordinate click's frame read, the in-flight check) runs for route 4 before any reading or
  /// activation, and never for a pointer whose stale point is already refused.
  func testBeforeActivatingRunsAfterTheStaleRefusalAndBeforeTheAssist() throws {
    let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
    var system = seam.system
    var order: [String] = []
    system.secondsSincePress = { order.append("idle"); return 30 }
    let reactivate = system.reactivate
    system.reactivate = { order.append("activate \($0)"); return reactivate($0) }
    var meta = meta()
    try deliverClick(ClickTarget(point: CGPoint(x: 300, y: 400), windowFrame: frame, windowID: 41, pid: target), route: .foreground, button: .left, count: 1,
                     activation: nil, foreground: ForegroundAssist(appPid: target, app: "x", system: system), targetActive: { true },
                     beforeActivating: { order.append("beforeActivating") }, post: system.post, meta: &meta)
    XCTAssertEqual(order.prefix(4), ["beforeActivating", "idle", "idle", "activate \(target)"])

    var stale = PointerTarget(view: .acceptsFirstMouse, app: "x")
    stale.staleRefusal = EngineError(name: "screenChangedSinceScreenshot", "changed")
    var ran = false
    var refused = self.meta()
    XCTAssertThrowsError(try deliverClick(ClickTarget(point: CGPoint(x: 300, y: 400), windowFrame: frame, windowID: 41, pid: target), route: .foreground,
                                          button: .left, count: 1, activation: nil, foreground: ForegroundAssist(appPid: target, app: "x", system: system),
                                          pointer: stale, targetActive: { true }, beforeActivating: { ran = true }, post: system.post, meta: &refused))
    XCTAssertFalse(ran, "a refused stale point reads nothing first")
  }

  /// An app already frontmost is not activated, so neither reading is taken: the person's keys were going to it already.
  func testAnAppAlreadyInFrontTakesNoReading() throws {
    let seam = GuardSeam(frontmost: target, reactivationTakesFront: true)
    seam.secondsSincePress = 0
    var meta = meta()
    try click(seam, meta: &meta)
    XCTAssertEqual(seam.posts.count, 2)
    XCTAssertNil(meta.foregroundIdle)
    XCTAssertNil(meta.wire["foregroundIdle"])
  }

  /// A machine never pressed since boot reads as a huge idle time, kept whole.
  func testANeverPressedReadingStaysWhole() throws {
    let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
    seam.secondsSincePress = .infinity
    var meta = meta()
    try click(seam, meta: &meta)
    XCTAssertEqual(meta.foregroundIdle?.beforeActivationMs, Int(Int32.max))
  }
}

// MARK: The intervention check inside a click

final class ClickInterventionTests: XCTestCase {
  private let target: pid_t = 990_031, user: pid_t = 990_032
  private let frame = CGRect(x: 80, y: 60, width: 610, height: 860)

  /// The check between the activation and the click's own events: a user event attributed during the activation stops
  /// the click before any of its events is posted, and the activation is withdrawn.
  func testAnInterventionDuringTheActivationStopsTheClickBeforeItsEvents() {
    let seam = GuardSeam(frontmost: user)
    let activation = FakeActivation(pid: target, window: AXUIElementCreateApplication(target), windowFrame: frame, windowID: 41, system: seam.system)
    var meta = InputMeta(ExecutionContext(connection: ConnectionState(id: 1, fd: -1), receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
    XCTAssertThrowsError(try deliverClick(ClickTarget(point: CGPoint(x: 300, y: 400), windowFrame: frame, windowID: 41, pid: target),
                                          route: .activation, button: .left, count: 1, activation: activation, targetActive: { false },
                                          beforePosting: { throw userChanged("/Applications/TextEdit.app") },
                                          post: seam.system.post, meta: &meta)) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, "userIntervened")
    }
    XCTAssertEqual(seam.posts.map(\.kind), [.appKit(1), .mouse(.leftMouseDown), .mouse(.leftMouseUp), .appKit(2)],
                   "the activation, then, the click never posted, the kept inert click before its withdrawal (#187)")
    XCTAssertFalse(seam.posts.contains { $0.location == CGPoint(x: 300, y: 400) }, "never the click")
    XCTAssertNil(meta.startedAt)
  }
}

// MARK: routeAdvice

final class RouteAdviceTests: XCTestCase {
  func testThreeGuardFailuresInARowAdviseTheOverride() {
    let tracker = RouteAdviceTracker()
    XCTAssertNil(tracker.record("com.example.canvas", guardFailed: true))
    XCTAssertNil(tracker.record("com.example.canvas", guardFailed: true))
    let advice = tracker.record("com.example.canvas", guardFailed: true)
    XCTAssertNotNil(advice)
    XCTAssertTrue(advice?.contains(#""routes": {"com.example.canvas": 4}"#) == true, advice ?? "")
    XCTAssertTrue(advice?.contains("~/.config/cua/engine.json") == true, advice ?? "")
    XCTAssertNotNil(tracker.record("com.example.canvas", guardFailed: true), "the fourth still advises")
    XCTAssertEqual(tracker.advised, ["com.example.canvas"], "doctor's list")
  }

  func testASuccessResetsTheRunAndAppsAreCountedApart() {
    let tracker = RouteAdviceTracker()
    _ = tracker.record("a", guardFailed: true)
    _ = tracker.record("a", guardFailed: true)
    _ = tracker.record("b", guardFailed: true)
    XCTAssertNil(tracker.record("a", guardFailed: false))
    XCTAssertNil(tracker.record("a", guardFailed: true), "the run starts again")
    XCTAssertNil(tracker.record("b", guardFailed: true))
    XCTAssertNotNil(tracker.record("b", guardFailed: true))
    XCTAssertEqual(tracker.advised, ["b"])
    _ = tracker.record("b", guardFailed: false)
    XCTAssertEqual(tracker.advised, [], "a success takes the app off the list")
  }

  func testAnAppWithoutABundleIdIsNeverAdvised() {
    let tracker = RouteAdviceTracker()
    for _ in 0..<4 { XCTAssertNil(tracker.record(nil, guardFailed: true)) }
  }
}

// MARK: The input meta's new keys

final class InputMetaKeysTests: XCTestCase {
  private func meta() -> InputMeta {
    InputMeta(ExecutionContext(connection: ConnectionState(id: 1, fd: -1), receivedAt: 1, hidIdleMs: 70, deadline: 2, lineage: nil))
  }

  func testTheOptionalKeysAppearOnlyWhenSet() {
    let wire = meta().wire
    for key in ["intervention", "entered", "routeAdvice"] { XCTAssertNil(wire[key], key) }
    XCTAssertEqual(wire["hidIdleMs"] as? Int, 70, "the machine-wide reading until the guard says otherwise")
  }

  func testInterventionOffEnteredAndAdvice() {
    var meta = meta()
    meta.interventionOff = true
    meta.entered = 7
    meta.routeAdvice = "advice"
    let wire = meta.wire
    XCTAssertEqual(wire["intervention"] as? String, "off")
    XCTAssertEqual(wire["entered"] as? Int, 7)
    XCTAssertEqual(wire["routeAdvice"] as? String, "advice")
  }

  /// With detection on, hidIdleMs is the guard's reading: since the app's last attributed event, null when none.
  func testTheGuardsIdleReadingReplacesTheMachineWideOne() throws {
    var meta = meta()
    meta.apply(try InterventionGuard.check(app: "x", cleared: 1, now: 9_000, latest: { AttributedEvent(sequence: 1, at: 0) }))
    XCTAssertEqual(meta.wire["hidIdleMs"] as? Int, 1)
    XCTAssertNil(meta.wire["intervention"])
    var none = self.meta()
    none.apply(try InterventionGuard.check(app: "x", cleared: 0, now: 9_000, latest: { nil }))
    XCTAssertTrue(none.wire["hidIdleMs"] is NSNull)
    var off = self.meta()
    off.apply(InterventionGuard.off(app: "x"))
    XCTAssertEqual(off.wire["hidIdleMs"] as? Int, 70)
    XCTAssertEqual(off.wire["intervention"] as? String, "off")
  }

  /// The pre-action refusal carries the reading too: the matrix's validity rule reads `hidIdleMs` on refusals.
  func testARefusingGuardsReadingReachesTheMetaBeforeItRefuses() {
    var meta = meta()
    let guarding = InterventionGuard.reading(app: "x", cleared: 0, now: 3_000, latest: { AttributedEvent(sequence: 1, at: 0) })
    meta.apply(guarding)
    XCTAssertThrowsError(try guarding.checkBeforePosting()) { error in
      XCTAssertEqual((error as? EngineError)?.message, stillInteracting("x").message)
    }
    XCTAssertEqual(withMeta(stillInteracting("x"), meta).extra["meta"].flatMap { ($0 as? [String: Any])?["hidIdleMs"] as? Int }, 1)
  }
}
