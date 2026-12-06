import AppKit
import ApplicationServices
import Foundation

// Keys held to the element they were meant for (#663; the native engine spec's Decision Log, the #663 entry). The
// intervention guard (Intervention.swift) stops keys at a person's event attributed to the app, but keys also raced the
// app's own asynchronous focus moves: a click or a key that mounts a field or opens a palette moves focus tens of ms
// later, and keys posted meanwhile land in the old field. And a person's switch into the driven app (the Tab of ⌘-Tab
// goes to the previous app, a Dock click is the Dock's) is attributed to no driven app. So type_text and press_key:
//
// 1. Settle focus before the first key: within `focusSettleWindowMs` of an input to the app (a key, a click, a route-1
//    action; `RecentInputs`), the app's focused element is read every `focusSettleIntervalMs` until two reads in a row
//    agree and `focusSettleQuietMs` has passed since that input, for at most `focusSettleCapMs`; past the cap nothing is
//    sent (`focusUnsettled`). Otherwise one read is the baseline.
// 2. Anchor focus during the sequence: the focused element is read again at the boundaries between typed units, between
//    presses and before each paste key, time-sampled (`focusAnchorSampleMs`; always right before a Return or Tab unit)
//    with a `focusReadTimeoutMs` messaging timeout. A focus that moved off the baseline stops the keys (`focusMoved`),
//    carrying `entered` and the new focus's role, never a value. The compare is loose (`sameFocus`): the same element, or
//    one of the same role and frame, since a page re-mounts a field in place. A read that fails is unknown and stops
//    nothing. press_key compares only while every press before has been one that cannot move focus by itself
//    (`focusNeutral`): a Tab, Return, arrow or chord in the sequence moves focus on purpose.
// 3. Anchor across calls before a submitting key: a press_key holding a Return, Tab or Escape within
//    `submitAnchorWindowMs` of a type_text that keyed into the same app needs the focus that type_text was anchored to,
//    read now (an unknown read is not it), else nothing is sent (`focusNotAtTypedField`).
// 4. The driven app coming to the front mid-sequence is the person's doing (the engine activates an app only for route
//    4, a click's): the keys stop as `userChanged`. Not when the engine itself activated the app around the sequence
//    (route 3's fake activation, whose guard can bring the target forward before restoring the person's app, or route
//    4's; `EngineActivations`).
//
// Every stop is a userIntervened answer (`Interruption`, #212), its phase and effects the input meta's, so the secret
// wrapper (src/services/secret-input.mjs) reads it as it reads the guard's. Not used: #655's machine-wide press
// counter, which would stop the agent whenever the owner types in another app. Residual: keys the app has queued but
// not yet handled land wherever focus is when it handles them.

/// How long after an input to the app type_text and press_key settle focus before their first key.
let focusSettleWindowMs: Double = 1_000
/// The settle's step between reads.
let focusSettleIntervalMs: Double = 50
/// The settle's floor: the agreeing reads end no sooner than this after the input, so a focus move the input sets off
/// 30 to 80 ms later (a palette's input) is seen before the first key.
let focusSettleQuietMs: Double = 150
/// The settle's cap from its start: a focus still moving then refuses the keys.
let focusSettleCapMs: Double = 400
/// The anchor's sampling step: a boundary sooner than this after the last read reads nothing.
let focusAnchorSampleMs: Double = 5
/// The messaging timeout of every focus read.
let focusReadTimeoutMs: Double = 100
/// How long after a type_text a submitting press_key on the app needs the focus that type_text was anchored to.
let submitAnchorWindowMs: Double = 5_000

/// What a read of an app's focused element answered.
enum FocusLookup<Element> {
  case element(Element)
  /// The app names no focused element (no value, or the attribute unsupported).
  case none
  /// The read failed (a timeout, an app that cannot complete it): unknown.
  case unknown
}

/// A focused element as the anchor keeps it: the element, its role and its frame, read together.
enum FocusState<Element> {
  case focused(Element, role: String?, frame: CGRect?)
  case none
  case unknown

  var role: String? {
    if case .focused(_, let role, _) = self { return role }
    return nil
  }
}

/// The reads the focus checks make, the live ones over Accessibility (`live(pid:)`), replaced in the unit tests.
struct FocusReads<Element> {
  var focused: () -> FocusLookup<Element>
  var role: (Element) -> String?
  var frame: (Element) -> CGRect?
  var same: (Element, Element) -> Bool
  var now: () -> Double
  var sleep: (Double) -> Void

