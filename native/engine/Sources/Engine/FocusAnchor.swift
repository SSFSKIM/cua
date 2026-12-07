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

/// Where a focused element lives: its window and the web document (AXWebArea) it is in, if any. Two fields of the same
/// role and frame are one re-mounted field only within the same window and document (two tabs' identically placed
/// composers are not).
struct FocusContext<Element> {
  let window: Element
  let document: Element?
}

/// A focused element as the anchor keeps it: the element, its role and its frame, read together, and its context when
/// it was read (a baseline's, read once, since a re-mounted field's old element may be gone by the compare).
enum FocusState<Element> {
  case focused(Element, role: String?, frame: CGRect?, context: FocusContext<Element>? = nil)
  case none
  case unknown

  var role: String? {
    if case .focused(_, let role, _, _) = self { return role }
    return nil
  }
}

/// The reads the focus checks make, the live ones over Accessibility (`live(pid:fallback:)`), replaced in the unit
/// tests.
struct FocusReads<Element> {
  var focused: () -> FocusLookup<Element>
  var role: (Element) -> String?
  var frame: (Element) -> CGRect?
  var same: (Element, Element) -> Bool
  var now: () -> Double
  var sleep: (Double) -> Void
  /// An element's window and document; nil when unread.
  var context: (Element) -> FocusContext<Element>? = { _ in nil }
  /// Whether the first element is the second or inside it (its parents read up a bounded way).
  var inside: (Element, Element) -> Bool = { _, _ in false }
  /// The field the read-back's value-free lookup finds when the app names no focused element (a background Safari or
  /// Electron window: the one text field in its front window that reads focused); nil when none is found.
  var field: () -> Element? = { nil }

  /// The focused element with its role and frame (and its context, `withContext`).
  func state(withContext: Bool = false) -> FocusState<Element> {
    switch focused() {
    case .element(let element): return described(element, withContext: withContext)
    case .none: return .none
    case .unknown: return .unknown
    }
  }

  /// `state(withContext: true)`, or, where the app names no focused element, the read-back lookup's field.
  func stateOrField() -> FocusState<Element> {
    let read = state(withContext: true)
    guard case .none = read, let found = field() else { return read }
    return described(found, withContext: true)
  }

  func described(_ element: Element, withContext: Bool) -> FocusState<Element> {
    .focused(element, role: role(element), frame: frame(element), context: withContext ? context(element) : nil)
  }

  /// A focused state with its context read, when it has none.
  func withContext(_ state: FocusState<Element>) -> FocusState<Element> {
    guard case .focused(let element, let role, let frame, nil) = state else { return state }
    return .focused(element, role: role, frame: frame, context: context(element))
  }
}

/// An element's frame, for the live reads (the struct's own `frame` member hides the free function there).
private func focusFrame(_ element: AXUIElement) -> CGRect? { frame(of: element) }

/// How far up an element's parents the context and inside reads go.
let focusParentWalkLimit = 40

extension FocusReads where Element == AXUIElement {
  /// The app's focused element, each read bounded by `focusReadTimeoutMs`; `field`, the read-back's lookup.
  static func live(pid: pid_t, field: @escaping () -> AXUIElement? = { nil }) -> FocusReads<AXUIElement> {
    let timeout = Float(focusReadTimeoutMs / 1000)
    let application = AXUIElementCreateApplication(pid)
    AXUIElementSetMessagingTimeout(application, timeout)
    func bounded(_ element: AXUIElement?) -> AXUIElement? {
      element.map { AXUIElementSetMessagingTimeout($0, timeout); return $0 }
    }
    func parent(_ element: AXUIElement) -> AXUIElement? { bounded(elementAttribute(element, kAXParentAttribute)) }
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
       now: monotonicMilliseconds, sleep: { usleep(UInt32(max(0, $0) * 1000)) }, context: { element in
      guard let window = bounded(elementAttribute(element, kAXWindowAttribute)) else { return nil }
      var current = element
      for _ in 0..<focusParentWalkLimit {
        let role = attribute(current, kAXRoleAttribute) as? String
        if role == "AXWebArea" { return FocusContext(window: window, document: current) }
        // Reaching the window says there is no web document; an ancestry cut short (an unread parent, the limit) says
        // nothing either way, so the context is unknown.
        if role == kAXWindowRole { return FocusContext(window: window, document: nil) }
        guard let next = parent(current) else { return nil }
        current = next
      }
      return nil
    }, inside: { element, target in
      var current: AXUIElement? = element
      for _ in 0..<focusParentWalkLimit {
        guard let at = current else { return false }
        if CFEqual(at, target) { return true }
        current = parent(at)
      }
      return false
    }, field: { bounded(field()) })
  }
}

