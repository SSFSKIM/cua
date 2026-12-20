import AppKit
import ApplicationServices
import Foundation

// select_text (R/F-helper-logic.md §16.2, R/sky-behaviour.md §16; the Decision Log's M2a vendor reading, item 5): the
// text is found in the element's rendered Markdown value first, then in its plain value; case-sensitive, `prefix` and
// `suffix` immediately adjacent, overlapping occurrences counted, exactly one match required; a Markdown match maps to
// the source's UTF-16 offsets with syntax at its edges skipped inward; `selection_type` text, cursor_before or
// cursor_after gives (L, N), (L, 0) or (L + N, 0), written as AXSelectedTextRange after the settable check and the
// field's focus (a field needing focus checked again after it, #324; its text read again after it, and a change, unit for
// unit, refused before the write, #732). No scroll into view. Route 1, or route 3 when the app does not believe it has focus (its activation
// held, FocusHold.swift): nothing is posted to the field unless the focus fallback clicks. Within the window of a posted
// pointer press to the app, the range is let settle before the write, and the range written is what a type_text right
// after expects (#359, ClickOrdering.swift). A password field is refused before anything of it is read (#405).

/// A text element's value as an attributed string over its first `length` UTF-16 units (the parameterized read the
/// observation's Markdown comes from); nil when the element gives none.
func attributedValue(of element: AXUIElement, length: Int) -> NSAttributedString? {
  var range = CFRange(location: 0, length: length)
  guard let rangeValue = AXValueCreate(.cfRange, &range) else { return nil }
  var result: CFTypeRef?
  guard AXUIElementCopyParameterizedAttributeValue(element, kAXAttributedStringForRangeParameterizedAttribute as CFString, rangeValue, &result) == .success,
        let result, CFGetTypeID(result) == CFAttributedStringGetTypeID() else { return nil }
  return (result as! NSAttributedString)
}

private let monospaceFamilies = ["menlo", "monaco", "courier", "sf mono", "sfmono", "andale mono", "consolas", "source code"]

/// The Markdown rendering of an attributed value, with its source map: bold, italic and fixed-width runs from the font
/// each run carries, and per UTF-16 unit of the rendering the offset of the source unit it shows, nil for Markdown
/// syntax (the vendor's `sourceOffsets`, F §16.2). Nil when the value carries no such styling.
func markdownMapped(_ attributed: NSAttributedString) -> (text: String, offsets: [Int?])? {
  let text = attributed.string as NSString
  var rendered = ""
  var offsets: [Int?] = []
  var styled = false
  func source(_ piece: Substring, at location: Int) {
    rendered += piece
    offsets += (0..<piece.utf16.count).map { location + $0 }
  }
  func syntax(_ marker: String) {
    rendered += marker
    offsets += Array(repeating: nil, count: marker.utf16.count)
  }
  attributed.enumerateAttributes(in: NSRange(location: 0, length: attributed.length)) { attributes, run, _ in
    let piece = Substring(text.substring(with: run))
    let font = attributes[NSAttributedString.Key("AXFont")] as? [String: Any]
    let name = ((font?["AXFontName"] as? String) ?? "").lowercased()
    let family = ((font?["AXFontFamily"] as? String) ?? "").lowercased()
    let mono = monospaceFamilies.contains { name.contains($0) || family.contains($0) }
    let bold = !mono && ["bold", "black", "heavy", "semibold"].contains { name.contains($0) }
    let italic = !mono && (name.contains("italic") || name.contains("oblique"))
    let marker = mono ? "`" : (bold ? "**" : "") + (italic ? "*" : "")
    let leading = piece.prefix { $0.isWhitespace || $0.isNewline }
    let rest = piece.dropFirst(leading.count)
    let trailing = rest.reversed().prefix { $0.isWhitespace || $0.isNewline }.count
    let core = rest.dropLast(trailing)
    guard !marker.isEmpty, !core.isEmpty else { source(piece, at: run.location); return }
    styled = true
    let coreAt = run.location + leading.utf16.count
    source(leading, at: run.location)
    syntax(marker)
    source(core, at: coreAt)
    syntax(String(marker.reversed()))
    source(rest.suffix(trailing), at: coreAt + core.utf16.count)
  }
  return styled ? (rendered, offsets) : nil
}

/// The one occurrence of `text` in `haystack` with `prefix` immediately before it and `suffix` immediately after it, as
/// a UTF-16 range (the vendor's `rangeOfString:options:0:range:`, case-sensitive; each search restarts one unit after
/// the previous match, so overlapping occurrences count); nil when there is none or more than one.
func uniqueMatch(of text: String, in haystack: String, prefix: String, suffix: String) -> NSRange? {
  let hay = haystack as NSString
  guard !text.isEmpty else { return nil }
  let before = prefix.utf16.count, after = suffix.utf16.count
  var found: NSRange?
  var start = 0
  while start < hay.length {
    let match = hay.range(of: text, options: [], range: NSRange(location: start, length: hay.length - start))
    guard match.location != NSNotFound else { break }
    let end = match.location + match.length
    let prefixed = before == 0 || (match.location >= before && hay.substring(with: NSRange(location: match.location - before, length: before)) == prefix)
    let suffixed = after == 0 || (end + after <= hay.length && hay.substring(with: NSRange(location: end, length: after)) == suffix)
    if prefixed && suffixed {
      if found != nil { return nil }
      found = match
    }
    start = match.location + 1
  }
  return found
}

/// A range of the Markdown rendering as a range of the source (FUN_10062b34c): the syntax inside it dropped, so syntax
/// at either edge is skipped inward; nil for an empty range, one of syntax only, or one outside the map.
func sourceRange(_ range: NSRange, offsets: [Int?]) -> NSRange? {
  guard range.length > 0, range.location >= 0, range.location + range.length <= offsets.count else { return nil }
  let mapped = offsets[range.location..<(range.location + range.length)].compactMap { $0 }
  guard let first = mapped.first, let last = mapped.last else { return nil }
  return NSRange(location: first, length: last - first + 1)
}

/// The facade's `selection_type` (the wire's `ComputerUseIPCTextSelection` raw values).
enum TextSelectionType: String {
  case text, cursorBefore = "cursor_before", cursorAfter = "cursor_after"

  /// What is written for the matched (L, N): the range, or the caret before or after it.
  func selection(_ match: NSRange) -> CFRange {
    switch self {
    case .text: return CFRange(location: match.location, length: match.length)
    case .cursorBefore: return CFRange(location: match.location, length: 0)
    case .cursorAfter: return CFRange(location: match.location + match.length, length: 0)
    }
  }
}

/// Where select_text finds `text` (`sourceTextRange(forVisibleText:prefix:suffix:)` 0x10074f348): in the Markdown
/// rendering first, mapped to the source; then in the plain value (never a Boolean's). Nil when neither has exactly one.
func textRange(of text: String, prefix: String, suffix: String, markdown: (text: String, offsets: [Int?])?, plain: String?) -> NSRange? {
  textMatch(of: text, prefix: prefix, suffix: suffix, markdown: markdown, plain: plain)?.range
}

/// What select_text matched (#214): the range, in the searched value's UTF-16 units, and the text that range covers
/// there, which the read-back expects the element to report: under a Markdown match the source's own units the
/// rendering shows inside the match (its syntax dropped, so `**hi**` expects `hi`), else the plain value's units.
struct TextMatch: Equatable {
  let range: NSRange
  let text: String
  /// Found in the Markdown rendering, whose source is the attributed string the element's own ranges gave (so already in
  /// its range space), rather than in the plain value.
  var markdown = false
}

/// `textRange` with the text the range covers (`TextMatch`).
func textMatch(of text: String, prefix: String, suffix: String, markdown: (text: String, offsets: [Int?])?, plain: String?) -> TextMatch? {
  if let markdown, let match = uniqueMatch(of: text, in: markdown.text, prefix: prefix, suffix: suffix),
     let mapped = sourceRange(match, offsets: markdown.offsets) {
    let rendered = Array(markdown.text.utf16)
    let units = (match.location..<(match.location + match.length)).filter { markdown.offsets[$0] != nil }.map { rendered[$0] }
    return TextMatch(range: mapped, text: String(utf16CodeUnits: units, count: units.count), markdown: true)
  }
  guard let plain, let match = uniqueMatch(of: text, in: plain, prefix: prefix, suffix: suffix) else { return nil }
  return TextMatch(range: match, text: (plain as NSString).substring(with: match))
}

