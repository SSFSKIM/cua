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

// MARK: #715: the marker route (MarkerSelect.swift)

/// #715's fake rich text, as Chromium's or WebKit's text markers meet it (the spike's probe, run 50508425335): a document
/// of blocks (block 0 another field before this one, the rest the field's), places (block, offset) in UTF-16 units.
/// Chromium's marker text has no unit between blocks, so a block's end and the next block's start are two places zero
/// units apart, and a step over a block's last character lands at the next block's start; its reads give fresh markers
/// for the places written. WebKit's marker text shows one break between blocks, and its reads give back the markers
/// written. Every marker call is counted, and the field can turn into a password field after a number of
/// classifications (`closeAfter`). Every call that takes or gives a place in block 0 is logged (`reachedBefore`): block 0
/// stands for a password field before the editor in the same document.
final class FakeMarkerText {
  enum Kind { case chromium, webkit }
  /// `deep`: an item's first character given past its list marker (`deepItemStarts`). `lean`: the block whose line,
  /// paragraph and next line end the place reads, from its own (`stepBackReadsNext`, `stepBackReadsBefore`).
  /// `beyond`: a place at the field's end that the next element holds (`endMarkersBeyond`).
  struct Place: Equatable { var block: Int; var offset: Int; var deep = false; var lean = 0; var beyond = false }
  let kind: Kind
  let blocks: [[UInt16]]
  /// AXTextMarkerForIndex(i) gives the place at document offset i + drift (Chromium's drifts a unit between fields).
  var drift = 0
  /// AXTextMarkerForIndex gives a marker only every `stride` units (WebKit's index skips a list marker's units).
  var stride = 1
  /// AXIndexForTextMarker answers, counting `indexShift` units more than AXTextMarkerForIndex does (Chromium's and
  /// WebKit's two counts differ, run 50555244596).
  var indexes = true
  var indexShift = 0
  /// AXTextMarkerRangeForUnorderedTextMarkers gives the two markers back in document order (else as given).
  var ordersMarkers = true
  /// AXParagraphTextMarkerRangeForTextMarker and AXNextLineEndTextMarkerForTextMarker answer.
  var paragraphs = true
  var lineEnds = true
  /// WebKit's list markers by block ("2. "): in the marker text before the block's text, never in its value, its AX
  /// range or its index space; no place lies inside one, so a step from the item's start passes it with the first character, and a range
  /// from the item's start shows it (the spike's run 50514445235).
  var listMarkers: [Int: [UInt16]] = [:]
  /// WebKit: AXTextMarkerForIndex gives an item's first character past its list marker, its text from the field's start
  /// counting the marker and a range from it showing the marker as well.
  var deepItemStarts = false
  /// Chromium's steps back across a break, as run 50563083088 met them (a place zero units from the next block's start
  /// can read either block): one step back from the next block's start gives this block's last unit, read on the next
  /// block's line and paragraph (`stepBackReadsNext`); one step back onto a block's first unit gives it, read on the line
  /// before (`stepBackReadsBefore`). Neither moves where a write lands, nor what a selection reads back.
  var stepBackReadsNext = false
  var stepBackReadsBefore = false
  /// Chromium's markers made at the field's end (a line's or a paragraph's end, a step there, a selection read back
  /// there), as run 50567729408 met them with a password field right after the editor: the place of the next element's
  /// start, whose element (AXUIElementForTextMarker) is that one's. Only AXTextMarkerRangeForUIElement's end is the
  /// field's own. Every call that takes such a marker is logged (`reachedBeyond`).
  var endMarkersBeyond = false
  private(set) var reachedBeyond: [String] = []
  /// Classifications answered open before the field reads as a password field (nil: never).
  var closeAfter: Int?
  private(set) var classified = 0
  /// The marker calls (parameterized names, batches of markers, writes) that reached the field; those made while it read
  /// as a password field; those not right after a classification-only request of their own.
  private(set) var asked: [String] = []
  /// The calls that took a place in block 0, or a range with an end there, or gave one back.
  private(set) var reachedBefore: [String] = []
  private(set) var askedClosed = 0
  private(set) var askedUnclassified = 0
  private var justClassified = false
  private(set) var writes = 0
  /// Where a write lands (the app's own placement), and what the field holds selected.
  var landing: (Place, Place) -> (Place, Place) = { ($0, $1) }
  private(set) var selected: (Place, Place)?
  /// The batches that read the field's selection, and the AXSelectedTextRange the n-th of them serves given the field's
  /// own (nil: none served; another: a late click's caret). The field's own is in its marker text's units, and only
  /// while it holds the selection: AXFocused is true then alone.
  private(set) var selectionReads = 0
  var rangeServed: (Int, NSRange?) -> NSRange? = { $1 }
  /// AXFocused as reported, where not the field's own (true while it holds the selection).
  var focusedReported: Bool?
  private func holds(_ p: Place) -> Bool { p.block >= 1 && p.block <= lastField }
  private var writtenMarkers: (CFTypeRef, CFTypeRef)?
  private var generation = 0

  /// `after`: another element right after the field (a block past its last), outside it like block 0.
  init(_ kind: Kind, field: [String], before: String = "Title", after: String? = nil) {
    self.kind = kind
    blocks = ([before] + field + (after.map { [$0] } ?? [])).map { Array($0.utf16) }
    trailing = after != nil
  }
  let trailing: Bool
  /// The field's last block.
  var lastField: Int { blocks.count - 1 - (trailing ? 1 : 0) }
  /// Chromium's last line of an editor that another element follows, as run 50572997580 read it: its end past the
  /// editor's end (in the element after it), so neither the same place as the editor's end nor inside it.
  var lastLineEndsPast = false
  /// The calls that took a place in the element after the field (`after`).
  private(set) var reachedAfter: [String] = []

  /// Classifications after which the field reads open again (nil: never): a flip to secure and back.
  var reopenAfter: Int?
  var closed: Bool { closeAfter.map { classified > $0 && reopenAfter.map { r in classified <= r } ?? true } ?? false }
  /// The field's AXValue: blocks broken by one line break (Chromium) or two (WebKit); Chromium's shows an image (U+FFFC in
  /// the marker text) as two line breaks, WebKit's as nothing (`type-rich`, runs 50736702258 and 50747092073: "Logo  after
  /// image.").
  var value: String {
    blocks[1...lastField].map { block -> String in
      let units = kind == .chromium ? block.flatMap { $0 == 0xFFFC ? [UInt16(0x0A), 0x0A] : [$0] } : block.filter { $0 != 0xFFFC }
      return String(utf16CodeUnits: units, count: units.count)
    }.joined(separator: kind == .chromium ? "\n" : "\n\n")
  }
  /// The field's range space: the units its AXSelectedTextRange counts and its AXStringForRange reads. Chromium's is its
  /// marker text without the images; WebKit's selection counts its blocks as its markers do but no list marker and no
  /// inline image (the public AX range, not the marker text: `type-rich`, runs 50736702258 and 50747092073, 24 after
  /// "alpha" with a bulleted item before it, 338 right after the gate document's image with four list items before it,
  /// and the caret read alike either side of an image), while AXStringForRange reads its value.
  private var rangedUnits: [UInt16] { kind == .chromium ? fieldUnits.filter { $0 != 0xFFFC } : Array(value.utf16) }
  private func rangeOffset(_ p: Place) -> Int {
    let k = offset(p) - offset(Place(block: 1, offset: 0))
    let markers = kind == .webkit ? (1..<max(1, min(p.block + 1, lastField + 1))).reduce(0) { $0 + ($1 < p.block || p.offset > 0 || p.deep ? listMarker($1).count : 0) } : 0
    return k - fieldUnits[0..<max(0, min(k, fieldUnits.count))].filter { $0 == 0xFFFC }.count - markers
  }
  /// The field's own marker text.
  var markerText: String { String(utf16CodeUnits: fieldUnits, count: fieldUnits.count) }
  private var fieldUnits: [UInt16] { Array(allUnits[offset(Place(block: 1, offset: 0))..<offset(Place(block: lastField, offset: blocks[lastField].count))]) }
  private func listMarker(_ b: Int) -> [UInt16] { kind == .webkit ? listMarkers[b] ?? [] : [] }
  private var allUnits: [UInt16] { blocks.enumerated().flatMap { i, block -> [UInt16] in (kind == .webkit && i > 0 ? [0x0A] : []) + listMarker(i) + block } }

  // Places and offsets.
  func offset(_ p: Place) -> Int {
    (0..<p.block).reduce(0) { $0 + blocks[$1].count + listMarker($1).count + (kind == .webkit ? 1 : 0) }
      + (p.offset > 0 || p.deep ? listMarker(p.block).count : 0) + p.offset
  }
  /// Where a range from `p` starts reading: an item's start, list marker and all, for a deep place.
  private func textStart(_ p: Place) -> Int { p.deep ? offset(Place(block: p.block, offset: 0)) : offset(p) }
  /// Block `b`'s start in the index's space (no list markers).
  private func start(_ b: Int) -> Int { (0..<b).reduce(0) { $0 + blocks[$1].count + (kind == .webkit ? 1 : 0) } }
  /// A place's index (AXIndexForTextMarker): AXTextMarkerForIndex's inverse, without its drift.
  func index(of p: Place) -> Int { start(p.block) + p.offset }
  /// The place at index `g`, in the index's space (no list markers); at a block boundary in Chromium the next block's start.
  func place(at g: Int) -> Place? {
    guard g >= 0, g <= start(blocks.count - 1) + blocks[blocks.count - 1].count else { return nil }
    for b in blocks.indices.reversed() where start(b) <= g {
      let o = min(g - start(b), blocks[b].count)
      return Place(block: b, offset: o, deep: o == 0 && deepItemStarts && !listMarker(b).isEmpty)
    }
    return nil
  }
  private func unit(_ p: Place) -> Int { p.offset + 1 < blocks[p.block].count && UTF16.isLeadSurrogate(blocks[p.block][p.offset]) ? 2 : 1 }
  private func unitBefore(_ p: Place) -> Int { p.offset >= 2 && UTF16.isTrailSurrogate(blocks[p.block][p.offset - 1]) ? 2 : 1 }
  func next(_ p: Place) -> Place? {
    if p.deep { return next(Place(block: p.block, offset: 0)) }
    let end = blocks[p.block].count
    switch kind {
    case .chromium:
      if p.offset >= end { return p.block + 1 < blocks.count ? next(Place(block: p.block + 1, offset: 0)) : nil }
      if p.offset + unit(p) < end { return Place(block: p.block, offset: p.offset + unit(p)) }
      return p.block + 1 < blocks.count ? Place(block: p.block + 1, offset: 0) : Place(block: p.block, offset: end)
    case .webkit:
      if p.offset >= end { return p.block + 1 < blocks.count ? Place(block: p.block + 1, offset: 0) : nil }
      return Place(block: p.block, offset: p.offset + unit(p))
    }
  }
  func previous(_ p: Place) -> Place? {
    if p.deep { return previous(Place(block: p.block, offset: 0)) }
    if p.offset > 0 {
      let back = p.offset - unitBefore(p)
      return Place(block: p.block, offset: back, lean: kind == .chromium && stepBackReadsBefore && back == 0 && p.block > 1 ? -1 : 0)
    }
    guard p.block > 0 else { return nil }
    let end = blocks[p.block - 1].count
    return kind == .chromium ? Place(block: p.block - 1, offset: max(0, end - 1), lean: stepBackReadsNext ? 1 : 0) : Place(block: p.block - 1, offset: end)
  }
  /// The block a place's line and paragraph are read in.
  private func readBlock(_ p: Place) -> Int { p.lean == 0 ? p.block : min(max(1, p.block + p.lean), lastField) }
  func text(_ a: Place, _ b: Place) -> String {
    let (first, last) = offset(a) <= offset(b) ? (a, b) : (b, a)
    let (x, y) = (textStart(first), offset(last))
    return x < y ? String(utf16CodeUnits: Array(allUnits[x..<y]), count: y - x) : ""
  }

