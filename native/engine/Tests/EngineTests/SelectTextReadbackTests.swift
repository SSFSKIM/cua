import AppKit
import ApplicationServices
import Foundation
import XCTest
@testable import Engine

// #214: select_text reads its selection back from the element after the write and answers success only when the
// element reports exactly the range written holding exactly the match's text (TextSelection.swift `selectionCheck`,
// `awaitSelection`, `liveSelectionRead`, `textMatch`). Every read here is a seam; nothing reaches a process.

final class SelectTextReadbackTests: XCTestCase {
  private let written = NSRange(location: 40, length: 16)

  // MARK: the match's text

  func testAPlainMatchExpectsThePlainValuesOwnUnits() {
    let plain = "Then we ship no new marketing. Old plans retire."
    XCTAssertEqual(textMatch(of: "no new marketing", prefix: "", suffix: "", markdown: nil, plain: plain),
                   TextMatch(range: NSRange(location: 13, length: 16), text: "no new marketing"))
    XCTAssertEqual(textMatch(of: "b", prefix: "\u{1F600}", suffix: "", markdown: nil, plain: "a\u{1F600}b b")?.text, "b")
  }

  func testAMarkdownMatchExpectsTheSourceTextWithItsSyntaxDropped() {
    // "say hi and hi" with the first "hi" bold.
    let markdown = (text: "say **hi** and hi", offsets: [0, 1, 2, 3, nil, nil, 4, 5, nil, nil, 6, 7, 8, 9, 10, 11, 12] as [Int?])
    XCTAssertEqual(textMatch(of: "**hi**", prefix: "", suffix: "", markdown: markdown, plain: "say hi and hi"),
                   TextMatch(range: NSRange(location: 4, length: 2), text: "hi", markdown: true))
    XCTAssertEqual(textMatch(of: "say **hi** and", prefix: "", suffix: "", markdown: markdown, plain: "say hi and hi"),
                   TextMatch(range: NSRange(location: 0, length: 10), text: "say hi and", markdown: true), "syntax inside the match is dropped")
    XCTAssertEqual(textMatch(of: "hi", prefix: "and ", suffix: "", markdown: markdown, plain: "say hi and hi")?.text, "hi")
    XCTAssertEqual(textMatch(of: "say hi", prefix: "", suffix: "", markdown: markdown, plain: "say hi and hi"),
                   TextMatch(range: NSRange(location: 0, length: 6), text: "say hi"), "not in the rendering: the plain value's")
  }

  // MARK: the range space (#214's probe, run 49947033918)

  /// The probe's document as Chromium's rich text shows it: its value breaks the line between blocks and shows the
  /// inline image as two breaks; its ranges count no break between blocks and the image as one U+FFFC. List markers,
  /// the hard break and the no-break space count in both.
  private let blocks = ["Quarterly plan", "We keep the core team and ship on time.", "\u{2022} First item with italic text", "\u{2022} Second item \u{1F600} emoji",
                        "\u{1F4A1}", "Note: keep the budget flat.", "Then we ship no new marketing. Old plans retire.", "1. alpha step", "2. beta step",
                        "Run npm test before the \u{1F680} launch.", "the cat sat; the cat ran; the dog sat.", "price\u{A0}100 USD and emoji \u{1F44D}\u{1F3FD} thumbs",
                        "line one\nline two", "Logo \n\n after image.", "A bold mixed run ends here."]
  private var value: String { blocks.joined(separator: "\n") }
  private var ranged: String { blocks.map { $0.replacingOccurrences(of: " \n\n ", with: " \u{FFFC} ") }.joined() }
  /// AXStringForRange over the range space: nil past its end, as Chromium answers.
  private func reader(_ text: String, calls: UnsafeMutablePointer<[NSRange]>? = nil) -> (NSRange) -> String? {
    { range in
      calls?.pointee.append(range)
      let ns = text as NSString
      return range.location + range.length <= ns.length ? ns.substring(with: range) : nil
    }
  }
  private func placed(_ phrase: String, prefix: String = "", suffix: String = "", in value: String? = nil, ranged: String? = nil) -> TextMatch? {
    let value = value ?? self.value
    guard let found = textMatch(of: phrase, prefix: prefix, suffix: suffix, markdown: nil, plain: value) else { return nil }
    return placedMatch(found, plain: value, read: reader(ranged ?? self.ranged)).match
  }

