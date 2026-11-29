import XCTest
@testable import Engine

// #616 (rulings 1291, 1299): a keyed type_text stopped by an input-source change after any key down went out states no
// number: keys posted before the check that saw the switch can land after it, a unit whose key down went out may be in
// the field without its key up, and no read-back of the field can be relied on to tell how far it got. So the stop
// reads nothing, says how much was entered is not confirmed, and carries meta enteredRange {0, the whole text} with no
// entered. Only a stop before any key down went out says 0. The hosted case: 67 keyed characters, a Unicode run of
// three that one key down carries, and the rest keyed, 1079 in all; the source switches as the run's key down is
// posted and the check before its key up sees it (the hosted run answered 67 with 70 in the field).
final class InputSourceStopTests: XCTestCase {
  private func meta() -> InputMeta {
    InputMeta(ExecutionContext(connection: ConnectionState(id: 1, fd: -1), receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
  }

  private func units(_ text: String) -> [TypedUnit] {
    typedUnits(text, press: { unit in unit < 0x80 && unit != 0x0D ? KeyPress(keyCode: CGKeyCode(unit), modifiers: []) : nil })
  }

  private let run = "日本語"
  private lazy var text = String(repeating: "a", count: 67) + run + String(repeating: "b", count: 1079 - 70)
  private let unconfirmed = "The input source changed part-way, so cua could not confirm how much was entered; read the field before continuing."

  /// Types `text` into `field` through keyTextReadBack, the source switching once the key down carrying `switchAt` is
  /// posted, or, with `switchBefore`, at the first check once that many units went out whole (before the next unit's
  /// first event). Answers the error, the meta, and how many reads the field took from the switch on.
  private func type(_ text: String, into field: FakeField, concealed: Bool = false, switchAt: String? = nil,
                    switchBefore: Int? = nil) -> (EngineError?, InputMeta, readsAfter: Int) {
    let app = FakeApp(field)
    var meta = meta()
    var switched = false
    var readsAtSwitch = 0
    func switching() { switched = true; readsAtSwitch = field.calls.count }
    do {
      try keyTextReadBack(units(text), concealed: concealed, reads: app.reads,
                          checkSource: { entered, _ in
                            if let switchBefore, entered == switchBefore, !switched { switching() }
                            if switched { throw InputSourceChange() }
                          },
                          checkIntervention: {},
                          post: { event in
                            if event.kind == .down, let typed = event.text {
                              field.deliver(typed)
                              if let switchAt, typed == Array(switchAt.utf16) { switching() }
                            }
                            return true
                          }, pause: {}, meta: &meta)
      return (nil, meta, 0)
    } catch {
      return (error as? EngineError, meta, field.calls.count - readsAtSwitch)
    }
  }

  private func field(_ role: String = "AXTextArea") -> FakeField {
    let field = FakeField(value: "", range: NSRange(location: 0, length: 0))
    field.role = role
    return field
  }

  /// The hosted case: the field holds 70, the 67 units sent whole are no count of it, and nothing is read to find out.
  func testTheHostedStopStatesNoNumber() throws {
    let field = field()
    let (error, meta, readsAfter) = type(text, into: field, switchAt: run)
    XCTAssertEqual(field.value?.utf16.count, 70)
    let stopped = try XCTUnwrap(error)
    XCTAssertEqual(stopped.errorName, "inputSourceChanged")
    XCTAssertEqual(stopped.message, unconfirmed)
    XCTAssertNil(meta.wire["entered"], "no number: neither 67 nor 70")
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 1079])
    XCTAssertFalse(meta.beforeInput)
    XCTAssertEqual(readsAfter, 0, "the stop reads nothing")
  }

