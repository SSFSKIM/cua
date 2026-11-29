import XCTest
@testable import Engine

// #616 (rulings 1291, 1297): a keyed type_text stopped by an input-source change runs the ordinary read-back against the
// prefix that was posted: confirmed, exact at the posted count; otherwise the range from the last checkpoint that read
// back (0 before any) to the larger of what was posted and what the field's reading can stand for. The
// stop comes between a post and the count: the text is 67 keyed characters, a Unicode run of three that one key down
// carries, and the rest keyed, 1079 in all; the source switches as the run's key down is posted, and the check before
// its key up sees it, so the run may be in the field though its key up was never sent (the hosted run's 67 against 70).
final class InputSourceStopTests: XCTestCase {
  private func meta() -> InputMeta {
    InputMeta(ExecutionContext(connection: ConnectionState(id: 1, fd: -1), receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
  }

  private func units(_ text: String) -> [TypedUnit] {
    typedUnits(text, press: { unit in unit < 0x80 && unit != 0x0D ? KeyPress(keyCode: CGKeyCode(unit), modifiers: []) : nil })
  }

  private let run = "日本語"
  private lazy var text = String(repeating: "a", count: 67) + run + String(repeating: "b", count: 1079 - 70)
  private let range0to70 = "The input source changed after between 0 and 70 of 1079 characters were entered; read the field before continuing."

  /// Types `text` into `app` through keyTextReadBack, the source switching once the key down carrying `switchAt` is
  /// posted (`onSwitch` runs then), or, with `switchBefore`, at the first check once that many units went out whole
  /// (before the next unit's first event). A posted text equal to `withheld` is not delivered: the test delivers it.
  private func type(_ text: String, into app: FakeApp, concealed: Bool = false, switchAt: String? = nil, switchBefore: Int? = nil,
                    withheld: String? = nil, onSwitch: @escaping () -> Void = {}) -> (EngineError?, InputMeta) {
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
                              if typed != withheld.map({ Array($0.utf16) }) { app.focused?.deliver(typed) }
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

  private func record(_ meta: InputMeta) -> [String: Any] { meta.wire["typeReadback"] as? [String: Any] ?? [:] }

  /// The run delivered at `ms` on the fake app's clock (never, when nil), checked at every classification read.
  private func deliverRun(_ field: FakeField, _ app: FakeApp, at ms: Double?) {
    var done = false
    field.onClassify = { field, _ in
      guard let ms, !done, app.clock >= ms else { return }
      done = true
      field.deliver(Array(self.run.utf16))
    }
  }

  // MARK: Exact

  func testASwitchBetweenAPostAndTheCountReportsTheFieldsCount() throws {
    let field = field()
    field.lagReads = 3  // the field takes the run late: its first reads still show 67
    let (error, meta) = type(text, into: FakeApp(field), switchAt: run)
    let stopped = try XCTUnwrap(error)
    XCTAssertEqual(stopped.errorName, "inputSourceChanged")
    XCTAssertEqual(stopped.message, "The input source changed after 70 of 1079 characters were entered, as the field reads back; type the rest from there.")
    XCTAssertEqual(meta.wire["entered"] as? Int, 70, "what the field shows, not the 67 units whose every event went out")
    XCTAssertNil(meta.wire["enteredRange"])
    XCTAssertNil(record(meta)["readbackAbovePosted"])
    XCTAssertFalse(meta.beforeInput)
  }

  /// Late delivery: 67 for 250 ms while 70 were posted, then the run lands; the read-back confirms exactly 70.
  func testALateDeliveryAnswersTheWholeCount() throws {
    let field = field()
    let app = FakeApp(field)
    deliverRun(field, app, at: 250)
    let (error, meta) = type(text, into: app, switchAt: run, withheld: run)
    XCTAssertEqual(try XCTUnwrap(error).message, "The input source changed after 70 of 1079 characters were entered, as the field reads back; type the rest from there.")
    XCTAssertEqual(meta.wire["entered"] as? Int, 70)
    XCTAssertGreaterThanOrEqual(app.clock, 250, "the read-back polled until it landed")
  }

  /// No delivery: 67 for the whole budget, the read-back unconfirmed, is the range from the last checkpoint (none: 0)
  /// to what was posted, with no place to resume from.
  func testNoDeliveryAnswersTheRangeAfterTheBudget() throws {
    let field = field()
    let app = FakeApp(field)
    deliverRun(field, app, at: nil)
    let (error, meta) = type(text, into: app, switchAt: run, withheld: run)
    let message = try XCTUnwrap(error).message
    XCTAssertEqual(message, range0to70)
    XCTAssertFalse(message.contains("type the rest"), "no resume offset without an exact count")
    XCTAssertNil(meta.wire["entered"])
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 70])
    XCTAssertGreaterThanOrEqual(app.clock, typeReadbackBudgetMs, "polled to the budget's end")
  }

  /// Keys posted before the check that saw the switch can still land after it: a reading below what was posted holds
  /// no count until the rest lands.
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

  /// Over-delivery (ruling 1297, 3 and 4): 67 posted, 70 in the field. No read-back confirms 67, and the range's high
  /// end never understates what the field shows.
  func testOverDeliveryRaisesTheHighEndAndIsMarked() throws {
    let field = field()
    let (error, meta) = type(text, into: FakeApp(field), switchBefore: 67, onSwitch: { field.value = String(repeating: "a", count: 70) })
    XCTAssertEqual(try XCTUnwrap(error).message, range0to70)
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 70])
    XCTAssertEqual(record(meta)["readbackAbovePosted"] as? Bool, true)

