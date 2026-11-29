import XCTest
@testable import Engine

// #616 (ruling 1291): a keyed type_text stopped by an input-source change reports what the field shows, read back,
// wherever a read-back is possible, and otherwise the range between the units whose every event went out and the units
// whose key down went out. The stop comes between a post and the count: the text is 67 keyed characters, a Unicode run
// of three that one key down carries, and the rest keyed, 1079 in all; the source switches as the run's key down is
// posted, and the check before its key up sees it, so the run is in the field but not among the units whose every
// event went out (the hosted run's 67 against 70).
final class InputSourceStopTests: XCTestCase {
  private func meta() -> InputMeta {
    InputMeta(ExecutionContext(connection: ConnectionState(id: 1, fd: -1), receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
  }

  private func units(_ text: String) -> [TypedUnit] {
    typedUnits(text, press: { unit in unit < 0x80 && unit != 0x0D ? KeyPress(keyCode: CGKeyCode(unit), modifiers: []) : nil })
  }

  private let run = "日本語"
  private lazy var text = String(repeating: "a", count: 67) + run + String(repeating: "b", count: 1079 - 70)

  /// Types `text` into `app` through keyTextReadBack, the source switching once the key down carrying `switchAt` is
  /// posted (`onSwitch` runs then), or, with `switchBefore`, at the first check once that many units went out whole
  /// (before the next unit's first event).
  private func type(_ text: String, into app: FakeApp, concealed: Bool = false, switchAt: String? = nil, switchBefore: Int? = nil,
                    onSwitch: @escaping () -> Void = {}) -> (EngineError?, InputMeta) {
    var meta = meta()
    var switched = false
    do {
      try keyTextReadBack(units(text), concealed: concealed, reads: app.reads,
                          checkSource: { entered, _ in
                            if let switchBefore, entered == switchBefore, !switched { switched = true; onSwitch() }
                            if switched { throw InputSourceChange() }
                          },
                          checkIntervention: {},
                          post: { event in
                            if event.kind == .down, let typed = event.text {
                              app.focused?.deliver(typed)
                              if let switchAt, typed == Array(switchAt.utf16) { switched = true; onSwitch() }
                            }
                            return true
                          }, pause: {}, meta: &meta)
      return (nil, meta)
    } catch {
      return (error as? EngineError, meta)
    }
  }

  private func field(_ role: String = "AXTextArea") -> FakeField {
    let field = FakeField(value: "", range: NSRange(location: 0, length: 0))
    field.role = role
    return field
  }

  // MARK: With a read-back

  func testASwitchBetweenAPostAndTheCountReportsTheFieldsCount() throws {
    let field = field()
    field.lagReads = 3  // the field takes the run late: its first reads still show 67
    let (error, meta) = type(text, into: FakeApp(field), switchAt: run)
    let stopped = try XCTUnwrap(error)
    XCTAssertEqual(stopped.errorName, "inputSourceChanged")
    XCTAssertEqual(stopped.message, "The input source changed after 70 of 1079 characters were entered, as the field reads back; type the rest from there.")
    XCTAssertEqual(meta.wire["entered"] as? Int, 70, "what the field shows, not the 67 units whose every event went out")
    XCTAssertNil(meta.wire["enteredRange"])
    XCTAssertFalse(meta.beforeInput)
  }

  /// Keys posted before the check that saw the switch can still land after it: the count is the field's once it holds
  /// still, never a reading taken while it was still taking them.
  func testTheCountWaitsForTheFieldToHoldStill() throws {
    let field = field()
    let app = FakeApp(field)
    var pending: [UInt16] = []
    field.changeAfterReads = 4
    field.change = { $0.deliver(pending) }  // the last keyed units the app takes only after a few reads
    var meta = meta()
    var downs = 0
    XCTAssertThrowsError(try keyTextReadBack(units("abcdef"), concealed: false, reads: app.reads,
                                             checkSource: { _, _ in if downs == 4 { throw InputSourceChange() } }, checkIntervention: {},
                                             post: { event in
                                               if event.kind == .down, let typed = event.text {
                                                 downs += 1
                                                 if downs <= 2 { field.deliver(typed) } else { pending += typed }
                                               }
                                               return true
                                             }, pause: {}, meta: &meta)) { error in
      XCTAssertEqual((error as? EngineError)?.message,
                     "The input source changed after 4 of 6 characters were entered, as the field reads back; type the rest from there.")
    }
    XCTAssertEqual(meta.wire["entered"] as? Int, 4)
  }

  func testAStopAtAUnitBoundaryReadsBackToo() throws {
    let field = field()
    let (error, meta) = type("abcdef", into: FakeApp(field), switchBefore: 3)
    XCTAssertEqual(try XCTUnwrap(error).message, "The input source changed after 3 of 6 characters were entered, as the field reads back; type the rest from there.")
    XCTAssertEqual(meta.wire["entered"] as? Int, 3)
  }

  func testAStopAfterTheLastKeyReadsBackTheWholeText() throws {
    let field = field()
    let (error, meta) = type("abc", into: FakeApp(field), switchAt: "c")
    XCTAssertEqual(try XCTUnwrap(error).message, "The input source changed after 3 of 3 characters were entered, as the field reads back.")
    XCTAssertEqual(meta.wire["entered"] as? Int, 3)
  }

  // MARK: Without a read-back

  func testAFailedReadStatesTheRange() throws {
    let field = field()
    field.failingAfterTyping["value"] = .max
    let (error, meta) = type(text, into: FakeApp(field), switchAt: run)
    let stopped = try XCTUnwrap(error)
    XCTAssertEqual(stopped.errorName, "inputSourceChanged")
    XCTAssertEqual(stopped.message, "The input source changed after between 67 and 70 of 1079 characters were entered; the field could not be read back, so read it before continuing.")
    XCTAssertNil(meta.wire["entered"], "no single number cua cannot stand behind")
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 67, "high": 70])
  }