  func testAPlainMatchMovesIntoTheRangeSpaceOneUnitPerBlockBefore() {
    let r = ranged as NSString
    for phrase in ["core team", "italic", "Second item", "keep the budget flat", "no new marketing", "Old plans retire", "beta step", "npm test",
                   "100 USD", "\u{1F44D}\u{1F3FD} thumbs", "line two", "after image", "mixed", "ends here"] {
      XCTAssertEqual(placed(phrase), TextMatch(range: r.range(of: phrase), text: phrase), phrase)
    }
    XCTAssertEqual(placed("no new marketing")?.range, NSRange(location: (value as NSString).range(of: "no new marketing").location - 6, length: 16),
                   "six block breaks before it: main wrote it six units late, the reported \"marketing. Old\"")
    XCTAssertEqual(placed("cat", prefix: "the ", suffix: " ran")?.range, NSRange(location: r.range(of: "the cat ran").location + 4, length: 3))
  }

  func testAMatchAcrossBlocksOrAnObjectExpectsTheRangeSpacesOwnText() {
    let r = ranged as NSString
    XCTAssertEqual(placed("flat.\nThen"), TextMatch(range: r.range(of: "flat.Then"), text: "flat.Then"))
    XCTAssertEqual(placed("Logo \n\n after"), TextMatch(range: r.range(of: "Logo \u{FFFC} after"), text: "Logo \u{FFFC} after"))
    XCTAssertEqual(placed("one\nline"), TextMatch(range: r.range(of: "one\nline"), text: "one\nline"), "the hard break counts in both")
  }

  func testTheMatchIsLeftAsFoundWhereTheRangeSpaceReadsTheValue() {
    var calls: [NSRange] = []
    let plain = "We ship no new marketing.\nOld plans retire."
    let found = textMatch(of: "Old plans", prefix: "", suffix: "", markdown: nil, plain: plain)!
    let result = withUnsafeMutablePointer(to: &calls) { placedMatch(found, plain: plain, read: reader(plain, calls: $0)) }
    XCTAssertEqual(result.match, found)
    XCTAssertFalse(result.moved)
    XCTAssertEqual(calls, [NSRange(location: 0, length: 35)], "one read, up to the match's end")
    let unread = placedMatch(found, plain: plain, read: { _ in nil })
    XCTAssertEqual(unread.match, found, "no range-space text: the read-back judges")
  }

  func testARangeSpaceShorterThanTheMatchsEndIsFoundByHalving() {
    var calls: [NSRange] = []
    let found = textMatch(of: "ends here", prefix: "", suffix: "", markdown: nil, plain: value)!
    let result = withUnsafeMutablePointer(to: &calls) { placedMatch(found, plain: value, read: reader(ranged, calls: $0)) }
    XCTAssertTrue(result.moved)
    XCTAssertEqual(result.match.range, (ranged as NSString).range(of: "ends here"))
    XCTAssertLessThanOrEqual(calls.count, 1 + Int(log2(Double(found.range.location + found.range.length))) + 1)
  }

  func testAMatchThatCannotBeMovedIsLeftForTheReadBack() {
    // The range space shows other words where the match lies: nothing pairs it unbroken.
    XCTAssertEqual(placed("plans", in: "Old plans retire", ranged: "Old pl\u{FFFC}ns retire"), TextMatch(range: NSRange(location: 4, length: 5), text: "plans"))
    XCTAssertEqual(rangeSpaceMatch(TextMatch(range: NSRange(location: 0, length: 3), text: "a b"), value: Array("a b".utf16), ranged: Array("ab".utf16),
                                   map: [0, nil, 1]), nil, "a value unit left out that is no line break")
  }

  // MARK: the rule

  func testOnlyTheRangeWrittenHoldingExactlyTheTextConfirms() {
    let check = { (read: SelectionRead) in selectionCheck(read, written: self.written, expected: "no new marketing") }
    XCTAssertEqual(check(SelectionRead(range: written, text: "no new marketing")), .confirmed)
    XCTAssertEqual(check(SelectionRead(range: NSRange(location: 47, length: 14), text: "marketing. Old")), .mismatch, "the reported offset passage")
    XCTAssertEqual(check(SelectionRead(range: written, text: "marketing. Old p")), .mismatch,
                   "the range written holding other text: the field's range space is not the value's")
    XCTAssertEqual(check(SelectionRead(range: NSRange(location: 3, length: 16), text: "no new marketing")), .mismatch,
                   "the same words at another range: an old selection, or another occurrence")
    XCTAssertEqual(check(SelectionRead(range: written, text: "no new marketing ")), .mismatch, "exact, unit for unit")
    XCTAssertEqual(check(SelectionRead(range: written, text: "no new\u{00A0}marketing")), .mismatch, "a no-break space is another unit")
    XCTAssertEqual(check(SelectionRead(range: written, text: nil)), .unread)
    XCTAssertEqual(check(SelectionRead(range: nil, text: "no new marketing")), .unread, "no range: the placement cannot be judged")
    XCTAssertEqual(check(SelectionRead(range: nil, text: "something else")), .mismatch)
    XCTAssertEqual(check(SelectionRead(closed: true)), .unread)
  }

