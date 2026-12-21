import AppKit
import ApplicationServices
import Foundation

// The focus settle before a key sequence's first key (#663; the native engine spec's Decision Log, the #663 entry). In
// the 11:07Z case on MAWS, ⌘K and typed text raced the app's own asynchronous focus move: the palette's input took
// focus some tens of ms after the ⌘K, and keys posted meanwhile went to the field the focus was leaving. So, within
// `focusSettleWindowMs` of a press_key that held a key that moves focus by itself (`movesFocusByItself`: a ⌘ chord other
// than the editing ones, Return, the keypad's Enter, Tab or Escape) on the same app, type_text and press_key read the
// app's focused element every `focusSettleIntervalMs` before their first key until two reads in a row agree: at once
// once a read has shown focus somewhere other than before that key (the move has happened), else not before
// `focusSettleQuietMs` after it. At `focusSettleCapMs` they go on, as before the settle; a read that fails counts as no
// change. Nothing is refused. The settle spends the key: a later sequence does not wait again.
//
// #663's follow-up (D1): a plain left click that answered on a control (`clickArmsFocusSettle`: a button, menu button,
// link, radio button, tab or checkbox, or the label or icon inside one) arms the same settle, its `before` read just
// before the click's events. A click's effect can move focus some tens to hundreds of ms later (a "New chat" or "Reply"
// button mounting a composer that autofocuses), and keys sent at once went to the field focus was leaving. Its end rule
// differs in one point: only focus on a text-entry element other than `before` is the move, since focus landing on the
// clicked control, or on a container, is not where keys are meant to go. A click on anything else arms nothing.
//
// Moved to a follow-up on #663 (the commits stay in history): anchoring focus during the sequence, the submit key's
// anchor to the typed field, the settle after set_value, and the stop when the app comes to the front (D2, dropped:
// no signal tells the person's switch apart from the app's own or the engine's).

let focusSettleWindowMs: Double = 1_000
let focusSettleIntervalMs: Double = 50
let focusSettleQuietMs: Double = 150
let focusSettleCapMs: Double = 400
/// The messaging timeout of every focus read.
let focusReadTimeoutMs: Double = 100

/// The app's focused element as one read found it, with its role and frame.
enum FocusState<Element> {
  case focused(Element, role: String?, frame: CGRect?)
  case none
  /// The read failed (a timeout, an app that cannot complete it).
  case unknown
}

/// The reads the settle makes, the live ones over Accessibility (`live(pid:)`), replaced in the unit tests.
struct FocusReads<Element> {
  /// The focused element, its reads bounded by the milliseconds given (the settle's budget left); unknown when none is.
  var state: (_ leftMs: Double) -> FocusState<Element>
  var same: (Element, Element) -> Bool
  var now: () -> Double
  var sleep: (Double) -> Void
}

extension FocusReads where Element == AXUIElement {
  /// The app's focused element, each read bounded by `focusReadTimeoutMs`.
  static func live(pid: pid_t) -> FocusReads<AXUIElement> {
    let application = AXUIElementCreateApplication(pid)
    return FocusReads(state: { leftMs in
      // Each read gets at most what is left of the budget (and of `focusReadTimeoutMs`); none left, none is sent.
      let started = monotonicMilliseconds()
      func timeout() -> Float? {
        let left = min(focusReadTimeoutMs, leftMs - (monotonicMilliseconds() - started))
        return left >= 1 ? Float(left / 1000) : nil
      }
      guard let first = timeout() else { return .unknown }
      AXUIElementSetMessagingTimeout(application, first)
      var value: CFTypeRef?
      switch AXUIElementCopyAttributeValue(application, kAXFocusedUIElementAttribute as CFString, &value) {
      case .success:
        guard let value, CFGetTypeID(value) == AXUIElementGetTypeID() else { return .none }
        let element = value as! AXUIElement  // swiftlint:disable:this force_cast
        guard let next = timeout() else { return .focused(element, role: nil, frame: nil) }
        AXUIElementSetMessagingTimeout(element, next)
        let role = attribute(element, kAXRoleAttribute) as? String
        guard let last = timeout() else { return .focused(element, role: role, frame: nil) }
        AXUIElementSetMessagingTimeout(element, last)
        return .focused(element, role: role, frame: frame(of: element))
      case .noValue, .attributeUnsupported: return .none
      default: return .unknown
      }
    }, same: { CFEqual($0, $1) }, now: monotonicMilliseconds, sleep: { usleep(UInt32(max(0, $0) * 1000)) })
  }
}