  // Markers: "m|block|offset|generation" strings, ranges two-marker arrays.
  func marker(_ p: Place, own: Bool = false) -> CFTypeRef {
    let p = endMarkersBeyond && !own && !p.beyond && p.block == lastField && p.offset == blocks[p.block].count
      ? Place(block: p.block, offset: p.offset, deep: p.deep, lean: p.lean, beyond: true) : p
    return "m|\(p.block)|\(p.offset)|\(generation)\(p.deep ? "|deep" : "")\(p.lean > 0 ? "|next" : p.lean < 0 ? "|before" : "")\(p.beyond ? "|beyond" : "")"
      as CFString
  }
  func place(_ marker: CFTypeRef?) -> Place? {
    guard let marker, CFGetTypeID(marker) == CFStringGetTypeID() else { return nil }
    let parts = (marker as! String).split(separator: "|")
    guard (4...7).contains(parts.count), parts[0] == "m", let b = Int(parts[1]), let o = Int(parts[2]) else { return nil }
    let flags = parts.dropFirst(4)
    return Place(block: b, offset: o, deep: flags.contains("deep"), lean: flags.contains("next") ? 1 : flags.contains("before") ? -1 : 0,
                 beyond: flags.contains("beyond"))
  }
  func ends(_ range: CFTypeRef?) -> (Place, Place)? {
    guard let range, CFGetTypeID(range) == CFArrayGetTypeID(), let pair = range as? [CFTypeRef], pair.count == 2,
          let a = place(pair[0]), let b = place(pair[1]) else { return nil }
    return (a, b)
  }
  static let symbols = SelectMarkerSymbols(markerTypeID: CFStringGetTypeID(), rangeTypeID: CFArrayGetTypeID(), create: { [$0, $1] as CFArray },
                                           start: { ($0 as! [CFTypeRef]).first }, end: { ($0 as! [CFTypeRef]).last })

  private func classification() -> AttributeRead {
    var read = AttributeRead()
    read.values[kAXRoleAttribute] = (closed ? kAXTextFieldRole : kAXTextAreaRole) as CFString
    if closed { read.values[kAXSubroleAttribute] = kAXSecureTextFieldSubrole as CFString } else { read.absent.insert(kAXSubroleAttribute) }
    return read
  }
  private func note(_ name: String) {
    asked.append(name)
    if closed { askedClosed += 1 }
    if !justClassified { askedUnclassified += 1 }
    justClassified = false
  }
  private func pastField(_ value: CFTypeRef?) -> Bool {
    guard trailing, let value else { return false }
    if let p = place(value) { return p.block > lastField }
    if let (a, b) = ends(value) { return a.block > lastField || b.block > lastField }
    return false
  }
  private func beyond(_ value: CFTypeRef?) -> Bool {
    guard let value else { return false }
    if let p = place(value) { return p.beyond }
    if let (a, b) = ends(value) { return a.beyond || b.beyond }
    return false
  }
  private func before(_ value: CFTypeRef?) -> Bool {
    guard let value else { return false }
    if let p = place(value) { return p.block == 0 }
    if let (a, b) = ends(value) { return a.block == 0 || b.block == 0 }
    return false
  }
  func parameterized(_ name: String, _ parameter: CFTypeRef) -> CFTypeRef? {
    note(name)
    let answer = answer(name, parameter)
    if before(parameter) || before(answer) { reachedBefore.append(name) }
    if beyond(parameter) { reachedBeyond.append(name) }
    if pastField(parameter) { reachedAfter.append(name) }
    return answer
  }
  private func answer(_ name: String, _ parameter: CFTypeRef) -> CFTypeRef? {
    let fieldEnd = Place(block: lastField, offset: blocks[lastField].count)
    switch name {
    case "AXTextMarkerRangeForUIElement": return [marker(Place(block: 1, offset: 0)), marker(fieldEnd, own: true)] as CFArray
    case "AXStringForTextMarkerRange": return ends(parameter).map { text($0.0, $0.1) as CFString }
    case "AXNextTextMarkerForTextMarker": return place(parameter).flatMap(next).map { marker($0) }
    case "AXPreviousTextMarkerForTextMarker": return place(parameter).flatMap(previous).map { marker($0) }
    case "AXTextMarkerForIndex": return (parameter as? NSNumber).flatMap { place(at: ($0.intValue + drift) / stride * stride) }.map { marker($0) }
    case "AXIndexForTextMarker": return indexes ? place(parameter).map { NSNumber(value: index(of: $0) + indexShift) } : nil
    // The element a place lies in: "el|<block>" (block 0 another field's, the rest this field's).
    case "AXUIElementForTextMarker": return place(parameter).map { "el|\($0.beyond ? -1 : $0.block)" as CFString }
    case "AXParagraphTextMarkerRangeForTextMarker", "AXLineTextMarkerRangeForTextMarker":
      guard name == "AXLineTextMarkerRangeForTextMarker" || paragraphs, let p = place(parameter) else { return nil }
      let b = readBlock(p)
      let past = name == "AXLineTextMarkerRangeForTextMarker" && lastLineEndsPast && trailing && b == lastField
      return [marker(Place(block: b, offset: 0)), marker(past ? Place(block: b + 1, offset: min(1, blocks[b + 1].count)) : Place(block: b, offset: blocks[b].count))]
        as CFArray
    case "AXNextLineEndTextMarkerForTextMarker":
      guard lineEnds, let p = place(parameter) else { return nil }
      let b = readBlock(p)
      return marker(Place(block: b, offset: blocks[b].count))
    case "AXLengthForTextMarkerRange": return ends(parameter).map { NSNumber(value: abs(offset($0.1) - offset($0.0))) }
    case kAXStringForRangeParameterizedAttribute:
      var r = CFRange()
      guard CFGetTypeID(parameter) == AXValueGetTypeID(), AXValueGetValue(parameter as! AXValue, .cfRange, &r) else { return nil }
      let units = rangedUnits
      guard r.location >= 0, r.length >= 0, r.location + r.length <= units.count else { return nil }  // refused past its end
      return String(utf16CodeUnits: Array(units[r.location..<(r.location + r.length)]), count: r.length) as CFString
    case "AXTextMarkerRangeForUnorderedTextMarkers":
      guard let pair = parameter as? [CFTypeRef], pair.count == 2, let a = place(pair[0]), let b = place(pair[1]) else { return nil }
      return (!ordersMarkers || offset(a) <= offset(b) ? [pair[0], pair[1]] : [pair[1], pair[0]]) as CFArray
    default: return nil
    }
  }
  func batch(_ names: [String]) -> AttributeRead? {
    var read = classification()
    // A batch carries its own classification: one the field answers closed is that classification, its values dropped.
    if names.contains(where: { !classifyingAttributes.contains($0) }), !closed { note("batch") }
    if names.contains(selectedTextMarkerRangeAttribute) { selectionReads += 1 }
    let holding = selected.map { holds($0.0) && holds($0.1) } ?? false
    let focused = focusedReported ?? holding
    for name in names where !classifyingAttributes.contains(name) {
      switch name {
      case selectedTextMarkerRangeAttribute:
        guard let (a, b) = selected else { read.absent.insert(name); continue }
        if kind == .webkit, let writtenMarkers { read.values[name] = [writtenMarkers.0, writtenMarkers.1] as CFArray; continue }
        generation += 1  // Chromium: other markers for the same places
        read.values[name] = [marker(a), marker(b)] as CFArray
      case kAXSelectedTextRangeAttribute:
        let own = selected.flatMap { holding ? NSRange(location: rangeOffset($0.0), length: rangeOffset($0.1) - rangeOffset($0.0)) : nil }
        guard let range = rangeServed(selectionReads, own) else { continue }
        read.values[name] = axRangeValue(CFRange(location: range.location, length: range.length))
      case kAXFocusedAttribute: read.values[name] = focused ? kCFBooleanTrue : kCFBooleanFalse
      default: read.absent.insert(name)
      }
    }
    return read
  }
  func write(_ range: CFTypeRef) -> AXError {
    note("write")
    writes += 1
    guard let (a, b) = ends(range) else { return .illegalArgument }
    // The field's own selection holds the places written, read on their own lines.
    let own = { (p: Place) in Place(block: p.block, offset: p.offset, deep: p.deep) }  // `beyond` and `lean` dropped
    selected = landing(own(a), own(b))
    if let pair = range as? [CFTypeRef], selected! == (a, b) { writtenMarkers = (pair[0], pair[1]) } else { writtenMarkers = nil }
    return .success
  }

  var ax: MarkerAX {
    MarkerAX(element: "field" as CFString, classify: { [self] in classified += 1; justClassified = !closed; return classification() },
             parameterized: { [self] in parameterized($0, $1) }, batch: { [self] names in
               if names.contains(where: { !classifyingAttributes.contains($0) }) { classified += 1 }
               return batch(names)
             }, symbols: Self.symbols, contains: { [self] element in
               guard CFGetTypeID(element) == CFStringGetTypeID(), let block = Int((element as! String).dropFirst(3)) else { return false }
               return block >= 1 && block <= lastField
             })
  }
}

