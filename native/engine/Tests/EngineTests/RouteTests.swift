import AppKit
import CoreGraphics
import Foundation
import XCTest
@testable import Engine

// M1a's input routes (the spec's Design, "Input", "Keys", "Text"; Interfaces, input results and errors): the clicks'
// ladder 1 → 3 with the descendant hit-test gate, route 2′ for keys, route 3's guard refusing as activationFailed with
// the click's events never posted, the activation click skipped outside the window's frame, the screen-update hold's
// cap, and the forbidden list on the target's owning process. Everything runs over synthetic data and recorded seams:
// nothing here posts, activates, holds the screen or reads another process.

// MARK: The route choice

final class ElementClickPlanTests: XCTestCase {
  private func plan(forced: InputRoute? = nil, button: MouseButton = .left, count: Int = 1, role: String = "AXButton",
                    actions: [String], descendant: Bool = false, gateCalls: UnsafeMutablePointer<Int>? = nil) throws -> ElementClickPlan {
    try elementClickPlan(forced: forced, button: button, count: count, role: role, actions: actions) {
      gateCalls?.pointee += 1
      return descendant ? .descendant : .element
    }
  }

  func testAPlainClickOnAnAdvertisingElementTakesItsAction() throws {
    XCTAssertEqual(try plan(actions: ["AXShowMenu", "AXPress"]), .action("AXPress"))
    XCTAssertEqual(try plan(actions: ["AXPress", "AXPick"]), .action("AXPick"), "AXPick before AXPress (F §5.1)")
  }

  func testTheGateSendsAClickWhosePointLandsOnADescendantToRouteThree() throws {
    XCTAssertEqual(try plan(actions: ["AXPress"], descendant: true), .synthesized(.activation))
  }

  func testEverySynthesizedClickGoesByRouteThreeAndTheGateRunsOnlyForARouteOneCandidate() throws {
    var calls = 0
    // No advertised action: the TextEdit document's text area and a Finder row's cell (the second sitting).
    XCTAssertEqual(try plan(role: "AXTextArea", actions: ["AXShowMenu", "AXScrollToVisible"], gateCalls: &calls), .synthesized(.activation))
    // Right clicks and multi-clicks are synthesized whatever the element advertises (AXShowMenu is never used).
    XCTAssertEqual(try plan(button: .right, actions: ["AXPress", "AXShowMenu"], gateCalls: &calls), .synthesized(.activation))
    XCTAssertEqual(try plan(count: 2, actions: ["AXPress"], gateCalls: &calls), .synthesized(.activation))
    XCTAssertEqual(try plan(button: .middle, actions: ["AXPress"], gateCalls: &calls), .synthesized(.activation))
    XCTAssertEqual(calls, 0, "the hit-test is taken only for a click route 1 could carry")
    _ = try plan(actions: ["AXPress"], gateCalls: &calls)
    XCTAssertEqual(calls, 1)
  }

  /// The vendor opens a menu-bar item by recording its menu (FUN_100083904's role test), never by a press or a
  /// synthesized click: a click that reaches the plan (the record path, MenuRecord.swift, takes the plain left click on
  /// an item with a menu before it) is refused before anything is posted, whatever the button, count or forced route,
  /// and the gate is never consulted. The menu bar's own node is refused the same way: a synthesized click at its
  /// midpoint would land on one of its items.
  func testEveryClickOnAMenuBarItemOrTheMenuBarIsRefused() {
    var calls = 0
    for role in ["AXMenuBarItem", "AXMenuBar"] {
    for (forced, button, count) in [(InputRoute?.none, MouseButton.left, 1), (nil, .right, 1), (nil, .left, 2), (.action, .left, 1),
                                    (.activation, .left, 1), (.plainPost, .left, 1)] {
      XCTAssertThrowsError(try plan(forced: forced, button: button, count: count, role: role, actions: ["AXPress", "AXCancel"],
                                    gateCalls: &calls)) { error in
        XCTAssertEqual((error as? EngineError)?.errorName, "menuBarItemUnsupported")
        let message = (error as? EngineError)?.message ?? ""
        XCTAssertTrue(message.contains("Only a plain left click") && message.contains("Nothing was clicked"), message)
        XCTAssertTrue(message.contains("keyboard shortcut") && message.contains("pressKey"), "the sentence names the alternative: \(message)")
        XCTAssertFalse(message.contains("M2a"), "no milestone names in model-facing text")
      }
    }
    }
    XCTAssertEqual(calls, 0)
  }

  func testNoDefaultChoiceIsEverRouteTwoOrTwoPrime() throws {
    for button in [MouseButton.left, .right, .middle] {
      for count in [1, 2, 3] {
        for actions in [[], ["AXPress"], ["AXPick"], ["AXShowMenu"]] {
          for role in ["AXButton", "AXMenuButton", "AXRow"] {
            for descendant in [false, true] {
              let chosen = try plan(button: button, count: count, role: role, actions: actions, descendant: descendant)
              XCTAssertNotEqual(chosen, .synthesized(.commandPost))
              XCTAssertNotEqual(chosen, .synthesized(.plainPost))
            }
          }
        }
      }
    }
    XCTAssertEqual(coordinateClickRoute(forced: nil), .activation, "every coordinate click goes by route 3")
  }

  func testAForcedRouteIsTheSpikesAndSkipsTheGate() throws {
    var calls = 0
    XCTAssertEqual(try plan(forced: .commandPost, actions: ["AXPress"], gateCalls: &calls), .synthesized(.commandPost))
    XCTAssertEqual(try plan(forced: .plainPost, actions: ["AXPress"], gateCalls: &calls), .synthesized(.plainPost))
    XCTAssertEqual(try plan(forced: .activation, actions: ["AXPress"], gateCalls: &calls), .synthesized(.activation))
    XCTAssertEqual(try plan(forced: .action, actions: ["AXPress"], descendant: true, gateCalls: &calls), .action("AXPress"))
    XCTAssertEqual(calls, 0)
    XCTAssertThrowsError(try plan(forced: .action, actions: ["AXShowMenu"])) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, "invalidArguments")
    }
    XCTAssertEqual(coordinateClickRoute(forced: .commandPost), .commandPost)
    XCTAssertEqual(coordinateClickRoute(forced: .plainPost), .plainPost)
  }
}

// MARK: The element click's record (#188)

/// What an element click's result meta says of how it was carried: the plan (the element's own action or a synthesized
/// click), why the ladder chose it, and the hit-test's answer against the element when one was taken, so a recorded
/// click on a text field tells an AXPress (which keeps the field's selection) from a synthesized click (which places a
/// caret). Value-free: action names and enumeration words only.
final class ElementClickRecordTests: XCTestCase {
  private func record(forced: InputRoute? = nil, button: MouseButton = .left, count: Int = 1, actions: [String],
                      hit: HitRelation? = nil) throws -> ElementClickRecord {
    let plan = try elementClickPlan(forced: forced, button: button, count: count, role: "AXTextArea", actions: actions) { hit ?? .noAnswer }
    return elementClickRecord(plan, forced: forced, button: button, count: count, actions: actions, hit: hit)
  }

  func testEachRungOfTheLadderNamesWhyItWasTaken() throws {
    // The Electron field advertises AXPress and the application's hit-test answers the field itself (hold 10).
    let pressed = try record(actions: ["AXPress", "AXShowMenu", "AXScrollToVisible"], hit: .element)
    XCTAssertEqual(pressed.plan, .action("AXPress"))
    XCTAssertEqual(pressed.reason, .advertised)
    // The gate: the point lands inside the element, so the click is synthesized.
    XCTAssertEqual(try record(actions: ["AXPress"], hit: .descendant).reason, .descendant)
    // The TextEdit text view advertises no press; no hit-test was taken for the plan.
    let synthesized = try record(actions: ["AXShowMenu"])
    XCTAssertEqual(synthesized.plan, .synthesized(.activation))
    XCTAssertEqual(synthesized.reason, .noAction)
    XCTAssertEqual(try record(button: .right, actions: ["AXPress"]).reason, .notPlainLeft)
    XCTAssertEqual(try record(count: 2, actions: ["AXPress"]).reason, .notPlainLeft)
    XCTAssertEqual(try record(forced: .activation, actions: ["AXPress"]).reason, .forced)
    XCTAssertEqual(try record(forced: .action, actions: ["AXPress"]).reason, .forced)
  }

  func testTheWireNamesThePlanTheReasonAndTheHitAgainstTheApplicationsHitTest() throws {
    let pressed = try record(actions: ["AXPress"], hit: .element).wire
    XCTAssertEqual(pressed["plan"] as? String, "action")
    XCTAssertEqual(pressed["action"] as? String, "AXPress")
    XCTAssertEqual(pressed["reason"] as? String, "advertised")
    XCTAssertEqual(pressed["hit"] as? String, "element")
    XCTAssertEqual(pressed["hitTest"] as? String, "application", "cua hit-tests the owner's application element, not the window")
    var synthesized = try record(actions: ["AXShowMenu"])
    XCTAssertEqual(synthesized.wire["plan"] as? String, "synthesized")
    XCTAssertNil(synthesized.wire["action"])
    XCTAssertNil(synthesized.wire["hit"], "no hit-test taken: none reported")
    XCTAssertNil(synthesized.wire["hitTest"])
    synthesized.hit = .ancestor  // the synthesized click's own reach check, recorded after it
    XCTAssertEqual(synthesized.wire["hit"] as? String, "ancestor")
    for relation in [HitRelation.noAnswer, .element, .descendant, .ancestor, .other] {
      XCTAssertEqual(try record(actions: ["AXShowMenu"], hit: relation).wire["hit"] as? String, "\(relation)")
    }
    XCTAssertTrue(JSONSerialization.isValidJSONObject(pressed))
  }