/// Whether two reads show the same focus: the same element, or one of the same role and frame (a page re-mounts a field
/// in place); both none. A read that failed counts as no change.
func sameFocus<Element>(_ a: FocusState<Element>, _ b: FocusState<Element>, same: (Element, Element) -> Bool) -> Bool {
  switch (a, b) {
  case (.unknown, _), (_, .unknown), (.none, .none): return true
  case let (.focused(x, xRole, xFrame), .focused(y, yRole, yFrame)):
    if same(x, y) { return true }
    guard let xRole, let xFrame, xRole == yRole, xFrame == yFrame else { return false }
    return true
  default: return false
  }
}

/// The editing chords, which never move focus: ⌘A, ⌘C, ⌘V, ⌘X and ⌘Z, with or without Shift.
let editingChordKeyCodes: Set<CGKeyCode> = [0x00, 0x08, 0x09, 0x07, 0x06]
/// Return, the keypad's Enter, Tab and Escape.
let focusMovingKeyCodes: Set<CGKeyCode> = [0x24, 0x4C, 0x30, 0x35]

/// Whether a press is an editing chord: ⌘A, ⌘C, ⌘V, ⌘X or ⌘Z, with or without Shift.
func isEditingChord(_ press: KeyPress) -> Bool {
  guard press.modifiers.contains(.command), let code = press.keyCode else { return false }
  return editingChordKeyCodes.contains(code) && press.modifiers.isSubset(of: [.command, .shift])
}

/// Whether a press can move focus by itself, some tens of ms later: Return, the keypad's Enter, Tab or Escape with any
/// modifiers, or a ⌘ chord other than the editing ones.
func movesFocusByItself(_ press: KeyPress) -> Bool {
  if let code = press.keyCode, focusMovingKeyCodes.contains(code) { return true }
  return press.modifiers.contains(.command) && !isEditingChord(press)
}

/// The roles whose click arms the settle (D1): controls whose effect can move focus once the click has answered.
let clickSettleControlRoles: Set<String> = ["AXButton", "AXMenuButton", "AXLink", "AXRadioButton", "AXTab", "AXCheckBox"]
/// The roles a click's hit may be inside a control by: a web button's label, an icon.
let clickSettleLabelRoles: Set<String> = ["AXStaticText", "AXImage"]
/// How far up a label's ancestry the control is looked for.
let clickSettleAncestorLimit = 3

/// The whole budget of a click's classification reads (`liveClickArmsFocusSettle`), the first read on the hit included.
let clickClassifyBudgetMs: Double = 100

/// Whether a plain left click whose target is `hit` arms the settle (D1): the hit is a control; or it is a label or icon,
/// not itself in editable text, whose first control ancestor within `clickSettleAncestorLimit` parents comes before any
/// text-entry or editable one. A role, parent or editability unread (`editable` nil), any other role, or no control in
/// reach arms nothing (text inside a rich editor is an AXStaticText whose editable ancestor is the editor).
func clickArmsFocusSettle<Element>(_ hit: Element, role: (Element) -> String?, parent: (Element) -> Element?, editable: (Element) -> Bool?) -> Bool {
  guard let name = role(hit) else { return false }
  if clickSettleControlRoles.contains(name) { return true }
  guard clickSettleLabelRoles.contains(name), editable(hit) == false else { return false }
  var current = hit
  for _ in 0..<clickSettleAncestorLimit {
    guard let next = parent(current), let name = role(next) else { return false }
    if webAreaEditableRoles.contains(name) { return false }
    guard editable(next) == false else { return false }
    if clickSettleControlRoles.contains(name) { return true }
    current = next
  }
  return false
}

/// The click-armed settle's decision over live reads (`role`: the hit's, when already known: an element click's, so a
/// field's or group's click reads nothing). Every read, the first on the hit included, shares `clickClassifyBudgetMs`;
/// once it runs out nothing more is read and nothing is armed. The hit's messaging timeout is put back after.
func liveClickArmsFocusSettle(_ hit: AXUIElement, role known: String? = nil, now: () -> Double = monotonicMilliseconds) -> Bool {
  if let known, !clickSettleControlRoles.contains(known), !clickSettleLabelRoles.contains(known) { return false }
  let started = now()
  var touchedHit = false
  defer { if touchedHit { AXUIElementSetMessagingTimeout(hit, elementMessagingTimeout) } }
  // The element bounded by what is left of the budget; false (no read sent) once nothing is.
  func bounded(_ element: AXUIElement) -> Bool {
    let left = clickClassifyBudgetMs - (now() - started)
    guard left >= 1 else { return false }
    if CFEqual(element, hit) { touchedHit = true }
    AXUIElementSetMessagingTimeout(element, Float(left / 1000))
    return true
  }
  return clickArmsFocusSettle(hit, role: { element in
    if let known, CFEqual(element, hit) { return known }
    guard bounded(element) else { return nil }
    return copyAttribute(element, kAXRoleAttribute).value as? String
  }, parent: { element in
    guard bounded(element), let value = copyAttribute(element, kAXParentAttribute).value,
          CFGetTypeID(value) == AXUIElementGetTypeID() else { return nil }
    return (value as! AXUIElement)  // swiftlint:disable:this force_cast
  }, editable: { element in
    guard bounded(element) else { return nil }
    switch copyAttribute(element, "AXEditableAncestor").error {
    case .success: return true
    case .noValue, .attributeUnsupported: return false
    default: return nil  // a timeout or a failed read: unknown
    }
  })
}

