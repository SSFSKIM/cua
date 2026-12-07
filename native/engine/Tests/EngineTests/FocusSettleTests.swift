import CoreGraphics
import Foundation
import XCTest
@testable import Engine

// #663 (FocusSettle.swift): the settle before a key sequence's first key, after a focus-moving key on the app. Every read
// is a stub: a fake clock and a scripted focus, nothing posted or read live.

private struct Field: Equatable {
  let id: Int
  let role: String
  let frame: CGRect
}

private let composer = Field(id: 1, role: "AXTextArea", frame: CGRect(x: 0, y: 400, width: 600, height: 80))
private let palette = Field(id: 2, role: "AXTextField", frame: CGRect(x: 100, y: 50, width: 400, height: 30))
private let remounted = Field(id: 3, role: "AXTextArea", frame: CGRect(x: 0, y: 400, width: 600, height: 80))

private func state(_ field: Field?) -> FocusState<Field> { field.map { .focused($0, role: $0.role, frame: $0.frame) } ?? .none }

private final class Scene {
  var t: Double = 0
  var reads = 0
  let script: (Double) -> FocusState<Field>
  /// What each read costs on the clock, in order (none: free); a read takes no longer than the budget it is given.
  var costs: [Double] = []
  init(_ script: @escaping (Double) -> FocusState<Field>) { self.script = script }
  var focusReads: FocusReads<Field> {
    FocusReads(state: { [unowned self] left in
      self.reads += 1
      let cost = self.costs.isEmpty ? 0 : self.costs.removeFirst()
      self.t += min(cost, max(0, left))
      return cost > left ? .unknown : self.script(self.t)
    }, same: { $0.id == $1.id },
               now: { [unowned self] in self.t }, sleep: { [unowned self] in self.t += $0 })
  }
}

final class FocusSettleTests: XCTestCase {
  func testNoFocusMovingKeyReadsNothing() {
    let scene = Scene { _ in state(composer) }
    XCTAssertNil(settleFocus(after: nil, reads: scene.focusReads))
    scene.t = 2_000
    XCTAssertNil(settleFocus(after: FocusMove(at: 2_000 - focusSettleWindowMs - 1, before: state(composer)), reads: scene.focusReads))
    XCTAssertEqual(scene.reads, 0)
  }

  /// ⌘K at 0, the palette taking focus 80 ms later: the keys wait for it, and once it is seen, one agreeing read
  /// more ends the settle, with no floor.
  func testThePaletteRaceEndsOneReadAfterTheMove() {
    let scene = Scene { $0 < 80 ? state(composer) : state(palette) }
    scene.t = 10
    let record = settleFocus(after: FocusMove(at: 0, before: state(composer)), reads: scene.focusReads)
    XCTAssertEqual(record?.changed, true)
    XCTAssertEqual(record?.capped, false)
    XCTAssertEqual(scene.t, 160, "reads at 10, 60, 110 (the palette) and 160 (agrees)")
    // A move seen at the first read: one read more.
    let early = Scene { _ in state(palette) }
    early.t = 10
    XCTAssertEqual(settleFocus(after: FocusMove(at: 0, before: state(composer)), reads: early.focusReads)?.reads, 2)
  }

  /// No move seen: two agreeing reads, not before the floor.
  func testWithNoMoveSeenTheFloorHolds() {
    let scene = Scene { _ in state(composer) }
    scene.t = 10
    let record = settleFocus(after: FocusMove(at: 0, before: state(composer)), reads: scene.focusReads)
    XCTAssertEqual(record?.changed, false)
    XCTAssertGreaterThanOrEqual(scene.t, focusSettleQuietMs)
    XCTAssertLessThan(scene.t, focusSettleQuietMs + focusSettleIntervalMs)
  }

  /// A focus still moving at the cap goes on, as before the settle: nothing is refused.
  func testTheCapProceeds() {
    var flip = false
    let scene = Scene { _ in flip.toggle(); return state(flip ? composer : palette) }
    let record = settleFocus(after: FocusMove(at: 0, before: .unknown), reads: scene.focusReads)
    XCTAssertEqual(record?.capped, true)
    XCTAssertLessThanOrEqual(scene.t, focusSettleCapMs)
  }