  func testTheInputMetaCarriesTheRecordOnlyForAnElementClick() throws {
    var meta = InputMeta(ExecutionContext(connection: ConnectionState(id: 1, fd: -1), receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
    XCTAssertNil(meta.wire["elementClick"])
    meta.elementClick = try record(actions: ["AXPress"], hit: .element)
    XCTAssertEqual((meta.wire["elementClick"] as? [String: Any])?["plan"] as? String, "action")
  }
}

// MARK: A coordinate click's placement (#259)

final class CoordinateClickRecordTests: XCTestCase {
  /// #259's cell: the Electron fixture's window 720 × 560 at (140, 100), a screenshot at scale 2, the point [120, 168].
  private let windowFrame = CGRect(x: 140, y: 100, width: 720, height: 560)
  private func target(windowID: CGWindowID? = 41) -> ClickTarget {
    ClickTarget(point: CGPoint(x: 200, y: 184), windowFrame: windowFrame, windowID: windowID, pid: 990_001)
  }

  /// Every step from the model's point to the posted events, as numbers: the screenshot point as given, the window-local
  /// point the conversion computed, the global location and the window location the events carry, the AX frame the
  /// conversion used, and the frame read again just before the events (null until read).
  func testTheRecordNamesEveryStepOfTheConversionAsNumbers() throws {
    var record = CoordinateClickRecord(screenshotPoint: CGPoint(x: 120, y: 168), windowPoint: CGPoint(x: 60, y: 84), target: target())
    let wire = record.wire
    XCTAssertEqual(wire["screenshotPoint"] as? NSDictionary, ["x": 120, "y": 168])
    XCTAssertEqual(wire["windowPoint"] as? NSDictionary, ["x": 60, "y": 84])
    XCTAssertEqual(wire["postedLocation"] as? NSDictionary, ["x": 200, "y": 184])
    XCTAssertEqual(wire["postedWindowLocation"] as? NSDictionary, ["x": 60, "y": 84], "the point less the frame's origin, unflipped")
    XCTAssertEqual(wire["windowFrame"] as? NSDictionary, ["x": 140, "y": 100, "width": 720, "height": 560])
    XCTAssertTrue(wire["frameBeforePost"] is NSNull, "not read yet")
    record.frameBeforePost = CGRect(x: 140, y: 116, width: 720, height: 544)
    XCTAssertEqual(record.wire["frameBeforePost"] as? NSDictionary, ["x": 140, "y": 116, "width": 720, "height": 544])
    XCTAssertTrue(JSONSerialization.isValidJSONObject(record.wire))
    let unnamed = CoordinateClickRecord(screenshotPoint: CGPoint(x: 120, y: 168), windowPoint: CGPoint(x: 60, y: 84), target: target(windowID: nil))
    XCTAssertTrue(unnamed.wire["postedWindowLocation"] is NSNull, "no window number: no window location is stamped")
  }

  /// The posted fields are the click events' own: every event's global location, and the window location the events
  /// are stamped with (`stampWindow`'s, through the one helper it stamps by).
  func testThePostedFieldsAreTheClickEventsOwn() throws {
    let record = CoordinateClickRecord(screenshotPoint: CGPoint(x: 120, y: 168), windowPoint: CGPoint(x: 60, y: 84), target: target())
    let events = clickEvents(target(), button: .left, count: 2, flags: [])
    XCTAssertEqual(events.count, 4)
    for event in events { XCTAssertEqual(event.location, record.postedLocation) }
    XCTAssertEqual(stampedWindowLocation(target().point, id: 41, frame: windowFrame), record.postedWindowLocation)
    XCTAssertNil(stampedWindowLocation(target().point, id: nil, frame: windowFrame), "stampWindow stamps nothing without an id")
    XCTAssertNil(stampedWindowLocation(target().point, id: 41, frame: nil))
  }

  func testTheInputMetaCarriesTheRecordOnlyForACoordinateClick() {
    var meta = InputMeta(ExecutionContext(connection: ConnectionState(id: 1, fd: -1), receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
    XCTAssertNil(meta.wire["coordinateClick"])
    meta.coordinateClick = CoordinateClickRecord(screenshotPoint: CGPoint(x: 120, y: 168), windowPoint: CGPoint(x: 60, y: 84), target: target())
    XCTAssertEqual((meta.wire["coordinateClick"] as? [String: Any])?["windowPoint"] as? NSDictionary, ["x": 60, "y": 84])
  }
}

// MARK: The descendant hit-test gate

final class DescendantGateTests: XCTestCase {
  /// A synthetic tree by parent: 1 the window, 2 a web area under it, 3 a link inside the web area, 4 its text, 5 a
  /// sibling button of the web area.
  private let parents: [Int: Int] = [2: 1, 3: 2, 4: 3, 5: 1]
  private func lands(_ hit: Int?, on target: Int, parents: [Int: Int]? = nil) -> Bool {
    let table = parents ?? self.parents
    return landsOnStrictDescendant(hit, of: target, parent: { table[$0] }, same: { $0 == $1 })
  }

  func testAPointOnAStrictDescendantSendsTheClickToSynthesis() {
    XCTAssertTrue(lands(3, on: 2), "a child")
    XCTAssertTrue(lands(4, on: 2), "a grandchild")
  }

  func testAPointOnTheElementItselfOrOutsideItsSubtreeKeepsTheAction() {
    XCTAssertFalse(lands(2, on: 2), "the control itself: not strict")
    XCTAssertFalse(lands(5, on: 2), "a sibling")
    XCTAssertFalse(lands(1, on: 2), "an ancestor")
    XCTAssertFalse(lands(nil, on: 2), "no hit")
  }

  func testTheWalkIsBoundedOnACycle() {
    XCTAssertFalse(lands(7, on: 2, parents: [7: 8, 8: 7]))
    // 300 levels, the vendor's cap: a target 301 parents up is not found.
    var deep: [Int: Int] = [:]
    for level in 0..<400 { deep[level] = level + 1 }
    XCTAssertTrue(lands(0, on: 300, parents: deep))
    XCTAssertFalse(lands(0, on: 301, parents: deep))
  }
}

// MARK: The visible frame

final class VisibleFrameTests: XCTestCase {
  /// A synthetic element: its role, frame, parent and actions.
  private struct Node {
    let role: String
    let frame: CGRect?
    let parent: Int?
    var actions: [String] = []
  }

  private func visible(_ id: Int, in nodes: [Int: Node]) -> CGRect? {
    visibleFrame(of: id, frame: { nodes[$0]?.frame }, role: { nodes[$0]?.role }, parent: { nodes[$0]?.parent },
                 actions: { nodes[$0]?.actions ?? [] })
  }

  /// Finder's list as the real tree has it (spike/iter1-input/cua/run-1/goldens/finder.action.after-diff.skyshot.json:
  /// the AXScrollArea at y 313, the AXOutline's rows from y 340): a window, a scroll area whose frame includes the column
  /// header's band (100–127 here), the header, the outline scrolled up, and rows at their content positions.
  private let finder: [Int: Node] = [
    0: Node(role: "AXApplication", frame: nil, parent: nil),
    1: Node(role: "AXWindow", frame: CGRect(x: 0, y: 0, width: 800, height: 600), parent: 0),
    2: Node(role: "AXScrollArea", frame: CGRect(x: 0, y: 100, width: 800, height: 300), parent: 1),
    3: Node(role: "AXOutline", frame: CGRect(x: 0, y: -900, width: 800, height: 4000), parent: 2),
    4: Node(role: "AXRow", frame: CGRect(x: 0, y: 200, width: 800, height: 20), parent: 3),
    5: Node(role: "AXRow", frame: CGRect(x: 0, y: 60, width: 800, height: 20), parent: 3),     // above the scroll area
    6: Node(role: "AXRow", frame: CGRect(x: 0, y: 390, width: 800, height: 20), parent: 3),    // half shown
    7: Node(role: "AXRow", frame: CGRect(x: 0, y: 105, width: 800, height: 20), parent: 3),    // under the header, inside the scroll area
    8: Node(role: "AXGroup", frame: CGRect(x: 0, y: 100, width: 800, height: 27), parent: 2),   // the column header
    9: Node(role: "AXCell", frame: CGRect(x: 0, y: 200, width: 400, height: 20), parent: 4),
  ]

  func testARowScrolledOutOfItsListIsNotVisibleThoughItLiesInsideTheWindow() {
    XCTAssertEqual(visible(4, in: finder), CGRect(x: 0, y: 200, width: 800, height: 20))
    XCTAssertNil(visible(5, in: finder), "outside the scroll area: refused by the walk")
    XCTAssertEqual(visible(6, in: finder), CGRect(x: 0, y: 390, width: 800, height: 10))
    XCTAssertNil(clickablePoint(frame: visible(5, in: finder), visibleIn: finder[1]!.frame))
  }

  private func relation(_ hit: Int?, _ target: Int) -> HitRelation {
    hitRelation(hit, to: target, parent: { self.finder[$0]?.parent }, same: { $0 == $1 })
  }

  /// The header band lies inside the scroll area's frame, so the walk keeps a row scrolled under it; the hit-test at
  /// the chosen point, which answers the header, refuses it.
  func testARowUnderTheColumnHeaderIsRefusedByTheHitTest() {
    XCTAssertEqual(visible(7, in: finder), CGRect(x: 0, y: 105, width: 800, height: 20), "the frame walk cannot see the header")
    XCTAssertEqual(relation(8, 7), .other)
    XCTAssertTrue(relation(8, 7).covered, "the header answers: refused, never clicked through")
  }

  func testTheElementOrADescendantConfirmsThePoint() {
    for (hit, expected) in [(4, HitRelation.element), (9, .descendant)] {
      XCTAssertEqual(relation(hit, 4), expected)
      XCTAssertFalse(relation(hit, 4).covered)
      XCTAssertFalse(relation(hit, 4).unconfirmed)
    }
  }

  /// No answer (a timeout, a busy app) or a container (coarse hit-testing answers the window or the app) cannot confirm a
  /// cover, and the vendor has no such check: the click proceeds, reported as unconfirmed.
  func testNoAnswerOrAnAncestorProceedsUnconfirmed() {
    for (hit, expected) in [(Int?.none, HitRelation.noAnswer), (3, .ancestor), (1, .ancestor), (0, .ancestor)] {
      XCTAssertEqual(relation(hit, 4), expected, "\(String(describing: hit))")
      XCTAssertFalse(relation(hit, 4).covered)
      XCTAssertTrue(relation(hit, 4).unconfirmed)
    }
  }

  func testTheUnconfirmedPointIsReportedInTheMetaOnlyWhenSet() {
    var meta = InputMeta(ExecutionContext(connection: ConnectionState(id: 1, fd: -1), receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
    XCTAssertNil(meta.wire["pointUnconfirmed"])
    meta.pointUnconfirmed = true
    XCTAssertEqual(meta.wire["pointUnconfirmed"] as? Bool, true)
  }

  func testWebContentScrolledOutOfThePageIsNotVisible() {
    // Chrome: the window, the web area's viewport below the tab strip, a link scrolled above it.
    let chrome: [Int: Node] = [
      1: Node(role: "AXWindow", frame: CGRect(x: 80, y: 60, width: 1000, height: 760), parent: nil),
      2: Node(role: "AXGroup", frame: CGRect(x: 80, y: 60, width: 1000, height: 760), parent: 1),
      3: Node(role: "AXWebArea", frame: CGRect(x: 80, y: 140, width: 1000, height: 680), parent: 2),
      4: Node(role: "AXGroup", frame: CGRect(x: 80, y: -400, width: 1000, height: 3000), parent: 3),
      5: Node(role: "AXLink", frame: CGRect(x: 100, y: 90, width: 60, height: 20), parent: 4),
      6: Node(role: "AXLink", frame: CGRect(x: 100, y: 300, width: 60, height: 20), parent: 4),
    ]
    XCTAssertNil(visible(5, in: chrome), "inside the window, under the tab strip: not visible")
    XCTAssertEqual(visible(6, in: chrome), CGRect(x: 100, y: 300, width: 60, height: 20))
  }

  func testAGroupClipsOnlyWhenItScrollsByThePage() {
    var nodes: [Int: Node] = [
      1: Node(role: "AXWindow", frame: CGRect(x: 0, y: 0, width: 800, height: 600), parent: nil),
      2: Node(role: "AXGroup", frame: CGRect(x: 0, y: 0, width: 800, height: 100), parent: 1),
      3: Node(role: "AXButton", frame: CGRect(x: 10, y: 200, width: 50, height: 20), parent: 2),
    ]
    XCTAssertEqual(visible(3, in: nodes), CGRect(x: 10, y: 200, width: 50, height: 20), "a plain group does not clip")
    nodes[2]!.actions = ["AXScrollDownByPage"]
    XCTAssertNil(visible(3, in: nodes), "a page-scrolling group does (the vendor's FUN_10078e9b8)")
  }

  func testTheWalkStopsAtTheWindowSheetMenuOrPopover() {
    // A sheet over its window: the sheet clips and ends the walk, so the window's frame is never read.
    let nodes: [Int: Node] = [
      1: Node(role: "AXWindow", frame: CGRect(x: 0, y: 0, width: 10, height: 10), parent: nil),
      2: Node(role: "AXSheet", frame: CGRect(x: 100, y: 100, width: 400, height: 300), parent: 1),
      3: Node(role: "AXButton", frame: CGRect(x: 420, y: 360, width: 70, height: 30), parent: 2),
    ]
    XCTAssertEqual(visible(3, in: nodes), CGRect(x: 420, y: 360, width: 70, height: 30))
  }

  func testAMenuBarItemKeepsItsWholeFrame() {
    // TextEdit's File item: its ancestors are the menu bar and the application, and its frame lies outside every window.
    let nodes: [Int: Node] = [
      0: Node(role: "AXApplication", frame: nil, parent: nil),
      1: Node(role: "AXMenuBar", frame: CGRect(x: 0, y: 0, width: 1512, height: 30), parent: 0),
      2: Node(role: "AXMenuBarItem", frame: CGRect(x: 116, y: 0, width: 42, height: 30), parent: 1),
    ]
    XCTAssertEqual(visible(2, in: nodes), CGRect(x: 116, y: 0, width: 42, height: 30))
    XCTAssertEqual(clickablePoint(frame: visible(2, in: nodes), visibleIn: nil), CGPoint(x: 137, y: 15), "no window of its own to cut by")
  }

  func testNoFrameNoPointAndOnlyAFramelessClippingAncestorRefuses() {
    XCTAssertNil(visible(9, in: [9: Node(role: "AXButton", frame: nil, parent: nil)]), "a frame that cannot be read now is refused")
    for role in ["AXScrollArea", "AXWebArea", "AXWindow", "AXSheet", "AXMenu", "AXPopover"] {
      let nodes: [Int: Node] = [
        1: Node(role: role, frame: nil, parent: nil),
        2: Node(role: "AXButton", frame: CGRect(x: 1, y: 1, width: 10, height: 10), parent: 1),
      ]
      XCTAssertNil(visible(2, in: nodes), "a \(role) whose frame cannot be read: nothing known to show (the vendor's nil)")
    }
    let scrolling: [Int: Node] = [
      1: Node(role: "AXGroup", frame: nil, parent: nil, actions: ["AXScrollUpByPage"]),
      2: Node(role: "AXButton", frame: CGRect(x: 1, y: 1, width: 10, height: 10), parent: 1),
    ]
    XCTAssertNil(visible(2, in: scrolling), "a page-scrolling group clips, so its missing frame refuses too")
    let plain: [Int: Node] = [
      1: Node(role: "AXGroup", frame: nil, parent: nil),
      2: Node(role: "AXButton", frame: CGRect(x: 1, y: 1, width: 10, height: 10), parent: 1),
    ]
    XCTAssertEqual(visible(2, in: plain), CGRect(x: 1, y: 1, width: 10, height: 10), "a non-clipping role without a frame does not clip")
  }
}

// MARK: Points

final class ClickPointTests: XCTestCase {
  func testTheClickablePointIsTheMidpointOfTheVisiblePart() {
    let window = CGRect(x: 100, y: 100, width: 400, height: 300)
    XCTAssertEqual(clickablePoint(frame: CGRect(x: 150, y: 150, width: 100, height: 40), visibleIn: window), CGPoint(x: 200, y: 170))
    // Cut by the window's bottom edge: the midpoint of what shows.
    XCTAssertEqual(clickablePoint(frame: CGRect(x: 150, y: 380, width: 100, height: 40), visibleIn: window), CGPoint(x: 200, y: 390))
    XCTAssertNil(clickablePoint(frame: CGRect(x: 150, y: 450, width: 100, height: 40), visibleIn: window), "wholly outside")
    XCTAssertNil(clickablePoint(frame: CGRect(x: 150, y: 150, width: 0, height: 40), visibleIn: window), "no area")
    XCTAssertNil(clickablePoint(frame: nil, visibleIn: window))
    XCTAssertEqual(clickablePoint(frame: CGRect(x: 0, y: 0, width: 10, height: 10), visibleIn: nil), CGPoint(x: 5, y: 5), "no window frame to cut by")
  }

  func testTheActivationClickIsSkippedOutsideTheWindowsFrame() {
    // The second sitting's readings (U13): TextEdit's point 16 points below the top edge, inside; Chrome's at the
    // screen's bottom-left corner, outside its frame.
    let textEdit = CGRect(x: 80, y: 60, width: 610, height: 860)
    let window = ActivationHit(role: "AXWindow", actions: [])
    XCTAssertEqual(activationClickDecision(CGPoint(x: 110, y: 76), windowFrame: textEdit, sparing: nil) { window }, .posted)
    let chrome = CGRect(x: 80, y: 60, width: 1000, height: 760)
    XCTAssertEqual(activationClickDecision(CGPoint(x: -1, y: 1441), windowFrame: chrome, sparing: nil) { window }, .outsideFrame)
    XCTAssertEqual(activationClickDecision(CGPoint(x: 1080, y: 400), windowFrame: chrome, sparing: nil) { window }, .outsideFrame, "the far edge is outside")
    XCTAssertEqual(activationClickDecision(nil, windowFrame: chrome, sparing: nil) { window }, .noPoint, "the attribute unsupported")
    XCTAssertEqual(activationClickDecision(CGPoint(x: 110, y: 76), windowFrame: nil, sparing: nil) { window }, .outsideFrame, "no frame to place it in")
  }
}

// MARK: Route 3's activation and its guard

final class ActivationGuardTests: XCTestCase {
  private let target: pid_t = 990_001, user: pid_t = 990_002, other: pid_t = 990_003
  private let frame = CGRect(x: 80, y: 60, width: 610, height: 860)

  private func activation(_ seam: GuardSeam, activationPoint: CGPoint? = nil) -> FakeActivation {
    seam.activationPoint = activationPoint
    return FakeActivation(pid: target, window: AXUIElementCreateApplication(target), windowFrame: frame, windowID: 41,
                          system: seam.system)
  }

  /// The click at the activation point only inside the window's frame; outside it, or with no point, the inert click
  /// outside the frame (#187, 2026-11-01), so the arm subtype 1 sets is always consumed. All to the target's pid.
  func testTheActivationClickIsPostedAtThePointOnlyInsideTheWindowsFrame() throws {
    let inside = GuardSeam(frontmost: user)
    try activation(inside, activationPoint: CGPoint(x: 110, y: 76)).activate()
    XCTAssertEqual(inside.posts.map(\.kind), [.appKit(1), .mouse(.leftMouseDown), .mouse(.leftMouseUp)])
    XCTAssertEqual(inside.posts.map(\.pid), [target, target, target])
    XCTAssertEqual(inside.posts[1].location, CGPoint(x: 110, y: 76))

    let outside = GuardSeam(frontmost: user)
    try activation(outside, activationPoint: CGPoint(x: -1, y: 1441)).activate()
    XCTAssertEqual(outside.posts.map(\.kind), [.appKit(1), .mouse(.leftMouseDown), .mouse(.leftMouseUp)], "Chrome's: the inert click")
    XCTAssertEqual(outside.posts[1].location, CGPoint(x: -1, y: 1441), "far enough outside: at the point itself")
    XCTAssertEqual(outside.posts.map(\.pid), [target, target, target])

    let unsupported = GuardSeam(frontmost: user)
    try activation(unsupported, activationPoint: nil).activate()
    XCTAssertEqual(unsupported.posts.map(\.kind), [.appKit(1), .mouse(.leftMouseDown), .mouse(.leftMouseUp)])
    XCTAssertEqual(unsupported.posts[1].location, CGPoint(x: frame.minX - 24, y: frame.midY), "no point: the offset point")
  }

  func testTheTargetComingToTheFrontIsRefusedAfterTheUsersAppIsBroughtBack() {
    let seam = GuardSeam(frontmost: user, frontmostAfterPost: target)
    let subject = activation(seam)
    XCTAssertThrowsError(try subject.activate()) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, "activationFailed")
      XCTAssertTrue((error as? EngineError)?.message.contains("the frontmost app was restored") == true)
    }
    XCTAssertEqual(seam.reactivated, [user], "the engine undoes the activation it caused")
    XCTAssertEqual(seam.releases, 1)
  }

  /// #671: an app that activates itself takes the front again once the guard's one re-activation has brought the user's
  /// app back. The refusal starts the after-action watch on the watches it is given, which puts the user's app back again
  /// within a sample, records the repair under the refusal's time, and ends at the repair window.
  func testTheRefusalWatchesTheFrontAfterTheAppTakesItAgain() throws {
    let seam = GuardSeam(frontmost: user, frontmostAfterPost: target, reactivationTakesFront: true)
    let watches = AfterActionWatches()
    XCTAssertThrowsError(try activation(seam).activate(refusalWatch: watches)) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, "activationFailed")
    }
    let refusedAt = seam.clock
    XCTAssertEqual(seam.reactivated, [user])
    XCTAssertTrue(watches.watching, "the watch runs on after the refusal")
    seam.frontmost = target  // the app activates itself again
    seam.advance(15)
    XCTAssertEqual(seam.reactivated, [user, user], "the user's app made frontmost again")
    XCTAssertEqual(seam.frontmost, user)
    let wire = try XCTUnwrap(watches.wire)
    XCTAssertEqual(wire["repairs"] as? Int, 1)
    let actions = try XCTUnwrap(wire["actions"] as? [[String: Any]])
    XCTAssertEqual(actions.first?["postedAt"] as? Int, Int(GuardSeam.unixEpoch) + Int(refusedAt), "keyed by the refusal's time")
    seam.advance(deliveryRepairWindowMs)
    XCTAssertFalse(watches.watching, "ended at the repair window after the refusal")
    seam.frontmost = target
    seam.advance(deliveryRepairWindowMs)
    XCTAssertEqual(seam.reactivated.count, 2, "nothing after the window")
  }

  /// #695: the refusal's watch reads the person's input from the refusal on (`PersonInput`). #701 (ruling 1696): what can
  /// make a switch: their click since ends it with nothing put back; their move since, or a click before it, leaves it
  /// repairing.
  func testTheRefusalsWatchReadsThePersonFromTheRefusalOn() throws {
    for (label, after, ends) in [("a click since the refusal", "click", true), ("moved since the refusal", "move", false),
                                 ("a click before it", "", false)] {
      let seam = GuardSeam(frontmost: user, frontmostAfterPost: target, reactivationTakesFront: true)
      seam.cursorLocation = CGPoint(x: 500, y: 400)
      seam.secondsSincePersonInput = 0.5  // half a second before: before the refusal
      let watches = AfterActionWatches()
      XCTAssertThrowsError(try activation(seam).activate(refusalWatch: watches))
      XCTAssertTrue(watches.watching, label)
      if after == "click" { seam.personInputAt = seam.clock + 1 }
      if after == "move" { seam.cursorLocation = CGPoint(x: 540, y: 400) }
      seam.frontmost = target
      seam.advance(15)
      XCTAssertEqual(seam.reactivated, ends ? [user] : [user, user], label)
      XCTAssertEqual(watches.watching, !ends, label)
    }
  }

  /// #701 (ruling 1696): the person's input that can make a switch since the guard began (their click into another
  /// window of theirs) leaves the target's window above the one the guard read: it is not raised back, and the guard's
  /// wait ends there with the order as it is. Their typing, or input before the guard began, does not: the window is
  /// raised back as before.
  func testTheGuardRaisesNoWindowBackAfterThePersonsSwitch() throws {
    for (label, scene, stands) in [("a click since the guard began", { (seam: GuardSeam) in seam.personInputAt = 2 }, true),
                                   ("typing since it began", { seam in seam.personInputAt = 2; seam.personInputMakesNoSwitch = true }, false),
                                   ("a click before it began", { seam in seam.secondsSincePersonInput = 0.5 }, false)] {
      let seam = GuardSeam(frontmost: user)
      seam.targetAbove = true
      scene(seam)
      XCTAssertNoThrow(try activation(seam).activate(), label)
      XCTAssertEqual(seam.raises, stands ? 0 : 1, label)
      XCTAssertEqual(seam.targetAbove, stands, label)
      XCTAssertEqual(seam.reactivated, [], label)
    }
  }

  /// #701: the person's input that can make a switch since the guard read the user's front (a click, a ⌘-Tab, a swipe)
  /// makes the target's front theirs, so the refusal re-activates nothing and starts no watch, and says so. Ruling 1696:
  /// their typing, a move or a scroll make no switch, so a self-activating app's steal while they type is put back and
  /// watched as before, as is one with input before the guard began, or none.
  func testThePersonsInputSinceTheGuardBeganLeavesTheTargetInFrontWithNoWatch() throws {
    let cases: [(String, (GuardSeam) -> Void, Bool)] = [
      ("a click since the guard began", { $0.personInputAt = 2 }, true),
      ("typing since the guard began", { $0.personInputAt = 2; $0.personInputMakesNoSwitch = true }, false),
      ("a move since the guard began", { seam in
        seam.cursorLocation = CGPoint(x: 500, y: 400)
        var reads = 0  // the focus check's read and the guard's own of the user's front come first
        seam.onFrontmostRead = { reads += 1; if reads > 2 { seam.cursorLocation = CGPoint(x: 540, y: 400) } }
      }, false),
      ("input before the guard began", { $0.secondsSincePersonInput = 0.5 }, false),
      ("no input", { _ in }, false),
    ]
    for (label, scene, stands) in cases {
      let seam = GuardSeam(frontmost: user, frontmostAfterPost: target, reactivationTakesFront: true)
      scene(seam)
      let watches = AfterActionWatches()
      XCTAssertThrowsError(try activation(seam).activate(refusalWatch: watches), label) { error in
        XCTAssertEqual((error as? EngineError)?.errorName, "activationFailed", label)
        let message = (error as? EngineError)?.message ?? ""
        XCTAssertEqual(message.contains("after the person's own input, and was left in front"), stands, label)
        XCTAssertEqual(message.contains("the frontmost app was restored"), !stands, label)
      }
      XCTAssertEqual(seam.reactivated, stands ? [] : [user], label)
      XCTAssertEqual(watches.watching, !stands, label)
      XCTAssertEqual(seam.releases, 1, label)
      XCTAssertEqual(seam.posts.map(\.kind).filter { $0 == .mouse(.leftMouseDown) }.count, 1, "\(label): the activation's click alone, nothing of the action's")
    }
  }

  /// The watch after a refusal is the after-action watch, so the next request's cancel ends it before it repairs.
  func testTheNextRequestCancelsTheRefusalsWatch() {
    let seam = GuardSeam(frontmost: user, frontmostAfterPost: target, reactivationTakesFront: true)
    let watches = AfterActionWatches()
    XCTAssertThrowsError(try activation(seam).activate(refusalWatch: watches))
    watches.cancel()
    seam.frontmost = target
    seam.advance(deliveryRepairWindowMs)
    XCTAssertEqual(seam.reactivated, [user], "only the guard's own re-activation")
    XCTAssertNil(watches.wire)
  }

  /// Only the refusal because the target came to the front starts a watch, and only once its re-activation was accepted:
  /// not a guard that passes (the ordinary path), a third app's front (the user's), the guard's timeout, or a refused
  /// re-activation (on which the watch itself would end).
  func testNoWatchStartsExceptAfterTheTargetCameToTheFrontAndTheUsersAppWasBroughtBack() throws {
    let passed = GuardSeam(frontmost: user)
    let passedWatches = AfterActionWatches()
    try activation(passed).activate(refusalWatch: passedWatches)
    XCTAssertFalse(passedWatches.watching)
    XCTAssertEqual(passed.scheduledBy, [.holdRelease], "the hold's cap alone: no watch sample scheduled")

    let third = GuardSeam(frontmost: user, frontmostAfterPost: other)
    let thirdWatches = AfterActionWatches()
    XCTAssertThrowsError(try activation(third).activate(refusalWatch: thirdWatches))
    XCTAssertFalse(thirdWatches.watching)

    let timedOut = GuardSeam(frontmost: user, targetInFront: { _ in true })
    let timedOutWatches = AfterActionWatches()
    XCTAssertThrowsError(try activation(timedOut).activate(refusalWatch: timedOutWatches))
    XCTAssertFalse(timedOutWatches.watching)

    let refused = GuardSeam(frontmost: user, frontmostAfterPost: target, reactivates: false)
    let refusedWatches = AfterActionWatches()
    XCTAssertThrowsError(try activation(refused).activate(refusalWatch: refusedWatches))
    XCTAssertFalse(refusedWatches.watching)
  }

  func testThePanelsAppComingToTheFrontIsTheEnginesDoingToo() {
    // The target is a panel's service (990_001); the bound app (990_004) is what comes to the front.
    let app: pid_t = 990_004
    let seam = GuardSeam(frontmost: user, frontmostAfterPost: app)
    let subject = FakeActivation(pid: target, appPid: app, window: AXUIElementCreateApplication(target), windowFrame: frame, windowID: 41,
                                 system: seam.system)
    XCTAssertThrowsError(try subject.activate()) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, "activationFailed")
    }
    XCTAssertEqual(seam.reactivated, [user])
  }

  func testARestoreThatFailsIsNotReportedAsDone() {
    let seam = GuardSeam(frontmost: user, frontmostAfterPost: target, reactivates: false)
    XCTAssertThrowsError(try activation(seam).activate()) { error in
      let message = (error as? EngineError)?.message ?? ""
      XCTAssertTrue(message.contains("could not be restored"), message)
      XCTAssertFalse(message.contains("was restored"), message)
    }
    XCTAssertEqual(seam.reactivated, [user])
  }

  func testAnotherAppComingToTheFrontIsRefusedWithoutTakingItBack() {
    // Most likely the user's own switch: the engine fails the action and leaves the front alone.
    let seam = GuardSeam(frontmost: user, frontmostAfterPost: other)
    XCTAssertThrowsError(try activation(seam).activate()) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, "activationFailed")
    }
    XCTAssertEqual(seam.reactivated, [])
  }

  func testAGuardThatNeverSettlesTimesOutAtOneSecond() {
    let seam = GuardSeam(frontmost: user, targetInFront: { _ in true })
    let subject = activation(seam)
    XCTAssertThrowsError(try subject.activate()) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, "activationFailed")
    }
    XCTAssertGreaterThan(seam.raises, 0, "the user's window is raised over the target's on every unsettled sample")
    XCTAssertGreaterThanOrEqual(seam.clock, 1_000)
    XCTAssertLessThan(seam.clock, 1_000 + 2 * seam.step)
    XCTAssertEqual(seam.releases, 1)
    XCTAssertEqual(seam.releasedAt, 100)
  }

  /// #701's high review: a sample whose follow reads (the person typing, their app slow) carry it past the guard's 1 s is
  /// its last; no sample begins after the timeout.
  func testAGuardWhoseReadsRunPastItsTimeoutTakesNoFurtherSample() {
    let seam = GuardSeam(frontmost: user)
    seam.personInputAt = 5
    seam.personInputMakesNoSwitch = true
    seam.keyPressedAt = 5
    seam.userWindowList = [42]
    seam.followReadCost = 20
    var began: [Double] = []
    seam.onFrontmostRead = { began.append(seam.clock); seam.targetAboveWindows = [42] }  // raised over again every sample
    XCTAssertThrowsError(try activation(seam).activate()) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, "activationFailed")
    }
    XCTAssertGreaterThan(seam.raisedWindows.count, 1)
    XCTAssertLessThan(began.last ?? .infinity, activationGuardTimeoutMs, "every sample began inside the guard's time")
    XCTAssertGreaterThanOrEqual(seam.clock, activationGuardTimeoutMs)
  }

  func testTheScreenUpdateHoldIsReleasedWellBeforeASlowGuardEnds() throws {
    // The target's window orders above the user's for the first five samples, so the guard runs eight 40 ms samples.
    let seam = GuardSeam(frontmost: user, step: 40, targetInFront: { sample in sample <= 5 })
    let subject = activation(seam)
    try subject.activate()
    XCTAssertEqual(seam.holds, 1)
    XCTAssertEqual(seam.releases, 1, "released once")
    XCTAssertEqual(seam.releasedAt, 100, "by the cap's timer, between samples")
    XCTAssertEqual(subject.guardMs, 320, "the guard itself ran on")
    XCTAssertLessThan(activationHoldCapMs, 1_000 / 4)
  }

  func testTheCapHoldsWhileTheGuardIsBlocked() {
    // A raise blocked for 500 ms (an app slow to answer its AX request): the timer releases the hold at 100 ms all the
    // same, while the guard goes on to settle.
    let seam = GuardSeam(frontmost: user, step: 10, raiseCost: 500, targetInFront: { $0 == 1 })
    let subject = activation(seam)
    XCTAssertNoThrow(try subject.activate())
    XCTAssertEqual(seam.releasedAt, 100)
    XCTAssertEqual(seam.releases, 1)
    XCTAssertEqual(subject.guardMs, 540)
  }

  func testAQuickGuardHoldsThroughToItsEnd() throws {
    let seam = GuardSeam(frontmost: user, step: 10)
    let subject = activation(seam)
    try subject.activate()
    XCTAssertEqual(seam.releasedAt, 30, "three stable 10 ms samples, then the release, as the vendor's hold")
    XCTAssertEqual(subject.guardMs, 30)
  }
}

