import ApplicationServices
import XCTest
@testable import Engine

// #665: an action whose target is gone just after it answers unconfirmed, as before, but says so (TargetGone.swift):
// the classification on positive evidence only, and each answer that asks it.

/// A fake element: whether its handle is invalid, its parent and children, its role.
private final class GoneNode {
  let role: String
  var invalid = false
  var parent: GoneNode?
  var children: [GoneNode]? = []
  init(_ role: String, in parent: GoneNode? = nil) {
    self.role = role
    self.parent = parent
    parent?.children?.append(self)
  }
  func leave() { parent?.children?.removeAll { $0 === self }; parent = nil }
}

private nonisolated(unsafe) let reads = TargetGoneReads<GoneNode>(invalid: { $0.invalid }, parent: { $0.parent }, children: { $0.children }, role: { $0.role },
                                              same: { $0 === $1 })

final class TargetGoneTests: XCTestCase {
  private func place(_ node: GoneNode, siblings known: Bool = true) -> FormerPlace<GoneNode> {
    FormerPlace(parent: node.parent!, siblings: known ? node.parent!.children : nil, role: node.role)
  }

  func testAnElementStillInItsParentIsNotGone() {
    let parent = GoneNode("AXGroup")
    let field = GoneNode("AXTextField", in: parent)
    XCTAssertNil(targetGone(field, former: place(field), reads: reads))
    XCTAssertNil(targetGone(field, reads: reads), "a click's control, no former place")
  }

  func testAnInvalidHandleIsRemoved() {
    let parent = GoneNode("AXGroup")
    let tab = GoneNode("AXRadioButton", in: parent)
    let former = FormerPlace(parent: parent, siblings: nil, role: tab.role)
    tab.invalid = true
    XCTAssertEqual(targetGone(tab, former: former, reads: reads), .removed)
    XCTAssertEqual(targetGone(tab, reads: reads), .removed, "invalid is enough on its own")
  }

  /// A handle that still reads but that its parent, read live or as it was before, no longer lists.
  func testAnElementItsParentNoLongerListsIsRemoved() {
    let parent = GoneNode("AXGroup")
    let tab = GoneNode("AXRadioButton", in: parent)
    let former = FormerPlace(parent: parent, siblings: nil, role: tab.role)
    tab.leave()
    XCTAssertEqual(targetGone(tab, former: former, reads: reads), .removed, "its own parent unread: the former one asked")
    XCTAssertNil(targetGone(tab, reads: reads), "no parent to ask and a handle that reads: no evidence")
  }

  /// Without positive evidence nothing is said: the parent's children unreadable, or the element moved to another parent.
  func testNoEvidenceSaysNothing() {
    let parent = GoneNode("AXGroup")
    let field = GoneNode("AXTextField", in: parent)
    let former = place(field)
    parent.children = nil
    XCTAssertNil(targetGone(field, former: former, reads: reads), "the parent's children could not be read")
    let other = GoneNode("AXGroup"), moving = GoneNode("AXGroup")
    let moved = GoneNode("AXTextField", in: moving)
    let movedFrom = place(moved)
    moved.leave()
    moved.parent = other
    other.children = [moved]
    XCTAssertNil(targetGone(moved, former: movedFrom, reads: reads), "re-parented: still in the app")
  }

  /// Replaced: gone, and a new element of its role among its former parent's children; anything else gone is removed.
  func testANewElementOfItsRoleInItsPlaceIsReplaced() {
    let parent = GoneNode("AXGroup")
    let label = GoneNode("AXStaticText", in: parent)
    let field = GoneNode("AXTextField", in: parent)
    let former = place(field)
    field.invalid = true
    field.leave()
    XCTAssertEqual(targetGone(field, former: former, reads: reads), .removed, "nothing new in its place")
    _ = GoneNode("AXButton", in: parent)
    XCTAssertEqual(targetGone(field, former: former, reads: reads), .removed, "a newcomer of another role")
    _ = GoneNode("AXTextField", in: parent)
    XCTAssertEqual(targetGone(field, former: former, reads: reads), .replaced)
    XCTAssertEqual(targetGone(field, former: FormerPlace(parent: parent, siblings: nil, role: field.role), reads: reads), .removed,
                   "the former children unknown: no replacement can be told")
    XCTAssertTrue(label.parent === parent)
  }

  func testAnOldSiblingOfItsRoleIsNoReplacement() {
    let parent = GoneNode("AXGroup")
    let first = GoneNode("AXTextField", in: parent)
    let second = GoneNode("AXTextField", in: parent)
    let former = place(second)
    second.invalid = true
    second.leave()
    XCTAssertEqual(targetGone(second, former: former, reads: reads), .removed)
    XCTAssertTrue(first.parent === parent)
  }

  /// A parent rebuilt with many new children: at most `targetGoneRoleReads` roles are read, then `removed`.
  func testTheSearchForAReplacementIsBounded() {
    let parent = GoneNode("AXGroup")
    let field = GoneNode("AXTextField", in: parent)
    let former = place(field)
    field.invalid = true
    field.leave()
    for _ in 0..<40 { _ = GoneNode("AXStaticText", in: parent) }
    _ = GoneNode("AXTextField", in: parent)
    var roleReads = 0
    var counted = reads
    counted.role = { roleReads += 1; return $0.role }
    XCTAssertEqual(targetGone(field, former: former, reads: counted), .removed, "a replacement past the bound is not looked for")
    XCTAssertEqual(roleReads, targetGoneRoleReads)
  }

