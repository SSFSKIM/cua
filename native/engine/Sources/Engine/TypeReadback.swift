import ApplicationServices
import Foundation

// type_text's read-back (#354; the design session's ruling 1ea561bc:585 on the spike's findings, the native engine
// spec's Decision Log, the #354 entry). The vendor answers once its events are posted; cua's keyed route answers once
// the field reads what was typed. The rule is the spike's reader (`probe/354-measure`, scripts/probe-354-fences/logic.swift
// and fence.swift `Fence354Readback`), with the ruling's guards added:
// - Before the first event, the focused field is snapshotted in the only order allowed: focus, then role and subrole,
//   and value and selected range (UTF-16, as AX counts) only for a text-entry role (`typeReadbackTextRoles`) that is
//   not secure. Chrome's canvas exposes an empty string value that is not its text, so a string value alone never
//   makes a field readable.
// - A concealed request (a `{{secret:…}}` substitution; the design session's ruling 1ea561bc:589) keeps the read-back as
//   equality only: the expected value is built and compared in buffers the read-back owns, zeroed after each use, and a
//   mismatch says only that the field does not match what was typed, with no excerpt, values or lengths (a length
//   tells the secret's). A secure field's value is never read, concealed or not (#414 confirms it by its length).
// - The expected value is the snapshot's with the selected range replaced by the typed text. A text area whose value
//   was a lone "\n" (an empty contenteditable's empty line, which typing replaces) may read the typed text alone
//   instead (#665, `readbackEmptyLineExpected`). Where the field counts its range in other units than its value
//   (Chromium's rich text past its first block), the range is placed in the value's units first, and where an edge lies
//   at a gap its ranges do not count, each place it can be is a candidate (#716, TypeReadbackPlacement.swift).
// - After the last event, the same field is polled until its value equals the expected one, at most
//   `typeReadbackBudgetMs`, its role and subrole read again before every value read: a field that turns secure or
//   unreadable is read no further. Equal, and the field still the app's focused element (one that Safari's text-marker
//   route found, #395, still reading AXFocused true itself: `readbackStillFocused`): success, `confirmed` in the
//   meta. Anything else is `typeUnconfirmed`, never retried; only a mismatch on a field that stayed readable carries
//   values, a bounded excerpt around the first difference (`readbackExcerpt`) and both lengths.
// - A read that fails (#590, ruling 1225), in the snapshot or a poll, is read again a bounded number of times within
//   the phase's time before its reason is answered (`ReadbackRetry`, TypeReadbackSettle.swift), never reading more than
//   its first try could: the field is classified again before every further value or range read (ruling 1244). A
//   failure that stays names its read in the record (`readFailure`), never its value. A read that answered and
//   disagreed is answered as before.
// - Ruling 1250's two rules, each decided in one place. R1: the field's classification (role, subrole, open or secure:
//   `ReadbackIdentity`) is the lookup's when the lookup classified it, else the snapshot's first, and every later
//   classification is compared with it by `readbackClassify` alone; any difference ends the read-back. R2: under
//   select_text's range, every answer of the snapshot but a field whose range it read is selectionChanged
//   (`readbackSnapshot`), so nothing is typed or pasted.
// - No text field (#587, rulings 1219 and 1247): an element the application names as its focus whose role is not a text
//   field's is typed into and answered as the vendor answers it, success, with a note that the text is not confirmed
//   (`readbackUnreadNote`); its record says `confirmed: false` and why. A request that is concealed is never a success
//   there, and no concealed request's answer after its first key advises observing the app (`readbackConcealedRemedy`);
//   under select_text's range nothing is typed (`selectionChanged`). No focused element found stays `typeUnconfirmed`:
//   cua does not vouch for typing it cannot place, though the vendor answers it.
// - Equality proves nothing when the expected value is the snapshot's own (the selection already held the typed text:
//   the review of 9020bb18..dad56362, P1, #354's race itself, since a late select-all could still rewrite the field). Then
//   the selected range must also read the caret past the insertion, {location + typed length, 0}, which differs from the
//   snapshot's non-empty selection, and only an equal value read taken after that caret read counts (the review of
//   dad56362..af1860ef, P1); without both within the budget, `typeUnconfirmed` (`unchanged`). The same holds at a
//   checkpoint before a key.
// - A value at Chromium's AXValue cap (`typeReadbackValueCap`, #350) may be cut, so it never compares: unconfirmed, with
//   no values. So is an expected value at the cap, which a whole field and a cut one would read alike.
// - Keys in the text (the design session's ruling 1ea561bc:589, call 2). In a multi-line field (an AXTextArea, which is
//   how a text area and a contenteditable read, unless its subrole is one the cells show does not read a Return back,
//   `typeReadbackReturnUnreadSubroles`) a Return is text: "\n" in the expected value, read back like any character. A
//   key that can leave the field or submit it (a Return in a single-line field, a Tab anywhere, any other keyed control
//   character) is a checkpoint: the text typed since the last one must read back before the key is posted, so it never
//   submits text that went in wrong; the key adds nothing to the expected value, and every one posted is counted
//   `keysUnconfirmed`, its effect not confirmed. Text after it is expected in the same field, so focus that moved with a
//   Tab answers `fieldChanged`.
// - A posted click can land after the snapshot and move the caret back (#359, ruling 1ea561bc:785, ClickOrdering.swift):
//   within its window the snapshot first waits for the field's range to hold still, and within a second of select_text
//   for the range select_text wrote, which still missing at the cap means nothing is typed (`selectionChanged`).
// - A password field (#414; the design session's rulings 1ea561bc:826, which applies paste's ruling 808 to type_text, 833
//   on what its success says and 839 on a field that has no count; the native engine spec's Decision Log, the #414
//   entry) is confirmed by its length, never its value. It is a field #405's classification finds secure, with a role
//   read and a field's role (`readbackPasswordField`: AXSecureTextField by role or subrole, or a text-entry role whose
//   subrole cannot be read). A field the lookup already took for one (the marker route's classification, the walk's
//   claim by role) is held to it: the snapshot's own role and subrole reading no password field refuse it
//   `noLongerSecure`, nothing more read. After its role and subrole, every read of it is one batch of its role,
//   subrole, selected range and character count (`readbackLengthAttributes`), classified from that same reply
//   (`readbackLength`): a reply that is no longer such a field ends it. The count and range stay here, compared and
//   never formatted, kept on the record or emitted. A wait for select_text's range is refused `selectionChanged` before
//   any batch (at a field the lookup took for one, before any read of it, its role included), nothing typed, since
//   select_text never selects in a password field; a count read that fails at the
//   snapshot is refused before the settle. The starting point (`readbackLengthBasis`): the count with the range; the
//   count alone in an empty field whose range cannot be read; or, where the field has no count at all (absent, never a
//   read that failed), the caret alone from an empty selection; a count or such a caret past `readbackLengthLimit` is
//   no field's. The expected count is the start's less the selection plus the typed text's UTF-16 units, as AX counts
//   both; whenever the range was read, the caret must also sit right after the text, {location + typed, 0}, in the
//   same reply, whatever the selection held, and a concealed request answers a wrong caret as it answers a wrong count
//   (`lengthMismatch`), so no answer depends on whether a secret is as long as the selection it replaced. A match counts
//   only once the same reply has held for the quiet window (`typeReadbackLengthDwellMs`, ruling 1ea561bc:842): a reply
//   read between an app's last two keys can match when a character was added, and a genuine field never moves away
//   from a final match. The window is read at the poll's interval, its two reads both inside the budget, and a match
//   confirms only once a focus check, one AX call, finds the field focused within the budget too (ruling 1ea561bc:851).
//   A literal request's poll ends at a reply that leaves a held match, or one past any genuine field's
//   (`readbackLengthOvershoots`); a concealed request's goes on to the budget's end, its hold checks only gating its
//   success, and its failure's reason is a function of one final batch and the focus read after it alone (the review of
//   a1939d2f..e8e2702e), so its reason does not depend on its secret, though when it answers can (#423). A focus check
//   that cannot finish is unknown, never a moved focus. A success that a length check confirmed names its strength
//   (`confirmation: "length"`) and its note says what a length proves (`readbackLengthNote`); a literal request of keys
//   alone confirms no length and claims none; a failure carries its reason alone. A count cannot tell a wrong character
//   from a right one.
// The paste route (Paste.swift, an input method or a background app's unknown source) is read back by this same
// machinery (#361, `typeTextByPaste`): each pasted line a unit with no key, each newline a Return, so a Return the field
// does not take as text is the same checkpoint where no effect showed the text before it land; its snapshot is taken
// after the paste's activation, its final poll once the pasteboard is restored, before the activation ends, every
// poll bounded by the request's deadline (`remainingMs`). Its delivery stays #187's. Its requests are never concealed.

/// The poll's budget after the last event (or before a checkpoint's key), its interval, and the messaging timeout of
/// every read: the spike's soft 1000 ms, 5 ms polls and 100 ms AX timeout, whose confirmed reads took p50 26 to 34 ms.
let typeReadbackBudgetMs: Double = 1_000
let typeReadbackPollIntervalMs: Double = 5
/// A password field's quiet window (#414; the design session's ruling 1ea561bc:842): a length read that matches confirms
/// only once the same read has held unchanged this long, read at `typeReadbackPollIntervalMs` within the budget. A batch
/// starts only while a messaging timeout, T, is left of the budget (ruling 1ea561bc:851), so the read that closes the
/// window starts by the budget less T, and a field must take the text within that less this: 1000 − 100 − 220 = 680 ms
/// of the last post. One constant for
/// every lane, never one per lane, sized at three times the slowest lane's drain in the hosted qualification's full
/// run: AppKit's gap p99 of 72.6 ms (218 ms; direct fixture edit gaps ending after the last post, n=269), above Chrome for
/// Testing's 29 ms, Safari's 24 ms and the parity Electron lane's 25 ms. Raise it if a lane's measured drain p99, times
/// three, passes it.
let typeReadbackLengthDwellMs: Double = 220
let typeReadbackMessagingTimeout: Float = 0.1
/// T, `typeReadbackMessagingTimeout` in milliseconds (100), rounded off its Float: a password field's length batch
/// starts only while this much is left of the budget, so one that takes all of it still ends inside (#414).
let typeReadbackMessagingTimeoutMs = (Double(typeReadbackMessagingTimeout) * 1_000).rounded()
/// Chromium cuts a text field's AXValue at 10,000 (#290's hosted measurement: a 20,499-character ASCII field read back
/// 10,000 long; #350): a read at that length may be cut, and so may compare equal to an expected value that is not the
/// field's (`readbackMayBeTruncated`).
let typeReadbackValueCap = 10_000
/// The mismatch excerpt: this many UTF-16 units before and after the first difference, of each of expected and actual,
/// so a mismatch carries at most about 400 units of the field whatever its length.
let typeReadbackExcerptRadius = 100
/// The roles whose value is their text: a text field (a search field is its subrole), a text area (Chromium, WebKit and
/// Gecko expose a contenteditable region as one), and a combo box, whose value is its field's text.
let typeReadbackTextRoles: Set<String> = [kAXTextFieldRole, kAXTextAreaRole, kAXComboBoxRole]

/// A field's AXSubrole as read: a string, absent (no value, unsupported), or a read that failed.
enum ReadbackSubrole: Equatable {
  case value(String)
  case absent
  case failed
}

/// Why a type_text is unconfirmed (the meta's `typeReadback.reason`). Only `valueMismatch` reports values.
enum TypeReadbackReason: String, Equatable {
  case noFocusedElement, roleUnreadable, secure, notTextField, valueUnreadable, rangeUnreadable, possiblyTruncated
  case valueMismatch, concealedMismatch, unchanged, becameSecure, fieldUnreadable, fieldChanged
  /// The field's range was not select_text's within the cap (#359), or the field is a password field, which select_text
  /// never selects in (#414): nothing was typed.
  case selectionChanged
  /// A password field's (#414): its count could not be read (a read that failed, none with no empty selection to stand
  /// on instead, or one past any field's); its range could not be read while it held text, or did not lie inside its
  /// count; its count was never the expected one, or a concealed request's caret was not right after the text; a literal
  /// request's caret was not right after the text, with its count, where it has one, as expected; it stopped
  /// classifying as a password field.
  case lengthUnreadable, selectionUnreadable, lengthMismatch, caretMismatch, noLongerSecure
  /// #716: the field may count its selected range in other units than its value, and where the text should be is not
  /// known: the range could not be placed in the value (`ReadbackPlacement.unplaced`); or the field reads as the text
  /// typed at one of the places the range can be, but as a dropped or doubled Return at another too
  /// (`readbackCollidingCandidates`); or (Safari, whose range counts as its text markers do) the field reads as the text
  /// typed a little later than the range (`readbackTypedLater`). No excerpt claims a mismatch.
  case selectionUnplaced
}

/// #716: why a plain request answered `selectionUnplaced`: the range could not be placed in the value's units, the last
/// read was a candidate a wrong result reads as well, or (Safari) it read as the text typed a little later than the range.
/// #719 (`caret`): Safari's marked placement read as expected, but its caret never stood right after the text, so a wrong
/// result that reads alike was not ruled out (text typed on the other side of an image, which the value shows nothing
/// of; two hard breaks for a paragraph's two).
enum TypeReadbackUnplaced: String, Equatable {
  case range, ambiguous, later, caret
}

/// Whether a field's value and range may not be read by themselves: role or subrole AXSecureTextField, or a role or
/// subrole that cannot be read, except a subrole on a role never secure text entry (`neverSecureRoles`, #525), as
/// `valueClassification` has it. Fails closed. Such a field that is a password field (`readbackPasswordField`) is read
/// only through its length batch (#414); any other is read no further.
func readbackSecure(role: String?, subrole: ReadbackSubrole) -> Bool {
  guard let role else { return true }
  if role == "AXSecureTextField" { return true }
  switch subrole {
  case .value(let found): return found == "AXSecureTextField"
  case .absent: return false
  case .failed: return !neverSecureRoles.contains(role)
  }
}

/// `before` with the UTF-16 `range` replaced by `typed`; nil when the range does not lie inside `before`.
func readbackExpected(before: String, range: NSRange, typed: String) -> String? {
  let value = before as NSString
  guard range.location >= 0, range.length >= 0, range.location <= value.length, range.length <= value.length - range.location else { return nil }
  return value.replacingCharacters(in: range, with: typed)
}