/// An element's plain value for the search: a string or an attributed string's text; nil for any other value.
func plainText(_ value: CFTypeRef?) -> String? {
  guard let value else { return nil }
  if CFGetTypeID(value) == CFStringGetTypeID() { return (value as! String) }
  if CFGetTypeID(value) == CFAttributedStringGetTypeID() { return (value as! NSAttributedString).string }
  return nil
}

let selectTextNotSettable = EngineError(name: "selectionNotSettable",
  "Cannot select text for an element that does not support a settable selected text range")
let selectTextNotFound = EngineError(name: "textNotFound", "Could not find the requested text to select in the element")

/// select_text's range check before the field's focus (#324): an unfocused AppKit text field answers its
/// AXSelectedTextRange not settable until it is focused (its field editor holds the range), so a field that needs
/// focusing (`fieldNeedingFocus`) goes on to its focus and is checked again after it (`selectionSettableAfterFocus`);
/// any other element whose range is not settable is refused here. Answers whether the check after the focus is due.
func selectionSettableBeforeFocus(_ element: AXUIElement, ax: AXOps) throws -> Bool {
  if ax.isSettable(element, kAXSelectedTextRangeAttribute) { return false }
  guard fieldNeedingFocus(element, ax: ax) != nil else { throw selectTextNotSettable }
  return true
}

/// The check after the focus, when `selectionSettableBeforeFocus` made it due: a range still not settable is refused.
func selectionSettableAfterFocus(_ element: AXUIElement, ax: AXOps, due: Bool) throws {
  guard !due || ax.isSettable(element, kAXSelectedTextRangeAttribute) else { throw selectTextNotSettable }
}

let selectTextSecure = EngineError(name: "selectionNotSettable",
  "Cannot select text in a password field, or in a field whose kind cannot be read: its text is not read")

/// The text select_text searches: the element's plain value and, for a text field or area (by `observedRole`) within
/// the walk's bound, the Markdown the observation would render (`attributed`). #405: the value is read in one batch
/// with the role and subrole (`classifiedRead`), and the attributed read, which no batch can carry, only after a
/// classification just before it; a password field, or one whose role or subrole cannot be read, at either point, or a
/// classification that fails before the attributed read, is refused with nothing more of it read and nothing searched,
/// so no search can tell what it holds. A value read that fails searches nothing. With the Markdown, the attributed
/// string's own text, the units its source offsets count in (#715's marker route aligns a Markdown match by it).
/// The text select_text finds a request in: the value, and for a rich text the Markdown its attributed string maps to.
typealias SelectionSearchText = (plain: String?, markdown: (text: String, offsets: [Int?])?, attributedText: String?)

/// #715: whether two reads of a field's text are the same text to find a request in: the value, the attributed
/// string, and the Markdown it maps to with its offsets (the high review of 3a745f14..ce28b170: bold moved from one of
/// two like words to the other leaves the strings alike and the Markdown match on the other word).
func sameSearchText(_ a: SelectionSearchText, _ b: SelectionSearchText) -> Bool {
  sameUnits(a.plain, b.plain) && sameUnits(a.attributedText, b.attributedText) && sameUnits(a.markdown?.text, b.markdown?.text)
    && a.markdown?.offsets == b.markdown?.offsets
}

/// #715: #732's `sameUnits` for texts a read may not give: the same where both are absent, or both are there with the
/// same UTF-16 units (the final check of 4892f8aa..71eac3cc: a precomposed letter and its decomposed form are other
/// text, every offset after them moved).
func sameUnits(_ a: String?, _ b: String?) -> Bool {
  switch (a, b) {
  case (nil, nil): return true
  case let (a?, b?): return sameUnits(a, b)
  default: return false
  }
}

/// #715: the request against the field's text as read again after the focus (`now`), where it differs from the text it
/// was found in before (`then`, `sameSearchText`): found again there, nil where the text is the same,
/// `selectTextNotFound` where it is no longer found (the high review of 3a745f14..3eb958a7: a plan judged against text
/// the focus rendered anew writes a selection of other text that its own reads confirm).
func refound(_ text: String, prefix: String, suffix: String, then: SelectionSearchText, now: SelectionSearchText) throws -> TextMatch? {
  guard !sameSearchText(now, then) else { return nil }
  guard let again = textMatch(of: text, prefix: prefix, suffix: suffix, markdown: now.markdown, plain: now.plain) else { throw selectTextNotFound }
  return again
}

func selectionSearchText(_ element: AXUIElement, observedRole: String, ax: AXOps,
                         attributed: (AXUIElement, Int) -> NSAttributedString?) throws -> SelectionSearchText {
  let plain: String?
  switch classifiedRead([kAXValueAttribute], request: { ax.batch(element, $0) }) {
  case .closed: throw selectTextSecure
  case .failed: plain = nil
  case .read(let read): plain = plainText(read.values[kAXValueAttribute])
  }
  let length = plain?.utf16.count ?? 0
  guard markdownRoles.contains(observedRole), length > 0, length <= markdownMaxLength else { return (plain, nil, nil) }
  guard let classification = ax.batch(element, classifyingAttributes), !valueReadClosed(classification) else { throw selectTextSecure }
  // #525: open, but no longer a text role in this reply (a group's subrole does not close it): no attributed read.
  guard markdownEligible(classification) else { return (plain, nil, nil) }
  guard let string = attributed(element, length), let markdown = markdownMapped(string) else { return (plain, nil, nil) }
  return (plain, markdown, string.string)
}

/// #732: whether two texts hold the same UTF-16 units, the rule of every check of what the field did (the read-back,
/// the text after the focus). Never Swift's ==, which takes canonically equivalent texts ("K" and U+212A KELVIN SIGN,
/// "é" and "e\u{301}") for one, so a selection on the other could be confirmed.
func sameUnits(_ a: String, _ b: String) -> Bool { a.utf16.elementsEqual(b.utf16) }

/// What the field's text, read again after the focus and the settle, shows of the text the match was planned in
/// (`selectionSearchTextHeld`).
enum SearchTextHeld: Equatable {
  /// The same UTF-16 units.
  case held
  /// Other text.
  case changed
  /// The read failed or gave no text: whether the text held is not known.
  case unread
}

/// #732: whether the field's text, read again after the focus and the settle, is still the text the match was planned
/// in (`selectionSearchText`'s plain value, which a Markdown match's offsets and the range space's placement count in
/// too), unit for unit (`sameUnits`). A field can rewrite its text when it takes focus (a plain input decomposing "é"),
/// which moves the planned offsets onto other text that may read back the same. The value is read in one batch with
/// the role and subrole (#405's `classifiedRead`): a field that now classifies as a password field, or whose kind cannot
/// be read, ends the request as `selectTextSecure` with nothing of it kept. Anything but `held` refuses the write.
func selectionSearchTextHeld(_ element: AXUIElement, planned: String?, ax: AXOps) throws -> SearchTextHeld {
  switch classifiedRead([kAXValueAttribute], request: { ax.batch(element, $0) }) {
  case .closed: throw selectTextSecure
  case .failed: return .unread
  case .read(let read):
    guard let planned, let now = plainText(read.values[kAXValueAttribute]) else { return .unread }
    return sameUnits(now, planned) ? .held : .changed
  }
}