extension SelectTextReadbackTests {
  /// The probe's document, as the spike's run 50508425335 read it.
  private var markerDoc: [String] {
    ["Quarterly plan", "We keep the core team and ship on time.", "Note: keep the budget flat.", "Then we ship no new marketing. Old plans retire.",
     "1. alpha step", "2. beta step", "Item", "Item", "price 100 and \u{1F44D}\u{1F3FD} thumbs"]
  }

  /// The route run end to end on a fake: the request found in the field's value as select_text finds it, planned over the
  /// field's marker text, then built, written and read back. -> the outcome, or nil when it did not plan.
  private func route(_ fake: FakeMarkerText, _ text: String, prefix: String = "", suffix: String = "", type: TextSelectionType = .text,
                     stillPlanned: () throws -> Bool = { true }, handOff: (NSRange) -> Void = { _ in }) throws -> MarkerRouteOutcome? {
    guard let found = textMatch(of: text, prefix: prefix, suffix: suffix, markdown: nil, plain: fake.value),
          let plan = markerPlan(found.range, source: Array(fake.value.utf16), marker: Array(fake.markerText.utf16),
                                engine: fake.kind == .chromium ? .chromium : .other) else { return nil }
    var clock = 0.0
    return try runMarkerRoute(plan, type: type, field: MarkerField(fake.ax), write: { fake.write($0) }, now: { clock }, sleep: { clock += $0 },
                              stillPlanned: stillPlanned, handOff: handOff)
  }
  private func check(_ outcome: MarkerRouteOutcome?) -> SelectionCheck? {
    if case let .answered(check, _, _, _, _, _, _, _) = outcome { return check }
    return nil
  }
  private func record(_ outcome: MarkerRouteOutcome?) -> MarkerSelectRecord? {
    switch outcome {
    case let .answered(_, record, _, _, _, _, _, _): return record
    case let .unbuilt(record), let .writeRefused(record): return record
    case nil: return nil
    }
  }
  private typealias Place = FakeMarkerText.Place

  // The alignment and the plan.

  func testTheValueAlignsWithEachEnginesMarkerText() {
    // Chromium (run 50508425335): no unit between blocks in the marker text, an image as U+FFFC where the value shows two
    // breaks, list markers in both.
    let value = "plan\n1. beta step\nLogo \n\n after", marker = "plan1. beta stepLogo \u{FFFC} after"
    let alignment = markerAlignment(source: Array(value.utf16), marker: Array(marker.utf16), engine: .chromium)!
    XCTAssertEqual(alignment.map[5], 4, "the list item's first unit, past the uncounted break")
    XCTAssertTrue(alignment.passed.isEmpty)
    XCTAssertEqual(alignment.map[value.utf16.count - 5], marker.utf16.count - 5, "after the image")
    // WebKit: one break where the value shows two, list markers the value does not show, an image the value does not show.
    let wk = "plan\n\nbeta step\n\nLogo  after", wkMarker = "plan\n2. beta step\nLogo \u{FFFC} after"
    let w = markerAlignment(source: Array(wk.utf16), marker: Array(wkMarker.utf16), engine: .other)!
    XCTAssertEqual(w.passed, [5..<8], "\"2. \" passed over")
    XCTAssertEqual(w.map[6], 8)
    func aligned(_ v: String, _ m: String, _ engine: PageEngine) -> MarkerAlignment? { markerAlignment(source: Array(v.utf16), marker: Array(m.utf16), engine: engine) }
    for engine in [PageEngine.chromium, .other] {
      XCTAssertNil(aligned("plan\n\nbeta", "plan\nbeta x", engine), "both sides consumed whole")
      XCTAssertNil(aligned("a b", "ab", engine), "a text unit the marker text does not show")
      XCTAssertNil(aligned("ab\ncd", "ab\nxxxxxxxxxcd", engine), "no more than a list marker's length")
      XCTAssertNotNil(aligned("100 USD", "100\u{A0}USD", engine), "a no-break space as a space")
      // Words the marker text shows and the value does not are no list marker (the high review of 3a745f14..3eb958a7).
      XCTAssertNil(aligned("x\n\nB", "x\nnot B", engine), "\"not \" is no list marker")
      XCTAssertNil(aligned("x\nB", "xnot B", engine))
      XCTAssertNil(aligned("x\n\nB", "x\n1. C", engine), "a list marker before other text")
    }
    // Only WebKit's lists show a marker the value does not, at an item's start, and the whole item must follow it.
    XCTAssertNil(aligned("x\n2 of 3", "x2. 2 of 3", .chromium), "Chromium's value shows its list markers: none passed over")
    XCTAssertEqual(aligned("x\n\n2 of 3", "x\n2. 2 of 3", .other)?.passed, [2..<5], "\"2. \" before \"2 of 3\", whatever the item's first character")
    XCTAssertEqual(aligned("x\n\n2. Foo", "x\n2. 2. Foo", .other)?.passed, [2..<5], "an item whose own text begins like a list marker")
    XCTAssertEqual(aligned("x\n\n1. Foo", "x\n1. Foo", .other)?.passed, [], "a paragraph that begins so, with no list")
    XCTAssertNil(aligned("ab", "a1. b", .other), "never inside a block")
    XCTAssertNil(aligned("x\n\n2 of 3 more", "x\n2. 2 of 3", .other), "the item's text, whole")
  }

  func testThePlanPlacesTheEdgesAndWhatTheySitBeside() {
    let value = "We ship.\nbeta step\nLogo \n\n after", marker = "We ship.beta stepLogo \u{FFFC} after"
    func plan(_ text: String) -> MarkerPlan { markerPlan(textMatch(of: text, prefix: "", suffix: "", markdown: nil, plain: value)!.range,
                                                         source: Array(value.utf16), marker: Array(marker.utf16), engine: .chromium)! }
    let end = plan("beta step")
    XCTAssertEqual([end.start, end.end], [8, 17])
    XCTAssertTrue(end.endAfter && end.endBeside && end.endAtUncountedBreak, "a Chromium block's end: no unit for its break")
    XCTAssertTrue(end.startBeside, "the block's start")
    XCTAssertEqual(end.wanted, "beta step")
    let mid = plan("ship")
    XCTAssertFalse(mid.startBeside || mid.endBeside)
    let fromBreak = plan("\nbeta")
    XCTAssertTrue(fromBreak.startAfter && fromBreak.startAtUncountedBreak)
    XCTAssertEqual(fromBreak.start, 8, "right after the previous block's last unit")
    XCTAssertTrue(plan("Logo ").beforeObject, "an end right before the image")
    XCTAssertFalse(plan("Logo").beforeObject)
    XCTAssertFalse(plan(" after").beforeObject)
    // WebKit's list item: the marker text shows "2. " before the item's text, which a range from the item's start reads.
    let wk = "x\n\nbeta step", wkMarker = "x\n2. beta step"
    let listed = markerPlan(NSRange(location: 3, length: 4), source: Array(wk.utf16), marker: Array(wkMarker.utf16), engine: .other)!
    XCTAssertEqual(listed.listMarker, 3)
    XCTAssertEqual(listed.listed, "2. beta")
    XCTAssertFalse(listed.endAtUncountedBreak, "WebKit counts its breaks")
    // A match that takes part of a run of breaks: two hard breaks in one block, shown in both texts, are not planned with
    // one of them (the edge would go past the other); WebKit's block break, two in its value, one in its marker text, is.
    let brs = "one\n\ntwo\ntail", brsMarker = "one\n\ntwotail"
    func part(_ location: Int, _ length: Int, _ engine: PageEngine = .chromium, _ v: String = brs, _ m: String = brsMarker) -> MarkerPlan? {
      markerPlan(NSRange(location: location, length: length), source: Array(v.utf16), marker: Array(m.utf16), engine: engine)
    }
    XCTAssertNil(part(0, 4), "\"one\" and one of its two breaks")
    XCTAssertNil(part(4, 4), "one break and \"two\"")
    XCTAssertEqual(part(0, 5)?.wanted, "one\n\n", "both breaks")
    XCTAssertEqual(part(3, 5)?.wanted, "\n\ntwo")
    XCTAssertNil(part(0, 4, .other), "in WebKit as well")
    let block = "flat.\n\nThen", blockMarker = "flat.\nThen"
    XCTAssertEqual(part(0, 6, .other, block, blockMarker)?.wanted, "flat.\n", "WebKit's block break, from either of its breaks")
    XCTAssertEqual(part(6, 5, .other, block, blockMarker)?.wanted, "\nThen")
    XCTAssertNil(part(0, 6, .chromium, block, blockMarker), "two breaks for one is a block break only in WebKit")
  }

  func testTheRouteIsTakenOnlyWhereTheMarkerTextIsNotTheValue() throws {
    let fake = FakeMarkerText(.chromium, field: markerDoc)
    let found = textMatch(of: "beta step", prefix: "", suffix: "", markdown: nil, plain: fake.value)!
    let plan = { (engine: PageEngine, settable: Bool, plain: String?, type: TextSelectionType) in
      try markerRoutePlan(engine: engine, symbols: FakeMarkerText.symbols, settable: { settable }, field: { MarkerField(fake.ax) }, found: found,
                          plain: plain, attributed: nil, type: type, refuseBeforeObject: { selectBeforeObjectRefused(app: "Chrome", type: type) })
    }
    XCTAssertNotNil(try plan(.chromium, true, fake.value, .text).route)
    XCTAssertNotNil(try plan(.other, true, fake.value, .text).route, "a WebKit page")
    XCTAssertEqual(try plan(.gecko, true, fake.value, .text).absence, .outOfScope, "Firefox is out")
    XCTAssertEqual(try plan(.chromium, false, fake.value, .text).absence, .noMarkers)
    XCTAssertEqual(try plan(.chromium, true, fake.markerText, .text).absence, .plain, "an input's or a text area's marker text is its value")
    XCTAssertEqual(try markerRoutePlan(engine: .chromium, symbols: nil, settable: { true }, field: { nil }, found: found, plain: fake.value, attributed: nil,
                                       type: .text, refuseBeforeObject: { selectTextSecure }).absence, .outOfScope, "no marker functions")
    // Chromium's end right before an image stays refused, before anything is written; a caret before the text is not.
    let image = FakeMarkerText(.chromium, field: ["Logo \u{FFFC} after"])
    let logo = TextMatch(range: NSRange(location: 0, length: 5), text: "Logo ")
    let imagePlan = { (engine: PageEngine, type: TextSelectionType) in
      try markerRoutePlan(engine: engine, symbols: FakeMarkerText.symbols, settable: { true }, field: { MarkerField(image.ax) }, found: logo,
                          plain: "Logo \n\n after", attributed: nil, type: type, refuseBeforeObject: { selectBeforeObjectRefused(app: "Chrome", type: type) })
    }
    XCTAssertThrowsError(try imagePlan(.chromium, .text)) { XCTAssertEqual(($0 as? EngineError)?.errorName, "selectionNotSettable") }
    XCTAssertThrowsError(try imagePlan(.chromium, .cursorAfter))
    XCTAssertNotNil(try imagePlan(.chromium, .cursorBefore).route)
    XCTAssertNotNil(try imagePlan(.other, .text).route, "WebKit's end before an image is built and read back")
    XCTAssertEqual(image.writes, 0)
  }

