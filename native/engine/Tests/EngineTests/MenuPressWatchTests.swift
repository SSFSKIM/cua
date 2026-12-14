import AppKit
import Foundation
import XCTest
@testable import Engine

// #683: a press on an item of the recorded menu ends the menu interaction, and in shared mode the after-action watch then
// keeps the app that was in front as the press began: an item that opens a window (Finder's File > New Finder Window,
// TextEdit's File > New) has its app take the front as the window shows, about 0.3 s after the press. The watch is
// route 3's (#200, #671): run on GuardSeam's fake clock here.
final class MenuPressWatchTests: XCTestCase {
  private let target: pid_t = 990_001, user: pid_t = 990_002, other: pid_t = 990_003

  /// Only an item press (the step that ends the span after it) in shared mode, with another app in front, is watched.
  func testOnlyASharedModeItemPressWithAnotherAppInFrontIsWatched() {
    XCTAssertEqual(menuPressWatchedUser(step: .endAfter, desktop: .shared, frontmost: user, target: target), user)
    XCTAssertNil(menuPressWatchedUser(step: .endAfter, desktop: .dedicated, frontmost: user, target: target), "dedicated mode puts nothing back")
    XCTAssertNil(menuPressWatchedUser(step: .endAfter, desktop: .shared, frontmost: target, target: target), "the target already in front")
    XCTAssertNil(menuPressWatchedUser(step: .endAfter, desktop: .shared, frontmost: nil, target: target), "no app in front")
    XCTAssertNil(menuPressWatchedUser(step: .endAfter, desktop: .shared, frontmost: user, target: nil), "no target process")
    for step in [MenuSpanStep.keep, .endBefore, .refuseLapsed] {
      XCTAssertNil(menuPressWatchedUser(step: step, desktop: .shared, frontmost: user, target: target), "\(step): no item press")
    }
  }

  /// The menu's window shows and its app takes the front 300 ms after the press: the user's app is made frontmost again
  /// within a sample, the repair keyed by the press's end, and the watch ends at the repair window.
  func testTheAppTakingTheFrontAsItsWindowShowsIsPutBack() throws {
    let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
    let watches = AfterActionWatches()
    let pressedAt = seam.clock
    watches.watchAfterMenuPress(user: user, pid: target, pressBegan: seam.clock, cursorAtPress: nil, system: seam.system)
    XCTAssertTrue(watches.watching)
    seam.advance(300)
    XCTAssertEqual(seam.reactivated, [], "nothing to repair while the user's app holds the front")
    seam.frontmost = target  // the new window shows, its app takes the front
    seam.advance(15)
    XCTAssertEqual(seam.reactivated, [user])
    XCTAssertEqual(seam.frontmost, user)
    XCTAssertEqual(seam.raises, 0, "by re-activation alone: no window of the user's is raised")
    let actions = try XCTUnwrap(watches.wire?["actions"] as? [[String: Any]])
    XCTAssertEqual(actions.first?["postedAt"] as? Int, Int(GuardSeam.unixEpoch) + Int(pressedAt))
    XCTAssertEqual(actions.first?["latencyMs"] as? Double, 310, "the first sample after the steal")
    seam.advance(2_000)  // past route 3's 1 s: a slower window's app takes the front at about 2.3 s
    seam.frontmost = target
    seam.advance(10)
    XCTAssertEqual(seam.reactivated, [user, user], "put back past route 3's 1 s")
    seam.advance(menuPressRepairWindowMs)
    XCTAssertFalse(watches.watching, "ended at the menu press's window")
    seam.frontmost = target
    seam.advance(menuPressRepairWindowMs)
    XCTAssertEqual(seam.reactivated, [user, user], "nothing after the window")
  }