  /// Slow reads (330 ms, then 360 ms) are bounded by what is left of the cap: the settle returns by about 400 ms (the
  /// regression check's item 5).
  func testSlowReadsStayInsideTheCap() {
    let scene = Scene { _ in state(composer) }
    scene.costs = [330, 360]
    let record = settleFocus(after: FocusMove(at: 0, before: state(palette)), reads: scene.focusReads)
    XCTAssertNotNil(record)
    XCTAssertLessThanOrEqual(scene.t, focusSettleCapMs + 1)
  }

  /// A read that fails counts as no change: the floor's two agreeing reads, then on.
  func testAFailedReadCountsAsNoChange() {
    let scene = Scene { _ in .unknown }
    let record = settleFocus(after: FocusMove(at: 0, before: state(composer)), reads: scene.focusReads)
    XCTAssertEqual(record?.capped, false)
    XCTAssertEqual(record?.changed, false)
    XCTAssertTrue(sameFocus(state(composer), .unknown, same: { $0.id == $1.id }))
  }

  func testARemountInPlaceIsTheSameFocus() {
    let same: (Field, Field) -> Bool = { $0.id == $1.id }
    XCTAssertTrue(sameFocus(state(composer), state(remounted), same: same))
    XCTAssertFalse(sameFocus(state(composer), state(palette), same: same))
    XCTAssertFalse(sameFocus(state(composer), state(nil), same: same))
  }

  /// What arms the settle: Return, the keypad's Enter, Tab, Escape and ⌘ chords, but not the editing chords.
  func testOnlyFocusMovingKeysArmTheSettle() throws {
    for key in ["Return", "KP_Enter", "Tab", "shift+Tab", "Escape", "super+k", "super+n", "super+shift+p"] {
      XCTAssertTrue(movesFocusByItself(try XCTUnwrap(parseKeySequence(key).first)), key)
    }
    for key in ["super+a", "super+c", "super+v", "super+x", "super+z", "super+shift+z", "a", "Left", "BackSpace", "space"] {
      XCTAssertFalse(movesFocusByItself(try XCTUnwrap(parseKeySequence(key).first)), key)
    }
  }

  /// ⌘K, then a click that answered, then Return: the click retargets on purpose, so the Return waits for nothing.
  func testAnExplicitRetargetDiscardsThePendingSettle() {
    let moves = RecentFocusMoves<Field>()
    moves.record(pid: 7, before: state(composer), at: 100)
    for method in ["click", "set_value", "select_text"] { XCTAssertTrue(discardsPendingFocusMove(method), method) }
    for method in ["press_key", "type_text", "get_app_state", "scroll"] { XCTAssertFalse(discardsPendingFocusMove(method), method) }
    if discardsPendingFocusMove("click") { moves.clear(pid: 7) }
    let scene = Scene { _ in state(palette) }
    scene.t = 120
    XCTAssertNil(settleFocus(after: moves.take(pid: 7), reads: scene.focusReads))
    XCTAssertEqual(scene.reads, 0)
  }

  /// A key is settled after once: the next sequence does not wait again.
  func testTheSettleSpendsTheKey() {
    let moves = RecentFocusMoves<Field>()
    moves.record(pid: 7, before: state(composer), at: 100)
    XCTAssertNotNil(moves.take(pid: 7))
    XCTAssertNil(moves.take(pid: 7))
  }

  // MARK: D1, the click-armed settle

