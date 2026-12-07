import AppKit
import CoreGraphics
import Foundation
import XCTest
@testable import Engine

// #654 phase 1 (Routes.swift `autoForegroundApplies`, Input.swift `deliverPointer`): in shared mode a click's plain left
// click that route 3 refuses with backgroundClickRefused before anything is posted falls back to route 4, the app brought
// forward for the click alone under #655's idle checks; an activationFailed, an element route's answer after its press
// and a click whose down went out stand, so no click is ever delivered twice. And route 4's press after its last idle reading, read once the user's app is in front
// again (ForegroundAssist `pressedWhileInFront`). Everything runs over the recorded guard seam.

final class AutoForegroundTests: XCTestCase {
  private let target: pid_t = 990_041, user: pid_t = 990_042
  private let window = CGRect(x: 80, y: 60, width: 610, height: 860)
  private let point = CGPoint(x: 300, y: 400)
  private let activations = HeldActivations()

  private func meta(_ desktop: DesktopMode = .shared) -> InputMeta {
    let connection = ConnectionState(id: 1, fd: -1)
    connection.desktop = desktop
    return InputMeta(ExecutionContext(connection: connection, receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
  }

  /// The person's app in front; a re-activation takes the front (route 4's activation and restore).
  private func seam() -> GuardSeam { GuardSeam(frontmost: user, reactivationTakesFront: true) }

  /// Chrome's activation: its AXActivationPoint outside the frame, so it clicks no activation point (the inert click is
  /// kept for the release of a pointer holder in shared mode).
  private func chrome(_ seam: GuardSeam) -> FakeActivation {
    seam.activationPoint = CGPoint(x: -1, y: 1441)
    return FakeActivation(pid: target, window: AXUIElementCreateApplication(target), windowFrame: window, windowID: 41, system: seam.system)
  }

  /// Electron's: an inert activation point inside the frame, clicked right after subtype 1, before the guard.
  private func electron(_ seam: GuardSeam) -> FakeActivation {
    seam.activationPoint = CGPoint(x: 300, y: 70)
    return FakeActivation(pid: target, window: AXUIElementCreateApplication(target), windowFrame: window, windowID: 41, system: seam.system)
  }

  private func automatic(_ seam: GuardSeam) -> ForegroundAssist {
    ForegroundAssist(appPid: target, app: "Discord", reason: .autoForeground, system: seam.system)
  }

  private func webArea(_ elementRoute: ((inout InputMeta) throws -> Void)? = nil) -> PointerTarget {
    PointerTarget(view: .webArea, app: "Discord", elementRoute: elementRoute)
  }

  private func click(_ seam: GuardSeam, activation: FakeActivation, foreground: ForegroundAssist?, pointer: PointerTarget,
                     meta: inout InputMeta) throws {
    try deliverClick(ClickTarget(point: point, windowFrame: window, windowID: 41, pid: target), route: .activation, button: .left, count: 1,
                     activation: activation, activations: activations, foreground: foreground, pointer: pointer, targetActive: { false },
                     post: seam.system.post, meta: &meta)
  }

  /// The mouse events posted at the click's own point (an activation's click goes elsewhere).
  private func clicksAtPoint(_ seam: GuardSeam) -> [GuardPost.Kind] {
    seam.posts.filter { $0.location == point }.map(\.kind)
  }

  // MARK: The choice

  func testOnlyASharedPlainLeftClickOnTheLaddersRouteThreeOfAnAppNotOptedOutMayFallBack() {
    XCTAssertTrue(autoForegroundApplies(route: .activation, forced: nil, button: .left, count: 1, desktop: .shared, optedOut: false))
    XCTAssertFalse(autoForegroundApplies(route: .activation, forced: nil, button: .left, count: 1, desktop: .dedicated, optedOut: false),
                   "dedicated mode is unchanged")
    XCTAssertFalse(autoForegroundApplies(route: .activation, forced: nil, button: .left, count: 1, desktop: .shared, optedOut: true),
                   "routes {id: 3} opts the app out")
    XCTAssertFalse(autoForegroundApplies(route: .activation, forced: .activation, button: .left, count: 1, desktop: .shared, optedOut: false),
                   "a forced route (the spike's) keeps its answer")
    XCTAssertFalse(autoForegroundApplies(route: .activation, forced: nil, button: .right, count: 1, desktop: .shared, optedOut: false))
    XCTAssertFalse(autoForegroundApplies(route: .activation, forced: nil, button: .left, count: 2, desktop: .shared, optedOut: false))
    XCTAssertFalse(autoForegroundApplies(route: .foreground, forced: nil, button: .left, count: 1, desktop: .shared, optedOut: false),
                   "route 4 by the override is no fallback")
    let routes = ["com.hnc.Discord": 3, "com.example.canvas": 4]
    XCTAssertTrue(routeThreeOverride("com.hnc.Discord", routes: routes))
    XCTAssertFalse(routeThreeOverride("com.example.canvas", routes: routes))
    XCTAssertFalse(routeThreeOverride(nil, routes: routes))
    XCTAssertFalse(routeFourOverride("com.hnc.Discord", routes: routes), "3 gives no route 4")
  }

  // MARK: A refusal before anything is posted falls back

  /// #282's refusal (-10005), thrown before subtype 1: the click goes by route 4, its events posted once with the app in
  /// front, the person's app restored, reported as the automatic route 4.
  func testAWebAreaClickRefusedBeforeAnythingIsPostedFallsBackToRouteFour() throws {
    let seam = seam()
    var clickMeta = meta()
    var frontAtPost: [pid_t?] = []
    seam.onMouseDown = { frontAtPost.append(seam.frontmost) }
    try click(seam, activation: chrome(seam), foreground: automatic(seam), pointer: webArea(), meta: &clickMeta)
    XCTAssertEqual(seam.posts.map(\.kind), [.mouse(.leftMouseDown), .mouse(.leftMouseUp)], "no activation of route 3's, the click once")
    XCTAssertEqual(clicksAtPoint(seam).count, 2)
    XCTAssertEqual(frontAtPost, [target], "posted with the app in front")
    XCTAssertEqual(seam.reactivated, [target, user], "the app, then the person's app again")
    XCTAssertEqual(seam.frontmost, user)
    XCTAssertEqual(activations.holders(target), 0)
    XCTAssertEqual(clickMeta.inputRoute, .foreground)
    XCTAssertNotNil(clickMeta.startedAt)
    let wire = clickMeta.wire
    XCTAssertEqual(wire["inputRoute"] as? Int, 4)
    XCTAssertEqual(wire["foregroundReason"] as? String, "autoForeground")
    XCTAssertEqual(wire["foregroundRestored"] as? Bool, true)
    XCTAssertEqual(wire["foregroundPressedInFront"] as? Bool, false)
  }

  /// The element route's own -10005 (a control it cannot press, a walk that found none), thrown before it pressed
  /// anything, falls back too: Discord's server and channel items.
  func testTheElementRoutesRefusalBeforeAnyPressFallsBack() throws {
    let seam = seam()
    var clickMeta = meta()
    var routed = 0
    try click(seam, activation: chrome(seam), foreground: automatic(seam), pointer: webArea { _ in
      routed += 1
      throw backgroundClickRefusedObserveFirst("Discord")
    }, meta: &clickMeta)
    XCTAssertEqual(routed, 1)
    XCTAssertEqual(clicksAtPoint(seam), [.mouse(.leftMouseDown), .mouse(.leftMouseUp)])
    XCTAssertEqual(clickMeta.inputRoute, .foreground)
    XCTAssertEqual(clickMeta.foregroundReason, .autoForeground)
  }

  /// An element route that carried the click keeps it: no route 4.
  func testAnElementRouteThatPressedKeepsTheClick() throws {
    let seam = seam()
    var clickMeta = meta()
    try click(seam, activation: chrome(seam), foreground: automatic(seam), pointer: webArea { meta in
      try deliverAction("AXPress", route: .action, perform: { _ in .success }, meta: &meta)
    }, meta: &clickMeta)
    XCTAssertEqual(seam.posts.count, 0)
    XCTAssertEqual(seam.reactivated, [])
    XCTAssertEqual(clickMeta.inputRoute, .action)
    XCTAssertNil(clickMeta.foregroundReason)
  }

  /// Route 3's guard failing, even before its activation posted a click of its own: no fallback in phase 1. Route 3's
  /// undoing posts its kept inert click to the process (outside the window), so a click after it could be a second one
  /// to an app that watches its own mouse downs; the failure stands, the click's events never posted.
  func testAnActivationFailedNeverFallsBack() {
    let seam = GuardSeam(frontmost: user, reactivationTakesFront: true, targetInFront: { _ in true })  // never stays behind
    var clickMeta = meta()
    XCTAssertThrowsError(try click(seam, activation: chrome(seam), foreground: automatic(seam), pointer: PointerTarget(view: .acceptsFirstMouse, app: "Discord"),
                                   meta: &clickMeta)) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "activationFailed")
    }
    XCTAssertEqual(seam.posts.map(\.kind), [.appKit(1), .mouse(.leftMouseDown), .mouse(.leftMouseUp), .appKit(2)],
                   "route 3's subtype 1, its kept inert click and subtype 2 as it unwinds, nothing after")
    XCTAssertEqual(clicksAtPoint(seam), [], "the click's events never posted")
    XCTAssertEqual(seam.reactivated, [], "nothing brought forward")
    XCTAssertEqual(clickMeta.inputRoute, .activation)
    XCTAssertNil(clickMeta.foregroundReason)
  }