/// #665: what a text area that read as a lone "\n" before typing may read once typed into: the typed text alone. That
/// lone newline is an empty contenteditable's value (its empty line; MAWS's composer in the dogfood run of 2026-12-06),
/// which the first character replaces, so the expected value's extra "\n" never reads back. Only for an AXTextArea
/// whose value was exactly "\n", with a caret (no selection) at either end of it and text typed that is neither empty
/// nor that newline; nil otherwise, so every other comparison stands and a read of anything else still differs. A
/// caller accepts it beside the expected value, never in its place (a field that keeps the newline still reads the
/// expected value), and only with the caret read right after the text.
func readbackEmptyLineExpected(role: String, before: [UInt16], range: NSRange, typed: [UInt16]) -> [UInt16]? {
  guard role == kAXTextAreaRole, before == [0x0A], range.length == 0, range.location == 0 || range.location == 1,
        !typed.isEmpty, typed != before else { return nil }
  return typed
}

/// Whether a value read may be cut at Chromium's cap: its length sits at the cap, counted in UTF-8 bytes (Blink cuts a
/// string attribute to at most that many bytes, at a character boundary, so up to 3 short) or in UTF-16 units (a cut
/// that kept a surrogate pair whole, 1 short). A value past the cap was not cut there (TextEdit's are whole) and
/// compares.
func readbackMayBeTruncated(_ value: String) -> Bool {
  let bytes = value.utf8.count, units = (value as NSString).length
  return (typeReadbackValueCap - 3...typeReadbackValueCap).contains(bytes) || (typeReadbackValueCap - 1...typeReadbackValueCap).contains(units)
}

/// `readbackMayBeTruncated` over a buffer of UTF-16 units, its UTF-8 length counted without making a String of it.
func readbackMayBeTruncated(units: [UInt16]) -> Bool {
  var bytes = 0, index = 0
  while index < units.count {
    let unit = units[index]
    if unit < 0x80 { bytes += 1 } else if unit < 0x800 { bytes += 2 }
    else if UTF16.isLeadSurrogate(unit), index + 1 < units.count, UTF16.isTrailSurrogate(units[index + 1]) { bytes += 4; index += 1 }
    else { bytes += 3 }
    index += 1
  }
  return (typeReadbackValueCap - 3...typeReadbackValueCap).contains(bytes) || (typeReadbackValueCap - 1...typeReadbackValueCap).contains(units.count)
}

/// Overwrites a buffer that held concealed text, in place (memset_s, which the compiler may not drop).
func readbackZero(_ buffer: inout [UInt16]) {
  buffer.withUnsafeMutableBufferPointer { units in
    guard let base = units.baseAddress, units.count > 0 else { return }
    _ = memset_s(base, units.count * 2, 0, units.count * 2)
  }
}

/// The subroles of an AXTextArea whose Return the hosted cells show is not read back as "\n": there a Return counts as a
/// key that can leave or submit. Gecko's contenteditable (AXApplicationGroup, the spike's run 42815192390) flattens its
/// line breaks in AXValue (ruling 1ea561bc:737). Safari's contenteditable carries no subrole, as its text area and
/// Chromium's do; its one failure, an ending Return read with its empty last line's placeholder, is accepted by the
/// caret instead (`readbackPlaceholderLine`).
let typeReadbackReturnUnreadSubroles: Set<String> = ["AXApplicationGroup"]

/// Whether an ending Return's placeholder line may be accepted (the design session's ruling 1ea561bc:737 on #354's A/B,
/// run 43752829833: Safari's contenteditable reads an ending Return as "\n\n", the empty last line's placeholder, in 20
/// of 20, while a Return between lines reads back exactly): in a field that takes a Return as text, when the typed text
/// ends in a Return and nothing of the field follows the insertion, a read of the expected value and exactly one more
/// "\n" is the same text. The caret tells it from a Return typed twice: after an ending Return it sits at the start of
/// the placeholder line, the expected value's length; after a doubled one, one further on.
func readbackPlaceholderLine(returnIsText: Bool, typedEndsInReturn: Bool, suffixEmpty: Bool) -> Bool {
  returnIsText && typedEndsInReturn && suffixEmpty
}

/// Whether a field takes a Return as text: an AXTextArea whose subrole is not one the cells exclude.
func readbackReturnIsText(role: String, subrole: ReadbackSubrole, unread: Set<String> = typeReadbackReturnUnreadSubroles) -> Bool {
  guard role == kAXTextAreaRole else { return false }
  if case .value(let found) = subrole { return !unread.contains(found) }
  return true
}

/// A typed unit whose key is a control character (a Return, a Tab): its effect may not be text.
func readbackKey(_ unit: TypedUnit) -> Bool {
  unit.press != nil && unit.text.count == 1 && (unit.text[0] < 0x20 || unit.text[0] == 0x7F)
}

/// What units put in a field that takes them as text: a Return a newline, anything else its own characters. Joined as
/// UTF-16 units before one String is made of them (#420): a unit holding half a surrogate pair, made a String of its
/// own, would read as U+FFFD and refuse text typed exactly.
func readbackInsertion(_ units: [TypedUnit], returnUnits: [UInt16] = [0x0A]) -> String {
  var joined: [UInt16] = []
  for unit in units { joined += unit.text == [0x0D] ? returnUnits : unit.text }
  return String(utf16CodeUnits: joined, count: joined.count)
}

/// #719: the marker read of type_text's snapshot over the field's own Accessibility calls (`field`: its parameterized
/// reads, batches, symbols and containment; the live one in `ReadbackReads.live`, a fake in the tests), its
/// classification replaced by the read-back's R1 (`open`), run before every marker call and every batch: a false from
/// it closes the field there, with no call after (#719's high review, item 4: the bridge itself is what is tested).
func readbackMarkerRead(value: [UInt16], range: NSRange, open: @escaping () -> Bool, field: MarkerAX) throws -> ReadbackMarkerPlaced {
  var ax = field
  ax.classify = { open() ? readbackMarkerOpenRead() : nil }
  return readbackMarkerPlaced(try markerSelectionOffsets(MarkerField(ax), value: value, range: range), value: value)
}

/// #719: the classification `MarkerField` is handed once the read-back's own (R1, `ReadbackRetry.fieldClosed`) found the
/// field as the snapshot's: open, so its marker call goes ahead.
func readbackMarkerOpenRead() -> AttributeRead {
  var read = AttributeRead()
  read.values[kAXRoleAttribute] = kAXTextAreaRole as CFString
  read.absent.insert(kAXSubroleAttribute)
  return read
}

/// #719: what the marker placement did (`ReadbackReads.markerPlacement`, the record's `markers`): the value ranges the
/// selection can be, or why nothing was placed and the range stayed as it was.
enum ReadbackMarkerPlaced: Equatable {
  case placed([NSRange], returnWidth: Int, boundary: ReadbackMarkerBoundary)
  case missed(ReadbackMarkerMiss)
}

/// #719: why the marker placement placed nothing.
enum ReadbackMarkerMiss: String, Equatable {
  /// The field's marker text is its value (a plain field): its range counts the value's units.
  case plain
  /// The markers' order, the field's own range or its selection was not read, or an edge lay outside the field.
  case unread
  /// The value did not align with the marker text, an edge had no place, or the places outnumbered the bound.
  case unaligned
  /// As `unaligned`, with an image in the selection or right at one of its edges in the marker text (an image selected
  /// alone has no place in a value that shows nothing of it): its range unplaced, nothing confirms, for #716's range
  /// would not tell the image kept or taken from the right text either (Safari's AX range counts it as nothing, live).
  case image
  /// The range read with the markers was not the snapshot's: the selection moved between the two reads. Under
  /// select_text's range the snapshot is refused (`selectionChanged`), nothing typed; otherwise its range is unplaced, so
  /// nothing confirms (the re-review of 44a4352c..d8964730, item 2: the range as read could match the moved caret).
  case moved
  /// The marker functions are not exported.
  case symbols
}

/// How the snapshot's field was found (#395), which is how it is asked for again after typing (`readbackStillFocused`).
enum ReadbackLookup: Equatable {
  /// The application's AXFocusedUIElement: looked up again the same way.
  case focus
  /// #354's walk of the application's primary window (by AXFocused true): looked up again the same way, though a
  /// password field's check asks the field's own AXFocused (`readbackFieldFocused`; the review of
  /// 4a005a8c..a1939d2f, P1-2).
  case walk
  /// Safari's text-marker route (TypeReadbackMarker.swift): the field itself is asked, never the marker again.
  case marker
}

/// What the lookup before the first event found: the field and how, with the classification the lookup made of it
/// (`identity`: the walk's by its role, the marker route's by its role and subrole; the application's own focus makes
/// none), which is R1's baseline (`readbackClassify`; ruling 1250); or (the marker route's) an element classified
/// closed, refused unread with main's reason for it, `secure` when it is a password field the route could not vouch for
/// (ruling 1247, b: the read-back stops there as a password field's does).
enum ReadbackFound<Element> {
  case field(Element, by: ReadbackLookup, identity: ReadbackIdentity? = nil)
  case closed(TypeReadbackReason, secure: Bool = false)
}

/// A field's classification (ruling 1250, R1): its role, its subrole when one was read (nil: never read, the walk's
/// claim; `.failed`: a read that failed, which a password field's classification presumes secure), and whether it is
/// open or secure (`readbackSecure`, which fails closed).
struct ReadbackIdentity: Equatable {
  let role: String
  var subrole: ReadbackSubrole?
  var secure: Bool
}

/// #600: one reading of the paste's effect watch on type_text's paste route: the reading the paste judges its effect by,
/// the role and subrole its batch read (role nil: unread, or no focused element) and the element it read them of.
struct EffectSample<Element> {
  var reading: EffectReading
  var role: String? = nil
  var subrole: ReadbackSubrole = .absent
  var element: Element? = nil
}

/// #600 (ruling 1272): the tests' recorder of the classifying reads: how deep the transport's hold and the read-back's own
/// points are as each read runs, and each hold as it starts (`onHold`, given its number and kind).
final class ReadbackTrace {
  var inHold = 0
  var inReadback = 0
  private(set) var holds: [String] = []
  /// Whether each hold compared a classification with the baseline (a sample with no role, or no baseline, compares none).
  private(set) var comparedAt: [Bool] = []
  var onHold: (Int, String) -> Void = { _, _ in }
  /// Each gate of R3 as it starts, before its reads.
  var onGate: () -> Void = {}
  func compared() { if !comparedAt.isEmpty { comparedAt[comparedAt.count - 1] = true } }
  /// R3's proof: the gates and (the tests' harness adds them) the input events posted, in order.
  private(set) var log: [String] = []
  func note(_ entry: String) { log.append(entry) }
  func hold<Element>(_ read: TypeReadback<Element>.TransportRead) {
    let kind: String
    switch read {
    case .effect: kind = "effect"
    case .field: kind = "field"
    }
    holds.append(kind)
    comparedAt.append(false)
    onHold(holds.count, kind)
    inHold += 1
  }
}

/// The focus check after the poll (`ReadbackReads.stillFocused`): whether the field is still the focus, and the role the
/// walk read of it when the walk found it again (ruling 1254: R1 compares it), nil when no walk did.
struct ReadbackRefocus: Equatable {
  var focus: ReadbackFocus
  var role: String? = nil
  static let focused = ReadbackRefocus(focus: .focused)
  static let moved = ReadbackRefocus(focus: .moved)
  static let unknown = ReadbackRefocus(focus: .unknown)
}

/// What one classification found against the baseline: the same field (with the baseline as it now stands: a subrole
/// it never read is taken from this read), a transition that ends the read-back, or a read that failed.
enum ReadbackClassCheck: Equatable {
  case same(ReadbackIdentity)
  case changed(TypeReadbackReason)
  case unreadable(ReadbackReadName)
}

/// R1 (ruling 1250): the one comparison of a field's classification with its baseline, made at every point that
/// classifies the field again: the snapshot's first read against the lookup's, #359's wait, the settle, every poll and
/// checkpoint, every retry's re-classification, and each length batch of a password field. Any difference ends the
/// read-back: secure now but not before is `becameSecure`, secure before but not now `noLongerSecure`, any other
/// (another role, or another subrole the baseline read, secure or not) `fieldChanged`. Only what the baseline read is
/// compared: a subrole the walk never read, with the same role, is the baseline's from now on and decides `secure` with
/// it, as #405 classifies them. A role that cannot be read is a read that failed; so is a subrole that cannot be read
/// on an open field with the same role, while a password field's reads on as one (#414's batches), except where the
/// reason is decided (`presumeSecure` false: a concealed request's final batch) where the role leaves its security
/// open to question: not AXSecureTextField, secure whatever its subrole did, and not a role never secure text entry
/// (`neverSecureRoles`, #525), open whatever its subrole did (ruling 1254). A role that changed is a transition whatever
/// the subrole read answered. A reading of the role alone (`subrole` nil: the walk's, after the poll) compares the role.
func readbackClassify(_ baseline: ReadbackIdentity, role: String?, subrole: ReadbackSubrole?, presumeSecure: Bool = true) -> ReadbackClassCheck {
  guard let role else { return .unreadable(.role) }
  guard let subrole else {
    if role == baseline.role { return .same(baseline) }
    let secureNow = baseline.secure ? readbackPasswordField(role: role, subrole: .failed) : role == "AXSecureTextField"
    return .changed(secureNow == baseline.secure ? .fieldChanged : secureNow ? .becameSecure : .noLongerSecure)
  }
  if baseline.subrole == nil, role == baseline.role {
    return .same(ReadbackIdentity(role: role, subrole: subrole, secure: readbackSecure(role: role, subrole: subrole)))
  }
  let secureNow: Bool
  if case .failed = subrole {
    // AXSecureTextField is secure whatever its subrole did; a text-entry role is presumed so, which a decided reason
    // does not take.
    if baseline.secure, !presumeSecure, role != "AXSecureTextField", !neverSecureRoles.contains(role) { return .unreadable(.subrole) }
    if role == baseline.role { return baseline.secure ? .same(baseline) : .unreadable(.subrole) }
    // Only the role was read, and it changed: a password field's text-entry role is presumed still one (#414).
    secureNow = baseline.secure ? readbackPasswordField(role: role, subrole: .failed) : role == "AXSecureTextField"
  } else {
    secureNow = readbackSecure(role: role, subrole: subrole)
  }
  if secureNow != baseline.secure { return .changed(secureNow ? .becameSecure : .noLongerSecure) }
  if role != baseline.role { return .changed(.fieldChanged) }
  switch baseline.subrole {
  case .value?, .absent?: return subrole == baseline.subrole ? .same(baseline) : .changed(.fieldChanged)
  case .failed?, nil:
    var now = baseline
    now.subrole = subrole
    return .same(now)
  }
}

