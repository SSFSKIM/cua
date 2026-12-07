import CoreGraphics
import Foundation
import XCTest
@testable import Engine

// #663 (FocusAnchor.swift): the settle before the first key, the anchor between units and presses with its loose
// compare, the cross-call anchor before a submitting key, and the driven app coming to the front. Every read is a stub:
// a fake clock and a scripted focus, nothing posted or read live.

/// A field the stubs name: an id for identity, a role and a frame, the window and web document it is in, and the
/// element it sits inside (a field's inner text element names its field).
private struct Field: Equatable {
  let id: Int
  let role: String
  let frame: CGRect
  var window = 100
  var document: Int? = 200
  var parent: Int? = nil
}

/// The stubs' context: the field's window and document as elements of their own.
private func context(_ field: Field) -> FocusContext<Field>? {
  FocusContext(window: Field(id: field.window, role: "AXWindow", frame: .zero),
               document: field.document.map { Field(id: $0, role: "AXWebArea", frame: .zero) })
}

private let composer = Field(id: 1, role: "AXTextArea", frame: CGRect(x: 0, y: 400, width: 600, height: 80))
private let palette = Field(id: 2, role: "AXTextField", frame: CGRect(x: 100, y: 50, width: 400, height: 30))
/// The composer re-mounted in place: another element of the same role and frame.
private let remounted = Field(id: 3, role: "AXTextArea", frame: CGRect(x: 0, y: 400, width: 600, height: 80))

/// A fake clock and a scripted focus over time: `script(t)` is what a read at `t` finds.
private final class Scene {
  var t: Double = 0
  var reads = 0
  var script: (Double) -> FocusLookup<Field>
  /// What the read-back's lookup finds where the app names no focused element.
  var field: Field?

  init(_ script: @escaping (Double) -> FocusLookup<Field>) { self.script = script }

  var focusReads: FocusReads<Field> {
    FocusReads(focused: { [unowned self] in self.reads += 1; return self.script(self.t) }, role: { $0.role }, frame: { $0.frame },
               same: { $0.id == $1.id }, now: { [unowned self] in self.t }, sleep: { [unowned self] in self.t += $0 },
               context: context, inside: { $0.id == $1.id || $0.parent == $1.id }, field: { [unowned self] in self.field })
  }
}

private func state(_ field: Field?) -> FocusState<Field> { field.map { .focused($0, role: $0.role, frame: $0.frame) } ?? .none }

final class FocusCompareTests: XCTestCase {
  func testTheSameElementOrOneOfTheSameRoleAndFrameIsTheSameFocus() {
    let same: (Field, Field) -> Bool = { $0.id == $1.id }
    XCTAssertEqual(sameFocus(state(composer), state(composer), same: same), true)
    XCTAssertEqual(sameFocus(state(composer), state(remounted), same: same, context: context), true, "a page re-mounts a field in place")
    XCTAssertNil(sameFocus(state(composer), state(remounted), same: same), "a remount with no context read tells nothing")
    var otherTab = remounted
    otherTab.document = 201
    XCTAssertEqual(sameFocus(state(composer), state(otherTab), same: same, context: context), false,
                   "another tab's identically placed composer is not the same field")
    var otherWindow = remounted
    otherWindow.window = 101
    XCTAssertEqual(sameFocus(state(composer), state(otherWindow), same: same, context: context), false)
    XCTAssertEqual(sameFocus(state(composer), state(palette), same: same), false)
    XCTAssertEqual(sameFocus(state(nil), state(nil), same: same), true)
    XCTAssertEqual(sameFocus(state(composer), state(nil), same: same), false)
    XCTAssertNil(sameFocus(state(composer), .unknown, same: same), "an unread focus is unknown")
    let moved = Field(id: 4, role: "AXTextArea", frame: CGRect(x: 0, y: 300, width: 600, height: 80))
    XCTAssertEqual(sameFocus(state(composer), state(moved), same: same), false, "same role, another place")
    XCTAssertNil(sameFocus(state(composer), .focused(moved, role: nil, frame: moved.frame), same: same), "an unread role tells nothing")
  }