  // The walk.

  func testTheIndexsNearestMarkerIsWalkedToTheOffset() throws {
    // The field's own index is only the search's first guess: AXIndexForTextMarker's count can differ from the index's.
    for (drift, shift) in [(0, 0), (1, 0), (-1, 0), (3, 0), (-6, 0), (0, 40), (0, -40), (1, 400)] {
      let fake = FakeMarkerText(.chromium, field: markerDoc)
      fake.drift = drift
      fake.indexShift = shift
      let field = MarkerField(fake.ax)
      XCTAssertNotNil(try field.fieldRange())
      XCTAssertTrue(try field.establishOrder())
      let locator = try XCTUnwrap(try MarkerLocator(field: field, count: fake.markerText.utf16.count))
      let k = (fake.markerText as NSString).range(of: "core team").location
      let at = try locator.at(k)
      XCTAssertEqual(fake.place(at), Place(block: 2, offset: 12), "drift \(drift), shift \(shift)")
      let first = locator.probes
      XCTAssertLessThanOrEqual(first, shift == 0 ? 12 : 24, "drift \(drift), shift \(shift): galloping, not a sweep")
      XCTAssertEqual(fake.place(try locator.reach(k + 9)), Place(block: 2, offset: 21), "drift \(drift), shift \(shift)")
      XCTAssertLessThanOrEqual(locator.probes - first, 8, "drift \(drift), shift \(shift): the search starts again where the index counts the field")
      XCTAssertLessThanOrEqual(locator.steps, 2, "drift \(drift)")
      XCTAssertEqual(try locator.at(0).flatMap(fake.place), Place(block: 1, offset: 0), "the field's own start")
      XCTAssertNil(try locator.at(fake.markerText.utf16.count + 1))
    }
  }

  func testAWalkOrSearchPastItsBoundGivesUp() throws {
    let locator = { (fake: FakeMarkerText) throws -> MarkerLocator in
      let field = MarkerField(fake.ax)
      _ = try field.fieldRange()
      _ = try field.establishOrder()
      return try XCTUnwrap(try MarkerLocator(field: field, count: fake.markerText.utf16.count))
    }
    // Every index past the document's end: the search halves down to the field's start within its bound, and the walk
    // from there passes its own.
    let past = FakeMarkerText(.chromium, field: markerDoc)
    past.drift = 10_000
    let searched = try locator(past)
    XCTAssertThrowsError(try searched.at(120)) { XCTAssertTrue($0 is MarkerNotLocated) }
    XCTAssertLessThanOrEqual(searched.probes, 16)
    // An index with a marker only every 64 units: the walk from its nearest marker would pass its bound.
    let sparse = FakeMarkerText(.chromium, field: markerDoc)
    sparse.stride = 64
    let walked = try locator(sparse)
    XCTAssertThrowsError(try walked.at(120)) { XCTAssertTrue($0 is MarkerNotLocated) }
    XCTAssertEqual(walked.steps, MarkerLocator.stepLimit)
    let outcome = try route(sparse, "no new marketing")
    guard case .unbuilt = outcome else { return XCTFail("\(String(describing: outcome))") }
    XCTAssertEqual(record(outcome)?.miss, .bound)
    XCTAssertEqual(sparse.writes, 0, "nothing written when no edge is found")
    let near = FakeMarkerText(.chromium, field: markerDoc)
    near.stride = 8
    XCTAssertEqual(check(try route(near, "no new marketing")), .confirmed, "a walk within its bound")
  }

  // The block-end rule.

  func testAChromiumBlocksEndIsTheParagraphsEndNeverOneStepOn() throws {
    let fake = FakeMarkerText(.chromium, field: markerDoc)
    let outcome = try route(fake, "beta step")
    XCTAssertEqual(check(outcome), .confirmed)
    XCTAssertEqual(fake.selected?.1, Place(block: 6, offset: 12), "the item's own end, not the next block's start")
    XCTAssertEqual(record(outcome)?.endBuilt, .paragraphEnd)
    XCTAssertEqual(record(outcome)?.confirmedBy, .zeroLine, "Chromium gives other markers: zero length and the line")
    // A caret after a paragraph's end, and a start at a block break.
    let caret = FakeMarkerText(.chromium, field: markerDoc)
    XCTAssertEqual(check(try route(caret, "flat.", type: .cursorAfter)), .confirmed)
    XCTAssertEqual(caret.selected.map { [$0.0, $0.1] }, [Place(block: 3, offset: 27), Place(block: 3, offset: 27)])
    let start = FakeMarkerText(.chromium, field: markerDoc)
    XCTAssertEqual(check(try route(start, "\nThen")), .confirmed)
    XCTAssertEqual(start.selected?.0, Place(block: 3, offset: 27), "from the previous block's end, so the break is taken")
    // Without the paragraph's end, the line's end; with neither, nothing is built: a step there is the next block's start.
    let lines = FakeMarkerText(.chromium, field: markerDoc)
    lines.paragraphs = false
    XCTAssertEqual(check(try route(lines, "beta step")), .confirmed)
    XCTAssertEqual(lines.selected?.1, Place(block: 6, offset: 12))
    let neither = FakeMarkerText(.chromium, field: markerDoc)
    neither.paragraphs = false
    neither.lineEnds = false
    let unbuilt = try route(neither, "beta step")
    guard case .unbuilt = unbuilt else { return XCTFail("built a step at an uncounted break") }
    XCTAssertEqual(record(unbuilt)?.miss, .end)
    XCTAssertEqual(neither.writes, 0)
    // A surrogate pair at a paragraph's end.
    let pair = FakeMarkerText(.chromium, field: markerDoc)
    XCTAssertEqual(check(try route(pair, "\u{1F44D}\u{1F3FD} thumbs")), .confirmed)
    XCTAssertEqual(pair.selected?.1, Place(block: 9, offset: 25))
  }

  func testWebKitsRichTextIsConfirmedByTheMarkersWritten() throws {
    let fake = FakeMarkerText(.webkit, field: markerDoc)
    let outcome = try route(fake, "beta step")
    XCTAssertEqual(check(outcome), .confirmed)
    XCTAssertEqual(record(outcome)?.confirmedBy, .identity)
    XCTAssertEqual(fake.selected.map { [$0.0, $0.1] }, [Place(block: 6, offset: 3), Place(block: 6, offset: 12)])
    // The same words at another place: the repeat is told apart by position.
    let repeated = FakeMarkerText(.webkit, field: markerDoc)
    XCTAssertEqual(check(try route(repeated, "Item", suffix: "\n\nprice")), .confirmed)
    XCTAssertEqual(repeated.selected?.0, Place(block: 8, offset: 0))
  }

  func testAOneUnitChromiumBlockIsReadOnItsOwnLine() throws {
    // A step past a block's only character is the next block's start (the medium review of 3a745f14..62c445a6): the
    // line an edge before it reads back on is taken one step back from there.
    for (field, text, block) in [(["A", "Next"], "A", 1), (["\u{1F4A1}", "Next"], "\u{1F4A1}", 1), (["Para one", "B", "Tail"], "one\n", 2)] {
      let fake = FakeMarkerText(.chromium, field: field)
      let outcome = try route(fake, text)
      XCTAssertEqual(check(outcome), .confirmed, "\(text): \(String(describing: record(outcome)))")
      XCTAssertEqual(record(outcome)?.confirmedBy, .zeroLine, text)
      XCTAssertEqual(text == "one\n" ? fake.selected?.1 : fake.selected?.0, Place(block: block, offset: 0), text)
    }
  }

  func testAWebKitListItemsFirstCharacterStartsTheSelectionWithTheItemsMarkerText() throws {
    // WebKit's lists (run 50523488017: a request starting at an item's first character built nothing): the marker text
    // shows "2. " the value does not, a range from the item's start shows it too, and no place lies inside it.
    let list = ["Quarterly plan", "First item with italic text", "Second item and more", "Then we ship.", "alpha step", "beta step", "After."]
    let markers: [Int: [UInt16]] = [2: Array("\u{2022} ".utf16), 3: Array("\u{2022} ".utf16), 5: Array("1. ".utf16), 6: Array("2. ".utf16)]
    for deep in [false, true] {
      for (text, block, type) in [("beta step", 6, TextSelectionType.text), ("Second item", 3, .text), ("alpha", 5, .text), ("beta", 6, .cursorBefore),
                                  ("step", 5, .text)] {
        let fake = FakeMarkerText(.webkit, field: list)
        fake.listMarkers = markers
        fake.deepItemStarts = deep
        let outcome = try route(fake, text, suffix: text == "step" ? "\n\nbeta" : "", type: type)
        let at = "\(text) (\(type)), the index's item start \(deep ? "past" : "before") its marker"
        XCTAssertEqual(check(outcome), .confirmed, "\(at): \(String(describing: record(outcome)))")
        XCTAssertEqual(record(outcome)?.confirmedBy ?? record(outcome)?.caretBy, .identity, at)
        XCTAssertEqual(fake.selected?.0.block, block, at)
        XCTAssertEqual(fake.selected?.0.offset, text == "step" ? 6 : 0, at)
        if text != "step" { XCTAssertEqual(record(outcome)?.startBuilt, deep ? .located : .stepBack, at) }
      }
    }
    // Text that ends at an item's start is not its marker's: the item before's end.
    let fake = FakeMarkerText(.webkit, field: list)
    fake.listMarkers = markers
    XCTAssertEqual(check(try route(fake, "ship.\n\nalpha")), .confirmed)
    // Found first in the attributed string, which shows the list markers as the marker text does (run 50534641463): the
    // value's alignment still says the item's marker is there.
    for (text, block, listMarker) in [("beta step", 6, 3), ("Second item", 3, 2)] {
      let found = FakeMarkerText(.webkit, field: list)
      found.listMarkers = markers
      let attributed = found.markerText
      let match = textMatch(of: text, prefix: "", suffix: "", markdown: (attributed, Array(0..<attributed.utf16.count)), plain: found.value)!
      XCTAssertTrue(match.markdown)
      let planned = try markerRoutePlan(engine: .other, symbols: FakeMarkerText.symbols, settable: { true }, field: { MarkerField(found.ax) }, found: match,
                                        plain: found.value, attributed: attributed, type: .text, refuseBeforeObject: { selectTextSecure })
      let route = try XCTUnwrap(planned.route, "\(text): \(String(describing: planned.absence))")
      XCTAssertEqual(route.plan.listMarker, listMarker, "\(text): \"2. \" or \"\u{2022} \"")
      var clock = 0.0
      let outcome = try runMarkerRoute(route.plan, type: .text, field: route.field, write: { found.write($0) }, now: { clock }, sleep: { clock += $0 })
      XCTAssertEqual(check(outcome), .confirmed, "\(text): \(String(describing: record(outcome)))")
      XCTAssertEqual(found.selected?.0, Place(block: block, offset: 0), text)
    }
  }