/// The reads the read-back makes, live or faked.
struct ReadbackReads<Element> {
  /// Before the first event: the field typed keys reach (`readbackFocusedField`).
  var focused: () -> ReadbackFound<Element>?
  /// After an event (the final poll's and each checkpoint's): whether the snapshot's field is still that field
  /// (`readbackStillFocused`), never through the marker: focused, moved, or unknown, with the role the lookup read of it
  /// when the walk found it again (R1 compares it, ruling 1254). #354's plain path.
  var stillFocused: (Element, ReadbackLookup) -> ReadbackRefocus
  /// #414: a password field's focus check after typing, one AX call (`readbackFieldFocused`). A fake that does not say
  /// answers unknown, which never confirms.
  var fieldFocused: (Element, ReadbackLookup) -> ReadbackFocus = { _, _ in .unknown }
  var role: (Element) -> String?
  var subrole: (Element) -> ReadbackSubrole
  var value: (Element) -> String?
  /// The value as UTF-16 units in a buffer of its own, for a concealed comparison that zeroes it after use.
  var valueUnits: (Element) -> [UInt16]?
  var range: (Element) -> NSRange?
  /// #414: one batched request of `names`, a password field's only read after its role and subrole
  /// (`readbackLengthAttributes`); nil when the request failed.
  var batch: (Element, [String]) -> AttributeRead? = { _, _ in nil }
  /// #716: the field's text over a range of its own range space (AXStringForRange), for the snapshot's placement of its
  /// range (`readbackPlacement`), each read classified first by the read-back; answering nil when it gives none. None
  /// at all (a fake that does not say): the range is the value's, as before, and nothing is read.
  var rangedString: ((Element, NSRange) -> String?)? = nil
  /// #716: the field's public AX range may count a block break as its text markers do, where its value shows more units
  /// (Safari's rich text: one break per block where AXValue and AXStringForRange show two), which nothing the read-back
  /// may read tells (ruling 1ea561bc:824): a mismatch then may be the units' alone (`readbackTypedLater`). Safari's only.
  /// Its breaks only: an inline image is U+FFFC in the marker text and nothing in that range (#719's live readings).
  var rangeCountsLikeMarkers = false
  /// #719: the field's selection placed in its value's units by its own text markers (Safari's rich text:
  /// `markerSelectionOffsets` then `readbackMarkerPlacement`), every marker call made only once `open` has classified the
  /// field as the snapshot's (R1), a false from it ending the placement at once (`MarkerFieldClosed`). Nil where it
  /// places nothing (and the range stays the value's, as before). Never for a concealed request (the snapshot's
  /// `markers`), nor where it is nil: Safari's only, with the marker symbols resolved.
  var markerPlacement: ((Element, _ value: [UInt16], _ range: NSRange, _ open: @escaping () -> Bool) throws -> ReadbackMarkerPlaced)? = nil
  /// #590: the AXError of the latest role, subrole, value or range read that answered nothing (its raw code; 0 for a
  /// read that succeeded with a value of the wrong type), read straight after that read. Nil when not known (a fake
  /// that does not say).
  var lastError: () -> Int32? = { nil }
  /// #600: the paste's effect reading with what its batch classified (`EffectSample`), type_text's paste route's only
  /// classifying read of the transport, taken through `TypeReadback.transportHold` alone; nil where none is made (the
  /// fakes that do not say, and the plain reading then stands).
  var effect: ((AXUIElement, Double) -> EffectSample<Element>?)? = nil
  /// #600 (R3): the application's focused element, read of the paste's prepared application element; a fake that does
  /// not say answers none.
  var applicationFocus: (AXUIElement) -> ReadbackWalkRead<Element> = { _ in .absent }
  /// Whether two elements are the same (the effect's sampled element and the field).
  var same: (Element, Element) -> Bool = { _, _ in false }
  /// #600: the tests' recorder of where each classifying read runs (nil live).
  var trace: ReadbackTrace? = nil
  var now: () -> Double = monotonicMilliseconds
  var sleep: (Double) -> Void = { usleep(UInt32(max(0, $0) * 1000)) }
}

extension ReadbackReads where Element == AXUIElement {
  /// The live reads of `pid`'s focused field through `ax`, each element given the read-back's messaging timeout; the
  /// text-marker route only when `markerRoute` (`readbackMarkerRoute`, Safari) and its symbols resolved; Safari's range
  /// taken as one that may count as its markers do (#716).
  static func live(pid: pid_t, markerRoute: Bool, ax base: ReadbackAX = ReadbackAX()) -> ReadbackReads<AXUIElement> {
    // Every read runs under its element's standard messaging timeout, `typeReadbackMessagingTimeout` (wave 8: no
    // timeout is shrunk, since a timed-out request keeps the app busy and the next one waits behind it).
    let ax = base
    // #590: the error of the latest read of the field's role, subrole, value or range that answered nothing.
    let failed = ReadbackErrorBox()
    func timed(_ element: AXUIElement) -> AXUIElement {
      AXUIElementSetMessagingTimeout(element, typeReadbackMessagingTimeout)
      return element
    }
    func read<Value>(_ element: AXUIElement, _ name: String, _ convert: (CFTypeRef) -> Value?) -> ReadbackWalkRead<Value> {
      let (raw, error) = ax.copy(element, name)
      return readbackWalkRead(raw, error, convert)
    }
    func asElement(_ raw: CFTypeRef) -> AXUIElement? { CFGetTypeID(raw) == AXUIElementGetTypeID() ? timed(raw as! AXUIElement) : nil }
    func element(_ of: AXUIElement, _ name: String) -> AXUIElement? { ax.copy(of, name).value.flatMap(asElement) }
    func string(_ of: AXUIElement, _ name: String) -> String? {
      let (raw, error) = ax.copy(of, name)
      guard let raw, CFGetTypeID(raw) == CFStringGetTypeID() else { failed.last = error.rawValue; return nil }
      return (raw as! String)
    }
    let walk = ReadbackFocusWalk<AXUIElement>(children: { node in
      read(node, kAXChildrenAttribute) { raw in
        guard CFGetTypeID(raw) == CFArrayGetTypeID() else { return nil }
        return elementList(raw).map(timed)
      }
    }, isFocused: { read($0, kAXFocusedAttribute, bool) },
       role: { read($0, kAXRoleAttribute) { CFGetTypeID($0) == CFStringGetTypeID() ? ($0 as! String) : nil } })
    let marker = ReadbackMarkerReads<AXUIElement>(marked: { readbackMarkedElement($0, ax: ax).map(timed) },
                                                  classify: { element in
                                                    let read = ax.batch(element, classifyingAttributes)
                                                    return (readbackClass(read), read.map(readbackBatchSubrole) ?? .failed)
                                                  },
                                                  parent: { read($0, kAXParentAttribute, asElement) },
                                                  isFocused: walk.isFocused, owned: { ax.pid($0) == pid }, same: { CFEqual($0, $1) })
    let takesMarker = markerRoute && ax.markers != nil
    func lookup(marker: ReadbackMarkerReads<AXUIElement>?) -> ReadbackFound<AXUIElement>? {
      readbackFocusedField(application: timed(AXUIElementCreateApplication(pid)), focused: { read($0, kAXFocusedUIElementAttribute, asElement) },
                           primaryWindow: { element($0, kAXFocusedWindowAttribute) ?? element($0, kAXMainWindowAttribute) },
                           walk: walk, marker: marker)
    }
    return ReadbackReads(focused: { lookup(marker: takesMarker ? marker : nil) }, stillFocused: { field, found in
      var walked: String?  // the role the walk read of the element it found again, when it did
      let focus = readbackStillFocused(field, found: found, again: {
        guard case .field(let again, _, let identity)? = lookup(marker: nil) else { return nil }
        if CFEqual(again, field) { walked = identity?.role }
        return again
      }, isFocused: walk.isFocused, same: { CFEqual($0, $1) })
      return ReadbackRefocus(focus: focus, role: focus == .focused ? walked : nil)
    }, fieldFocused: { field, found in
      readbackFieldFocused(field, found: found, applicationFocus: {
        read(timed(AXUIElementCreateApplication(pid)), kAXFocusedUIElementAttribute, asElement)
      }, isFocused: walk.isFocused, same: { CFEqual($0, $1) })
    }, role: { string($0, kAXRoleAttribute) }, subrole: { field in
      let (raw, error) = ax.copy(field, kAXSubroleAttribute)
      let subrole = readbackSubrole(raw, error)
      if subrole == .failed { failed.last = error.rawValue }
      return subrole
    }, value: { string($0, kAXValueAttribute) }, valueUnits: { field in
      let (raw, error) = ax.copy(field, kAXValueAttribute)
      guard let units = readbackValueUnits(raw) else { failed.last = error.rawValue; return nil }
      return units
    }, range: { element in
      let (raw, error) = ax.copy(element, kAXSelectedTextRangeAttribute)
      guard let range = rangeWire(raw), let location = range["location"], let length = range["length"] else {
        failed.last = error.rawValue
        return nil
      }
      return NSRange(location: location, length: length)
    }, batch: { ax.batch($0, $1) }, rangedString: { element, range in
      var asked = CFRange(location: range.location, length: range.length)
      guard range.location >= 0, range.length >= 0, let parameter = AXValueCreate(.cfRange, &asked) else { return nil }
      return plainText(ax.copyParameterized(element, kAXStringForRangeParameterizedAttribute, parameter).value)
    }, rangeCountsLikeMarkers: markerRoute, markerPlacement: !markerRoute ? nil : { element, value, range, open in
      // #719: the field's own markers, each call classified by the read-back's R1 just before it (`open`); reads only.
      guard let symbols = SelectMarkerSymbols.live else { return .missed(.symbols) }
      // Its classification the read-back's (`readbackMarkerRead`); closed until then.
      let field = MarkerAX(element: element, classify: { nil }, parameterized: { ax.copyParameterized(element, $0, $1).value },
                           batch: { ax.batch(element, $0) }, symbols: symbols, contains: MarkerAX.live(element, ax: .live, symbols: symbols).contains)
      return try readbackMarkerRead(value: value, range: range, open: open, field: field)
    }, lastError: { failed.last },
       effect: { effectSample(of: $0, withinMs: $1, focused: { element($0, kAXFocusedUIElementAttribute) }, batch: { ax.batch($0, $1) }) },
       applicationFocus: { read($0, kAXFocusedUIElementAttribute, asElement) },
       same: { CFEqual($0, $1) })
  }
}


/// The bounds of the walk for the focused field (`readbackFocusedByWalk`), sized from run 44022892172 (Safari 27.2, 10
/// reps): the window to its AXWebArea took 28 nodes at depth 6 in 4.7/10.9 ms p50/p95, the web area to its focused
/// AXTextField 5 nodes at depth 2 in 0.5/1.0 ms. A walk of the whole window, needed to see that only one element is
/// focused, reads more than that path; the bounds leave about 6 times the nodes, 1.5 times the depth and 3 times the
/// time of the measured path.
let typeReadbackFocusWalkNodes = 200
let typeReadbackFocusWalkDepth = 12
let typeReadbackFocusWalkMs: Double = 40
/// The roles the walk claims: the text-entry roles, and a secure field's, which the snapshot then confirms by its length
/// alone (#414), never its value.
let typeReadbackFocusWalkRoles: Set<String> = typeReadbackTextRoles.union(["AXSecureTextField"])

/// One attribute read of the walk: its value, absent (the element has none: noValue, attributeUnsupported), or failed
/// (any other error, such as cannotComplete or a timeout, or a value of the wrong type), which leaves the walk unfinished.
enum ReadbackWalkRead<Value> {
  case value(Value)
  case absent
  case failed
}

/// Two reads are the same when both are the same value, both absent or both failed (#414's quiet window compares them).
extension ReadbackWalkRead: Equatable where Value: Equatable {}

/// The reads of the walk, live or faked: an element's children, its AXFocused, its role, the clock.
struct ReadbackFocusWalk<Element> {
  var children: (Element) -> ReadbackWalkRead<[Element]>
  var isFocused: (Element) -> ReadbackWalkRead<Bool>
  var role: (Element) -> ReadbackWalkRead<String>
  var now: () -> Double = monotonicMilliseconds
}

/// What one attribute read answered, as the walk counts it, its error kept (the review of 1bac4017..45e5a5ed, P2: a failed
/// read read as an absence could hide a second focused field).
func readbackWalkRead<Value>(_ raw: CFTypeRef?, _ error: AXError, _ convert: (CFTypeRef) -> Value?) -> ReadbackWalkRead<Value> {
  switch error {
  case .success: return raw.flatMap(convert).map { .value($0) } ?? .failed
  case .noValue, .attributeUnsupported: return .absent
  default: return .failed
  }
}

/// The field typed keys reach: the application's AXFocusedUIElement, else, in its primary window (AXFocusedWindow, else
/// AXMainWindow), the one `marker`'s text-marker route finds when it is given and the application answered no focused
/// element (Safari, #395: `readbackMarkedField`), else the one the walk finds (`readbackFocusedByWalk`). A focus read
/// that failed goes to the walk alone, never the marker (ruling 1ea561bc:824). An app that is not active can answer no
/// focused element at the application (#354's A/B, run 43752829833: background Safari, 120 of 120 cells with no route 3
/// hold first). Run 44022892172 showed what answers then: the application's AXFocusedUIElement no value (-25212), the
/// windows' focus attributes unsupported (-25205), the web area's AXFocusedUIElement no value; a walk of the window for
/// the element that reads AXFocused true found the text field 10 of 10, on a page within its bounds. Only AX attributes
/// are read; nothing is activated.
func readbackFocusedField<Element>(application: Element, focused: (Element) -> ReadbackWalkRead<Element>, primaryWindow: (Element) -> Element?,
                                   walk: ReadbackFocusWalk<Element>, marker: ReadbackMarkerReads<Element>? = nil) -> ReadbackFound<Element>? {
  let answer = focused(application)
  if case .value(let field) = answer { return .field(field, by: .focus) }
  guard let window = primaryWindow(application) else { return nil }
  if case .absent = answer, let marker, let found = readbackMarkedField(window: window, walk: walk, marker: marker) { return found }
  // The walk read the role it claimed by, and no subrole: a password field to it is one by its role (#414).
  return readbackFocusedByWalk(window, walk).map {
    .field($0.element, by: .walk, identity: ReadbackIdentity(role: $0.role, subrole: nil, secure: readbackPasswordField(role: $0.role, subrole: .absent)))
  }
}

