import AppKit
import ApplicationServices
import Foundation
import XCTest
@testable import Engine

// #732: select_text's checks of what the field did compare UTF-16 units, never Swift's canonical equivalence: the
// read-back (`selectionCheck`, the AXSelectedText and the marker text) and the field's text read again after the focus
// and the settle against the text the match was planned in (`selectionSearchTextHeld`), which refuses a change before
// anything is written. Every read here is a seam; nothing reaches a process.

final class SelectTextUnicodeTests: XCTestCase {
  private let kelvin = "\u{212A}"

  /// Safari's rich text with paragraphs "Z" and "KK!", one of the two K's U+212A KELVIN SIGN, whose canonical form is
  /// "K". "K" after a line break is found (the search is NSString's, canonical) and written at its value offset; WebKit's
  /// setter lands a unit late on the other K, where its range reads back as written, and its marker text shows the
  /// other K. The repeat guard (`shiftCouldRepeat`) searches the match's own units literally, so it sees no repeat;
  /// main's read-back compared the marker text canonically and confirmed the wrong K, and type_text replaced it.
  func testTheReadBackComparesTheFieldsUnitsNotTheirCanonicalEquivalent() {
    for (value, landed) in [("Z\n\n\(kelvin)K!", "K"), ("Z\n\nK\(kelvin)!", kelvin)] {
      let found = textMatch(of: "K", prefix: "\n", suffix: "", markdown: nil, plain: value)!
      XCTAssertEqual(found.range, NSRange(location: 3, length: 1))
      XCTAssertFalse(shiftCouldRepeat(found.text, at: found.range.location, in: value), "the guard counts the match's own units only")
      XCTAssertTrue(found.text == landed, "canonically the same: what the old comparison saw")
      let drifted = SelectionRead(range: found.range, text: found.text, marker: landed)
      XCTAssertEqual(selectionCheck(drifted, written: found.range, expected: found.text), .mismatch, "the marker text shows the other K")
      let exact = SelectionRead(range: found.range, text: found.text, marker: found.text)
      XCTAssertEqual(selectionCheck(exact, written: found.range, expected: found.text), .confirmed)
    }
    let written = NSRange(location: 3, length: 1)
    XCTAssertEqual(selectionCheck(SelectionRead(range: written, text: "K"), written: written, expected: kelvin), .mismatch, "AXSelectedText alike")
    XCTAssertEqual(selectionCheck(SelectionRead(range: written, text: "e\u{301}"), written: written, expected: "\u{E9}"), .mismatch,
                   "a decomposed letter is not the precomposed one")
    XCTAssertEqual(selectionCheck(SelectionRead(range: written, text: "x", marker: "a\n\(kelvin)"), written: written, expected: "a\n\nK"), .mismatch,
                   "a marker's runs of breaks count as one, its other units exactly")
    XCTAssertEqual(selectionCheck(SelectionRead(range: written, text: "x", marker: "a\n\(kelvin)"), written: written, expected: "a\n\n\(kelvin)"), .confirmed)
    let error = selectUnconfirmed(app: "Safari", type: .text, last: SelectionRead(range: written, text: kelvin, marker: "K"), written: written, caretStep: false)
    XCTAssertFalse(error.message.unicodeScalars.contains("\u{212A}"), "the marker text, where its units differ, is the one shown: \(error.message)")
  }