  func testACaretConfirmsAtTheEmptyRangeWrittenBesideTheText() {
    let caret = NSRange(location: 31, length: 0)
    XCTAssertEqual(selectionCheck(SelectionRead(range: caret, text: "Old plans"), written: caret, expected: "Old plans"), .confirmed)
    XCTAssertEqual(selectionCheck(SelectionRead(range: NSRange(location: 33, length: 0), text: "d plans r"), written: caret, expected: "Old plans"), .mismatch)
    XCTAssertEqual(selectionCheck(SelectionRead(range: NSRange(location: 31, length: 9), text: "Old plans"), written: caret, expected: "Old plans"), .mismatch,
                   "text selected, not a caret")
    XCTAssertEqual(selectionCheck(SelectionRead(range: caret, text: nil), written: caret, expected: "Old plans"), .unread)
  }

  // MARK: the reads

  /// An AXOps whose batch answers `values` for element 1 (a text area unless `role` says otherwise).
  private func ops(_ values: @escaping () -> [String: CFTypeRef], role: String = kAXTextAreaRole, subrole: String? = nil) -> AXOps {
    var ops = AXOps()
    ops.batch = { _, names in
      var read = AttributeRead()
      var all = values()
      all[kAXRoleAttribute] = role as CFString
      if let subrole { all[kAXSubroleAttribute] = subrole as CFString }
      for name in names { if let value = all[name] { read.values[name] = value } else { read.absent.insert(name) } }
      return read
    }
    return ops
  }

  func testATextSelectionIsReadFromAXSelectedTextAndTheRangeStringOnlyWhenThatIsEmpty() {
    let range = axRangeValue(CFRange(location: 40, length: 16))
    var strings: [NSRange] = []
    let string: (AXUIElement, NSRange) -> String? = { _, r in strings.append(r); return "from the range" }
    let read = liveSelectionRead(Engine.element(1), type: .text, expectedLength: 16,
                                 ax: ops { [kAXSelectedTextRangeAttribute: range, kAXSelectedTextAttribute: "no new marketing" as CFString] }, string: string)
    XCTAssertEqual(read, SelectionRead(range: written, text: "no new marketing"))
    XCTAssertTrue(strings.isEmpty)
    let empty = liveSelectionRead(Engine.element(1), type: .text, expectedLength: 16,
                                  ax: ops { [kAXSelectedTextRangeAttribute: range, kAXSelectedTextAttribute: "" as CFString] }, string: string)
    XCTAssertEqual(empty, SelectionRead(range: written, text: "from the range"))
    XCTAssertEqual(strings, [written])
  }

  func testACaretReadsTheTextsLengthOnItsSide() {
    let caret = axRangeValue(CFRange(location: 31, length: 0))
    var asked: [NSRange] = []
    let string: (AXUIElement, NSRange) -> String? = { _, r in asked.append(r); return "x" }
    _ = liveSelectionRead(Engine.element(1), type: .cursorBefore, expectedLength: 9, ax: ops { [kAXSelectedTextRangeAttribute: caret] }, string: string)
    _ = liveSelectionRead(Engine.element(1), type: .cursorAfter, expectedLength: 9, ax: ops { [kAXSelectedTextRangeAttribute: caret] }, string: string)
    XCTAssertEqual(asked, [NSRange(location: 31, length: 9), NSRange(location: 22, length: 9)])
    let start = axRangeValue(CFRange(location: 3, length: 0))
    XCTAssertEqual(liveSelectionRead(Engine.element(1), type: .cursorAfter, expectedLength: 9, ax: ops { [kAXSelectedTextRangeAttribute: start] }, string: string),
                   SelectionRead(range: NSRange(location: 3, length: 0), text: nil), "nothing to read before the start")
  }

  func testAPasswordFieldIsReadClosedAndNothingOfItKept() {
    var strings = 0
    let read = liveSelectionRead(Engine.element(1), type: .text, expectedLength: 3,
                                 ax: ops({ [kAXSelectedTextRangeAttribute: axRangeValue(CFRange(location: 0, length: 3)), kAXSelectedTextAttribute: "abc" as CFString] },
                                         role: kAXTextFieldRole, subrole: kAXSecureTextFieldSubrole),
                                 string: { _, _ in strings += 1; return "abc" })
    XCTAssertEqual(read, SelectionRead(closed: true))
    XCTAssertEqual(strings, 0)
  }