  /// The observation an agent sends at once after the press settles past the moment the window shows: a request that
  /// only observes leaves the menu press's watch running, and it still puts the user's app back. Any other request, and
  /// an observation after any other watch (a click's), ends the watch as before.
  func testAnObservationAtOnceLeavesTheMenuPressWatchRunning() throws {
    XCTAssertEqual(observingMethods, ["get_app_state", "list_apps", "resolve_app"])
    let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
    let watches = AfterActionWatches()
    watches.watchAfterMenuPress(user: user, pid: target, pressBegan: seam.clock, cursorAtPress: nil, system: seam.system)
    seam.advance(5)
    watches.cancel(observing: true)  // get_app_state, sent as the press answered
    XCTAssertTrue(watches.watching)
    seam.advance(295)
    seam.frontmost = target
    seam.advance(15)
    XCTAssertEqual(seam.reactivated, [user], "put back while the observation settles")
    watches.cancel(observing: false)  // the next action
    XCTAssertFalse(watches.watching)
    seam.frontmost = target
    seam.advance(menuPressRepairWindowMs)
    XCTAssertEqual(seam.reactivated, [user], "an action ends it")

    // Route 3's refusal watch (#671), one of the other watches.
    let refusalSeam = GuardSeam(frontmost: user, frontmostAfterPost: target, reactivationTakesFront: true)
    let refusalWatches = AfterActionWatches()
    let activation = FakeActivation(pid: target, window: AXUIElementCreateApplication(target), windowFrame: CGRect(x: 80, y: 60, width: 610, height: 860),
                                    windowID: 41, system: refusalSeam.system)
    XCTAssertThrowsError(try activation.activate(refusalWatch: refusalWatches))
    XCTAssertTrue(refusalWatches.watching)
    refusalWatches.cancel(observing: true)
    XCTAssertFalse(refusalWatches.watching, "an observation ends any other watch, as before")
  }

  /// The watch's own rules hold: the next request's cancel, the person's input and a third app in front each end it with
  /// no repair after.
  func testTheWatchEndsOnItsOwnRules() {
    let cancelled = GuardSeam(frontmost: user, reactivationTakesFront: true)
    let cancelledWatches = AfterActionWatches()
    cancelledWatches.watchAfterMenuPress(user: user, pid: target, pressBegan: cancelled.clock, cursorAtPress: nil, system: cancelled.system)
    cancelledWatches.cancel()
    cancelled.frontmost = target
    cancelled.advance(menuPressRepairWindowMs)
    XCTAssertEqual(cancelled.reactivated, [], "the next request ends it")

    let person = GuardSeam(frontmost: user, reactivationTakesFront: true)
    let personWatches = AfterActionWatches()
    personWatches.watchAfterMenuPress(user: user, pid: target, pressBegan: person.clock, cursorAtPress: nil, system: person.system)
    person.advance(100)
    person.secondsSincePersonInput = 0.05  // the person clicked the target's new window
    person.frontmost = target
    person.advance(menuPressRepairWindowMs)
    XCTAssertEqual(person.reactivated, [], "the person's input since the press is theirs")
    XCTAssertFalse(personWatches.watching)

    let third = GuardSeam(frontmost: user, reactivationTakesFront: true)
    let thirdWatches = AfterActionWatches()
    thirdWatches.watchAfterMenuPress(user: user, pid: target, pressBegan: third.clock, cursorAtPress: nil, system: third.system)
    third.frontmost = other
    third.advance(20)
    third.frontmost = target
    third.advance(menuPressRepairWindowMs)
    XCTAssertEqual(third.reactivated, [], "a third app in front is the person's")

  }

  /// An HID event that is none of the person's hands-on kinds (the null event the system posts as the engine's own
  /// requests begin, #695) is no switch of app: the menu press's watch still repairs.
  func testAnEventOfNoHandsOnKindDoesNotEndTheMenuPressWatch() {
    let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
    let watches = AfterActionWatches()
    watches.watchAfterMenuPress(user: user, pid: target, pressBegan: seam.clock, cursorAtPress: nil, system: seam.system)
    seam.advance(300)
    seam.secondsSincePersonInput = secondsSinceLatestPersonInput { $0.rawValue == 0 ? 0.001 : 1_000 }  // the null event, as the app takes the front
    seam.frontmost = target
    seam.advance(10)
    XCTAssertEqual(seam.reactivated, [user])
    XCTAssertEqual(seam.frontmost, user)
  }