  /// What a plain left click on each target arms: a control, or a label or icon inside one within three parents, before
  /// any text-entry or editable ancestor; nothing else, and nothing when a read fails.
  func testOnlyAControlsClickArmsTheSettle() {
    let tree: [Int: Node] = [
      1: Node(role: "AXButton", parent: 9),
      2: Node(role: "AXStaticText", parent: 1),  // a web button's label
      3: Node(role: "AXImage", parent: 4), 4: Node(role: "AXGroup", parent: 5), 5: Node(role: "AXLink", parent: 9),  // an icon in a link
      10: Node(role: "AXTextArea", parent: 9, editable: true), 11: Node(role: "AXStaticText", parent: 10, editable: true),  // a contenteditable's text
      12: Node(role: "AXTextField", parent: 9), 13: Node(role: "AXStaticText", parent: 12),  // text in a field, no editable ancestor named
      14: Node(role: "AXGroup", parent: 9), 15: Node(role: nil, parent: 9),
      16: Node(role: "AXStaticText", parent: 17), 17: Node(role: "AXGroup", parent: 18), 18: Node(role: "AXGroup", parent: 19),
      19: Node(role: "AXGroup", parent: 20), 20: Node(role: "AXButton", parent: 9),  // a control four parents up: out of reach
      21: Node(role: "AXStaticText", parent: nil),  // no parent read
      22: Node(role: "AXStaticText", parent: 9),  // plain text on the page
      9: Node(role: "AXWebArea", parent: nil),
    ]
    let arms = { (id: Int) in
      clickArmsFocusSettle(id, role: { tree[$0]?.role }, parent: { tree[$0]?.parent }, editable: { tree[$0]?.editable ?? false })
    }
    for role in ["AXButton", "AXMenuButton", "AXLink", "AXRadioButton", "AXTab", "AXCheckBox"] {
      XCTAssertTrue(clickArmsFocusSettle(0, role: { _ in role }, parent: { _ in nil }, editable: { _ in false }), role)
    }
    XCTAssertTrue(arms(1), "a button")
    XCTAssertTrue(arms(2), "the label inside a button")
    XCTAssertTrue(arms(3), "an icon two parents inside a link")
    XCTAssertFalse(arms(11), "text inside a rich editor")
    XCTAssertFalse(arms(10), "the editor itself")
    XCTAssertFalse(arms(13), "text inside a field")
    XCTAssertFalse(arms(12), "a field")
    XCTAssertFalse(arms(14), "a group")
    XCTAssertFalse(arms(15), "an unknown role")
    XCTAssertFalse(arms(16), "a control past three parents")
    XCTAssertFalse(arms(21), "an ancestry that does not read")
    XCTAssertFalse(arms(22), "text with no control above it")
    // Editability unread (a timeout, the budget spent): nothing is armed, on the hit or on the way up.
    let unread = { (id: Int, unreadAt: Int) in
      clickArmsFocusSettle(id, role: { tree[$0]?.role }, parent: { tree[$0]?.parent }, editable: { $0 == unreadAt ? nil : (tree[$0]?.editable ?? false) })
    }
    XCTAssertFalse(unread(2, 2), "the label's own editability unread")
    XCTAssertFalse(unread(3, 4), "an ancestor's editability unread")
    XCTAssertTrue(unread(3, 9), "a read past the control is never made")
  }

  /// The click's own end rule: focus landing on the clicked button (or a container) is not the move, so the keys wait for
  /// the floor, where a key-armed settle would have ended one read after that change.
  func testFocusOnTheClickedButtonDoesNotEndTheWait() {
    let scene = Scene { _ in state(button) }
    scene.t = 10
    let record = settleFocus(after: FocusMove(at: 0, before: state(composer), clicked: true), reads: scene.focusReads)
    XCTAssertEqual(record?.changed, false)
    XCTAssertEqual(record?.clicked, true)
    XCTAssertGreaterThanOrEqual(scene.t, focusSettleQuietMs)
    XCTAssertLessThan(scene.t, focusSettleQuietMs + focusSettleIntervalMs)
    let container = Scene { _ in state(group) }
    container.t = 10
    XCTAssertEqual(settleFocus(after: FocusMove(at: 0, before: state(composer), clicked: true), reads: container.focusReads)?.changed, false)
    // The same reads after a focus-moving key: the change is the move, and the next agreeing read ends it.
    let keyed = Scene { _ in state(button) }
    keyed.t = 10
    XCTAssertEqual(settleFocus(after: FocusMove(at: 0, before: state(composer)), reads: keyed.focusReads)?.changed, true)
    XCTAssertEqual(keyed.t, 60)
  }