  func testOnlyKeysThatCannotMoveFocusKeepPressKeysCompare() throws {
    XCTAssertTrue(focusNeutral(KeyPress(keyCode: 0x00, modifiers: [])))  // a
    XCTAssertTrue(focusNeutral(KeyPress(keyCode: 0x00, modifiers: .shift)))
    XCTAssertTrue(focusNeutral(KeyPress(keyCode: 0x33, modifiers: [])))  // BackSpace
    for name in ["Tab", "Return", "Escape", "Up", "space", "KP_Enter", "F5"] {
      XCTAssertFalse(focusNeutral(try XCTUnwrap(parseKeySequence(name).first)), name)
    }
    XCTAssertFalse(focusNeutral(try XCTUnwrap(parseKeySequence("super+k").first)), "a chord may be a menu's key equivalent")
    XCTAssertTrue(submits(try parseKeySequence("shift+Tab")))
    XCTAssertTrue(submits(try parseKeySequence("super+Return")))
    XCTAssertFalse(submits(try parseKeySequence("a b super+k")))
  }
}

final class FocusSettleTests: XCTestCase {
  func testNoRecentInputTakesOneRead() throws {
    let scene = Scene { _ in .element(composer) }
    let (settled, record) = try settleFocus(lastInput: nil, reads: scene.focusReads)
    XCTAssertNil(record)
    XCTAssertEqual(scene.reads, 1)
    XCTAssertEqual(sameFocus(settled, state(composer), same: { $0.id == $1.id }), true)
    // An input longer ago than the window settles nothing either.
    scene.t = 5_000
    XCTAssertNil(try settleFocus(lastInput: RecentInput(at: 5_000 - focusSettleWindowMs - 1, intent: .mayMove), reads: scene.focusReads).record)
  }

  /// The palette race: ⌘K at 0, the palette's input takes focus 80 ms later. Two reads that agree before it moved do not
  /// settle it: the floor holds the settle until 150 ms after the input, so the keys start on the palette.
  func testThePaletteTakingFocusAfterTheInputIsSeenBeforeTheFirstKey() throws {
    let scene = Scene { $0 < 80 ? .element(composer) : .element(palette) }
    scene.t = 5
    let (settled, record) = try settleFocus(lastInput: RecentInput(at: 0, intent: .mayMove), reads: scene.focusReads)
    XCTAssertEqual(settled.role, "AXTextField")
    XCTAssertGreaterThanOrEqual(scene.t, focusSettleQuietMs)
    XCTAssertEqual(record?.capped, false)
  }

  /// After set_value or select_text, whose own read-back confirmed the field, one read on it is enough; focus inside the
  /// field (its inner text element) is on it.
  func testAConfirmedFieldEndsTheSettleAtTheFirstReadOnIt() throws {
    let scene = Scene { _ in .element(composer) }
    scene.t = 5
    let (settled, record) = try settleFocus(lastInput: RecentInput(at: 0, intent: .confirmed(composer)), reads: scene.focusReads)
    XCTAssertNil(record, "no wait")
    XCTAssertEqual(scene.reads, 1)
    XCTAssertEqual(settled.role, "AXTextArea")
    let inner = Field(id: 9, role: "AXStaticText", frame: .zero, parent: composer.id)
    let insideScene = Scene { _ in .element(inner) }
    XCTAssertNil(try settleFocus(lastInput: RecentInput(at: 0, intent: .confirmed(composer)), reads: insideScene.focusReads).record)
  }