  /// Unlike route 3's other watches, a menu press's samples on after a refused re-activation and after a sample that
  /// reads no app in front, both seen while the app's own activation lands: the next accepted re-activation repairs.
  func testARefusedReactivationOrNoFrontDoesNotEndTheMenuPressWatch() throws {
    let refused = GuardSeam(frontmost: user, reactivationTakesFront: true)
    refused.reactivationRefused = [user]
    let refusedWatches = AfterActionWatches()
    refusedWatches.watchAfterMenuPress(user: user, pid: target, pressBegan: refused.clock, cursorAtPress: nil, system: refused.system)
    refused.frontmost = target
    refused.advance(25)
    XCTAssertEqual(refused.reactivated, [user, user], "refused at each sample, still watching")
    XCTAssertTrue(refusedWatches.watching)
    XCTAssertNil(refusedWatches.wire, "a refused re-activation is no repair")
    refused.reactivationRefused = []
    refused.advance(10)
    XCTAssertEqual(refused.frontmost, user)
    XCTAssertEqual(refusedWatches.wire?["repairs"] as? Int, 1)
    refused.advance(menuPressRepairWindowMs)
    XCTAssertFalse(refusedWatches.watching, "still ended at its window")

    let none = GuardSeam(frontmost: user, reactivationTakesFront: true)
    let noneWatches = AfterActionWatches()
    noneWatches.watchAfterMenuPress(user: user, pid: target, pressBegan: none.clock, cursorAtPress: nil, system: none.system)
    none.frontmost = nil
    none.advance(30)
    XCTAssertTrue(noneWatches.watching, "no app in front is no third app")
    none.frontmost = target
    none.advance(10)
    XCTAssertEqual(none.reactivated, [user])
    XCTAssertEqual(none.frontmost, user)
  }

  /// The person's input while the press ran (their click on the target's window, say) is theirs: the watch, begun as
  /// the press returned, reads input from the press's start and repairs nothing.
  func testThePersonsInputWhileThePressRanEndsTheWatch() {
    let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
    let watches = AfterActionWatches()
    let pressBegan = seam.clock
    seam.advance(40)  // the press's AX call
    seam.secondsSincePersonInput = 0.02  // the person clicked 20 ms ago, inside the press
    seam.frontmost = target
    watches.watchAfterMenuPress(user: user, pid: target, pressBegan: pressBegan, cursorAtPress: nil, system: seam.system)
    seam.advance(menuPressRepairWindowMs)
    XCTAssertEqual(seam.reactivated, [])
    XCTAssertFalse(watches.watching)
  }

  /// A watch already live when the press returns is the press's own delivery's (a synthesized click's, which also checks
  /// the window order): it is kept, not replaced by one with no window to check.
  func testThePresssOwnDeliveryWatchIsKept() throws {
    let seam = GuardSeam(frontmost: user, frontmostAfterPost: target, reactivationTakesFront: true)
    let watches = AfterActionWatches()
    let activation = FakeActivation(pid: target, window: AXUIElementCreateApplication(target), windowFrame: CGRect(x: 80, y: 60, width: 610, height: 860),
                                    windowID: 41, system: seam.system)
    XCTAssertThrowsError(try activation.activate(refusalWatch: watches))
    XCTAssertTrue(watches.watching)
    watches.watchAfterMenuPress(user: user, pid: target, pressBegan: seam.clock, cursorAtPress: nil, system: seam.system)
    watches.cancel(observing: true)
    XCTAssertFalse(watches.watching, "still the delivery's watch, which an observation ends: none was begun in its place")
  }