  /// The focused element with its role and frame.
  func state() -> FocusState<Element> {
    switch focused() {
    case .element(let element): return .focused(element, role: role(element), frame: frame(element))
    case .none: return .none
    case .unknown: return .unknown
    }
  }
}

/// An element's frame, for the live reads (the struct's own `frame` member hides the free function there).
private func focusFrame(_ element: AXUIElement) -> CGRect? { frame(of: element) }

extension FocusReads where Element == AXUIElement {
  /// The app's focused element, each read bounded by `focusReadTimeoutMs`.
  static func live(pid: pid_t) -> FocusReads<AXUIElement> {
    let timeout = Float(focusReadTimeoutMs / 1000)
    let application = AXUIElementCreateApplication(pid)
    AXUIElementSetMessagingTimeout(application, timeout)
    return FocusReads(focused: {
      var value: CFTypeRef?
      switch AXUIElementCopyAttributeValue(application, kAXFocusedUIElementAttribute as CFString, &value) {
      case .success:
        guard let value, CFGetTypeID(value) == AXUIElementGetTypeID() else { return .none }
        let element = value as! AXUIElement  // swiftlint:disable:this force_cast
        AXUIElementSetMessagingTimeout(element, timeout)
        return .element(element)
      case .noValue, .attributeUnsupported: return .none
      default: return .unknown
      }
    }, role: { attribute($0, kAXRoleAttribute) as? String }, frame: focusFrame, same: { CFEqual($0, $1) },
       now: monotonicMilliseconds, sleep: { usleep(UInt32(max(0, $0) * 1000)) })
  }
}

/// Whether two focus readings are the same focus, loosely: the same element, or one of the same role and frame (a page
/// re-mounts a field in place); both none is the same. Nil when either is unknown, or when a role or frame needed to
/// tell is unread.
func sameFocus<Element>(_ a: FocusState<Element>, _ b: FocusState<Element>, same: (Element, Element) -> Bool) -> Bool? {
  switch (a, b) {
  case (.unknown, _), (_, .unknown): return nil
  case (.none, .none): return true
  case let (.focused(x, xRole, xFrame), .focused(y, yRole, yFrame)):
    if same(x, y) { return true }
    guard let xRole, let yRole, xRole == yRole else { return xRole == nil || yRole == nil ? nil : false }
    guard let xFrame, let yFrame else { return nil }
    return xFrame == yFrame
  default: return false
  }
}

/// Where a focus check stopped keys, for the meta's `focusChanged` (value-free: a stage and a role).
struct FocusStop: Equatable {
  enum Stage: String { case settle, sequence, submit }
  let stage: Stage
  let role: String?

  var wire: [String: Any] {
    var wire: [String: Any] = ["stage": stage.rawValue]
    if let role { wire["role"] = role }
    return wire
  }
}

/// What the settle before the first key did, for the meta's `focusSettle`: its reads and time.
struct FocusSettleRecord: Equatable {
  var reads: Int
  var ms: Double
  var capped = false

  var wire: [String: Any] {
    var wire: [String: Any] = ["reads": reads, "ms": (ms * 10).rounded() / 10]
    if capped { wire["capped"] = true }
    return wire
  }
}

/// The settle's refusal: the focus kept moving for the whole cap, so nothing was sent.
func focusUnsettled(_ app: String) -> EngineError {
  Interruption(phase: .beforeAction,
               sentence: "The focus in '\(app)' was still moving after the last action, so no key was sent. Re-query the latest state with `get_app_state` before sending more actions.").error
}

/// The anchor's stop: the focus moved off the element the keys were going to.
func focusMoved(_ app: String, role: String?, posted: Bool) -> EngineError {
  let now = role.map { " (it is now on an element of role \($0))" } ?? ""
  return Interruption(phase: posted ? .inFlight : .beforeAction,
                      sentence: "The focus in '\(app)' moved off the element the keys were going to\(now), so no key was sent after that. Re-query the latest state with `get_app_state` before sending more actions.").error
}

/// The submitting key's refusal: the focus is not on the element the last type_text was anchored to.
func focusNotAtTypedField(_ app: String, role: String?) -> EngineError {
  let now = role.map { " (it is now on an element of role \($0))" } ?? ""
  return Interruption(phase: .beforeAction,
                      sentence: "The focus in '\(app)' is no longer on the element the last typed text went to\(now), so the key was not sent. Re-query the latest state with `get_app_state` before sending more actions.").error
}