/// #732's answer when the field's text read after the focus is not the text the match was planned in, or could not be
/// read (`selectionSearchTextHeld`): refused before anything is written, rather than found again in the new text (the
/// Decision Log's #732 entry says why). The field keeps the focus it was given, so a retry searches the text it holds
/// then.
func selectTextChanged(app: String, type: TextSelectionType, held: SearchTextHeld, reach: FallbackReach = .inReach) -> EngineError {
  let cause = held == .unread
    ? "\(app)'s field could not be read again once it had focus, so whether it still holds the text the requested text was found in could not be checked"
    : "\(app)'s field changed its text after the requested text was found in it (as some fields do when they take focus), so where that text is now is not known"
  return EngineError(name: "selectUnconfirmed",
    "Nothing was selected: \(cause). Do not type yet. Observe the app (take a screenshot or call getAXState()) before any retry, and never retry blindly; a retry searches the text the field holds then. \(selectByKeys(type, app: app, reach: reach))")
}

// MARK: #214: the value's offsets moved into the element's range space

// An element's AXValue and the space its ranges count in (AXSelectedTextRange, AXStringForRange) can differ. Chromium's
// rich text (a contenteditable, ProseMirror's editor among them) shows a line break in its value between blocks
// (paragraphs, list items, headings) that its ranges do not count, and an inline object (an image) as two breaks its
// ranges do not count either (AXStringForRange shows nothing for it, AXSelectedText and the marker text U+FFFC); its
// list markers count in both. A plain match in the value is therefore moved into the
// range space before the write, by pairing the value's units with the text the element's own ranges give, up to the
// match's end (#214's hosted probe, run 49947033918: main's ranges landed one unit later per block before the match).

/// The element's text in its own range space from its start, up to `length` units (AXStringForRange of (0, length));
/// where the element refuses a range that long (Chromium's rich text answers kAXErrorNoValue past its ranges' end, which
/// fall short of its value's), the longest prefix it gives, found by halving. Nil when it gives none. `read` throws when
/// the element classifies closed before a read (`guardedStringForRange`), which ends the placement.
func rangeSpacePrefix(length: Int, read: (NSRange) throws -> String?) rethrows -> String? {
  guard length > 0 else { return nil }
  if let whole = try read(NSRange(location: 0, length: length)) { return whole }
  var given = 0, refused = length
  var best: String?
  while refused - given > 1 {
    let middle = (given + refused) / 2
    if let text = try read(NSRange(location: 0, length: middle)) { given = middle; best = text } else { refused = middle }
  }
  return best
}

/// A unit the value and the range space may show differently: a line break (a block boundary, a hard break, the breaks
/// an inline object shows) or an object replacement character.
func isGapUnit(_ unit: UInt16) -> Bool { unit == 0x0A || unit == 0x0D || unit == 0xFFFC }

/// The value's units against the range space's (`alignedOffsets`).
struct RangeSpaceAlignment: Equatable {
  /// Each value unit's range-space unit; nil where the range space has none.
  var map: [Int?]
  /// Value units of a gap (a run of `isGapUnit`s between text) that the range space shows in part, other than unit for
  /// unit: which of them it counts cannot be told.
  var ambiguous: Set<Int>
  /// Each range-space gap unit's gap in the value (an empty range where the value shows none there).
  var owners: [Int: Range<Int>]
}

/// The value aligned with the range space's text (`rangeSpacePrefix`) on the one difference Chromium's rich text shows:
/// the range space is the value with gap units (`isGapUnit`) left out or shown otherwise (#214). The text between gaps
/// must be the same on both sides, unit for unit (a no-break space as a space), so each text unit pairs with exactly
/// one; a gap pairs unit for unit where both sides show the same, is left out where the range space shows nothing,
/// and is ambiguous where it shows something else (a block break beside a hard break, as one break). Nil where the
/// text differs. The review of 0d5426ae..0ae90b55: a greedy walk that could pass over a range-space character paired
/// the first digit of "11.00" with the second (paragraphs "Z", "1", "1<br>11.00").
func alignedOffsets(value: [UInt16], ranged: [UInt16]) -> RangeSpaceAlignment? {
  func same(_ a: UInt16, _ b: UInt16) -> Bool { a == b || (a == 0xA0 && b == 0x20) || (a == 0x20 && b == 0xA0) }
  var alignment = RangeSpaceAlignment(map: [Int?](repeating: nil, count: value.count), ambiguous: [], owners: [:])
  var i = 0, j = 0
  while true {
    let gi = i, gj = j
    while i < value.count, isGapUnit(value[i]) { i += 1 }
    while j < ranged.count, isGapUnit(ranged[j]) { j += 1 }
    for k in gj..<j { alignment.owners[k] = gi..<i }
    if Array(value[gi..<i]) == Array(ranged[gj..<j]) {
      for (a, b) in zip(gi..<i, gj..<j) { alignment.map[a] = b }
    } else if j > gj {
      for k in gi..<i { alignment.ambiguous.insert(k) }
    }
    guard i < value.count else { return alignment }
    guard j < ranged.count, same(value[i], ranged[j]) else { return nil }
    alignment.map[i] = j
    i += 1; j += 1
  }
}

/// A plain match (`TextMatch` in the value's units) moved into the range space: every unit of the match pairs, or is a
/// gap unit; between its first and last paired units the range space holds only units paired with the match's, or
/// gap units of a gap that lies within the match. The text expected back is the range space's own over the moved
/// range. Nil when the match cannot be moved so.
func rangeSpaceMatch(_ match: TextMatch, value: [UInt16], ranged: [UInt16], alignment: RangeSpaceAlignment) -> TextMatch? {
  let start = match.range.location, end = start + match.range.length, map = alignment.map
  let units = start..<end
  guard end <= map.count, units.allSatisfy({ map[$0] != nil || isGapUnit(value[$0]) }) else { return nil }
  let paired = units.compactMap { map[$0] }
  guard let first = paired.first, let last = paired.last, last < ranged.count else { return nil }
  let kept = Set(paired)
  guard (first...last).allSatisfy({ k in
    kept.contains(k) || alignment.owners[k].map { !$0.isEmpty && $0.lowerBound >= start && $0.upperBound <= end } == true
  }) else { return nil }
  return TextMatch(range: NSRange(location: first, length: last - first + 1),
                   text: String(utf16CodeUnits: Array(ranged[first...last]), count: last - first + 1), markdown: match.markdown)
}

/// Where select_text writes a plain match (#214) (`placedMatch`), and the block breaks at its edges.
struct PlacedMatch: Equatable {
  var match: TextMatch
  /// The match was moved into the element's range space.
  var moved = false
  /// The value's unit right after the match is a line break the range space does not count (the end of a Chromium rich
  /// text's paragraph or list item), where a range's end, or a caret, is the next block's start: Chromium's selection
  /// then takes the break with it and its caret lands in the next block, which no read of its ranges can tell apart
  /// (hosted run 49951531401: "beta step" selected with the break after it, AXSelectedText reading "beta step"). The
  /// breaks an inline image shows are flagged alike: the range space has no unit for the image either, so an end there
  /// may take the image with it (run 49963962332: "Logo " before an image).
  var endsAtBreak = false
  /// The match's first unit is such a break ("\nThen"): the range space has no place before it but the next block's
  /// start, so the selection would leave the break out, and a caret before it would land after it.
  var startsAtBreak = false
}

/// Where select_text writes a plain match (#214): unchanged when the element's range space reads the value's own units
/// up to one unit past the match's end and the gap after it, or gives no text; else moved into the range space
/// (`rangeSpaceMatch`), or left unchanged, for the read-back to judge, when it cannot be moved; with the gaps at its
/// edges. A gap unit at an edge that the range space leaves out, or that it shows ambiguously, is flagged.
func placedMatch(_ match: TextMatch, plain: String, read: (NSRange) throws -> String?) rethrows -> PlacedMatch {
  let start = match.range.location, end = start + match.range.length
  let value = Array(plain.utf16)
  guard match.range.length > 0, start >= 0, end <= value.count else { return PlacedMatch(match: match) }
  // The whole gap after the match, and the unit after it: a gap read only in part could look paired.
  var past = end
  while past < value.count, isGapUnit(value[past]) { past += 1 }
  let through = min(value.count, past + 1)
  guard let ranged = try rangeSpacePrefix(length: through, read: read) else { return PlacedMatch(match: match) }
  let units = Array(ranged.utf16)
  if units.count >= through, Array(units[0..<through]) == Array(value[0..<through]) { return PlacedMatch(match: match) }
  let prefix = Array(value[0..<through])
  guard let alignment = alignedOffsets(value: prefix, ranged: units) else { return PlacedMatch(match: match) }
  let map = alignment.map
  let gap = { (i: Int) in i < prefix.count && isGapUnit(prefix[i]) }
  let unsure = { (i: Int) in map[i] == nil || alignment.ambiguous.contains(i) }
  var placed = PlacedMatch(match: match)
  placed.endsAtBreak = (gap(end) && unsure(end) && !unsure(end - 1)) || alignment.ambiguous.contains(end - 1)
  placed.startsAtBreak = gap(start) && unsure(start)
  guard let moved = rangeSpaceMatch(match, value: prefix, ranged: units, alignment: alignment) else { return placed }
  placed.match = moved
  placed.moved = moved.range != match.range || moved.text != match.text
  return placed
}