  // MARK: The answers that ask it

  private func press(role: String, values: [String?], goneIsSuccess: Bool = false, gone: TargetGone?) -> (error: EngineError?, asked: Int) {
    var left = values, asked = 0, clock = 0.0
    do {
      try pressConfirmingValue(app: "MAWS", checksValue: true, role: role, goneIsSuccess: goneIsSuccess, gone: { asked += 1; return gone },
                               readValue: { left.count > 1 ? left.removeFirst() : left.first ?? nil }, now: { clock },
                               sleep: { clock += $0 }) {}
      return (nil, asked)
    } catch {
      return (error as? EngineError, asked)
    }
  }

  /// #282's web-area press whose control no longer reads after it: gone says so, still clickUnconfirmed; not shown gone,
  /// the sentence it was.
  func testAPressWhoseControlIsGoneSaysSo() {
    for (role, before) in [(kAXCheckBoxRole, "0"), (kAXRadioButtonRole, "0"), (kAXRadioButtonRole, "1")] {
      let (error, asked) = press(role: role, values: [before, nil], gone: .removed)
      XCTAssertEqual(error?.errorName, "clickUnconfirmed", "\(role) \(before)")
      XCTAssertEqual(error?.targetGone, .removed)
      XCTAssertTrue(error?.message.contains("the control was gone from MAWS's page just after it was pressed") == true)
      XCTAssertEqual(asked, 1)
    }
    let (unproven, _) = press(role: kAXCheckBoxRole, values: ["0", nil], gone: nil)
    XCTAssertEqual(unproven?.message, pressUnconfirmed("MAWS").message, "no evidence: main's sentence")
    XCTAssertNil(unproven?.targetGone)
  }

  /// A readable value never asks: unchanged stays main's answer, changed stays success, and the route-1 callers' gone
  /// control stays success.
  func testAReadableValueOrARouteOnePressNeverAsks() {
    let unchanged = press(role: kAXCheckBoxRole, values: ["0", "0"], gone: .removed)
    XCTAssertEqual(unchanged.error?.message, pressUnconfirmed("MAWS").message)
    XCTAssertNil(unchanged.error?.targetGone)
    XCTAssertEqual(unchanged.asked, 0)
    let changed = press(role: kAXCheckBoxRole, values: ["0", "1"], gone: .removed)
    XCTAssertNil(changed.error)
    XCTAssertEqual(changed.asked, 0)
    let routeOne = press(role: kAXCheckBoxRole, values: ["0", nil], goneIsSuccess: true, gone: .removed)
    XCTAssertNil(routeOne.error)
    XCTAssertEqual(routeOne.asked, 0)
  }

  /// The page press: its watch failing with the element shown gone says so; held, nothing is asked.
  func testAPagePressWhoseElementLeftThePageSaysSo() {
    var asked = 0
    XCTAssertThrowsError(try pagePressConfirmed(app: "Discord", press: {}, held: { false }, gone: { asked += 1; return .removed })) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, "clickUnconfirmed")
      XCTAssertEqual((error as? EngineError)?.targetGone, .removed)
    }
    XCTAssertThrowsError(try pagePressConfirmed(app: "Discord", press: {}, held: { false }, gone: { nil })) { error in
      XCTAssertEqual((error as? EngineError)?.message, pagePressPageChanged("Discord").message, "a new document: main's sentence")
    }
    XCTAssertNoThrow(try pagePressConfirmed(app: "Discord", press: {}, held: { true }, gone: { asked += 1; return .removed }))
    XCTAssertEqual(asked, 1)
  }

  /// set_value's re-check: a field gone says how, still valueUnconfirmed; found again, nothing is asked.
  func testASetValueWhoseFieldWasReplacedSaysSo() {
    for gone in [TargetGone.replaced, .removed] {
      XCTAssertThrowsError(try confirmingWrittenValue(app: "MAWS", gone: { gone }) { throw ElementErrors.noLongerValid }) { error in
        let answer = error as? EngineError
        XCTAssertEqual(answer?.errorName, "valueUnconfirmed")
        XCTAssertEqual(answer?.targetGone, gone)
        XCTAssertTrue(answer?.message.contains(gone == .replaced ? "the field was then replaced by another element" : "the field was then removed") == true)
      }
    }
    XCTAssertThrowsError(try confirmingWrittenValue(app: "MAWS", gone: { nil }) { throw ElementErrors.noLongerValid }) { error in
      XCTAssertEqual((error as? EngineError)?.message, valueUnconfirmed(app: "MAWS").message, "no evidence: main's sentence")
    }
    var asked = false
    XCTAssertNoThrow(try confirmingWrittenValue(app: "MAWS", gone: { asked = true; return .replaced }) {})
    XCTAssertFalse(asked)
  }

  /// The meta carries it, beside the input meta, and only when it was seen.
  func testTheMetaCarriesTargetGone() {
    let meta = InputMeta(ExecutionContext(connection: ConnectionState(id: 1, fd: -1), receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
    let carried = withMeta(pressTargetGone("MAWS", .removed), meta)
    XCTAssertEqual((carried.wire["meta"] as? [String: Any])?["targetGone"] as? String, "removed")
    XCTAssertEqual(carried.errorName, "clickUnconfirmed")
    let plain = withMeta(pressUnconfirmed("MAWS"), meta)
    XCTAssertNil((plain.wire["meta"] as? [String: Any])?["targetGone"])
  }
}