/// The settle (item 1): with no input to the app within the window (`lastInputAt` nil or older) one read; otherwise reads
/// every interval until two in a row agree (`sameFocus` true) with the second at least `focusSettleQuietMs` after the
/// input, within `focusSettleCapMs` of the start. Answers the last read and the record (nil when no settle ran); throws
/// `focusUnsettled` past the cap.
func settleFocus<Element>(lastInputAt: Double?, reads: FocusReads<Element>) throws -> (state: FocusState<Element>, record: FocusSettleRecord?) {
  let started = reads.now()
  var previous = reads.state()
  guard let lastInputAt, started - lastInputAt <= focusSettleWindowMs else { return (previous, nil) }
  var record = FocusSettleRecord(reads: 1, ms: 0)
  while reads.now() - started + focusSettleIntervalMs <= focusSettleCapMs {
    reads.sleep(focusSettleIntervalMs)
    let next = reads.state()
    record.reads += 1
    record.ms = reads.now() - started
    // A read that ended past the cap (a slow app) settles nothing: the cap bounds the acceptance, not only the waits.
    if record.ms > focusSettleCapMs { break }
    if sameFocus(previous, next, same: reads.same) == true, reads.now() - lastInputAt >= focusSettleQuietMs { return (next, record) }
    previous = next
  }
  record.capped = true
  record.ms = reads.now() - started
  throw FocusSettleCapped(record: record)
}

/// The settle's cap, with its record for the meta; the caller answers it as `focusUnsettled`.
struct FocusSettleCapped: Error {
  let record: FocusSettleRecord
}

/// The keys that submit or leave a field (item 3): Return, the keypad's Enter, Tab and Escape, with any modifiers.
let submittingKeyCodes: Set<CGKeyCode> = [0x24, 0x4C, 0x30, 0x35]

/// The typed units before which the anchor always reads the focus (item 2): a Return and a Tab, which submit or leave.
let focusRereadBeforeKeyCodes: Set<CGKeyCode> = [0x24, 0x30]

/// The keys that move focus or selection by themselves, which end press_key's in-sequence compare (item 2): the
/// submitting keys, Space, the arrows, Home, End, Page Up and Down, Help, Menu and the function keys.
let focusMovingKeyCodes: Set<CGKeyCode> = submittingKeyCodes.union([
  0x31, 0x7B, 0x7C, 0x7D, 0x7E, 0x73, 0x77, 0x74, 0x79, 0x72, 0x6E,
  0x7A, 0x78, 0x63, 0x76, 0x60, 0x61, 0x62, 0x64, 0x65, 0x6D, 0x67, 0x6F, 0x69, 0x6B, 0x71, 0x6A, 0x40, 0x4F, 0x50, 0x5A,
])

/// Whether a press cannot move focus by itself: a key that enters or edits text, with at most Shift (a modifier-only
/// press does nothing). A chord with ⌘, ⌃ or ⌥ may be a menu's key equivalent, which can move focus anywhere.
func focusNeutral(_ press: KeyPress) -> Bool {
  guard press.modifiers.isSubset(of: .shift) else { return false }
  guard let code = press.keyCode else { return true }
  return !focusMovingKeyCodes.contains(code)
}

/// Whether a press sequence holds a submitting key.
func submits(_ presses: [KeyPress]) -> Bool {
  presses.contains { $0.keyCode.map(submittingKeyCodes.contains) == true }
}

/// The submitting key's check (item 3): nil, or the refusal when the sequence submits, a type_text anchored the app's
/// focus within the window, and the focus now is not that one. A read that fails is read again, up to three reads
/// `focusSettleIntervalMs` apart, and still unknown it is not that focus.
func submitAnchorRefusal<Element>(_ presses: [KeyPress], anchor: FocusState<Element>?, reads: FocusReads<Element>, app: String) -> (EngineError, FocusStop)? {
  guard submits(presses), let anchor else { return nil }
  var now = reads.state()
  for _ in 1..<3 {
    guard case .unknown = now else { break }
    reads.sleep(focusSettleIntervalMs)
    now = reads.state()
  }
  if sameFocus(anchor, now, same: reads.same) == true { return nil }
  return (focusNotAtTypedField(app, role: now.role), FocusStop(stage: .submit, role: now.role))
}