/// AXStringForRange of `range` in the element, read only after the element classifies open just before it (#405: a
/// parameterized read carries no role or subrole, so the classification is its own batch, and a field that turned
/// into a password field, or whose kind cannot be read, ends the request as `selectTextSecure` before anything of it
/// is read).
func guardedStringForRange(_ element: AXUIElement, ax: AXOps, range: NSRange, string: (AXUIElement, NSRange) -> String?) throws -> String? {
  guard let classification = ax.batch(element, classifyingAttributes), !valueReadClosed(classification) else { throw selectTextSecure }
  return string(element, range)
}

// MARK: #214: the read-back after the write

/// One read of the element's selection after select_text's write (`liveSelectionRead`): AXSelectedTextRange; the text
/// on it, AXSelectedText (or, when that reads nothing for a non-empty range, AXStringForRange of the range read); and
/// where the element has text markers (WebKit, Chromium), the selected marker range's own text
/// (AXStringForTextMarkerRange of AXSelectedTextMarkerRange). WebKit's rich text answers AXSelectedText and
/// AXStringForRange in its value's units while its selection lands by other units; its marker text is what its DOM
/// selects (hosted run 49951531401: "italic" written, AXSelectedText "italic", markers and the DOM "alic t").
/// `closed`: the element classified as a password field or unreadable (#405), so nothing of it was kept.
/// `markerUnread`: the element answered a selected marker range but gave no text for it. Its selection is then not
/// confirmed by AXSelectedText, which WebKit answers in other units than it selects by: `selectionCheck` holds it
/// unconfirmed.
struct SelectionRead: Equatable {
  var range: NSRange?
  var text: String?
  var marker: String?
  var closed = false
  var markerUnread = false
}

/// What one read shows of the selection select_text wrote.
enum SelectionCheck: String, Equatable {
  /// The element reads the range written, and the text on it is exactly the match's.
  case confirmed
  /// The element reads another range, or other text there.
  case mismatch
  /// The read gave no range, or no text on the range written: the selection cannot be judged.
  case unread
  /// The element reads the text, judged by its marker text alone (a non-Chromium web text, whose range reads back as
  /// written wherever it selected), and the text occurs again in the field: which occurrence is selected is not known.
  case indistinct
}

/// The read-back's rule (#214): `written` is the range select_text wrote and `expected` the match's text
/// (`TextMatch.text`). Confirmed only when the element reads exactly `written` and its selected text is `expected`: the
/// marker text where the element has one, with each run of line breaks counted as one and every other unit compared
/// exactly (`sameUnits`, #732) (WebKit's markers show one break
/// between blocks where its value shows two, and its AXSelectedText answers in other units than its selection, so
/// there the markers alone are what it selected), else AXSelectedText exactly, unit for unit. Any other range read, or
/// other text, is a mismatch, and so is a marker range without its text; a read missing the range or the text is
/// unread. The range is required as well as the
/// text, so a read taken before the app applied the write (its old selection) is never taken for the new one, even
/// when it holds the same words elsewhere (a phrase that prefix or suffix placed).
func selectionCheck(_ read: SelectionRead, written: NSRange, expected: String) -> SelectionCheck {
  if read.closed { return .unread }
  if let range = read.range, range != written { return .mismatch }
  // A field that reports a selection whose marker text it does not give cannot confirm it: not confirmed, so the poll
  // reads on for the window and the answer is selectUnconfirmed, never the note of a field reporting no selection.
  if read.markerUnread { return .mismatch }
  if let marker = read.marker {
    if !sameUnits(singleBreaks(marker), singleBreaks(expected)) { return .mismatch }
  } else if let text = read.text, !sameUnits(text, expected) {
    return .mismatch
  }
  return read.range != nil && (read.marker ?? read.text) != nil ? .confirmed : .unread
}

/// A caret's check after the text's (`selectionCheck` confirmed the text range first, so its offsets are the text's own):
/// confirmed when the element reads the empty range written, a mismatch on any other range, unread with none.
func caretCheck(_ read: SelectionRead, written: NSRange) -> SelectionCheck {
  if read.closed { return .unread }
  guard let range = read.range else { return .unread }
  return range == written ? .confirmed : .mismatch
}

/// `text` with each run of line breaks (\n, \r) as one \n.
func singleBreaks(_ text: String) -> String {
  var out = "", inBreak = false
  for scalar in text.unicodeScalars {
    if scalar == "\n" || scalar == "\r" { if !inBreak { out.append("\n") }; inBreak = true } else { out.unicodeScalars.append(scalar); inBreak = false }
  }
  return out
}

/// The string of `range` in the element (AXStringForRange); nil when the element gives none.
func stringForRange(of element: AXUIElement, range: NSRange) -> String? {
  guard range.location >= 0, range.length >= 0 else { return nil }
  var value = CFRange(location: range.location, length: range.length)
  guard let parameter = AXValueCreate(.cfRange, &value) else { return nil }
  var result: CFTypeRef?
  guard AXUIElementCopyParameterizedAttributeValue(element, kAXStringForRangeParameterizedAttribute as CFString, parameter, &result) == .success
  else { return nil }
  return plainText(result)
}

/// One read of the element's selection (`SelectionRead`): the range, AXSelectedText and AXSelectedTextMarkerRange in one
/// batch with the role and subrole, dropped whole when that reply classifies the element closed (#405's
/// `classifiedRead`); then at most one parameterized read, the one that classification is just before: the marker
/// range's text (`markerText`) where the element answers a marker range, which is then what judges the read
/// (`selectionCheck`), else AXStringForRange of the range when AXSelectedText reads nothing for a non-empty range. A
/// second would follow no classification of its own (#405; the final review of #214: the range's string, then the
/// marker text, with the batch's classification before the first only).
func liveSelectionRead(_ element: AXUIElement, ax: AXOps, string: (AXUIElement, NSRange) -> String?,
                       markerText: (AXUIElement, CFTypeRef) -> String?) -> SelectionRead {
  switch classifiedRead([kAXSelectedTextRangeAttribute, kAXSelectedTextAttribute, selectedTextMarkerRangeAttribute], request: { ax.batch(element, $0) }) {
  case .closed: return SelectionRead(closed: true)
  case .failed: return SelectionRead()
  case .read(let read):
    // A range past any field's length (NSNotFound for no selection) is no range read (`readbackLengthLimit`).
    let range = rangeWire(read.values[kAXSelectedTextRangeAttribute]).flatMap { wire -> NSRange? in
      guard let location = wire["location"], let length = wire["length"], location >= 0, length >= 0,
            location <= readbackLengthLimit, length <= readbackLengthLimit - location else { return nil }
      return NSRange(location: location, length: length)
    }
    var text = plainText(read.values[kAXSelectedTextAttribute])
    // The marker text, else unread unless the element says outright it has no marker range: a failed, null or
    // undecoded slot is not taken for an element without markers (the review of 0d5426ae..0ae90b55).
    let slot = read.values[selectedTextMarkerRangeAttribute]
    let marker = slot.flatMap { markerText(element, $0) }
    if slot == nil, let range, range.length > 0, text?.isEmpty ?? true { text = string(element, range) }
    // An empty AXSelectedText over a non-empty range, beside a marker range, says nothing of the selection: no text read.
    if slot != nil, let range, range.length > 0, text?.isEmpty == true { text = nil }
    return SelectionRead(range: range, text: text, marker: marker,
                         markerUnread: marker == nil && !read.absent.contains(selectedTextMarkerRangeAttribute))
  }
}