  /// After a click on a text field two reads in a row must find it there, with no floor: one 50 ms read more.
  func testAClickedFieldNeedsTwoReadsOnIt() throws {
    let scene = Scene { _ in .element(composer) }
    scene.t = 5
    let (settled, record) = try settleFocus(lastInput: RecentInput(at: 0, intent: .expects(composer)), reads: scene.focusReads)
    XCTAssertEqual(settled.role, "AXTextArea")
    XCTAssertEqual(record?.reads, 2)
    XCTAssertLessThan(scene.t, focusSettleQuietMs)
    // The first read matches, the next shows a queued move: never re-anchored to the other field; nothing is sent.
    let moving = Scene { $0 < 50 ? .element(composer) : .element(palette) }
    moving.t = 5
    XCTAssertThrowsError(try settleFocus(lastInput: RecentInput(at: 0, intent: .expects(composer)), reads: moving.focusReads)) {
      XCTAssertEqual(($0 as? FocusSettledElsewhere)?.role, "AXTextField")
    }
    // A re-mount of the clicked field (another element, same role, frame, window and document) is the field.
    let remounting = Scene { $0 < 50 ? .element(composer) : .element(remounted) }
    remounting.t = 5
    XCTAssertEqual(try settleFocus(lastInput: RecentInput(at: 0, intent: .expects(composer)), reads: remounting.focusReads).state.role,
                   "AXTextArea")
    // "May move" keeps settling on wherever focus holds.
    let after = try settleFocus(lastInput: RecentInput(at: 0, intent: .mayMove), reads: moving.focusReads).state
    XCTAssertEqual(after.role, "AXTextField")
    // Focus landing 60 ms later: two reads on it, no floor.
    let landing = Scene { $0 < 60 ? .element(palette) : .element(composer) }
    landing.t = 5
    let (late, lateRecord) = try settleFocus(lastInput: RecentInput(at: 0, intent: .expects(composer)), reads: landing.focusReads)
    XCTAssertEqual(late.role, "AXTextArea")
    XCTAssertEqual(lateRecord?.reads, 4, "two reads on it after it lands, at 105 and 155 ms")
  }

  func testTypedTextWithAReturnOrTabMayMoveFocusCRLFIncluded() {
    XCTAssertTrue(typedTextMovesFocus("a\r\nb"))
    XCTAssertTrue(typedTextMovesFocus("a\tb"))
    XCTAssertFalse(typedTextMovesFocus("plain text"))
  }

  func testANeutralInputTakesOneRead() throws {
    let scene = Scene { _ in .element(composer) }
    XCTAssertNil(try settleFocus(lastInput: RecentInput(at: 0, intent: .neutral), reads: scene.focusReads).record)
    XCTAssertEqual(scene.reads, 1)
  }

  /// The #663 incident under the refinement: a click on a "New chat" button (may move), the composer mounting 120 ms
  /// later; ⌘K's own settle waits for it, then the type_text's settle after ⌘K waits for the palette.
  func testTheIncidentSequenceStillSettlesOnThePalette() throws {
    let mounting = Scene { $0 < 120 ? .none : .element(composer) }
    mounting.t = 5
    let (beforeChord, _) = try settleFocus(lastInput: RecentInput(at: 0, intent: .mayMove), reads: mounting.focusReads)
    XCTAssertEqual(beforeChord.role, "AXTextArea", "⌘K goes once the new composer holds focus")
    let opening = Scene { $0 < 1_070 ? .element(composer) : .element(palette) }
    opening.t = 1_005
    let (beforeKeys, _) = try settleFocus(lastInput: RecentInput(at: 1_000, intent: .mayMove), reads: opening.focusReads)
    XCTAssertEqual(beforeKeys.role, "AXTextField", "the keys go once the palette holds focus")
  }

  func testAFocusStillMovingAtTheCapRefuses() {
    var flip = false
    let scene = Scene { _ in flip.toggle(); return .element(flip ? composer : palette) }
    XCTAssertThrowsError(try settleFocus(lastInput: RecentInput(at: 0, intent: .mayMove), reads: scene.focusReads)) { error in
      let capped = error as? FocusSettleCapped
      XCTAssertEqual(capped?.record.capped, true)
      XCTAssertLessThanOrEqual(scene.t, focusSettleCapMs)
    }
  }

  /// A read that ends past the cap (a slow app) settles nothing, even when it agrees.
  func testAReadEndingPastTheCapSettlesNothing() {
    var reads = 0
    let scene = Scene { _ in .element(composer) }
    var focusReads = scene.focusReads
    let inner = focusReads.focused
    focusReads.focused = { reads += 1; if reads == 2 { scene.t += focusSettleCapMs } ; return inner() }
    XCTAssertThrowsError(try settleFocus(lastInput: RecentInput(at: 0, intent: .mayMove), reads: focusReads))
  }

  func testUnreadFocusNeverAgrees() {
    let scene = Scene { _ in .unknown }
    XCTAssertThrowsError(try settleFocus(lastInput: RecentInput(at: 0, intent: .mayMove), reads: scene.focusReads))
    XCTAssertEqual(focusUnsettled("X").interruption?.phase, .beforeAction)
    XCTAssertEqual(focusUnsettled("X").errorName, "userIntervened")
  }
}