  // The read-back's rules.

  func testAChromiumEndThatLandsAtTheNextBlocksStartIsNeverConfirmed() throws {
    // The app moves the written end to the next block's start: the same marker-text offset, the same text.
    let fake = FakeMarkerText(.chromium, field: markerDoc)
    fake.landing = { a, b in (a, b.offset == fake.blocks[b.block].count && b.block + 1 < fake.blocks.count ? Place(block: b.block + 1, offset: 0) : b) }
    let outcome = try route(fake, "beta step")
    XCTAssertEqual(check(outcome), .mismatch)
    if case let .answered(_, _, judgement, _, _, _, _, _) = outcome { XCTAssertTrue(judgement.elsewhere, "the text read right, its place not") }
    // Two lines that read alike on either side of a break ("Item", "Item"): the line is compared by position.
    let alike = FakeMarkerText(.chromium, field: markerDoc)
    alike.landing = fake.landing
    XCTAssertEqual(check(try route(alike, "Item", suffix: "\nItem")), .mismatch)
    // Other text selected, an old selection read before the new one, a field that stops showing markers.
    let other = FakeMarkerText(.chromium, field: markerDoc)
    other.landing = { a, b in (Place(block: a.block, offset: a.offset + 1), Place(block: b.block, offset: b.offset + 1)) }
    XCTAssertEqual(check(try route(other, "core team")), .mismatch)
  }

  func testTheReadBackJudgesTextThenPlace() throws {
    let fake = FakeMarkerText(.chromium, field: markerDoc)
    let field = MarkerField(fake.ax)
    _ = try field.fieldRange()
    XCTAssertTrue(try field.establishOrder())
    let a = fake.marker(Place(block: 2, offset: 12)), b = fake.marker(Place(block: 2, offset: 21))
    // Chromium's reads: other markers ("m|block|offset|99") for the places.
    let fresh = { (p: Place) in "m|\(p.block)|\(p.offset)|99" as CFString }
    let read = { (s: Place, e: Place) in MarkerSelectionRead(range: nil, selection: [fresh(s), fresh(e)] as CFArray, start: fresh(s), end: fresh(e)) }
    let judge = { (r: MarkerSelectionRead, expected: String?) in
      try judgeMarkerRead(r, start: a, end: b, expected: expected, startBeside: false, endBeside: false, startLine: nil, endLine: nil, field: field)
    }
    XCTAssertEqual(try judge(read(Place(block: 2, offset: 12), Place(block: 2, offset: 21)), "core team").by, .zero)
    XCTAssertEqual(try judge(read(Place(block: 2, offset: 13), Place(block: 2, offset: 22)), "core team").check, .mismatch, "other text")
    XCTAssertEqual(try judge(MarkerSelectionRead(), "core team").check, .unread, "no selected range read")
    XCTAssertEqual(try judge(MarkerSelectionRead(absent: true), "core team").check, .mismatch, "a field that says it has none")
    // An edge beside a break with no line read is confirmed only by the markers written.
    let beside = try judgeMarkerRead(read(Place(block: 2, offset: 12), Place(block: 2, offset: 21)), start: a, end: b, expected: "core team",
                                     startBeside: true, endBeside: false, startLine: nil, endLine: nil, field: field)
    XCTAssertEqual(beside.check, .mismatch)
    let same = try judgeMarkerRead(MarkerSelectionRead(range: nil, selection: [a, b] as CFArray, start: a, end: b), start: a, end: b, expected: "core team",
                                   startBeside: true, endBeside: false, startLine: nil, endLine: nil, field: field)
    XCTAssertEqual(same.by, .identity)
    // The poll: an old selection, then the new one; a read that never shows the request answers a mismatch, never unread.
    var reads = [MarkerSelectionRead(range: nil, selection: [b, b] as CFArray, start: b, end: b), read(Place(block: 2, offset: 12), Place(block: 2, offset: 21))]
    var clock = 0.0
    let polled = try awaitMarkerSelection(judge: { try judge($0, "core team") }, read: { reads.count > 1 ? reads.removeFirst() : reads[0] }, now: { clock }, sleep: { clock += $0 })
    XCTAssertEqual(polled.judgement.check, .confirmed)
    XCTAssertEqual(polled.reads, 2)
    let none = FakeMarkerText(.chromium, field: markerDoc)
    none.landing = { _, _ in (Place(block: 1, offset: 0), Place(block: 1, offset: 0)) }
    let outcome = try route(none, "core team")
    XCTAssertEqual(check(outcome), .mismatch, "no ok with a note on this route")
  }

  // Privacy (ruling 1ea561bc:824 as the #715 entry narrows it).

  func testAFieldThatTurnsSecureMidSequenceStopsTheRouteAtOnce() throws {
    // The whole route's classifications counted, then the field closed after each count in turn.
    let probe = FakeMarkerText(.chromium, field: markerDoc)
    XCTAssertEqual(check(try route(probe, "beta step")), .confirmed)
    let total = probe.classified
    XCTAssertGreaterThan(total, 10)
    XCTAssertEqual(probe.askedUnclassified, 0, "every marker call right after a classification of its own")
    let writeAt = probe.asked.firstIndex(of: "write")!
    // And a flip for one classification only: the field that reads open again right after is asked nothing more.
    for (n, reopen) in (0..<total).flatMap({ n in [(n, false), (n, true)] }) {
      let fake = FakeMarkerText(.chromium, field: markerDoc)
      fake.closeAfter = n
      if reopen { fake.reopenAfter = n + 1 }
      let at = "closed after \(n)\(reopen ? ", open again after the next" : "")"
      XCTAssertThrowsError(try route(fake, "beta step"), at) { XCTAssertTrue($0 is MarkerFieldClosed, "\($0)") }
      XCTAssertEqual(fake.askedClosed, 0, "\(at): no marker call once the field reads as a password field")
      XCTAssertEqual(fake.askedUnclassified, 0, at)
      XCTAssertEqual(fake.classified, n + 1, "\(at): nothing asked of the field after the classification that found it closed")
      if fake.asked.count <= writeAt { XCTAssertEqual(fake.writes, 0, "\(at): nothing written") }
    }
  }

  func testAClosedFieldNeverReachesMarkerCodeAndTheRecordHoldsNoMarker() throws {
    let fake = FakeMarkerText(.chromium, field: markerDoc)
    fake.closeAfter = 0
    let found = textMatch(of: "beta step", prefix: "", suffix: "", markdown: nil, plain: fake.value)!
    XCTAssertThrowsError(try markerRoutePlan(engine: .chromium, symbols: FakeMarkerText.symbols, settable: { true }, field: { MarkerField(fake.ax) }, found: found,
                                             plain: fake.value, attributed: nil, type: .text, refuseBeforeObject: { selectTextSecure })) {
      XCTAssertEqual(($0 as? EngineError)?.message, selectTextSecure.message, "refused as a password field before anything is written")
    }
    XCTAssertTrue(fake.asked.isEmpty)
    // A confirmed route's record: offsets, kinds and counts, never a marker or a text.
    let open = FakeMarkerText(.chromium, field: markerDoc)
    let outcome = try route(open, "no new marketing")
    XCTAssertEqual(check(outcome), .confirmed)
    let wire = String(describing: SelectReadbackRecord(written: nil, check: .confirmed, reads: 2, ms: 20, lastRange: nil, markers: record(outcome)).wire)
    XCTAssertFalse(wire.contains("m|"), wire)
    XCTAssertFalse(wire.contains("marketing"), wire)
    XCTAssertTrue(wire.contains("markers"), wire)
  }

  // The high review of 3a745f14..3eb958a7.

  func testARequestIsFoundAgainInTheTextTheFocusRendered() throws {
    // The focus rendered the blocks anew: Chromium's marker text shows no block break, so "XAB", "B" and "XA", "BB" both
    // read "XABB", and the route's own check of its marker text cannot tell them apart; the value can.
    let old = FakeMarkerText(.chromium, field: ["XAB", "B"]), new = FakeMarkerText(.chromium, field: ["XA", "BB"])
    XCTAssertEqual(old.markerText, new.markerText)
    let then: SelectionSearchText = (old.value, nil, nil)
    XCTAssertNil(try refound("B\nB", prefix: "", suffix: "", then: then, now: then), "the same text: the plan stands")
    XCTAssertThrowsError(try refound("B\nB", prefix: "", suffix: "", then: then, now: (new.value, nil, nil))) {
      XCTAssertEqual(($0 as? EngineError)?.message, selectTextNotFound.message, "no longer there: nothing is written")
    }
    // Still there, at another place: found, planned and built again in the text as it now is.
    let moved = FakeMarkerText(.chromium, field: ["Z", "XAB", "B"])
    let again = try XCTUnwrap(try refound("B\nB", prefix: "", suffix: "", then: then, now: (moved.value, nil, nil)))
    XCTAssertEqual(again.range, NSRange(location: 4, length: 3))
    XCTAssertEqual(check(try route(moved, "B\nB")), .confirmed)
    XCTAssertEqual(moved.selected.map { [$0.0, $0.1] }, [Place(block: 2, offset: 2), Place(block: 3, offset: 1)])
    XCTAssertNotNil(try refound("B", prefix: "", suffix: "", then: ("XAB", nil, "XAB"), now: ("XAB", nil, "XAB ")), "the attributed string counts too")
    // Bold moved from the first of two like words to the other: the strings alike, the Markdown not (the high review of
    // 3a745f14..ce28b170). The request is found again, at the other word.
    let plain = "cat and cat"
    let boldFirst: SelectionSearchText = (plain, ("**cat** and cat", [nil, nil, 0, 1, 2, nil, nil, 3, 4, 5, 6, 7, 8, 9, 10]), plain)
    let boldSecond: SelectionSearchText = (plain, ("cat and **cat**", [0, 1, 2, 3, 4, 5, 6, 7, nil, nil, 8, 9, 10, nil, nil]), plain)
    XCTAssertFalse(sameSearchText(boldFirst, boldSecond))
    let before = try XCTUnwrap(textMatch(of: "**cat**", prefix: "", suffix: "", markdown: boldFirst.markdown, plain: plain))
    let after = try XCTUnwrap(try refound("**cat**", prefix: "", suffix: "", then: boldFirst, now: boldSecond))
    XCTAssertNotEqual(after.range, before.range, "the other word")
    XCTAssertTrue(sameSearchText(boldSecond, boldSecond))
  }