/// One key sequence's focus anchor and front check (items 2 and 4), run at its boundaries through the intervention
/// guard's in-flight check (`InterventionGuard.alsoInFlight`). `arm` takes the focus baseline (the settle's last read);
/// until armed, and once `comparesFocus` is turned off, only the front is checked.
final class FocusAnchor<Element> {
  let app: String
  private let reads: FocusReads<Element>
  /// The app's processes (its own and the keys'): any of them frontmost is the app in front.
  private var pids: Set<pid_t>
  private let frontmost: () -> pid_t?
  /// Whether the engine activated any of `pids` lately or holds one in front now (`EngineActivations`).
  private let engineActivated: (Set<pid_t>) -> Bool
  /// Whether any of the sequence's keys has gone out, for the stop's phase.
  private let posted: () -> Bool
  private let startedInFront: Bool
  private var baseline: FocusState<Element>?
  private var lastSampleAt: Double?
  /// press_key turns the compare off after a press that moves focus by itself.
  var comparesFocus = true
  /// The focus check that stopped the keys, for the meta.
  private(set) var stop: FocusStop?

  init(app: String, reads: FocusReads<Element>, pids: Set<pid_t>, frontmost: @escaping () -> pid_t?,
       engineActivated: @escaping (Set<pid_t>) -> Bool, posted: @escaping () -> Bool) {
    self.app = app
    self.reads = reads
    self.pids = pids
    self.frontmost = frontmost
    self.engineActivated = engineActivated
    self.posted = posted
    startedInFront = frontmost().map(pids.contains) == true
  }

  /// The focus the keys are anchored to; an unknown baseline is taken again at the next sample.
  func arm(_ state: FocusState<Element>) { baseline = state }

  /// The keys' process, read once the settle is over, counted as the app's too.
  func include(_ pid: pid_t) { pids.insert(pid) }

  /// The anchored focus, for the cross-call anchor: a focused element only. Nil until armed, while unknown, and when the
  /// app named no focused element, which is no evidence of a field a later key could be held to (Safari in the
  /// background names none while its page field has focus).
  var anchored: FocusState<Element>? {
    if case .focused? = baseline { return baseline }
    return nil
  }

  /// A boundary: nothing when the last sample was under `focusAnchorSampleMs` ago (unless `force`); else the front, then
  /// the focus against the baseline.
  func check(force: Bool = false) throws {
    let now = reads.now()
    if !force, let last = lastSampleAt, now - last < focusAnchorSampleMs { return }
    lastSampleAt = now
    // Item 4: the app was behind at the start and is in front now, and not by the engine's own activation (a fake
    // activation's guard just before the sequence included).
    if !startedInFront, frontmost().map(pids.contains) == true, !engineActivated(pids) {
      throw userChanged(app, phase: posted() ? .inFlight : .beforeAction)
    }
    guard comparesFocus, let baseline else { return }
    let current: FocusState<Element>
    switch reads.focused() {
    case .unknown: return
    case .none: current = .none
    case .element(let element):
      if case .focused(let anchoredElement, _, _) = baseline, reads.same(anchoredElement, element) { return }
      current = .focused(element, role: reads.role(element), frame: reads.frame(element))
    }
    if case .unknown = baseline {
      self.baseline = current
      return
    }
    guard sameFocus(baseline, current, same: reads.same) == false else { return }
    stop = FocusStop(stage: .sequence, role: current.role)
    throw focusMoved(app, role: current.role, posted: posted())
  }
}

/// The last input to each app's process (any input method's request), for the settle's window.
final class RecentInputs: @unchecked Sendable {
  private let lock = NSLock()
  private var latest: [pid_t: Double] = [:]

  func record(pid: pid_t, at time: Double = monotonicMilliseconds()) {
    lock.withLock {
      latest = latest.filter { time - $0.value <= focusSettleWindowMs }
      latest[pid] = time
    }
  }

  func last(pid: pid_t) -> Double? { lock.withLock { latest[pid] } }
}

/// The focus each app's last keying type_text was anchored to, and when it ended (item 3).
final class TypedFocusAnchors<Element>: @unchecked Sendable {
  private let lock = NSLock()
  private var entries: [pid_t: (state: FocusState<Element>, at: Double)] = [:]