/// The selection as text markers (WebKit's, which Chromium also answers).
let selectedTextMarkerRangeAttribute = "AXSelectedTextMarkerRange"

/// A read judged as one of an element that has shown a selected marker range in this call (`known`: before the write,
/// or in an earlier read): a later read without its marker text is unread-marker, never judged by AXSelectedText alone.
func markerAware(_ read: SelectionRead, known: inout Bool) -> SelectionRead {
  var read = read
  if read.marker != nil || read.markerUnread { known = true } else if known, !read.closed { read.markerUnread = true }
  return read
}

/// Whether a WebKit rich text's selection written at `location` (value units) could have landed on the same text at
/// another place (#214): its setter counts one break per block where its value shows two, so a range written by value
/// offsets lands later by up to as many units as there are line breaks before it, never earlier, and reads back as
/// written wherever it landed. So the selection is in doubt when another occurrence of `text`, overlapping ones
/// included, starts within that shift after `location` (the final review of #214: "11" placed by its suffix in "Z",
/// "111.00" lands a unit late on the overlapping "11", which a search from the match's end missed). An occurrence past
/// the shift is out of the write's reach (the first form of the rule, any repeat after a break, held right selections
/// unconfirmed: runs 49981702721 and 49988018867). A match found through the Markdown map (`markdown`) counts the
/// attributed string's units, which WebKit's rich text can show a unit off the value's (run 49988018867: "core team"
/// found at 27, the value's at 28), so its own occurrence is not known to the unit there: two or more occurrences
/// starting from `location` to the shift's end are in doubt. A field with no break before `location` lands where
/// written.
func shiftCouldRepeat(_ text: String, at location: Int, in value: String, markdown: Bool = false) -> Bool {
  let hay = value as NSString, needle = (text as NSString).length
  guard needle > 0, location >= 0, location < hay.length else { return false }
  var shift = 0
  for i in 0..<location where hay.character(at: i) == 0x0A || hay.character(at: i) == 0x0D { shift += 1 }
  guard shift > 0 else { return false }
  let last = location + shift, enough = markdown ? 2 : 1
  var start = markdown ? location : location + 1, seen = 0
  while start <= last, start < hay.length {
    let found = hay.range(of: text, options: .literal, range: NSRange(location: start, length: hay.length - start))
    guard found.location != NSNotFound, found.location <= last else { return false }
    seen += 1
    if seen >= enough { return true }
    start = found.location + 1
  }
  return false
}

/// Whether a non-Chromium web text field may write its selection in other units than its value, so that the occurrence
/// rule (`shiftCouldRepeat`) applies (#214's final review: the rule held a Safari text area's right selection
/// unconfirmed, whose write lands where written). Read as its text-marker space against its value: WebKit's rich text
/// counts one break per block in its markers, as its setter does, where its value shows two, so the lengths differ;
/// a page's text area or input shows its value's own text in both (the units probe, run 50504835988, at rest and with a
/// selection in the field: AXLengthForTextMarkerRange of the element's range 48 and 31 against AXValue's 48 and 31 in
/// two text areas, 30 and 30 in an input, 380 against 393 in both rich editors, 8 against 9 in "Z", "111.00"). Safari
/// gives no other reading that tells the two apart: its text area and its contenteditable are both AXTextArea with no
/// subrole, with the same attribute names, role description and (unanswered) editable ancestors, and the text area's
/// one child names it as its editable ancestor as a paragraph does its editor (the attribute probe, run 50503541279;
/// what differs there is state, the selection a text area keeps while unfocused). Each of the two parameterized
/// reads is classified just before it (#405: `classify` false for a field that reads as a password field or whose kind
/// cannot be read); a field that classifies so is `closed`, read and written no further (ruling 1708's condition 4: the
/// high review of 3a745f14..3eb958a7 found it taken for one that may shift, so a caret was written into it and its
/// selected marker range read), and one whose reads fail is taken for one that may shift.
enum WebTextShift: Equatable {
  case mayShift, holds, closed
}

func webTextMayShift(valueLength: Int, classify: () -> Bool, markerRange: () -> CFTypeRef?, markerLength: (CFTypeRef) -> Int?) -> WebTextShift {
  guard classify() else { return .closed }
  guard let range = markerRange() else { return .mayShift }
  guard classify() else { return .closed }
  guard let length = markerLength(range) else { return .mayShift }
  return length != valueLength ? .mayShift : .holds
}

/// `webTextMayShift` of a live element: AXTextMarkerRangeForUIElement of the element, then AXLengthForTextMarkerRange of
/// it, each after a classification of its own.
func webTextMayShift(_ element: AXUIElement, ax: AXOps, valueLength: Int) -> WebTextShift {
  webTextMayShift(valueLength: valueLength, classify: {
    guard let classification = ax.batch(element, classifyingAttributes) else { return false }
    return !valueReadClosed(classification)
  }, markerRange: {
    var result: CFTypeRef?
    guard AXUIElementCopyParameterizedAttributeValue(element, "AXTextMarkerRangeForUIElement" as CFString, element, &result) == .success else { return nil }
    return result
  }, markerLength: { range in
    var result: CFTypeRef?
    guard AXUIElementCopyParameterizedAttributeValue(element, "AXLengthForTextMarkerRange" as CFString, range, &result) == .success,
          let result, CFGetTypeID(result) == CFNumberGetTypeID() else { return nil }
    return (result as! NSNumber).intValue
  })
}

/// The text of a marker range in the element (AXStringForTextMarkerRange); nil when it gives none.
func stringForMarkerRange(of element: AXUIElement, range: CFTypeRef) -> String? {
  var result: CFTypeRef?
  guard AXUIElementCopyParameterizedAttributeValue(element, "AXStringForTextMarkerRange" as CFString, range, &result) == .success else { return nil }
  return plainText(result)
}

/// How long select_text reads its selection back for, and how often (#214): an app applies the write in its own time
/// (Chromium's renderer, then its accessibility tree's update), so the first read can still show the old selection.
let selectReadbackWindowMs: Double = 500
let selectReadbackIntervalMs: Double = 15
/// Reads in a row that judge nothing before the read-back gives up as unread (an element that reports no selection).
let selectReadbackUnreadReads = 3

/// The read-back's record (the meta's `selectReadback`): the range written, the answer, the reads and their time; the
/// range the element last read when it was not the one written. Never a text. #715: the route, `markers` where the
/// selection was written as a text-marker range (no range written then: `markers` holds its offsets in the field's
/// marker text and how it was built and confirmed), else `range`, with why (`rangeBecause`).
struct SelectReadbackRecord: Equatable {
  var written: NSRange?
  var check: SelectionCheck
  var reads: Int
  var ms: Double
  var lastRange: NSRange?
  /// The match's range in the value when it was moved into the element's range space before the write (`placedMatch`).
  var valueRange: NSRange? = nil
  /// Where a non-Chromium web text confirmed by its marker text alone was judged for its write's shift: `rich` (a
  /// rich editor, whose setter can count other units than its value: the occurrence rule ran), `plain` (a page's
  /// text area or input, whose write lands where written: it did not). Nil where no such judgement was made.
  var shiftGuard: String? = nil
  /// #715: the marker route's record, nil on the range path.
  var markers: MarkerSelectRecord? = nil
  /// #715: why the range path was taken.
  var rangeBecause: MarkerRouteAbsence? = nil
  /// #715: the marker route's record where it was planned but built nothing (its `miss` says why).
  var unbuilt: MarkerSelectRecord? = nil
  /// #715: the field's text changed under the focus, so the request was found and planned again in it.
  var replanned = false
  /// #715: the field's text, read once more after the marker route confirmed, was not the text it was planned in: not
  /// confirmed.
  var changedAfter = false