/// The window walked breadth first, each element's role read: an element with a role the walk claims
/// (`typeReadbackFocusWalkRoles`) is a leaf of the walk, focused or not, its AXFocused read and its children never, so
/// nothing typed into any field is read (the review of 1bac4017..45e5a5ed, P2: a field a concealed request left, its
/// text under it, would otherwise change the reads of the identity check's walk). Any other element is walked through,
/// focused or not: after a key press Safari's AXWebArea reads AXFocused true beside its editor (run 44022892172, 10 of
/// 10). The one focused field is claimed only when the walk finished with nothing left unread: past the node or time
/// bound, a failed read, or an element at `typeReadbackFocusWalkDepth` (the window is depth 0) that has children (that
/// review's P1) leave it unfinished, and an unfinished walk, like one that found several, claims nothing, since what
/// it did not read could be another. The claim carries the role the field was claimed by.
func readbackFocusedByWalk<Element>(_ window: Element, _ walk: ReadbackFocusWalk<Element>) -> (element: Element, role: String)? {
  let started = walk.now()
  var queue: [(element: Element, depth: Int)] = [(window, 0)]
  var index = 0
  var found: (element: Element, role: String)?
  while index < queue.count {
    if index >= typeReadbackFocusWalkNodes || walk.now() - started > typeReadbackFocusWalkMs { return nil }
    let (element, depth) = queue[index]
    index += 1
    switch walk.role(element) {
    case .failed: return nil
    case .value(let role) where typeReadbackFocusWalkRoles.contains(role):
      switch walk.isFocused(element) {
      case .failed: return nil
      case .value(true):
        if found != nil { return nil }
        found = (element, role)
      case .value(false), .absent: break
      }
      continue
    case .value, .absent: break
    }
    switch walk.children(element) {
    case .failed: return nil
    case .absent: break
    case .value(let children):
      if children.isEmpty { break }
      if depth >= typeReadbackFocusWalkDepth { return nil }
      queue += children.map { ($0, depth + 1) }
    }
  }
  return found
}

/// AXValue copied straight from its CFString into a buffer the caller owns and zeroes (no Swift String is made of it).
/// The CFString the app's reply was decoded into is released, not overwritten: it is immutable and the process's own.
func readbackValueUnits(_ raw: CFTypeRef?) -> [UInt16]? {
  guard let raw, CFGetTypeID(raw) == CFStringGetTypeID() else { return nil }
  let string = raw as! CFString
  let length = CFStringGetLength(string)
  var units = [UInt16](repeating: 0, count: length)
  units.withUnsafeMutableBufferPointer { CFStringGetCharacters(string, CFRange(location: 0, length: length), $0.baseAddress) }
  return units
}

/// AXSubrole with its error: absent for kAXErrorNoValue and kAXErrorAttributeUnsupported, failed for any other error or
/// a value that is not a string.
func readbackSubrole(_ raw: CFTypeRef?, _ error: AXError) -> ReadbackSubrole {
  if error == .success {
    if let raw, CFGetTypeID(raw) == CFStringGetTypeID() { return .value(raw as! String) }
    return .failed
  }
  return error == .noValue || error == .attributeUnsupported ? .absent : .failed
}

/// The snapshot before the first event: the field and what may be expected of it, or why nothing can be.
enum ReadbackPlan<Element> {
  case refused(TypeReadbackReason)
  /// #587 (rulings 1219, 1247): the application's focus is an element that is no text field (`notTextField`): a literal
  /// request is typed and answered success with `readbackUnreadNote`.
  case unread(TypeReadbackReason)
  /// #600 (ruling 1275), the latch: an R1 refusal of an element the lookup found, made at the snapshot (a transition,
  /// a read of it that failed, a closed claim): terminal, nothing typed, on the keyed and the paste route alike.
  case latched(TypeReadbackReason)
  /// `placement`: the range in the value's units (#716).
  case expect(field: Element, identity: ReadbackIdentity, before: String, range: NSRange, returnIsText: Bool, found: ReadbackLookup,
              placement: ReadbackPlacement = .same)
  /// #414: a password field, confirmed by its length from `basis`, which holds its count and range and nothing else
  /// holds them (TypeReadbackLength.swift).
  case expectLength(field: Element, identity: ReadbackIdentity, basis: ReadbackLengthBasis, returnIsText: Bool, found: ReadbackLookup)

  /// Whether the snapshot read the field's range and may type over it (R2: under select_text's range, the only answer
  /// that lets anything be typed; the range itself is checked against select_text's by the snapshot).
  var verifiedRange: Bool {
    if case .expect = self { return true }
    return false
  }

  /// Whether something is expected of the field, by its value or its length.
  var expects: Bool {
    switch self {
    case .refused, .unread, .latched: return false
    case .expect, .expectLength: return true
    }
  }

  /// Whether the field takes a Return as text (`readbackReturnIsText`).
  var returnIsText: Bool {
    switch self {
    case .refused, .unread, .latched: return false
    case .expect(_, _, _, _, let returnIsText, _, _), .expectLength(_, _, _, let returnIsText, _): return returnIsText
    }
  }
}

/// The snapshot; `settle`, when not nil, settles it first (`readbackSettle`) and records what that did. The settle comes
/// after the secure and text-role checks, so it never reads a field the snapshot would not.
///
/// #359 (ruling 785): `baseline`, when not nil, waits first, after the same checks and before the value is read, on the
/// field's range read every `pendingClickSampleMs` with its role and subrole checked before each read as the settle
/// does (`awaitRange`, recorded in `waited`): for select_text's range, which still not read at the cap refuses the
/// snapshot as `selectionChanged` (nothing is then typed), as does a snapshot whose own range, read after the wait and
/// after any settle, is not that range; for a stable range, which at the cap goes on regardless.
func readbackSnapshot<Element>(reads: ReadbackReads<Element>, settle: inout ReadbackSettle?) -> ReadbackPlan<Element> {
  var waited: RangeWait?
  var secure = false
  return readbackSnapshot(reads: reads, settle: &settle, baseline: nil, waited: &waited, secure: &secure)
}

/// #414: `secure` is set once the field is found to be a password field (`readbackPasswordField`), which the snapshot
/// then takes by its length (`readbackLengthSnapshot`), whether or not it then refuses it, or as soon as the lookup took
/// it for one (its `identity` secure), whatever the snapshot's own reads then find. A field the lookup took for a
/// password field is not read under a select_text baseline, its role included (`readbackLengthSnapshot` says why).
///
/// #590: `retry`, when given, reads again a role, value or range read that failed (`ReadbackRetry`), in the settle and the
/// wait as well; the subrole read classifies the field and is read once, as before.
///
/// R2 (ruling 1250): under select_text's range, the snapshot's one answer that lets anything be typed is a field whose
/// range was read as select_text's (`.expect`); every other answer is `selectionChanged`, decided here alone, so
/// nothing is typed or pasted.
///
/// The latch (ruling 1275), decided here alone too: once the lookup found an element, the snapshot's R1 refusal of it is
/// terminal (`.latched`), nothing typed: a transition (`fieldChanged`, `becameSecure`, `noLongerSecure`), a read of it
/// that failed (`roleUnreadable`, `fieldUnreadable`), and a claim the marker route closed. Only a lookup that found no
/// element at all (`noFocusedElement`) types on, as before: #597's declared exemption.
///
/// `classified` is handed the field, its classification and how it was found, as soon as the snapshot has them,
/// whatever it then answers (#600: R3's post gate holds that field).
func readbackSnapshot<Element>(reads: ReadbackReads<Element>, settle: inout ReadbackSettle?, baseline: BaselineWait?,
                               waited: inout RangeWait?, secure: inout Bool, retry: ReadbackRetry<Element>? = nil, markers: Bool = false,
                               marked: UnsafeMutablePointer<ReadbackMarkerPlaced?>? = nil,
                               classified: (Element, ReadbackIdentity, ReadbackLookup) -> Void = { _, _, _ in }) -> ReadbackPlan<Element> {
  var foundElement = false
  var placed: ReadbackMarkerPlaced?
  defer { marked?.pointee = placed }
  let plan = readbackSnapshotPlan(reads: reads, settle: &settle, baseline: baseline, waited: &waited, secure: &secure,
                                  retry: retry ?? ReadbackRetry(reads: reads, retries: 0), markers: markers, marked: &placed,
                                  classified: classified, foundElement: &foundElement)
  if case .selection? = baseline, !plan.verifiedRange { return .refused(.selectionChanged) }
  if foundElement, case .refused(let why) = plan, readbackLatches.contains(why) { return .latched(why) }
  return plan
}

/// The snapshot's reads and what they allow, before R2's gate (`readbackSnapshot`).
private func readbackSnapshotPlan<Element>(reads: ReadbackReads<Element>, settle: inout ReadbackSettle?, baseline: BaselineWait?,
                                           waited: inout RangeWait?, secure: inout Bool, retry: ReadbackRetry<Element>, markers: Bool,
                                           marked: inout ReadbackMarkerPlaced?,
                                           classified: (Element, ReadbackIdentity, ReadbackLookup) -> Void,
                                           foundElement: inout Bool) -> ReadbackPlan<Element> {
  let field: Element, found: ReadbackLookup, claimed: ReadbackIdentity?
  switch reads.focused() {
  case nil: return .refused(.noFocusedElement)
  case .closed(let reason, let password)?:  // the marker route's classification: nothing more is read
    if password { secure = true }
    foundElement = true
    return .latched(reason)  // a closed claim: the latch, whatever its reason
  case .field(let element, let by, let identity)?: (field, found, claimed) = (element, by, identity)
  }
  foundElement = true
  let claimedSecure = claimed?.secure ?? false
  if claimedSecure {
    secure = true
    if case .selection? = baseline { return .refused(.selectionChanged) }  // #414: a password field is not read here
  }
  // A field the lookup took for a password field is classified by one read, never retried (P2-5).
  guard case .value(let role) = retry.read(.role, once: claimedSecure, { reads.role(field) }) else { return .refused(.roleUnreadable) }
  let subrole = reads.subrole(field)
  retry.saw(subrole: subrole)
  // R1: the lookup's classification is the baseline; without one, this first read is.
  let identity: ReadbackIdentity
  if let claimed {
    switch readbackClassify(claimed, role: role, subrole: subrole) {
    case .same(let now): identity = now
    case .changed(let why): return .refused(why)
    case .unreadable(let name):
      retry.failed(name, error: reads.lastError(), retries: 0)
      return .refused(.fieldUnreadable)
    }
  } else {
    identity = ReadbackIdentity(role: role, subrole: subrole, secure: readbackSecure(role: role, subrole: subrole))
  }
  classified(field, identity, found)
  if identity.secure {
    // #414: a password field is confirmed by its length; any other element closed is refused unread, as before.
    guard readbackPasswordField(role: role, subrole: subrole) else { return .refused(.secure) }
    secure = true
    return readbackLengthSnapshot(field: field, identity: identity, returnIsText: readbackReturnIsText(role: role, subrole: subrole), found: found,
                                  reads: reads, settle: &settle, baseline: baseline, waited: &waited)
  }
  // #587: an element that is no text field. A lookup claims text-entry roles alone, so R1 has already ended one that
  // changed to this; only the application's own focus names one here.
  guard typeReadbackTextRoles.contains(role) else { return .unread(.notTextField) }
  if let baseline {
    var closed: TypeReadbackReason?
    let goal: RangeGoal<NSRange>
    switch baseline {
    case .stable: goal = .stable
    case .selection(let written): goal = .equals(written)
    }
    let wait = awaitRange(goal, read: {
      if let why = retry.fieldClosed(field, identity: identity) { closed = why; return .closed }
      return reads.range(field).map { .sample($0) } ?? .unread
    }, now: reads.now, sleep: reads.sleep)
    waited = wait
    if let closed { return .refused(closed) }
    if case .selection = baseline, !wait.met { return .refused(.selectionChanged) }
  }
  // A value or range read tried again only once the field still classifies as this one (P1-3).
  let recheck = { retry.fieldClosed(field, identity: identity, retrying: false) }
  var before: String, range: NSRange
  switch retry.read(.value, recheck: recheck, { reads.value(field) }) {
  case .value(let read): before = read
  case .failed: return .refused(.valueUnreadable)
  case .closed(let why): return .refused(why)
  }
  if readbackMayBeTruncated(before) { return .refused(.possiblyTruncated) }
  switch retry.read(.range, recheck: recheck, { reads.range(field) }) {
  case .value(let read): range = read
  case .failed: return .refused(.rangeUnreadable)
  case .closed(let why): return .refused(why)
  }
  guard readbackExpected(before: before, range: range, typed: "") != nil else { return .refused(.rangeUnreadable) }
  if var settled = settle {
    defer { settle = settled }
    if let closed = readbackSettle(field, identity: identity, reads: reads, before: &before, range: &range, record: &settled, retry: retry) {
      return .refused(closed)
    }
    if readbackMayBeTruncated(before) { return .refused(.possiblyTruncated) }
    guard readbackExpected(before: before, range: range, typed: "") != nil else { return .refused(.rangeUnreadable) }
  }
  // The starting point itself, after any settle, must still be select_text's range: a click landing after the wait's
  // read would otherwise be adopted, and the read-back would confirm text typed at its caret.
  if case .selection(let written) = baseline, range != written { return .refused(.selectionChanged) }
  // #716: the range placed in the value's units, each range-space read made only once the field classifies as the
  // snapshot's (R1, #405).
  var placement = ReadbackPlacement.same
  if let rangedString = reads.rangedString {
    do {
      placement = try readbackPlacement(value: Array(before.utf16), range: range, read: { asked in
        if let why = retry.fieldClosed(field, identity: identity) { throw ReadbackPlacementClosed(reason: why) }
        return rangedString(field, asked)
      })
    } catch {
      return .refused((error as? ReadbackPlacementClosed)?.reason ?? .fieldUnreadable)
    }
  }
  // #719: Safari's rich text past its first block (its range counting other units than its value, which AXStringForRange
  // reads), a plain request's only: no concealed request takes it (`markers`, the coordinator's fifth condition on ruling
  // 1708). The selection placed by the field's own text markers, every marker call made only once R1 classifies the field
  // as the snapshot's, so a field that closes there is refused and latched with nothing typed and no marker call after
  // the flip. Placed nothing, the range stays as it was; a selection that moved between the snapshot's range read and
  // the markers' is never adopted, and under select_text's range it is refused, nothing typed.
  if markers, placement == .same, let markerPlacement = reads.markerPlacement, readbackRangeNearGap(value: Array(before.utf16), range: range) {
    var closed: TypeReadbackReason?
    do {
      let placed = try markerPlacement(field, Array(before.utf16), range, {
        if closed == nil, let why = retry.fieldClosed(field, identity: identity) { closed = why }
        return closed == nil
      })
      marked = placed
      // Every placement is marked, its boundary with it, the range itself with a Return of one break included: each
      // confirmation then stays main's where main's reading is the markers' and its right result no wrong one reads as
      // (`readbackMarkedOrMains`; its placeholder line and caret rules included: the third review of #719, item 2), and
      // confirms nothing where one does (#742: text typed past an image right after the caret, which main confirmed).
      if case .placed(let ranges, let width, let boundary) = placed { placement = .marked(ranges, returnWidth: width, boundary: boundary) }
      if case .missed(.moved) = placed {
        if case .selection? = baseline { return .refused(.selectionChanged) }
        placement = .unplaced
      }
      if case .missed(.image) = placed { placement = .unplaced }
    } catch {
      return .refused(closed ?? .fieldUnreadable)
    }
  }
  return .expect(field: field, identity: identity, before: before, range: range, returnIsText: readbackReturnIsText(role: role, subrole: subrole),
                 found: found, placement: placement)
}