  /// Every stop after a key down states no number and reads nothing, whatever the field took: everything posted, late;
  /// a key never taken; more than was posted; a prefix ending in a Return (Safari's placeholder line) or in a Tab; the
  /// whole text; a unit boundary.
  func testEveryStopAfterAKeyDownStatesNoNumber() throws {
    let run = self.run
    let cases: [(String, String, (FakeField) -> Void, String?, Int?, Int)] = [
      ("everything posted, late", text, { $0.lagReads = 3 }, run, nil, 1079),
      ("the run never taken", text, { f in f.transform = { $0 == run ? "" : $0 } }, run, nil, 1079),
      ("more than was posted", text, { f in f.transform = { $0 == run ? run + "bb" : $0 } }, run, nil, 1079),
      ("a prefix ending in a Return, its placeholder line", "x\n\ny", { $0.lineAtEndAfterReturn = "\n" }, "\r", nil, 4),
      ("a prefix ending in a Tab the field ignored", "ab\tcd", { f in f.role = "AXTextField"; f.transform = { $0 == "\t" ? "" : $0 } }, "\t", nil, 5),
      ("the whole text, stopped at the final check", "abc", { _ in }, "c", nil, 3),
      ("a unit boundary", "abcdef", { _ in }, nil, 3, 6),
    ]
    for (label, typed, prepare, at, before, total) in cases {
      let field = field()
      prepare(field)
      let (error, meta, readsAfter) = type(typed, into: field, switchAt: at, switchBefore: before)
      XCTAssertEqual(error?.message, unconfirmed, label)
      XCTAssertNil(meta.wire["entered"], label)
      XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": total], label)
      XCTAssertFalse(meta.beforeInput, label)
      XCTAssertEqual(readsAfter, 0, "\(label): the stop reads nothing")
    }
  }

  /// A password field likewise, its value never read.
  func testAPasswordFieldStatesNoNumber() throws {
    let field = field("AXSecureTextField")
    let (error, meta, readsAfter) = type(text, into: field, switchAt: run)
    XCTAssertEqual(try XCTUnwrap(error).message, unconfirmed)
    XCTAssertNil(meta.wire["entered"])
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 1079])
    XCTAssertEqual(readsAfter, 0)
    XCTAssertEqual(field.count("value"), 0)
  }

  /// Only a stop before any key down went out says 0: before the first event (beforeInput), or after a first unit's
  /// flags event alone.
  func testAStopBeforeAnyKeyDownSaysZero() throws {
    let field = field()
    let (error, meta, readsAfter) = type("abcdef", into: field, switchBefore: 0)
    XCTAssertEqual(try XCTUnwrap(error).message, "The input source changed after 0 of 6 characters were entered.")
    XCTAssertEqual(meta.wire["entered"] as? Int, 0)
    XCTAssertNil(meta.wire["enteredRange"])
    XCTAssertTrue(meta.beforeInput)
    XCTAssertEqual(readsAfter, 0)

    var flagsOnly = self.meta()
    var events = 0
    XCTAssertThrowsError(try keyText(units("abc"), concealed: false, checkSource: { _, _ in if events == 1 { throw InputSourceChange() } },
                                     checkIntervention: {}, post: { _ in events += 1; return true }, pause: {}, meta: &flagsOnly)) { error in
      XCTAssertEqual((error as? EngineError)?.message, "The input source changed after 0 of 3 characters were entered.")
    }
    XCTAssertEqual(flagsOnly.wire["entered"] as? Int, 0, "a flags event carries no text")
    XCTAssertFalse(flagsOnly.beforeInput, "but an event went out")
  }

  /// keyText alone, a key down out: no number.
  func testKeyTextAloneStatesNoNumber() throws {
    var meta = meta()
    var downs = 0
    XCTAssertThrowsError(try keyText(units(text), concealed: false, checkSource: { _, _ in if downs == 68 { throw InputSourceChange() } },
                                     checkIntervention: {}, post: { if $0.kind == .down { downs += 1 }; return true }, pause: {}, meta: &meta)) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, "inputSourceChanged")
      XCTAssertEqual((error as? EngineError)?.message, self.unconfirmed)
    }
    XCTAssertNil(meta.wire["entered"])
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 1079])
  }

  /// A secret's length is never told: no count, no range, and (ruling 1247, d) no advice to observe the app once any of
  /// it may have gone in.
  func testAConcealedRequestTellsNoCountAndAdvisesNoObservation() throws {
    for role in ["AXTextArea", "AXSecureTextField"] {
      let field = field(role)
      let (error, meta, readsAfter) = type(text, into: field, concealed: true, switchAt: run)
      let stopped = try XCTUnwrap(error, role)
      XCTAssertEqual(stopped.errorName, "inputSourceChanged", role)
      XCTAssertEqual(stopped.message, "The input source changed while the text was typed, so some or all of it may have been entered. " + readbackConcealedRemedy, role)
      XCTAssertNil(meta.wire["entered"], role)
      XCTAssertNil(meta.wire["enteredRange"], role)
      XCTAssertEqual(readsAfter, 0, role)
    }
    let (error, meta, _) = type("abc", into: field(), concealed: true, switchBefore: 0)
    XCTAssertEqual(error?.message, "The input source changed before the text was typed; nothing was entered.")
    XCTAssertTrue(meta.beforeInput)
    XCTAssertNil(meta.wire["entered"])
  }
}