  var wire: [String: Any] {
    var wire: [String: Any] = ["route": markers == nil ? "range" : "markers", "check": check.rawValue, "reads": reads, "ms": (ms * 10).rounded() / 10]
    if let written { wire["written"] = ["location": written.location, "length": written.length] }
    if let lastRange, lastRange != written { wire["lastRange"] = ["location": lastRange.location, "length": lastRange.length] }
    if let valueRange { wire["valueRange"] = ["location": valueRange.location, "length": valueRange.length] }
    if let shiftGuard { wire["shiftGuard"] = shiftGuard }
    if let markers { wire["markers"] = markers.wire }
    if let rangeBecause { wire["rangeBecause"] = rangeBecause.rawValue }
    if let unbuilt { wire["unbuilt"] = unbuilt.wire }
    if replanned { wire["replanned"] = true }
    if changedAfter { wire["changedAfter"] = true }
    return wire
  }
}

/// The read-back (#214): `read` every `selectReadbackIntervalMs` until `check` confirms a read, or for at most
/// `selectReadbackWindowMs`. Confirmed at the first confirmed read. Otherwise a mismatch once any read was one (an app
/// that later reads nothing does not clear what it showed), else unread; reads that judge nothing end it early, after
/// `selectReadbackUnreadReads` in a row, and a closed element at once. -> the record and the last read.
func awaitSelection(written: NSRange, check judge: (SelectionRead) -> SelectionCheck, read: () -> SelectionRead, now: () -> Double,
                    sleep: (Double) -> Void) -> (record: SelectReadbackRecord, last: SelectionRead) {
  let start = now()
  var reads = 0, unreadInARow = 0, mismatched = false
  var last = SelectionRead()
  var lastMismatch: SelectionRead?
  while true {
    last = read()
    reads += 1
    let check = judge(last)
    let elapsed = now() - start
    func done(_ check: SelectionCheck, _ shown: SelectionRead) -> (record: SelectReadbackRecord, last: SelectionRead) {
      (SelectReadbackRecord(written: written, check: check, reads: reads, ms: elapsed, lastRange: shown.range), shown)
    }
    if check == .confirmed { return done(.confirmed, last) }
    if check == .mismatch { mismatched = true; lastMismatch = last; unreadInARow = 0 } else { unreadInARow += 1 }
    if last.closed || elapsed >= selectReadbackWindowMs || (!mismatched && unreadInARow >= selectReadbackUnreadReads) {
      if mismatched, let lastMismatch { return done(.mismatch, check == .mismatch ? last : lastMismatch) }
      return done(.unread, last)
    }
    sleep(min(selectReadbackIntervalMs, selectReadbackWindowMs - elapsed))
  }
}

/// The text a selectUnconfirmed shows of what the element reads (`readbackQuoted`, cut to 80 units on a whole
/// character), or nil when it read none.
func selectionExcerpt(_ text: String?) -> String? {
  guard let text else { return nil }
  var cut = ""
  for character in text {
    if cut.utf16.count + String(character).utf16.count > 80 { return readbackQuoted(cut) + "…" }
    cut.append(character)
  }
  return readbackQuoted(cut)
}

/// #214's answer when the element does not read back what select_text asked for, of the "sent, effect not seen" family
/// (`clickUnconfirmed`, `typeUnconfirmed`): the range was written and accepted, but the field reports another selection,
/// so typing over it now would replace other text. What the field reads selected is shown when it was read; the
/// requested text is not repeated. A caret is placed only after its text read back right (`caretStep`: it was the
/// caret that did not show where it was written).
func selectUnconfirmed(app: String, type: TextSelectionType, last: SelectionRead, written: NSRange, caretStep: Bool,
                       reach: FallbackReach = .inReach) -> EngineError {
  let remedy = "Observe the app (take a screenshot or call getAXState()) before any retry, and never retry blindly. \(selectByKeys(type, app: app, reach: reach))"
  if caretStep {
    var seen = ""
    if let range = last.range { seen = range.length > 0 ? " The field reports text selected instead." : " The field reports its caret at character \(range.location + 1)." }
    return EngineError(name: "selectUnconfirmed",
      "The caret could not be confirmed: the requested text read back selected in \(app)'s field, but the caret written \(type == .cursorBefore ? "before" : "after") it does not show where it was written, so typing now could go elsewhere.\(seen) Do not type yet. \(remedy)")
  }
  var seen = ""
  if last.markerUnread, last.range == written {
    seen = " The field reports a selection where it was written, but does not give its text."
  } else if let range = last.range {
    // The marker text wherever the field gives one, since it judged the read (#732: never AXSelectedText in its place).
    if let excerpt = selectionExcerpt(last.marker ?? last.text) { seen = " The field reports \(excerpt) selected" }
    else { seen = " The field reports characters \(range.location + 1) to \(range.location + range.length) selected" }
    seen += range == written ? ", where the selection was written." : "."
  }
  let placing = type == .text ? "" : ", so no caret was placed beside it"
  return EngineError(name: "selectUnconfirmed",
    "The selection could not be confirmed: it was written to \(app)'s field and accepted, but the field does not report the requested text as selected\(placing), and typing now could replace other text.\(seen) Do not type over this selection. \(remedy)")
}

/// Whether the fallbacks select_text's answers name can reach the field (#214's fallback gate, run 50046734893): a
/// Chrome browser's page (principal class BrowserCrApplication, so not an Electron app's) while the app is not in front
/// took neither select_text's caret (backgroundClickRefused) nor a click's (0 of 114), so the answers name neither
/// there (the final review of #214) but what `macos/typing.md` says for it: the person, or another way. The Electron
/// fixture behind the same cover took both, as did Safari's page by a click.
enum FallbackReach: Equatable {
  case inReach
  case browserBehind
}

/// `FallbackReach` of the app at `appPath` with the app in front or not (`frontmost`).
func fallbackReach(info: [String: Any], frontmost: Bool) -> FallbackReach {
  info["NSPrincipalClass"] as? String == "BrowserCrApplication" && !frontmost ? .browserBehind : .inReach
}

/// The fallbacks' sentence where they are out of reach (`FallbackReach.browserBehind`).
func fallbackOutOfReach(_ app: String) -> String {
  "\(app) is not in front, and in a Chrome page behind another window neither a caret placed by selectText nor one placed by a pointer takes: ask the person to bring \(app) to the front, or observe the app and choose another way."
}

/// What works where select_text refuses or cannot confirm (#214; gate `select-text-fallback`, runs 49988018867 and
/// 50046734893: every row, in front and behind a cover, on Chromium's and Safari's rich text, but a Chrome page behind
/// another window): the caret placed by a click, then moved or extended by keys, and the selection checked in a
/// screenshot before typing. The line's end only where the text ends the line: super+shift+Right runs past an inline
/// image and the text after it (the final review of #214). A screenshot, not getAXState(): these answers come mostly from
/// Safari's rich text, whose AXSelectedText misreads a selection made by keys (run 50505993142: "Logo " selected, "ne\nli"
/// reported). One sentence, for the answers' ends.
func selectByKeys(_ type: TextSelectionType, app: String = "the app", reach: FallbackReach = .inReach) -> String {
  if reach == .browserBehind { return fallbackOutOfReach(app) }
  switch type {
  case .text:
    return "To select the text another way, click just before its first character, then press pressKey(\"shift+Right\") once per character (or, only if the requested text ends the line, pressKey(\"super+shift+Right\") once), and check the selection in a screenshot before typing over it (in rich text, the selected text getAXState() reports can be other text than is selected)."
  case .cursorBefore:
    return "To place the caret another way, click just before the text's first character, and check where the caret is in a screenshot before typing."
  case .cursorAfter:
    return "To place the caret another way, click just after the text's last character, and check where the caret is in a screenshot before typing."
  }
}

/// #214's answer when a non-Chromium web text (Safari's) reads back the requested text by its marker text alone and the
/// text occurs again in the field (`SelectionCheck.indistinct`): its range reads back as written wherever it selected,
/// so which occurrence holds the selection is not known.
func selectIndistinct(app: String, type: TextSelectionType, reach: FallbackReach = .inReach) -> EngineError {
  let placing = type == .text ? "" : ", so no caret was placed beside it"
  return EngineError(name: "selectUnconfirmed",
    "The selection could not be confirmed: the requested text occurs more than once in \(app)'s field, and the field reports that text selected but not which occurrence\(placing), so typing now could replace the other one. Do not type over this selection. Observe the app (take a screenshot or call getAXState()) before any retry, and never retry blindly. \(selectByKeys(type, app: app, reach: reach))")
}