  func testOnlyAListItemsOwnMarkerIsPassedOver() throws {
    // WebKit's "2. " before an item whose text begins "2": the item's text, whole, follows its marker.
    for text in ["2 of 3", "2", "of 3"] {
      let fake = FakeMarkerText(.webkit, field: ["Steps", "1 of 3", "2 of 3"])
      fake.listMarkers = [2: Array("1. ".utf16), 3: Array("2. ".utf16)]
      let outcome = try route(fake, text, prefix: text == "of 3" ? "2 " : "")
      XCTAssertEqual(check(outcome), .confirmed, "\(text): \(String(describing: record(outcome)))")
      XCTAssertEqual(fake.selected?.0.block, 3, text)
      XCTAssertEqual(fake.selected?.0.offset, text == "of 3" ? 2 : 0, text)
    }
    // Chromium's value shows its list markers: the texts align unit for unit.
    let chromium = FakeMarkerText(.chromium, field: ["Steps", "1. 1 of 3", "2. 2 of 3"])
    XCTAssertEqual(check(try route(chromium, "2 of 3")), .confirmed)
    XCTAssertEqual(chromium.selected.map { [$0.0, $0.1] }, [Place(block: 3, offset: 3), Place(block: 3, offset: 9)])
    // Words the marker text shows that no list explains: nothing is planned.
    let words = FakeMarkerText(.webkit, field: ["Steps", "B"])
    words.listMarkers = [2: Array("not ".utf16)]
    XCTAssertNil(try route(words, "B"))
    XCTAssertEqual(words.writes, 0)
  }

  func testNoMarkerReadReachesAPasswordFieldBeforeTheEditor() throws {
    // Block 0 stands for a password field above the editor in the same document: no text, length, walk, paragraph or
    // line read takes a place in it or a range with an end there. Only the index gives a place there (the search's
    // probes, drifting or not), which the order against the field's start holds outside: a place, never its text.
    let positionOnly: Set<String> = ["AXTextMarkerForIndex", "AXIndexForTextMarker", "AXTextMarkerRangeForUnorderedTextMarkers"]
    for kind in [FakeMarkerText.Kind.chromium, .webkit] {
      for (drift, shift) in [(0, 0), (1, 0), (-1, 0), (-6, 0), (0, 60), (-1, -60)] {
        for (text, type) in [("Quarterly", TextSelectionType.text), ("Quarterly plan", .text), ("Quarterly", .cursorBefore), ("core team", .text),
                             ("\nThen", .text), ("thumbs", .cursorAfter)] {
          let fake = FakeMarkerText(kind, field: markerDoc, before: "hunter2 secret")
          fake.drift = drift
          fake.indexShift = shift
          let at = "\(kind), drift \(drift), shift \(shift): \(text) (\(type))"
          let outcome = try route(fake, text, type: type)
          XCTAssertEqual(check(outcome), .confirmed, "\(at): \(String(describing: record(outcome)))")
          XCTAssertEqual(fake.reachedBefore.filter { !positionOnly.contains($0) }, [], at)
        }
      }
    }
    // The field's own reads: none of a range that leaves it, no step out of it.
    let fake = FakeMarkerText(.chromium, field: markerDoc, before: "hunter2 secret")
    let field = MarkerField(fake.ax)
    _ = try field.fieldRange()
    XCTAssertTrue(try field.establishOrder())
    let secret = fake.marker(Place(block: 0, offset: 2)), start = try XCTUnwrap(field.ends?.start), end = try XCTUnwrap(field.ends?.end)
    let asked = fake.asked.count
    XCTAssertNil(try field.text(from: secret, to: start))
    XCTAssertNil(try field.text(from: secret, to: end), "nor one that spans the field")
    XCTAssertNil(try field.previous(start))
    XCTAssertNil(try field.next(end))
    XCTAssertNil(try field.samePlace(secret, start))
    XCTAssertNil(try field.lineRange(secret))
    XCTAssertEqual(try field.side(try XCTUnwrap(try field.marker(forIndex: 2))), .before)
    XCTAssertEqual(fake.asked[asked...].filter { !positionOnly.contains($0) }, [], "only the orders that hold it outside")
    XCTAssertFalse(fake.reachedBefore.isEmpty, "the log sees them")
    XCTAssertTrue(fake.reachedBefore.allSatisfy(positionOnly.contains))
    // The field's own index is a hint only; markers that do not come back in order hold nothing inside: nothing built.
    let unindexed = FakeMarkerText(.chromium, field: markerDoc)
    unindexed.indexes = false
    XCTAssertEqual(check(try route(unindexed, "beta step")), .confirmed)
    let unordered = FakeMarkerText(.chromium, field: markerDoc)
    unordered.ordersMarkers = false
    let outcome = try route(unordered, "beta step")
    guard case .unbuilt = outcome else { return XCTFail("\(String(describing: outcome))") }
    XCTAssertEqual(record(outcome)?.miss, .field)
    XCTAssertEqual(unordered.writes, 0)
  }

  func testTheRouteHandsOffTheConfirmingReadsRangeOnly() throws {
    // The route hands type_text the range of the read that confirmed (#359), once, and only after the field's text is
    // still the text planned in (the final check of 4892f8aa..71eac3cc: a route that bypassed the hand-off, or read the
    // range again after confirming, passed every test).
    for type in [TextSelectionType.text, .cursorAfter] {
      let fake = FakeMarkerText(.chromium, field: markerDoc)
      var handed: [NSRange] = []
      XCTAssertEqual(check(try route(fake, "beta step", type: type, handOff: { handed.append($0) })), .confirmed, "\(type)")
      let place = fake.offset(Place(block: 6, offset: type == .text ? 3 : 12)) - fake.offset(Place(block: 1, offset: 0))
      XCTAssertEqual(handed, [NSRange(location: place, length: type == .text ? 9 : 0)], "\(type): the confirming read's own range, handed once")
      // The confirming read serves no range, and every read after it a late click's caret: the hand-off is the guard's
      // closed range, never the caret read later.
      let late = FakeMarkerText(.chromium, field: markerDoc)
      let confirming = type == .text ? 1 : 2
      late.rangeServed = { n, _ in n > confirming ? NSRange(location: 9, length: 0) : nil }
      var lateHanded: [NSRange] = []
      XCTAssertEqual(check(try route(late, "beta step", type: type, handOff: { lateHanded.append($0) })), .confirmed, "\(type)")
      XCTAssertEqual(late.selectionReads, confirming, "\(type): no read after the confirming one")
      XCTAssertEqual(lateHanded, [selectionUnestablished], "\(type)")
      // A field whose text changed after it confirmed hands nothing off and answers a mismatch.
      let changed = FakeMarkerText(.chromium, field: markerDoc)
      var changedHanded: [NSRange] = []
      let outcome = try route(changed, "beta step", type: type, stillPlanned: { false }, handOff: { changedHanded.append($0) })
      guard case let .answered(check, _, _, _, _, _, _, wasChanged) = outcome else { return XCTFail("\(type): \(String(describing: outcome))") }
      XCTAssertEqual(check, .mismatch, "\(type)")
      XCTAssertTrue(wasChanged, "\(type)")
      XCTAssertEqual(changedHanded, [], "\(type)")
    }
    // An unconfirmed read hands nothing off.
    let off = FakeMarkerText(.chromium, field: markerDoc)
    off.landing = { a, _ in (a, a) }
    var offHanded: [NSRange] = []
    XCTAssertEqual(check(try route(off, "beta step", handOff: { offHanded.append($0) })), .mismatch)
    XCTAssertEqual(offHanded, [])
  }

  /// The final check of 4892f8aa..71eac3cc: in Chromium the end of the field above and the editor's start are zero units
  /// apart, as are the editor's end and the start of the field after it; a caret written at the editor's start that
  /// lands at the end of the field above, or one written at its end that lands at the start of the field after, ties
  /// with the editor's end by the order and was confirmed as the editor's. Each case run with the field's AXFocused and
  /// AXSelectedTextRange as `report` sets them. -> the outcomes, above and below, and the ranges handed to type_text.
  private func neighbourCarets(_ report: (FakeMarkerText) -> Void) throws -> (above: MarkerRouteOutcome?, below: MarkerRouteOutcome?, handed: [NSRange]) {
    let above = FakeMarkerText(.chromium, field: ["Top line here", "bottom words"], before: "hunter2 secret")
    above.landing = { a, b in a == b ? (Place(block: 0, offset: 14), Place(block: 0, offset: 14)) : (a, b) }
    XCTAssertEqual(above.offset(Place(block: 0, offset: 14)), above.offset(Place(block: 1, offset: 0)), "a tie by the order")
    let below = FakeMarkerText(.chromium, field: ["Top line here", "bottom words"], after: "velvet harbor")
    below.landing = { a, b in a == b ? (Place(block: 3, offset: 0), Place(block: 3, offset: 0)) : (a, b) }
    XCTAssertEqual(below.offset(Place(block: 3, offset: 0)), below.offset(Place(block: 2, offset: 12)), "a tie by the order")
    report(above)
    report(below)
    var handed: [NSRange] = []
    let start = try route(above, "Top", type: .cursorBefore, handOff: { handed.append($0) })
    let end = try route(below, "words", type: .cursorAfter, handOff: { handed.append($0) })
    return (start, end, handed)
  }

  func testACaretThatLandedInAnotherFieldAtTheEditorsEndIsNotConfirmed() throws {
    // Outside the field, with nothing of the field itself showing it holds the selection, it is not.
    let (start, end, handed) = try neighbourCarets { _ in }
    XCTAssertEqual(check(start), .mismatch, String(describing: record(start)))
    XCTAssertEqual(record(start)?.mismatchAt, .start)
    XCTAssertEqual(check(end), .mismatch, String(describing: record(end)))
    XCTAssertEqual(record(end)?.mismatchAt, .start, "the caret's start is read first")
    XCTAssertEqual(handed, [], "no range handed to type_text")
  }