final class FocusAnchorTests: XCTestCase {
  private func anchor(_ scene: Scene, front: @escaping () -> pid_t? = { 1 }, engine: @escaping (Set<pid_t>) -> Bool = { _ in false },
                      posted: @escaping () -> Bool = { true }) -> FocusAnchor<Field> {
    FocusAnchor(app: "MAWS", reads: scene.focusReads, pids: [42], frontmost: front, engineActivated: engine, posted: posted)
  }

  func testAFocusThatMovesStopsTheKeysWithItsRole() throws {
    var focused = composer
    let scene = Scene { _ in .element(focused) }
    let focus = anchor(scene)
    focus.arm(state(composer))
    try focus.check()
    focused = palette
    scene.t += focusAnchorSampleMs
    XCTAssertThrowsError(try focus.check()) { error in
      let engine = error as? EngineError
      XCTAssertEqual(engine?.errorName, "userIntervened")
      XCTAssertEqual(engine?.interruption?.phase, .inFlight)
      XCTAssertTrue(engine?.message.contains("The focus in 'MAWS' moved off") == true)
      XCTAssertTrue(engine?.message.contains("AXTextField") == true)
    }
    XCTAssertEqual(focus.stop, FocusStop(stage: .sequence, role: "AXTextField"))
  }

  func testTheAnchorSamplesInTimeAndAReturnForcesARead() throws {
    let scene = Scene { _ in .element(composer) }
    let focus = anchor(scene)
    focus.arm(state(composer))
    try focus.check()
    try focus.check()
    XCTAssertEqual(scene.reads, 1, "a boundary within the sampling step reads nothing")
    try focus.check(force: true)
    XCTAssertEqual(scene.reads, 2)
    scene.t += focusAnchorSampleMs
    try focus.check()
    XCTAssertEqual(scene.reads, 3)
  }

  /// The false-positive guards: a re-mounted field, an unread focus, and press_key's compare turned off after a press
  /// that moves focus on purpose.
  func testARemountAnUnreadFocusAndAnIntendedMoveStopNothing() throws {
    var lookup: FocusLookup<Field> = .element(remounted)
    let scene = Scene { _ in lookup }
    let focus = anchor(scene)
    focus.arm(state(composer))
    try focus.check()
    lookup = .unknown
    scene.t += focusAnchorSampleMs
    try focus.check()
    lookup = .element(palette)
    focus.comparesFocus = false
    scene.t += focusAnchorSampleMs
    try focus.check()
    XCTAssertNil(focus.stop)
  }

  func testAnUnknownBaselineIsTakenAtTheNextRead() throws {
    var lookup: FocusLookup<Field> = .element(composer)
    let scene = Scene { _ in lookup }
    let focus = anchor(scene)
    focus.arm(.unknown)
    XCTAssertNil(focus.anchored)
    try focus.check()
    XCTAssertEqual(focus.anchored?.role, "AXTextArea")
    lookup = .element(palette)
    scene.t += focusAnchorSampleMs
    XCTAssertThrowsError(try focus.check())
  }

  /// Item 4: the app coming to the front mid-sequence is the person's doing, unless the engine activated it.
  func testTheAppComingToTheFrontIsUserChangedUnlessTheEngineDidIt() throws {
    let scene = Scene { _ in .element(composer) }
    var front: pid_t = 7
    var engineDidIt = false
    let focus = anchor(scene, front: { front }, engine: { _ in engineDidIt })
    focus.arm(state(composer))
    try focus.check()
    front = 42
    engineDidIt = true
    scene.t += focusAnchorSampleMs
    try focus.check()
    engineDidIt = false
    scene.t += focusAnchorSampleMs
    XCTAssertThrowsError(try focus.check()) { error in
      XCTAssertTrue((error as? EngineError)?.message.hasPrefix("The user changed 'MAWS'") == true)
      XCTAssertEqual((error as? EngineError)?.interruption?.phase, .inFlight)
    }
    // An app in front at the start takes no front check: the person working in it is the tap's to see.
    let inFront = anchor(scene, front: { 42 })
    inFront.arm(state(composer))
    scene.t += focusAnchorSampleMs
    XCTAssertNoThrow(try inFront.check())
  }

