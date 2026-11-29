import XCTest
@testable import Engine

// #616 (rulings 1291, 1297, 1299): a keyed type_text stopped by an input-source change runs the ordinary read-back
// against the prefix that was posted: confirmed, and the prefix holding no key that can leave the field and not ending
// in a Return, exact at the posted count with a place to resume from; anything else carries no number, meta {0, the
// whole text}. The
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
  private let unconfirmed = "The input source changed part-way, so cua could not confirm how much was entered; read the field before continuing."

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

  /// No delivery: 67 for the whole budget, the read-back unconfirmed: no count, no place to resume from, and no
  /// "at least 0".
  func testNoDeliveryAnswersTheRangeAfterTheBudget() throws {
    let field = field()
    let app = FakeApp(field)
    deliverRun(field, app, at: nil)
    let (error, meta) = type(text, into: app, switchAt: run, withheld: run)
    let message = try XCTUnwrap(error).message
    XCTAssertEqual(message, unconfirmed)
    XCTAssertFalse(message.contains("type the rest"), "no resume offset without an exact count")
    XCTAssertNil(meta.wire["entered"])
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 1079])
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

  /// Over-delivery: 67 posted, 70 in the field. No read-back confirms 67: no number, and the read-back's own reading of
  /// more than was posted is marked.
  func testOverDeliveryRaisesTheHighEndAndIsMarked() throws {
    let field = field()
    let (error, meta) = type(text, into: FakeApp(field), switchBefore: 67, onSwitch: { field.value = String(repeating: "a", count: 70) })
    XCTAssertEqual(try XCTUnwrap(error).message, unconfirmed)
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 1079])
    XCTAssertEqual(record(meta)["readbackAbovePosted"] as? Bool, true)

    let more = self.field()
    more.transform = { [run] typed in typed == run ? run + "bb" : typed }  // 70 posted, 72 in the field
    let (moreError, moreMeta) = type(text, into: FakeApp(more), switchAt: run)
    XCTAssertEqual(try XCTUnwrap(moreError).message,
                   "The input source changed part-way, so cua could not confirm how much was entered; read the field before continuing.")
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

  // MARK: A prefix ending in a Return (ruling 1299)

  /// Safari's contenteditable reads an ending Return with its empty last line's placeholder: "x\n\ny" stopped after its
  /// first Return reads "x\n\n" with the caret at 2, which the read-back would confirm. Still no number: a prefix ending
  /// in a Return is never exact, so it is not read back at all.
  func testAPrefixEndingInAReturnThatConfirmsCarriesNoNumber() throws {
    let field = field()
    field.lineAtEndAfterReturn = "\n"
    let (error, meta) = type("x\n\ny", into: FakeApp(field), switchAt: "\r")
    XCTAssertEqual(field.value, "x\n\n")
    XCTAssertEqual(try XCTUnwrap(error).message, unconfirmed)
    XCTAssertNil(meta.wire["entered"])
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 4])
    XCTAssertEqual([field.count("value"), field.count("range")], [1, 1], "not read back: the snapshot's reads alone")
  }

  /// "x\n\ny" stopped after the second Return's key down, the field taking only the first and showing its placeholder
  /// line, "x\n\n" with the caret at 2: no number.
  func testASecondReturnThePlaceholderLineMimicsCarriesNoNumber() throws {
    let field = field()
    field.lineAtEndAfterReturn = "\n"
    let app = FakeApp(field)
    var meta = meta()
    var returns = 0
    XCTAssertThrowsError(try keyTextReadBack(units("x\n\ny"), concealed: false, reads: app.reads,
                                             checkSource: { _, _ in if returns == 2 { throw InputSourceChange() } }, checkIntervention: {},
                                             post: { event in
                                               if event.kind == .down, let typed = event.text {
                                                 if typed == [0x0D] { returns += 1 }
                                                 if returns < 2 { field.deliver(typed) }  // the second Return not taken yet
                                               }
                                               return true
                                             }, pause: {}, meta: &meta)) { error in
      XCTAssertEqual((error as? EngineError)?.message, self.unconfirmed)
    }
    XCTAssertEqual(field.value, "x\n\n")
    XCTAssertNil(meta.wire["entered"])
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 4])
  }

  /// "x\n" typed whole and stopped at the final source check, the field reading "x\n\n": no number.
  func testAWholeTextEndingInAReturnCarriesNoNumber() throws {
    let field = field()
    field.lineAtEndAfterReturn = "\n"
    let (error, meta) = type("x\n", into: FakeApp(field), switchAt: "\r")
    XCTAssertEqual(try XCTUnwrap(error).message, unconfirmed)
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 2])
  }

  /// A Return inside the prefix, text after it confirmed: exact.
  func testAReturnInsideAConfirmedPrefixIsExact() throws {
    let field = field()
    let (error, meta) = type("x\nyz", into: FakeApp(field), switchBefore: 3)
    XCTAssertEqual(try XCTUnwrap(error).message, "The input source changed after 3 of 4 characters were entered, as the field reads back; type the rest from there.")
    XCTAssertEqual(meta.wire["entered"] as? Int, 3)
  }

  /// A value that is the snapshot's own counts only with the caret past the insertion, and then a value read after it.
  func testAFieldReadingItsOwnSnapshotNeedsTheCaretThenAFreshRead() throws {
    let ignored = FakeField(value: "abc", range: NSRange(location: 0, length: 3))
    ignored.ignoresInput = true  // nothing entered: the selection still reads abc
    let (refused, refusedMeta) = type("abcdef", into: FakeApp(ignored), switchAt: "c")
    XCTAssertEqual(try XCTUnwrap(refused).message,
                   "The input source changed part-way, so cua could not confirm how much was entered; read the field before continuing.")
    XCTAssertEqual(refusedMeta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 6])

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

  /// A field holding two of the run's three characters past what was posted: no number, marked as more than was posted.
  func testAReadingEndingInsideAUnicodeRunMapsToTheRequestsUnits() throws {
    let field = field()
    let (error, meta) = type(text, into: FakeApp(field), switchBefore: 67, onSwitch: { field.value = String(repeating: "a", count: 67) + "日本" })
    XCTAssertEqual(try XCTUnwrap(error).message,
                   "The input source changed part-way, so cua could not confirm how much was entered; read the field before continuing.")
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 1079])
    XCTAssertEqual(record(meta)["readbackAbovePosted"] as? Bool, true)
  }

  /// Short of what was posted inside the run: unconfirmed, and not marked.
  func testAReadingShortInsideAUnicodeRunKeepsThePostedHighEnd() throws {
    let field = field()
    field.transform = { [run] typed in typed == run ? String(run.prefix(2)) : typed }
    let (error, meta) = type(text, into: FakeApp(field), switchAt: run)
    XCTAssertEqual(try XCTUnwrap(error).message, unconfirmed)
    XCTAssertNil(record(meta)["readbackAbovePosted"])
  }

  // MARK: A Tab

  /// A prefix ending in a Tab the field ignored, posted and unconfirmed: no number.
  func testAnIgnoredTabIsNeverCountedExactly() throws {
    let field = field("AXTextField")
    field.transform = { $0 == "\t" ? "" : $0 }
    let (error, meta) = type("ab\tcd", into: FakeApp(field), switchAt: "\t")
    XCTAssertEqual(try XCTUnwrap(error).message,
                   unconfirmed)
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 5])
    XCTAssertEqual(record(meta)["checkpoints"] as? Int, 1)
  }

  /// A Tab inside the prefix, its checkpoint read back, the reads after the stop failing: no number.
  func testACheckpointBeforeAStopIsNoNumber() throws {
    let field = field("AXTextField")  // a Tab leaves it: the text before it is read back first
    let (error, meta) = type("ab\tcd", into: FakeApp(field), switchAt: "c", onSwitch: { field.failingAfterTyping["value"] = .max })
    XCTAssertEqual(try XCTUnwrap(error).message,
                   unconfirmed)
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 5])
  }

  /// A checkpoint at 2, then the field cleared, then a stop with nothing posted past the checkpoint: the read-back reads
  /// the field empty, so no number and no place to resume from.
  func testACheckpointTheFieldNoLongerShowsIsNoCount() throws {
    let field = field("AXTextField")
    let (error, meta) = type("ab\tcd", into: FakeApp(field), switchBefore: 2, onSwitch: {
      field.value = ""
      field.range = NSRange(location: 0, length: 0)
    })
    let message = try XCTUnwrap(error).message
    XCTAssertEqual(message, unconfirmed)
    XCTAssertFalse(message.contains("type the rest"))
    XCTAssertNil(meta.wire["entered"])
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 5])
    XCTAssertEqual(record(meta)["checkpoints"] as? Int, 1)
  }

  func testAFailedReadStatesTheRangeFromZero() throws {
    let field = field()
    field.failingAfterTyping["value"] = .max
    let (error, meta) = type(text, into: FakeApp(field), switchAt: run)
    let stopped = try XCTUnwrap(error)
    XCTAssertEqual(stopped.errorName, "inputSourceChanged")
    XCTAssertEqual(stopped.message, "The input source changed part-way, so cua could not confirm how much was entered; read the field before continuing.")
    XCTAssertNil(meta.wire["entered"], "no single number cua cannot stand behind")
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 1079])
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
      XCTAssertEqual(error?.message, "The input source changed part-way, so cua could not confirm how much was entered; read the field before continuing.", label)
      XCTAssertNil(meta.wire["entered"], label)
      XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 1079], label)
    }
  }

  /// At a unit boundary, nothing read back: still the range, never the posted count as if it were the field's.
  func testAStopAtAUnitBoundaryWithNoReadBackIsARange() throws {
    let field = field()
    field.failingAfterTyping["value"] = .max
    let (error, meta) = type("abcdef", into: FakeApp(field), switchBefore: 3)
    XCTAssertEqual(try XCTUnwrap(error).message,
                   "The input source changed part-way, so cua could not confirm how much was entered; read the field before continuing.")
    XCTAssertNil(meta.wire["entered"])
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 6])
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
                     "The input source changed part-way, so cua could not confirm how much was entered; read the field before continuing.")
    }
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 1079])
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
    XCTAssertEqual(try XCTUnwrap(noneError).message, unconfirmed)
    XCTAssertEqual(noneMeta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 1079])
    XCTAssertEqual(late.count("value") + none.count("value"), 0)
  }

  /// A password field whose length matched what was posted and then grew past it before the quiet window closed (the
  /// length poll's held match left, its `.changed` exit): no number, and marked.
  func testAPasswordFieldsHeldMatchLeftForMoreIsMarked() throws {
    let field = field("AXSecureTextField")
    field.changeAfterReads = 3  // the snapshot's batch, then a match held, then two more characters
    field.change = { $0.deliver(Array("bb".utf16)) }
    let (error, meta) = type(text, into: FakeApp(field), switchAt: run)
    XCTAssertEqual(try XCTUnwrap(error).message, unconfirmed)
    XCTAssertEqual(record(meta)["readbackAbovePosted"] as? Bool, true)
    XCTAssertEqual(record(meta)["reason"] as? String, "lengthMismatch")
    XCTAssertEqual(field.count("value"), 0)
  }

  func testAPasswordFieldWhoseLengthCannotBeReadStatesTheRange() throws {
    let field = field("AXSecureTextField")
    let (error, meta) = type(text, into: FakeApp(field), switchAt: run, onSwitch: { field.batchFails = true })
    XCTAssertEqual(try XCTUnwrap(error).message,
                   "The input source changed part-way, so cua could not confirm how much was entered; read the field before continuing.")
    XCTAssertEqual(meta.wire["enteredRange"] as? [String: Int], ["low": 0, "high": 1079])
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
