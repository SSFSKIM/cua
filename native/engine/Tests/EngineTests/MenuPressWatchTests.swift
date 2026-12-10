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
    watches.watchAfterMenuPress(user: user, pid: target, system: seam.system)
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
    seam.advance(deliveryRepairWindowMs)
    XCTAssertFalse(watches.watching, "ended at the repair window")
    seam.frontmost = target
    seam.advance(deliveryRepairWindowMs)
    XCTAssertEqual(seam.reactivated, [user], "nothing after the window")
  }

  /// The observation an agent sends at once after the press settles past the moment the window shows: a request that
  /// only observes leaves the menu press's watch running, and it still puts the user's app back. Any other request, and
  /// an observation after any other watch (a click's), ends the watch as before.
  func testAnObservationAtOnceLeavesTheMenuPressWatchRunning() throws {
    XCTAssertEqual(observingMethods, ["get_app_state", "list_apps", "resolve_app"])
    let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
    let watches = AfterActionWatches()
    watches.watchAfterMenuPress(user: user, pid: target, system: seam.system)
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
    seam.advance(deliveryRepairWindowMs)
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

  /// The watch's own rules hold: the next request's cancel, the person's input, a third app in front and a refused
  /// re-activation each end it with no repair after.
  func testTheWatchEndsOnItsOwnRules() {
    let cancelled = GuardSeam(frontmost: user, reactivationTakesFront: true)
    let cancelledWatches = AfterActionWatches()
    cancelledWatches.watchAfterMenuPress(user: user, pid: target, system: cancelled.system)
    cancelledWatches.cancel()
    cancelled.frontmost = target
    cancelled.advance(deliveryRepairWindowMs)
    XCTAssertEqual(cancelled.reactivated, [], "the next request ends it")

    let person = GuardSeam(frontmost: user, reactivationTakesFront: true)
    let personWatches = AfterActionWatches()
    personWatches.watchAfterMenuPress(user: user, pid: target, system: person.system)
    person.advance(100)
    person.secondsSinceInput = 0.05  // the person clicked the target's new window
    person.frontmost = target
    person.advance(deliveryRepairWindowMs)
    XCTAssertEqual(person.reactivated, [], "the person's input since the press is theirs")
    XCTAssertFalse(personWatches.watching)

    let third = GuardSeam(frontmost: user, reactivationTakesFront: true)
    let thirdWatches = AfterActionWatches()
    thirdWatches.watchAfterMenuPress(user: user, pid: target, system: third.system)
    third.frontmost = other
    third.advance(20)
    third.frontmost = target
    third.advance(deliveryRepairWindowMs)
    XCTAssertEqual(third.reactivated, [], "a third app in front is the person's")

    let refused = GuardSeam(frontmost: user, reactivates: false)
    let refusedWatches = AfterActionWatches()
    refusedWatches.watchAfterMenuPress(user: user, pid: target, system: refused.system)
    refused.frontmost = target
    refused.advance(deliveryRepairWindowMs)
    XCTAssertEqual(refused.reactivated, [user], "one refused re-activation, then the watch ends")
    XCTAssertNil(refusedWatches.wire, "a refused re-activation is no repair")
  }
}