/// #214's answer when the field classifies closed (#405: a password field, or one whose kind cannot be read) while its
/// selection is read back: nothing more of it is read or written.
func selectClosedAfterWrite(app: String) -> EngineError {
  EngineError(name: "selectUnconfirmed",
    "The selection could not be confirmed: it was written to \(app)'s field, but the field now reads as a password field or one whose kind cannot be read, so its selection is not read and nothing more was written. Do not type over this selection. Observe the app (take a screenshot or call getAXState()) before any retry, and never retry blindly.")
}

/// #214: a selection whose end, or a caret after the text, falls where the value shows a block break its ranges do not
/// count (`placedMatch`'s `endsAtBreak`), or a selection or a caret before the text that starts with one
/// (`startsAtBreak`, `atStart`): refused before anything is written, since the app would take the break with
/// the selection, or put the caret in the next block, and no read of its ranges could tell. Since #715 only on the range
/// path: where the field's text markers could not place the edge (`MarkerRouteAbsence`), which in Chromium's and
/// WebKit's rich text as measured they always could. The fallback it names:
/// the caret by select_text's cursor_before or a click, keys one character at a time (the line's end only where the
/// text ends the line: it runs past an inline image and the text after it), and the selection checked before typing;
/// none where `reach` puts them out of reach (a Chrome page behind another window).
func selectAtBreakRefused(app: String, type: TextSelectionType, atStart: Bool = false, reach: FallbackReach = .inReach) -> EngineError {
  let check = "check the selection (take a screenshot or call getAXState()) before typing over it"
  if atStart {
    let what = type == .text ? "neither its text markers nor its character ranges could start a selection at that break: the ranges would leave the break out, so typing over it would not join the two"
      : "neither its text markers nor its character ranges could place a caret before that break: the ranges put it after the break, at the start of the next paragraph or list item"
    let instead: String
    if reach == .browserBehind {
      instead = (type == .text ? "Leave the line break out of the requested text; or, to take it too: " : "") + fallbackOutOfReach(app)
    } else {
      instead = type == .text
        ? "Leave the line break out of the requested text; or, to take it too, place the caret before the text after it with selectText and selectionType \"cursor_before\", press pressKey(\"Left\"), then pressKey(\"shift+Right\") once per character, the line break counting as one, and \(check)."
        : "Place the caret before the text after the break with selectText and selectionType \"cursor_before\", then press pressKey(\"Left\"), and check where the caret is (take a screenshot or call getAXState()) before typing."
    }
    return EngineError(name: "selectionNotSettable",
      "Nothing was selected: the requested text starts with the line break between two paragraphs or list items in \(app)'s field, and \(what). \(instead)")
  }
  let what = type == .text ? "its text markers could not place the selection's end there, and its character ranges cannot end a selection there without taking the line break or image after it, so typing over it could join the next paragraph or list item to it or delete the image"
    : "its text markers could not place the caret there, and by its character ranges a caret there lands after the line break or image, at the start of the next paragraph or list item or past the image"
  let instead: String
  if reach == .browserBehind {
    instead = fallbackOutOfReach(app)
  } else {
    instead = type == .text
      ? "Instead, place the caret before the text with selectText and selectionType \"cursor_before\" (or, if that fails, click just before its first character), then press pressKey(\"shift+Right\") once per character (or, only if the requested text ends the line, pressKey(\"super+shift+Right\") once), and \(check)."
      : "Instead, place the caret before the text with selectText and selectionType \"cursor_before\" (or, if that fails, click just before its first character), then press pressKey(\"Right\") once per character (or, only if the requested text ends the line, pressKey(\"super+Right\") once); or click just after its last character. Check where the caret is (take a screenshot or call getAXState()) before typing."
  }
  return EngineError(name: "selectionNotSettable",
    "Nothing was selected: the requested text ends at the end of a paragraph or list item, or right before an inline image, in \(app)'s field, where \(what). \(instead)")
}

/// The note a select_text success carries when its selection could not be read back (#214): the element reports no
/// selected range or text, as type_text's success into an element that is not a text field says (#587).
let selectNotConfirmedNote = "The text was selected, but the field does not report its selection, so the selection could not be read back to confirm it. Observe the app (take a screenshot or call getAXState()) before typing over it."