  func testANeighboursCaretIsNotTheFieldsByARangeAlone() throws {
    // The field reports a caret at the very end the neighbour's caret ties with, but not that it is focused.
    let (start, end, handed) = try neighbourCarets { fake in
      fake.focusedReported = false
      fake.rangeServed = { [fake] _, _ in NSRange(location: fake.trailing ? 25 : 0, length: 0) }
    }
    XCTAssertEqual([check(start), check(end)], [.mismatch, .mismatch], "\(String(describing: record(start))), \(String(describing: record(end)))")
    XCTAssertEqual(handed, [])
  }

  func testANeighboursCaretIsNotTheFieldsByFocusAlone() throws {
    // The field reports that it is focused, but no range there: none, one elsewhere, or a selection for a caret.
    let ranges: [(String, (Bool) -> NSRange?)] = [("none", { _ in nil }), ("elsewhere", { _ in NSRange(location: 4, length: 0) }),
                                                   ("not collapsed", { trailing in trailing ? NSRange(location: 20, length: 5) : NSRange(location: 0, length: 3) })]
    for (name, range) in ranges {
      let (start, end, handed) = try neighbourCarets { fake in
        fake.focusedReported = true
        fake.rangeServed = { [fake] _, _ in range(fake.trailing) }
      }
      XCTAssertEqual([check(start), check(end)], [.mismatch, .mismatch], "\(name): \(String(describing: record(start))), \(String(describing: record(end)))")
      XCTAssertEqual(handed, [], name)
    }
    // Both shown, the caret is taken as the field's at that end: the guards hold only together.
    let (start, end, _) = try neighbourCarets { fake in
      fake.focusedReported = true
      fake.rangeServed = { [fake] _, _ in NSRange(location: fake.trailing ? 25 : 0, length: 0) }
    }
    XCTAssertEqual([check(start), check(end)], [.confirmed, .confirmed])
  }

  func testAnEdgeHeldOutsideIsPlacedInTheFieldsOwnRangeSpace() throws {
    // The review of 4892f8aa..07890642: Chromium's `A<img>B` shows "A\n\nB" in its value (4 units), "A\u{FFFC}B" in its
    // marker text (3) and counts 2 in its range, so a caret after "B" read back at the field's end with the next
    // element's marker was judged against the wrong lengths and answered a mismatch over a right selection.
    for type in [TextSelectionType.text, .cursorAfter] {
      let fake = FakeMarkerText(.chromium, field: ["A\u{FFFC}B"])
      fake.endMarkersBeyond = true
      XCTAssertEqual(fake.value, "A\n\nB")
      var handed: [NSRange] = []
      let outcome = try route(fake, "B", type: type, handOff: { handed.append($0) })
      XCTAssertEqual(check(outcome), .confirmed, "\(type): \(String(describing: record(outcome)))")
      XCTAssertEqual(fake.selected.map { [$0.0, $0.1] }, [Place(block: 1, offset: type == .text ? 2 : 3), Place(block: 1, offset: 3)], "\(type)")
      XCTAssertEqual(handed, [NSRange(location: type == .text ? 1 : 2, length: type == .text ? 1 : 0)], "\(type): the field's own range")
    }
    // The placement itself: the field's end in its value, one place only.
    let range = { (ranged: String?) in { (r: NSRange) -> String? in
      guard let units = ranged.map({ Array($0.utf16) }), r.location + r.length <= units.count else { return nil }
      return String(utf16CodeUnits: Array(units[r.location..<(r.location + r.length)]), count: r.length)
    } }
    XCTAssertEqual(uniqueValuePlace(2, value: Array("A\n\nB".utf16), read: range("AB")), 4)
    XCTAssertEqual(uniqueValuePlace(0, value: Array("A\n\nB".utf16), read: range("AB")), 0)
    XCTAssertEqual(uniqueValuePlace(5, value: Array("Hello".utf16), read: range(nil)), 5, "no gap: both spaces count alike, nothing read")
  }

  func testAnEdgeWhosePlaceIsAmbiguousIsNotTheFields() throws {
    // A range-space offset beside a gap the range space does not count has a place on each side of it: the field's end
    // is then not shown, and the route answers a mismatch, never a guess.
    let range = { (ranged: String) in { (r: NSRange) -> String? in
      let units = Array(ranged.utf16)
      guard r.location + r.length <= units.count else { return nil }
      return String(utf16CodeUnits: Array(units[r.location..<(r.location + r.length)]), count: r.length)
    } }
    XCTAssertNil(uniqueValuePlace(5, value: Array("Hello\n".utf16), read: range("Hello")), "before or after the blank paragraph")
    XCTAssertNil(uniqueValuePlace(1, value: Array("A\n\n".utf16), read: range("A")), "before or after the image")
    XCTAssertNil(uniqueValuePlace(0, value: Array("\nHello".utf16), read: range("Hello")), "before or after the blank paragraph")
    XCTAssertNil(uniqueValuePlace(2, value: Array("A\n\nB".utf16), read: { _ in nil }), "nothing read")
    XCTAssertNil(uniqueValuePlace(2, value: Array("A\n\nB".utf16), read: range("XY")), "other text read")
    XCTAssertThrowsError(try uniqueValuePlace(2, value: Array("A\n\nB".utf16), read: { _ in throw MarkerFieldClosed() }), "a closed field ends it")
    // End to end: "Hello" then a blank paragraph, its end read back with the next element's marker, a right selection
    // answered as a mismatch.
    let fake = FakeMarkerText(.chromium, field: ["Hello", ""])
    fake.endMarkersBeyond = true
    let outcome = try route(fake, "Hello\n")
    XCTAssertEqual(fake.selected.map { [$0.0, $0.1] }, [Place(block: 1, offset: 0), Place(block: 2, offset: 0)])
    XCTAssertEqual(check(outcome), .mismatch, String(describing: record(outcome)))
  }

  func testTheSearchTextIsTheSameOnlyInItsUnits() throws {
    // Swift's `==` is canonical equivalence: a precomposed é equals e and U+0301, one unit against two, so text the focus
    // rendered decomposed read as unchanged and the plan kept offsets a unit off (the final check of 4892f8aa..71eac3cc).
    let then: SelectionSearchText = ("\u{E9}AA", nil, "\u{E9}AA"), now: SelectionSearchText = ("e\u{301}AA", nil, "e\u{301}AA")
    XCTAssertEqual(then.plain, now.plain, "canonically equal")
    XCTAssertFalse(sameSearchText(then, now))
    XCTAssertFalse(sameSearchText((nil, ("\u{E9}", [0]), nil), (nil, ("e\u{301}", [0]), nil)), "the Markdown text too")
    XCTAssertEqual(try refound("A", prefix: "A", suffix: "", then: then, now: now)?.range.location, 3)
    XCTAssertTrue(sameUnits("\u{E9}", "\u{E9}"))
    XCTAssertTrue(sameUnits(nil, nil))
    XCTAssertFalse(sameUnits("a", nil))
  }

  func testTheTypingGuardHoldsWhenNoRangeReadsBack() {
    // The confirmed read's own range, else none the field reads: a range read again later is not the confirmed one (a
    // late click's caret), so type_text then waits for a range no field reads, types nothing and answers typeUnconfirmed.
    let range = NSRange(location: 3, length: 4)
    XCTAssertEqual(typingExpectation(range), range)
    let none = typingExpectation(nil)
    XCTAssertEqual(none, selectionUnestablished)
    XCTAssertEqual(baselineWait(selection: none, pointerPending: false), .selection(none))
    var clock = 0.0
    let lateClick = NSRange(location: 9, length: 0)
    let wait = awaitRange(.equals(none), read: { .sample(lateClick) }, now: { clock }, sleep: { clock += $0 })
    XCTAssertFalse(wait.met, "the late click's caret is never taken")
  }

  func testAMarkerAtAnEndsPlaceIsInsideOnlyByItsOwnElement() throws {
    // Chromium: a password field's end right before the editor and the editor's start are zero units apart, and the order
    // keeps two such markers as given (the high review of 3a745f14..ce28b170 reached block 0 with a line read so).
    let fake = FakeMarkerText(.chromium, field: markerDoc, before: "hunter2 secret")
    let field = MarkerField(fake.ax)
    _ = try field.fieldRange()
    XCTAssertTrue(try field.establishOrder())
    let passwordEnd = fake.marker(Place(block: 0, offset: 14)), fieldEnd = try XCTUnwrap(field.ends?.end)
    XCTAssertEqual(fake.offset(Place(block: 0, offset: 14)), fake.offset(Place(block: 1, offset: 0)), "the same place by the order")
    XCTAssertEqual(try field.side(passwordEnd), .before)
    XCTAssertNil(try field.lineRange(passwordEnd))
    XCTAssertNil(try field.text(from: passwordEnd, to: fieldEnd), "a range from outside the field is never read")
    XCTAssertNil(try field.samePlace(passwordEnd, fieldEnd))
    XCTAssertEqual(fake.reachedBefore.filter { !["AXTextMarkerRangeForUnorderedTextMarkers", "AXUIElementForTextMarker"].contains($0) }, [],
                   "no line, text or length read at block 0")
    XCTAssertFalse(fake.reachedBefore.isEmpty)
    // A fresh marker for the field's own start (Chromium's read-back) is at the same place, and inside by its element.
    let freshStart = "m|1|0|99" as CFString
    XCTAssertEqual(try field.side(freshStart), .inside)
    XCTAssertEqual(field.ties.inside, 1)
    XCTAssertEqual(field.ties.outside, 1)
    // A selection that starts at the editor's start, read back with fresh markers, is confirmed so.
    for type in [TextSelectionType.text, .cursorBefore] {
      let route = FakeMarkerText(.chromium, field: markerDoc, before: "hunter2 secret")
      let outcome = try self.route(route, "Quarterly", type: type)
      XCTAssertEqual(check(outcome), .confirmed, "\(type): \(String(describing: record(outcome)))")
      XCTAssertGreaterThan(record(outcome)?.ties.inside ?? 0, 0, "\(type): the tie met and held by its element")
      XCTAssertEqual(route.reachedBefore.filter { !["AXTextMarkerRangeForUnorderedTextMarkers", "AXUIElementForTextMarker", "AXTextMarkerForIndex",
                                                     "AXIndexForTextMarker"].contains($0) }, [], "\(type)")
    }
  }