  /// The watch starts only after a request that posted its own input: a post counts, a refusal before it does not, and
  /// a preparation step's post (another effect) does not.
  func testOnlyTheRequestsOwnInputPostsCount() {
    let connection = ConnectionState(id: 1, fd: -1)
    var meta = InputMeta(ExecutionContext(connection: connection, receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
    meta.posting { false }
    XCTAssertEqual(connection.inputsPosted, 0, "nothing posted")
    meta.posting(as: .scroll) { true }
    XCTAssertEqual(connection.inputsPosted, 0, "a preparation step's post")
    meta.posting { true }
    XCTAssertEqual(connection.inputsPosted, 1)
  }

  /// Each of the person's hands-on inputs ends the menu press's watch, read at the decision point
  /// (`secondsSinceLatestPersonInput`): a key, a mouse button, a modifier, a scroll, a move or drag (since #695: a move
  /// away and back leaves the cursor where it was), a media or power key, a tablet's events, and each trackpad gesture and
  /// Mission Control swipe.
  func testEachHandsOnInputKindCounts() {
    let kinds: [(String, UInt32)] = [("key down", CGEventType.keyDown.rawValue), ("key up", CGEventType.keyUp.rawValue),
                                     ("modifier", CGEventType.flagsChanged.rawValue), ("button down", CGEventType.leftMouseDown.rawValue),
                                     ("button up", CGEventType.leftMouseUp.rawValue), ("right button", CGEventType.rightMouseDown.rawValue),
                                     ("other button", CGEventType.otherMouseUp.rawValue), ("scroll wheel", CGEventType.scrollWheel.rawValue),
                                     ("rotate", 18), ("begin gesture", 19), ("end gesture", 20), ("gesture (Dock swipe)", 29),
                                     ("magnify (Dock control)", 30), ("swipe", 31), ("move", CGEventType.mouseMoved.rawValue),
                                     ("drag", CGEventType.leftMouseDragged.rawValue), ("right drag", CGEventType.rightMouseDragged.rawValue),
                                     ("other drag", CGEventType.otherMouseDragged.rawValue), ("media or power key", 14),
                                     ("tablet point", 23), ("tablet proximity", 24)]
    for (name, raw) in kinds {
      let since = secondsSinceLatestPersonInput { $0.rawValue == raw ? 0.01 : 1_000 }
      XCTAssertEqual(since, 0.01, "\(name) counts as the person's")
    }
    // #695: the null event (type 0) is the system's at the engine's own requests, and a reading of any type from 32 up is
    // the any-type one again (run 49299478551): none of them is the person's.
    for raw: UInt32 in [0, 32, 33, 40, ~0] {
      XCTAssertEqual(secondsSinceLatestPersonInput { $0.rawValue == raw ? 0.01 : 1_000 }, 1_000, "type \(raw) is not read")
    }
  }

  /// A scroll or gesture (any of the hands-on kinds) while the watch runs ends it as a key does.
  func testAScrollOrGestureEndsTheWatch() {
    let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
    let watches = AfterActionWatches()
    watches.watchAfterMenuPress(user: user, pid: target, pressBegan: seam.clock, cursorAtPress: nil, system: seam.system)
    seam.advance(200)
    seam.secondsSincePersonInput = secondsSinceLatestPersonInput { $0.rawValue == 31 ? 0.05 : 1_000 }  // a swipe to the app's Space
    seam.frontmost = target
    seam.advance(menuPressRepairWindowMs)
    XCTAssertEqual(seam.reactivated, [], "the person's swipe is theirs")
  }

  /// A real move (the cursor more than `personMoveTolerance` from where it was at the press) is the person's; an
  /// event that moves nothing, or a cursor that cannot be read, is not.
  func testACursorMovedFromThePressEndsTheWatchAndAnUnmovedOneDoesNot() {
    let at = CGPoint(x: 500, y: 400)
    for (moved, ends) in [(CGPoint(x: 510, y: 400), true), (CGPoint(x: 502, y: 401), false), (at, false)] {
      let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
      seam.cursorLocation = at
      let watches = AfterActionWatches()
      watches.watchAfterMenuPress(user: user, pid: target, pressBegan: seam.clock, cursorAtPress: at, system: seam.system)
      seam.advance(200)
      seam.cursorLocation = moved
      seam.frontmost = target
      seam.advance(10)
      XCTAssertEqual(seam.reactivated, ends ? [] : [user], "cursor at \(moved)")
    }
    let unread = GuardSeam(frontmost: user, reactivationTakesFront: true)
    let unreadWatches = AfterActionWatches()
    unreadWatches.watchAfterMenuPress(user: user, pid: target, pressBegan: unread.clock, cursorAtPress: at, system: unread.system)
    unread.frontmost = target
    unread.advance(10)
    XCTAssertEqual(unread.reactivated, [user], "a cursor that cannot be read counts no move")
  }
}