/// Whether two focus readings are the same focus, loosely: the same element, or one of the same role and frame in the
/// same window and web document (a page re-mounts a field in place; two tabs' identically placed fields are not one);
/// both none is the same. Nil when either is unknown, or when a role, frame or context needed to tell is unread. A
/// reading's context is its own when it carries one, else read now by `context`.
func sameFocus<Element>(_ a: FocusState<Element>, _ b: FocusState<Element>, same: (Element, Element) -> Bool,
                        context: (Element) -> FocusContext<Element>? = { _ in nil }) -> Bool? {
  switch (a, b) {
  case (.unknown, _), (_, .unknown): return nil
  case (.none, .none): return true
  case let (.focused(x, xRole, xFrame, xContext), .focused(y, yRole, yFrame, yContext)):
    if same(x, y) { return true }
    guard let xRole, let yRole, xRole == yRole else { return xRole == nil || yRole == nil ? nil : false }
    guard let xFrame, let yFrame else { return nil }
    guard xFrame == yFrame else { return false }
    guard let xWhere = xContext ?? context(x), let yWhere = yContext ?? context(y) else { return nil }
    guard same(xWhere.window, yWhere.window) else { return false }
    switch (xWhere.document, yWhere.document) {
    case (nil, nil): return true
    case let (xDocument?, yDocument?): return same(xDocument, yDocument)
    default: return false
    }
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

/// What an input to the app says about where focus goes next, for the settle before a later key sequence's first key.
enum SettleIntent<Element> {
  /// Typing, a paste, a scroll, keys that only enter or edit text: focus stays where it was.
  case neutral
  /// A ⌘, ⌃ or ⌥ chord, Return, Tab, Escape or another key that moves focus, a click on a control that is not a text
  /// field (a "New chat" button), a drag, a secondary action, a coordinate click on anything but a text field: focus may
  /// move asynchronously, tens of ms later.
  case mayMove
  /// A click on a text field: focus goes to that element, though the app may still re-mount or move it.
  case expects(Element)
  /// set_value or select_text on a field that answered success: its own read-back confirmed the field settled.
  case confirmed(Element)
}

/// The last input to the app: when it ended and what it says about focus.
struct RecentInput<Element> {
  let at: Double
  let intent: SettleIntent<Element>
}

/// The settle (item 1), by the last input to the app within `focusSettleWindowMs` (none, or an older one: one read):
/// - neutral: one read;
/// - expects a field: done as soon as a read finds focus on that field or inside it (after a click on a text field
///   focus is usually there at the first read, so there is no wait); otherwise as for "may move", until it is;
/// - may move: reads every interval until two in a row agree with the second at least `focusSettleQuietMs` after the
///   input.
/// Every wait stops at `focusSettleCapMs` from the start (a read that ends past it settles nothing) and throws
/// `FocusSettleCapped`. Answers the last read and the record (nil when no wait ran).
func settleFocus<Element>(lastInput: RecentInput<Element>?, reads: FocusReads<Element>) throws -> (state: FocusState<Element>, record: FocusSettleRecord?) {
  let started = reads.now()
  var previous = reads.state()
  guard let lastInput, started - lastInput.at <= focusSettleWindowMs else { return (previous, nil) }
  let target: Element?
  var confirmed = false
  switch lastInput.intent {
  case .neutral: return (previous, nil)
  case .expects(let field): target = field
  case .confirmed(let field): target = field; confirmed = true
  case .mayMove: target = nil
  }
  // The target as it was, for a re-mount of it (the same role and frame in the same window and document).
  let targetState = target.map { reads.described($0, withContext: true) }
  func atTarget(_ state: FocusState<Element>) -> Bool {
    guard let target, case .focused(let element, _, _, _) = state else { return false }
    return reads.inside(element, target) || targetState.flatMap { sameFocus($0, state, same: reads.same, context: reads.context) } == true
  }
  // Only an input whose own result confirmed its field takes one read on it; after a click on a text field two reads in
  // a row must find it there (a queued re-mount or move can follow the first).
  if confirmed, atTarget(previous) { return (previous, nil) }
  var record = FocusSettleRecord(reads: 1, ms: 0)
  while reads.now() - started + focusSettleIntervalMs <= focusSettleCapMs {
    reads.sleep(focusSettleIntervalMs)
    let next = reads.state()
    record.reads += 1
    record.ms = reads.now() - started
    // A read that ended past the cap (a slow app) settles nothing: the cap bounds the acceptance, not only the waits.
    if record.ms > focusSettleCapMs { break }
    if atTarget(next), confirmed || atTarget(previous) { return (next, record) }
    // Any other focus is taken only once it holds and the floor has passed (a field expected but not reached yet).
    let quiet = reads.now() - lastInput.at >= focusSettleQuietMs
    if quiet, sameFocus(previous, next, same: reads.same, context: reads.context) == true {
      // A field clicked, set or selected is never traded for another that settled instead: nothing is sent.
      if target != nil { throw FocusSettledElsewhere(record: record, role: next.role) }
      return (next, record)
    }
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

/// The settle found another field holding focus than the one the last input aimed at; the caller answers it as
/// `focusMoved`, nothing sent.
struct FocusSettledElsewhere: Error {
  let record: FocusSettleRecord
  let role: String?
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

/// The keys that navigate on purpose, after which a typed field's anchor may retire: Tab (Shift-Tab included) and the
/// arrows.
let navigationKeyCodes: Set<CGKeyCode> = [0x30, 0x7B, 0x7C, 0x7D, 0x7E]

/// The typed field's anchor for a submitting key, or nil once it retired: after an explicit navigation press went out
/// and a read (the read-back's lookup where the app names no focus) finds the focus verifiably elsewhere. A focus read
/// that tells nothing keeps the anchor.
func retiredAfterNavigation<Element>(_ field: FocusState<Element>?, navigated: Bool, reads: FocusReads<Element>) -> FocusState<Element>? {
  guard let field, navigated else { return field }
  return sameFocus(field, reads.stateOrField(), same: reads.same, context: reads.context) == false ? nil : field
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
  // Where the app names no focused element (a background Safari or Electron window), the read-back's lookup finds the
  // field; a recorded field it cannot find is not verified, so the key is refused.
  var now = reads.stateOrField()
  for _ in 1..<3 {
    guard case .unknown = now else { break }
    reads.sleep(focusSettleIntervalMs)
    now = reads.stateOrField()
  }
  if sameFocus(anchor, now, same: reads.same, context: reads.context) == true { return nil }
  return (focusNotAtTypedField(app, role: now.role), FocusStop(stage: .submit, role: now.role))
}

/// One key sequence's focus anchor and front check (items 2 and 4), run at its boundaries through the intervention
/// guard's in-flight check (`InterventionGuard.alsoInFlight`). `arm` takes the focus baseline (the settle's last read);
/// until armed, and once `comparesFocus` is turned off, only the front is checked.
///
/// The focus reads: inline at a boundary (time-sampled), or, once `startSampling` runs (type_text's keyed route), on a
/// thread of their own every `focusAnchorSampleMs`, a boundary only looking at the latest verdict. A read goes to the
/// app, which can be busy with the keys just posted, so inline reads held the typing to the app's pace (the speed
/// re-measure of 69532d736: type_text 50-100% slower on two runners of three); off the posting thread the keys keep
/// their pace and a move is still seen one read after it reaches accessibility. A forced boundary (before a Return or a
/// Tab) always reads inline.
final class FocusAnchor<Element>: @unchecked Sendable {
  let app: String
  private let reads: FocusReads<Element>
  /// The app's processes (its own and the keys'): any of them frontmost is the app in front.
  private var pids: Set<pid_t>
  private let frontmost: () -> pid_t?
  /// Whether the engine has any of `pids` in hand now (`EngineActivations`).
  private let engineActivated: (Set<pid_t>) -> Bool
  /// Whether any of the sequence's keys has gone out, for the stop's phase.
  private let posted: () -> Bool
  /// The frontmost process when the sequence began, classified against the app's processes at each check (the keys'
  /// process is added after the settle: an Open panel's service already in front is no transition).
  private let initialFront: pid_t?
  private let lock = NSLock()
  private var baseline: FocusState<Element>?
  private var lastSampleAt: Double?
  private var compares = true
  /// The sampler's latest verdict: the role of a focus that moved off the baseline, when one did.
  private var moved: (role: String?, at: Double)?
  private var sampling = false
  /// press_key turns the compare off after a press that moves focus by itself.
  var comparesFocus: Bool {
    get { lock.withLock { compares } }
    set { lock.withLock { compares = newValue } }
  }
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
    initialFront = frontmost()
  }

  /// The focus the keys are anchored to, its context read now; an unknown baseline is taken again at the next read.
  func arm(_ state: FocusState<Element>) {
    let withContext = reads.withContext(state)
    lock.withLock { baseline = withContext }
  }

  /// The keys' process, read once the settle is over, counted as the app's too.
  func include(_ pid: pid_t) { lock.withLock { _ = pids.insert(pid) } }

  /// The anchored focus, for the cross-call anchor: a focused element only. Nil until armed, while unknown, and when the
  /// app named no focused element, which is no evidence of a field a later key could be held to (Safari in the
  /// background names none while its page field has focus).
  var anchored: FocusState<Element>? {
    lock.withLock {
      if case .focused? = baseline { return baseline }
      return nil
    }
  }

  /// Starts the reads on a thread of their own (`spawn` runs the loop), until `stopSampling`.
  func startSampling(spawn: (@escaping () -> Void) -> Void = { body in Thread(block: body).start() }) {
    lock.withLock { sampling = true }
    spawn { [self] in
      while lock.withLock({ sampling }) {
        sampleOnce()
        reads.sleep(focusAnchorSampleMs)
      }
    }
  }

  func stopSampling() { lock.withLock { sampling = false } }

  /// One read against the baseline: a moved focus is kept as the latest verdict.
  func sampleOnce() { note(read()) }

  private enum Verdict {
    case same
    case moved(String?)
    case unknown
  }

  private func note(_ verdict: Verdict) {
    let now = reads.now()
    lock.withLock {
      if case .moved(let role) = verdict, moved == nil { moved = (role, now) }
    }
  }

  /// The focus read now against the baseline. An unknown baseline is taken from the read, and confirms nothing yet.
  private func read() -> Verdict {
    let (baseline, compares) = lock.withLock { (self.baseline, self.compares) }
    guard compares, let baseline else { return .unknown }
    let current: FocusState<Element>
    switch reads.focused() {
    case .unknown: return .unknown
    case .none: current = .none
    case .element(let element):
      if case .focused(let anchoredElement, _, _, _) = baseline, reads.same(anchoredElement, element) { return .same }
      current = .focused(element, role: reads.role(element), frame: reads.frame(element))
    }
    if case .unknown = baseline {
      let taken = reads.withContext(current)
      lock.withLock { self.baseline = taken }
      return .unknown
    }
    switch sameFocus(baseline, current, same: reads.same, context: reads.context) {
    case true?: return .same
    case false?: return .moved(current.role)
    case nil: return .unknown
    }
  }

  /// A boundary: the front, then the focus. While the sampler runs, a boundary (not forced) stops the keys only on the
  /// sampler's positive "moved" verdict: a stale or unknown one lets the key go, so an ordinary character never waits
  /// on a focus read (the typing thread never blocks on the app). A forced boundary (before a Return or a Tab) reads.
  /// Without the sampler, a read, skipped when the last was under `focusAnchorSampleMs` ago (unless `force`).
  func check(force: Bool = false) throws {
    // Item 4: the app was behind at the start and is in front now, and not by the engine's own activation (a fake
    // activation's guard just before the sequence included).
    let pids = lock.withLock { self.pids }
    if initialFront.map(pids.contains) != true, frontmost().map(pids.contains) == true, !engineActivated(pids) {
      throw userChanged(app, phase: posted() ? .inFlight : .beforeAction)
    }
    let (isSampling, compares, seen) = lock.withLock { (sampling, self.compares, moved) }
    guard compares else { return }
    if let seen { try stopFor(seen.role) }
    if isSampling && !force { return }
    let now = reads.now()
    if !force, let last = lastSampleAt, now - last < focusAnchorSampleMs { return }
    lastSampleAt = now
    let verdict = read()
    note(verdict)
    if case .moved(let role) = verdict { try stopFor(role) }
  }

  /// Before the first key: one read must confirm the focus on the baseline, up to three reads `focusSettleIntervalMs`
  /// apart. A moved focus stops the keys; a focus no read could tell refuses them, nothing sent.
  func confirmBeforeFirstKey() throws {
    for attempt in 0..<3 {
      if attempt > 0 { reads.sleep(focusSettleIntervalMs) }
      let verdict = read()
      note(verdict)
      switch verdict {
      case .same: return
      case .moved(let role): try stopFor(role)
      case .unknown: continue
      }
    }
    // AXFocusedUIElement could not be read: the read-back's value-free lookup tells where the keys would go.
    let baseline = lock.withLock { self.baseline }
    if let baseline, let found = reads.field() {
      let current = reads.described(found, withContext: true)
      switch sameFocus(baseline, current, same: reads.same, context: reads.context) {
      case true?: return
      case false?: try stopFor(current.role)
      case nil: break
      }
    }
    stop = FocusStop(stage: .settle, role: nil)
    throw focusUnsettled(app)
  }

  private func stopFor(_ role: String?) throws -> Never {
    stop = FocusStop(stage: .sequence, role: role)
    throw focusMoved(app, role: role, posted: posted())
  }
}

/// The last input to each app's process (any input method's request) and what it says about focus, for the settle.
final class RecentInputs: @unchecked Sendable {
  private let lock = NSLock()
  private var latest: [pid_t: RecentInput<AXUIElement>] = [:]

  /// A neutral input never replaces a pending "may move" (typing right after a ⌘K leaves the palette's move pending).
  func record(pid: pid_t, intent: SettleIntent<AXUIElement>, at time: Double = monotonicMilliseconds()) {
    lock.withLock {
      latest = latest.filter { time - $0.value.at <= focusSettleWindowMs }
      if case .neutral = intent, case .mayMove? = latest[pid]?.intent { return }
      latest[pid] = RecentInput(at: time, intent: intent)
    }
  }

  func last(pid: pid_t) -> RecentInput<AXUIElement>? { lock.withLock { latest[pid] } }

  /// A "may move" a key sequence settled after and then posted past is spent: it no longer holds a later neutral input
  /// back. Only the one recorded at `at`; a newer input stays.
  func consume(pid: pid_t, at time: Double) {
    lock.withLock {
      if let entry = latest[pid], entry.at == time, case .mayMove = entry.intent { latest[pid] = nil }
    }
  }
}

/// The focus each connection's last keying type_text on an app was anchored to, and when it ended (item 3): per
/// connection, so one client's observation or typing never clears or replaces another's.
final class TypedFocusAnchors<Element>: @unchecked Sendable {
  private struct Key: Hashable {
    let connection: Int
    let pid: pid_t
  }
  private let lock = NSLock()
  private var entries: [Key: (state: FocusState<Element>, at: Double, navigated: Bool)] = [:]

  func record(connection: Int, pid: pid_t, _ state: FocusState<Element>, at time: Double) {
    lock.withLock {
      entries = entries.filter { time - $0.value.at <= submitAnchorWindowMs }
      entries[Key(connection: connection, pid: pid)] = (state, time, false)
    }
  }

  /// An explicit navigation press (Tab, an arrow) went out since the anchor was taken: once the focus is verifiably off
  /// the field, the anchor retires (`retiredAfterNavigation`).
  func noteNavigation(connection: Int, pid: pid_t) {
    lock.withLock { entries[Key(connection: connection, pid: pid)]?.navigated = true }
  }

  func navigated(connection: Int, pid: pid_t) -> Bool { lock.withLock { entries[Key(connection: connection, pid: pid)]?.navigated == true } }

  /// Forgets the connection's anchor on `pid`: it observed the app or acted on it otherwise since.
  func clear(connection: Int, pid: pid_t) { lock.withLock { entries[Key(connection: connection, pid: pid)] = nil } }

  /// The connection's anchored focus of a type_text on `pid` that ended within the window before `time`.
  func recent(connection: Int, pid: pid_t, at time: Double) -> FocusState<Element>? {
    lock.withLock {
      guard let entry = entries[Key(connection: connection, pid: pid)], time - entry.at <= submitAnchorWindowMs else { return nil }
      return entry.state
    }
  }
}

/// The engine's own activations of processes, engine-wide, so a sequence's front check never takes the engine's doing
/// for the person's (item 4): an app counts as activated by the engine only while the engine has it in hand, from route
/// 3's subtype 1 until its guard has confirmed or restored the person's app, and from route 4's activation until its
/// restore. A transition after that is the person's, however soon.
final class EngineActivations: @unchecked Sendable {
  private let lock = NSLock()
  private var holds: [pid_t: Int] = [:]

  func begin(_ pids: [pid_t]) {
    lock.withLock { for pid in Set(pids) { holds[pid, default: 0] += 1 } }
  }

  func end(_ pids: [pid_t]) {
    lock.withLock {
      for pid in Set(pids) {
        let left = (holds[pid] ?? 1) - 1
        holds[pid] = left > 0 ? left : nil
      }
    }
  }

  /// Whether the engine has any of `pids` in hand now.
  func activated(_ pids: Set<pid_t>) -> Bool {
    lock.withLock { pids.contains { holds[$0] != nil } }
  }
}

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
  /// Answers the settled focus, and the time of the "may move" input it settled after, if any, which the caller spends
  /// once its keys went out (`RecentInputs.consume`).
  func settledFocus(pid: pid_t, app: String, reads: FocusReads<AXUIElement>, meta: inout InputMeta) throws
    -> (state: FocusState<AXUIElement>, mayMoveAt: Double?) {
    let last = recentInputs.last(pid: pid)
    do {
      let (state, record) = try settleFocus(lastInput: last, reads: reads)
      meta.focusSettle = record
      var mayMoveAt: Double?
      if let last, case .mayMove = last.intent { mayMoveAt = last.at }
      return (state, mayMoveAt)
    } catch let capped as FocusSettleCapped {
      meta.focusSettle = capped.record
      meta.focusChanged = FocusStop(stage: .settle, role: nil)
      throw focusUnsettled(app)
    } catch let elsewhere as FocusSettledElsewhere {
      meta.focusSettle = elsewhere.record
      meta.focusChanged = FocusStop(stage: .settle, role: elsewhere.role)
      throw focusMoved(app, role: elsewhere.role, posted: false)
    }
  }

  /// The app's focus reads, the read-back's value-free lookup standing in where the app names no focused element.
  func focusReads(pid: pid_t) -> FocusReads<AXUIElement> {
    FocusReads.live(pid: pid, field: {
      let reads = ReadbackReads<AXUIElement>.live(pid: pid, markerRoute: readbackMarkerRoute(
        bundleIdentifier: NSRunningApplication(processIdentifier: pid)?.bundleIdentifier))
      if case .field(let field, _, _)? = reads.focused() { return field }
      return nil
    })
  }

  /// A key sequence's anchor on the app `pid` (items 2 and 4), made before the settle so the front it starts from is the
  /// one before that wait; the keys' process is added once read (`include`).
  func focusAnchor(pid: pid_t, app: String, reads: FocusReads<AXUIElement>, posted: @escaping () -> Bool) -> FocusAnchor<AXUIElement> {
    FocusAnchor(app: app, reads: reads, pids: [pid], frontmost: frontmostPid,
                engineActivated: { engineActivations.activated($0) }, posted: posted)
  }
}
