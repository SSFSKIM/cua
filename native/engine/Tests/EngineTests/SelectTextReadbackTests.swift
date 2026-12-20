import AppKit
import ApplicationServices
import Foundation
import XCTest
@testable import Engine

// #214: select_text reads its selection back from the element after the write and answers success only when the
// element reports exactly the range written holding exactly the match's text (TextSelection.swift `selectionCheck`,
// `caretCheck`, `awaitSelection`, `liveSelectionRead`, `textMatch`, `placedMatch`). Every read here is a seam; nothing reaches a process.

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
  /// inline image as two breaks; its ranges (AXStringForRange) count neither (run 49963962332: "  after i" over the
  /// image's neighbourhood). List markers, the hard break and the no-break space count in both.
  private let blocks = ["Quarterly plan", "We keep the core team and ship on time.", "\u{2022} First item with italic text", "\u{2022} Second item \u{1F600} emoji",
                        "\u{1F4A1}", "Note: keep the budget flat.", "Then we ship no new marketing. Old plans retire.", "1. alpha step", "2. beta step",
                        "Run npm test before the \u{1F680} launch.", "the cat sat; the cat ran; the dog sat.", "price\u{A0}100 USD and emoji \u{1F44D}\u{1F3FD} thumbs",
                        "line one\nline two", "Logo \n\n after image.", "A bold mixed run ends here."]
  private var value: String { blocks.joined(separator: "\n") }
  private var ranged: String { blocks.map { $0.replacingOccurrences(of: " \n\n ", with: "  ") }.joined() }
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
    XCTAssertEqual(placed("Logo \n\n after"), TextMatch(range: r.range(of: "Logo  after"), text: "Logo  after"))
    XCTAssertEqual(placed("one\nline"), TextMatch(range: r.range(of: "one\nline"), text: "one\nline"), "the hard break counts in both")
  }

  func testTheMatchIsLeftAsFoundWhereTheRangeSpaceReadsTheValue() {
    var calls: [NSRange] = []
    let plain = "We ship no new marketing.\nOld plans retire."
    let found = textMatch(of: "Old plans", prefix: "", suffix: "", markdown: nil, plain: plain)!
    let result = withUnsafeMutablePointer(to: &calls) { placedMatch(found, plain: plain, read: reader(plain, calls: $0)) }
    XCTAssertEqual(result.match, found)
    XCTAssertFalse(result.moved)
    XCTAssertEqual(calls, [NSRange(location: 0, length: 36)], "one read, to one unit past the match's end")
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
    XCTAssertNil(alignedOffsets(value: Array("a b".utf16), ranged: Array("ab".utf16)), "a value unit left out that is no line break")
    XCTAssertNil(alignedOffsets(value: Array("a\nb".utf16), ranged: Array("axb".utf16)), "a range-space character the value does not show")
  }

  /// The review of 0d5426ae..0ae90b55: paragraphs "Z", "1" and "1<br>11.00". The value breaks between the three blocks
  /// and at the hard break; the ranges count the hard break only. "1" placed by prefix "\n" and suffix "1" is the first
  /// digit of "11.00": the greedy walk wrote the second.
  func testMixedBlockAndHardBreaksPairTheTextUnitForUnit() {
    let value = "Z\n1\n1\n11.00", ranged = "Z11\n11.00"
    let found = textMatch(of: "1", prefix: "\n", suffix: "1", markdown: nil, plain: value)!
    XCTAssertEqual(found.range, NSRange(location: 6, length: 1))
    let placed = placedMatch(found, plain: value, read: reader(ranged))
    XCTAssertEqual(placed.match, TextMatch(range: NSRange(location: 4, length: 1), text: "1"))
    XCTAssertFalse(placed.endsAtBreak)
    XCTAssertFalse(placed.startsAtBreak)
    let alignment = alignedOffsets(value: Array(value.utf16), ranged: Array(ranged.utf16))!
    XCTAssertEqual(alignment.map, [0, nil, 1, nil, 2, 3, 4, 5, 6, 7, 8])
    XCTAssertTrue(alignment.ambiguous.isEmpty)
  }

  /// A block break beside a hard break shows as two breaks in the value and one in the ranges: which one the ranges count
  /// cannot be told, so a match whose edge is such a break, or that ends right before one, is flagged; one across it
  /// moves whole.
  func testAGapTheRangesShowInPartIsAmbiguousAtAnEdge() {
    let value = "one\n\ntwo three", ranged = "one\ntwo three"
    let alignment = alignedOffsets(value: Array(value.utf16), ranged: Array(ranged.utf16))!
    XCTAssertEqual(alignment.ambiguous, [3, 4])
    let found = { (phrase: String) in textMatch(of: phrase, prefix: "", suffix: "", markdown: nil, plain: value)! }
    XCTAssertTrue(placedMatch(found("one"), plain: value, read: reader(ranged)).endsAtBreak)
    XCTAssertTrue(placedMatch(found("\ntwo"), plain: value, read: reader(ranged)).startsAtBreak)
    let across = placedMatch(found("one\n\ntwo"), plain: value, read: reader(ranged))
    XCTAssertEqual(across.match, TextMatch(range: NSRange(location: 0, length: 7), text: "one\ntwo"))
    XCTAssertFalse(across.endsAtBreak || across.startsAtBreak)
  }

  func testAPlacementReadIsClassifiedFirstAndAClosedFieldEndsIt() {
    var strings = 0
    let open = ops({ [:] })
    XCTAssertEqual(try guardedStringForRange(Engine.element(1), ax: open, range: NSRange(location: 0, length: 3), string: { _, _ in strings += 1; return "abc" }), "abc")
    let secure = ops({ [:] }, role: kAXTextFieldRole, subrole: kAXSecureTextFieldSubrole)
    XCTAssertThrowsError(try guardedStringForRange(Engine.element(1), ax: secure, range: NSRange(location: 0, length: 3), string: { _, _ in strings += 1; return "abc" })) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "selectionNotSettable")
    }
    var failing = AXOps()
    failing.batch = { _, _ in nil }
    XCTAssertThrowsError(try guardedStringForRange(Engine.element(1), ax: failing, range: NSRange(location: 0, length: 3), string: { _, _ in strings += 1; return "abc" }),
                         "a classification that fails is closed")
    XCTAssertEqual(strings, 1, "nothing read of a closed field")
    let found = textMatch(of: "Old plans", prefix: "", suffix: "", markdown: nil, plain: value)!
    XCTAssertThrowsError(try placedMatch(found, plain: value, read: { try guardedStringForRange(Engine.element(1), ax: secure, range: $0, string: { _, _ in "x" }) }))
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

  func testWebKitsMarkerTextMustShowTheTextWhereItsOtherReadsAgreeWithTheWrite() {
    // Run 49951531401, Safari: "italic" written, AXSelectedText "italic", the marker text and the DOM "alic t".
    let italic = NSRange(location: 73, length: 6)
    XCTAssertEqual(selectionCheck(SelectionRead(range: italic, text: "italic", marker: "alic t"), written: italic, expected: "italic"), .mismatch)
    XCTAssertEqual(selectionCheck(SelectionRead(range: italic, text: "italic", marker: "italic"), written: italic, expected: "italic"), .confirmed)
    XCTAssertEqual(selectionCheck(SelectionRead(range: italic, text: "italic", markerUnread: true), written: italic, expected: "italic"), .mismatch,
                   "a marker range without its text: AXSelectedText alone does not confirm, and the field does report a selection")
    XCTAssertEqual(selectionCheck(SelectionRead(range: NSRange(location: 1, length: 6), text: "italic", markerUnread: true), written: italic, expected: "italic"), .mismatch)
    // Safari's "core team": AXSelectedText " core tea", the marker text and the DOM "core team".
    let bold = NSRange(location: 27, length: 9)
    XCTAssertEqual(selectionCheck(SelectionRead(range: bold, text: " core tea", marker: "core team"), written: bold, expected: "core team"), .confirmed)
    let across = NSRange(location: 133, length: 11)
    XCTAssertEqual(selectionCheck(SelectionRead(range: across, text: "flat.\n\nThen", marker: "flat.\nThen"), written: across, expected: "flat.\n\nThen"), .confirmed,
                   "markers show one break between blocks where the value shows two")
    XCTAssertEqual(singleBreaks("a\r\n\nb\nc"), "a\nb\nc")
  }

  func testACaretIsCheckedByItsRangeOnceItsTextReadBackRight() {
    let caret = NSRange(location: 31, length: 0)
    XCTAssertEqual(caretCheck(SelectionRead(range: caret), written: caret), .confirmed)
    XCTAssertEqual(caretCheck(SelectionRead(range: NSRange(location: 33, length: 0)), written: caret), .mismatch)
    XCTAssertEqual(caretCheck(SelectionRead(range: NSRange(location: 31, length: 9)), written: caret), .mismatch, "text selected, not a caret")
    XCTAssertEqual(caretCheck(SelectionRead(), written: caret), .unread)
  }

  func testAnEndAtABlockBreakTheRangeSpaceDoesNotCountIsFlagged() {
    let found = { (phrase: String) in textMatch(of: phrase, prefix: "", suffix: "", markdown: nil, plain: self.value)! }
    for phrase in ["beta step", "line two", "\u{1F44D}\u{1F3FD} thumbs", "flat.", "Logo "] {
      XCTAssertTrue(placedMatch(found(phrase), plain: value, read: reader(ranged)).endsAtBreak, phrase)
    }
    for phrase in ["beta ste", "line one", "Old plans", "ends here", "flat.\nThen", "one\nline", "Logo"] {
      XCTAssertFalse(placedMatch(found(phrase), plain: value, read: reader(ranged)).endsAtBreak, phrase)
    }
    XCTAssertFalse(placedMatch(found("beta step"), plain: value, read: reader(value)).endsAtBreak, "a range space that counts the break")
    let refused = selectAtBreakRefused(app: "Notes", type: .text)
    XCTAssertEqual(refused.errorName, "selectionNotSettable")
    XCTAssertTrue(refused.message.hasPrefix("Nothing was selected: the requested text ends at the end of a paragraph or list item"), refused.message)
    XCTAssertTrue(refused.message.contains("selectionType \"cursor_before\"") && refused.message.contains("pressKey(\"shift+Right\") once per character"), refused.message)
    XCTAssertTrue(selectAtBreakRefused(app: "Notes", type: .cursorAfter).message.contains("pressKey(\"super+Right\")"))
  }

  /// The final review of #214: the line's end only where the text ends the line (super+shift+Right runs past an inline
  /// image and the text after it), the selection checked before typing; and in a Chrome page behind another window,
  /// where neither select_text's caret nor a click's took (gate select-text-fallback, 0 of 114), no click and no
  /// cursor_before named at all, but the person or another way.
  func testTheFallbacksAreQualifiedAndNamedOnlyWhereTheyReach() {
    let end = selectAtBreakRefused(app: "Chrome", type: .text).message
    XCTAssertTrue(end.contains("(or, only if the requested text ends the line, pressKey(\"super+shift+Right\") once)"), end)
    XCTAssertTrue(end.hasSuffix("check the selection (take a screenshot or call getAXState()) before typing over it."), end)
    let caret = selectAtBreakRefused(app: "Chrome", type: .cursorAfter).message
    XCTAssertTrue(caret.contains("(or, only if the requested text ends the line, pressKey(\"super+Right\") once)"), caret)
    XCTAssertTrue(caret.contains("Check where the caret is"), caret)
    XCTAssertTrue(selectByKeys(.text).contains("only if the requested text ends the line"))
    let recommends = { (message: String) in message.contains("cursor_before") || message.contains("click just") }
    let behind: [String] = [
      selectAtBreakRefused(app: "Chrome", type: .text, reach: .browserBehind).message,
      selectAtBreakRefused(app: "Chrome", type: .cursorAfter, reach: .browserBehind).message,
      selectAtBreakRefused(app: "Chrome", type: .text, atStart: true, reach: .browserBehind).message,
      selectAtBreakRefused(app: "Chrome", type: .cursorBefore, atStart: true, reach: .browserBehind).message,
      selectUnconfirmed(app: "Chrome", type: .text, last: SelectionRead(range: written, text: "x"), written: written, caretStep: false, reach: .browserBehind).message,
      selectIndistinct(app: "Chrome", type: .cursorBefore, reach: .browserBehind).message,
    ]
    for message in behind {
      XCTAssertFalse(recommends(message), message)
      XCTAssertTrue(message.contains("ask the person to bring Chrome to the front, or observe the app and choose another way"), message)
    }
    XCTAssertTrue(recommends(selectAtBreakRefused(app: "Chrome", type: .text).message), "in reach: the fallback named")
    XCTAssertEqual(fallbackReach(info: ["NSPrincipalClass": "BrowserCrApplication"], frontmost: false), .browserBehind)
    XCTAssertEqual(fallbackReach(info: ["NSPrincipalClass": "BrowserCrApplication"], frontmost: true), .inReach)
    XCTAssertEqual(fallbackReach(info: ["NSPrincipalClass": "AtomApplication"], frontmost: false), .inReach, "an Electron app behind the cover took both")
    XCTAssertEqual(fallbackReach(info: [:], frontmost: false), .inReach, "Safari behind the cover took the click")
  }

  func testAStartAtABlockBreakTheRangeSpaceDoesNotCountIsFlagged() {
    let found = { (phrase: String) in textMatch(of: phrase, prefix: "", suffix: "", markdown: nil, plain: self.value)! }
    let start = placedMatch(found("\nThen"), plain: value, read: reader(ranged))
    XCTAssertTrue(start.startsAtBreak, "the moved range would start at \"Then\", leaving the break out")
    for phrase in ["flat.\nThen", "Then", "one\nline", "\nline two"] {
      XCTAssertFalse(placedMatch(found(phrase), plain: value, read: reader(ranged)).startsAtBreak, phrase)
    }
    XCTAssertFalse(placedMatch(found("\nThen"), plain: value, read: reader(value)).startsAtBreak, "a range space that counts the break")
    let refused = selectAtBreakRefused(app: "Notes", type: .text, atStart: true)
    XCTAssertEqual(refused.errorName, "selectionNotSettable")
    XCTAssertTrue(refused.message.hasPrefix("Nothing was selected: the requested text starts with the line break between two paragraphs"), refused.message)
    XCTAssertTrue(refused.message.contains("pressKey(\"Left\")"), refused.message)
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
    let read = liveSelectionRead(Engine.element(1), ax: ops { [kAXSelectedTextRangeAttribute: range, kAXSelectedTextAttribute: "no new marketing" as CFString] },
                                 string: string, markerText: { _, _ in XCTFail("no marker range was read"); return nil })
    XCTAssertEqual(read, SelectionRead(range: written, text: "no new marketing"))
    XCTAssertTrue(strings.isEmpty)
    let empty = liveSelectionRead(Engine.element(1), ax: ops { [kAXSelectedTextRangeAttribute: range, kAXSelectedTextAttribute: "" as CFString] }, string: string,
                                  markerText: { _, _ in nil })
    XCTAssertEqual(empty, SelectionRead(range: written, text: "from the range"))
    XCTAssertEqual(strings, [written])
    let marked = liveSelectionRead(Engine.element(1), ax: ops { [kAXSelectedTextRangeAttribute: range, kAXSelectedTextAttribute: "no new marketing" as CFString,
                                                                 selectedTextMarkerRangeAttribute: "markers" as CFString] },
                                   string: string, markerText: { _, value in (value as? String) == "markers" ? "ew marketing. Ol" : nil })
    XCTAssertEqual(marked.marker, "ew marketing. Ol")
    XCTAssertFalse(marked.markerUnread)
    let unmarked = liveSelectionRead(Engine.element(1), ax: ops { [kAXSelectedTextRangeAttribute: range, kAXSelectedTextAttribute: "no new marketing" as CFString,
                                                                   selectedTextMarkerRangeAttribute: "markers" as CFString] },
                                     string: string, markerText: { _, _ in nil })
    XCTAssertEqual(unmarked, SelectionRead(range: written, text: "no new marketing", markerUnread: true))
    let none = liveSelectionRead(Engine.element(1), ax: ops { [kAXSelectedTextRangeAttribute: axRangeValue(CFRange(location: NSNotFound, length: 0))] },
                                 string: string, markerText: { _, _ in nil })
    XCTAssertNil(none.range, "NSNotFound is no range")
  }

  /// #405 in the read-back (the final review of #214): a non-empty range, an empty AXSelectedText and a marker range read
  /// AXStringForRange and then AXStringForTextMarkerRange, the batch's classification before the first only. Where the
  /// element answers a marker range only its text is read, the one parameterized read that classification is just
  /// before; the range's string only where it answers none.
  func testOneParameterizedReadFollowsTheClassification() {
    let range = axRangeValue(CFRange(location: 40, length: 16))
    var strings = 0, markers = 0
    let string: (AXUIElement, NSRange) -> String? = { _, _ in strings += 1; return "no new marketing" }
    let marked = liveSelectionRead(Engine.element(1), ax: ops { [kAXSelectedTextRangeAttribute: range, kAXSelectedTextAttribute: "" as CFString,
                                                                 selectedTextMarkerRangeAttribute: "markers" as CFString] },
                                   string: string, markerText: { _, _ in markers += 1; return "no new marketing" })
    XCTAssertEqual(marked, SelectionRead(range: written, text: nil, marker: "no new marketing"))
    XCTAssertEqual([strings, markers], [0, 1], "the marker text only")
    XCTAssertEqual(selectionCheck(marked, written: written, expected: "no new marketing"), .confirmed)
    let unread = liveSelectionRead(Engine.element(1), ax: ops { [kAXSelectedTextRangeAttribute: range, kAXSelectedTextAttribute: "" as CFString,
                                                                 selectedTextMarkerRangeAttribute: "markers" as CFString] },
                                   string: string, markerText: { _, _ in markers += 1; return nil })
    XCTAssertEqual(unread, SelectionRead(range: written, text: nil, markerUnread: true), "a marker text not given is not made up for by the range's string")
    XCTAssertEqual([strings, markers], [0, 2])
    XCTAssertEqual(selectionCheck(unread, written: written, expected: "no new marketing"), .mismatch)
    let plain = liveSelectionRead(Engine.element(1), ax: ops { [kAXSelectedTextRangeAttribute: range, kAXSelectedTextAttribute: "" as CFString] },
                                  string: string, markerText: { _, _ in markers += 1; return nil })
    XCTAssertEqual(plain, SelectionRead(range: written, text: "no new marketing"))
    XCTAssertEqual([strings, markers], [1, 2], "no marker range: the range's string, the one read")
    // A field the page turned into a password field before the read-back: closed by the batch, nothing of it read.
    let turned = liveSelectionRead(Engine.element(1), ax: ops({ [kAXSelectedTextRangeAttribute: range, kAXSelectedTextAttribute: "" as CFString,
                                                                 selectedTextMarkerRangeAttribute: "markers" as CFString] },
                                                              role: kAXTextFieldRole, subrole: kAXSecureTextFieldSubrole),
                                   string: string, markerText: { _, _ in markers += 1; return "secret" })
    XCTAssertEqual(turned, SelectionRead(closed: true))
    XCTAssertEqual([strings, markers], [1, 2], "nothing read of it")
  }

  func testAMarkerSlotThatFailsOrHoldsNullIsUnreadNotAnElementWithoutMarkers() {
    let range = axRangeValue(CFRange(location: 40, length: 16))
    for slot in ["unreadable", "null", "undecoded"] {
      var failing = AXOps()
      failing.batch = { _, names in
        var read = AttributeRead()
        read.values[kAXRoleAttribute] = kAXTextAreaRole as CFString
        read.values[kAXSelectedTextRangeAttribute] = range
        read.values[kAXSelectedTextAttribute] = "no new marketing" as CFString
        for name in names where read.values[name] == nil && name != selectedTextMarkerRangeAttribute { read.absent.insert(name) }
        if slot == "unreadable" { read.unreadable.insert(selectedTextMarkerRangeAttribute) } else if slot == "null" { read.null.insert(selectedTextMarkerRangeAttribute) }
        return read
      }
      let read = liveSelectionRead(Engine.element(1), ax: failing, string: { _, _ in nil }, markerText: { _, _ in XCTFail("no marker range to read"); return nil })
      XCTAssertTrue(read.markerUnread, slot)
      XCTAssertEqual(selectionCheck(read, written: written, expected: "no new marketing"), .mismatch, slot)
    }
  }

  func testAnElementThatShowedMarkersIsJudgedByThemInEveryRead() {
    var known = false
    let plain = SelectionRead(range: written, text: "no new marketing")
    XCTAssertEqual(markerAware(plain, known: &known), plain, "an element that has shown no marker range: AXSelectedText judges")
    let marked = SelectionRead(range: written, text: "no new marketing", marker: "ew marketing. Ol")
    XCTAssertEqual(markerAware(marked, known: &known), marked)
    XCTAssertTrue(known)
    XCTAssertEqual(markerAware(plain, known: &known), SelectionRead(range: written, text: "no new marketing", markerUnread: true),
                   "a later read without the marker text is not judged by AXSelectedText")
    XCTAssertEqual(markerAware(SelectionRead(closed: true), known: &known), SelectionRead(closed: true))
    // The poll: a mismatch by the markers, then reads whose marker slot failed, never confirms by AXSelectedText.
    var seen = false
    let reads = [marked, plain, plain, plain]
    var asked = 0, clock = 0.0
    let result = awaitSelection(written: written, check: { selectionCheck($0, written: self.written, expected: "no new marketing") },
                                read: { defer { asked += 1 }; return markerAware(reads[min(asked, reads.count - 1)], known: &seen) },
                                now: { clock }, sleep: { clock += $0 })
    XCTAssertEqual(result.record.check, .mismatch)
  }

  func testATextThatOccursAgainIsToldApart() {
    XCTAssertTrue(shiftCouldRepeat("1", at: 6, in: "Z\n1\n1\n11.00"), "the first digit of 11.00, the second within reach")
    XCTAssertFalse(shiftCouldRepeat("1", at: 7, in: "Z\n1\n1\n11.00"), "the last: a shift lands only later")
    XCTAssertFalse(shiftCouldRepeat("beta", at: 26, in: "alpha beta gamma \u{1F600} delta beta"), "a plain input: no break before, no shift")
    XCTAssertFalse(shiftCouldRepeat("beta", at: 6, in: "alpha beta gamma \u{1F600} delta beta"), "no break before")
    XCTAssertFalse(shiftCouldRepeat("cat", at: 7, in: "x\n\nthe cat sat; the cat ran"), "the repeat is 13 units on, past the 2 a write can shift")
    XCTAssertTrue(shiftCouldRepeat("ab", at: 10, in: String(repeating: "\n", count: 10) + "ab ab"), "3 units on, within the 10 breaks before")
    XCTAssertFalse(shiftCouldRepeat("ab", at: 2, in: "\n\nab ab"), "3 units on, past the 2 breaks before")
    XCTAssertFalse(shiftCouldRepeat("core team", at: 28, in: "Quarterly plan\n\nWe keep the core team and ship on time."))
    XCTAssertFalse(shiftCouldRepeat("core team", at: 27, in: "Quarterly plan\n\nWe keep the core team and ship on time.", markdown: true),
                   "a Markdown match a unit off the value's is not taken for another occurrence")
    XCTAssertTrue(shiftCouldRepeat("core team", at: 27, in: "Quarterly plan\n\nWe keep the core team and ship on time."),
                  "the same offset as a plain match: the value's own occurrence one unit on is within the shift")
    XCTAssertTrue(shiftCouldRepeat("aa", at: 3, in: "x\n\naaa", markdown: true), "two occurrences in a Markdown match's window")
    XCTAssertFalse(shiftCouldRepeat("", at: 0, in: "abc"))
    let error = selectIndistinct(app: "Safari", type: .text)
    XCTAssertEqual(error.errorName, "selectUnconfirmed")
    XCTAssertTrue(error.message.contains("occurs more than once"), error.message)
    XCTAssertEqual(selectClosedAfterWrite(app: "Safari").errorName, "selectUnconfirmed")
  }

  /// The final review of #214: Safari's rich text with paragraphs "Z" and "111.00" (value "Z\n\n111.00"), "11" placed by
  /// its suffix "1.00" at 3. WebKit's write lands a unit late, on the overlapping "11" at 4, where its marker text still
  /// reads "11": a search for the text from the match's end (5) missed it, and the answer was ok over the last two digits.
  func testAnOverlappingOccurrenceWithinTheShiftIsInDoubt() {
    let value = "Z\n\n111.00"
    let found = textMatch(of: "11", prefix: "", suffix: "1.00", markdown: nil, plain: value)!
    XCTAssertEqual(found.range, NSRange(location: 3, length: 2))
    XCTAssertTrue(shiftCouldRepeat(found.text, at: found.range.location, in: value), "the overlapping \"11\" at 4 is one unit on, within the 2 breaks")
    // The same text with the read-back confirmed by the marker text alone: in doubt, so never an ok over the last two digits.
    let read = SelectionRead(range: found.range, text: "11", marker: "11")
    XCTAssertEqual(selectionCheck(read, written: found.range, expected: found.text), .confirmed, "the marker text reads the text wherever it landed")
    // A textarea's repeat after a break (the final review's "header", "the cat sat; the cat ran"): out of the shift's reach.
    let area = "header\nthe cat sat; the cat ran\n\nso so good"
    let cat = textMatch(of: "cat", prefix: "", suffix: " sat", markdown: nil, plain: area)!
    XCTAssertFalse(shiftCouldRepeat(cat.text, at: cat.range.location, in: area))
    // "so" repeats 3 units on after 3 breaks: within the rule's reach, so only the text area's reading as one whose write
    // does not shift (`webTextMayShift`, false there) keeps it from being held in doubt.
    let so = textMatch(of: "so", prefix: "", suffix: " so good", markdown: nil, plain: area)!
    XCTAssertEqual(so.range.location, 33)
    XCTAssertTrue(shiftCouldRepeat(so.text, at: so.range.location, in: area))
  }

  /// The final review of #214: the occurrence rule held a Safari text area's right selection unconfirmed ("cat" before
  /// " sat" in "header", "the cat sat; the cat ran"), whose write lands where written. It runs only where the field's
  /// text-marker space and its value differ (WebKit's rich text, one break per block in its markers, two in its value),
  /// each parameterized read classified just before it, a field that does not answer taken for one that may shift, and
  /// one that classifies closed before either read answered closed, so select_text reads and writes it no further
  /// (ruling 1708's condition 4; the high review of 3a745f14..3eb958a7).
  func testOnlyAFieldWhoseMarkersDifferFromItsValueMayShift() {
    var classified = 0, ranges = 0, lengths = 0
    let shift = { (open: [Bool], range: CFTypeRef?, length: Int?, value: Int) -> WebTextShift in
      var asked = 0
      return webTextMayShift(valueLength: value, classify: { classified += 1; defer { asked += 1 }; return open[min(asked, open.count - 1)] },
                             markerRange: { ranges += 1; return range }, markerLength: { _ in lengths += 1; return length })
    }
    let marker = "markers" as CFString
    XCTAssertEqual(shift([true], marker, 31, 31), .holds, "a text area: its markers' length is its value's")
    XCTAssertEqual([classified, ranges, lengths], [2, 1, 1], "each read classified first")
    XCTAssertEqual(shift([true], marker, 8, 9), .mayShift, "\"Z\", \"111.00\": one break in the markers, two in the value")
    XCTAssertEqual(shift([false], marker, 31, 31), .closed, "closed before the first read: nothing read, and the field answered closed")
    XCTAssertEqual([classified, ranges, lengths], [5, 2, 2])
    XCTAssertEqual(shift([true, false], marker, 31, 31), .closed, "closed before the second read: not taken for one that may shift")
    XCTAssertEqual([classified, ranges, lengths], [7, 3, 2], "the length not read")
    XCTAssertEqual(shift([true], nil, 31, 31), .mayShift, "no marker range")
    XCTAssertEqual(shift([true], marker, nil, 31), .mayShift, "no length")
  }

  func testAPasswordFieldIsReadClosedAndNothingOfItKept() {
    var strings = 0
    let read = liveSelectionRead(Engine.element(1),
                                 ax: ops({ [kAXSelectedTextRangeAttribute: axRangeValue(CFRange(location: 0, length: 3)), kAXSelectedTextAttribute: "abc" as CFString] },
                                         role: kAXTextFieldRole, subrole: kAXSecureTextFieldSubrole),
                                 string: { _, _ in strings += 1; return "abc" }, markerText: { _, _ in strings += 1; return "abc" })
    XCTAssertEqual(read, SelectionRead(closed: true))
    XCTAssertEqual(strings, 0)
  }

  // MARK: the poll

  private func poll(_ reads: [SelectionRead], written: NSRange? = nil, expected: String = "no new marketing") -> (record: SelectReadbackRecord, last: SelectionRead, asked: Int) {
    var clock = 0.0, asked = 0
    let target = written ?? self.written
    let result = awaitSelection(written: target, check: { selectionCheck($0, written: target, expected: expected) }, read: {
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

  func testAMarkerRangeWithoutItsTextIsReadForTheWholeWindowAndNotConfirmed() {
    let unmarked = SelectionRead(range: written, text: "no new marketing", markerUnread: true)
    let result = poll([unmarked])
    XCTAssertEqual(result.record.check, .mismatch)
    XCTAssertGreaterThanOrEqual(result.record.ms, selectReadbackWindowMs, "read on for the window, not ended early as a field reporting nothing")
    let later = poll([unmarked, unmarked, unmarked, unmarked, SelectionRead(range: written, text: "no new marketing", marker: "no new marketing")])
    XCTAssertEqual(later.record.check, .confirmed, "a marker text read later still confirms")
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
    let error = selectUnconfirmed(app: "Notes", type: .text, last: SelectionRead(range: written, text: "marketing. Old p"), written: written, caretStep: false)
    XCTAssertEqual(error.errorName, "selectUnconfirmed")
    XCTAssertTrue(error.message.contains("The field reports \"marketing. Old p\" selected, where the selection was written."), error.message)
    XCTAssertTrue(error.message.contains("Do not type over this selection."))
    XCTAssertTrue(error.message.contains("never retry blindly"))
    XCTAssertFalse(error.message.contains("no new marketing"), "the requested text is not repeated")
    XCTAssertTrue(error.message.hasSuffix("click just before its first character, then press pressKey(\"shift+Right\") once per character (or, only if the requested text ends the line, pressKey(\"super+shift+Right\") once), and check the selection in a screenshot before typing over it (in rich text, the selected text getAXState() reports can be other text than is selected)."), error.message)
    let caret = selectUnconfirmed(app: "Notes", type: .cursorAfter, last: SelectionRead(range: NSRange(location: 9, length: 0), text: nil), written: NSRange(location: 8, length: 0), caretStep: true)
    XCTAssertTrue(caret.message.hasPrefix("The caret could not be confirmed"), caret.message)
    XCTAssertTrue(caret.message.contains("The field reports its caret at character 10."), caret.message)
    let caretText = selectUnconfirmed(app: "Notes", type: .cursorBefore, last: SelectionRead(range: written, text: "x", marker: "alic t"), written: written, caretStep: false)
    XCTAssertTrue(caretText.message.contains("so no caret was placed beside it"), caretText.message)
    XCTAssertTrue(caretText.message.contains("The field reports \"alic t\" selected"), "the marker text, where it differs, is the faithful one")
    let long = String(repeating: "word ", count: 40)
    let unmarked = selectUnconfirmed(app: "Safari", type: .text, last: SelectionRead(range: written, text: "no new marketing", markerUnread: true), written: written, caretStep: false)
    XCTAssertTrue(unmarked.message.contains("The field reports a selection where it was written, but does not give its text."), unmarked.message)
    XCTAssertFalse(unmarked.message.contains("no new marketing"), "AXSelectedText is not shown as what was selected")
    let cut = selectUnconfirmed(app: "Notes", type: .text, last: SelectionRead(range: NSRange(location: 0, length: 200), text: long), written: written, caretStep: false)
    XCTAssertTrue(cut.message.contains("…\" selected") || cut.message.contains("\"…"), cut.message)
  }
}