/// What one value read answered against the expected value: unreadable, equal, or different (possibly cut at the
/// cap; `actual` kept only for a plain request's excerpt, never for a concealed one).
enum ReadbackRead: Equatable {
  case unreadable
  case equal
  /// Equal to an expected value that is the snapshot's own (the selection held the typed text), with nothing yet
  /// showing the typing was consumed.
  case equalUnconsumed
  case differs(cut: Bool, actual: String?)
}

/// The value an equal read matched, which the caret evidence is tied to: the expected value, or it and an ending
/// Return's placeholder line (`readbackPlaceholderLine`), or (#665) the typed text alone where the field's empty value
/// was a lone "\n" (`readbackEmptyLineExpected`).
enum ReadbackCandidate: Equatable {
  /// The expected value of the snapshot's range placed in the value's units, by its index (#716: one unless the range's
  /// edges lie at gaps the range space does not count).
  case expected(Int)
  case placeholderLine
  case emptyLine
}

/// One poll of the snapshotted field: role and subrole re-read before every value read, a field that is no longer the
/// snapshot's role, or is secure or unreadable, read no further. `closed` names such a field; otherwise `last` is what
/// the last value read answered (`compare`).
struct ReadbackPoll: Equatable {
  var matched = false
  var reads = 0
  var last: ReadbackRead?
  var closed: TypeReadbackReason?
}

/// #590: `retry`, when given, reads again a role or subrole read that failed within the poll's budget
/// (`ReadbackRetry.fieldClosed`), and keeps the record of a poll that ended on a value read that failed, which the poll
/// itself reads again every interval, as before.
func readbackPoll<Element>(_ field: Element, identity: ReadbackIdentity, reads: ReadbackReads<Element>, budgetMs: Double = typeReadbackBudgetMs,
                           retry: ReadbackRetry<Element>? = nil, compare: (Element) -> ReadbackRead) -> ReadbackPoll {
  let retry = retry ?? ReadbackRetry(reads: reads, retries: 0)
  var poll = ReadbackPoll()
  let started = reads.now()
  retry.phase = .poll
  retry.retryBy = started + budgetMs
  var unreadable = 0  // the value reads in a row that failed, and the error of the last
  var unreadError: Int32?
  repeat {
    if let closed = retry.fieldClosed(field, identity: identity) { return ReadbackPoll(reads: poll.reads, closed: closed) }
    poll.reads += 1
    poll.last = compare(field)
    if poll.last == .unreadable {
      unreadable += 1
      unreadError = reads.lastError()
    } else if unreadable > 0 {
      retry.answeredAfterFailing()
      unreadable = 0
    }
    if poll.last == .equal { poll.matched = true; break }
    if reads.now() - started >= budgetMs { break }
    reads.sleep(typeReadbackPollIntervalMs)
  } while true
  if unreadable > 0 { retry.failed(.value, error: unreadError, retries: unreadable - 1) }
  return poll
}

/// A mismatch's excerpt: `typeReadbackExcerptRadius` UTF-16 units either side of the first unit where expected and
/// actual differ, the same span of each (cut short at either's end), never splitting a surrogate pair.
struct ReadbackExcerpt: Equatable {
  let start: Int
  let expected: String
  let actual: String
  let expectedLength: Int
  let actualLength: Int
}

func readbackExcerpt(expected: String, actual: String, radius: Int = typeReadbackExcerptRadius) -> ReadbackExcerpt {
  let e = Array(expected.utf16), a = Array(actual.utf16)
  var first = 0
  while first < e.count, first < a.count, e[first] == a[first] { first += 1 }
  var start = max(0, first - radius)
  if start > 0, start < max(e.count, a.count), UTF16.isTrailSurrogate((start < e.count ? e : a)[start]) { start -= 1 }
  func cut(_ units: [UInt16]) -> String {
    guard start < units.count else { return "" }
    var end = min(units.count, first + radius)
    if end < units.count, UTF16.isLeadSurrogate(units[end - 1]) { end -= 1 }
    return String(utf16CodeUnits: Array(units[start..<end]), count: end - start)
  }
  return ReadbackExcerpt(start: start, expected: cut(e), actual: cut(a), expectedLength: e.count, actualLength: a.count)
}

/// What the read-back did, the meta's `typeReadback`: value-free (lengths only, and only on a mismatch).
struct TypeReadbackRecord: Equatable {
  var confirmed = false
  var reason: TypeReadbackReason?
  var snapshotMs: Double = 0
  var pollMs: Double = 0
  var reads = 0
  var checkpoints = 0
  var keysUnconfirmed = 0
  var expectedLength: Int?
  var actualLength: Int?
  /// The mismatch stopped the text before a key it was checked ahead of, so the key and what follows were not sent.
  var stoppedBeforeKey = false
  /// Confirmed with an ending Return's placeholder line (`readbackPlaceholderLine`), and whether the caret that told it
  /// from a doubled Return could not be read (accepted all the same, the ruling's residual). A plain request's only.
  var placeholderLine = false
  /// #665: confirmed by the typed text alone, the field's empty value (a lone "\n") gone with the typing
  /// (`readbackEmptyLineExpected`). A plain request's only.
  var emptyLine = false
  var placeholderCaretUnread = false
  /// The settle before the snapshot (`readbackSettle`), when a recent key asked for one: its reads after the first, and
  /// whether its cap ended it. A plain request's only; a concealed one's time shows in `snapshotMs`.
  var settleReads = 0
  var settleCapped = false
  /// #359's wait before the snapshot (`readbackSnapshot`'s `baseline`), when a pending click or select_text asked for
  /// one: which, its reads and time, and whether the cap ended it. A plain request's only; a concealed one's time shows
  /// in `snapshotMs`, and its reason says `selectionChanged`.
  var baseline: BaselineWait?
  var baselineWait: RangeWait?
  /// A concealed request's record (the review of dad56362..af1860ef, P2): no count and no poll time on the wire, since the
  /// checkpoints, the keys and the reads and time of each checkpoint's poll tell how many control characters and
  /// segments the secret holds (a secret of keys alone, its length); a key left unconfirmed is a flag.
  var concealed = false
  /// A password field's record (#414): `secure: true`, and on a success a length check confirmed the confirmation's
  /// strength, `confirmation: "length"` (ruling 1ea561bc:833; a confirmed record without it is the exact read-back of a
  /// field's value, or with `secure`, keys alone), with the request's own keys as above; never its reads, poll time,
  /// lengths, settle or wait, so nothing on the wire is a count, a range or a time that depends on them.
  var secure = false
  /// Whether a length check confirmed (`confirmLength`), which alone puts `confirmation: "length"` on the wire. A literal
  /// request of keys alone (a Tab, a Return in a single-line field) makes none: it is confirmed as a plain field's
  /// keys-only request is, its keys unconfirmed. Never on the wire itself.
  var lengthConfirmed = false
  /// #590: the read whose failure the reason answers (`ReadbackReadFailure`), on a reason a failed read gives
  /// (`typeReadbackFailedReadReasons`); a concealed request's and a password field's without its retries and time.
  var readFailure: ReadbackReadFailure?
  /// #590: reads that failed and then answered, a plain request's on a plain field.
  var readsRetried = 0
  /// #716: the value ranges the snapshot's range was placed at, where it was placed (`ReadbackPlacement.placed`), and
  /// which of them the confirmed read matched where there was more than one; or why where the text should be was not
  /// known (`selectionUnplaced`). A plain request's only.
  var placements: Int?
  var placement: Int?
  var unplaced: TypeReadbackUnplaced?
  /// #719: where the snapshot asked the field's text markers (Safari's rich text past its first block), `placed`, or why
  /// they placed nothing (`ReadbackMarkerMiss`). A plain request's only: a concealed one never asks them.
  var markers: String?

  var wire: [String: Any] {
    var wire: [String: Any] = ["confirmed": confirmed, "snapshotMs": (snapshotMs * 10).rounded() / 10]
    if let reason { wire["reason"] = reason.rawValue }
    if secure {
      wire["secure"] = true
      if confirmed, lengthConfirmed { wire["confirmation"] = "length" }
      if concealed { wire["concealed"] = true }
      if keysUnconfirmed > 0 { wire["keysUnconfirmed"] = concealed ? true as Any : keysUnconfirmed as Any }
      if !concealed, checkpoints > 0 { wire["checkpoints"] = checkpoints }
      if stoppedBeforeKey { wire["stoppedBeforeKey"] = true }
      if let readFailure { wire["readFailure"] = readFailure.wire(timed: false) }
      return wire
    }
    if concealed {
      wire["concealed"] = true
      if keysUnconfirmed > 0 { wire["keysUnconfirmed"] = true }
      if stoppedBeforeKey { wire["stoppedBeforeKey"] = true }
      if let readFailure { wire["readFailure"] = readFailure.wire(timed: false) }
      return wire
    }
    wire["pollMs"] = (pollMs * 10).rounded() / 10
    wire["reads"] = reads
    if checkpoints > 0 { wire["checkpoints"] = checkpoints }
    if keysUnconfirmed > 0 { wire["keysUnconfirmed"] = keysUnconfirmed }
    if let expectedLength { wire["expectedLength"] = expectedLength }
    if let actualLength { wire["actualLength"] = actualLength }
    if stoppedBeforeKey { wire["stoppedBeforeKey"] = true }
    if placeholderLine { wire["placeholderLine"] = true }
    if emptyLine { wire["emptyLine"] = true }
    if placeholderCaretUnread { wire["placeholderCaretUnread"] = true }
    if settleReads > 0 { wire["settleReads"] = settleReads }
    if settleCapped { wire["settleCapped"] = true }
    if let baseline, let baselineWait {
      var wait = baselineWait.wire
      wait["for"] = baseline == .stable ? "stable" : "selection"
      wire["baselineWait"] = wait
    }
    if let readFailure { wire["readFailure"] = readFailure.wire(timed: true) }
    if readsRetried > 0 { wire["readsRetried"] = readsRetried }
    if let placements { wire["placements"] = placements }
    if let placement { wire["placement"] = placement }
    if let unplaced { wire["unplaced"] = unplaced.rawValue }
    if let markers { wire["markers"] = markers }
    return wire
  }
}

/// One keyed type_text's read-back: the snapshot taken at creation, `beforeUnit` run before each unit is posted (a
/// checkpoint before a key), `finish` after the last; both throw `typeUnconfirmed`. `record` holds what it did either way.
final class TypeReadback<Element> {
  private let units: [TypedUnit]
  private let reads: ReadbackReads<Element>
  private let plan: ReadbackPlan<Element>
  private let concealed: Bool
  /// Units after the last checkpoint (or the start) that put text in, which a checkpoint or the final poll must confirm.
  private var unchecked = false
  /// The request's time left, in ms (#361: the paste route's; the keyed route's is unbounded): every poll's budget is
  /// the lesser of `typeReadbackBudgetMs` and this, read when the poll starts.
  private let remainingMs: () -> Double
  /// #600: the field the snapshot classified, its classification and how it was found, whatever the plan (R3's gate).
  private let held: (field: Element, identity: ReadbackIdentity, found: ReadbackLookup)?
  /// #590: the retries of failed reads, the snapshot's and every poll's, and what they found.
  private let retry: ReadbackRetry<Element>
  private(set) var record = TypeReadbackRecord()

  init(units: [TypedUnit], concealed: Bool, settle: Bool, baseline: BaselineWait? = nil, reads: ReadbackReads<Element>,
       remainingMs: @escaping () -> Double = { .infinity }) {
    self.units = units
    self.reads = reads
    self.concealed = concealed
    self.remainingMs = remainingMs
    record.concealed = concealed
    reads.trace?.inReadback += 1
    defer { reads.trace?.inReadback -= 1 }
    let started = reads.now()
    let retry = ReadbackRetry(reads: reads)
    // The snapshot's retries leave a messaging timeout of the request's time for the keys (#590).
    retry.retryBy = started + max(0, remainingMs()) - typeReadbackMessagingTimeoutMs
    self.retry = retry
    var settled: ReadbackSettle? = settle ? ReadbackSettle() : nil
    var waited: RangeWait?
    var secure = false
    var held: (field: Element, identity: ReadbackIdentity, found: ReadbackLookup)?
    var marked: ReadbackMarkerPlaced?
    plan = readbackSnapshot(reads: reads, settle: &settled, baseline: baseline, waited: &waited, secure: &secure, retry: retry,
                            markers: !concealed, marked: &marked, classified: { held = ($0, $1, $2) })
    self.held = held
    switch marked {
    case .placed?: record.markers = "placed"
    case .missed(let why)?: record.markers = why.rawValue
    case nil: break
    }
    record.secure = secure
    record.snapshotMs = reads.now() - started
    record.baseline = baseline
    record.baselineWait = waited
    record.settleReads = settled?.reads ?? 0
    record.settleCapped = settled?.capped ?? false
    switch plan {
    case .refused(let reason), .unread(let reason), .latched(let reason): record.reason = reason
    case .expect, .expectLength: break
    }
    keepRetries()
  }

  /// #590: the retries' record: the failure a failed read's reason answers, and the reads that answered again.
  private func keepRetries() {
    record.readFailure = record.reason.map(typeReadbackFailedReadReasons.contains) == true ? retry.failure : nil
    record.readsRetried = record.secure || concealed ? 0 : retry.recovered
  }

  /// When a key event of the text was posted, on the reads' clock: a failed read after it says how long after (#590).
  func keyPosted(at time: Double) { retry.lastKeyAt = time }