/// A focus-moving key's or a control click's end on an app, and the focus just before its events. `clicked`: armed by a
/// click (D1), whose end rule counts only focus on another text-entry element as the move.
struct FocusMove<Element> {
  let at: Double
  let before: FocusState<Element>
  var clicked = false
}

/// Whether a read shows the move a settle waits for: focus other than `before`; after a click, only focus on a
/// text-entry element other than `before` (focus on the clicked control or a container is not where keys go).
func focusMoved<Element>(_ read: FocusState<Element>, since move: FocusMove<Element>, same: (Element, Element) -> Bool) -> Bool {
  if move.clicked {
    guard case .focused(_, let role?, _) = read, webAreaEditableRoles.contains(role) else { return false }
  }
  return !sameFocus(read, move.before, same: same)
}

/// What the settle did, for the meta's `focusSettle`: its reads and time, whether it saw focus move, and whether the cap
/// ended it.
struct FocusSettleRecord: Equatable {
  var reads: Int
  var ms: Double
  var changed = false
  var capped = false
  /// Armed by a control click (D1), not a key.
  var clicked = false

  var wire: [String: Any] {
    var wire: [String: Any] = ["reads": reads, "ms": (ms * 10).rounded() / 10]
    if changed { wire["changed"] = true }
    if capped { wire["capped"] = true }
    if clicked { wire["click"] = true }
    return wire
  }
}

/// The settle: nil (no read) with no focus-moving key or control click on the app within the window; else reads until
/// two in a row agree, at once after a read showed the move (`focusMoved`; after a click, both agreeing reads must show
/// it), else from `focusSettleQuietMs` after the key or click, and goes on at `focusSettleCapMs` from its start whatever
/// the reads show.
func settleFocus<Element>(after move: FocusMove<Element>?, reads: FocusReads<Element>) -> FocusSettleRecord? {
  let started = reads.now()
  guard let move, started - move.at <= focusSettleWindowMs else { return nil }
  let left = { focusSettleCapMs - (reads.now() - started) }  // every read is bounded by it, so the cap is a cap
  var previous = reads.state(left())
  var record = FocusSettleRecord(reads: 1, ms: reads.now() - started, changed: focusMoved(previous, since: move, same: reads.same),
                                 clicked: move.clicked)
  while reads.now() - started + focusSettleIntervalMs < focusSettleCapMs {
    reads.sleep(focusSettleIntervalMs)
    let next = reads.state(left())
    record.reads += 1
    record.ms = reads.now() - started
    if record.ms > focusSettleCapMs { break }
    let agrees = sameFocus(previous, next, same: reads.same)
    // After a key, any move seen ends the wait at the next agreeing read; after a click, only two agreeing reads that
    // both show the move (a field seen once, then focus back on the button, holds the floor; `changed` stays telemetry).
    let released = move.clicked
      ? agrees && focusMoved(previous, since: move, same: reads.same) && focusMoved(next, since: move, same: reads.same)
      : record.changed && agrees
    if released { return record }
    if focusMoved(next, since: move, same: reads.same) {
      record.changed = true
    } else if agrees, reads.now() - move.at >= focusSettleQuietMs {
      return record
    }
    previous = next
  }
  record.capped = true
  record.ms = reads.now() - started
  return record
}

/// Each app's last focus-moving key or control click, kept for the window.
final class RecentFocusMoves<Element>: @unchecked Sendable {
  private let lock = NSLock()
  private var latest: [pid_t: FocusMove<Element>] = [:]

  func record(pid: pid_t, before: FocusState<Element>, clicked: Bool = false, at time: Double = monotonicMilliseconds()) {
    lock.withLock {
      latest = latest.filter { time - $0.value.at <= focusSettleWindowMs }
      latest[pid] = FocusMove(at: time, before: before, clicked: clicked)
    }
  }

  /// Forgets the app's pending key or click recorded before `time`: an explicit retarget (a click, set_value or
  /// select_text that answered, begun at `time`) came after it. A control click's own arm, recorded during it, stays.
  func clear(pid: pid_t, recordedBefore time: Double = .infinity) {
    lock.withLock { if let move = latest[pid], move.at < time { latest[pid] = nil } }
  }