  func testAnEdgesStandInIsHeldToTheBlockItReads() throws {
    // Run 50563083088: in Chromium one step back from past a block's last unit read the next block's paragraph, so no end
    // at a block's end built, and one step back onto a block's first unit read the line before it, so a start right after
    // a break never confirmed. An edge's stand-in is held to the block it reads: the marker at its offset where the step
    // back reads across the break.
    let rows: [(text: String, prefix: String, suffix: String, type: TextSelectionType, start: Place, end: Place)] = [
      ("beta step", "", "", .text, Place(block: 2, offset: 0), Place(block: 2, offset: 9)),
      ("step", "beta ", "", .cursorAfter, Place(block: 2, offset: 9), Place(block: 2, offset: 9)),
      ("11", "", "1.00", .text, Place(block: 4, offset: 0), Place(block: 4, offset: 2)),
      ("111", "", "", .cursorBefore, Place(block: 4, offset: 0), Place(block: 4, offset: 0)),
      ("Z", "", "", .text, Place(block: 3, offset: 0), Place(block: 3, offset: 1)),
      ("\nZ", "", "", .text, Place(block: 2, offset: 9), Place(block: 3, offset: 1)),
    ]
    for (next, before) in [(true, false), (false, true), (true, true)] {
      for row in rows {
        let fake = FakeMarkerText(.chromium, field: ["alpha step", "beta step", "Z", "111.00"])
        fake.stepBackReadsNext = next
        fake.stepBackReadsBefore = before
        let at = "\(row.text.debugDescription) (\(row.type)), reading next \(next), before \(before)"
        let outcome = try route(fake, row.text, prefix: row.prefix, suffix: row.suffix, type: row.type)
        XCTAssertEqual(check(outcome), .confirmed, "\(at): \(String(describing: record(outcome)))")
        XCTAssertEqual(fake.selected.map { [$0.0, $0.1] }, [row.start, row.end], at)
        XCTAssertNil(record(outcome)?.mismatchAt, at)
      }
    }
    // A selection whose start lands across the break is never confirmed: its line is not the one its stand-in reads.
    let across = FakeMarkerText(.chromium, field: ["alpha step", "beta step", "Z", "111.00"])
    across.stepBackReadsBefore = true
    let zEnd = Place(block: 3, offset: 1)
    across.landing = { a, b in (a == Place(block: 4, offset: 0) ? zEnd : a, b) }
    let outcome = try route(across, "11", suffix: "1.00")
    XCTAssertEqual(check(outcome), .mismatch, String(describing: record(outcome)))
    XCTAssertEqual(record(outcome)?.mismatchAt, .startLine)
    // The record shows where: written on its own line, the start read back on the line before ("Z"); offsets only.
    XCTAssertEqual(record(outcome)?.lineSeen, MarkerLineSeen(edge: 20, own: [19, 20], written: [20, 26], want: [20, 26]))
    XCTAssertEqual(record(outcome)?.startBuilt, .located, "the step back read the line before: the marker at its offset is written")
  }

  func testAnEditorsEndThatTheNextElementHoldsIsTheFieldsOwn() throws {
    // Run 50567729408: with a field right after the editor, Chromium's markers made at the editor's end (a line's or a
    // paragraph's end, a step there, the selection read back there) are at that field's start and take its element, so
    // the strict order with ties held by element put them outside: no end at the editor's end built, and no line ending
    // there compared. An end at the source's end is the field's own end marker, and a marker at an end's place is
    // measured and compared by the order alone: no read but the order and the element takes one.
    let positionOnly: Set<String> = ["AXTextMarkerRangeForUnorderedTextMarkers", "AXUIElementForTextMarker"]
    let tie = ["Top line here", "bottom words"], mini = ["Z", "111.00"]
    let rows: [(field: [String], text: String, suffix: String, type: TextSelectionType, start: Place, end: Place)] = [
      (tie, "bottom words", "", .text, Place(block: 2, offset: 0), Place(block: 2, offset: 12)),
      (tie, "words", "", .cursorAfter, Place(block: 2, offset: 12), Place(block: 2, offset: 12)),
      (tie, "Top line", "", .text, Place(block: 1, offset: 0), Place(block: 1, offset: 8)),
      (tie, "here\nbottom", "", .text, Place(block: 1, offset: 9), Place(block: 2, offset: 6)),
      (mini, "11", "1.00", .text, Place(block: 2, offset: 0), Place(block: 2, offset: 2)),
      (mini, "111.00", "", .text, Place(block: 2, offset: 0), Place(block: 2, offset: 6)),
    ]
    // Its markers there take the next element's (`endMarkersBeyond`); or that element follows it in the document, and
    // the editor's last line ends past its end, in that element (run 50572997580, `lastLineEndsPast`).
    for past in [false, true] {
      for row in rows {
        let fake = FakeMarkerText(.chromium, field: row.field, after: past ? "velvet harbor" : nil)
        fake.endMarkersBeyond = !past
        fake.lastLineEndsPast = past
        let at = "\(row.text.debugDescription) (\(row.type)) in \(row.field)\(past ? ", its last line ending past it" : "")"
        let outcome = try route(fake, row.text, suffix: row.suffix, type: row.type)
        XCTAssertEqual(check(outcome), .confirmed, "\(at): \(String(describing: record(outcome)))")
        XCTAssertEqual(fake.selected.map { [$0.0, $0.1] }, [row.start, row.end], at)
        XCTAssertEqual(fake.reachedBeyond.filter { !positionOnly.contains($0) }, [], at)
        XCTAssertEqual(fake.reachedAfter.filter { !positionOnly.contains($0) }, [], at)
      }
    }
    // A selection read back past the field's last unit is read on the field's own last line: a caret asked after a
    // block that a blank paragraph follows is not confirmed there.
    let blank = FakeMarkerText(.chromium, field: ["Hello", ""])
    blank.endMarkersBeyond = true
    blank.landing = { _, _ in (Place(block: 2, offset: 0), Place(block: 2, offset: 0)) }
    XCTAssertEqual(check(try route(blank, "Hello", type: .cursorAfter)), .mismatch)
  }

  func testBlankParagraphsAtTheFieldsEdgesAreWhereTheyLie() throws {
    // Chromium's marker text counts no break for a blank paragraph at the field's start or end: an edge there is the
    // field's own start or end only where the request takes the break.
    let rows: [([String], String, TextSelectionType, Place, Place)] = [
      (["A", "B", ""], "A\n", .text, Place(block: 1, offset: 0), Place(block: 2, offset: 0)),
      (["A", "B", ""], "B", .text, Place(block: 2, offset: 0), Place(block: 2, offset: 1)),
      (["A", "B", ""], "B\n", .text, Place(block: 2, offset: 0), Place(block: 3, offset: 0)),
      (["", "Hello"], "\nHello", .text, Place(block: 1, offset: 0), Place(block: 2, offset: 5)),
      (["", "Hello"], "Hello", .text, Place(block: 2, offset: 0), Place(block: 2, offset: 5)),
      (["", "Hello"], "Hello", .cursorBefore, Place(block: 2, offset: 0), Place(block: 2, offset: 0)),
      (["Hello", ""], "Hello\n", .text, Place(block: 1, offset: 0), Place(block: 2, offset: 0)),
      (["Hello", ""], "Hello", .cursorAfter, Place(block: 1, offset: 5), Place(block: 1, offset: 5)),
      // A blank paragraph whose hard break the marker text shows, after a one-unit block.
      (["alpha", "Z", "\n"], "alpha\n", .text, Place(block: 1, offset: 0), Place(block: 2, offset: 0)),
    ]
    for kind in [FakeMarkerText.Kind.chromium, .webkit] {
      for (field, text, type, start, end) in rows {
        let fake = FakeMarkerText(kind, field: field)
        let at = "\(kind): \(text.debugDescription) (\(type)) in \(field)"
        let outcome = try route(fake, text, type: type)
        XCTAssertEqual(check(outcome), .confirmed, "\(at): \(String(describing: record(outcome)))")
        XCTAssertEqual(fake.selected.map { [$0.0, $0.1] }, [start, end], at)
      }
    }
  }

  // The answers.

  func testTheKeptRefusalAndTheUnconfirmedAnswerNameWhatWorks() {
    let refused = selectBeforeObjectRefused(app: "Chrome", type: .text)
    XCTAssertEqual(refused.errorName, "selectionNotSettable")
    XCTAssertTrue(refused.message.hasPrefix("Nothing was selected: the requested text ends right before an inline image in Chrome's field"), refused.message)
    XCTAssertTrue(refused.message.contains("click just before the text's first character, then press pressKey(\"shift+Right\") once per character"), refused.message)
    XCTAssertFalse(refused.message.contains("super+shift+Right"), "the text before an image never ends the line")
    XCTAssertFalse(refused.message.contains("paragraph"), "no lifted case named")
    XCTAssertTrue(selectBeforeObjectRefused(app: "Chrome", type: .cursorAfter).message.contains("pressKey(\"Right\")"))
    XCTAssertTrue(selectBeforeObjectRefused(app: "Chrome", type: .text, reach: .browserBehind).message.contains("ask the person to bring Chrome to the front"))
    let elsewhere = selectMarkersUnconfirmed(app: "Safari", type: .text, judgement: MarkerJudgement(check: .mismatch, text: "beta step", elsewhere: true), caretStep: false)
    XCTAssertEqual(elsewhere.errorName, "selectUnconfirmed")
    XCTAssertTrue(elsewhere.message.contains("but not at its place"), elsewhere.message)
    XCTAssertTrue(elsewhere.message.contains("Do not type over this selection."))
    let other = selectMarkersUnconfirmed(app: "Safari", type: .cursorAfter, judgement: MarkerJudgement(check: .mismatch, text: "eta ste"), caretStep: false)
    XCTAssertTrue(other.message.contains("The field reports \"eta ste\" selected.") && other.message.contains("so no caret was placed beside it"), other.message)
    XCTAssertTrue(selectMarkersUnconfirmed(app: "Safari", type: .cursorBefore, judgement: MarkerJudgement(check: .mismatch), caretStep: true).message
      .hasPrefix("The caret could not be confirmed"))
    // A selection confirmed over text the plan was not made in (the high review of 3a745f14..3eb958a7).
    let changed = selectMarkersUnconfirmed(app: "Chrome", type: .text, judgement: MarkerJudgement(check: .confirmed, text: "twothree"), caretStep: false, changed: true)
    XCTAssertEqual(changed.errorName, "selectUnconfirmed")
    XCTAssertTrue(changed.message.contains("The field's text changed while it was selected") && changed.message.contains("Do not type over this selection."), changed.message)
    XCTAssertFalse(changed.message.contains("twothree"), "no text quoted for a selection made in other text")
    var record = SelectReadbackRecord(written: nil, check: .mismatch, reads: 1, ms: 5, lastRange: nil, markers: nil, replanned: true)
    record.changedAfter = true
    XCTAssertEqual(record.wire["changedAfter"] as? Bool, true)
    XCTAssertEqual(record.wire["replanned"] as? Bool, true)
  }
}