  // MARK: the poll

  private func poll(_ reads: [SelectionRead], written: NSRange? = nil, expected: String = "no new marketing") -> (record: SelectReadbackRecord, last: SelectionRead, asked: Int) {
    var clock = 0.0, asked = 0
    let result = awaitSelection(written: written ?? self.written, expected: expected, read: {
      defer { asked += 1 }
      return reads[min(asked, reads.count - 1)]
    }, now: { clock }, sleep: { clock += $0 })
    return (result.record, result.last, asked)
  }

  func testAnOldSelectionIsReadAgainUntilTheWriteShows() {
    let old = SelectionRead(range: NSRange(location: 3, length: 16), text: "no new marketing")
    let result = poll([old, old, SelectionRead(range: written, text: "no new marketing")])
    XCTAssertEqual(result.record.check, .confirmed)
    XCTAssertEqual(result.asked, 3)
    XCTAssertEqual(result.record.ms, 2 * selectReadbackIntervalMs)
  }

  func testAMismatchHeldToTheEndOfTheWindowIsTheAnswer() {
    let offset = SelectionRead(range: written, text: "marketing. Old p")
    let result = poll([offset])
    XCTAssertEqual(result.record.check, .mismatch)
    XCTAssertEqual(result.last, offset)
    XCTAssertGreaterThanOrEqual(result.record.ms, selectReadbackWindowMs)
    XCTAssertGreaterThan(result.asked, selectReadbackUnreadReads, "a mismatch is read again to the end of the window")
  }

  func testAMismatchIsNotClearedByLaterReadsThatShowNothing() {
    let offset = SelectionRead(range: written, text: "marketing. Old p")
    let result = poll([offset, SelectionRead(), SelectionRead(), SelectionRead()])
    XCTAssertEqual(result.record.check, .mismatch)
    XCTAssertEqual(result.last, offset, "the error shows what the field read")
  }

  func testAnElementThatReportsNoSelectionEndsEarlyAsUnread() {
    let result = poll([SelectionRead()])
    XCTAssertEqual(result.record.check, .unread)
    XCTAssertEqual(result.asked, selectReadbackUnreadReads)
    let closed = poll([SelectionRead(closed: true)])
    XCTAssertEqual(closed.record.check, .unread)
    XCTAssertEqual(closed.asked, 1)
  }

  func testTheRecordCarriesRangesAndNeverText() {
    let result = poll([SelectionRead(range: NSRange(location: 47, length: 14), text: "marketing. Old")])
    let wire = result.record.wire
    XCTAssertEqual(wire["check"] as? String, "mismatch")
    XCTAssertEqual(wire["written"] as? [String: Int], ["location": 40, "length": 16])
    XCTAssertEqual(wire["lastRange"] as? [String: Int], ["location": 47, "length": 14])
    XCTAssertFalse(String(describing: wire).contains("marketing"))
  }

  // MARK: the answers

  func testTheUnconfirmedAnswerSaysWhatTheFieldReadsAndNotToTypeOverIt() {
    let error = selectUnconfirmed(app: "Notes", type: .text, last: SelectionRead(range: written, text: "marketing. Old p"), written: written)
    XCTAssertEqual(error.errorName, "selectUnconfirmed")
    XCTAssertTrue(error.message.contains("The field reports \"marketing. Old p\" selected, where the selection was written."), error.message)
    XCTAssertTrue(error.message.contains("Do not type over this selection."))
    XCTAssertTrue(error.message.contains("never retry blindly"))
    XCTAssertFalse(error.message.contains("no new marketing"), "the requested text is not repeated")
    let caret = selectUnconfirmed(app: "Notes", type: .cursorAfter, last: SelectionRead(range: NSRange(location: 9, length: 0), text: nil), written: NSRange(location: 8, length: 0))
    XCTAssertTrue(caret.message.contains("a caret right after the requested text"))
    XCTAssertTrue(caret.message.contains("The field reports its caret at character 10."), caret.message)
    let long = String(repeating: "word ", count: 40)
    let cut = selectUnconfirmed(app: "Notes", type: .text, last: SelectionRead(range: NSRange(location: 0, length: 200), text: long), written: written)
    XCTAssertTrue(cut.message.contains("…\" selected") || cut.message.contains("\"…"), cut.message)
  }
}