  /// An app that names no focused element gives the cross-call anchor nothing to hold a submitting key to.
  func testNoFocusedElementIsNoAnchor() throws {
    let scene = Scene { _ in .none }
    let focus = anchor(scene)
    focus.arm(.none)
    XCTAssertNil(focus.anchored)
    focus.arm(state(composer))
    XCTAssertNotNil(focus.anchored)
  }

  /// The anchor's reads run first, so a person's event during them still stops the next key.
  func testAPersonsEventDuringTheAnchorsReadsStillStops() {
    var sequence = 0
    let guarding = InterventionGuard.reading(app: "X", cleared: 0, now: 0, latest: { AttributedEvent(sequence: sequence, at: -10_000) })
      .alsoChecking { sequence = 1 }
    XCTAssertThrowsError(try guarding.checkInFlight()) { XCTAssertEqual(($0 as? EngineError)?.errorName, "userIntervened") }
  }

  /// Sampling off the posting thread: a boundary reads nothing itself and stops on the sampler's verdict; a forced
  /// boundary (before a Return or Tab) still reads inline.
  func testWhileSamplingABoundaryOnlyReadsTheLatestVerdict() throws {
    var focused = composer
    let scene = Scene { _ in .element(focused) }
    let focus = anchor(scene)
    focus.arm(state(composer))
    focus.startSampling(spawn: { _ in })  // the loop never runs: the test calls its step itself
    try focus.check()
    focused = palette
    try focus.check()
    XCTAssertEqual(scene.reads, 0, "no read on the posting thread")
    focus.sampleOnce()
    XCTAssertThrowsError(try focus.check()) { XCTAssertTrue(($0 as? EngineError)?.message.contains("moved off") == true) }
    XCTAssertEqual(focus.stop, FocusStop(stage: .sequence, role: "AXTextField"))
    let forced = anchor(scene)
    forced.arm(state(composer))
    forced.startSampling(spawn: { _ in })
    XCTAssertThrowsError(try forced.check(force: true), "a forced boundary reads inline")
    forced.stopSampling()
  }

  /// The sampler stalled: ordinary characters go with no read on the posting thread (only a positive "moved" verdict
  /// stops them), and a forced boundary, before a Return or Tab, still reads (the closing review's item 1).
  func testAStalledSamplerNeverBlocksOrdinaryCharacters() throws {
    var focused = composer
    let scene = Scene { _ in .element(focused) }
    let focus = anchor(scene)
    focus.arm(state(composer))
    focus.startSampling(spawn: { _ in })  // stalled: never samples
    focused = palette
    for _ in 0..<5 { scene.t += 20; try focus.check() }
    XCTAssertEqual(scene.reads, 0)
    XCTAssertThrowsError(try focus.check(force: true), "the boundary before a Return or Tab reads and finds the move")
  }

  /// The first confirmation: where AXFocusedUIElement cannot be read, the read-back's lookup tells (item 4).
  func testTheFirstConfirmationFallsBackToTheReadbackLookup() throws {
    let scene = Scene { _ in .unknown }
    scene.field = composer
    XCTAssertNoThrow(try anchor(scene).armed(composer).confirmBeforeFirstKey())
    scene.field = palette
    XCTAssertThrowsError(try anchor(scene).armed(composer).confirmBeforeFirstKey()) {
      XCTAssertTrue(($0 as? EngineError)?.message.contains("moved off") == true)
    }
  }

  /// The keys' process added after the settle, already frontmost at the start (an Open panel's service): no transition.
  func testAKeyTargetAlreadyInFrontIsNoTransition() throws {
    let scene = Scene { _ in .element(composer) }
    let focus = FocusAnchor(app: "MAWS", reads: scene.focusReads, pids: [42], frontmost: { 77 }, engineActivated: { _ in false }, posted: { true })
    focus.include(77)
    focus.arm(state(composer))
    XCTAssertNoThrow(try focus.check())
  }

  /// A "may move" spent by a sequence that settled after it and posted is consumed; a newer input is kept (item 7).
  func testASettledMayMoveIsConsumedButNotANewerOne() {
    let inputs = RecentInputs()
    inputs.record(pid: 4, intent: .mayMove, at: 100)
    inputs.consume(pid: 4, at: 100)
    XCTAssertNil(inputs.last(pid: 4))
    inputs.record(pid: 4, intent: .mayMove, at: 200)
    inputs.consume(pid: 4, at: 100)
    XCTAssertEqual(inputs.last(pid: 4)?.at, 200)
  }