  func testAFieldThatChangedStatesTheRange() throws {
    let cases: [(String, (FakeApp, FakeField) -> Void)] = [
      ("another role", { _, field in field.role = "AXButton" }),
      ("turned secure", { _, field in field.subrole = .value("AXSecureTextField") }),
      ("the focus moved", { app, _ in app.focused = FakeField(value: "", range: NSRange(location: 0, length: 0)) }),
      ("text the app changed", { _, field in field.value = "zzz" }),
    ]
    for (label, change) in cases {
      let field = field()
      let app = FakeApp(field)
      let (error, meta) = type(text, into: app, switchAt: run, onSwitch: { change(app, field) })
      XCTAssertEqual(error?.message, "The input source changed after between 67 and 70 of 1079 characters were entered; the field could not be read back, so read it before continuing.", label)
      XCTAssertNil(meta.wire["entered"], label)
      XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 67, "high": 70], label)
    }
  }

  /// A field still reading its snapshot over a selection that held the text proves nothing was typed over it: without
  /// the caret past the insertion it is no read-back.
  func testAFieldReadingItsOwnSnapshotIsNoReadBack() throws {
    let field = FakeField(value: "abc", range: NSRange(location: 0, length: 3))
    field.ignoresInput = true
    let (error, meta) = type("abcdef", into: FakeApp(field), switchAt: "c")
    XCTAssertEqual(try XCTUnwrap(error).message,
                   "The input source changed after between 2 and 3 of 6 characters were entered; the field could not be read back, so read it before continuing.")
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 2, "high": 3])
  }

  func testNoUnitPartWayAndNoReadBackStatesThePostedCount() throws {
    let field = field()
    field.failingAfterTyping["value"] = .max
    let (error, meta) = type("abcdef", into: FakeApp(field), switchBefore: 3)
    XCTAssertEqual(try XCTUnwrap(error).message,
                   "The input source changed after 3 of 6 characters were entered; the field could not be read back, so read it before continuing.")
    XCTAssertEqual(meta.wire["entered"] as? Int, 3)
    XCTAssertNil(meta.wire["enteredRange"])
  }

  func testAStopBeforeTheFirstKeyEnteredNothing() throws {
    let field = field()
    let (error, meta) = type("abcdef", into: FakeApp(field), switchBefore: 0)
    XCTAssertEqual(try XCTUnwrap(error).message, "The input source changed after 0 of 6 characters were entered.")
    XCTAssertEqual(meta.wire["entered"] as? Int, 0)
    XCTAssertTrue(meta.beforeInput)
    XCTAssertEqual(field.count("value"), 1, "the snapshot's read alone: nothing to read back")
  }

  /// keyText alone, with no read-back to ask: the range from what was posted.
  func testKeyTextWithoutAReadBackStatesTheRange() throws {
    var meta = meta()
    var downs = 0
    XCTAssertThrowsError(try keyText(units(text), concealed: false, checkSource: { _, _ in if downs == 68 { throw InputSourceChange() } },
                                     checkIntervention: {}, post: { if $0.kind == .down { downs += 1 }; return true }, pause: {}, meta: &meta)) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, "inputSourceChanged")
      XCTAssertEqual((error as? EngineError)?.message,
                     "The input source changed after between 67 and 70 of 1079 characters were entered; the field could not be read back, so read it before continuing.")
    }
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 67, "high": 70])
  }

  // MARK: A password field

  func testAPasswordFieldIsCountedByItsLengthNeverItsValue() throws {
    let field = field("AXSecureTextField")
    field.lagReads = 2
    let (error, meta) = type(text, into: FakeApp(field), switchAt: run)
    XCTAssertEqual(try XCTUnwrap(error).message, "The input source changed after 70 of 1079 characters were entered, as the field reads back; type the rest from there.")
    XCTAssertEqual(meta.wire["entered"] as? Int, 70)
    XCTAssertEqual(field.count("value"), 0, "a password field's value is never read")
  }

  func testAPasswordFieldWhoseLengthCannotBeReadStatesTheRange() throws {
    let field = field("AXSecureTextField")
    let (error, meta) = type(text, into: FakeApp(field), switchAt: run, onSwitch: { field.batchFails = true })
    XCTAssertEqual(try XCTUnwrap(error).message,
                   "The input source changed after between 67 and 70 of 1079 characters were entered; the field could not be read back, so read it before continuing.")
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 67, "high": 70])
    XCTAssertEqual(field.count("value"), 0)
  }

  // MARK: A concealed request

  /// A secret's length is never told: no count, no range, no read-back after the stop, and (ruling 1247, d) no advice
  /// to observe the app once any of it may have gone in.
  func testAConcealedRequestTellsNoCountAndAdvisesNoObservation() throws {
    for role in ["AXTextArea", "AXSecureTextField"] {
      let field = field(role)
      var readsAtStop = 0
      let (error, meta) = type(text, into: FakeApp(field), concealed: true, switchAt: run, onSwitch: { readsAtStop = field.calls.count })
      let stopped = try XCTUnwrap(error, role)
      XCTAssertEqual(stopped.errorName, "inputSourceChanged", role)
      XCTAssertEqual(stopped.message, "The input source changed while the text was typed, so some or all of it may have been entered. " + readbackConcealedRemedy, role)
      XCTAssertNil(meta.wire["entered"], role)
      XCTAssertNil(meta.wire["enteredRange"], role)
      XCTAssertEqual(field.calls.count, readsAtStop, "\(role): nothing read after the stop")
      XCTAssertEqual(field.count("value"), role == "AXTextArea" ? 1 : 0, role)
    }
    let field = field()
    let (error, meta) = type("abc", into: FakeApp(field), concealed: true, switchBefore: 0)
    XCTAssertEqual(error?.message, "The input source changed before the text was typed; nothing was entered.")
    XCTAssertTrue(meta.beforeInput)
    XCTAssertNil(meta.wire["entered"])
  }
}