  /// The app's last focus-moving key, taken: a settle waits for it once.
  func take(pid: pid_t) -> FocusMove<Element>? {
    lock.withLock {
      defer { latest[pid] = nil }
      return latest[pid]
    }
  }
}

/// The pending move a key sequence settles after: none when a click armed it and the sequence opens with an editing chord
/// (⌘A, ⌘V…), which works on the focus the agent already chose; a focus-moving key's is kept whatever follows.
func focusMoveToSettle<Element>(_ move: FocusMove<Element>?, opensWithEditingChord: Bool) -> FocusMove<Element>? {
  guard let move, !(move.clicked && opensWithEditingChord) else { return nil }
  return move
}

extension Engine {
  /// The settle before a key sequence's first key on `pid`, its record into the meta; never refuses.
  func settleFocusBeforeKeys(pid: pid_t, reads: FocusReads<AXUIElement>, opensWithEditingChord: Bool = false, meta: inout InputMeta) {
    let move = focusMoveToSettle(recentFocusMoves.take(pid: pid), opensWithEditingChord: opensWithEditingChord)
    meta.focusSettle = settleFocus(after: move, reads: reads)
  }

  /// D1's arm for a plain left click on `hit` (`role`: its role when already known), decided and its `before` read just
  /// before the click's events; nil when the click arms nothing, so its path is main's.
  func clickFocusArm(hit: AXUIElement?, role: String? = nil, button: MouseButton, count: Int, pid: pid_t) -> FocusState<AXUIElement>? {
    guard button == .left, count == 1, let hit, liveClickArmsFocusSettle(hit, role: role) else { return nil }
    return FocusReads.live(pid: pid).state(focusReadTimeoutMs)
  }

  /// Records a control click's arm once the click answered having posted or performed something.
  func recordClickFocusArm(_ before: FocusState<AXUIElement>?, pid: pid_t, meta: InputMeta) {
    guard let before, meta.startedAt != nil else { return }
    recentFocusMoves.record(pid: pid, before: before, clicked: true)
  }
}

/// Whether a method that answered is an explicit retarget, which discards the app's pending focus-moving key or click
/// recorded before it began (a Return after ⌘K and then a click goes where the click put focus, with no wait; a control
/// click arms its own settle as it answers).
func discardsPendingFocusMove(_ method: String) -> Bool { ["click", "set_value", "select_text"].contains(method) }

/// After a settle that waited (`record`), the keyboard's placement guards run again before the first event or pasteboard
/// write: the wait can end with the window minimized or on another Space (a ⌘M finishing), and keys then land nowhere.
func keyGuardsAfterSettle(_ record: FocusSettleRecord?, _ guards: () throws -> Void) rethrows {
  if record != nil { try guards() }
}

// #745: immediately after a click Safari can still name its AXWebArea as focused,
// then switch to the clicked editor during the next key's ownership check. Wait
// on the click side, after the button is up. This grants no authority to a later
// request: neither a changed key target nor a refused key is retried.
func waitForSafariEditor(_ editor: AXUIElement, focus: () -> AXUIElement?, isPage: (AXUIElement) -> Bool,
                         left: () -> Double, sleep: (Double) -> Void) {
  guard left() > 0, let first = focus(), !CFEqual(first, editor), left() > 0, isPage(first) else { return }
  while true {
    let remaining = left()
    guard remaining >= 1 else { return }
    sleep(min(4, remaining))
    guard left() >= 1, let next = focus(), CFEqual(first, next) else { return }
  }
}

func settleSafariEditorClick(hit: AXUIElement, pid: pid_t, deadline: Int64) {
  let cutoff = monotonicMilliseconds() + min(50, Double(deadline - unixMilliseconds()))
  func left() -> Double { NativeStop.current?.requested == true ? 0 : cutoff - monotonicMilliseconds() }
  // This wait is optional. If AX cannot take the short timeout, skip the
  // read rather than risking a normal one-second wait on a completed click.
  func read<T>(_ element: AXUIElement, _ body: (AXUIElement) -> T?) -> T? {
    let ms = left()
    guard ms >= 1, AXUIElementSetMessagingTimeout(element, Float(ms / 1000)) == .success else { return nil }
    defer { AXUIElementSetMessagingTimeout(element, elementMessagingTimeout) }
    return body(element)
  }
  guard let editor = read(hit, { elementAttribute($0, "AXEditableAncestor") }) else { return }
  let application = AXUIElementCreateApplication(pid)
  waitForSafariEditor(editor, focus: {
    read(application) { elementAttribute($0, kAXFocusedUIElementAttribute) }
  }, isPage: { item in
    read(item) { stringAttribute($0, kAXRoleAttribute) } == "AXWebArea"
  }, left: left, sleep: { usleep(UInt32($0 * 1000)) })
}
