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
// Moved to a follow-up on #663 (the commits stay in history): anchoring focus during the sequence, the submit key's
// anchor to the typed field, the settle after a click or set_value, and the stop when the app comes to the front.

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

/// Whether a press can move focus by itself, some tens of ms later: Return, the keypad's Enter, Tab or Escape with any
/// modifiers, or a ⌘ chord other than the editing ones.
func movesFocusByItself(_ press: KeyPress) -> Bool {
  if let code = press.keyCode, focusMovingKeyCodes.contains(code) { return true }
  guard press.modifiers.contains(.command) else { return false }
  if let code = press.keyCode, editingChordKeyCodes.contains(code), press.modifiers.isSubset(of: [.command, .shift]) { return false }
  return true
}

/// A focus-moving key's end on an app and the focus just before its keys.
struct FocusMove<Element> {
  let at: Double
  let before: FocusState<Element>
}

/// What the settle did, for the meta's `focusSettle`: its reads and time, whether it saw focus move, and whether the cap
/// ended it.
struct FocusSettleRecord: Equatable {
  var reads: Int
  var ms: Double
  var changed = false
  var capped = false

  var wire: [String: Any] {
    var wire: [String: Any] = ["reads": reads, "ms": (ms * 10).rounded() / 10]
    if changed { wire["changed"] = true }
    if capped { wire["capped"] = true }
    return wire
  }
}

/// The settle: nil (no read) with no focus-moving key on the app within the window; else reads until two in a row agree,
/// at once after a read showed focus elsewhere than before the key, else from `focusSettleQuietMs` after it, and goes
/// on at `focusSettleCapMs` from its start whatever the reads show.
func settleFocus<Element>(after move: FocusMove<Element>?, reads: FocusReads<Element>) -> FocusSettleRecord? {
  let started = reads.now()
  guard let move, started - move.at <= focusSettleWindowMs else { return nil }
  let left = { focusSettleCapMs - (reads.now() - started) }  // every read is bounded by it, so the cap is a cap
  var previous = reads.state(left())
  var record = FocusSettleRecord(reads: 1, ms: reads.now() - started, changed: !sameFocus(previous, move.before, same: reads.same))
  while reads.now() - started + focusSettleIntervalMs < focusSettleCapMs {
    reads.sleep(focusSettleIntervalMs)
    let next = reads.state(left())
    record.reads += 1
    record.ms = reads.now() - started
    if record.ms > focusSettleCapMs { break }
    let agrees = sameFocus(previous, next, same: reads.same)
    if record.changed, agrees { return record }
    if !sameFocus(next, move.before, same: reads.same) {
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

/// Each app's last focus-moving key, kept for the window.
final class RecentFocusMoves<Element>: @unchecked Sendable {
  private let lock = NSLock()
  private var latest: [pid_t: FocusMove<Element>] = [:]

  func record(pid: pid_t, before: FocusState<Element>, at time: Double = monotonicMilliseconds()) {
    lock.withLock {
      latest = latest.filter { time - $0.value.at <= focusSettleWindowMs }
      latest[pid] = FocusMove(at: time, before: before)
    }
  }

  /// Forgets the app's pending key: an explicit retarget (a click, set_value or select_text that answered) came after it.
  func clear(pid: pid_t) { lock.withLock { latest[pid] = nil } }

  /// The app's last focus-moving key, taken: a settle waits for it once.
  func take(pid: pid_t) -> FocusMove<Element>? {
    lock.withLock {
      defer { latest[pid] = nil }
      return latest[pid]
    }
  }
}

extension Engine {
  /// The settle before a key sequence's first key on `pid`, its record into the meta; never refuses.
  func settleFocusBeforeKeys(pid: pid_t, reads: FocusReads<AXUIElement>, meta: inout InputMeta) {
    meta.focusSettle = settleFocus(after: recentFocusMoves.take(pid: pid), reads: reads)
  }
}

/// Whether a method that answered is an explicit retarget, which discards the app's pending focus-moving key (a Return
/// after ⌘K and then a click goes where the click put focus, with no wait).
func discardsPendingFocusMove(_ method: String) -> Bool { ["click", "set_value", "select_text"].contains(method) }

/// After a settle that waited (`record`), the keyboard's placement guards run again before the first event or pasteboard
/// write: the wait can end with the window minimized or on another Space (a ⌘M finishing), and keys then land nowhere.
func keyGuardsAfterSettle(_ record: FocusSettleRecord?, _ guards: () throws -> Void) rethrows {
  if record != nil { try guards() }
}