  func record(pid: pid_t, _ state: FocusState<Element>, at time: Double) {
    lock.withLock {
      entries = entries.filter { time - $0.value.at <= submitAnchorWindowMs }
      entries[pid] = (state, time)
    }
  }

  /// Forgets `pid`'s anchor: the caller observed the app or acted on it otherwise since.
  func clear(pid: pid_t) { lock.withLock { entries[pid] = nil } }

  /// The anchored focus of a type_text on `pid` that ended within the window before `time`.
  func recent(pid: pid_t, at time: Double) -> FocusState<Element>? {
    lock.withLock {
      guard let entry = entries[pid], time - entry.at <= submitAnchorWindowMs else { return nil }
      return entry.state
    }
  }
}

/// The engine's own activations of processes (route 3's subtype 1, route 4's activation), engine-wide, so a sequence's
/// front check never takes the engine's doing for the person's (item 4): an app counts as activated by the engine while
/// route 4 holds it in front and for `engineActivationGraceMs` after an activation or a hold's end, which covers route
/// 3's guard (it restores the person's app within its 1 s poll).
final class EngineActivations: @unchecked Sendable {
  private let lock = NSLock()
  private var latest: [pid_t: Double] = [:]
  private var holds: [pid_t: Int] = [:]

  func note(_ pids: [pid_t], at time: Double = monotonicMilliseconds()) {
    lock.withLock {
      latest = latest.filter { time - $0.value <= 60_000 }
      for pid in pids { latest[pid] = time }
    }
  }

  /// Route 4's hold of the app in front begins; `end` closes it (and notes its time).
  func begin(_ pids: [pid_t]) {
    lock.withLock { for pid in pids { holds[pid, default: 0] += 1 } }
    note(pids)
  }

  func end(_ pids: [pid_t], at time: Double = monotonicMilliseconds()) {
    lock.withLock {
      for pid in pids {
        let left = (holds[pid] ?? 1) - 1
        holds[pid] = left > 0 ? left : nil
      }
    }
    note(pids, at: time)
  }

  /// Whether any of `pids` is held in front by the engine, or was activated by it within `engineActivationGraceMs`.
  func activated(_ pids: Set<pid_t>, at time: Double = monotonicMilliseconds()) -> Bool {
    lock.withLock { pids.contains { holds[$0] != nil || latest[$0].map { time - $0 <= engineActivationGraceMs } == true } }
  }
}

/// How long after the engine's own activation an app in front is still taken for its doing: route 3's guard bound
/// (`activationGuardTimeoutMs`) and a margin.
let engineActivationGraceMs: Double = 1_500

/// The engine's record of its own activations (route 3's FakeActivation, route 4's ForegroundAssist).
let engineActivations = EngineActivations()

extension InterventionGuard {
  /// The guard with `check` run at every in-flight check too, after its own (a key sequence's focus anchor).
  func alsoChecking(_ check: @escaping () throws -> Void) -> InterventionGuard {
    var guarding = self
    let earlier = alsoInFlight
    guarding.alsoInFlight = { try earlier?(); try check() }
    return guarding
  }
}

extension Engine {
  /// The settle before a key sequence's first key on `pid` (item 1), its record into the meta; past the cap the keys are
  /// refused as `focusUnsettled`, the meta's `focusChanged` saying so.
  func settledFocus(pid: pid_t, app: String, reads: FocusReads<AXUIElement>, meta: inout InputMeta) throws -> FocusState<AXUIElement> {
    do {
      let (state, record) = try settleFocus(lastInputAt: recentInputs.last(pid: pid), reads: reads)
      meta.focusSettle = record
      return state
    } catch let capped as FocusSettleCapped {
      meta.focusSettle = capped.record
      meta.focusChanged = FocusStop(stage: .settle, role: nil)
      throw focusUnsettled(app)
    }
  }

  /// A key sequence's anchor on the app `pid` (items 2 and 4), made before the settle so the front it starts from is the
  /// one before that wait; the keys' process is added once read (`include`).
  func focusAnchor(pid: pid_t, app: String, reads: FocusReads<AXUIElement>, posted: @escaping () -> Bool) -> FocusAnchor<AXUIElement> {
    FocusAnchor(app: app, reads: reads, pids: [pid], frontmost: frontmostPid,
                engineActivated: { engineActivations.activated($0) }, posted: posted)
  }
}