// MARK: A synthesized click's delivery

final class ClickDeliveryTests: XCTestCase {
  private let target: pid_t = 990_001, user: pid_t = 990_002
  private let frame = CGRect(x: 80, y: 60, width: 610, height: 860)

  private func clickTarget() -> ClickTarget {
    ClickTarget(point: CGPoint(x: 300, y: 400), windowFrame: frame, windowID: 41, pid: target)
  }

  private func meta() -> InputMeta {
    InputMeta(ExecutionContext(connection: ConnectionState(id: 1, fd: -1), receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
  }

  func testAFailedGuardIsRefusedWithTheClicksEventsNeverPosted() {
    let seam = GuardSeam(frontmost: user, frontmostAfterPost: target)
    let activation = FakeActivation(pid: target, window: AXUIElementCreateApplication(target), windowFrame: frame, windowID: 41, system: seam.system)
    var meta = meta()
    XCTAssertThrowsError(try deliverClick(clickTarget(), route: .activation, button: .left, count: 1, activation: activation,
                                          targetActive: { false }, post: seam.system.post, meta: &meta)) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, "activationFailed")
    }
    XCTAssertFalse(seam.posts.contains { if case .mouse = $0.kind { return true } else { return false } },
                   "no mouse event: the activation click is outside here, and the click's own events are never posted")
    XCTAssertEqual(seam.posts.map(\.kind), [.appKit(1)], "never retried with ⌘ or otherwise")
    XCTAssertEqual(meta.inputRoute, .activation, "the refusal names the route that failed")
    XCTAssertNil(meta.startedAt)
    XCTAssertNil(meta.endedAt)
    XCTAssertNotNil(meta.activationGuardMs, "the failed guard's duration is kept for the diagnosis")
  }