extension Engine {
  /// `select_text {app, element, text, prefix?, suffix?, selection_type?}`.
  func selectText(_ args: [String: Any], _ context: ExecutionContext) throws -> Any {
    guard let text = args["text"] as? String else { throw EngineError.invalidArguments("text is required") }
    let prefix = args["prefix"] as? String ?? "", suffix = args["suffix"] as? String ?? ""
    let typeName = args["selection_type"] as? String ?? "text"
    guard let selectionType = TextSelectionType(rawValue: typeName) else {
      throw EngineError.invalidArguments("selection_type must be text, cursor_before or cursor_after")
    }
    let token = try requiredElementToken(args, context, method: "select_text")

    var meta = InputMeta(context)
    do {
      let (app, appPid, guarding) = try inputPrologue(args, context, meta: &meta)
      let target = try targetElement(token, app: app, appPid: appPid, context: context)
      meta.inputRoute = .action
      let ax = AXOps.live
      let checkAfterFocus = try selectionSettableBeforeFocus(target.element, ax: ax)
      var searched = try selectionSearchText(target.element, observedRole: target.entry.identity.role, ax: ax,
                                             attributed: attributedValue(of:length:))
      guard var found = textMatch(of: text, prefix: prefix, suffix: suffix, markdown: searched.markdown, plain: searched.plain) else {
        throw selectTextNotFound
      }
      // #214: the answers' fallbacks are out of reach in a Chrome page behind another window (`FallbackReach`), read
      // only where an answer names them.
      let reach = { () -> FallbackReach in
        let info = (NSDictionary(contentsOfFile: app.appPath + "/Contents/Info.plist") as? [String: Any]) ?? [:]
        return fallbackReach(info: info, frontmost: frontmostIsTarget(frontmostPid(), pid: target.owner, appPid: appPid))
      }
      // #715: in a Chromium app's or a WebKit page's rich text, the selection goes by the field's own text markers
      // (MarkerSelect.swift), planned here from reads alone; a Chromium end right before an inline image is refused.
      let symbols = SelectMarkerSymbols.live
      let engine = webAccessibility.pageEngine(app.appPath)
      let plan = {
        try markerRoutePlan(engine: engine, symbols: symbols,
                            settable: { ax.isSettable(target.element, selectedTextMarkerRangeAttribute) },
                            field: { symbols.map { MarkerField(.live(target.element, ax: ax, symbols: $0)) } }, found: found,
                            plain: searched.plain, attributed: searched.attributedText, type: selectionType,
                            refuseBeforeObject: { selectBeforeObjectRefused(app: app.displayName, type: selectionType, reach: reach()) })
      }
      var planned = try plan()
      // #214: a plain match moved into the element's range space where it counts other units than its value; an end at
      // a block break no range can hold, or a start at one, is refused before anything is written.
      var match = found
      let place = { () throws -> Void in
        guard !found.markdown, let plain = searched.plain else { return }
        let placed = try placedMatch(found, plain: plain, read: { try guardedStringForRange(target.element, ax: ax, range: $0, string: stringForRange(of:range:)) })
        if placed.endsAtBreak, selectionType != .cursorBefore { throw selectAtBreakRefused(app: app.displayName, type: selectionType, reach: reach()) }
        if placed.startsAtBreak, selectionType != .cursorAfter {
          throw selectAtBreakRefused(app: app.displayName, type: selectionType, atStart: true, reach: reach())
        }
        match = placed.match
      }
      if planned.route == nil { try place() }
      // Route 3's held activation when the app does not believe it has focus (FocusHold.swift), before the focus.
      if actionRoute(for: target, app: app, connection: context.connection) == .activation {
        try holdElementFocus(target, app: app, appPid: appPid, guarding: guarding, context: context, meta: &meta)
      }
      try focusField(target, app: app, appPid: appPid, guarding: guarding, context: context, meta: &meta)
      try selectionSettableAfterFocus(target.element, ax: ax, due: checkAfterFocus)
      // #359: a pointer press posted to the app within the window (an earlier click, or the focus's own fallback click)
      // may land after the write and move the caret back: its range is let settle first.
      awaitPendingClick(on: target.element, pids: [appPid, target.owner], meta: &meta)
      // #715 (ruling 1708, condition 4): a field the wait read as a password field is asked nothing more, on either path,
      // even if it reads open again (the medium review of 3a745f14..62c445a6).
      if meta.pendingClick?.wait?.closed == true { throw selectTextSecure }
      // #732: the match was planned in the text read before the focus; a field that changed it since is refused here.
      let held = try selectionSearchTextHeld(target.element, planned: searched.plain, ax: ax)
      if held != .held { throw selectTextChanged(app: app.displayName, type: selectionType, held: held, reach: reach()) }
      // #715: a request is judged against the text its write is made in (the high review of 3a745f14..3eb958a7). Its
      // value held (#732, above), the field's attributed string or its Markdown rendering can still have changed with the
      // focus (bold moved between two like words): where it did, the request is found, planned and placed again in it,
      // and one no longer found is refused with nothing written.
      var replanned = false
      let now = try selectionSearchText(target.element, observedRole: target.entry.identity.role, ax: ax, attributed: attributedValue(of:length:))
      if let again = try refound(text, prefix: prefix, suffix: suffix, then: searched, now: now) {
        searched = now
        found = again
        match = again
        planned = try plan()
        replanned = true
        if planned.route == nil { try place() }
      }
      try guarding.checkInFlight()
      var rangeBecause = planned.absence
      var unbuilt: MarkerSelectRecord?
      if let route = planned.route {
        // The field's text once more after the route confirmed: still the text it was planned in.
        let unchanged = { () throws -> Bool in
          do {
            let after = try selectionSearchText(target.element, observedRole: target.entry.identity.role, ax: ax, attributed: attributedValue(of:length:))
            return sameSearchText(after, searched)
          } catch let error as EngineError where error.message == selectTextSecure.message {
            throw selectClosedAfterWrite(app: app.displayName)
          }
        }
        if let answer = try markerSelect(route, type: selectionType, target: target, app: app, appPid: appPid, guarding: guarding, context: context,
                                         reach: reach, meta: &meta, replanned: replanned, unchanged: unchanged, unbuilt: &unbuilt) {
          return answer
        }
        // Planned, but not built after the focus: #214's range path, with its placement and refusals now. A refusal there
        // carries the route's record, whose `miss` says what did not build (run 50563083088 refused with none).
        rangeBecause = .unbuilt
        do { try place() } catch {
          meta.selectReadback = SelectReadbackRecord(written: nil, check: .unread, reads: 0, ms: 0, lastRange: nil, rangeBecause: .unbuilt,
                                                     unbuilt: unbuilt, replanned: replanned)
          throw error
        }
      }
      // #214: the text's own range is written first, for a caret too, and read back from the element itself (never the
      // app's focused element, which a minimized window does not answer) until it shows exactly the match's text; a caret
      // is then written at the text's start or end and read back at that place.
      let textRange = match.range
      // Whether the element answers a selected marker range (`markerAware`): one that does is judged by its marker text
      // in every read. A slot that is not outright absent counts as one.
      var markersKnown = false
      switch classifiedRead([selectedTextMarkerRangeAttribute], request: { ax.batch(target.element, $0) }) {
      case .closed: throw selectTextSecure
      case .failed: break
      case .read(let read): markersKnown = !read.absent.contains(selectedTextMarkerRangeAttribute)
      }
      var written = AXError.failure
      // The person's intervention checked again right before the write: a marker build that came to nothing, and the
      // placement after it, read the field for a while (the high review of 3a745f14..3eb958a7).
      try guarding.checkInFlight()
      try NativeStop.check()  // the marker classification above can block
      cursor.afterElementAction(connection: context.connection.id, app: app.key, element: target.element, storedFrame: target.entry.frame) {
        meta.posting { written = ax.write(target.element, kAXSelectedTextRangeAttribute, axRangeValue(CFRange(location: textRange.location, length: textRange.length))); return true }
        return written == .success
      }
      context.connection.markActed(app)
      guard written == .success else { throw EngineError(name: "actionFailed", "The element did not accept the text selection.") }
      let read = {
        markerAware(liveSelectionRead(target.element, ax: ax, string: stringForRange(of:range:), markerText: stringForMarkerRange(of:range:)), known: &markersKnown)
      }
      var readback = awaitSelection(written: textRange, check: { selectionCheck($0, written: textRange, expected: match.text) }, read: read,
                                    now: ax.now, sleep: ax.sleep)
      // #405: a field that classifies closed while its selection is read back is read and written no further.
      if readback.last.closed { meta.selectReadback = readback.record; throw selectClosedAfterWrite(app: app.displayName) }
      // A non-Chromium web text confirmed by its marker text alone: its range reads back as written wherever it selected,
      // so in a rich editor, whose setter can count other units than its value, a text its write could have reached
      // again is not confirmed (the review of 0d5426ae..0ae90b55; the final review of #214: rich editors only).
      if readback.record.check == .confirmed, readback.last.marker != nil, webAccessibility.pageEngine(app.appPath) != .chromium {
        let shift = webTextMayShift(target.element, ax: ax, valueLength: (searched.plain as NSString?)?.length ?? 0)
        if shift == .closed { meta.selectReadback = readback.record; throw selectClosedAfterWrite(app: app.displayName) }
        let rich = shift == .mayShift
        readback.record.shiftGuard = rich ? "rich" : "plain"
        if rich, shiftCouldRepeat(match.text, at: found.range.location, in: searched.plain ?? searched.markdown?.text ?? "", markdown: found.markdown) {
          readback.record.check = .indistinct
        }
      }
      var finalRange = textRange
      if selectionType != .text, readback.record.check == .confirmed || readback.record.check == .unread {
        let caret = selectionType.selection(textRange)
        finalRange = NSRange(location: caret.location, length: 0)
        try guarding.checkInFlight()
        meta.posting { written = ax.write(target.element, kAXSelectedTextRangeAttribute, axRangeValue(caret)); return true }
        guard written == .success else { throw EngineError(name: "actionFailed", "The element did not accept the text selection.") }
        let placed = finalRange
        let caretReadback = awaitSelection(written: placed, check: { caretCheck($0, written: placed) }, read: read, now: ax.now, sleep: ax.sleep)
        if caretReadback.last.closed { meta.selectReadback = caretReadback.record; throw selectClosedAfterWrite(app: app.displayName) }
        var record = caretReadback.record
        record.reads += readback.record.reads
        record.ms += readback.record.ms
        // A text that read nothing leaves the caret unconfirmed too.
        if readback.record.check == .unread, record.check == .confirmed { record.check = .unread }
        readback = (record, caretReadback.last)
      }
      // The range type_text right after expects to type over (#359).
      clickOrdering.selectionWritten(pid: appPid, range: finalRange)
      var record = readback.record
      if match.range != found.range { record.valueRange = found.range }
      record.rangeBecause = rangeBecause
      record.unbuilt = unbuilt
      record.replanned = replanned
      meta.selectReadback = record
      switch record.check {
      case .confirmed: return ["meta": meta.wire]
      case .unread: return ["meta": meta.wire, "note": selectNotConfirmedNote]
      case .mismatch:
        throw selectUnconfirmed(app: app.displayName, type: selectionType, last: readback.last, written: record.written ?? textRange, caretStep: record.written != textRange,
                                reach: reach())
      case .indistinct:
        throw selectIndistinct(app: app.displayName, type: selectionType, reach: reach())
      }
    } catch let error as EngineError {
      throw withMeta(error, meta)
    }
  }
}