  /// #600 (rulings 1272, 1273): type_text's paste transport as the read-back holds it. Two holds, both R1's
  /// (`readbackClassify`) against the field the snapshot classified (`held`):
  /// - `transportHold`, at every reading of the paste's effect watch (`ReadbackReads.effect`, the watch's only read on
  ///   this route): for the answer's sake, so a line or a Return the watch saw change is not counted. A sample of the field
  ///   is classified at once; of another element, a field found as the application's focus has changed, and any other
  ///   has the field's own role and subrole classified there and then. A notification, which reads nothing, has the field
  ///   classified (`.field`). The first transition is kept for `transportStop`.
  /// - `transportGate`, R3's post gate, immediately before every ⌘V and Return: safety rests on it alone.
  enum TransportRead { case effect(Double), field }
  private var transportChange: TypeReadbackReason?

  /// #600 (ruling 1276): the secure latch, the one rule of the whole paste route. Every role and subrole any of its
  /// samples or the gate reads, of any element, is handed here, role and subrole each as read (one that failed never
  /// skips the other): an explicit secure observation (AXSecureTextField by role or by subrole), where the field the
  /// snapshot holds is not a password field, or no field is held, latches `becameSecure`, and `transportStop` (the gate
  /// before every ⌘V and Return, and the stops after a wait and a settle) posts nothing more. An inconclusive one (a
  /// read that failed, no element, an answer that is not secure) latches nothing: with no field held it posts under
  /// #597, and with one the field's own classification decides.
  private func transportObserve(role: String?, subrole: ReadbackSubrole?) {
    guard transportChange == nil, held?.identity.secure != true else { return }
    if role == "AXSecureTextField" || subrole == .value("AXSecureTextField") { transportChange = .becameSecure }
  }

  func transportHold(_ read: TransportRead, application: AXUIElement) -> EffectReading? {
    reads.trace?.hold(read)
    defer { reads.trace?.inHold -= 1 }
    func keep(_ check: ReadbackClassCheck) {
      reads.trace?.compared()
      if transportChange == nil, case .changed(let why) = check { transportChange = why }
    }
    func classifyField(_ held: (field: Element, identity: ReadbackIdentity, found: ReadbackLookup)) {
      let role = reads.role(held.field), subrole = reads.subrole(held.field)  // each read, whatever the other answered
      transportObserve(role: role, subrole: subrole)
      guard let role else { return }  // a read that failed: the gate decides
      keep(readbackClassify(held.identity, role: role, subrole: subrole))
    }
    switch read {
    case .field:
      if let held { classifyField(held) }
      return nil
    case .effect(let budget):
      guard let sample = reads.effect?(application, budget) else { return nil }
      if sample.element != nil { transportObserve(role: sample.role, subrole: sample.subrole) }  // ruling 1276, any element
      guard let held else { return sample.reading }
      // Identity first: a field found as the application's focus whose focus is now another element has changed,
      // whatever that element's role read answered (ruling 1275).
      if let element = sample.element, !reads.same(element, held.field), held.found == .focus {
        keep(.changed(.fieldChanged))
      } else if sample.role != nil {
        if let element = sample.element, reads.same(element, held.field) {
          keep(readbackClassify(held.identity, role: sample.role, subrole: sample.subrole))
        } else {
          classifyField(held)
        }
      }
      return sample.reading
    }
  }

  /// #600 (ruling 1273), R3's post gate: run by the paste's one posting function immediately before every ⌘V and Return
  /// of type_text, with nothing posted in between. A classification-only read of the field the snapshot classified, its
  /// role and subrole, held to it by `readbackClassify`; where the snapshot found it as the application's focus, that
  /// focus read too, which must still be the field; where the walk or the marker route found it, its own AXFocused
  /// (`fieldFocused`), which must still be true. It fails closed: a read it cannot complete (an AX error, a timeout,
  /// a destroyed element, a focus that names no element, a subrole that cannot be read) stops the paste as
  /// `fieldUnreadable`, and any difference with R1's reason, before the post (`transportStop`).
  ///
  /// Rulings 1274 and 1275: a request whose lookup found no element at all (`noFocusedElement`; the latch refuses every
  /// other snapshot that classified no field) holds "no field" as its baseline, and the one change that can be told against it is a password field
  /// appearing: the gate reads the application's focus once, and a focused element that is AXSecureTextField by role or
  /// by subrole stops the paste `becameSecure`. Any other answer posts as before, a read that fails included: with no
  /// baseline there is nothing to fail closed against. That is #597's declared exemption, deliberately.
  func transportGate(beforeKey: Bool, application: AXUIElement) throws {
    reads.trace?.onGate()
    reads.trace?.inHold += 1
    defer {
      reads.trace?.inHold -= 1
      reads.trace?.note(transportChange != nil ? "gate stopped" : held != nil ? "gate" : "gate no field")
    }
    // Ruling 1275: no field is held only where the lookup found no element at all (`noFocusedElement`; the latch has
    // refused every other snapshot that held none).
    guard let held else {
      // #597's exemption (ruling 1274): only a password field appearing is told, by the latch; a failed read posts.
      if case .value(let focused) = reads.applicationFocus(application) {
        transportObserve(role: reads.role(focused), subrole: reads.subrole(focused))
      }
      try transportStop(beforeKey: beforeKey)
      return
    }
    func stop(_ why: TypeReadbackReason) {
      if transportChange == nil { transportChange = why }
    }
    if held.found == .focus {
      switch reads.applicationFocus(application) {
      case .value(let focused): if !reads.same(focused, held.field) { stop(.fieldChanged) }
      case .absent, .failed: stop(.fieldUnreadable)
      }
    } else {
      // A field the walk or the marker route found must still read AXFocused true (ruling 1275, P1-3): one still there
      // and open but no longer focused (the focus moved to a password field) has changed.
      switch reads.fieldFocused(held.field, held.found) {
      case .focused: break
      case .moved: stop(.fieldChanged)
      case .unknown: stop(.fieldUnreadable)
      }
    }
    if transportChange == nil {
      // Role and subrole each read, whatever the other answered; an explicit secure one latches first (ruling 1276).
      let role = reads.role(held.field), subrole = reads.subrole(held.field)
      transportObserve(role: role, subrole: subrole)
      if transportChange != nil {
      } else if let role {
        if case .failed = subrole {
          stop(.fieldUnreadable)
        } else {
          switch readbackClassify(held.identity, role: role, subrole: subrole) {
          case .same: break
          case .changed(let why): stop(why)
          case .unreadable: stop(.fieldUnreadable)
          }
        }
      } else {
        stop(.fieldUnreadable)
      }
    }
    try transportStop(beforeKey: beforeKey)
  }

  /// #600: after every reading of the paste's effect watch, and before the paste relies on it: a change the hold kept
  /// ends the read-back with R1's reason, `beforeKey` when the next Return is withheld; before anything was posted, it
  /// says nothing was typed (`readbackNothingTyped`).
  func transportStop(beforeKey: Bool) throws {
    guard let why = transportChange else { return }
    guard retry.lastKeyAt != nil else {
      record.reason = why
      keepRetries()
      throw readbackNothingTyped(why, secure: record.secure, pasted: true, concealed: concealed)
    }
    throw unconfirmed(why, beforeKey)
  }

  /// Before unit `index` is posted: a key after text not yet confirmed waits for that text to read back. Never inside a
  /// `{{secret:…}}` substitution (the design session's ruling 1ea561bc:593, on the review of af1860ef..a8e55870, P2):
  /// each checkpoint is a confirmation wait, and the reply's time would tell how the secret's text is segmented. The
  /// wrapper expands a secret only as the whole text of a type_text, so a concealed request is all secret: its keys are
  /// posted with the rest of it, unconfirmed (a flag), and it is read back once, after the last unit.
  func beforeUnit(_ index: Int) throws {
    reads.trace?.inReadback += 1
    defer { reads.trace?.inReadback -= 1 }
    guard plan.expects else { return }
    if leaves(units[index]) {
      if unchecked, !concealed {
        record.checkpoints += 1
        try confirm(through: index, beforeKey: true)
        unchecked = false
      }
    } else {
      unchecked = true
    }
  }

  /// Whether nothing may be typed: select_text's range was gone at the snapshot, so the text would go elsewhere (#359),
  /// or the latch (ruling 1275) made an R1 refusal terminal.
  var refusesTyping: Bool {
    switch plan {
    case .refused(.selectionChanged), .latched: return true
    default: return false
    }
  }

  /// The answer when nothing may be typed (`refusesTyping`): #359's, or the latch's "Nothing was typed" with R1's reason.
  func refusal(pasted: Bool) -> EngineError {
    if case .latched(let why) = plan { return readbackNothingTyped(why, secure: record.secure, pasted: pasted, concealed: concealed) }
    return typeUnconfirmed(.selectionChanged)
  }

  /// A poll's budget: `typeReadbackBudgetMs`, or less when the request has less time left.
  private func budgetMs() -> Double { min(typeReadbackBudgetMs, max(0, remainingMs())) }

  /// After the last event: success, or `typeUnconfirmed`. A password field's poll counts from B, `postedAt`, the last
  /// successful post on the read-back's clock (the review of 1f69470e..f217f062), and ends at its cutoff, E = B +
  /// `typeReadbackBudgetMs`. A failure answers when it is known (ruling 1ea561bc:851), a snapshot refusal after posting
  /// at once; failures found during delivery (an input-source change, an intervention, an event not made) throw before
  /// this, #354's path.
  func finish(postedAt: Double? = nil) throws {
    reads.trace?.inReadback += 1
    defer { reads.trace?.inReadback -= 1 }
    let cutoff = min((postedAt ?? reads.now()) + typeReadbackBudgetMs, reads.now() + max(0, remainingMs()))
    guard plan.expects else {
      // #587: no text field, as the vendor answers it: a literal request's success with `readbackUnreadNote`,
      // unconfirmed. A concealed request's answer never advises observing the app (ruling 1247, d).
      if case .unread = plan, !concealed { return }
      throw typeUnconfirmed(record.reason ?? .valueUnreadable, secure: record.secure, concealed: concealed)
    }
    // A concealed request is always read back once, whatever its keys, so its number of waits is always one.
    if unchecked || concealed { try confirm(through: units.count, beforeKey: false, cutoff: cutoff) }
    record.keysUnconfirmed = units.filter(leaves).count
    record.confirmed = true
    record.reason = nil
    keepRetries()
  }

  /// A success's note, once `finish` answered: a password field's that a length confirmed (#414, ruling 833; keys
  /// alone confirm none), or why there was no field to read back (#587).
  var note: String? {
    if record.secure, record.lengthConfirmed { return readbackLengthNote }
    if case .unread(let reason) = plan, !concealed { return readbackUnreadNote(reason) }
    return nil
  }

  /// Whether a unit's key can leave the field or submit it: any keyed control character but a Return in a field that
  /// takes it as text.
  private func leaves(_ unit: TypedUnit) -> Bool {
    guard readbackKey(unit) else { return false }
    if unit.text == [0x0D], plan.returnIsText { return false }
    return true
  }