  /// typeText, Tab, Return: the Tab went out and focus is verifiably off the field, so the anchor retires (item 5).
  func testANavigationPressRetiresTheAnchorOnceFocusLeft() {
    let away = Scene { _ in .element(palette) }
    XCTAssertNil(retiredAfterNavigation(state(composer), navigated: true, reads: away.focusReads))
    XCTAssertNotNil(retiredAfterNavigation(state(composer), navigated: false, reads: away.focusReads), "no navigation: kept")
    let unread = Scene { _ in .unknown }
    XCTAssertNotNil(retiredAfterNavigation(state(composer), navigated: true, reads: unread.focusReads), "an unread focus: kept")
  }

  func testTheFirstKeyNeedsAConfirmedRead() throws {
    var lookup: FocusLookup<Field> = .unknown
    let scene = Scene { _ in lookup }
    let focus = anchor(scene)
    focus.arm(state(composer))
    XCTAssertThrowsError(try focus.confirmBeforeFirstKey()) { XCTAssertTrue(($0 as? EngineError)?.message.contains("still moving") == true) }
    XCTAssertEqual(scene.reads, 3)
    lookup = .element(composer)
    XCTAssertNoThrow(try focus.confirmBeforeFirstKey())
    lookup = .element(palette)
    XCTAssertThrowsError(try anchor(scene).armed(composer).confirmBeforeFirstKey())
  }

  func testOnlyInputThatReachedTheAppCountsAndNeutralKeepsAPendingMove() {
    XCTAssertTrue(inputReachedApp(["startedAt": 1]))
    XCTAssertFalse(inputReachedApp(["startedAt": NSNull()]))
    XCTAssertFalse(inputReachedApp(nil))
    let inputs = RecentInputs()
    inputs.record(pid: 3, intent: .mayMove, at: 100)
    inputs.record(pid: 3, intent: .neutral, at: 150)
    if case .mayMove? = inputs.last(pid: 3)?.intent {} else { XCTFail("a neutral input erased the pending move") }
    XCTAssertEqual(inputs.last(pid: 3)?.at, 100)
  }

  /// The anchor rides the intervention guard's in-flight check, detection on or off.
  func testTheGuardRunsTheAnchorWithDetectionOff() {
    var ran = 0
    let guarding = InterventionGuard.off(app: "X").alsoChecking { ran += 1 }
    XCTAssertNoThrow(try guarding.checkInFlight())
    XCTAssertEqual(ran, 1)
  }