  /// With no app known to be in front there is nothing to put back: the automatic assist declines inside `run`, route 3's
  /// refusal stands, nothing posted.
  func testTheFallbackNeedsAnotherAppKnownInFront() {
    let seam = GuardSeam(frontmost: nil, reactivationTakesFront: true)
    var clickMeta = meta()
    XCTAssertThrowsError(try click(seam, activation: chrome(seam), foreground: automatic(seam), pointer: webArea(), meta: &clickMeta)) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "backgroundClickRefused")
    }
    XCTAssertEqual(seam.posts.count, 0)
    XCTAssertEqual(seam.reactivated, [])
    XCTAssertEqual(clickMeta.inputRoute, .activation)
    XCTAssertNil(clickMeta.foregroundReason)
  }

  /// The caller's check at the posting boundary, the app in front, finds the target changed: nothing posted, the person's
  /// app restored, the answer route 4's with the activation among its effects.
  func testATargetChangedInFrontPostsNothingAndRestores() {
    let seam = seam()
    var clickMeta = meta()
    let assist = automatic(seam)
    XCTAssertThrowsError(try deliverClick(ClickTarget(point: point, windowFrame: window, windowID: 41, pid: target), route: .activation, button: .left,
                                          count: 1, activation: chrome(seam), activations: activations, foreground: assist, pointer: webArea(),
                                          targetActive: { false },
                                          beforePosting: { if assist.engaged { throw targetChangedInFront("Discord", element: false) } },
                                          post: seam.system.post, meta: &clickMeta)) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "screenChangedSinceScreenshot")
    }
    XCTAssertEqual(seam.posts.count, 0, "nothing posted")
    XCTAssertEqual(seam.reactivated, [target, user], "brought forward, then the person's app put back")
    XCTAssertEqual(clickMeta.inputRoute, .foreground)
    XCTAssertEqual(clickMeta.foregroundRestored, true)
    XCTAssertTrue(clickMeta.effects.reached.contains(.foregroundActivation))
  }

  /// The last reading covers the whole stretch since the one before the activation: a press while the caller's checks
  /// in front ran, which then took 1.1 s more, is still seen (the 1 s bound alone would pass it), nothing posted.
  func testTheLastReadingCoversTheChecksInFrontHoweverLongTheyTake() {
    let seam = seam()
    let assist = automatic(seam)
    var posted = false
    XCTAssertThrowsError(try assist.run { ready in
      seam.advance(100)
      seam.keyPressedAt = seam.clock      // the person types into the app now in front
      seam.secondsSincePress = 1.1         // and the checks take 1.1 s more
      seam.advance(1_100)
      try ready()
      posted = true
    }) {
      let error = $0 as? EngineError
      XCTAssertEqual(error?.errorName, "userIntervened")
      XCTAssertTrue(error?.message.contains("may have reached") == true, error?.message ?? "")
    }
    XCTAssertFalse(posted)
    XCTAssertEqual(assist.pressedWhileInFront, true, "the reading after the restore sees it too")
  }

  /// Another app activated while the caller's checks in front ran: nothing sent, the person's app put back.
  func testAnotherAppInFrontAtTheLastBoundaryDeclinesWithNothingSent() {
    let seam = seam()
    let assist = automatic(seam)
    var posted = false
    XCTAssertThrowsError(try assist.run { ready in
      seam.frontmost = 990_049
      try ready()
      posted = true
    }) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "activationFailed")
    }
    XCTAssertFalse(posted)
    XCTAssertEqual(assist.restored, true)
  }

  /// A restore that times out still reads the presses: the answer carries the restore's failure and the press notice.
  func testAPressIsReportedWhenTheRestoreTimesOut() {
    let seam = seam()
    seam.reactivationRefused = [user]
    seam.onMouseDown = { seam.advance(5); seam.keyPressedAt = seam.clock }
    var clickMeta = meta()
    XCTAssertThrowsError(try click(seam, activation: chrome(seam), foreground: automatic(seam), pointer: webArea(), meta: &clickMeta)) {
      let error = $0 as? EngineError
      XCTAssertEqual(error?.errorName, "foregroundRestoreFailed")
      XCTAssertTrue(error?.message.hasSuffix(pressedInFrontNotice("Discord")) == true, error?.message ?? "")
    }
    XCTAssertEqual(clickMeta.foregroundRestored, false)
    XCTAssertEqual(clickMeta.foregroundPressedInFront, true)
  }

  /// An idle refusal in the fallback answers as #655's does, nothing activated or posted by route 4.
  func testTheFallbacksIdleRefusalAnswersAsRouteFoursDoes() {
    let seam = seam()
    seam.secondsSincePress = 0.2
    var clickMeta = meta()
    XCTAssertThrowsError(try click(seam, activation: chrome(seam), foreground: automatic(seam), pointer: webArea(), meta: &clickMeta)) {
      let error = $0 as? EngineError
      XCTAssertEqual(error?.errorName, "userIntervened")
      XCTAssertTrue(error?.message.contains("within the last 1000 ms, so 'Discord' was not brought to the front for its foreground click") == true,
                    error?.message ?? "")
    }
    XCTAssertEqual(seam.posts.count, 0)
    XCTAssertEqual(seam.reactivated, [])
    XCTAssertNil(clickMeta.startedAt)
    XCTAssertEqual(clickMeta.wire["inputRoute"] as? Int, 4)
    XCTAssertEqual(clickMeta.wire["foregroundReason"] as? String, "autoForeground")
  }

  /// The caller's check before the fallback's activation (the target read again after route 3's refusal, whose element
  /// route may have waited) declines it: route 3's refusal stands, nothing activated or posted.
  func testADeclinedFallbackLeavesRouteThreesRefusal() {
    let seam = seam()
    var clickMeta = meta()
    let assist = automatic(seam)
    XCTAssertThrowsError(try deliverClick(ClickTarget(point: point, windowFrame: window, windowID: 41, pid: target), route: .activation, button: .left,
                                          count: 1, activation: chrome(seam), activations: activations, foreground: assist, pointer: webArea(),
                                          targetActive: { false }, beforeActivating: { if assist.engaged { throw AutoForegroundDeclined() } },
                                          post: seam.system.post, meta: &clickMeta)) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "backgroundClickRefused")
    }
    XCTAssertEqual(seam.posts.count, 0)
    XCTAssertEqual(seam.reactivated, [])
    XCTAssertEqual(clickMeta.inputRoute, .activation)
    XCTAssertNil(clickMeta.foregroundReason)
  }

  /// Another assist holding the front past the bound (#654's one-at-a-time lock): the fallback is not taken, route 3's
  /// refusal stands, nothing activated or posted.
  func testAFallbackThatCannotTakeTheForegroundLockLeavesTheRefusal() {
    let seam = seam()
    var clickMeta = meta()
    let held = DispatchSemaphore(value: 0), done = DispatchSemaphore(value: 0)
    DispatchQueue.global().async {
      foregroundAssistLock.lock()
      held.signal()
      done.wait()
      foregroundAssistLock.unlock()
    }
    held.wait()
    defer { done.signal() }
    XCTAssertThrowsError(try click(seam, activation: chrome(seam), foreground: automatic(seam), pointer: webArea(), meta: &clickMeta)) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "backgroundClickRefused")
    }
    XCTAssertEqual(seam.posts.count, 0)
    XCTAssertEqual(seam.reactivated, [])
    XCTAssertEqual(clickMeta.inputRoute, .activation)
  }

  // MARK: Once anything of the click may have reached the app, the answer stands

  /// Route 3's guard failing after its activation clicked the activation point (Electron's, inside the frame): that click
  /// may have landed, so the failure stands: no route 4, the click's events never posted.
  func testAnActivationFailedAfterTheActivationsClickStands() {
    let seam = GuardSeam(frontmost: user, reactivationTakesFront: true, targetInFront: { _ in true })
    var clickMeta = meta()
    let activation = electron(seam)
    XCTAssertThrowsError(try click(seam, activation: activation, foreground: automatic(seam),
                                   pointer: PointerTarget(view: .acceptsFirstMouse, app: "Discord"), meta: &clickMeta)) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "activationFailed")
    }
    XCTAssertEqual(seam.posts.map(\.kind), [.appKit(1), .mouse(.leftMouseDown), .mouse(.leftMouseUp), .appKit(2)],
                   "the activation's own click before the guard, nothing after")
    XCTAssertEqual(clicksAtPoint(seam), [], "the click's events never posted")
    XCTAssertEqual(seam.reactivated, [], "nothing brought forward")
    XCTAssertEqual(clickMeta.inputRoute, .activation)
    XCTAssertNil(clickMeta.foregroundReason)
  }

  /// The click's down went out (it consumed the arm in a view not known to accept first mouse): clickUnconfirmed stands,
  /// the click posted once.
  func testAClickWhoseDownWentOutIsNeverPostedAgain() {
    let seam = seam()
    var clickMeta = meta()
    XCTAssertThrowsError(try click(seam, activation: chrome(seam), foreground: automatic(seam), pointer: PointerTarget(view: .unknown, app: "Discord"),
                                   meta: &clickMeta)) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "clickUnconfirmed")
    }
    XCTAssertEqual(clicksAtPoint(seam), [.mouse(.leftMouseDown), .mouse(.leftMouseUp)], "once")
    XCTAssertFalse(seam.reactivated.contains(target), "never brought forward")
    XCTAssertEqual(clickMeta.inputRoute, .activation)
  }

  /// An element route whose press went before it refused (its input stamped): the refusal stands.
  func testAnElementRoutesRefusalAfterItsPressStands() {
    let seam = seam()
    var clickMeta = meta()
    XCTAssertThrowsError(try click(seam, activation: chrome(seam), foreground: automatic(seam), pointer: webArea { meta in
      try deliverAction("AXPress", route: .action, perform: { _ in .success }, meta: &meta)
      throw backgroundClickRefused("Discord")
    }, meta: &clickMeta)) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "backgroundClickRefused")
    }
    XCTAssertEqual(seam.posts.count, 0)
    XCTAssertEqual(seam.reactivated, [])
  }

  /// #664's refusals never fall back: the element route's windowMinimized (a minimized Chromium page, refused before any
  /// press) and its clickUnconfirmed (a press whose value did not change) stand, nothing activated or posted. The
  /// another-Space refusal comes before any route is chosen (the element's resolution, the coordinate's placement), so it
  /// never reaches here.
  func testTheMinimizedAndUnconfirmedPressRefusalsNeverFallBack() {
    var clock = 0.0
    for (name, route) in [("windowMinimized", { (_: inout InputMeta) throws in
      throw minimizedPageActionRefusal(chromium: true, minimized: { true }, insideWebArea: { true }, app: "Discord")! }),
                          ("clickUnconfirmed", { (meta: inout InputMeta) throws in
      try pressConfirmingValue(app: "Discord", checksValue: true, role: kAXRadioButtonRole, readValue: { "0" }, now: { clock }, sleep: { clock += $0 }) {
        try deliverAction("AXPress", route: .action, perform: { _ in .success }, meta: &meta)
      } })] {
      let seam = seam()
      var clickMeta = meta()
      XCTAssertThrowsError(try click(seam, activation: chrome(seam), foreground: automatic(seam), pointer: webArea(route), meta: &clickMeta), name) {
        XCTAssertEqual(($0 as? EngineError)?.errorName, name)
      }
      XCTAssertEqual(seam.posts.count, 0, name)
      XCTAssertEqual(seam.reactivated, [], name)
      XCTAssertNil(clickMeta.foregroundReason, name)
    }
  }

  /// With no automatic assist (the app opted out, dedicated mode, another button) or the override's assist on route 3,
  /// -10005 stands with nothing posted, as before #654.
  func testWithoutTheAutomaticAssistTheRefusalStands() {
    for (name, assist) in [("none", nil as ForegroundAssist?),
                           ("the override's", ForegroundAssist(appPid: target, app: "Discord", reason: .override, system: seam().system))] {
      let seam = seam()
      var clickMeta = meta()
      XCTAssertThrowsError(try click(seam, activation: chrome(seam), foreground: assist, pointer: webArea(), meta: &clickMeta), name) {
        XCTAssertEqual(($0 as? EngineError)?.errorName, "backgroundClickRefused", name)
      }
      XCTAssertEqual(seam.posts.count, 0, name)
      XCTAssertNil(clickMeta.startedAt, name)
      XCTAssertEqual(clickMeta.inputRoute, .activation, name)
    }
  }

  // MARK: A press while the app is in front, after the last reading (#654's gap)

  func testTheReadingAfterTheRestoreCountsAKeySinceTheLastReadingAndAButtonSinceThePost() {
    XCTAssertTrue(pressedInFront(keyIdleMs: 20, buttonIdleMs: 9_000, sinceReadingMs: 40, sincePostMs: 30))
    XCTAssertFalse(pressedInFront(keyIdleMs: 50, buttonIdleMs: 9_000, sinceReadingMs: 40, sincePostMs: 30), "before the last reading")
    XCTAssertTrue(pressedInFront(keyIdleMs: 9_000, buttonIdleMs: 10, sinceReadingMs: 40, sincePostMs: 30))
    XCTAssertFalse(pressedInFront(keyIdleMs: 9_000, buttonIdleMs: 35, sinceReadingMs: 40, sincePostMs: 30), "the click's own button")
  }

  /// A key pressed after the events, before the person's app is back: reported on the result as a value-free flag and in
  /// the note; the gap and the reading after the restore in `foregroundIdle`.
  func testAKeyPressedWhileTheAppIsInFrontIsReported() throws {
    let seam = seam()
    seam.onMouseDown = { seam.advance(5); seam.keyPressedAt = seam.clock }
    var clickMeta = meta()
    try click(seam, activation: chrome(seam), foreground: automatic(seam), pointer: webArea(), meta: &clickMeta)
    XCTAssertEqual(clickMeta.foregroundPressedInFront, true)
    XCTAssertEqual(clickMeta.wire["foregroundPressedInFront"] as? Bool, true)
    XCTAssertEqual(clickMeta.note, "A key or mouse button was pressed on this Mac while 'Discord' was in front for its click, so that input may have reached 'Discord' instead of the app the user was using; tell the user before going on.")
    let idle = try XCTUnwrap(clickMeta.foregroundIdle)
    XCTAssertNotNil(idle.afterRestoreMs)
    XCTAssertGreaterThanOrEqual(idle.gapMs ?? -1, 5)
  }

  /// An app that never came to the front received none of the person's presses: nothing is read or reported.
  func testNoPressIsReportedForAnAppThatNeverCameToTheFront() {
    let seam = GuardSeam(frontmost: user, reactivates: false)
    let assist = automatic(seam)
    var polls = 0
    seam.onFrontmostRead = { polls += 1; if polls == 4 { seam.keyPressedAt = seam.clock } }  // a key during the activation's poll
    XCTAssertThrowsError(try assist.run { _ in XCTFail("nothing delivered") })
    XCTAssertNotNil(seam.keyPressedAt)
    XCTAssertNil(assist.pressedWhileInFront)
  }

  /// The click's own button, which the HID state may count, is never the person's; nor is a press after the restore.
  func testTheClicksOwnButtonIsNotThePersonsPress() throws {
    let seam = seam()
    seam.onMouseDown = { seam.buttonPressedAt = seam.clock }
    var clickMeta = meta()
    try click(seam, activation: chrome(seam), foreground: automatic(seam), pointer: webArea(), meta: &clickMeta)
    XCTAssertEqual(clickMeta.foregroundPressedInFront, false)
    XCTAssertNil(clickMeta.note)
  }

  /// A failed delivery after the activation carries the notice at its end; the press refused at the posting boundary
  /// already names it and is not told twice.
  func testAFailedDeliveryEndsWithThePressNotice() {
    let seam = seam()
    let assist = automatic(seam)
    XCTAssertThrowsError(try assist.run { ready in
      try ready()
      seam.advance(1)
      seam.keyPressedAt = seam.clock
      seam.advance(3)
      throw EngineError(name: "eventCreationFailed", "The mouse events could not be created.")
    }) {
      XCTAssertEqual(($0 as? EngineError)?.message,
                     "The mouse events could not be created. A key or mouse button was pressed on this Mac while 'Discord' was in front for its click, so that input may have reached 'Discord' instead of the app the user was using; tell the user before going on.")
    }
    XCTAssertEqual(assist.pressedWhileInFront, true)

    let refusing = self.seam()
    let atBoundary = automatic(refusing)
    XCTAssertThrowsError(try atBoundary.run { ready in
      refusing.secondsSincePress = 0.01
      refusing.advance(1)
      refusing.keyPressedAt = refusing.clock
      try ready()
    }) {
      let message = ($0 as? EngineError)?.message ?? ""
      XCTAssertFalse(message.contains("instead of the app the user was using"), message)
    }
    XCTAssertEqual(atBoundary.pressedWhileInFront, true, "the flag still says so")
  }
}