    let more = self.field()
    more.transform = { [run] typed in typed == run ? run + "bb" : typed }  // 70 posted, 72 in the field
    let (moreError, moreMeta) = type(text, into: FakeApp(more), switchAt: run)
    XCTAssertEqual(try XCTUnwrap(moreError).message,
                   "The input source changed after between 0 and 72 of 1079 characters were entered; read the field before continuing.")
    XCTAssertEqual(record(moreMeta)["readbackAbovePosted"] as? Bool, true)
  }

  /// A confirmed stop is no over-delivery: a plain field confirms by its value, its caret mattering only when the value
  /// is the snapshot's own, so one whose caret did not move still confirms, unmarked.
  func testAConfirmedStopIsNotMarked() throws {
    let field = field()
    field.moveCaret = false
    let (error, meta) = type("abcdef", into: FakeApp(field), switchBefore: 3)
    XCTAssertEqual(try XCTUnwrap(error).message, "The input source changed after 3 of 6 characters were entered, as the field reads back; type the rest from there.")
    XCTAssertNil(record(meta)["readbackAbovePosted"])
  }

  // MARK: Where the caret tells

  /// Safari's contenteditable reads an ending Return with its empty last line's placeholder: "x\n\ny" stopped after its
  /// first Return reads "x\n\n" with the caret at 2, one Return, not two.
  func testAnEndingReturnsPlaceholderLineIsNoSecondReturn() throws {
    let field = field()
    field.lineAtEndAfterReturn = "\n"
    let (error, meta) = type("x\n\ny", into: FakeApp(field), switchAt: "\r")
    XCTAssertEqual(field.value, "x\n\n")
    XCTAssertEqual(try XCTUnwrap(error).message, "The input source changed after 2 of 4 characters were entered, as the field reads back; type the rest from there.")
    XCTAssertEqual(meta.wire["entered"] as? Int, 2)
    XCTAssertNil(record(meta)["readbackAbovePosted"])
  }

  /// "x\n" typed whole and stopped at the final source check reads "x\n\n", the caret at 2: the whole text.
  func testAWholeTextEndingInAReturnWithItsPlaceholderLineIsExact() throws {
    let field = field()
    field.lineAtEndAfterReturn = "\n"
    let (error, meta) = type("x\n", into: FakeApp(field), switchAt: "\r")
    XCTAssertEqual(try XCTUnwrap(error).message, "The input source changed after 2 of 2 characters were entered, as the field reads back.")
    XCTAssertEqual(meta.wire["entered"] as? Int, 2)
  }

  /// Two Returns typed read the same value with the caret after both.
  func testTwoReturnsWithTheCaretAfterBothAreTwo() throws {
    let field = field()
    var returns = 0
    let (error, meta) = type("x\n\ny", into: FakeApp(field), switchBefore: 3, onSwitch: { returns = field.value?.filter { $0 == "\n" }.count ?? 0 })
    XCTAssertEqual(returns, 2)
    XCTAssertEqual(try XCTUnwrap(error).message, "The input source changed after 3 of 4 characters were entered, as the field reads back; type the rest from there.")
    XCTAssertEqual(meta.wire["entered"] as? Int, 3)
  }

  /// A value that is the snapshot's own counts only with the caret past the insertion, and then a value read after it.
  func testAFieldReadingItsOwnSnapshotNeedsTheCaretThenAFreshRead() throws {
    let ignored = FakeField(value: "abc", range: NSRange(location: 0, length: 3))
    ignored.ignoresInput = true  // nothing entered: the selection still reads abc
    let (refused, refusedMeta) = type("abcdef", into: FakeApp(ignored), switchAt: "c")
    XCTAssertEqual(try XCTUnwrap(refused).message,
                   "The input source changed after between 0 and 3 of 6 characters were entered; read the field before continuing.")
    XCTAssertEqual(refusedMeta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 3])

    // Typed over its own text: the caret moved past it, and the value read after that caret read is still abc.
    let typed = FakeField(value: "abc", range: NSRange(location: 0, length: 3))
    let app = FakeApp(typed)
    let (error, meta) = type("abcdef", into: app, switchAt: "c")
    XCTAssertEqual(try XCTUnwrap(error).message, "The input source changed after 3 of 6 characters were entered, as the field reads back; type the rest from there.")
    XCTAssertEqual(meta.wire["entered"] as? Int, 3)
    let tail = typed.calls.split(separator: "range", omittingEmptySubsequences: false).last ?? []
    XCTAssertTrue(tail.contains("value"), "a value read after the last caret read")
  }

  // MARK: Inside a Unicode-string event

  /// A field holding two of the run's three characters past what was posted stands for 69 of the request's units: the
  /// run maps one for one, so the high end is 69, not the 67 before the run nor the 70 after it.
  func testAReadingEndingInsideAUnicodeRunMapsToTheRequestsUnits() throws {
    let field = field()
    let (error, meta) = type(text, into: FakeApp(field), switchBefore: 67, onSwitch: { field.value = String(repeating: "a", count: 67) + "日本" })
    XCTAssertEqual(try XCTUnwrap(error).message,
                   "The input source changed after between 0 and 69 of 1079 characters were entered; read the field before continuing.")
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 69])
    XCTAssertEqual(record(meta)["readbackAbovePosted"] as? Bool, true)
  }

  /// Short of what was posted inside the run: the high end is what was posted.
  func testAReadingShortInsideAUnicodeRunKeepsThePostedHighEnd() throws {
    let field = field()
    field.transform = { [run] typed in typed == run ? String(run.prefix(2)) : typed }
    let (error, meta) = type(text, into: FakeApp(field), switchAt: run)
    XCTAssertEqual(try XCTUnwrap(error).message, range0to70)
    XCTAssertNil(record(meta)["readbackAbovePosted"])
  }

  // MARK: The range

  /// A Tab the field ignored, posted and unconfirmed: never an exact count past it, the range from the checkpoint before
  /// it to the Tab.
  func testAnIgnoredTabIsNeverCountedExactly() throws {
    let field = field("AXTextField")
    field.transform = { $0 == "\t" ? "" : $0 }
    let (error, meta) = type("ab\tcd", into: FakeApp(field), switchAt: "\t")
    XCTAssertEqual(try XCTUnwrap(error).message,
                   "The input source changed after between 2 and 3 of 5 characters were entered; read the field before continuing.")
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 2, "high": 3])
    XCTAssertEqual(record(meta)["checkpoints"] as? Int, 1)
  }

  /// The low end is the last checkpoint that read back, whatever the field reads after the stop.
  func testTheLowEndIsTheLastCheckpointWhenNothingElseReadsBack() throws {
    let field = field("AXTextField")  // a Tab leaves it: the text before it is read back first
    let (error, meta) = type("ab\tcd", into: FakeApp(field), switchAt: "c", onSwitch: { field.failingAfterTyping["value"] = .max })
    XCTAssertEqual(try XCTUnwrap(error).message,
                   "The input source changed after between 2 and 4 of 5 characters were entered; read the field before continuing.")
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 2, "high": 4])
  }

  func testAFailedReadStatesTheRangeFromZero() throws {
    let field = field()
    field.failingAfterTyping["value"] = .max
    let (error, meta) = type(text, into: FakeApp(field), switchAt: run)
    let stopped = try XCTUnwrap(error)
    XCTAssertEqual(stopped.errorName, "inputSourceChanged")
    XCTAssertEqual(stopped.message, "The input source changed after between 0 and 70 of 1079 characters were entered; read the field before continuing.")
    XCTAssertNil(meta.wire["entered"], "no single number cua cannot stand behind")
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 70])
  }

  func testAFieldThatChangedKeepsNoReading() throws {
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
      XCTAssertEqual(error?.message, "The input source changed after between 0 and 70 of 1079 characters were entered; read the field before continuing.", label)
      XCTAssertNil(meta.wire["entered"], label)
      XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 70], label)
    }
  }

  /// At a unit boundary, nothing read back: still the range, never the posted count as if it were the field's.
  func testAStopAtAUnitBoundaryWithNoReadBackIsARange() throws {
    let field = field()
    field.failingAfterTyping["value"] = .max
    let (error, meta) = type("abcdef", into: FakeApp(field), switchBefore: 3)
    XCTAssertEqual(try XCTUnwrap(error).message,
                   "The input source changed after between 0 and 3 of 6 characters were entered; read the field before continuing.")
    XCTAssertNil(meta.wire["entered"])
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 3])
  }

  /// Exact 0 only for a stop before any text could go out.
  func testAStopBeforeTheFirstKeyEnteredNothing() throws {
    let field = field()
    let (error, meta) = type("abcdef", into: FakeApp(field), switchBefore: 0)
    XCTAssertEqual(try XCTUnwrap(error).message, "The input source changed after 0 of 6 characters were entered.")
    XCTAssertEqual(meta.wire["entered"] as? Int, 0)
    XCTAssertTrue(meta.beforeInput)
    XCTAssertEqual(field.count("value"), 1, "the snapshot's read alone: nothing to read back")
  }

  /// keyText alone, with no read-back to ask: from 0 to what was posted.
  func testKeyTextWithoutAReadBackStatesTheRange() throws {
    var meta = meta()
    var downs = 0
    XCTAssertThrowsError(try keyText(units(text), concealed: false, checkSource: { _, _ in if downs == 68 { throw InputSourceChange() } },
                                     checkIntervention: {}, post: { if $0.kind == .down { downs += 1 }; return true }, pause: {}, meta: &meta)) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, "inputSourceChanged")
      XCTAssertEqual((error as? EngineError)?.message,
                     "The input source changed after between 0 and 70 of 1079 characters were entered; read the field before continuing.")
    }
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 70])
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

  /// The length path of the same read-back: late delivery is exact, none is the range.
  func testAPasswordFieldsLengthPollTakesTheSameRule() throws {
    let late = field("AXSecureTextField")
    let lateApp = FakeApp(late)
    deliverRun(late, lateApp, at: 250)
    let (lateError, lateMeta) = type(text, into: lateApp, switchAt: run, withheld: run)
    XCTAssertEqual(try XCTUnwrap(lateError).message, "The input source changed after 70 of 1079 characters were entered, as the field reads back; type the rest from there.")
    XCTAssertEqual(lateMeta.wire["entered"] as? Int, 70)

    let none = field("AXSecureTextField")
    let noneApp = FakeApp(none)
    deliverRun(none, noneApp, at: nil)
    let (noneError, noneMeta) = type(text, into: noneApp, switchAt: run, withheld: run)
    XCTAssertEqual(try XCTUnwrap(noneError).message, range0to70)
    XCTAssertEqual(noneMeta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 70])
    XCTAssertEqual(late.count("value") + none.count("value"), 0)
  }

  func testAPasswordFieldWhoseLengthCannotBeReadStatesTheRange() throws {
    let field = field("AXSecureTextField")
    let (error, meta) = type(text, into: FakeApp(field), switchAt: run, onSwitch: { field.batchFails = true })
    XCTAssertEqual(try XCTUnwrap(error).message,
                   "The input source changed after between 0 and 70 of 1079 characters were entered; read the field before continuing.")
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 70])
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