  /// A "Reply" button whose handler focuses a new field 120 ms after the click: the read at 160 sees it, the one at 210
  /// agrees, and the keys go there.
  func testFocusOnANewFieldEndsTheWait() {
    let scene = Scene { $0 < 120 ? state(button) : state(palette) }
    scene.t = 10
    let record = settleFocus(after: FocusMove(at: 0, before: state(composer), clicked: true), reads: scene.focusReads)
    XCTAssertEqual(record?.changed, true)
    XCTAssertEqual(record?.capped, false)
    XCTAssertEqual(scene.t, 210, "reads at 10, 60, 110 (the button), 160 (the field) and 210 (agrees)")
    XCTAssertEqual(record?.wire["click"] as? Bool, true)
    // The field focus was in before the click is not a move: no move seen, the floor.
    let stayed = Scene { _ in state(composer) }
    stayed.t = 10
    XCTAssertEqual(settleFocus(after: FocusMove(at: 0, before: state(composer), clicked: true), reads: stayed.focusReads)?.changed, false)
    XCTAssertLessThan(stayed.t, focusSettleQuietMs + focusSettleIntervalMs)
  }

  /// A field seen once (a transient one at 0 ms), then the button at 50 and 100 ms, then the editor at 120 ms: the two
  /// button reads that agree do not release the keys (they would land in the button); the editor's two reads do.
  func testATransientFieldDoesNotReleaseAClickedSettle() {
    let editor = Field(id: 6, role: "AXTextArea", frame: CGRect(x: 0, y: 200, width: 600, height: 120))
    let scene = Scene { $0 < 40 ? state(palette) : $0 < 120 ? state(button) : state(editor) }
    scene.t = 10
    let record = settleFocus(after: FocusMove(at: 0, before: state(composer), clicked: true), reads: scene.focusReads)
    XCTAssertEqual(record?.changed, true, "telemetry: a move was seen")
    XCTAssertEqual(scene.t, 210, "reads at 10 (the transient field), 60, 110 (the button), 160 (the editor) and 210 (agrees)")
    // The same reads after a key: the button's agreeing reads end it at 110, as #668 ships.
    let keyed = Scene { $0 < 40 ? state(palette) : $0 < 120 ? state(button) : state(editor) }
    keyed.t = 10
    _ = settleFocus(after: FocusMove(at: 0, before: state(composer)), reads: keyed.focusReads)
    XCTAssertEqual(keyed.t, 110)
  }

  /// An editing chord first drops a click's arm, not a focus-moving key's.
  func testAnEditingChordDropsAClicksArm() throws {
    let clicked = FocusMove(at: 0, before: state(composer), clicked: true), keyed = FocusMove(at: 0, before: state(composer))
    XCTAssertNil(focusMoveToSettle(clicked, opensWithEditingChord: true))
    XCTAssertNotNil(focusMoveToSettle(clicked, opensWithEditingChord: false))
    XCTAssertNotNil(focusMoveToSettle(keyed, opensWithEditingChord: true))
    for key in ["super+a", "super+v", "super+shift+z"] { XCTAssertTrue(isEditingChord(try XCTUnwrap(parseKeySequence(key).first)), key) }
    for key in ["super+k", "a", "Return", "ctrl+a"] { XCTAssertFalse(isEditingChord(try XCTUnwrap(parseKeySequence(key).first)), key) }
  }

  /// A click retargets what was pending before it began, but its own arm, recorded as it answered, stays.
  func testAControlClickKeepsItsOwnArm() {
    let moves = RecentFocusMoves<Field>()
    moves.record(pid: 7, before: state(composer), at: 100)  // ⌘K
    moves.record(pid: 7, before: state(composer), clicked: true, at: 250)  // the click begun at 200 arms
    moves.clear(pid: 7, recordedBefore: 200)
    XCTAssertEqual(moves.take(pid: 7)?.clicked, true)
    moves.record(pid: 7, before: state(composer), clicked: true, at: 400)
    moves.clear(pid: 7, recordedBefore: 500)  // a later click that armed nothing
    XCTAssertNil(moves.take(pid: 7))
  }
}

private struct Node {
  let role: String?
  let parent: Int?
  var editable = false
}

private let button = Field(id: 4, role: "AXButton", frame: CGRect(x: 10, y: 300, width: 80, height: 24))
private let group = Field(id: 5, role: "AXGroup", frame: CGRect(x: 0, y: 0, width: 600, height: 500))