  /// #414: polls a password field's length batch until one reply confirms units `0..<end` typed over its snapshot
  /// (`readbackLengthJudged`), then checks the field is still the focus. Its cutoff, E, is absolute, passed in: `finish`
  /// takes it from B, the last post (the review of 1f69470e..f217f062), and a literal checkpoint from its own start. The count and range never leave this function: only the reason
  /// does. A concealed request never answers `caretMismatch`: a field that ignored a secret typed over a selection keeps
  /// its count and range, so the count would match exactly when the secret is as long as the selection, and the reason
  /// would tell its length; its caret is `lengthMismatch`, as its count is. A literal request keeps the two reasons
  /// apart.
  ///
  /// A reply that matches confirms only once the same reply (the same count and range; with the caret's basis, still no
  /// count and the same range) has held for the quiet window, `typeReadbackLengthDwellMs` (ruling 1ea561bc:842), read
  /// at the poll's own interval. The hosted qualification found an app whose extra character, put in before the first
  /// key, made a reply between its last two keys match. A genuine field never moves away from a final match: once it has
  /// taken every key nothing changes it, and before that none of its readings equals the expected one, because its caret
  /// has not yet reached the end of the text (and, from an empty field read without a range, its count is still short of
  /// the text's length). So a reading that matches and then changes means a character was added or dropped.
  ///
  /// One poll, literal and concealed (ruling 1ea561bc:851): a batch starts only while E − at ≥ T, the messaging timeout
  /// (`typeReadbackMessagingTimeoutMs`), every `typeReadbackPollIntervalMs`; E is `cutoff`, and `at` the batch's own
  /// start, which also judges the hold (the review of a1939d2f..e8e2702e, 6). A hold completes by a read that starts
  /// the window after the matching read's end and itself ends by E. At a hold, one focus check (`fieldFocused`, one AX
  /// call): focused, completed by E, confirms. Otherwise a literal request's moved is `fieldChanged` at once, and its
  /// unknown or late answer confirms nothing; a concealed request's check only gates its success (the same review, 1):
  /// whether a hold comes at all can depend on the secret, so its answer never ends the poll or sets the reason, and
  /// the next hold checks again. So a field must take the text by E − T less the window: 680 ms of B. A closed reply
  /// ends the poll. A reply that leaves a held match, or one past where a genuine field can be
  /// (`readbackLengthOvershoots`), ends a literal poll; a concealed one only taints (the same review, 3), so it never
  /// confirms, and polls on to E. After a poll with no success a literal request that took no batch answers
  /// `fieldUnreadable` (the same review, 5); one that did reads its focus once (moved is `fieldChanged`) and otherwise
  /// answers its last batch's reason. A concealed one reads its focus once, then one final batch, however its poll
  /// ended and outside the start limit, which never confirms, and answers `readbackConcealedReason` of the two (the
  /// same review, 2): the classifying read is the last before the reply, and one secure only by a failed subrole is
  /// `fieldUnreadable` there (the review of e8e2702e..3b67bf4d, 1 and 2). Nothing seen mid-poll is latched: which
  /// batches a poll reads depends on its hold checks, so on the secret.
  private func confirmLength(through end: Int, beforeKey: Bool, cutoff: Double) throws {
    guard case .expectLength(let field, let identity, let basis, _, let found) = plan else { return }
    let typed = units[0..<end].reduce(0) { leaves($1) ? $0 : $0 + readbackLengthUnits($1) }  // a key that can leave adds nothing
    let entered = reads.now()
    defer { record.pollMs += reads.now() - entered }
    var final: ReadbackFinalBatch?
    // The held match: its reply, and the end of the read that took it. A later read that starts at least the window
    // after it and still finds the same reply shows the reply held that long.
    var held: (count: ReadbackWalkRead<Int>, range: NSRange?, since: Double)?
    var tainted = false  // a concealed request whose reply left a held match or overshot: it never confirms
    // One length batch, judged against the held match.
    func step() -> ReadbackLengthStep {
      let at = reads.now()
      guard cutoff - at >= typeReadbackMessagingTimeoutMs else { return .ended }
      let answer = readbackLength(field, identity: identity, reads: reads)
      let done = reads.now()
      switch answer {
      case .closed(let why):
        final = .closed(why)
        return .closed(why)
      case .read(let count, let range):
        var judged = readbackLengthJudged(count: count, range: range, basis: basis, typed: typed)
        record.reads += 1
        defer { final = .read(judged) }
        if let match = held {
          if count == match.count, range == match.range {
            return at - match.since >= typeReadbackLengthDwellMs && done <= cutoff ? .holds : .goesOn
          }
          // A changed reply that still judges confirmed differs only by a range its basis (an empty field read without
          // one) never checks: its caret moved.
          if judged == .confirmed { judged = .caretElsewhere }
          held = nil
          if concealed { tainted = true }
          return .changed
        }
        if judged == .confirmed {
          if !tainted { held = (count, range, done) }
        } else if judged != .unreadable, readbackLengthOvershoots(count: count, range: range, basis: basis, typed: typed) {
          // A failed count read is no evidence either way; a readable reply past any genuine field's is.
          if concealed { tainted = true }
          return .overshoots
        }
        return .goesOn
      }
    }
    poll: while true {
      switch step() {
      case .ended: break poll
      case .closed(let why):
        guard concealed else { throw unconfirmed(why, beforeKey) }
        break poll
      case .holds:
        let focus = reads.fieldFocused(field, found)
        if focus == .focused, reads.now() <= cutoff {
          record.lengthConfirmed = true
          return
        }
        // Late, or not known: the next hold may check again. A concealed request's moved focus is no answer either.
        if focus == .moved, !concealed { throw unconfirmed(.fieldChanged, beforeKey) }
      case .changed, .overshoots:
        if !concealed { break poll }
      case .goesOn: break
      }
      // No sleep after the last batch: the next could not start with T left.
      if cutoff - (reads.now() + typeReadbackPollIntervalMs) < typeReadbackMessagingTimeoutMs { break }
      reads.sleep(typeReadbackPollIntervalMs)
    }
    guard concealed else {
      // No batch after typing: the field was never classified, which comes before a moved focus.
      guard let last = final else { throw unconfirmed(.fieldUnreadable, beforeKey) }
      if reads.fieldFocused(field, found) == .moved { throw unconfirmed(.fieldChanged, beforeKey) }
      switch last {
      // A match that never held for the window, or held with its focus unknown or late.
      case .read(.confirmed), .read(.differs): throw unconfirmed(.lengthMismatch, beforeKey)
      case .read(.caretElsewhere): throw unconfirmed(.caretMismatch, beforeKey)
      case .read(.unreadable), .closed: throw unconfirmed(.lengthUnreadable, beforeKey)
      }
    }
    // Read order: the focus read, then the final batch, the last read before the reply (the review of
    // e8e2702e..3b67bf4d, 2). Result precedence: a batch closed noLongerSecure or fieldUnreadable decides whatever the
    // focus read found, though that read is still made (the review of 3b67bf4d..8bc291f1, P3).
    let focus = reads.fieldFocused(field, found)
    switch readbackLength(field, identity: identity, reads: reads, presumeSecure: false) {
    case .closed(let why): final = .closed(why)
    case .read(let count, let range):
      record.reads += 1
      final = .read(readbackLengthJudged(count: count, range: range, basis: basis, typed: typed))
    }
    throw unconfirmed(readbackConcealedReason(finalBatch: final, focus: focus), beforeKey)
  }

  /// Polls for the snapshot with its selection replaced by units `0..<end`, then checks the field is still the focus. A
  /// password field's length confirmation takes `cutoff` from `finish`, or (a literal checkpoint) its own from its start.
  private func confirm(through end: Int, beforeKey: Bool, cutoff: Double? = nil) throws {
    if case .expectLength = plan {
      let cutoff = cutoff ?? reads.now() + budgetMs()
      return try confirmLength(through: end, beforeKey: beforeKey, cutoff: cutoff)
    }
    guard case .expect(let field, let identity, let before, let range, let returnIsText, let found, let planned) = plan else { return }
    let typedUnits = units[0..<end].filter { !leaves($0) }  // a key that can leave adds nothing to the field
    let placement = readbackMarkedOrMains(planned, before: before, range: range, typed: typedUnits)
    // #716: the value ranges the snapshot's range can be (one unless it was placed with an edge at a gap), and the carets
    // right after the text, as the field's range space counts them. A read of a candidate that a wrong result reads as
    // well (`readbackCollidingCandidates`; every candidate of a range that could not be placed) confirms nothing, and
    // `collided` says the last read was one. An ending Return's placeholder line and the empty line of #665 are a
    // range that is the value's own.
    let candidates = placement.ranges(range), mapped = placement.mapped, own = placement == .same
    let placeholder = own && readbackPlaceholderLine(returnIsText: returnIsText, typedEndsInReturn: typedUnits.last?.text == [0x0D],
                                                     suffixEmpty: range.location + range.length == (before as NSString).length)
    var collided = false
    var markedCaretUnseen = false  // #719: the last read was a marked placement's expected value, its caret not yet seen
    var typedLater = false  // Safari's: a mismatch that reads as the text typed a little later (`readbackTypedLater`)
    let poll: ReadbackPoll
    var excerpt: (() -> ReadbackExcerpt)?  // a plain mismatch's, made only once the field is known to be the same
    let started = reads.now()
    defer { record.pollMs += reads.now() - started }
    if !concealed, mapped { record.placements = candidates.count }
    // Where the expected value is the snapshot's own, equality needs the caret past the insertion as well, and then a
    // value read taken after that caret read (the review of dad56362..af1860ef, P1: a stale value read before a newer
    // caret confirmed what the app had already changed). `equalAfterCaret` judges an equal read: the first one to see the
    // caret only sets `caretSeenWith`, and only a later equal read counts.
    // The caret evidence belongs to the value it was read with (the review of bd63a0cc..5582db9c, P1: a secret's caret seen
    // with its expected value confirmed the placeholder line a doubled Return read as after it). Each read takes the
    // evidence (`seenWith`), and only a read of that same value keeps it or confirms with it; any other read drops it, so
    // a value that matches next has its caret read again.
    let readRange = reads.range
    var caretSeenWith: ReadbackCandidate?
    // `carets`: where the caret can sit right after the text, in the field's range space.
    func equalAfterCaret(_ element: Element, _ candidate: ReadbackCandidate, seenWith: ReadbackCandidate?, unchanged: Bool,
                         carets: [Int]) -> ReadbackRead {
      guard unchanged, seenWith != candidate else { return .equal }
      if let caret = readRange(element), caret.length == 0, carets.contains(caret.location) { caretSeenWith = candidate }
      return .equalUnconsumed
    }
    if concealed {
      // Equality only, in buffers the read-back owns: the expected value's units and each read's, zeroed after use.
      let value = Array(before.utf16)
      var typedAlone: [UInt16] = []
      defer { readbackZero(&typedAlone) }
      for unit in typedUnits { typedAlone += unit.text == [0x0D] ? [0x0A] : unit.text }
      var expecteds: [[UInt16]] = []
      defer { for i in expecteds.indices { readbackZero(&expecteds[i]) } }
      for candidate in candidates {
        guard candidate.location >= 0, candidate.length >= 0, candidate.location + candidate.length <= value.count else {
          throw unconfirmed(.rangeUnreadable, beforeKey)
        }
        expecteds.append(Array(value[0..<candidate.location]) + typedAlone + value[(candidate.location + candidate.length)...])
      }
      if expecteds.contains(where: { readbackMayBeTruncated(units: $0) }) { throw unconfirmed(.possiblyTruncated, beforeKey) }
      // A secret's ending Return with its placeholder line: the same caret, at the expected value's length, is required
      // of every concealed confirmation, so accepting it adds no read and no wait (ruling 1ea561bc:737).
      var expectedPlaceholder = placeholder ? expecteds[0] + [0x0A] : []
      defer { readbackZero(&expectedPlaceholder) }
      // One schedule for every concealed confirmation (the review of a8e55870..8f465bf9, P2): the caret evidence and a
      // value read after it are always required, never only when the secret equals the text it replaced, so the reads
      // and waits do not tell whether a secret matches a selection the caller chose.
      let carets = mapped ? readbackPlacedCarets(range: range, typed: typedAlone) : [range.location + typedAlone.count]
      // A secret's collisions are decided by the snapshot alone (the review of e1bf37885..1adb05b77): candidates of more
      // than one length confirm nothing whatever the secret, so neither the answer nor the reads tell whether it starts
      // or ends with a Return.
      let colliding = placement == .unplaced || Set(candidates.map(\.length)).count > 1 ? Set(expecteds.indices) : []
      // #665: the secret alone where the field's empty value was a lone "\n", its caret right after it; held to the same
      // caret evidence as every concealed candidate.
      var emptyLine = !own ? [] : readbackEmptyLineExpected(role: identity.role, before: value, range: range, typed: typedAlone) ?? []
      let emptyLineCaret = typedAlone.count
      defer { readbackZero(&emptyLine) }
      let valueUnits = reads.valueUnits
      poll = readbackPoll(field, identity: identity, reads: reads, budgetMs: budgetMs(), retry: retry) { element in
        let seenWith = caretSeenWith
        caretSeenWith = nil
        guard var read = valueUnits(element) else { return .unreadable }
        defer { readbackZero(&read) }
        if readbackMayBeTruncated(units: read) { return .differs(cut: true, actual: nil) }  // a cut read never counts as equal
        let candidate: ReadbackCandidate
        if let index = expecteds.firstIndex(of: read) {
          if colliding.contains(index) { return .differs(cut: false, actual: nil) }
          candidate = .expected(index)
        }
        else if placeholder, read == expectedPlaceholder { candidate = .placeholderLine }
        else if !emptyLine.isEmpty, read == emptyLine { candidate = .emptyLine } else {
          return .differs(cut: false, actual: nil)
        }
        return equalAfterCaret(element, candidate, seenWith: seenWith, unchanged: true,
                               carets: candidate == .emptyLine ? [emptyLineCaret] : carets)
      }
    } else {
      let typed = readbackInsertion(typedUnits, returnUnits: placement.returnUnits)
      var expecteds: [String] = []
      for candidate in candidates {
        guard let expected = readbackExpected(before: before, range: candidate, typed: typed) else { throw unconfirmed(.rangeUnreadable, beforeKey) }
        if readbackMayBeTruncated(expected) { throw unconfirmed(.possiblyTruncated, beforeKey) }
        expecteds.append(expected)
      }
      let unchanged = expecteds.map { $0.utf16.elementsEqual(before.utf16) }
      // The carets count a Return as the range space does, one unit or none, whatever the value shows of it.
      // Safari's range (a `same` or a marked placement) counts a Return as one unit, so its caret is the one place right
      // after the text; only Chromium's placed range may count it as none (the third review of #719, item 3).
      let carets: [Int]
      if case .placed = placement {
        carets = readbackPlacedCarets(range: range, typed: Array(readbackInsertion(typedUnits).utf16))
      } else {
        carets = [range.location + (readbackInsertion(typedUnits) as NSString).length]
      }
      // #719: a marked placement whose right result a wrong one reads as (`readbackMarkerUnobservable`: an image at one of
      // its edges, a Return a hard break can stand for) confirms nothing: every candidate collides, and an equal read answers
      // `selectionUnplaced` (`ambiguous`).
      var unobservable = false
      if case .marked(_, let width, let boundary) = placement {
        unobservable = readbackMarkerUnobservable(boundary, returnWidth: width, returns: typedUnits.contains { $0.text == [0x0D] },
                                                  endsInReturn: typedUnits.last?.text == [0x0D])
      }
      let colliding = placement == .unplaced || unobservable ? Set(expecteds.indices)
        : readbackCollidingCandidates(expecteds.map { Array($0.utf16) }, value: Array(before.utf16), candidates: candidates, typed: Array(typed.utf16))
      // #665: the typed text alone, where the field's empty value was a lone "\n" the typing replaced. Held to the caret
      // right after the text, then a value read after that caret read (`equalAfterCaret`): a field with a placeholder
      // line of its own reads the same for text whose ending Return was dropped (the review of 7fb7b9a39..16e94e46b).
      let emptyLine = !own ? nil : readbackEmptyLineExpected(role: identity.role, before: Array(before.utf16), range: range, typed: Array(typed.utf16))
      let value = reads.value
      // #719: a marked placement (Safari's, by its markers) confirms only with the caret right after the text, read in the
      // public AX range, whose break units tell what the value cannot (two hard breaks for a paragraph read as the value
      // expects). That range counts an inline image as nothing (live), so an image at the selection's edges is refused
      // instead (`readbackMarkerUnobservable`), never left to the caret.
      var marked = false
      if case .marked = placement { marked = true }
      // The placeholder line (`readbackPlaceholderLine`): the read must be the expected value and one "\n", the caret at
      // the expected value's length, then a fresh read after that caret read; a caret one further on is a doubled
      // Return, a mismatch; an unreadable caret is accepted, the ruling's stated residual.
      let withPlaceholder = expecteds[0] + "\n", placeholderCaret = NSRange(location: (expecteds[0] as NSString).length, length: 0)
      func placeholderAfterCaret(_ element: Element, _ read: String, seenWith: ReadbackCandidate?) -> ReadbackRead {
        if seenWith == .placeholderLine { record.placeholderLine = true; return .equal }
        let caret = readRange(element)
        if let caret, caret != placeholderCaret { return .differs(cut: false, actual: read) }
        caretSeenWith = .placeholderLine
        record.placeholderCaretUnread = caret == nil
        return .equalUnconsumed
      }
      poll = readbackPoll(field, identity: identity, reads: reads, budgetMs: budgetMs(), retry: retry) { element in
        let seenWith = caretSeenWith
        caretSeenWith = nil
        collided = false
        markedCaretUnseen = false
        guard let read = value(element) else { return .unreadable }
        if readbackMayBeTruncated(read) { return .differs(cut: true, actual: read) }  // a cut read never counts as equal
        // Code units, never Swift's ==, which takes canonically equivalent strings of different lengths for equal.
        if let index = expecteds.firstIndex(where: { read.utf16.elementsEqual($0.utf16) }) {
          if colliding.contains(index) {
            collided = true
            return .differs(cut: false, actual: read)
          }
          let judged = equalAfterCaret(element, .expected(index), seenWith: seenWith, unchanged: unchanged[index] || marked, carets: carets)
          if judged == .equal, expecteds.count > 1 { record.placement = index }
          markedCaretUnseen = marked && !unchanged[index] && judged == .equalUnconsumed && caretSeenWith == nil
          return judged
        }
        if placeholder, read.utf16.elementsEqual(withPlaceholder.utf16) { return placeholderAfterCaret(element, read, seenWith: seenWith) }
        if let emptyLine, read.utf16.elementsEqual(emptyLine) {
          let judged = equalAfterCaret(element, .emptyLine, seenWith: seenWith, unchanged: true, carets: [emptyLine.count])
          if judged == .equal { record.emptyLine = true }
          return judged
        }
        return .differs(cut: false, actual: read)
      }
      if case .differs(_, let actual?) = poll.last {
        excerpt = { readbackExcerpt(expected: readbackClosest(expecteds, to: actual), actual: actual) }
        let units = Array(before.utf16)
        typedLater = own && reads.rangeCountsLikeMarkers && readbackRangeNearGap(value: units, range: range)
          && readbackTypedLater(before: units, actual: Array(actual.utf16), range: range, typed: Array(typed.utf16))
      }
    }
    record.reads += poll.reads
    if let closed = poll.closed { throw unconfirmed(closed, beforeKey) }
    // Still the field, asked as it was found and never through the marker (#395, ruling 1ea561bc:824): no marker call
    // follows delivered text, whose offset it would carry.
    let refocus = reads.stillFocused(field, found)
    guard refocus.focus == .focused else { throw unconfirmed(.fieldChanged, beforeKey) }  // #354's: an unknown focus, as before
    // R1 (ruling 1254): the role the walk read of the field it found again is classified against the baseline too.
    if let role = refocus.role, case .changed(let why) = readbackClassify(identity, role: role, subrole: nil) { throw unconfirmed(why, beforeKey) }
    switch poll.last {
    case .equal?: return
    case .equalUnconsumed?:
      if !concealed, markedCaretUnseen {
        record.unplaced = .caret
        throw unconfirmed(.selectionUnplaced, beforeKey)
      }
      throw unconfirmed(.unchanged, beforeKey)
    case .unreadable?, nil: throw unconfirmed(.valueUnreadable, beforeKey)
    case .differs(cut: true, _)?: throw unconfirmed(.possiblyTruncated, beforeKey)
    case .differs?: break
    }
    // #716: where the text should be is not known (`selectionUnplaced`): a range the snapshot could not place in the
    // value's units, a last read that a wrong result reads as well, or Safari's text typed a little later than its range.
    if !concealed, let why: TypeReadbackUnplaced = placement == .unplaced ? .range : collided ? .ambiguous : typedLater ? .later : nil {
      record.unplaced = why
      throw unconfirmed(.selectionUnplaced, beforeKey)
    }
    guard let excerpt = excerpt?() else { throw unconfirmed(.concealedMismatch, beforeKey) }
    record.expectedLength = excerpt.expectedLength
    record.actualLength = excerpt.actualLength
    throw unconfirmed(.valueMismatch, beforeKey, excerpt: excerpt)
  }