  /// A plain input that rewrites a precomposed "éAA" as "e\u{301}AA" when it takes focus. "A" after "A" is found at 2
  /// in the text read before the focus; after the rewrite, 2 is the first A. Written there, the field selects the first
  /// A and its read-back reads "A" where it was written, so main confirmed it and type_text replaced it. Swift's == takes
  /// the two texts for one. The field's text is read again after the focus and the settle, and a text whose units differ
  /// from the planned text's, or that cannot be read again, is refused with nothing written, each saying which.
  func testAFieldThatRewritesItsTextWhenFocusedIsRefusedBeforeTheWrite() throws {
    let before = "\u{E9}AA", after = "e\u{301}AA"
    XCTAssertTrue(before == after, "canonically the same: Swift's == cannot see the rewrite")
    let found = textMatch(of: "A", prefix: "A", suffix: "", markdown: nil, plain: before)!
    XCTAssertEqual(found.range, NSRange(location: 2, length: 1))
    let selected = (after as NSString).substring(with: found.range)
    XCTAssertEqual(selectionCheck(SelectionRead(range: found.range, text: selected), written: found.range, expected: found.text), .confirmed,
                   "the read-back alone confirms the first A: the offsets must be checked before the write")
    XCTAssertEqual(textMatch(of: "A", prefix: "A", suffix: "", markdown: nil, plain: after)?.range, NSRange(location: 3, length: 1),
                   "where the requested A is after the rewrite")
    XCTAssertEqual(try selectionSearchTextHeld(Engine.element(1), planned: before, ax: field(after)), .changed)
    XCTAssertEqual(try selectionSearchTextHeld(Engine.element(1), planned: before, ax: field(before)), .held)
    XCTAssertEqual(try selectionSearchTextHeld(Engine.element(1), planned: "abc", ax: field("abc ")), .changed, "any change fails closed, after the match too")
    XCTAssertEqual(try selectionSearchTextHeld(Engine.element(1), planned: "abc", ax: field(nil)), .unread, "no value now: not known, not taken as held")
    let changed = selectTextChanged(app: "Notes", type: .text, held: .changed)
    XCTAssertEqual(changed.errorName, "selectUnconfirmed")
    XCTAssertTrue(changed.message.hasPrefix("Nothing was selected: Notes's field changed its text after the requested text was found in it"), changed.message)
    XCTAssertTrue(changed.message.contains("never retry blindly"), changed.message)
    let unread = selectTextChanged(app: "Notes", type: .text, held: .unread)
    XCTAssertEqual(unread.errorName, "selectUnconfirmed")
    XCTAssertTrue(unread.message.hasPrefix("Nothing was selected: Notes's field could not be read again once it had focus, so whether it still holds the text"),
                  unread.message)
    XCTAssertFalse(unread.message.contains("changed its text"), "a read that failed does not say the text changed: \(unread.message)")
  }

  /// #405 for the read after the focus: the value is requested in one batch with the role and subrole, and a field that
  /// now classifies as a password field, or whose kind cannot be read, ends the request as `selectTextSecure` with its
  /// value dropped unread; a batch that fails is not taken for the planned text.
  func testTheReadAfterTheFocusIsClassifiedAndAClosedFieldKeepsNothing() {
    let asked = Requests()
    XCTAssertThrowsError(try selectionSearchTextHeld(Engine.element(1), planned: "PLAINTEXT",
                                                     ax: field("PLAINTEXT", subrole: kAXSecureTextFieldSubrole, asked: asked))) {
      XCTAssertEqual(($0 as? EngineError)?.message, selectTextSecure.message)
    }
    XCTAssertEqual(asked.names, [classifyingAttributes + [kAXValueAttribute]], "one batch, the value beside the role and subrole")
    XCTAssertThrowsError(try selectionSearchTextHeld(Engine.element(1), planned: "PLAINTEXT", ax: field("PLAINTEXT", role: nil)), "a role it cannot read")
    var failing = AXOps()
    failing.batch = { _, _ in nil }
    XCTAssertEqual(try selectionSearchTextHeld(Engine.element(1), planned: "PLAINTEXT", ax: failing), .unread)
  }

  private final class Requests { var names: [[String]] = [] }

  /// An AXOps whose batch answers `value` (none for nil) with `role` (none for nil) and `subrole`, recording each request.
  private func field(_ value: String?, role: String? = kAXTextFieldRole, subrole: String? = nil, asked: Requests = Requests()) -> AXOps {
    var ops = AXOps()
    ops.batch = { _, names in
      asked.names.append(names)
      var all: [String: CFTypeRef] = [:]
      if let value { all[kAXValueAttribute] = value as CFString }
      if let role { all[kAXRoleAttribute] = role as CFString }
      if let subrole { all[kAXSubroleAttribute] = subrole as CFString }
      var read = AttributeRead()
      for name in names { if let found = all[name] { read.values[name] = found } else { read.absent.insert(name) } }
      return read
    }
    return ops
  }
}