  /// #671 through a click: in shared mode the refusal runs the connection's after-action watch, so an app that takes the
  /// front again (here at the activation's undoing, whose subtype 2 brings it forward) is put behind the user's app once
  /// more; in dedicated mode, which puts nothing back, the guard's one re-activation stands alone.
  func testARefusedClicksAppThatTakesTheFrontAgainIsWatchedInSharedModeOnly() throws {
    for mode in [DesktopMode.shared, .dedicated] {
      let seam = GuardSeam(frontmost: user, frontmostAfterPost: target, reactivationTakesFront: true)
      let connection = ConnectionState(id: 1, fd: -1)
      connection.desktop = mode
      var meta = InputMeta(ExecutionContext(connection: connection, receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
      XCTAssertThrowsError(try click(seam, meta: &meta)) { error in
        XCTAssertEqual((error as? EngineError)?.errorName, "activationFailed")
      }
      XCTAssertEqual(seam.frontmost, target, "the undoing's subtype 2 brought the app forward again")
      seam.advance(15)
      if mode == .shared {
        XCTAssertEqual(seam.reactivated, [user, user], "the watch put the user's app back")
        XCTAssertEqual(seam.frontmost, user)
        XCTAssertEqual(connection.afterAction.wire?["repairs"] as? Int, 1)
      } else {
        XCTAssertEqual(seam.reactivated, [user], "dedicated: the guard's own re-activation only")
        XCTAssertFalse(connection.afterAction.watching)
      }
    }
  }

  func testRouteThreePostsThePlainClickAfterTheActivationAndWithdrawsIt() throws {
    let seam = GuardSeam(frontmost: user)
    let activation = FakeActivation(pid: target, window: AXUIElementCreateApplication(target), windowFrame: frame, windowID: 41, system: seam.system)
    var meta = meta()
    try deliverClick(clickTarget(), route: .activation, button: .left, count: 1, activation: activation, targetActive: { false },
                     post: seam.system.post, meta: &meta)
    XCTAssertEqual(seam.posts.map(\.kind), [.appKit(1), .mouse(.leftMouseDown), .mouse(.leftMouseUp), .appKit(2)])
    XCTAssertEqual(seam.posts.compactMap(\.flags), [[], []], "no ⌘ on route 3's click")
    XCTAssertEqual(meta.inputRoute, .activation)
    XCTAssertNotNil(meta.startedAt)
    XCTAssertNotNil(meta.activationGuardMs)
  }

  func testAnAppThatAlreadyBelievesItHasFocusTakesRouteThreeWithNoActivation() throws {
    let seam = GuardSeam(frontmost: target)
    let activation = FakeActivation(pid: target, window: AXUIElementCreateApplication(target), windowFrame: frame, windowID: 41, system: seam.system)
    var meta = meta()
    try deliverClick(clickTarget(), route: .activation, button: .left, count: 1, activation: activation, targetActive: { true },
                     post: seam.system.post, meta: &meta)
    XCTAssertEqual(seam.posts.map(\.kind), [.mouse(.leftMouseDown), .mouse(.leftMouseUp)])
    XCTAssertEqual(meta.inputRoute, .activation)
    XCTAssertNil(meta.activationGuardMs, "no guard ran")
  }

  func testTheCursorIsToldAfterTheGuardAndBeforeTheClicksEventsAndNeverForARefusedClick() throws {
    // The agent cursor's pointer hook (the spec's Design, "Hooks"): it only enqueues, so it is told once the click is
    // sure to go out, just before its events; a click the guard refuses moves no cursor.
    let refused = GuardSeam(frontmost: user, frontmostAfterPost: target)
    var announced = 0
    var meta = meta()
    XCTAssertThrowsError(try deliverClick(clickTarget(), route: .activation, button: .left, count: 1,
                                          activation: FakeActivation(pid: target, window: AXUIElementCreateApplication(target), windowFrame: frame,
                                                                     windowID: 41, system: refused.system),
                                          targetActive: { false }, announce: { announced += 1 }, post: refused.system.post, meta: &meta))
    XCTAssertEqual(announced, 0)
    let seam = GuardSeam(frontmost: target)
    var postsWhenAnnounced: Int?
    meta = self.meta()
    try deliverClick(clickTarget(), route: .activation, button: .left, count: 1,
                     activation: FakeActivation(pid: target, window: AXUIElementCreateApplication(target), windowFrame: frame, windowID: 41, system: seam.system),
                     targetActive: { true }, announce: { postsWhenAnnounced = seam.posts.count }, post: seam.system.post, meta: &meta)
    XCTAssertEqual(postsWhenAnnounced, 0, "told before the click's events")
    XCTAssertEqual(seam.posts.count, 2)
    var stopped = 0
    meta = self.meta()
    XCTAssertThrowsError(try deliverClick(clickTarget(), route: .plainPost, button: .left, count: 1, activation: nil, targetActive: { true },
                                          beforePosting: { throw userChanged("TextEdit") }, announce: { stopped += 1 },
                                          post: { _, _ in }, meta: &meta))
    XCTAssertEqual(stopped, 0, "an in-flight stop before the events moves no cursor")
  }

  // MARK: The delivery guard (#200)

  private func freshActivation(_ seam: GuardSeam) -> FakeActivation {
    FakeActivation(pid: target, window: AXUIElementCreateApplication(target), windowFrame: frame, windowID: 41, system: seam.system)
  }

  private func click(_ seam: GuardSeam, activation: FakeActivation? = nil, count: Int = 1, meta: inout InputMeta) throws {
    try deliverClick(clickTarget(), route: .activation, button: .left, count: count, activation: activation ?? freshActivation(seam),
                     targetActive: { false }, post: seam.system.post, meta: &meta)
  }

  /// The click's own mouse down raises the target's window above the user's (AppKit's ordering click): the guard that
  /// follows the click's events raises the user's window back, inside the activation's one screen-update hold.
  func testARaiseAtTheClickIsUndoneInsideTheActivationsOneHold() throws {
    let seam = GuardSeam(frontmost: user)
    seam.targetAbove = false
    var postsAtRaise: Int?
    seam.onMouseDown = { seam.targetAbove = true; postsAtRaise = seam.posts.count }
    var meta = meta()
    try click(seam, meta: &meta)
    XCTAssertEqual(seam.targetAbove, false, "the user's window is back on top")
    XCTAssertEqual(seam.raises, 1)
    XCTAssertEqual(seam.holds, 1, "one hold for the activation and the click")
    XCTAssertEqual(seam.releases, 1)
    XCTAssertNotNil(postsAtRaise)
    let delivery = try XCTUnwrap(meta.delivery)
    XCTAssertEqual(delivery.restores, 1)
    XCTAssertFalse(delivery.frontmostRestored)
    XCTAssertFalse(delivery.raiseLeft)
    XCTAssertFalse(delivery.capped)
    XCTAssertEqual(delivery.restoreLatencyMs, 10, "found at the first sample after the click")
    XCTAssertEqual(delivery.guardMs, deliveryGuardMinimumMs, "the restore's sample, three stable ones, and on to the minimum wait")
    XCTAssertEqual(seam.releasedAt, seam.clock, "released once the delivery guard settled")
    XCTAssertEqual(delivery.screenHoldMs, seam.releasedAt, "the hold ran from the activation's start (clock 0)")
    XCTAssertEqual(Double(delivery.releasedAt - delivery.holdStartedAt), try XCTUnwrap(seam.releasedAt) - 0,
                   "the hold's start on the release's Unix clock: the activation's, before the click's events")
    XCTAssertEqual(meta.activationGuardMs, 10, "the activation's own guard settles on one sample when a delivery guard follows")
    XCTAssertEqual(seam.posts.map(\.kind), [.appKit(1), .mouse(.leftMouseDown), .mouse(.leftMouseUp), .appKit(2)])
  }

  /// A click that brings the target's process to the front: the user's app is made frontmost again.
  func testTheFrontmostProcessIsRestoredWhenTheClickBringsTheTargetForward() throws {
    let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
    seam.onMouseDown = { seam.frontmost = self.target }
    var meta = meta()
    try click(seam, meta: &meta)
    XCTAssertEqual(seam.reactivated, [user])
    XCTAssertEqual(meta.delivery?.frontmostRestored, true)
    XCTAssertEqual(meta.delivery?.raiseLeft, false)
  }

  /// A third app coming to the front during the click is most likely the user's own switch: left alone.
  func testAThirdAppComingToTheFrontDuringTheClickIsLeftAlone() throws {
    let seam = GuardSeam(frontmost: user)
    seam.onMouseDown = { seam.frontmost = 990_003 }
    var meta = meta()
    try click(seam, meta: &meta)
    XCTAssertEqual(seam.reactivated, [])
    XCTAssertEqual(meta.delivery?.otherAppFront, true)
    XCTAssertEqual(seam.releases, 1)
  }

  /// A target that keeps raising itself: the guard stops at the hold's cap, leaves the raise as it is and says so, and
  /// never takes a second hold.
  func testARaiseStillThereAtTheCapIsLeftAndReportedWithNoSecondHold() throws {
    // The activation's own sample finds the order right; every sample after the click finds the target above again.
    let seam = GuardSeam(frontmost: user, targetInFront: { sample in sample > 1 })
    var meta = meta()
    try click(seam, meta: &meta)
    let delivery = try XCTUnwrap(meta.delivery)
    XCTAssertTrue(delivery.capped)
    XCTAssertTrue(delivery.raiseLeft)
    XCTAssertGreaterThan(delivery.restores, 0)
    XCTAssertEqual(seam.holds, 1, "never a second hold")
    XCTAssertEqual(seam.releases, 1)
    XCTAssertEqual(delivery.screenHoldMs, activationHoldCapMs)
    XCTAssertGreaterThan(seam.repairsOutsideHold, 0, "after the release it keeps repairing inside the repair window")
    XCTAssertTrue(delivery.repairedAfterRelease)
    XCTAssertGreaterThanOrEqual(delivery.guardMs, deliveryRepairWindowMs, "until the window ends, the raise never settling")
  }

  /// #200's first live sample: the app raised only after the cap had released the hold. The guard repairs it after the
  /// release, inside the repair window, reported apart from the restores made under the hold.
  func testARaiseFoundAfterTheReleaseIsRepairedAndReportedApart() throws {
    // 40 ms samples: the activation's sample at 40, the post, a stable sample at 80, the raise found at 120 (past the cap).
    let seam = GuardSeam(frontmost: user, step: 40, targetInFront: { sample in sample == 3 })
    var meta = meta()
    try click(seam, meta: &meta)
    let delivery = try XCTUnwrap(meta.delivery)
    XCTAssertTrue(delivery.capped)
    XCTAssertTrue(delivery.repairedAfterRelease)
    XCTAssertEqual(delivery.repairAfterReleaseLatencyMs, 80)
    XCTAssertEqual(delivery.restores, 0, "none under the hold")
    XCTAssertFalse(delivery.raiseLeft)
    XCTAssertEqual(seam.repairsOutsideHold, 1)
    XCTAssertEqual(seam.holds, 1, "never a second hold")
  }

  /// The person's input since the click stops the repairs after the release: their own click into the app is never
  /// undone. The raise is left, reported.
  func testAPersonsInputSinceTheClickStopsTheRepairsAfterTheRelease() throws {
    let seam = GuardSeam(frontmost: user, step: 40, targetInFront: { sample in sample >= 3 })
    seam.secondsSincePersonInput = 0.01
    var meta = meta()
    try click(seam, meta: &meta)
    let delivery = try XCTUnwrap(meta.delivery)
    XCTAssertTrue(delivery.personInput)
    XCTAssertFalse(delivery.repairedAfterRelease)
    XCTAssertTrue(delivery.raiseLeft)
    XCTAssertEqual(seam.repairsOutsideHold, 0)
  }

  /// #701 (ruling 1696): the person's move since the click (the cursor gone from where it was as the events went), their
  /// scroll, and an event of none of the person's kinds (the system's null event at the engine's own request) make no
  /// switch, so the repairs after the release go on through them, as with no input (#695 stopped on the move).
  func testNoMoveScrollOrNullEventStopsTheRepairsAfterTheRelease() throws {
    let at = CGPoint(x: 500, y: 400)
    let cases: [(String, (GuardSeam) -> Void)] = [
      ("moved since the events", { seam in seam.onFrontmostRead = { if seam.clock >= 100 { seam.cursorLocation = CGPoint(x: 520, y: 400) } } }),
      ("moved before the events", { seam in seam.onFrontmostRead = { if seam.clock < 40 { seam.cursorLocation = CGPoint(x: 560, y: 400) } } }),
      ("a scroll since the events", { seam in seam.personInputAt = 100; seam.personInputMakesNoSwitch = true }),
      ("the null event", { seam in seam.secondsSincePersonInput = secondsSinceLatestPersonInput { $0.rawValue == 0 ? 0.005 : 1_000 } }),
    ]
    for (label, scene) in cases {
      let seam = GuardSeam(frontmost: user, step: 40, targetInFront: { sample in sample >= 3 })
      seam.cursorLocation = at
      scene(seam)
      var meta = meta()
      try click(seam, meta: &meta)
      let delivery = try XCTUnwrap(meta.delivery)
      XCTAssertFalse(delivery.personInput, label)
      XCTAssertTrue(delivery.repairedAfterRelease, label)
      XCTAssertGreaterThan(seam.repairsOutsideHold, 0, label)
    }
  }

  /// #697: the person's switch inside the hold, their click into the target's window bringing its app forward 25 ms
  /// after the click's events, is never undone: nothing re-activated, the guard ends there with the hold released, and
  /// no after-action watch takes over. The same app coming forward with no input of the person's is still answered.
  func testThePersonsSwitchToTheTargetInsideTheHoldIsNeverUndone() throws {
    for person in [true, false] {
      let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
      seam.onFrontmostRead = {
        guard seam.clock == 40 else { return }
        if person { seam.personInputAt = 35 }
        seam.frontmost = self.target
      }
      let connection = ConnectionState(id: 7, fd: -1)
      var meta = InputMeta(ExecutionContext(connection: connection, receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
      try click(seam, meta: &meta)
      let delivery = try XCTUnwrap(meta.delivery)
      XCTAssertEqual(delivery.personInput, person)
      XCTAssertEqual(delivery.capped, false, "inside the hold: the events at 10, main's cap at 100")
      if person {
        XCTAssertEqual(seam.reactivated, [], "the person's switch stands")
        XCTAssertTrue(delivery.raiseLeft, "the order left as the person made it")
        XCTAssertEqual(seam.releasedAt, 40, "the hold released as the guard ends, not held to its cap")
        seam.advance(deliveryRepairWindowMs)
        XCTAssertEqual(seam.reactivated, [], "no watch takes over from it")
        XCTAssertEqual(seam.frontmost, target)
      } else {
        XCTAssertEqual(seam.reactivated, [user], "the engine's own click bringing the app forward is answered as before")
        XCTAssertTrue(delivery.frontmostRestored)
        XCTAssertFalse(delivery.raiseLeft)
      }
    }
  }

  /// #697 under #321's hold (held until the order reads back, capped 200 ms after the events): the person's switch 110 ms
  /// after the events, past main's 100 ms cap and inside this one, stands too.
  func testThePersonsSwitchInsideAnActivationPointsHoldIsNeverUndone() throws {
    let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
    reordering(seam, until: 60)
    let reorder = seam.onFrontmostRead
    seam.onFrontmostRead = {
      reorder?()
      if seam.clock == 120 { seam.personInputAt = 118; seam.frontmost = self.target }
    }
    var meta = meta()
    let subject = activation(seam, at: insidePoint)
    try click(seam, activation: subject, meta: &meta)
    XCTAssertEqual(subject.clickKind, .activationPoint)
    let delivery = try XCTUnwrap(meta.delivery)
    XCTAssertGreaterThan(delivery.restores, 0, "the click's own raise repaired inside the hold, before the person's input")
    XCTAssertTrue(delivery.personInput)
    XCTAssertEqual(seam.reactivated, [], "the person's switch stands")
    XCTAssertFalse(delivery.capped)
    XCTAssertEqual(seam.releasedAt, 120, "released as the guard ends, before the cap 200 ms after the events")
    XCTAssertEqual(seam.repairsOutsideHold, 0)
  }

  /// #697: the person's click into another of their own windows inside the hold, with the target's window still above
  /// the one the guard keeps: that window is not raised back over the person's choice. A repair made before their input
  /// stands; none is made after it; and input before the activation's guard began never stops the hold's repair. #701:
  /// input after the guard began and before the click's events stops it as input after the events does.
  func testNoRepairInsideTheHoldAfterThePersonsInputAndInputBeforeTheGuardStopsNothing() throws {
    // The click's own raise at its mouse down (events at 10), repaired at 20; the person's click at 45; the target's
    // window above the user's again at 50.
    let after = GuardSeam(frontmost: user)
    after.targetAbove = false
    after.onMouseDown = { if after.clock > 0 { after.targetAbove = true } }
    after.onFrontmostRead = { if after.clock == 50 { after.personInputAt = 45; after.targetAbove = true } }
    var meta = meta()
    try click(after, meta: &meta)
    var delivery = try XCTUnwrap(meta.delivery)
    XCTAssertEqual(after.raises, 1, "the repair before the person's input, none after it")
    XCTAssertEqual(delivery.restores, 1)
    XCTAssertTrue(delivery.personInput)
    XCTAssertTrue(delivery.raiseLeft)
    XCTAssertEqual(after.releasedAt, 50)

    // The person's click half a second before the activation's guard began: the click's raise is repaired inside the
    // hold as on main.
    let before = GuardSeam(frontmost: user)
    before.targetAbove = false
    before.secondsSincePersonInput = 0.5
    before.onMouseDown = { if before.clock > 0 { before.targetAbove = true } }
    meta = self.meta()
    try click(before, meta: &meta)
    delivery = try XCTUnwrap(meta.delivery)
    XCTAssertEqual(before.raises, 1)
    XCTAssertFalse(delivery.personInput)
    XCTAssertFalse(delivery.raiseLeft)
    XCTAssertEqual(delivery.guardMs, deliveryGuardMinimumMs)

    // Their click at 5, after the activation's guard began at 0 and before the events at 10: theirs, as after the events.
    let during = GuardSeam(frontmost: user)
    during.targetAbove = false
    during.personInputAt = 5
    during.onMouseDown = { if during.clock > 0 { during.targetAbove = true } }
    meta = self.meta()
    try click(during, meta: &meta)
    delivery = try XCTUnwrap(meta.delivery)
    XCTAssertEqual(during.raises, 0)
    XCTAssertTrue(delivery.personInput)
    XCTAssertTrue(delivery.raiseLeft)
  }

  /// #701 (ruling 1696's Return row): the person's key opens a window of their own app inside the hold (their Return, which
  /// stops no repair): the guard keeps that window on top from then on, read as their app's focused window, and never
  /// raises the one it first read over it, whether the target's window lies between the two or above both (then the new
  /// one is raised), or their Return is handled between the guard's read of their front window and its raise. With their
  /// app's focused window unchanged, the one the guard read is raised back as ever; with it unread, nothing is raised and
  /// the raise is reported left.
  func testAWindowThePersonsAppOpensIsKeptOnTopAndNeverCoveredByTheOneTheGuardRead() throws {
    for (label, focused, above, raised) in [("between the new window and the old", 43, [42], [CGWindowID]()),
                                            ("above both", 43, [42, 43], [43]),
                                            ("no new window", 42, [42], [42])] as [(String, CGWindowID, [CGWindowID], [CGWindowID])] {
      let seam = GuardSeam(frontmost: user)
      seam.personInputAt = 15
      seam.personInputMakesNoSwitch = true
      seam.keyPressedAt = 15  // their Return
      seam.targetAboveWindows = []
      seam.onFrontmostRead = { if seam.clock == 20 { seam.keyWindowAfterFirstRead = focused; seam.targetAboveWindows = Set(above) } }
      var meta = meta()
      try click(seam, meta: &meta)
      let delivery = try XCTUnwrap(meta.delivery)
      XCTAssertEqual(seam.raisedWindows, raised, label)
      XCTAssertFalse(delivery.personInput, label)
      XCTAssertFalse(delivery.raiseLeft, label)
      XCTAssertEqual(seam.frontmost, user, label)
    }

    // Their Return handled between the guard's read of their front window (the old one) and its raise: the window it
    // opened, under the old one once that is raised, is raised back over it and kept; the old one is never raised again.
    let between = GuardSeam(frontmost: user)
    between.personInputAt = 15
    between.personInputMakesNoSwitch = true
    between.keyPressedAt = 15  // their Return
    between.targetAboveWindows = []
    between.userWindowList = [42]
    between.onFrontmostRead = {
      if between.clock == 20 { between.targetAboveWindows = [42] }
      if between.clock == 60 { between.targetAboveWindows = [43] }
    }
    between.onRaise = { id in
      if id == 42, between.userWindowList == [42] { between.userWindowList = [43, 42] }
      between.keyWindowAfterFirstRead = id  // its AXRaise makes the window raised their app's front one
    }
    var opened = meta()
    try click(between, meta: &opened)
    between.advance(deliveryRepairWindowMs)
    XCTAssertEqual(between.raisedWindows, [42, 43, 43], "the old window raised once, then the new one over it, and kept")
    XCTAssertFalse(try XCTUnwrap(opened.delivery).raiseLeft)

    // The same, with their click between the raise and the window read after it: the window opened is not raised over
    // what they chose (review of d08abe233).
    let clicked = GuardSeam(frontmost: user)
    clicked.personInputAt = 15
    clicked.personInputMakesNoSwitch = true
    clicked.keyPressedAt = 15  // their Return
    clicked.targetAboveWindows = []
    clicked.userWindowList = [42]
    clicked.onFrontmostRead = { if clicked.clock == 20 { clicked.targetAboveWindows = [42] } }
    clicked.onRaise = { id in
      if id == 42, clicked.userWindowList == [42] { clicked.userWindowList = [43, 42]; clicked.personInputMakesNoSwitch = false }
    }
    var stopped = meta()
    try click(clicked, meta: &stopped)
    XCTAssertEqual(clicked.userWindowList, [43, 42], "the window opened at the raise")
    XCTAssertEqual(clicked.raisedWindows, [42], "their click since: the window opened is left where it is")

    // A window their app opened behind between two samples, not in a raise's read and raise: never raised over the one
    // it keeps focused (review of d08abe233).
    let behind = GuardSeam(frontmost: user)
    behind.personInputAt = 15
    behind.personInputMakesNoSwitch = true
    behind.keyPressedAt = 15  // their Return
    behind.targetAboveWindows = []
    behind.userWindowList = [42]
    behind.onFrontmostRead = {
      if behind.clock == 20 { behind.targetAboveWindows = [42] }
      if behind.clock == 40 { behind.userWindowList = [42, 43] }
      if behind.clock == 60 { behind.targetAboveWindows = [42] }
    }
    var later = meta()
    try click(behind, meta: &later)
    behind.advance(deliveryRepairWindowMs)
    XCTAssertEqual(behind.userWindowList, [42, 43], "the window opened between the samples")
    XCTAssertEqual(behind.raisedWindows, [42, 42], "only the focused window raised, each time")

    // The same, with their first key arriving during the second raise (the high review of 7f53f16f7): no repair read
    // their app's windows (no key when each read), and the window opened between the samples is never taken for one
    // opened during that raise on what an earlier repair saw.
    let behindTyped = GuardSeam(frontmost: user)
    behindTyped.personInputAt = 15
    behindTyped.personInputMakesNoSwitch = true  // a move: no key yet
    behindTyped.targetAboveWindows = []
    behindTyped.userWindowList = [42]
    behindTyped.onFrontmostRead = {
      if behindTyped.clock == 20 { behindTyped.targetAboveWindows = [42] }
      if behindTyped.clock == 40 { behindTyped.userWindowList = [42, 43] }
      if behindTyped.clock == 60 { behindTyped.targetAboveWindows = [42] }
    }
    behindTyped.onRaise = { _ in
      if behindTyped.raisedWindows.count == 2 { behindTyped.keyPressedAt = behindTyped.clock }  // their first key
    }
    var laterTyped = meta()
    try click(behindTyped, meta: &laterTyped)
    behindTyped.advance(deliveryRepairWindowMs)
    XCTAssertEqual(behindTyped.keyPressedAt, 60, "their first key during the second raise")
    XCTAssertEqual(behindTyped.raisedWindows, [42, 42], "the window behind never raised over the one kept")
    XCTAssertEqual(behindTyped.userWindowListReads, 0)

    let unread = GuardSeam(frontmost: user)
    unread.personInputAt = 15
    unread.personInputMakesNoSwitch = true
    unread.keyPressedAt = 15  // their Return
    unread.targetAboveWindows = []
    unread.onFrontmostRead = { if unread.clock == 20 { unread.keyWindowAfterFirstRead = nil; unread.targetAboveWindows = [42] } }
    var meta = meta()
    try click(unread, meta: &meta)
    let delivery = try XCTUnwrap(meta.delivery)
    XCTAssertEqual(unread.raisedWindows, [], "their front window unread: the old one is not raised over what may be their front now")
    XCTAssertEqual(delivery.restores, 0, "no raise counted that was not made")
    XCTAssertTrue(delivery.raiseLeft)

    // No key of theirs since the guard began (a move, or nothing): nothing of their app is read again (the high review of
    // 7f53f16f7), and the window first read is raised back, as before #701.
    let still = GuardSeam(frontmost: user)
    still.personInputAt = 15
    still.personInputMakesNoSwitch = true  // a move
    still.targetAboveWindows = []
    still.userWindowList = [42]
    still.onFrontmostRead = { if still.clock == 20 { still.keyWindowAfterFirstRead = 43; still.targetAboveWindows = [42] } }
    var moved = self.meta()
    try click(still, meta: &moved)
    XCTAssertEqual(still.raisedWindows, [42])
    XCTAssertEqual(still.userWindowReads, 1, "the window read once, at the guard's start")
    XCTAssertEqual(still.userWindowListReads, 0)
    XCTAssertEqual(still.followReadsGiven, [])

    // Their Return pressed and handled during a raise made without a follow (no key when that repair read): nothing of
    // their app was read before that raise, so the window it opened is left under the one raised (logged: the cost of no
    // follow without a key, the high review of 7f53f16f7; review of e09e5795d had it raised from an earlier repair's read).
    let late = GuardSeam(frontmost: user)
    late.personInputAt = 15
    late.personInputMakesNoSwitch = true
    late.targetAboveWindows = []
    late.userWindowList = [42]
    late.onFrontmostRead = { if late.clock == 20 { late.targetAboveWindows = [42] } }
    late.onRaise = { id in
      if id == 42, late.userWindowList == [42] { late.keyPressedAt = late.clock; late.userWindowList = [43, 42] }
    }
    var typedLate = self.meta()
    try click(late, meta: &typedLate)
    XCTAssertEqual(late.userWindowList, [43, 42], "the window opened at the raise")
    XCTAssertEqual(late.raisedWindows, [42])
    XCTAssertEqual(late.userWindowListReads, 0)

    // Their Return pressed between a repair's reading of their keys (none yet) and its raise, and handled before it: the
    // raise is withheld, and the next sample follows their app's front window, the new one, never covering it.
    for (label, above, raised) in [("the target between the two", [42], [CGWindowID]()), ("the target above both", [42, 43], [43])]
          as [(String, Set<CGWindowID>, [CGWindowID])] {
      let withheld = GuardSeam(frontmost: user)
      withheld.personInputAt = 15
      withheld.personInputMakesNoSwitch = true
      withheld.targetAboveWindows = []
      withheld.userWindowList = [42]
      withheld.onFrontmostRead = { if withheld.clock == 20 { withheld.targetAboveWindows = above } }
      withheld.onKeyPressRead = {
        guard withheld.clock >= 20, withheld.keyPressedAt == nil else { return }
        withheld.keyPressedAt = withheld.clock
        withheld.keyWindowAfterFirstRead = 43
        withheld.userWindowList = [43, 42]
      }
      var typedBetween = self.meta()
      try click(withheld, meta: &typedBetween)
      XCTAssertEqual(withheld.keyPressedAt, 20, label)
      XCTAssertEqual(withheld.raisedWindows, raised, label)
      XCTAssertFalse(try XCTUnwrap(typedBetween.delivery, label).raiseLeft, label)
    }

    // Their app answering the front read halfway through handling their Return (the old window, still focused), the window
    // it opens listed only after that read: the front window is read again before any raise, and the new one raised; the
    // old one is never raised over it (run 49794917230: 1 of 18 Return rows, its corrective raise coming 16 ms after).
    let halfway = GuardSeam(frontmost: user)
    halfway.personInputAt = 15
    halfway.personInputMakesNoSwitch = true
    halfway.keyPressedAt = 15  // their Return
    halfway.targetAboveWindows = []
    halfway.userWindowList = [42]
    halfway.keyWindowAfterFirstRead = 42
    halfway.onFrontmostRead = { if halfway.clock == 20 { halfway.targetAboveWindows = [42, 43] } }
    halfway.onUserWindowRead = {
      if halfway.userWindowReads == 2 { halfway.userWindowList = [43, 42] }  // opened while the old one is answered
      if halfway.userWindowReads == 3 { halfway.keyWindowAfterFirstRead = 43 }
    }
    var answered = self.meta()
    try click(halfway, meta: &answered)
    XCTAssertEqual(halfway.userWindowReads, 3, "the guard's own read, then the front read twice")
    XCTAssertEqual(halfway.raisedWindows, [43], "the new window raised, the old one never")

    // Their Return opening a window in front and their app another behind it, both between the read of its windows and of
    // its front window: the new front one is raised, the one behind never over it (review of e09e5795d).
    let two = GuardSeam(frontmost: user)
    two.personInputAt = 15
    two.personInputMakesNoSwitch = true
    two.keyPressedAt = 15
    two.targetAboveWindows = []
    two.userWindowList = [42]
    two.onFrontmostRead = { if two.clock == 20 { two.keyWindowAfterFirstRead = 43; two.targetAboveWindows = [42, 43] } }
    two.onUserWindowRead = { if two.clock >= 20, two.userWindowList == [42] { two.userWindowList = [43, 44, 42] } }
    var both = self.meta()
    try click(two, meta: &both)
    XCTAssertEqual(two.userWindowList, [43, 44, 42])
    XCTAssertEqual(two.raisedWindows, [43])
  }

  /// #701's window follow on a busy or hung app (the high review of 7f53f16f7): its reads before a repair's raise share
  /// `windowFollowBudgetMs`, and its reads after it another, each given what is left as its timeout, none sent once it is
  /// spent; a repair whose front read is cut off raises nothing (never the window kept, which may lie under a window their
  /// app is busy opening: run 49581434939), and nothing is read once the person's input that stops the repair has come.
  func testTheWindowFollowsReadsAreBoundedAndAReadCutOffRaisesNothing() throws {
    // A hung app: every sample's windows read waits out the whole budget, the front read is never sent, nothing is raised,
    // and the delivery guard ends with its repair window, the raise reported left.
    let hung = GuardSeam(frontmost: user)
    hung.personInputAt = 15
    hung.personInputMakesNoSwitch = true
    hung.keyPressedAt = 15
    hung.targetAboveWindows = []
    hung.userWindowList = [42]
    hung.followReadCost = 10_000
    hung.onFrontmostRead = { if hung.clock == 20 { hung.targetAboveWindows = [42] } }
    var meta = meta()
    try click(hung, meta: &meta)
    var delivery = try XCTUnwrap(meta.delivery)
    XCTAssertGreaterThan(hung.followReadsGiven.count, 1)
    XCTAssertEqual(Set(hung.followReadsGiven), [windowFollowBudgetMs], "each sample's one read, given the whole budget")
    XCTAssertEqual(hung.userWindowReads, 1, "the front read never sent")
    XCTAssertEqual(hung.raisedWindows, [], "the window kept never raised over what their app may have opened")
    XCTAssertEqual(delivery.restores, 0)
    XCTAssertTrue(delivery.raiseLeft)
    XCTAssertLessThanOrEqual(delivery.guardMs, deliveryRepairWindowMs + windowFollowBudgetMs + deliveryGuardSampleMs)

    // Their app busy past the budget (opening the window of their Return): the first repair's reads are cut off and raise
    // nothing; the next, once it answers, follows the new window, which is raised when the target's is above it and kept
    // otherwise. The old window is never raised.
    for (label, above, raised) in [("the target between the two", [42], [CGWindowID]()), ("the target above both", [42, 43], [43])]
          as [(String, Set<CGWindowID>, [CGWindowID])] {
      let busy = GuardSeam(frontmost: user)
      busy.personInputAt = 15
      busy.personInputMakesNoSwitch = true
      busy.keyPressedAt = 15
      busy.targetAboveWindows = []
      busy.userWindowList = [42]
      let busyUntil = 20 + windowFollowBudgetMs + 30
      busy.onFrontmostRead = {
        if busy.clock == 20 { busy.targetAboveWindows = above; busy.keyWindowAfterFirstRead = 43; busy.userWindowList = [43, 42] }
        busy.followReadCost = busy.clock < busyUntil ? busyUntil - busy.clock : 1
      }
      meta = self.meta()
      try click(busy, meta: &meta)
      delivery = try XCTUnwrap(meta.delivery, label)
      XCTAssertEqual(busy.followReadsGiven.first, windowFollowBudgetMs, label)
      XCTAssertEqual(busy.raisedWindows, raised, label)
      XCTAssertFalse(delivery.raiseLeft, label)
    }

    // A slow app inside the budget: their Return's window is followed and raised, their app's windows read before and after
    // the front read (the same: it was not answered halfway); the read after the raise has a budget of its own.
    let slow = GuardSeam(frontmost: user)
    slow.personInputAt = 15
    slow.personInputMakesNoSwitch = true
    slow.keyPressedAt = 15
    slow.targetAboveWindows = []
    slow.userWindowList = [42]
    slow.followReadCost = 20
    slow.onFrontmostRead = { if slow.clock == 20 { slow.keyWindowAfterFirstRead = 43; slow.targetAboveWindows = [42, 43]; slow.userWindowList = [43, 42] } }
    meta = self.meta()
    try click(slow, meta: &meta)
    XCTAssertEqual(slow.followReadsGiven, [windowFollowBudgetMs, windowFollowBudgetMs - 20, windowFollowBudgetMs - 40, windowFollowBudgetMs])
    XCTAssertEqual(slow.raisedWindows, [43])
    XCTAssertEqual(slow.raisedAt, [80])

    // Their click after their key, before the repair: nothing of their app read, nothing raised, the guard ends on it.
    let clicked = GuardSeam(frontmost: user)
    clicked.personInputAt = 18
    clicked.keyPressedAt = 15
    clicked.targetAboveWindows = []
    clicked.userWindowList = [42]
    clicked.onFrontmostRead = { if clicked.clock == 20 { clicked.targetAboveWindows = [42] } }
    meta = self.meta()
    try click(clicked, meta: &meta)
    delivery = try XCTUnwrap(meta.delivery)
    XCTAssertEqual(clicked.followReadsGiven, [])
    XCTAssertEqual(clicked.userWindowReads, 1)
    XCTAssertEqual(clicked.raisedWindows, [])
    XCTAssertTrue(delivery.personInput)
    XCTAssertTrue(delivery.raiseLeft)
  }

  /// The after-action watch makes no raise once its window has closed, however late in it the sample began (the high
  /// review of 7f53f16f7): the follow's reads may carry a sample begun inside the window past its end, so its raise, and
  /// the raise of a window their app opened during it, are each made only inside the window just before them.
  func testTheWatchRaisesNothingPastItsWindowWhateverItsReadsTook() throws {
    for (label, readsPast, raised) in [("the reads before the raise past the window", true, [CGWindowID]()),
                                       ("the read after the raise past the window", false, [42])] as [(String, Bool, [CGWindowID])] {
      let seam = GuardSeam(frontmost: user)
      seam.personInputAt = 15
      seam.personInputMakesNoSwitch = true
      seam.keyPressedAt = 15
      seam.targetAboveWindows = []
      seam.userWindowList = [42]
      let connection = ConnectionState(id: 7, fd: -1)
      let delivery = try XCTUnwrap(click(seam, on: connection).delivery)
      let posted = Double(delivery.postedAt - GuardSeam.unixEpoch)
      var armedAt: Double?
      seam.onFrontmostRead = {
        guard armedAt == nil, seam.clock >= posted + deliveryRepairWindowMs - 20 else { return }
        armedAt = seam.clock
        seam.targetAboveWindows = [42]
        // The two reads before the raise end just past the window's end, or take nothing.
        if readsPast { seam.followReadCost = (posted + deliveryRepairWindowMs - seam.clock) / 2 + 1 }
      }
      seam.onRaise = { id in
        guard id == 42 else { return }
        seam.userWindowList = [43, 42]  // their Return's window, opened during the raise
        seam.followReadCost = posted + deliveryRepairWindowMs - seam.clock  // the read after it ends at the window's end
      }
      seam.advance(deliveryRepairWindowMs)
      XCTAssertNotNil(armedAt, label)
      XCTAssertLessThan(try XCTUnwrap(armedAt, label), posted + deliveryRepairWindowMs, label)
      XCTAssertEqual(seam.raisedWindows, raised, label)
      XCTAssertEqual(connection.afterAction.wire?["repairs"] as? Int, raised.isEmpty ? nil : 1, label)
    }
  }

  /// #701: the person's switch to the target made while the activation was guarded, its front landing only after the
  /// click's events (a ⌘-Tab's or a click's front comes tens of ms after their input), is never undone by the delivery
  /// guard or the after-action watch of the action that ran the activation; a delivery inside an activation another
  /// action ran reads from its own events, as before.
  func testASwitchMadeWhileTheActivationWasGuardedIsKeptAfterTheEvents() throws {
    for lands in [20.0, 200.0] {  // inside the delivery guard, then in the after-action watch
      let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
      seam.personInputAt = 5  // the guard began at 0, the events at 10: ⌘-Tab's ⌘, a modifier change
      seam.onFrontmostRead = { if seam.clock >= lands { seam.frontmost = self.target } }
      let connection = ConnectionState(id: 7, fd: -1)
      var meta = InputMeta(ExecutionContext(connection: connection, receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
      try click(seam, meta: &meta)
      seam.advance(deliveryRepairWindowMs)
      XCTAssertEqual(seam.reactivated, [], "lands at \(lands): the person's switch stands")
      XCTAssertEqual(seam.frontmost, target)
      if lands < deliveryGuardMinimumMs { XCTAssertEqual(meta.delivery?.personInput, true) }
    }
    // A held activation another action ran: this delivery's own reading begins at its events.
    let held = GuardSeam(frontmost: user, reactivationTakesFront: true)
    let standing = freshActivation(held)
    try standing.activate()
    held.personInputAt = held.clock + 1
    held.advance(5)
    var stole = false
    let outcome = try standing.deliver(window: 41, pointer: true, ranBy: nil) {
      held.onFrontmostRead = { if !stole { stole = true; held.frontmost = self.target } }
    }
    XCTAssertEqual(held.reactivated, [user], "input before its own events: the engine's front, put back")
    XCTAssertEqual(outcome?.personInput, false)
  }

  /// #697, the owner's ruling: the person typing into their own app inside the hold (their key 5 ms after the click's
  /// events, the click's own raise of the target's window after it) reorders no window, so the hold's repair of that
  /// raise is made as with no input. #701 (ruling 1696): nor does it switch apps, so the target coming to the front after
  /// it is put back too; past the cap the same, the raise repaired on the display while they type, and their click there
  /// still stops it.
  func testTypingStopsNoRepairInsideTheHoldOrPastItsCap() throws {
    let typed = GuardSeam(frontmost: user)
    typed.targetAbove = false
    typed.personInputAt = 15
    typed.personInputMakesNoSwitch = true
    typed.onFrontmostRead = { if typed.clock == 20 { typed.targetAbove = true } }
    var meta = meta()
    try click(typed, meta: &meta)
    var delivery = try XCTUnwrap(meta.delivery)
    XCTAssertEqual(typed.raises, 1, "the raise put back behind the person's window, unseen")
    XCTAssertFalse(delivery.personInput)
    XCTAssertFalse(delivery.raiseLeft)
    XCTAssertEqual(delivery.guardMs, deliveryGuardMinimumMs)

    var stole = false
    let front = GuardSeam(frontmost: user, reactivationTakesFront: true)
    front.personInputAt = 15
    front.personInputMakesNoSwitch = true
    front.onFrontmostRead = { if front.clock >= 20 && !stole { stole = true; front.frontmost = self.target } }
    meta = self.meta()
    try click(front, meta: &meta)
    delivery = try XCTUnwrap(meta.delivery)
    XCTAssertEqual(front.reactivated, [user], "the app's steal while the person types is put back: their keys stay theirs")
    XCTAssertFalse(delivery.personInput)
    XCTAssertEqual(front.frontmost, user)

    // 40 ms samples: the events at 40, the cap at 100, the raise found at 120 after the person's key at 60, and found
    // again on every sample after it.
    for typing in [true, false] {
      let late = GuardSeam(frontmost: user, step: 40, targetInFront: { sample in sample >= 3 })
      late.personInputAt = 60
      late.personInputMakesNoSwitch = typing
      meta = self.meta()
      try click(late, meta: &meta)
      delivery = try XCTUnwrap(meta.delivery)
      if typing {
        XCTAssertFalse(delivery.personInput, "past the cap their typing stops no raise's repair")
        XCTAssertTrue(delivery.repairedAfterRelease)
        XCTAssertGreaterThan(late.repairsOutsideHold, 1, "repaired on every sample that found it, to the repair window")
      } else {
        XCTAssertTrue(delivery.personInput, "their click past the cap: the raise is left")
        XCTAssertTrue(delivery.raiseLeft)
        XCTAssertEqual(late.repairsOutsideHold, 0)
      }
    }
  }

  /// #697's re-review: a menu's held activation restores the person's window by re-activating their app
  /// (`restoresByActivationOnly`). #701 (ruling 1696): every repair and re-activation reads one rule, so that restore runs
  /// through the person's typing and stops on their click. A raise whose reading crossed the cap (the hold released while
  /// it was read) is repaired while the person types as every raise is, so the cap does not change the answer.
  func testTypingStopsNeitherAnActivationOnlyRestoreNorARaiseWhoseReadingCrossedTheCap() throws {
    for typed in [true, false] {
      let seam = GuardSeam(frontmost: user)
      seam.targetAbove = false
      seam.personInputAt = 15
      seam.personInputMakesNoSwitch = typed
      seam.onFrontmostRead = { if seam.clock == 20 { seam.targetAbove = true } }
      let menu = FakeActivation(pid: target, window: AXUIElementCreateApplication(target), windowFrame: frame, windowID: 41,
                                restoresByActivationOnly: true, system: seam.system)
      var meta = meta()
      try click(seam, activation: menu, meta: &meta)
      let delivery = try XCTUnwrap(meta.delivery)
      if typed {
        XCTAssertFalse(seam.reactivated.isEmpty, "restored while the person types")
      } else {
        XCTAssertEqual(seam.reactivated, [], "no re-activation after the person's click")
      }
      XCTAssertEqual(delivery.personInput, !typed)
    }

    // #321's hold (the events at 10, its cap at 210): the click's raises repaired inside it while the person types, then
    // a raise read at 200 whose reading takes 15 ms, past the cap.
    var raises: [Double: Int] = [:]
    for readMs in [15.0, 0] {
      let seam = GuardSeam(frontmost: user)
      reordering(seam, until: 190)
      seam.personInputAt = 15
      seam.personInputMakesNoSwitch = true
      let reorder = seam.onFrontmostRead
      seam.onFrontmostRead = {
        reorder?()
        if seam.clock == 200 { seam.targetAbove = true; seam.switchReadMs = readMs }
      }
      var meta = meta()
      try click(seam, activation: activation(seam, at: insidePoint), meta: &meta)
      let delivery = try XCTUnwrap(meta.delivery)
      raises[readMs] = seam.raises
      XCTAssertGreaterThan(seam.raises, 0, "the raises before it repaired inside the hold")
      XCTAssertFalse(delivery.personInput, "typing stops no raise, whichever side of the cap it is read on")
      XCTAssertFalse(delivery.raiseLeft)
    }
    XCTAssertEqual(raises[15], raises[0], "the raise read across the cap is repaired too")
  }

  /// A restore that blocks past the cap (an AXRaise waiting out its timeout): the guard ends there, on what the order
  /// is after the restore, and repairs nothing more.
  func testARestoreThatBlocksPastTheCapEndsOnTheOrderItLeft() throws {
    let seam = GuardSeam(frontmost: user, raiseCost: 95)
    seam.targetAbove = false
    seam.onMouseDown = { seam.targetAbove = true }
    var meta = meta()
    try click(seam, meta: &meta)
    let delivery = try XCTUnwrap(meta.delivery)
    XCTAssertTrue(delivery.capped)
    XCTAssertEqual(delivery.restores, 1)
    XCTAssertFalse(delivery.raiseLeft, "the restore took: no raise is left, though the guard ended at the cap")
    XCTAssertEqual(seam.raises, 1)
    XCTAssertEqual(seam.repairsOutsideHold, 0)
  }

  /// A re-activation the system accepts but that leaves the target in front is no restore: at the window's end the target
  /// is still frontmost, reported as a raise left.
  func testAReactivationThatLeavesTheTargetInFrontIsReportedAsARaiseLeft() throws {
    let seam = GuardSeam(frontmost: user)  // re-activations accepted, never effective
    seam.onMouseDown = { seam.frontmost = self.target }
    var meta = meta()
    try click(seam, meta: &meta)
    let delivery = try XCTUnwrap(meta.delivery)
    XCTAssertFalse(seam.reactivated.isEmpty)
    XCTAssertFalse(delivery.frontmostRestored, "no sample saw the user's app in front again")
    XCTAssertTrue(delivery.capped)
    XCTAssertTrue(delivery.raiseLeft)
    XCTAssertTrue(delivery.repairedAfterRelease, "re-activations go on after the release, inside the window")
  }

  /// A frontmost restore that a sample saw, then lost again to the target: the restore is reported, and so is the raise
  /// left at the guard's end.
  func testAFrontmostRestoreSeenAndThenLostIsReportedWithTheRaiseLeft() throws {
    let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
    seam.onMouseDown = { seam.frontmost = self.target }
    var seenRestored = false
    seam.onFrontmostRead = {
      guard !seam.reactivated.isEmpty else { return }
      if seenRestored {
        seam.frontmost = self.target
        seam.reactivationRefused = [self.user]
      } else if seam.frontmost == self.user {
        seenRestored = true
      }
    }
    var meta = meta()
    try click(seam, meta: &meta)
    let delivery = try XCTUnwrap(meta.delivery)
    XCTAssertEqual(seam.reactivated, [user, user])
    XCTAssertTrue(delivery.frontmostRestored)
    XCTAssertTrue(delivery.raiseLeft)
    XCTAssertFalse(delivery.capped)
  }

  /// A click with nothing raised: three stable samples after the click, no restore.
  func testAClickThatRaisesNothingSettlesOnThreeSamples() throws {
    let seam = GuardSeam(frontmost: user)
    var meta = meta()
    try click(seam, meta: &meta)
    let delivery = try XCTUnwrap(meta.delivery)
    XCTAssertEqual(delivery.restores, 0)
    XCTAssertNil(delivery.restoreLatencyMs)
    XCTAssertEqual(delivery.guardMs, deliveryGuardMinimumMs, "three stable samples, and on to the minimum wait")
    XCTAssertEqual(seam.holds, 1)
    XCTAssertEqual(seam.releases, 1)
  }

  /// A drag's down is an ordering click too: the same guard.
  func testADragIsGuardedLikeAClick() throws {
    let seam = GuardSeam(frontmost: user)
    seam.targetAbove = false
    seam.onMouseDown = { seam.targetAbove = true }
    var meta = meta()
    try deliverPointer(to: target, route: .activation, activation: freshActivation(seam), post: seam.system.post, meta: &meta) {
      dragEvents(from: CGPoint(x: 300, y: 400), to: CGPoint(x: 400, y: 500), window: clickTarget(), flags: [])
    }
    XCTAssertEqual(meta.delivery?.restores, 1)
    XCTAssertEqual(seam.targetAbove, false)
  }

  /// A stop just before the click's events (the in-flight intervention check) ends the activation's hold too.
  func testAStopBeforeTheEventsReleasesTheHold() {
    let seam = GuardSeam(frontmost: user)
    var meta = meta()
    XCTAssertThrowsError(try deliverClick(clickTarget(), route: .activation, button: .left, count: 1, activation: freshActivation(seam),
                                          targetActive: { false }, beforePosting: { throw userChanged("TextEdit") },
                                          post: seam.system.post, meta: &meta))
    XCTAssertEqual(seam.holds, 1)
    XCTAssertEqual(seam.releases, 1)
    XCTAssertNil(meta.delivery)
  }

  /// No delivery guard where no fake activation stands: an app that already believes it has focus.
  func testNoDeliveryGuardForAnAppThatBelievesItHasFocus() throws {
    let seam = GuardSeam(frontmost: target)
    var meta = meta()
    try deliverClick(clickTarget(), route: .activation, button: .left, count: 1, activation: freshActivation(seam), targetActive: { true },
                     post: seam.system.post, meta: &meta)
    XCTAssertNil(meta.delivery)
    XCTAssertEqual(seam.holds, 0)
  }

  // MARK: The hold until the order reads back (#321)

  /// Safari's and TextEdit's activation point: inside the window's frame, on the window itself.
  private let insidePoint = CGPoint(x: 110, y: 76)
  /// Chrome's: the screen's bottom-left corner, outside its frame (U13).
  private let chromePoint = CGPoint(x: -1, y: 1441)

  /// A target that orders its window above the user's at the action's own mouse down (the activation's click goes at
  /// clock 0, the action's after the activation's sample), and again at every sample until the clock reaches `until`;
  /// at `only`, a single reorder at that sample instead.
  private func reordering(_ seam: GuardSeam, until: Double = 0, only: Double? = nil) {
    seam.targetAbove = false
    var down = false
    seam.onMouseDown = {
      guard seam.clock > 0 else { return }
      down = true
      if only == nil { seam.targetAbove = true }
    }
    seam.onFrontmostRead = {
      guard down else { return }
      if let only { if seam.clock == only { seam.targetAbove = true } } else if seam.clock < until { seam.targetAbove = true }
    }
  }

  private func activation(_ seam: GuardSeam, at point: CGPoint?) -> FakeActivation {
    seam.activationPoint = point
    return freshActivation(seam)
  }

  /// A click whose activation clicked its in-window activation point: the hold stays while the order reads wrong, past
  /// the old 100 ms cap and the guard's least wait, and is released at the guard's stable samples once it reads back.
  func testTheHoldWaitsUntilTheOrderReadsBackThenReleasesAtOnce() throws {
    let seam = GuardSeam(frontmost: user)
    reordering(seam, until: 165)
    let subject = activation(seam, at: insidePoint)
    var meta = meta()
    try click(seam, activation: subject, meta: &meta)
    XCTAssertEqual(subject.clickKind, .activationPoint)
    let delivery = try XCTUnwrap(meta.delivery)
    XCTAssertEqual(seam.holds, 1)
    XCTAssertEqual(seam.releases, 1)
    XCTAssertEqual(seam.releasedAt, 190, "read back at 170, then three stable samples: released then, not at the cap")
    XCTAssertLessThan(try XCTUnwrap(seam.releasedAt), activationPointHoldCapMs)
    XCTAssertEqual(delivery.screenHoldMs, 190)
    XCTAssertFalse(delivery.capped)
    XCTAssertFalse(delivery.raiseLeft)
    XCTAssertEqual(seam.repairsOutsideHold, 0, "every repair inside the hold")
    XCTAssertEqual(delivery.restores, 15)
    XCTAssertEqual(delivery.transientRaise, TransientRaise(seen: true, ms: 150, outlivedHold: false))
  }

  /// A reorder that comes late, after main's 60 ms least wait, is still read and repaired inside the hold: the guard
  /// reads on for `activationPointGuardMinimumMs` after the events.
  func testALateReorderIsRepairedInsideTheHold() throws {
    let seam = GuardSeam(frontmost: user)
    reordering(seam, only: 120)
    var meta = meta()
    try click(seam, activation: activation(seam, at: insidePoint), meta: &meta)
    let delivery = try XCTUnwrap(meta.delivery)
    XCTAssertEqual(delivery.restores, 1)
    XCTAssertEqual(delivery.guardMs, activationPointGuardMinimumMs, "posted at 10, the least wait to 160")
    XCTAssertEqual(seam.releasedAt, 160)
    XCTAssertEqual(seam.repairsOutsideHold, 0)
    XCTAssertEqual(delivery.transientRaise, TransientRaise(seen: true, ms: 10, outlivedHold: false))
  }

  /// The ruling's test (#321), for the cap and the ceiling (#324): an order that never reads back still has its hold
  /// released by the timer, also while a restore blocks. After a quick activation (the click's events at 10) that is 200
  /// ms after the events; after a slow one (the events 150 ms into the hold, #321's residue) it is the 300 ms ceiling
  /// from the hold's start, before the cap after the events would come. The guard repairs on after it, inside the
  /// repair window, and leaves the raise reported.
  func testTheHoldReleasesAtTheCapOrTheCeilingWhenTheOrderNeverReadsBack() throws {
    for raiseCost in [0.0, 300] {
      let seam = GuardSeam(frontmost: user, raiseCost: raiseCost)
      reordering(seam, until: .infinity)
      var meta = meta()
      try click(seam, activation: activation(seam, at: insidePoint), meta: &meta)
      let quick = try XCTUnwrap(meta.delivery)
      XCTAssertEqual(seam.holds, 1)
      XCTAssertEqual(seam.releases, 1)

      let slow = GuardSeam(frontmost: user, raiseCost: raiseCost)
      slow.targetAbove = false
      let subject = activation(slow, at: insidePoint)
      subject.holdsThroughDelivery = true
      subject.holdsUntilOrderReadsBack = true
      try subject.activate()
      slow.advance(140)  // the activation's guard ended at 10: the events go at 150
      var raised = false
      slow.onFrontmostRead = { if raised { slow.targetAbove = true } }
      let late = try XCTUnwrap(subject.deliver(window: 41, pointer: true, ranBy: subject) { raised = true })
      XCTAssertEqual(slow.holds, 1)
      XCTAssertEqual(slow.releases, 1)

      // The ruling's numbers: 200 ms after the events at 10, and the 300 ms ceiling.
      for (name, delivery, released, at) in [("quick", quick, seam.releasedAt, 210.0), ("slow", late, slow.releasedAt, 300.0)] {
        let label = "\(name), restore costs \(raiseCost) ms"
        XCTAssertEqual(released, at, label)
        XCTAssertEqual(delivery.screenHoldMs, at, label)
        XCTAssertEqual(Double(delivery.releasedAt - delivery.holdStartedAt), at, label)
        XCTAssertTrue(delivery.capped, label)
        XCTAssertTrue(delivery.raiseLeft, label)
        XCTAssertTrue(delivery.repairedAfterRelease, label)
        XCTAssertTrue(delivery.transientRaise.seen, label)
        XCTAssertTrue(delivery.transientRaise.outlivedHold, label)
        XCTAssertGreaterThanOrEqual(delivery.transientRaise.ms ?? 0, deliveryRepairWindowMs - 20, label)
      }
    }
  }

  /// #324: the cap counts from the click's events, so a slower activation's click (its events 60 ms into the hold) is
  /// held for the guard's least wait after them, past 200 ms from the hold's start, and released by the guard; the
  /// guard's own release comes first whenever its samples end before the cap
  /// (`testTheHoldWaitsUntilTheOrderReadsBackThenReleasesAtOnce`).
  func testASlowerActivationsClickIsHeldPastTheOldCapUntilTheGuardEnds() throws {
    let seam = GuardSeam(frontmost: user)
    seam.targetAbove = false
    let subject = activation(seam, at: insidePoint)
    subject.holdsThroughDelivery = true
    subject.holdsUntilOrderReadsBack = true
    try subject.activate()
    seam.advance(50)  // the events at 60
    var raised = false
    seam.onFrontmostRead = { if raised, seam.clock < 175 { seam.targetAbove = true } }
    let delivery = try XCTUnwrap(subject.deliver(window: 41, pointer: true, ranBy: subject) { raised = true })
    XCTAssertEqual(seam.releasedAt, 210, "read back at 180, then the least wait to 210, past 200 from the hold's start")
    XCTAssertEqual(delivery.screenHoldMs, 210)
    XCTAssertFalse(delivery.capped)
    XCTAssertFalse(delivery.raiseLeft)
    XCTAssertEqual(delivery.transientRaise.outlivedHold, false)
    XCTAssertEqual(seam.repairsOutsideHold, 0)
  }

  /// #324: the delivery record carries the hold's real span, to the moment its SLSReenableUpdate was called
  /// (`frozenMs`), which the release's queue makes later than the release `screenHoldMs` reports, at the cap's timer
  /// and at the guard's own end alike; `screenHoldMs` is as before. A hold whose stamp was never armed (no
  /// SLSDisableUpdate) gives none, at once.
  func testTheRealReleaseTimeIsRecordedBesideTheScreenHold() throws {
    let capped = GuardSeam(frontmost: user)
    capped.reenableLagMs = 23
    reordering(capped, until: .infinity)
    var meta = meta()
    try click(capped, activation: activation(capped, at: insidePoint), meta: &meta)
    var delivery = try XCTUnwrap(meta.delivery)
    XCTAssertEqual(delivery.screenHoldMs, 10 + activationPointHoldCapMs)
    XCTAssertEqual(delivery.frozenMs, 10 + activationPointHoldCapMs + 23)
    XCTAssertEqual(delivery.wire["frozenMs"] as? Double, 233)

    let settled = GuardSeam(frontmost: user)
    settled.reenableLagMs = 12
    meta = self.meta()
    try click(settled, activation: activation(settled, at: insidePoint), meta: &meta)
    delivery = try XCTUnwrap(meta.delivery)
    XCTAssertEqual(delivery.screenHoldMs, 10 + activationPointGuardMinimumMs)
    XCTAssertEqual(delivery.frozenMs, 10 + activationPointGuardMinimumMs + 12)

    XCTAssertNil(DeliveryGuardOutcome().wire["frozenMs"])
    XCTAssertEqual(screenReenableStampWaitMs, 100, "ruling a47484f9's bound")
    let started = Date()
    XCTAssertNil(ReenableStamp().wait(upToMs: 10_000), "never armed: no wait")
    XCTAssertLessThan(Date().timeIntervalSince(started), 1)
    let armed = ReenableStamp()
    armed.arm()
    XCTAssertNil(armed.wait(upToMs: 5), "armed, never stamped: none after the wait")
    armed.stamp(42)
    armed.stamp(50)
    XCTAssertEqual(armed.wait(upToMs: 5), 42, "the first call's")
  }

  /// #324 (ruling eecaccfe): the hold's timers are strict, with no leeway, and fire once at their time, not before.
  func testTheHoldsTimerIsStrictWithNoLeewayAndFiresOnce() {
    XCTAssertTrue(holdTimerStrict)
    XCTAssertEqual(holdTimerFlags, .strict)
    XCTAssertEqual(holdTimerLeewayNs, 0)
    final class Firings: @unchecked Sendable {
      let lock = NSLock()
      var count = 0
      var elapsedMs = 0.0
    }
    let fired = expectation(description: "the timer fired")
    let firings = Firings()
    let started = DispatchTime.now()
    scheduleHoldTimer(30) {
      firings.lock.withLock {
        firings.count += 1
        firings.elapsedMs = Double(DispatchTime.now().uptimeNanoseconds - started.uptimeNanoseconds) / 1e6
      }
      fired.fulfill()
    }
    wait(for: [fired], timeout: 10)
    Thread.sleep(forTimeInterval: 0.06)
    firings.lock.withLock {
      XCTAssertEqual(firings.count, 1, "a one-shot")
      XCTAssertGreaterThanOrEqual(firings.elapsedMs, 29.5, "not before its time")
    }
  }

  /// The review of 74fe29f8..2821788e (one P2): the wait for the release's stamp never shifts the record's Unix times.
  /// The seam's wait runs on the fake clock and its Unix clock is the fake one past an epoch, so the timing is exact:
  /// the hold at 0, the events at 10, the guard's end and release at 160. A stamp that comes 60 ms into the wait is
  /// recorded (frozen to 220) and the Unix times stay where things happened; a stamp that never comes is waited for
  /// the bound alone, 100 ms (ruling a47484f9), and the record answers without it, its Unix times unshifted too.
  func testTheWaitForTheReleasesStampLeavesTheUnixTimesWhereTheyHappened() throws {
    for (after, frozen) in [(60.0, 220.0), (Double.infinity, nil)] as [(Double, Double?)] {
      let seam = GuardSeam(frontmost: user)
      seam.reenableStampAfterMs = after
      var meta = meta()
      try click(seam, activation: activation(seam, at: insidePoint), meta: &meta)
      let delivery = try XCTUnwrap(meta.delivery)
      let label = frozen == nil ? "no stamp" : "a stamp 60 ms into the wait"
      XCTAssertEqual(seam.releasedAt, 160, label)
      XCTAssertEqual(seam.reenableWaitBounds, [screenReenableStampWaitMs], "\(label): one wait, at the bound")
      XCTAssertEqual(seam.clock, 160 + min(after, screenReenableStampWaitMs), "\(label): waited until the stamp, or the bound and no longer")
      XCTAssertEqual(delivery.frozenMs, frozen, label)
      XCTAssertEqual(delivery.holdStartedAt, GuardSeam.unixEpoch, "\(label): the hold began at 0")
      XCTAssertEqual(delivery.postedAt, GuardSeam.unixEpoch + 10, "\(label): the events at 10")
      XCTAssertEqual(delivery.releasedAt, GuardSeam.unixEpoch + 160, "\(label): the release at 160, not after the wait")
    }
    XCTAssertEqual(screenReenableStampWaitMs, 100)
    // The live wait: never longer than its bound (a loose upper bound, real time on a loaded runner).
    let armed = ReenableStamp()
    armed.arm()
    let started = Date()
    XCTAssertNil(armed.wait(upToMs: 50))
    let waited = Date().timeIntervalSince(started) * 1000
    XCTAssertGreaterThanOrEqual(waited, 45)
    XCTAssertLessThan(waited, 2_000)
  }

  /// A click without the in-window activation click pays nothing: Chrome's point outside its frame, or no point, keeps
  /// main's 100 ms cap and 60 ms least wait under the same reorder; so does a delivery that is no pointer's (the paste's)
  /// on an activation that did click its point.
  func testNoHoldExtensionForAClickWithoutTheInWindowActivationClick() throws {
    for (name, point) in [("Chrome's point", chromePoint), ("no point", nil)] as [(String, CGPoint?)] {
      let seam = GuardSeam(frontmost: user)
      reordering(seam, until: 165)
      let subject = activation(seam, at: point)
      var meta = meta()
      try click(seam, activation: subject, meta: &meta)
      XCTAssertNotEqual(subject.clickKind, .activationPoint, name)
      let delivery = try XCTUnwrap(meta.delivery)
      XCTAssertEqual(seam.releasedAt, activationHoldCapMs, name)
      XCTAssertEqual(delivery.screenHoldMs, activationHoldCapMs, name)
      XCTAssertTrue(delivery.capped, name)
      XCTAssertTrue(delivery.transientRaise.outlivedHold, name)
    }
    let late = GuardSeam(frontmost: user)
    reordering(late, only: 120)
    var meta = meta()
    try click(late, activation: activation(late, at: chromePoint), meta: &meta)
    XCTAssertEqual(meta.delivery?.guardMs, deliveryGuardMinimumMs, "Chrome's: main's least wait")
    XCTAssertEqual(late.releasedAt, 70)

    let paste = GuardSeam(frontmost: user)
    paste.targetAbove = false
    let subject = activation(paste, at: insidePoint)
    subject.holdsThroughDelivery = true
    try subject.activate()
    XCTAssertEqual(subject.clickKind, .activationPoint)
    var raised = false
    paste.onFrontmostRead = { if raised, paste.clock < 165 { paste.targetAbove = true } }
    let delivery = try XCTUnwrap(subject.deliver(window: 41, ranBy: subject) { raised = true })
    XCTAssertEqual(paste.releasedAt, activationHoldCapMs, "the paste's: main's cap")
    XCTAssertTrue(delivery.capped)
  }

  /// A click inside a held activation (an element action's) that clicked its point takes a hold of its own, held until
  /// the order reads back too; a paste's delivery there, and a click inside one that clicked no point (Chrome's), keep
  /// main's cap.
  func testAClickInsideAHeldActivationThatClickedItsPointHoldsUntilTheOrderReadsBack() throws {
    for pointer in [true, false] {
      let seam = GuardSeam(frontmost: user)
      seam.targetAbove = false
      let subject = activation(seam, at: insidePoint)
      try subject.activate()  // the held activation's: three stable samples, its hold released at 30
      XCTAssertEqual(seam.releasedAt, 30)
      var raised = false
      seam.onFrontmostRead = { if raised, seam.clock < 185 { seam.targetAbove = true } }
      let delivery = try XCTUnwrap(subject.deliver(window: 41, pointer: pointer, ranBy: nil) { raised = true })
      XCTAssertEqual(seam.holds, 2)
      XCTAssertEqual(seam.heldAt, 30)
      if pointer {
        XCTAssertEqual(seam.releasedAt, 210, "read back at 190, three stable samples")
        XCTAssertFalse(delivery.capped)
      } else {
        XCTAssertEqual(seam.releasedAt, 30 + activationHoldCapMs)
        XCTAssertTrue(delivery.capped)
      }
    }
    // Chrome's held activation clicked no point (its inert click went early): a click inside it keeps main's cap.
    let chrome = GuardSeam(frontmost: user)
    chrome.targetAbove = false
    let held = activation(chrome, at: chromePoint)
    try held.activate()
    XCTAssertEqual(held.clickKind, .inertOutside(.activationPoint, .early))
    var raised = false
    chrome.onFrontmostRead = { if raised, chrome.clock < 185 { chrome.targetAbove = true } }
    let delivery = try XCTUnwrap(held.deliver(window: 41, pointer: true, ranBy: nil) { raised = true })
    XCTAssertEqual(chrome.releasedAt, 30 + activationHoldCapMs)
    XCTAssertTrue(delivery.capped)
  }

  /// #321's review: a pointer of another connection that shares a paste's activation before the paste's events never
  /// takes the paste's pending hold (main's cap): it takes its own, held until the order reads back under its own 200 ms
  /// cap, and the paste's pending hold is left for the paste.
  func testAPointerSharingAPastesPendingHoldTakesItsOwnUnderItsOwnCap() throws {
    let seam = GuardSeam(frontmost: user)
    let registry = HeldActivations()
    let paste = activation(seam, at: insidePoint)
    paste.holdsThroughDelivery = true
    var pasteMeta = meta()
    let pasteRelease = try registry.acquire(pid: target, holder: ActivationHolder(connection: 1), beforeActivating: {}, make: { paste },
                                            meta: &pasteMeta)
    XCTAssertEqual(paste.clickKind, .activationPoint)
    XCTAssertEqual(seam.holds - seam.releases, 1, "the paste's hold pending")
    reordering(seam, until: 165)
    let connection = ConnectionState(id: 2, fd: -1)
    var meta = InputMeta(ExecutionContext(connection: connection, receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
    try deliverClick(clickTarget(), route: .activation, button: .left, count: 1, activation: freshActivation(seam), activations: registry,
                     targetActive: { false }, post: seam.system.post, meta: &meta)
    XCTAssertEqual(meta.activationJoin, .shared)
    let delivery = try XCTUnwrap(meta.delivery)
    XCTAssertEqual(seam.holds, 2, "the pointer's own hold beside the paste's")
    XCTAssertEqual(seam.heldAt, 10)
    XCTAssertFalse(delivery.capped, "its own 200 ms cap: read back at 170, released at 190")
    XCTAssertEqual(delivery.screenHoldMs, 180)
    let pasted = try XCTUnwrap(paste.deliver(window: 41, ranBy: paste) {})
    XCTAssertEqual(seam.holds, 2, "the paste took its own pending hold")
    XCTAssertTrue(pasted.capped, "released by its 100 ms timer while the pointer's guard ran")
    _ = pasteRelease()
  }

  /// Dedicated mode is unchanged: no delivery guard and no hold through the click, whatever the activation clicked.
  func testDedicatedModeTakesNoHoldThroughTheClick() throws {
    let seam = GuardSeam(frontmost: user)
    reordering(seam, until: .infinity)
    let connection = ConnectionState(id: 1, fd: -1)
    connection.desktop = .dedicated
    var meta = InputMeta(ExecutionContext(connection: connection, receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
    try click(seam, activation: activation(seam, at: insidePoint), meta: &meta)
    XCTAssertNil(meta.delivery)
    XCTAssertEqual(seam.holds, 1)
    XCTAssertEqual(seam.releasedAt, 30, "the activation's own guard, three stable samples, before the click's events")
    XCTAssertEqual(seam.raises, 0, "nothing puts the order back")
  }

  /// `transientRaise`: a reorder repaired inside the hold, one that outlived it, and none. `raiseLeft` stays what the
  /// last sample saw: false for both reorders, whose order read back.
  func testTheTransientRaiseRecordsAReorderInsideTheHoldAndOneThatOutlivedIt() throws {
    let inside = GuardSeam(frontmost: user)
    reordering(inside)  // at the action's down only, repaired at the first sample
    var meta = meta()
    try click(inside, activation: activation(inside, at: insidePoint), meta: &meta)
    var delivery = try XCTUnwrap(meta.delivery)
    XCTAssertEqual(delivery.transientRaise, TransientRaise(seen: true, ms: 10, outlivedHold: false))
    XCTAssertFalse(delivery.raiseLeft)
    XCTAssertEqual(delivery.transientRaise.wire as NSDictionary, ["seen": true, "ms": 10.0, "outlivedHold": false])

    let outlived = GuardSeam(frontmost: user)
    reordering(outlived, until: 215)
    meta = self.meta()
    try click(outlived, activation: activation(outlived, at: insidePoint), meta: &meta)
    delivery = try XCTUnwrap(meta.delivery)
    XCTAssertEqual(delivery.transientRaise, TransientRaise(seen: true, ms: 200, outlivedHold: true), "read back at 220, past the cap")
    XCTAssertFalse(delivery.raiseLeft, "the order read back after the release")
    XCTAssertTrue(delivery.repairedAfterRelease)

    // Ordered above at the click and again at 120: the reading runs from the first sample to the read-back after the last.
    let twice = GuardSeam(frontmost: user)
    twice.targetAbove = false
    var down = false
    twice.onMouseDown = { if twice.clock > 0 { down = true; twice.targetAbove = true } }
    twice.onFrontmostRead = { if down, twice.clock == 120 { twice.targetAbove = true } }
    meta = self.meta()
    try click(twice, activation: activation(twice, at: insidePoint), meta: &meta)
    delivery = try XCTUnwrap(meta.delivery)
    XCTAssertEqual(delivery.restores, 2)
    XCTAssertEqual(delivery.transientRaise, TransientRaise(seen: true, ms: 110, outlivedHold: false))

    let none = GuardSeam(frontmost: user)
    meta = self.meta()
    try click(none, activation: activation(none, at: insidePoint), meta: &meta)
    delivery = try XCTUnwrap(meta.delivery)
    XCTAssertEqual(delivery.transientRaise, TransientRaise())
    XCTAssertEqual(delivery.wire["transientRaise"] as? NSDictionary, ["seen": false, "outlivedHold": false])
    XCTAssertEqual(none.releasedAt, 10 + activationPointGuardMinimumMs, "nothing reordered: the least wait, then the release")
  }

  // MARK: The after-release watch (#200)

  /// A click on `connection`, whose meta's context carries it (the watch's registry is the connection's).
  private func click(_ seam: GuardSeam, on connection: ConnectionState) throws -> InputMeta {
    var meta = InputMeta(ExecutionContext(connection: connection, receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
    try click(seam, meta: &meta)
    return meta
  }

  /// The action returns at the hold's release as before; a raise that comes after it (the live check's: 21 ms after a
  /// 14 ms settle) is repaired by the watch that runs on after the release, and recorded on the connection for the next
  /// result's meta, keyed by the action's post time.
  func testTheActionReturnsAtTheReleaseAndTheWatchRepairsARaiseAfterIt() throws {
    let seam = GuardSeam(frontmost: user)
    seam.targetAbove = false
    let connection = ConnectionState(id: 7, fd: -1)
    let meta = try click(seam, on: connection)
    let delivery = try XCTUnwrap(meta.delivery)
    XCTAssertEqual(delivery.guardMs, deliveryGuardMinimumMs, "no added latency: the action returned at its release")
    XCTAssertEqual(seam.releasedAt, seam.clock)
    XCTAssertNil(connection.afterAction.wire, "nothing repaired yet")
    seam.advance(15)
    XCTAssertEqual(seam.raises, 0)
    seam.targetAbove = true  // the app raises its window after the release
    seam.advance(20)
    XCTAssertEqual(seam.targetAbove, false, "the user's window is back on top")
    XCTAssertEqual(seam.raises, 1)
    XCTAssertEqual(seam.repairsOutsideHold, 1, "a flash: made with no hold open")
    let wire = try XCTUnwrap(connection.afterAction.wire)
    XCTAssertEqual(wire["repairs"] as? Int, 1)
    let actions = try XCTUnwrap(wire["actions"] as? [[String: Any]])
    XCTAssertEqual(actions.count, 1)
    XCTAssertEqual(actions[0]["postedAt"] as? Int, Int(delivery.postedAt), "keyed by the action's post time, as its delivery meta says it")
    XCTAssertEqual(actions[0]["repairs"] as? Int, 1)
    XCTAssertEqual(actions[0]["latencyMs"] as? Double, delivery.guardMs + 20,
                   "from the post: the guard's 60 ms, a quiet sample 10 ms after the release, then the one that found it")
    XCTAssertNotNil(InputMeta(meta.context).wire["afterActionRepairs"], "every later input result on the connection carries it")
    XCTAssertNil(InputMeta(ExecutionContext(connection: ConnectionState(id: 8, fd: -1), receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil)).wire["afterActionRepairs"],
                 "another connection's results do not")
    seam.advance(deliveryRepairWindowMs)
    let posts = seam.posts.count
    seam.targetAbove = true
    seam.advance(deliveryRepairWindowMs)
    XCTAssertEqual(seam.targetAbove, true, "past post + 1 s the watch has ended")
    XCTAssertEqual(seam.posts.count, posts)
  }

  /// The review of e2e452c9..5dc2e65b (one P1): the hold's release timers (here the ceiling's, set at the activation, and
  /// the cap's after the events) go through `scheduleHoldRelease` alone, and the after-action watch's samples, which
  /// read the window order and repair, through `schedule`, so a blocking sample can never queue ahead of a release.
  func testTheWatchsSamplesAndTheHoldsReleasesGoThroughTheirOwnSchedulers() throws {
    let seam = GuardSeam(frontmost: user)
    seam.targetAbove = false
    var meta = meta()
    try click(seam, activation: activation(seam, at: insidePoint), meta: &meta)
    XCTAssertEqual(Array(seam.scheduledBy.prefix(2)), [.holdRelease, .holdRelease], "the ceiling, then the cap after the events")
    seam.advance(100)
    XCTAssertEqual(seam.scheduledBy.filter { $0 == .holdRelease }.count, 2, "no watch sample on the release scheduler")
    XCTAssertGreaterThanOrEqual(seam.scheduledBy.filter { $0 == .watch }.count, 2, "the watch sampled on")
    XCTAssertEqual(seam.scheduledBy.dropFirst(2).filter { $0 == .holdRelease }.count, 0)
    // A held activation's hold (main's 100 ms cap), then the guard's own hold inside it (its opening ceiling and its cap
    // after the events): every one a release's.
    let held = GuardSeam(frontmost: user)
    held.targetAbove = false
    let standing = activation(held, at: insidePoint)
    try standing.activate()
    _ = try standing.deliver(window: 41, pointer: true, ranBy: nil) {}
    XCTAssertEqual(held.scheduledBy, [.holdRelease, .holdRelease, .holdRelease])
  }

  /// The live schedulers: a block that blocks on `schedule` (a watch sample stuck in an AXRaise) leaves a hold's release
  /// on `scheduleHoldRelease` to fire on time, before the block ends.
  func testABlockingWatchSampleDoesNotDelayAHoldsRelease() {
    final class Order: @unchecked Sendable {
      let lock = NSLock()
      var blockerEnded = false
      var releasedBeforeBlockerEnded: Bool?
    }
    let order = Order()
    let system = ActivationSystem()
    let released = expectation(description: "the release fired")
    system.schedule(0) {
      Thread.sleep(forTimeInterval: 1.5)
      order.lock.withLock { order.blockerEnded = true }
    }
    system.scheduleHoldRelease(30) {
      order.lock.withLock { order.releasedBeforeBlockerEnded = !order.blockerEnded }
      released.fulfill()
    }
    wait(for: [released], timeout: 10)
    order.lock.withLock { XCTAssertEqual(order.releasedBeforeBlockerEnded, true) }
  }

  /// The target's process taking the front after the release: the user's app made frontmost again, only that app.
  func testTheWatchRestoresTheFrontmostAppWhenTheTargetTakesItAfterTheRelease() throws {
    let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
    let connection = ConnectionState(id: 7, fd: -1)
    _ = try click(seam, on: connection)
    seam.frontmost = target
    seam.advance(15)
    XCTAssertEqual(seam.reactivated, [user])
    XCTAssertEqual(seam.frontmost, user)
    XCTAssertEqual(connection.afterAction.wire?["repairs"] as? Int, 1)
  }

  /// The next action on the connection ends the watch before anything of its own happens: a target that comes to the
  /// front then (the next action's own doing, say a menu's deliberate activation) is never answered by the old watch.
  func testTheNextActionOnTheConnectionCancelsTheWatchWithNoRepairAfter() throws {
    let seam = GuardSeam(frontmost: user, reactivationTakesFront: true)
    let connection = ConnectionState(id: 7, fd: -1)
    _ = try click(seam, on: connection)
    seam.frontmost = target  // the next click's app believes it has focus: no activation, no guard of its own
    _ = try click(seam, on: connection)
    seam.advance(deliveryRepairWindowMs)
    XCTAssertEqual(seam.reactivated, [], "the first click's watch was cancelled as the next action began")
    XCTAssertNil(connection.afterAction.wire)
  }

  /// Every execute on the connection cancels the watch at its start (here one refused at once by the lock screen).
  func testEveryRequestThatActsOrObservesOnTheConnectionCancelsTheWatch() throws {
    let seam = GuardSeam(frontmost: user)
    seam.targetAbove = false
    let connection = ConnectionState(id: 7, fd: -1)
    _ = try click(seam, on: connection)
    let engine = Engine(paths: ServerPaths(socket: "/tmp/x.sock", directory: "/tmp", lock: "/tmp/x.lock", usage: "/tmp/cua-engine-test-usage.json"),
                        intervention: InterventionMonitor(listenGranted: { false }), screenLocked: { true })
    let params: [String: Any] = ["method": "get_app_state", "args": ["app": "TextEdit"], "deadlineUnixMilliseconds": unixMilliseconds() + 60_000]
    _ = engine.handle(Request(id: 1, method: "execute", params: params), on: connection, receivedAt: unixMilliseconds())
    seam.targetAbove = true
    seam.advance(deliveryRepairWindowMs)
    XCTAssertEqual(seam.raises, 0)
    XCTAssertEqual(seam.targetAbove, true)
  }

  /// A cancel waits out a sample already running, so no repair starts once it has returned; a watch cancelled from
  /// inside its own sample (the race at its tightest) repairs nothing.
  func testACancelDuringASampleLeavesNoRepairAfterIt() throws {
    let seam = GuardSeam(frontmost: user)
    seam.targetAbove = false
    let connection = ConnectionState(id: 7, fd: -1)
    _ = try click(seam, on: connection)
    let done = DispatchSemaphore(value: 0)
    seam.onFrontmostRead = {
      seam.onFrontmostRead = nil
      seam.targetAbove = true
      // Another thread's cancel, taken while this sample runs: it returns only once the sample is over.
      DispatchQueue.global().async { connection.afterAction.cancel(); done.signal() }
      XCTAssertEqual(done.wait(timeout: .now() + 0.2), .timedOut, "the cancel waits for the running sample")
    }
    seam.advance(15)
    XCTAssertEqual(seam.raises, 1, "the sample the cancel waited for finished its own repair")
    XCTAssertEqual(done.wait(timeout: .now() + 5), .success, "and the cancel returned once it was over")
    seam.targetAbove = true
    seam.advance(deliveryRepairWindowMs)
    XCTAssertEqual(seam.raises, 1, "nothing after the cancel")
    XCTAssertEqual(seam.targetAbove, true)
  }

  /// The person's input since the click, or a third app in front, ends the watch: their own click into the app is never
  /// undone, and a third app's front is theirs.
  func testThePersonsInputOrAThirdAppInFrontEndsTheWatchWithNoRepair() throws {
    let input = GuardSeam(frontmost: user)
    input.targetAbove = false
    let inputConnection = ConnectionState(id: 7, fd: -1)
    _ = try click(input, on: inputConnection)
    input.secondsSincePersonInput = 0.005
    input.targetAbove = true
    input.advance(deliveryRepairWindowMs)
    XCTAssertEqual(input.raises, 0)
    XCTAssertNil(inputConnection.afterAction.wire)

    let third = GuardSeam(frontmost: user, reactivationTakesFront: true)
    let thirdConnection = ConnectionState(id: 8, fd: -1)
    _ = try click(third, on: thirdConnection)
    third.frontmost = 990_003
    third.advance(15)
    third.frontmost = target  // the watch has ended: even the target in front later is left
    third.advance(deliveryRepairWindowMs)
    XCTAssertEqual(third.reactivated, [])
    XCTAssertNil(thirdConnection.afterAction.wire)
  }

  /// #701 (ruling 1696): the watch reads the person's input as the delivery guard does (`PersonInput.stops`). Their typing
  /// since the click leaves it repairing the target's raises, each one, and putting the target's steal of the front back,
  /// so their keys stay in their app; their click, or a modifier (⌘-Tab, ⌘`), ends it before a raise.
  func testTypingLeavesTheWatchRepairingAndAClickOrModifierEndsIt() throws {
    let typed = GuardSeam(frontmost: user, reactivationTakesFront: true)
    typed.targetAbove = false
    let connection = ConnectionState(id: 7, fd: -1)
    _ = try click(typed, on: connection)
    typed.personInputAt = typed.clock + 5
    typed.personInputMakesNoSwitch = true
    typed.advance(15)
    typed.targetAbove = true  // the app raises its window after the person's key
    typed.advance(15)
    XCTAssertEqual(typed.raises, 1, "the raise repaired while they type")
    XCTAssertEqual(typed.targetAbove, false)
    typed.targetAbove = true  // and again
    typed.advance(15)
    XCTAssertEqual(typed.raises, 2)
    typed.frontmost = target  // the app takes the front while they type
    typed.advance(15)
    XCTAssertEqual(typed.reactivated, [user], "the steal put back: their keys stay in their app")
    XCTAssertEqual(typed.frontmost, user)
    XCTAssertEqual(connection.afterAction.wire?["repairs"] as? Int, 3)
    XCTAssertTrue(connection.afterAction.watching)

    for chord in ["click", "modifier"] {
      let seam = GuardSeam(frontmost: user)
      seam.targetAbove = false
      let other = ConnectionState(id: 8, fd: -1)
      _ = try click(seam, on: other)
      seam.personInputAt = seam.clock + 5  // a click, or ⌘-Tab's ⌘: a switch's input
      seam.advance(15)
      seam.targetAbove = true
      seam.advance(deliveryRepairWindowMs)
      XCTAssertEqual(seam.raises, 0, chord)
      XCTAssertNil(other.afterAction.wire, chord)
    }
  }

  /// #701 (ruling 1696): a menu's held activation puts the person's window back by re-activating their app
  /// (`restoresByActivationOnly`); its watch's restore reads the one rule too: it runs through their typing and stops on
  /// their click.
  func testTheWatchsActivationOnlyRestoreRunsThroughTypingAndStopsOnAClick() throws {
    for typing in [true, false] {
      let seam = GuardSeam(frontmost: user)
      seam.targetAbove = false
      let connection = ConnectionState(id: 7, fd: -1)
      var meta = InputMeta(ExecutionContext(connection: connection, receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
      let menu = FakeActivation(pid: target, window: AXUIElementCreateApplication(target), windowFrame: frame, windowID: 41,
                                restoresByActivationOnly: true, system: seam.system)
      try click(seam, activation: menu, meta: &meta)
      let before = seam.reactivated.count
      seam.personInputAt = seam.clock + 5
      seam.personInputMakesNoSwitch = typing
      seam.advance(15)
      seam.targetAbove = true
      seam.advance(15)
      if typing {
        XCTAssertGreaterThan(seam.reactivated.count, before, "restored while they type")
      } else {
        XCTAssertEqual(seam.reactivated.count, before, "no re-activation after their click")
      }
    }
  }

  /// #701 (ruling 1696): the person's move since the click (the cursor gone from where it was, or a move away and back
  /// that only its event records) and an event of none of the person's kinds (the system's null event, which the
  /// engine's next request on another connection makes) make no switch: the watch repairs on (#695 ended on the move).
  func testNeitherAMoveNorTheNullEventEndsTheWatch() throws {
    let moved = GuardSeam(frontmost: user)
    moved.targetAbove = false
    moved.cursorLocation = CGPoint(x: 500, y: 400)
    let movedConnection = ConnectionState(id: 7, fd: -1)
    _ = try click(moved, on: movedConnection)
    moved.cursorLocation = CGPoint(x: 540, y: 380)
    moved.targetAbove = true
    moved.advance(15)
    XCTAssertEqual(moved.raises, 1, "the person's move: the raise is repaired")
    XCTAssertEqual(movedConnection.afterAction.wire?["repairs"] as? Int, 1)

    let null = GuardSeam(frontmost: user)
    null.targetAbove = false
    null.cursorLocation = CGPoint(x: 500, y: 400)
    let nullConnection = ConnectionState(id: 8, fd: -1)
    _ = try click(null, on: nullConnection)
    null.secondsSincePersonInput = secondsSinceLatestPersonInput { $0.rawValue == 0 ? 0.001 : 1_000 }
    null.targetAbove = true
    null.advance(15)
    XCTAssertEqual(null.raises, 1, "the null event is not the person's: the raise is repaired")
    XCTAssertEqual(nullConnection.afterAction.wire?["repairs"] as? Int, 1)

    let back = GuardSeam(frontmost: user)
    back.targetAbove = false
    back.cursorLocation = CGPoint(x: 500, y: 400)
    let backConnection = ConnectionState(id: 9, fd: -1)
    _ = try click(back, on: backConnection)
    back.advance(100)
    back.secondsSincePersonInput = secondsSinceLatestPersonInput { $0 == .mouseMoved ? 0.05 : 1_000 }
    back.personInputMakesNoSwitch = true
    back.targetAbove = true
    back.advance(15)
    XCTAssertEqual(back.raises, 1, "moved away and back: the raise is repaired")
    XCTAssertEqual(backConnection.afterAction.wire?["repairs"] as? Int, 1)
  }

  private func lockedEngine() -> Engine {
    Engine(paths: ServerPaths(socket: "/tmp/x.sock", directory: "/tmp", lock: "/tmp/x.lock", usage: "/tmp/cua-engine-test-usage.json"),
           intervention: InterventionMonitor(listenGranted: { false }), screenLocked: { true })
  }

  /// An execute on `connection`, refused at once by the lock screen: it begins as every execute does.
  private func execute(_ engine: Engine, on connection: ConnectionState) {
    let params: [String: Any] = ["method": "get_app_state", "args": ["app": "TextEdit"], "deadlineUnixMilliseconds": unixMilliseconds() + 60_000]
    _ = engine.handle(Request(id: 1, method: "execute", params: params), on: connection, receivedAt: unixMilliseconds())
  }

  /// #237: a connection that closes right after an action (end_task closes the session's connection) leaves its watch
  /// running to its natural end: a raise 200 ms after the events is still repaired for the client that has gone, and the
  /// watch, its rules unchanged, ends at the window's end and lets go of the closed connection's watches.
  func testAClosedConnectionsWatchRunsToItsEndAndRepairsALateRaise() throws {
    let seam = GuardSeam(frontmost: user)
    seam.targetAbove = false
    let engine = lockedEngine()
    weak var watches: AfterActionWatches?
    do {
      let connection = ConnectionState(id: 7, fd: -1)
      watches = connection.afterAction
      _ = try click(seam, on: connection)
      engine.closedWatches.adopt(connection.afterAction)  // the close (Server.swift `retire`)
      XCTAssertTrue(connection.afterAction.watching, "the close does not end the watch")
    }
    XCTAssertEqual(engine.closedWatches.count, 1)
    XCTAssertNotNil(watches, "held while the watch runs, the connection gone")
    seam.advance(200 - deliveryGuardMinimumMs)
    seam.targetAbove = true  // the app raises its window 200 ms after the events
    seam.advance(activationGuardSampleMs)
    XCTAssertEqual(seam.raises, 1, "repaired after the client closed")
    XCTAssertEqual(seam.targetAbove, false)
    seam.advance(deliveryRepairWindowMs)
    XCTAssertEqual(engine.closedWatches.count, 0, "ended at post + 1 s")
    XCTAssertNil(watches, "and released: no cycle keeps the closed connection's watches alive")
    seam.targetAbove = true
    seam.advance(deliveryRepairWindowMs)
    XCTAssertEqual(seam.raises, 1, "no repair after the watch ended")
  }

  /// #237: the next request that acts or observes on any other connection ends a closed connection's watch before
  /// anything of its own happens; with no watch running a close holds nothing.
  func testARequestOnAnotherConnectionEndsAClosedConnectionsWatch() throws {
    let seam = GuardSeam(frontmost: user)
    seam.targetAbove = false
    let engine = lockedEngine()
    let closing = ConnectionState(id: 7, fd: -1), next = ConnectionState(id: 8, fd: -1)
    _ = try click(seam, on: closing)
    engine.closedWatches.adopt(closing.afterAction)
    XCTAssertEqual(engine.closedWatches.count, 1)
    execute(engine, on: next)
    XCTAssertEqual(engine.closedWatches.count, 0)
    XCTAssertFalse(closing.afterAction.watching)
    seam.targetAbove = true
    seam.advance(deliveryRepairWindowMs)
    XCTAssertEqual(seam.raises, 0, "nothing repaired once another client's request began")
    engine.closedWatches.adopt(next.afterAction)
    XCTAssertEqual(engine.closedWatches.count, 0, "a connection with no watch running holds nothing at its close")
  }

  /// #237: a closed connection stops counting at once (status's `connections`, shutdown's busy count), while its watch
  /// still runs; the watch's end changes no count.
  func testAClosedConnectionStopsCountingAtOnceWhileItsWatchRuns() throws {
    let seam = GuardSeam(frontmost: user)
    seam.targetAbove = false
    let server = Server(paths: ServerPaths(socket: "/tmp/x.sock", directory: "/tmp", lock: "/tmp/x.lock", usage: "/tmp/cua-engine-test-usage.json"),
                        settings: EngineSettings(peerPolicy: .uid, cursor: false))
    let asker = try XCTUnwrap(server.register(-1)), closing = try XCTUnwrap(server.register(-1))
    XCTAssertEqual(server.others(than: asker), 1)
    _ = try click(seam, on: closing)
    server.unregister(closing)
    XCTAssertEqual(server.others(than: asker), 0, "not counted from the close on")
    XCTAssertEqual(server.engine.closedWatches.count, 1, "its watch runs on")
    seam.advance(deliveryRepairWindowMs)
    XCTAssertEqual(server.engine.closedWatches.count, 0)
    XCTAssertEqual(server.others(than: asker), 0)
  }

  /// #237's review: the close's first step moves the connection out of the open ones and its watch into the closed
  /// connections' in one step, before any other teardown, so a request that finds the connection gone (here right after
  /// that step, the holds and drives not yet ended) ends the watch, and a shutdown's count finds it neither open nor
  /// missing from the drain.
  func testAnExecuteRightAfterTheConnectionLeavesTheOpenOnesEndsItsWatch() throws {
    let seam = GuardSeam(frontmost: user)
    seam.targetAbove = false
    let server = Server(paths: ServerPaths(socket: "/tmp/x.sock", directory: "/tmp", lock: "/tmp/x.lock", usage: "/tmp/cua-engine-test-usage.json"),
                        settings: EngineSettings(peerPolicy: .uid, cursor: false))
    let next = try XCTUnwrap(server.register(-1)), closing = try XCTUnwrap(server.register(-1))
    _ = try click(seam, on: closing)
    server.retire(closing)
    XCTAssertEqual(server.others(than: next), 0, "gone from the open connections")
    XCTAssertEqual(server.engine.closedWatches.count, 1, "and its watch already where an execute ends it")
    // What every execute on `next` does first (Methods.swift; testARequestOnAnotherConnectionEndsAClosedConnectionsWatch
    // runs a whole execute on a locked engine): this server's engine is unlocked, so no real request is sent to it.
    server.engine.closedWatches.cancelAll()
    XCTAssertEqual(server.engine.closedWatches.count, 0)
    seam.targetAbove = true
    seam.advance(deliveryRepairWindowMs)
    XCTAssertEqual(seam.raises, 0, "nothing repaired over the next request")
  }

  /// #237's review: two requests draining the closed connections' watches at once. The first takes the watch and waits
  /// out its sample in progress; the second must not go ahead until that sample is over, or the sample could repair
  /// during the second request.
  func testASecondDrainWaitsForTheWatchTheFirstIsStopping() throws {
    let seam = GuardSeam(frontmost: user)
    seam.targetAbove = false
    let engine = lockedEngine()
    let closing = ConnectionState(id: 7, fd: -1)
    _ = try click(seam, on: closing)
    engine.closedWatches.adopt(closing.afterAction)
    let first = DispatchSemaphore(value: 0), second = DispatchSemaphore(value: 0)
    seam.onFrontmostRead = {
      seam.onFrontmostRead = nil
      DispatchQueue.global().async { engine.closedWatches.cancelAll(); first.signal() }
      // Until the first drain has emptied the registry and is waiting on this sample.
      let deadline = Date().addingTimeInterval(5)
      while engine.closedWatches.count > 0 && Date() < deadline { usleep(1_000) }
      DispatchQueue.global().async { engine.closedWatches.cancelAll(); second.signal() }
      XCTAssertEqual(second.wait(timeout: .now() + 0.2), .timedOut, "the second drain waits while the watch it raced can still repair")
      XCTAssertEqual(first.wait(timeout: .now()), .timedOut, "as does the first")
    }
    seam.advance(15)
    XCTAssertEqual(first.wait(timeout: .now() + 5), .success)
    XCTAssertEqual(second.wait(timeout: .now() + 5), .success, "both return once the sample is over")
    seam.targetAbove = true
    seam.advance(deliveryRepairWindowMs)
    XCTAssertEqual(seam.raises, 0)
  }

  /// A watch that runs to its window's end lets go of itself: the connection no longer holds it, and with the connection
  /// gone nothing holds the connection's watches.
  func testAWatchThatEndsIsReleased() throws {
    let seam = GuardSeam(frontmost: user)
    seam.targetAbove = false
    weak var watches: AfterActionWatches?
    do {
      let connection = ConnectionState(id: 7, fd: -1)
      watches = connection.afterAction
      _ = try click(seam, on: connection)
      XCTAssertTrue(connection.afterAction.watching)
      seam.advance(deliveryRepairWindowMs)
      XCTAssertFalse(connection.afterAction.watching, "ended at post + 1 s, and no longer held")
    }
    XCTAssertNil(watches, "no cycle keeps the connection's watches alive")
  }

  /// A re-activation the system refuses is no repair: not counted, and the watch ends.
  func testARefusedReactivationIsNotCountedAsARepair() throws {
    let seam = GuardSeam(frontmost: user, reactivates: false)
    let connection = ConnectionState(id: 7, fd: -1)
    _ = try click(seam, on: connection)
    seam.frontmost = target
    seam.advance(deliveryRepairWindowMs)
    XCTAssertEqual(seam.reactivated, [user], "tried once, then the watch ended")
    XCTAssertNil(connection.afterAction.wire, "nothing was repaired")
  }

  /// The action interval is the events' own posting (InputMeta.posting's contract): it ends before the guard releases its
  /// hold, never at the guard's end.
  func testTheActionIntervalEndsWithTheEventsNotTheGuard() throws {
    let seam = GuardSeam(frontmost: user)
    var releasedAtUnix: Int64?
    seam.onRelease = { releasedAtUnix = unixMilliseconds(); usleep(30_000) }
    let meta = try click(seam, on: ConnectionState(id: 7, fd: -1))
    XCTAssertLessThanOrEqual(try XCTUnwrap(meta.endedAt), try XCTUnwrap(releasedAtUnix), "stamped as the events went out, before the guard's release")
  }

  func testTheDeliveryGuardIsOnTheWire() {
    var meta = meta()
    meta.delivery = DeliveryGuardOutcome(restores: 1, frontmostRestored: false, otherAppFront: false, restoreLatencyMs: 10, guardMs: 40,
                                         screenHoldMs: 52.5, capped: false, raiseLeft: false, holdStartedAt: 1_793_399_999_947, releasedAt: 1_793_400_000_000)
    let wire = meta.wire["delivery"] as? [String: Any]
    XCTAssertEqual(wire?["restores"] as? Int, 1)
    XCTAssertEqual(wire?["restoreLatencyMs"] as? Double, 10)
    XCTAssertEqual(wire?["screenHoldMs"] as? Double, 52.5)
    XCTAssertEqual(wire?["releasedAt"] as? Int, 1_793_400_000_000)
    XCTAssertEqual(wire?["holdStartedAt"] as? Int, 1_793_399_999_947)
    XCTAssertEqual(wire?["capped"] as? Bool, false)
    XCTAssertNil(InputMeta(meta.context).wire["delivery"], "absent when no delivery guard ran")
  }

  func testTheForcedSpikeRoutesPostWithoutTheActivation() throws {
    for (route, flags) in [(InputRoute.commandPost, CGEventFlags.maskCommand), (.plainPost, [])] {
      let seam = GuardSeam(frontmost: user)
      var meta = meta()
      try deliverClick(clickTarget(), route: route, button: .left, count: 1, activation: nil, targetActive: { false },
                       post: seam.system.post, meta: &meta)
      XCTAssertEqual(seam.posts.map(\.kind), [.mouse(.leftMouseDown), .mouse(.leftMouseUp)], "\(route)")
      XCTAssertEqual(seam.posts.compactMap(\.flags), [flags, flags], "\(route)")
      XCTAssertEqual(meta.inputRoute, route)
    }
  }
}

// MARK: An element's action

final class ActionDeliveryTests: XCTestCase {
  private func meta() -> InputMeta {
    InputMeta(ExecutionContext(connection: ConnectionState(id: 1, fd: -1), receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
  }

  func testAnActionIsRouteOneAndNeverActivates() throws {
    var performed: [String] = []
    var meta = meta()
    try deliverAction("AXPress", perform: { performed.append($0); return .success }, meta: &meta)
    XCTAssertEqual(performed, ["AXPress"])
    XCTAssertEqual(meta.inputRoute, .action, "route 1, never 3, for an element's own action")
    XCTAssertNil(meta.activationGuardMs)
    XCTAssertNotNil(meta.startedAt)
  }

  func testARefusedActionIsActionFailedWithNoFallThrough() {
    var meta = meta()
    var performed = 0
    XCTAssertThrowsError(try deliverAction("AXPress", perform: { _ in performed += 1; return .cannotComplete }, meta: &meta)) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, "actionFailed")
    }
    XCTAssertEqual(performed, 1)
    XCTAssertEqual(meta.inputRoute, .action)
  }
}

// MARK: The owning process and the forbidden list

final class OwnerPolicyTests: XCTestCase {
  func testTheBundlesEnclosingAnExecutableInnermostFirst() {
    XCTAssertEqual(enclosingBundlePaths(ofExecutable: "/Applications/1Password.app/Contents/Library/LoginItems/1Password Helper.app/Contents/MacOS/helper"),
                   ["/Applications/1Password.app/Contents/Library/LoginItems/1Password Helper.app", "/Applications/1Password.app"])
    XCTAssertEqual(enclosingBundlePaths(ofExecutable: "/System/Library/Frameworks/Security.framework/Versions/A/MachServices/SecurityAgent.bundle/Contents/MacOS/SecurityAgent"),
                   ["/System/Library/Frameworks/Security.framework/Versions/A/MachServices/SecurityAgent.bundle"], "a framework is not a process's identity")
    XCTAssertEqual(enclosingBundlePaths(ofExecutable: "/System/Library/Frameworks/AppKit.framework/Versions/C/XPCServices/com.apple.appkit.xpc.openAndSavePanelService.xpc/Contents/MacOS/x"),
                   ["/System/Library/Frameworks/AppKit.framework/Versions/C/XPCServices/com.apple.appkit.xpc.openAndSavePanelService.xpc"])
    XCTAssertEqual(enclosingBundlePaths(ofExecutable: "/usr/libexec/somedaemon"), [])
  }

  func testTheIdentifiersOfAnOwningProcessIncludeTheAppsItLivesIn() {
    let helper = "/Applications/1Password.app/Contents/Library/LoginItems/1Password Helper.app/Contents/MacOS/helper"
    let ids = owningBundleIdentifiers(4242, runningIdentifier: { _ in "com.1password.browser-helper" }, executablePath: { _ in helper },
                                      bundleIdentifier: { path in
                                        [helper.components(separatedBy: "/Contents/MacOS")[0]: "com.1password.browser-helper",
                                         "/Applications/1Password.app": "com.1password.1password"][path]
                                      })
    XCTAssertEqual(ids, ["com.1password.browser-helper", "com.1password.1password"], "deduplicated, innermost first")
  }

  func testAForbiddenOwnerIsRefusedWithTheForbiddenAppSentence() {
    XCTAssertThrowsError(try refuseForbiddenOwner(4242, identifiers: { _ in ["com.1password.browser-helper", "com.1password.1password"] })) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, "appNotAllowed")
      XCTAssertEqual((error as? EngineError)?.message,
                     "Computer Use is not allowed to use the app 'com.1password.1password' for safety reasons.")
    }
    XCTAssertThrowsError(try refuseForbiddenOwner(4242, identifiers: { _ in ["com.apple.SecurityAgent"] })) { error in
      XCTAssertEqual((error as? EngineError)?.message, "Computer use actions are not allowed for system security process: com.apple.SecurityAgent")
    }
  }

  func testAnAllowedOwnerOrOneWithNoBundlePasses() throws {
    try refuseForbiddenOwner(4242, identifiers: { _ in ["com.apple.appkit.xpc.openAndSavePanelService"] })
    try refuseForbiddenOwner(4242, identifiers: { _ in [] })
  }
}

// MARK: Keys and typed text

final class KeyRouteTests: XCTestCase {
  func testKeysGoByRouteTwoPrimeUnlessASpikeCellForcesAnother() {
    XCTAssertEqual(keyRoute(forced: nil), .plainPost)
    XCTAssertEqual(keyRoute(forced: .activation), .activation)
    XCTAssertEqual(keyRoute(forced: .commandPost), .commandPost)
  }

  /// The amended table (Decision Log, 2026-10-22, "route 3 for key equivalents and element actions"): a ⌘ chord is a
  /// menu key equivalent, which a background app does not perform (TextEdit's ⌘A left the selection unchanged by 2′), so
  /// press_key takes route 3 when the app does not believe it has focus; plain keys stay on 2′.
  func testACommandChordGoesByRouteThreeOnlyWhenTheAppDoesNotBelieveItHasFocus() throws {
    func route(_ keys: String, focus: Bool, forced: InputRoute? = nil) throws -> InputRoute {
      pressKeyRoute(forced: forced, presses: try parseKeySequence(keys), believesFocus: focus, engine: .other)
    }
    XCTAssertEqual(try route("super+a", focus: false), .activation)
    XCTAssertEqual(try route("cmd+shift+z", focus: false), .activation)
    XCTAssertEqual(try route("Down super+a", focus: false), .activation, "a sequence with a chord is activated before its first press")
    XCTAssertEqual(try route("super+a", focus: true), .plainPost, "an app that believes it has focus needs no activation")
    for plain in ["a", "Return", "shift+a", "ctrl+a", "alt+Return", "Tab Down"] {
      XCTAssertEqual(try route(plain, focus: false), .plainPost, plain)
    }
    XCTAssertEqual(try route("super", focus: false), .plainPost, "a modifier alone is no key equivalent")
    XCTAssertEqual(try route("super+a", focus: false, forced: .plainPost), .plainPost, "a spike cell's forced route wins")
    XCTAssertEqual(try route("a", focus: false, forced: .activation), .activation)
  }

  /// The arrow keys, and the other keys that navigate (Home and its alias Begin, End, Page Up and Page Down under both
  /// names), each under the modifiers a caret move or a selection extension takes.
  private let arrowKeys = ["Left", "Right", "Up", "Down"]
  private let otherNavigationKeys = ["Home", "Begin", "End", "Prior", "Page_Up", "Next", "Page_Down"]
  private let navigationModifiers = ["", "shift+", "alt+", "alt+shift+", "cmd+", "cmd+shift+", "ctrl+", "ctrl+alt+"]

  private func route(_ keys: String, focus: Bool, engine: PageEngine, forced: InputRoute? = nil) throws -> InputRoute {
    pressKeyRoute(forced: forced, presses: try parseKeySequence(keys), believesFocus: focus, engine: engine)
  }

  /// The route a key had before #360: route 3 for a ⌘ chord, else 2′.
  private func chordRoute(_ modifiers: String) -> InputRoute { modifiers.hasPrefix("cmd+") ? .activation : .plainPost }

  /// #360 (rulings 764 and 767): a background Firefox does not move a rich editor's caret for a posted Left, Option+Left
  /// or Cmd+Left until the editor has logical focus, so every arrow key there takes the ⌘ chord's route 3.
  func testInBackgroundFirefoxEveryArrowKeyTakesRouteThree() throws {
    for key in arrowKeys {
      for modifiers in navigationModifiers {
        XCTAssertEqual(try route(modifiers + key, focus: false, engine: .gecko), .activation, modifiers + key)
      }
    }
    XCTAssertEqual(try route("a Left", focus: false, engine: .gecko), .activation, "a sequence holding one is activated before its first press")
    XCTAssertEqual(try route("Home Down", focus: false, engine: .gecko), .activation, "a sequence holding one is activated before its first press")
    XCTAssertEqual(try route("Left", focus: false, engine: .gecko, forced: .plainPost), .plainPost, "a spike cell's forced route wins")
  }

  /// Ruling 767: Home, End, Page Up and Page Down scroll rather than move the caret, and a background Firefox already
  /// matched the foreground for them by 2′, so they keep their route there: 2′, or route 3 as a ⌘ chord.
  func testInBackgroundFirefoxHomeEndAndThePageKeysKeepTheirRoute() throws {
    for key in otherNavigationKeys {
      for modifiers in navigationModifiers {
        XCTAssertEqual(try route(modifiers + key, focus: false, engine: .gecko), chordRoute(modifiers), modifiers + key)
      }
    }
  }

  /// Every navigation key keeps its route everywhere else: a Firefox that believes it has focus, and a background Chrome
  /// or Safari (a key equivalent among them stays route 3 as a ⌘ chord, the rest 2′).
  func testNavigationKeysKeepTheirRouteOutsideBackgroundFirefox() throws {
    for key in arrowKeys + otherNavigationKeys {
      for modifiers in navigationModifiers {
        let keys = modifiers + key
        XCTAssertEqual(try route(keys, focus: true, engine: .gecko), .plainPost, "foreground Firefox: \(keys)")
        XCTAssertEqual(try route(keys, focus: false, engine: .chromium), chordRoute(modifiers), "background Chrome: \(keys)")
        XCTAssertEqual(try route(keys, focus: false, engine: .other), chordRoute(modifiers), "background Safari: \(keys)")
      }
    }
  }

  /// Every key that is no arrow keeps its route in a background Firefox: 2′, or route 3 for a ⌘ chord.
  func testABackgroundFirefoxKeepsTheRouteOfEveryOtherKey() throws {
    for plain in ["a", "A", "Return", "Tab", "shift+Tab", "BackSpace", "Delete", "space", "Escape", "alt+Return", "ctrl+a",
                  "F1", "KP_4", "KP_8", "KP_2", "KP_6", "KP_Enter", "super", "shift", "Tab Return", "Home End"] {
      XCTAssertEqual(try route(plain, focus: false, engine: .gecko), .plainPost, plain)
    }
    XCTAssertEqual(try route("cmd+a", focus: false, engine: .gecko), .activation, "a ⌘ chord keeps route 3")
  }

  func testTypedTextStaysOnRouteTwoPrimeWhateverTheFocus() {
    XCTAssertEqual(keyRoute(forced: nil), .plainPost, "type_text is measured and delivered by 2′ (U12)")
  }

  /// An element's own action or attribute write (a click by AXPress, set_value, select_text, perform_secondary_action)
  /// takes route 3 into an app that does not believe it has focus; inside a recorded menu's held activation it stays 1.
  func testAnElementActionTakesRouteThreeWhenTheAppDoesNotBelieveItHasFocus() {
    XCTAssertEqual(elementActionRoute(believesFocus: false, insideHeldMenu: false), .activation)
    XCTAssertEqual(elementActionRoute(believesFocus: true, insideHeldMenu: false), .action)
    XCTAssertEqual(elementActionRoute(believesFocus: false, insideHeldMenu: true), .action, "the menu's own span already holds it")
  }

  func testTypedTextIsKeyedOnlyUnderAReliableLatinReading() {
    XCTAssertEqual(textRoute(keyboardLayout: true, perContextUnknown: false, concealed: false, spikeKeyed: false), .keyed)
    XCTAssertEqual(textRoute(keyboardLayout: false, perContextUnknown: false, concealed: false, spikeKeyed: false), .paste)
    XCTAssertEqual(textRoute(keyboardLayout: true, perContextUnknown: true, concealed: false, spikeKeyed: false), .paste)
    XCTAssertEqual(textRoute(keyboardLayout: false, perContextUnknown: false, concealed: false, spikeKeyed: true), .keyed, "probe (e)'s override")
  }

  private func inputMeta() -> InputMeta {
    InputMeta(ExecutionContext(connection: ConnectionState(id: 1, fd: -1), receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
  }

  func testConcealedTextFailsClosedWheneverTheReadingIsUnreliableEvenForASpikeCell() {
    XCTAssertEqual(textRoute(keyboardLayout: true, perContextUnknown: false, concealed: true, spikeKeyed: false), .keyed)
    XCTAssertEqual(textRoute(keyboardLayout: false, perContextUnknown: false, concealed: true, spikeKeyed: false), .refusedConcealed(.inputSource))
    XCTAssertEqual(textRoute(keyboardLayout: true, perContextUnknown: true, concealed: true, spikeKeyed: false), .refusedConcealed(.inputSource))
    XCTAssertEqual(textRoute(keyboardLayout: false, perContextUnknown: false, concealed: true, spikeKeyed: true), .refusedConcealed(.inputSource))
  }

  /// The input-source refusal carries its cause too, so the wrapper names the source only when it is the cause.
  func testTheInputSourceRefusalNamesItsCauseInTheMeta() {
    let korean = InputSourceInfo(id: "com.apple.inputmethod.Korean.2SetKorean", name: "2-Set Korean", keyboardLayout: false, asciiCapable: false)
    var meta = inputMeta()
    XCTAssertThrowsError(try typedTextRoute("secret", concealed: true, source: korean, perContextUnknown: false, spikeKeyed: false,
                                            meta: &meta)) { error in
      XCTAssertTrue((error as? EngineError)?.message.contains("com.apple.inputmethod.Korean.2SetKorean") == true)
    }
    XCTAssertEqual(meta.wire["concealedRefusal"] as? String, "inputSource")
    XCTAssertNil(meta.startedAt)
  }

  func testTheConcealedRefusalNamesItsReasonAndTheAlternativeAndNeverTheValue() {
    let source = concealedInputUnavailable(sourceID: "com.apple.inputmethod.Korean.2SetKorean", perContext: false)
    XCTAssertEqual(source.errorName, "concealedInputUnavailable")
    XCTAssertTrue(source.message.hasPrefix("Nothing was entered"))
    XCTAssertTrue(source.message.contains("com.apple.inputmethod.Korean.2SetKorean"))
    XCTAssertTrue(source.message.contains("set_value"))
    let perContext = concealedInputUnavailable(sourceID: "com.apple.keylayout.US", perContext: true)
    XCTAssertTrue(perContext.message.contains("its own input source"))
    XCTAssertTrue(perContext.message.contains("set_value"))
  }
}

// MARK: The seam

/// One event the seam was asked to post: what it was, its pid, and a mouse event's flags.
struct GuardPost: Equatable {
  enum Kind: Equatable {
    case appKit(Int)
    case mouse(NSEvent.EventType)
    case other
  }

  let kind: Kind
  let pid: pid_t
  let flags: CGEventFlags?
  /// A mouse event's global point.
  var location: CGPoint? = nil
}

/// Route 3's outside world on a fake clock: posts, holds and re-activations recorded; the frontmost app, the window
/// order and the activation point answered.
final class GuardSeam {
  var posts: [GuardPost] = []
  /// Run after each left mouse down is posted (#200: what the app does at the action's own mouse down), and after each
  /// mouse down of the other kinds a scene adds to `mouseDownTypes` (#538: a right click's).
  var onMouseDown: (() -> Void)?
  var mouseDownTypes: Set<NSEvent.EventType> = [.leftMouseDown]
  /// The process holding window-server key focus (#538: a target holding it while another app is frontmost); none by
  /// default.
  var keyFocus: pid_t?
  /// When set, the window order the guards read: whether the target's window is above the user's. A raise of the
  /// user's window puts it back on top.
  var targetAbove: Bool?
  /// Seconds since the person's last hands-on input (`personInputTypes`), as every watch reads it (the delivery guard
  /// before each repair, the after-action watch, a menu press's watch); none by default.
  var secondsSincePersonInput: Double = 1_000
  /// When the person's input came, on the fake clock (#697: a switch at a moment inside the hold); when set, the reading
  /// is the time since it once the clock has reached it, else none.
  var personInputAt: Double?
  /// The person's input makes no switch (keys, moves, scrolls: none of `personSwitchTypes`, #701): the reading of the
  /// input that can make one answers none.
  var personInputMakesNoSwitch = false
  /// How long that reading takes on the fake clock (#697's review: the cap may pass while it is read).
  var switchReadMs: Double = 0
  /// Seconds since the person's last key or button press machine-wide (route 4's idle check, #655); idle by default.
  var secondsSincePress: Double = 1_000
  /// Where the cursor is (every watch's move, `PersonInput`); none by default.
  var cursorLocation: CGPoint?
  /// When the person last pressed a key, and a mouse button, on the fake clock (route 4's readings after its restore,
  /// #654); never by default.
  var keyPressedAt: Double?
  var buttonPressedAt: Double?
  /// When set, the window order by window: the target process's windows above the user's (a guard's read names the one
  /// it checks). A raise of the user's window puts it back above them all. Takes precedence over `targetAbove`.
  var windowsAbove: Set<CGWindowID>?
  /// The target window's layer as the window list answers it (#654: read before the activation); none by default.
  var windowLayer: Int?
  /// Layers by window, answered before `windowLayer`.
  var windowLayers: [CGWindowID: Int] = [:]
  /// How many events had been posted at each read of a window's layer, the window each read asked for, and the layer each
  /// window-order read was given.
  var windowLayerReads: [Int] = []
  var windowLayerQueries: [CGWindowID] = []
  var layersBefore: [Int?] = []
  /// Run before each read of the frontmost app answers (#200: what the apps do between a guard's samples).
  var onFrontmostRead: (() -> Void)?
  /// Raises and re-activations made while no screen-update hold was open (#200: none once the cap released it).
  var repairsOutsideHold = 0
  var holds = 0
  var releases = 0
  /// Run as each screen-update hold is taken, and as each is released (on the test's thread).
  var onHold: (() -> Void)?
  var onRelease: (() -> Void)?
  var releasedAt: Double?
  /// How long after a release its SLSReenableUpdate is called (#324: the release's queue runs late).
  var reenableLagMs: Double = 0
  /// When set, the release's stamp is not made at the release: it comes this many milliseconds after the delivery guard
  /// begins waiting for it, on the fake clock (the release queue's late call, #324), or never when that is past the
  /// bound the guard waits (`.infinity`: never). Unset, it is made at the release.
  var reenableStampAfterMs: Double?
  /// The bounds each wait for a stamp was given, and the stamps still to come.
  var reenableWaitBounds: [Double] = []
  private var pendingStamps: [ReenableStamp] = []
  /// The Unix clock the delivery record reads: the fake clock past a fixed epoch.
  static let unixEpoch: Int64 = 1_000_000
  /// Which scheduler each piece of scheduled work went through, in order (#324: the hold's releases apart from the rest).
  enum Scheduler: Equatable { case holdRelease, watch }
  var scheduledBy: [Scheduler] = []
  /// When the last screen-update hold was taken, on the fake clock.
  var heldAt: Double?
  var reactivated: [pid_t] = []
  var raises = 0
  var clock: Double = 0
  let step: Double
  let raiseCost: Double
  var frontmost: pid_t?
  let frontmostAfterPost: pid_t?
  let reactivates: Bool
  var activationPoint: CGPoint?
  /// What the hit-test at the activation point answers: the window itself, as U13 read on TextEdit, Finder and Electron.
  var activationHit: ActivationHit? = ActivationHit(role: "AXWindow", actions: [])
  let targetInFront: (Int) -> Bool
  /// Scheduled work by due time on the fake clock, run as the clock passes it.
  private var timers: [(due: Double, work: () -> Void)] = []

  /// Whether a successful re-activation makes its app frontmost (route 4's activation and restore).
  let reactivationTakesFront: Bool
  /// Processes whose re-activation fails (route 4's restore of the user's app).
  var reactivationRefused: Set<pid_t> = []
  /// The user's key window: 42 at the first read, this one at every later read (route 4's read after the restore).
  var keyWindowAfterFirstRead: CGWindowID? = 42
  /// The user's app's front window on the window list (the menu's held activation follows it, #701); 42 by default.
  var userFrontWindow: CGWindowID? = 42
  /// When set, the user's windows the target's is above, by number (#701: the guards compare it with the window they
  /// keep, which follows the app's front window); a raise of one takes it out. The windows raised, in order.
  var targetAboveWindows: Set<CGWindowID>?
  var raisedWindows: [CGWindowID] = []
  var userWindowReads = 0
  /// When set, the user's app's windows by Accessibility, front to back, every one a working window (#701: read before a
  /// guard's first front read and after each raise); unread by default.
  var userWindowList: [CGWindowID]?
  var userWindowListReads = 0
  /// Run as each read of the user's focused window begins (#701: their app opening windows between a guard's reads).
  var onUserWindowRead: (() -> Void)?
  /// Run after each raise of a user's window, with its number, while `targetAboveWindows` is set (#701: their app opening a
  /// window between a guard's read of its front window and the raise).
  var onRaise: ((CGWindowID) -> Void)?
  /// Run after each reading of the person's last key press (#701: a key landing between a repair's reading and its raise).
  var onKeyPressRead: (() -> Void)?
  /// How long each of the window follow's reads takes their app on the fake clock (#701's high review: a busy or hung
  /// app); a read given less than that (its budget's time left, as its messaging timeout) times out then, unanswered.
  var followReadCost: Double = 0
  /// The follow's reads sent, and the time each was given (ms).
  var followReadsGiven: [Double] = []
  /// When each raise of a user's window was made, on the fake clock, while `targetAboveWindows` is set.
  var raisedAt: [Double] = []

  init(frontmost: pid_t?, frontmostAfterPost: pid_t? = nil, reactivates: Bool = true, step: Double = 10, raiseCost: Double = 0,
       reactivationTakesFront: Bool = false, targetInFront: @escaping (Int) -> Bool = { _ in false }) {
    self.reactivationTakesFront = reactivationTakesFront
    self.frontmost = frontmost
    self.frontmostAfterPost = frontmostAfterPost
    self.reactivates = reactivates
    self.step = step
    self.raiseCost = raiseCost
    self.targetInFront = targetInFront
  }

  /// Moves the fake clock on, running each timer at its own due time.
  func advance(_ ms: Double) {
    let end = clock + ms
    while let next = timers.indices.min(by: { timers[$0].due < timers[$1].due }), timers[next].due <= end {
      let timer = timers.remove(at: next)
      clock = timer.due
      timer.work()
    }
    clock = end
  }

  /// A follow's read as the live one answers it: given `left()` as its timeout, it takes `followReadCost` and answers, or
  /// times out at what it was given, unanswered (its app sees it all the same).
  private func followRead<T>(_ left: () -> Double, _ read: () -> T?) -> T? {
    let given = left()
    followReadsGiven.append(given)
    let answer = read()
    advance(min(followReadCost, given))
    return followReadCost > given ? nil : answer
  }

  var system: ActivationSystem {
    var system = ActivationSystem()
    system.post = { event, pid in
      let made = NSEvent(cgEvent: event)
      let kind: GuardPost.Kind
      switch made?.type {
      case .appKitDefined?: kind = .appKit(Int(made!.subtype.rawValue))
      case let type? where [.leftMouseDown, .leftMouseUp, .rightMouseDown, .rightMouseUp, .otherMouseDown, .otherMouseUp].contains(type):
        kind = .mouse(type)
      default: kind = .other
      }
      if case .mouse = kind {
        self.posts.append(GuardPost(kind: kind, pid: pid, flags: event.flags.intersection([.maskCommand, .maskShift, .maskControl, .maskAlternate]),
                                    location: event.location))
      } else {
        self.posts.append(GuardPost(kind: kind, pid: pid, flags: nil))
      }
      if let after = self.frontmostAfterPost { self.frontmost = after }
      if let type = made?.type, self.mouseDownTypes.contains(type) { self.onMouseDown?() }
    }
    system.frontmost = {
      self.onFrontmostRead?()
      return self.frontmost
    }
    system.keyFocus = { self.keyFocus }
    let personInput = {
      guard let at = self.personInputAt else { return self.secondsSincePersonInput }
      return self.clock >= at ? (self.clock - at) / 1000 : 1_000
    }
    system.secondsSincePersonInput = personInput
    system.secondsSincePersonSwitchInput = {
      if self.switchReadMs > 0 { self.advance(self.switchReadMs) }
      return self.personInputMakesNoSwitch ? 1_000 : personInput()
    }
    system.secondsSincePress = { self.secondsSincePress }
    system.cursorLocation = { self.cursorLocation }
    system.secondsSinceKeyPress = {
      let seconds = self.keyPressedAt.map { (self.clock - $0) / 1000 } ?? 1_000
      self.onKeyPressRead?()
      return seconds
    }
    system.secondsSinceButtonPress = { self.buttonPressedAt.map { (self.clock - $0) / 1000 } ?? 1_000 }
    system.holdScreenUpdates = { stamp in
      self.holds += 1
      self.heldAt = self.clock
      stamp.arm()
      self.onHold?()
      return {
        self.releases += 1
        self.releasedAt = self.clock
        let at = self.clock + self.reenableLagMs
        if self.reenableStampAfterMs == nil { stamp.stamp(at) } else { self.pendingStamps.append(stamp) }
        self.onRelease?()
      }
    }
    system.unixNow = { GuardSeam.unixEpoch + Int64(self.clock.rounded()) }
    system.awaitReenable = { stamp, bound in
      self.reenableWaitBounds.append(bound)
      if let index = self.pendingStamps.firstIndex(where: { $0 === stamp }) {
        let pending = self.pendingStamps.remove(at: index)
        if let after = self.reenableStampAfterMs, after <= bound {
          self.advance(after)
          pending.stamp(self.clock + self.reenableLagMs)
        } else {
          self.advance(bound)
        }
      }
      return stamp.wait(upToMs: 0)
    }
    system.reactivate = { pid in
      self.reactivated.append(pid)
      if self.holds == self.releases { self.repairsOutsideHold += 1 }
      let reactivates = self.reactivates && !self.reactivationRefused.contains(pid)
      if reactivates && self.reactivationTakesFront { self.frontmost = pid }
      return reactivates
    }
    let focused = { () -> (element: AXUIElement, id: CGWindowID)? in
      self.userWindowReads += 1
      self.onUserWindowRead?()
      let id: CGWindowID? = self.userWindowReads == 1 ? 42 : self.keyWindowAfterFirstRead
      return id.map { (AXUIElementCreateApplication($0 == 42 ? 990_002 : 990_000 + pid_t($0)), $0) }
    }
    system.userWindow = { _ in focused() }
    system.followedWindow = { _, left in self.followRead(left) { focused() } }
    system.userWindowNumber = { _ in self.userFrontWindow }
    let element = { (id: CGWindowID) in AXUIElementCreateApplication(id == 42 ? 990_002 : 990_000 + pid_t(id)) }
    let number = { (element: AXUIElement) -> CGWindowID in
      var pid: pid_t = 0
      _ = AXUIElementGetPid(element, &pid)
      return pid == 990_002 ? 42 : CGWindowID(pid - 990_000)
    }
    system.userWindows = { _, left in
      self.followRead(left) {
        self.userWindowListReads += 1
        return self.userWindowList?.map(element)
      }
    }
    system.workingWindowNumber = { window, left in self.followRead(left) { number(window) } }
    system.windowLayer = { window in
      self.windowLayerReads.append(self.posts.count)
      self.windowLayerQueries.append(window)
      return self.windowLayers[window] ?? self.windowLayer
    }
    var samples = 0
    system.isInFront = { window, user, layer in
      samples += 1
      self.layersBefore.append(layer)
      if let above = self.targetAboveWindows { return above.contains(user) }
      if let above = self.windowsAbove { return above.contains(window) }
      return self.targetAbove ?? self.targetInFront(samples)
    }
    system.raise = { element in
      self.raises += 1
      if self.targetAboveWindows != nil {
        let id = number(element)
        self.raisedWindows.append(id)
        self.raisedAt.append(self.clock)
        self.targetAboveWindows?.remove(id)
        self.onRaise?(id)
      }
      if self.holds == self.releases { self.repairsOutsideHold += 1 }
      if self.targetAbove != nil { self.targetAbove = false }
      if self.windowsAbove != nil { self.windowsAbove = [] }
      self.advance(self.raiseCost)
    }
    system.activationPoint = { _ in self.activationPoint }
    system.hitAt = { _, _ in self.activationHit }
    system.now = { self.clock }
    system.sleep = { _ in self.advance(self.step) }
    system.schedule = { ms, work in
      self.scheduledBy.append(.watch)
      self.timers.append((self.clock + ms, work))
    }
    system.scheduleHoldRelease = { ms, work in
      self.scheduledBy.append(.holdRelease)
      self.timers.append((self.clock + ms, work))
    }
    return system
  }
}