  private func unconfirmed(_ reason: TypeReadbackReason, _ beforeKey: Bool, excerpt: ReadbackExcerpt? = nil) -> EngineError {
    record.reason = reason
    record.stoppedBeforeKey = beforeKey
    keepRetries()
    return typeUnconfirmed(reason, excerpt: excerpt, beforeKey: beforeKey, secure: record.secure, concealed: concealed)
  }
}

/// The keyed route's text with its read-back: the snapshot before the first unit, a checkpoint before each key, the
/// final poll after the last unit; the record in the meta whatever the answer. Empty text posts nothing and reads nothing.
/// `baseline` is #359's wait before the snapshot (`readbackSnapshot`); one that finds select_text's range gone posts
/// nothing and answers `typeUnconfirmed` (`selectionChanged`).
func keyTextReadBack<Element>(_ units: [TypedUnit], concealed: Bool, settle: Bool = false, baseline: BaselineWait? = nil,
                              reads: ReadbackReads<Element>, remainingMs: @escaping () -> Double = { .infinity },
                              checkSource: (_ entered: Int, _ total: Int) throws -> Void, checkIntervention: () throws -> Void,
                              post: (KeyEvent) -> Bool, pause: () -> Void, meta: inout InputMeta) throws {
  guard !units.isEmpty else {
    return try keyText(units, concealed: concealed, checkSource: checkSource, checkIntervention: checkIntervention, post: post,
                       pause: pause, meta: &meta)
  }
  let readback = TypeReadback(units: units, concealed: concealed, settle: settle, baseline: baseline, reads: reads, remainingMs: remainingMs)
  defer { meta.typeReadback = readback.record }
  // #359: select_text's range gone, nothing is typed, so no text lands where the caret moved to.
  // The latch (ruling 1275): an R1 refusal at the snapshot, nothing typed either.
  if readback.refusesTyping {
    if !concealed { meta.entered = 0 }
    meta.beforeInput = true  // #602: no key was posted
    throw readback.refusal(pasted: false)
  }
  // B, the read-back's origin (#414): the instant the last key event was posted, on the read-back's clock, taken where
  // the posting stamps `endedAt` (`InputMeta.posting`), so its cutoff counts from what an observer sees; the
  // key-ups, pauses and work after it never move it.
  var lastPost: Double?
  try keyText(units, concealed: concealed, checkSource: checkSource, beforeUnit: readback.beforeUnit,
              checkIntervention: checkIntervention, post: { event in
                guard post(event) else { return false }
                let now = reads.now()
                lastPost = now
                readback.keyPosted(at: now)
                return true
              }, pause: pause, meta: &meta)
  try readback.finish(postedAt: lastPost)
  // #414, ruling 833: a password field's success says what its length proves and what it cannot, once a length check
  // confirmed; keys alone confirm none. #587: a success with no field to read back says so.
  if let note = readback.note { meta.note = note }
}

/// #587 (rulings 1219, 1247): the reason a type_text answers success with no read-back, as the vendor's engine answers
/// every type_text once its keys are posted, and the note that success carries: a focused element the application names
/// that is not a text field (Finder's type-select in a list or outline, a canvas) has no text to read. Nil for every
/// other reason, which stays `typeUnconfirmed`.
func readbackUnreadNote(_ reason: TypeReadbackReason) -> String? {
  guard reason == .notTextField else { return nil }
  return "The text was typed, but the focused element is not a text field, so the text could not be read back to confirm it. Observe the app (take a screenshot or call getAXState()) before relying on it or typing it again."
}

/// Ruling 1247 (d): a concealed request's remedy for every `typeUnconfirmed` after its first key: some of the secret may
/// have gone in where it can be seen, so nothing that would show it is advised, by name or otherwise.
let readbackConcealedRemedy = "Because it is a secret and may have gone in where it can be seen, do not capture the screen or read the app's accessibility state to check, and do not type it again; ask the person to check where it went."
/// The same for a password field that may have stopped being one (#414): the field may now show the secret.
let readbackConcealedMayShowRemedy = "The field may now show its text: do not capture the screen or read the app's accessibility state; put it right with setValue, and do not type the text again."

/// #600 (rulings 1272, 1275): the reasons the latch makes terminal at the snapshot, once the lookup found an element.
let readbackLatches: Set<TypeReadbackReason> = [.fieldChanged, .becameSecure, .noLongerSecure, .roleUnreadable, .fieldUnreadable]

/// #600 (rulings 1272, 1275): type_text stopped by R1 before its first key, ⌘V or Return, by the latch or the paste's
/// post gate: R1's reason, or the read that failed, and that nothing was typed (`pasted`: the paste route's words).
/// A password field's (`secure`), or one that stopped being one, may now show its text: no observation is advised.
/// A concealed request's never is either.
func readbackNothingTyped(_ reason: TypeReadbackReason, secure: Bool = false, pasted: Bool = true, concealed: Bool = false) -> EngineError {
  let what: String
  switch reason {
  case .becameSecure: what = "the field turned into a password field"
  case .noLongerSecure: what = "the password field turned into another kind of field"
  case .roleUnreadable, .fieldUnreadable: what = secure ? "the password field could not be read" : "the focused field could not be read"
  case .secure: what = "the focused element is a secure element that is not a text field"
  default: what = "the focused field changed"
  }
  let remedy: String
  if reason == .noLongerSecure || secure {
    remedy = "The field may now show its text, so if it holds a secret, do not take a screenshot of it or call getAXState(); check the field with the person before typing again."
  } else if concealed {
    remedy = "Check the field with the person before typing the secret again."
  } else {
    remedy = "Observe the app (take a screenshot or call getAXState()) before typing it again."
  }
  return EngineError(name: "typeUnconfirmed", "Nothing was typed: \(what) before the text was \(pasted ? "pasted" : "typed"), so none of it was sent. \(remedy)")
}

/// #590: the reasons a failed read gives, whose record names that read (`TypeReadbackRecord.readFailure`).
let typeReadbackFailedReadReasons: Set<TypeReadbackReason> = [.roleUnreadable, .fieldUnreadable, .valueUnreadable, .rangeUnreadable]

/// The text the excerpt shows the model: quoted, with its newlines, tabs, quotes and other control characters escaped.
func readbackQuoted(_ text: String) -> String {
  var out = "\""
  for scalar in text.unicodeScalars {
    switch scalar {
    case "\"": out += "\\\""
    case "\\": out += "\\\\"
    case "\n": out += "\\n"
    case "\r": out += "\\r"
    case "\t": out += "\\t"
    default:
      if scalar.value < 0x20 || scalar.value == 0x7F { out += String(format: "\\u%04X", scalar.value) } else { out.unicodeScalars.append(scalar) }
    }
  }
  return out + "\""
}

/// `typeUnconfirmed`: the text was sent, the field does not read as expected or cannot be read, so some of it may have
/// gone in; the remedy is to observe, then setValue. A mismatch shows the excerpt; nothing else shows a value. `secure`
/// is a password field's record: one that could not be classified (`fieldUnreadable`, or `roleUnreadable` at its
/// snapshot) may have stopped being one, so it takes `noLongerSecure`'s remedy (the reviews of 4a005a8c..a1939d2f, P1-4,
/// and a1939d2f..e8e2702e, 4); a plain field's keeps its own.
func typeUnconfirmed(_ reason: TypeReadbackReason, excerpt: ReadbackExcerpt? = nil, beforeKey: Bool = false, secure: Bool = false,
                     concealed: Bool = false) -> EngineError {
  if reason == .selectionChanged {  // #359: answered before anything is typed
    return EngineError(name: "typeUnconfirmed",
      "Nothing was typed: the field's selection is no longer the one selectText made (a click sent just before can land after it and move the caret), so the text would have gone elsewhere. Observe the app (take a screenshot or call getAXState()) first, then select the text again before typing.")
  }
  let why: String
  switch reason {
  case .valueMismatch: why = "the field does not read as expected"
  case .concealedMismatch: why = "the field does not match what was typed"
  case .unchanged: why = "nothing shows the field took the text: it reads as expected, but its caret did not move past the text"
  case .secure: why = "the focused element is a secure element that is not a text field, which is never read back"
  case .becameSecure: why = "the field turned into a password field while the text was typed, so it was read no further"
  case .lengthUnreadable: why = "the password field's length could not be read, and its text never is"
  case .selectionUnreadable: why = "the password field's selection could not be read while it held text, so its length cannot show what the text replaced"
  case .lengthMismatch: why = "the password field's length or caret is not what the text should have made it, so a character may have been dropped or added, or the text gone in elsewhere"
  case .caretMismatch: why = "the password field's caret is not right after the text, so the text may have gone in elsewhere"
  case .noLongerSecure: why = "the password field turned into another kind of field while the text was typed, so it was read no further"
  case .noFocusedElement: why = "no focused field could be found to read back"
  case .notTextField: why = "the focused element is not a text field"
  // A password field that could not be classified may have stopped being one (the reviews of 4a005a8c..a1939d2f, P1-4,
  // and a1939d2f..e8e2702e, 4).
  case .fieldUnreadable where secure, .roleUnreadable where secure:
    why = "the password field could not be read, so it may no longer hide its text"
  case .roleUnreadable, .fieldUnreadable, .valueUnreadable, .rangeUnreadable: why = "the field's text could not be read back"
  case .possiblyTruncated: why = "the field holds more text than accessibility reports in full"
  case .fieldChanged: why = "the focused field changed while the text was typed"
  case .selectionUnplaced: why = "the field may count its selection in other units than its text, so whether the text went where the selection was could not be checked"
  case .selectionChanged: why = "the field's selection changed after selectText"  // answered above
  }
  let sent = beforeKey ? "The text before a Return or Tab was typed, but \(why), so the key and the text after it were not sent. Some of the text may have gone in"
    : "The text was typed, but \(why), so it is not confirmed and some or all of it may have gone in"
  // A password field's (#414): an observation shows only that it is one, its text never. One that stopped being a
  // password field (a show-password toggle) may now show its text to either observation.
  let remedy: String
  let mayShow = reason == .noLongerSecure || (secure && (reason == .fieldUnreadable || reason == .roleUnreadable))
  if concealed {
    // Ruling 1247 (d): once any of a secret may have gone in where it can be seen, no answer advises observing the app.
    remedy = mayShow ? readbackConcealedMayShowRemedy : readbackConcealedRemedy
  } else if reason == .noLongerSecure || (secure && (reason == .fieldUnreadable || reason == .roleUnreadable)) {
    remedy = "The field may now show its text, so if it holds a secret, do not take a screenshot of it or call getAXState(); put it right with setValue, and do not type the text again."
  } else if [.lengthUnreadable, .selectionUnreadable, .lengthMismatch, .caretMismatch].contains(reason) {
    remedy = "Observe the field before going on (a screenshot shows its masked characters; getAXState() shows only that it is a password field), then use setValue to put it right; do not type the text again."
  } else {
    remedy = "Observe the field with getAXState() before going on, then use setValue to put it right; do not type the text again."
  }
  var message = "\(sent). \(remedy)"
  if let excerpt {
    message += " From character \(excerpt.start + 1), expected \(readbackQuoted(excerpt.expected)); the field reads \(readbackQuoted(excerpt.actual)). The expected text is \(excerpt.expectedLength) characters long, the field's \(excerpt.actualLength)."
  }
  return EngineError(name: "typeUnconfirmed", message)
}