  /// keyText reports what was entered when the anchor stops it, as the guard's stops do.
  func testKeyTextStoppedByTheAnchorReportsWhatWasEntered() {
    var focused = composer
    let scene = Scene { _ in .element(focused) }
    var posted = 0
    let focus = anchor(scene, posted: { posted > 0 })
    focus.arm(state(composer))
    var meta = InputMeta(ExecutionContext(connection: ConnectionState(id: 1, fd: -1), receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
    let units = (0..<6).map { _ in TypedUnit(press: KeyPress(keyCode: 0, modifiers: []), text: [0x61], consumed: 1) }
    XCTAssertThrowsError(try keyText(units, concealed: false, checkSource: { _, _ in }, checkIntervention: {
      if posted == 12 { focused = palette }  // after three units
      scene.t += focusAnchorSampleMs
      try focus.check()
    }, post: { _ in posted += 1; return true }, pause: {}, meta: &meta))
    XCTAssertEqual(meta.entered, 3)
  }
}

final class SubmitAnchorTests: XCTestCase {
  func testASubmittingKeyNeedsTheTypedFieldsFocus() throws {
    var lookup: FocusLookup<Field> = .element(composer)
    let scene = Scene { _ in lookup }
    let returnKey = try parseKeySequence("Return")
    XCTAssertNil(submitAnchorRefusal(returnKey, anchor: state(composer), reads: scene.focusReads, app: "MAWS"))
    lookup = .element(remounted)
    XCTAssertNil(submitAnchorRefusal(returnKey, anchor: state(composer), reads: scene.focusReads, app: "MAWS"))
    lookup = .element(palette)
    let refused = try XCTUnwrap(submitAnchorRefusal(returnKey, anchor: state(composer), reads: scene.focusReads, app: "MAWS"))
    XCTAssertEqual(refused.0.interruption?.phase, .beforeAction)
    XCTAssertEqual(refused.1, FocusStop(stage: .submit, role: "AXTextField"))
    XCTAssertNil(submitAnchorRefusal(try parseKeySequence("a"), anchor: state(composer), reads: scene.focusReads, app: "MAWS"),
                 "a key that does not submit needs nothing")
    XCTAssertNil(submitAnchorRefusal(returnKey, anchor: nil, reads: scene.focusReads, app: "MAWS"), "no type_text within the window")
  }

  func testAnUnreadFocusIsReadAgainThenRefused() throws {
    var answers: [FocusLookup<Field>] = [.unknown, .element(composer)]
    let scene = Scene { _ in answers.isEmpty ? .unknown : answers.removeFirst() }
    let returnKey = try parseKeySequence("Return")
    XCTAssertNil(submitAnchorRefusal(returnKey, anchor: state(composer), reads: scene.focusReads, app: "MAWS"))
    answers = []
    XCTAssertNotNil(submitAnchorRefusal(returnKey, anchor: state(composer), reads: scene.focusReads, app: "MAWS"))
  }

  func testTheAnchorsKeepOnlyTheWindow() {
    let anchors = TypedFocusAnchors<Field>()
    anchors.record(connection: 1, pid: 9, state(composer), at: 1_000)
    XCTAssertNotNil(anchors.recent(connection: 1, pid: 9, at: 1_000 + submitAnchorWindowMs))
    XCTAssertNil(anchors.recent(connection: 1, pid: 9, at: 1_001 + submitAnchorWindowMs))
    XCTAssertNil(anchors.recent(connection: 1, pid: 8, at: 1_000))
    // Per connection: another client's typing or observation neither replaces nor clears this one's.
    anchors.record(connection: 2, pid: 9, state(palette), at: 1_000)
    anchors.clear(connection: 2, pid: 9)
    XCTAssertEqual(anchors.recent(connection: 1, pid: 9, at: 1_000)?.role, "AXTextArea")
    XCTAssertNil(anchors.recent(connection: 2, pid: 9, at: 1_000))
  }

  /// The engine has an app in hand only from its activation until its guard (route 3) or restore (route 4) ends: a
  /// transition after that is the person's, however soon (the high review's item 1).
  func testEngineActivationsLastOnlyWhileTheEngineHasTheAppInHand() {
    let activations = EngineActivations()
    activations.begin([5, 6])
    XCTAssertTrue(activations.activated([5]))
    activations.begin([5])
    activations.end([5, 6])
    XCTAssertTrue(activations.activated([5]), "another holder still has it")
    XCTAssertFalse(activations.activated([6]))
    activations.end([5])
    XCTAssertFalse(activations.activated([5]), "no grace after the guard or the restore")
  }

  /// A method that answered clears its connection's anchor only when it is an observation or a non-key input.
  func testOnlyAnObservationOrANonKeyInputClearsTheAnchor() {
    for method in ["get_app_state", "click", "set_value", "select_text", "scroll", "drag", "perform_secondary_action"] {
      XCTAssertTrue(typedAnchorCleared(by: method), method)
    }
    for method in ["type_text", "press_key", "paste", "list_apps", "resolve_app"] { XCTAssertFalse(typedAnchorCleared(by: method), method) }
  }

  /// Where the app names no focused element (a background Electron window after the paste route), the read-back's
  /// lookup verifies the recorded field; a recorded field it cannot find is refused.
  func testTheReadbackLookupVerifiesAFieldTheAppDoesNotName() throws {
    let scene = Scene { _ in .none }
    let returnKey = try parseKeySequence("Return")
    scene.field = composer
    XCTAssertNil(submitAnchorRefusal(returnKey, anchor: state(composer), reads: scene.focusReads, app: "MAWS"))
    scene.field = palette
    XCTAssertNotNil(submitAnchorRefusal(returnKey, anchor: state(composer), reads: scene.focusReads, app: "MAWS"))
    scene.field = nil
    XCTAssertNotNil(submitAnchorRefusal(returnKey, anchor: state(composer), reads: scene.focusReads, app: "MAWS"))
  }
}

private extension FocusAnchor where Element == Field {
  func armed(_ field: Field) -> Self {
    arm(.focused(field, role: field.role, frame: field.frame))
    return self
  }
}
