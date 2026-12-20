import CoreFoundation
import CoreGraphics
import Foundation
import ApplicationServices

// User intervention (the spec's Design, "User intervention"; R/F-helper-logic.md §9, R/sky-behaviour.md §18 and §23.4).
// The engine yields to the human: a listen-only event tap at the annotated session level on the vendor's five event
// types (left, right and other mouse down, scroll wheel, key down; the monitoring loop FUN_1000aec08, F §9.2) attributes
// each event to an app by the owner of the window under it (private field 51), else by the event's target pid, with no
// frontmost test (resolveTarget FUN_1000ae58c, F §9.3), and excludes the engine's own events by source pid (field 41
// against getpid(), FUN_1000aed38; the second sitting measured the engine's own pid-posted events reaching the tap, U6,
// so the exclusion is load-bearing). An event attributed to an app a connection drives renews that app's 5 s debounce
// and sets the connection's sticky re-query flag (registerUserInterruptedIntervention 0x1000a248c, F §9.1), which only a
// get_app_state completed after the debounce has expired clears (clearUserInterruptedInterventionAfterStateRequery
// 0x1000a2e5c; the critique of 2026-10-19, R/sky-behaviour.md §23.4).
//
// What cua does with it, two declared differences from the vendor (whose gate FUN_10014db0c waits out the debounce for
// up to 100 s and never stops an action in flight, F §9.5): every input request is refused at once while the debounce is
// live ("still interacting"), or while the re-query flag is set ("user changed"), before anything is posted; and an
// action in flight stops at the first attributed event, between two of its events, failing "user changed".
//
// #212: both keep the vendor's sentence, and the answer adds which of the two it was and what may have taken effect
// (`Interruption`, `InputEffect`): a refusal before the action took none of its input's steps; a stop part-way names the
// steps it had taken (a scroll, an activation, a focus write or click, the value write, the action's own input), none
// undone. A held activation ended by the request, as it began or unwound, is named too, since it may send the app a
// deactivation.
//
// The tap needs Input Monitoring (the owner's decision of 2026-10-20, U5: without the grant a tap is created but receives
// nothing). The engine never requests the grant: it reads the non-prompting preflight, and without it detection is off,
// which every input result reports (`intervention: "off"`). The callback reads exactly the event's type, source pid,
// target pid and window id (TapEventFields, pinned by a unit test), never a key code, characters or a location; the
// arrival time it stamps is the engine's clock. The tap starts when a connection first drives an app with the grant
// present, and is torn down once no connection drives any app (the last driving connection closed).

/// The vendor's debounce, 5 s (`userInteractionDebounceDuration`, built by ComputerUseAppInstanceManager's
/// once-initialiser FUN_1000a0904, F §9.1).
let interventionDebounceMs: Int64 = 5_000

/// The five event types the vendor's monitor taps (F §9.2): moves, drags, ups, key-up and flags-changed do not count.
let interventionEventMask = (1 << CGEventType.leftMouseDown.rawValue) | (1 << CGEventType.rightMouseDown.rawValue)
  | (1 << CGEventType.otherMouseDown.rawValue) | (1 << CGEventType.scrollWheel.rawValue) | (1 << CGEventType.keyDown.rawValue)

/// Everything the tap's callback may read of one event, and nothing else (a unit test pins this set): the type and the
/// three pids.
struct TapEventFields: Equatable {
  let type: CGEventType
  let sourcePID: pid_t  // field 41
  let targetPID: pid_t  // field 40
  let windowID: Int64   // field 51, private
}

/// Reads the fields the callback touches from an event. This is the only read path; nothing else touches an event's
/// content.
func tapFields(_ event: CGEvent) -> TapEventFields {
  TapEventFields(
    type: event.type,
    sourcePID: pid_t(truncatingIfNeeded: event.getIntegerValueField(eventField(41))),
    targetPID: pid_t(truncatingIfNeeded: event.getIntegerValueField(eventField(40))),
    windowID: event.getIntegerValueField(eventField(51)))
}

/// The driven process an event is attributed to, by the vendor's rule (F §9.3): none for the engine's own (source pid);
/// else the owner of the event's window when the window exists, else the target pid; and only a process some connection
/// drives. An event whose window belongs to an undriven app is not attributed, even when its target pid is driven.
func attributedPid(_ fields: TapEventFields, enginePID: pid_t, isDriven: (pid_t) -> Bool, windowOwner: (Int64) -> pid_t?) -> pid_t? {
  guard fields.sourcePID != enginePID else { return nil }
  let app = (fields.windowID != 0 ? windowOwner(fields.windowID) : nil) ?? fields.targetPID
  return app > 0 && isDriven(app) ? app : nil
}

/// The owner of a window by its id, read from the window list (owner pid only; no window name is read).
func windowOwnerPid(_ windowID: Int64) -> pid_t? {
  guard let id = CGWindowID(exactly: windowID),
        let list = CGWindowListCopyWindowInfo(.optionIncludingWindow, id) as? [[String: Any]],
        let entry = list.first(where: { ($0[kCGWindowNumber as String] as? NSNumber)?.uint32Value == id }),
        let owner = entry[kCGWindowOwnerPID as String] as? NSNumber else { return nil }
  return pid_t(owner.int32Value)
}

/// A process's last attributed event: the ledger's sequence number at it and its arrival (Unix ms, the engine's clock).
struct AttributedEvent: Equatable {
  let sequence: Int
  let at: Int64
}

/// Whether the debounce an event started is still live at `now` (the vendor's isDebouncing 0x1000a0cc8: a deadline
/// exists and lies ahead).
func isDebouncing(_ last: AttributedEvent?, now: Int64) -> Bool {
  guard let last else { return false }
  return now < last.at + interventionDebounceMs
}

/// What the intervention rule answers an input request: the debounce first, then the connection's re-query flag (the
/// vendor's gate order, F §9.5). `cleared` is the sequence the connection's flag was last cleared at (or it began driving
/// the app at): an attributed event after it sets the flag.
enum InterventionVerdict: Equatable {
  case proceed, stillInteracting, userChanged
}

func interventionVerdict(last: AttributedEvent?, cleared: Int, now: Int64) -> InterventionVerdict {
  guard let last else { return .proceed }
  if isDebouncing(last, now: now) { return .stillInteracting }
  return last.sequence > cleared ? .userChanged : .proceed
}

/// The vendor's two userIntervened sentences (F §9.5, −10016), `app` the request's own app string. The 5 is the vendor's
/// literal (0x10014e16c), not the time left.
/// Each carries its `Interruption`, which the input meta completes (`withMeta`).
func stillInteracting(_ app: String) -> EngineError {
  Interruption(phase: .beforeAction, sentence: "The user is still interacting with '\(app)'. Wait 5 seconds and retry.").error
}

func userChanged(_ app: String, phase: InterruptionPhase = .inFlight) -> EngineError {
  Interruption(phase: phase, sentence: "The user changed '\(app)'. Re-query the latest state with `get_app_state` before sending more actions.").error
}

/// Where the intervention stopped a request (#212): before its action, by the pre-action check, or between its steps.
enum InterruptionPhase: String {
  case beforeAction, inFlight
}

/// A step of a request that may have taken effect in an app before an intervention stopped it (#212), value-free. Not
/// every mutation a request can make is named (an observation's web enablement is not), so a stop part-way that names
/// none still says something may have taken effect. In the order a request reaches them, which the wire keeps.
enum InputEffect: String, CaseIterable {
  /// The element scrolled into view (`positionElement`).
  case scroll
  /// The app activated in the background by route 3's fake activation (a held or a per-action one).
  case activation
  /// An activation's own click: at the window's activation point, or the inert one just outside its frame (early, on a
  /// join or as a hold unwinds), read from what was posted (`ActivationPosts`).
  case activationClick
  /// Route 4's activation (#655, ForegroundAssist): the app brought to the front for its foreground click.
  case foregroundActivation
  /// The field's focus written: AXFocused, or a WebKit field's caret or press (#324).
  case focus
  /// focusFieldIfNeeded's fallback click on the field.
  case focusClick
  /// set_value's AXValue write.
  case value
  /// The action's own input: its events, or its accessibility action or write.
  case input
  /// An activation ended by the request, which may send the app a deactivation (none when another holder keeps it): a
  /// held one's (a menu span or a focus hold) by its release, or any one's deactivation posted on the request's thread
  /// (`ActivationPosts`), a per-action lease's as it unwinds included.
  case activationRelease

  /// Its phrase in the answer, after "What may have taken effect: ".
  var phrase: String {
    switch self {
    case .scroll: return "a scroll to bring the element into view"
    case .activation: return "the app's activation in the background"
    case .activationClick: return "an activation click, at the window's activation point or just outside the window"
    case .foregroundActivation: return "the app brought to the front for its foreground click"
    case .focus: return "moving focus to the field"
    case .focusClick: return "a click to focus the field"
    case .value: return "the value written to the field"
    case .input: return "the action's own input, in part or whole"
    case .activationRelease: return "the end of a held activation, which may have sent the app a deactivation"
    }
  }
}

/// A userIntervened answer's account of the request (#212): the vendor's sentence, the phase, and the effects the input
/// meta reached. The message is the sentence then one fixed clause: the requested input refused before its first step
/// (a refusal before the action, with no effect), else the phase and what may have taken effect, none undone. Not
/// "nothing was done": the request's prologue may have re-enabled a Chromium app's accessibility before the guard,
/// which is no step of the input. Value-free: the app string is the request's.
struct Interruption {
  let phase: InterruptionPhase
  let sentence: String
  var effects: [InputEffect] = []
  /// A sentence the answer ends with, kept through every restatement: a key input's cut-off notice (`keyInputError`).
  var notice: String? = nil

  var message: String { notice.map { "\(account) \($0)" } ?? account }

  /// The message without the notice.
  private var account: String {
    if phase == .beforeAction && effects.isEmpty { return "\(sentence) The requested input was refused before its first step." }
    let opening = phase == .beforeAction ? "The action was refused before its first step." : "The action was stopped part-way."
    let reached = effects.isEmpty ? "Any step it had begun may have taken effect." :
      "What may have taken effect: \(effects.map(\.phrase).joined(separator: "; "))."
    return "\(sentence) \(opening) \(reached) Nothing was undone."
  }

  var wire: [String: Any] { ["phase": phase.rawValue, "effects": effects.map(\.rawValue)] }

  /// The same account with `more` effects too, in `InputEffect`'s order, none repeated.
  func adding(_ more: [InputEffect]) -> Interruption {
    var next = self
    next.effects = InputEffect.allCases.filter { effects.contains($0) || more.contains($0) }
    return next
  }

  /// The error that answers it, the account kept for the meta (`EngineError.interruption`, `withMeta`).
  var error: EngineError {
    var error = EngineError(.userIntervened, message)
    error.interruption = self
    return error
  }

  /// `error` (this account's own) answered again with `effects` added, its other members kept and the account in its
  /// meta.
  func restating(_ error: EngineError, adding effects: [InputEffect]) -> EngineError {
    let account = adding(effects)
    var restated = EngineError(.userIntervened, account.message, extra: error.extra)
    restated.interruption = account
    var meta = restated.extra["meta"] as? [String: Any] ?? [:]
    meta["interruption"] = account.wire
    restated.extra["meta"] = meta
    return restated
  }
}

extension EngineError {
  /// A userIntervened answer with `effects` added to its account (a request's ended activation, Methods.swift); any
  /// other error as it is.
  func interrupted(adding effects: [InputEffect]) -> EngineError {
    interruption?.restating(self, adding: effects) ?? self
  }
}

/// The attributed events of driven processes, shared by the tap's thread and every connection's thread.
final class InterventionLedger: @unchecked Sendable {
  private let lock = NSLock()
  private var sequence = 0
  private var drivers: [pid_t: Set<Int>] = [:]
  private var last: [pid_t: AttributedEvent] = [:]

  /// Connection `connection` drives `pid` from now on; answers the sequence now, which a connection that has just begun
  /// driving the app takes as its cleared point (events before it are not its interventions).
  @discardableResult
  func drive(_ pid: pid_t, connection: Int) -> Int {
    lock.lock()
    defer { lock.unlock() }
    drivers[pid, default: []].insert(connection)
    return sequence
  }

  /// A break in coverage orders against every app's clear point, but is not evidence of an event on any app.
  func barrier() -> Int {
    lock.withLock { sequence += 1; return sequence }
  }

  func isDriven(_ pid: pid_t) -> Bool {
    lock.lock()
    defer { lock.unlock() }
    return drivers[pid] != nil
  }

  /// Told of every recorded event's process, outside the lock (the agent cursor's taken-over state; set once, before
  /// the tap starts).
  var onRecord: (@Sendable (pid_t) -> Void)? {
    get { lock.withLock { observer } }
    set { lock.withLock { observer = newValue } }
  }
  private var observer: (@Sendable (pid_t) -> Void)?

  /// Record only while some connection drives the app. Return the observer to call outside both locks.
  @discardableResult
  func record(_ pid: pid_t, at: Int64) -> (@Sendable (pid_t) -> Void)? {
    lock.withLock {
      guard drivers[pid] != nil else { return nil }
      sequence += 1
      last[pid] = AttributedEvent(sequence: sequence, at: at)
      return observer
    }
  }

  func lastEvent(_ pid: pid_t) -> AttributedEvent? { lastEvent(among: [pid]) }

  /// The latest event attributed to any of an app's processes (its own and a panel service's).
  func lastEvent(among pids: Set<pid_t>) -> AttributedEvent? {
    lock.lock()
    defer { lock.unlock() }
    return Self.latest(pids.compactMap { last[$0] })
  }

  func clearPoint(_ pid: pid_t, now: Int64) -> Int? { clearPoint(among: [pid], now: now) }

  /// The sequence a completed observation clears the flag to: now's, when the debounce of the app's processes has expired
  /// at `now`; nil (the flag stays) while it is live. Read under one lock, so no event slips between the test and the
  /// sequence.
  func clearPoint(among pids: Set<pid_t>, now: Int64) -> Int? {
    lock.lock()
    defer { lock.unlock() }
    return isDebouncing(Self.latest(pids.compactMap { last[$0] }), now: now) ? nil : sequence
  }

  private static func latest(_ events: [AttributedEvent]) -> AttributedEvent? { events.max { $0.sequence < $1.sequence } }

  /// Forgets a closed connection; a process no connection drives any longer loses its record. Answers whether any
  /// process is still driven.
  func release(connection: Int) -> Bool {
    lock.lock()
    defer { lock.unlock() }
    for (pid, connections) in drivers {
      let remaining = connections.subtracting([connection])
      if remaining.isEmpty {
        drivers[pid] = nil
        last[pid] = nil
      } else {
        drivers[pid] = remaining
      }
    }
    return !drivers.isEmpty
  }
}

/// One input request's intervention checks, the one place every input method calls: `checkBeforePosting` before anything
/// is posted (refusing while the debounce is live or the re-query flag is set), then `checkInFlight` between the events
/// of a sequence (stopping at the first event attributed since the check). The reading is taken once, when the guard is
/// made, so the input meta can carry it (`hidIdleMs`) on a refusal too. Detection off skips only the person check, never the native stop.
struct InterventionGuard {
  let detection: Bool
  /// What the rule answered when the guard was made.
  let verdict: InterventionVerdict
  /// The request's own app string, which the sentences name.
  let app: String
  /// The last attributed event's sequence at the check (0 when none).
  let start: Int
  /// The app's last attributed event now.
  let latest: () -> AttributedEvent?
  /// The app's last attributed event at the check, for `hidIdleMs`.
  let lastAtCheck: AttributedEvent?

  /// A gap invalidates even a guard that saw no attributed event. The point is frozen for this request.
  var covered: () -> Bool = { true }

  /// Detection off (no Input Monitoring grant): no person check.
  static func off(app: String) -> InterventionGuard {
    InterventionGuard(detection: false, verdict: .proceed, app: app, start: 0, latest: { nil }, lastAtCheck: nil)
  }

  /// The guard for a request at `now`, the connection's flag cleared at `cleared`.
  static func reading(app: String, cleared: Int, now: Int64, latest: @escaping () -> AttributedEvent?) -> InterventionGuard {
    let last = latest()
    return InterventionGuard(detection: true, verdict: interventionVerdict(last: last, cleared: cleared, now: now), app: app,
                             start: last?.sequence ?? 0, latest: latest, lastAtCheck: last)
  }

  /// The guard, refusing at once when its verdict does (the tests' shorthand for `reading` then `checkBeforePosting`).
  static func check(app: String, cleared: Int, now: Int64, latest: @escaping () -> AttributedEvent?) throws -> InterventionGuard {
    let guarding = reading(app: app, cleared: cleared, now: now, latest: latest)
    try guarding.checkBeforePosting()
    return guarding
  }

  /// The pre-action check: throws the vendor's sentence when the verdict refuses, before any step of the action.
  func checkBeforePosting() throws {
    try AppRequest.current?.validate()
    try checkCoverage(.beforeAction)
    try NativeStop.check()
    switch verdict {
    case .stillInteracting: throw stillInteracting(app)
    case .userChanged: throw userChanged(app, phase: .beforeAction)
    case .proceed: return
    }
  }

  /// Between two events of a sequence: an event attributed to the app since the check stops the action, part-way.
  func checkInFlight() throws {
    try AppRequest.current?.validate()
    try checkCoverage(.inFlight)
    try NativeStop.check()
    guard detection, (latest()?.sequence ?? 0) != start else { return }
    throw userChanged(app, phase: .inFlight)
  }

  private func checkCoverage(_ phase: InterruptionPhase) throws {
    guard !covered() else { return }
    throw Interruption(phase: phase, sentence: "Input monitoring was interrupted for '\(app)'. Re-query the latest state with `get_app_state` before sending more actions.").error
  }

  /// The milliseconds from the app's last attributed event to `receivedAt`; nil when none was attributed while the app
  /// was driven (or detection is off, where the caller keeps the machine-wide reading).
  func idleMilliseconds(at receivedAt: Int64) -> Int? {
    lastAtCheck.map { Int(max(0, receivedAt - $0.at)) }
  }
}

/// A tap and its owning loop. Checking the port alone misses a disabled tap; enabling is a request, not a result.
struct InterventionTap {
  var loop: CFRunLoop? = nil
  let valid: () -> Bool
  let enabled: () -> Bool
  let enable: () -> Void
  let stop: () -> Void

  var observing: Bool { valid() && enabled() }
}

/// The resident tap and the ledger it feeds; the engine's for the process's lifetime.
final class InterventionMonitor: @unchecked Sendable {
  let ledger = InterventionLedger()
  private let listenGranted: () -> Bool
  private let open: (InterventionMonitor) -> InterventionTap?
  private let lock = NSLock()
  private var tap: InterventionTap?
  /// Most recent discontinuity in the ledger's sequence space. Never cleared globally: each connection/app
  /// must advance its own clear point with an observation made entirely under the new coverage.
  private var barrier = 0

  init(listenGranted: @escaping () -> Bool = { CGPreflightListenEventAccess() },
       open: @escaping (InterventionMonitor) -> InterventionTap? = { $0.start() }) {
    self.listenGranted = listenGranted
    self.open = open
  }

  /// Only the documented no-grant mode returns nil. A broken tap with permission is a stop, not an opt-out.
  func drive(_ pid: pid_t, connection: Int) -> Int? {
    lock.lock()
    defer { lock.unlock() }
    guard listenGranted() else {
      tap?.stop()
      tap = nil
      return nil
    }
    if tap == nil || tap?.observing == false {
      recover()
      if tap == nil {
        tap = open(self)
        if tap?.observing == false { tap?.stop(); tap = nil }
      }
    }
    return ledger.drive(pid, connection: connection)
  }

  /// Also check between events: an invalidated port need never deliver a disable callback.
  func covers(_ point: Int) -> Bool {
    lock.withLock {
      if tap?.observing == false { recover() }
      return tap != nil && point >= barrier
    }
  }

  func clearPoint(among pids: Set<pid_t>, since start: Int?) -> Int? {
    lock.withLock {
      if tap?.observing == false { recover() }
      guard let start, tap != nil, start >= barrier else { return nil }
      return ledger.clearPoint(among: pids, now: unixMilliseconds())
    }
  }

  /// Under lock. Fence before enabling, including when the system has already enabled it again. If that fails,
  /// retire this loop; the next drive starts a replacement rather than blocking a callback on thread creation.
  private func recover() {
    barrier = ledger.barrier()
    guard let tap else { return }
    if tap.valid() && !tap.enabled() { tap.enable() }
    if !tap.observing { tap.stop(); self.tap = nil }
  }

  func interrupted(on loop: CFRunLoop?) {
    lock.withLock {
      guard let tap, tap.loop === loop else { return }  // a late callback from a retired loop
      recover()
    }
  }

  func release(connection: Int) {
    lock.withLock {
      guard !ledger.release(connection: connection) else { return }
      tap?.stop()
      tap = nil
    }
  }

  /// One tapped event: attributed and recorded, or dropped.
  func note(_ fields: TapEventFields, at arrival: Int64, on loop: CFRunLoop? = CFRunLoopGetCurrent(),
            windowOwner: (Int64) -> pid_t? = windowOwnerPid) {
    guard let pid = attributedPid(fields, enginePID: getpid(), isDriven: ledger.isDriven, windowOwner: windowOwner) else { return }
    // The lookup can outlive the tap. Check its original loop and publish in the same critical section
    // so a retired callback cannot overwrite a newer click (and its live debounce) on the replacement.
    let notify: (@Sendable (pid_t) -> Void)? = lock.withLock {
      guard let tap, tap.loop === loop else { return nil }
      return ledger.record(pid, at: arrival)
    }
    notify?(pid)
  }

  /// Starts the tap on a dedicated thread. A port without a run-loop source cannot observe anything.
  private func start() -> InterventionTap? {
    // The monitor outlives every tap (it is the engine's for the process's lifetime), so the callback's unretained
    // reference never dangles.
    nonisolated(unsafe) let pointer = Unmanaged.passUnretained(self).toOpaque()
    let box = Box<(port: CFMachPort, loop: CFRunLoop)>()
    let ready = DispatchSemaphore(value: 0)
    let thread = Thread {
      guard let port = CGEvent.tapCreate(tap: .cgAnnotatedSessionEventTap, place: .tailAppendEventTap, options: .listenOnly,
                                         eventsOfInterest: CGEventMask(interventionEventMask), callback: InterventionMonitor.callback,
                                         userInfo: pointer) else {
        ready.signal()
        return
      }
      guard let source = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, port, 0) else {
        CFMachPortInvalidate(port)
        ready.signal()
        return
      }
      CFRunLoopAddSource(CFRunLoopGetCurrent(), source, CFRunLoopMode.commonModes)
      CGEvent.tapEnable(tap: port, enable: true)
      box.value = (port, CFRunLoopGetCurrent())
      ready.signal()
      CFRunLoopRun()  // returns when stop() stops the loop
    }
    thread.name = "cua-engine intervention tap"
    thread.start()
    ready.wait()
    guard let (port, loop) = box.value else { return nil }
    return InterventionTap(loop: loop, valid: { CFMachPortIsValid(port) }, enabled: { CGEvent.tapIsEnabled(tap: port) },
                           enable: { CGEvent.tapEnable(tap: port, enable: true) }, stop: {
      CFMachPortInvalidate(port)
      CFRunLoopStop(loop)
    })
  }

  /// The callback: reads only the pinned fields and the clock; the event passes on untouched (listen-only).
  private static let callback: CGEventTapCallBack = { _, type, event, userInfo in
    guard let userInfo else { return Unmanaged.passUnretained(event) }
    let monitor = Unmanaged<InterventionMonitor>.fromOpaque(userInfo).takeUnretainedValue()
    if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
      monitor.interrupted(on: CFRunLoopGetCurrent())
    } else {
      monitor.note(tapFields(event), at: unixMilliseconds())
    }
    return Unmanaged.passUnretained(event)
  }
}

extension ConnectionState {
  /// This connection drives `app` (by its lineage key) from the ledger's sequence `now` on: its cleared point is set the
  /// first time. Answers the cleared point.
  func markDriven(_ key: String, now: Int) -> Int {
    if let cleared = interventionCleared[key] { return cleared }
    interventionCleared[key] = now
    return now
  }
}

extension Engine {
  /// The intervention guard of an input request on `app` (process `pid`), which also starts driving it: the caller puts
  /// its reading into the meta, calls `checkBeforePosting` before anything is posted and `checkInFlight` between the
  /// events of the sequence. `requestApp` is the request's own app string, which the sentences name (the bound path when
  /// the request named a pid). The reading covers every process the connection drives for the app: its own and those an
  /// observation of it met, so a click the user makes on a panel served by another process (an Open panel) counts.
  func interventionGuard(app: ResolvedApp, pid: pid_t, requestApp: String?, connection: ConnectionState) -> InterventionGuard {
    let name = String((requestApp ?? app.appPath).prefix(1024))
    guard let now = intervention.drive(pid, connection: connection.id) else { return .off(app: name) }
    let monitor = intervention
    // Keep the identity we marked driven: rebuilding app.key queries NSRunningApplication per typed unit (#731).
    let key = app.key
    let cleared = connection.markDriven(key, now: now)
    connection.driveProcesses(key, [pid])
    // Re-read the process set, so a target registered after the guard was made (`actionTargets`) counts in flight.
    var guarding = InterventionGuard.reading(app: name, cleared: cleared, now: unixMilliseconds()) {
      monitor.ledger.lastEvent(among: connection.interventionProcesses[key] ?? [pid])
    }
    guarding.covered = { monitor.covers(cleared) }
    return guarding
  }

  /// The process an action's events go to (the owner of its target element, the keyboard's focused process), driven for
  /// `app` from now on when detection is on: the user's own events on it then stop the action in flight and count against
  /// the next one.
  func actionTargets(_ owner: pid_t, element: AXUIElement? = nil, app: ResolvedApp, connection: ConnectionState) throws {
    // Reservation is independent of the Input Monitoring grant. Public AX pids
    // alone miss remote views (e.g. the shared Open/Save panel service).
    if let request = AppRequest.current {
      try request.include(owner)
      if let element { try request.include(element, expected: owner) }
    }
    guard let processes = connection.interventionProcesses[app.key] else { return }
    let targets = AppRequest.current.map { Set($0.processes.keys) } ?? [owner]
    let added = targets.subtracting(processes).filter { intervention.drive($0, connection: connection.id) != nil }
    connection.driveProcesses(app.key, added)
  }

  /// An observation of `app` begins: the connection drives it from now on (events during the observation count).
  @discardableResult
  func observationBegins(_ app: ResolvedApp, pid: pid_t, connection: ConnectionState) -> Int? {
    guard let now = intervention.drive(pid, connection: connection.id) else { return nil }
    _ = connection.markDriven(app.key, now: now)
    connection.driveProcesses(app.key, [pid])
    return now
  }

  /// The observation has read the app, meeting `owners` (the processes serving its elements: a panel's service among
  /// them): they are driven for the app from now on, and the re-query flag's clearing is taken now, when the tree the
  /// model will see was read, so an event after the read is not cleared by it. The clearing applies only once the
  /// observation answers (`observationAnswered`); one that fails after the read (its screenshot) leaves the flag set.
  func observationRead(_ app: ResolvedApp, since start: Int?, owners: Set<pid_t>, connection: ConnectionState) -> PendingClearing {
    guard let processes = connection.interventionProcesses[app.key] else { return PendingClearing(key: app.key, point: nil) }
    let driven = owners.subtracting(processes).filter { intervention.drive($0, connection: connection.id) != nil }
    let all = connection.driveProcesses(app.key, driven)
    // The flag clears only when the debounce has expired by now (the model's re-query while the user still works leaves
    // it set, so the next action is refused rather than posted into their work).
    return PendingClearing(key: app.key, point: intervention.clearPoint(among: all, since: start))
  }

  /// A successful screenshot still leaves encoding and the frame limit. Attach the point sampled at the read
  /// to this response only; a failure at any stage leaves the model without the state it must re-query.
  func observationAnswered(_ clearing: PendingClearing, connection: ConnectionState,
                           _ finish: () throws -> [String: Any]) rethrows -> PendingResponse {
    PendingResponse(result: try finish()) { [intervention] in
      guard let point = clearing.point, intervention.covers(point) else { return }
      connection.clearIntervention(clearing.key, point: point)
    }
  }

  /// A connection closed: its drives end, and the tap is torn down once no connection drives any app. Its after-action
  /// watch was adopted already, as it left the open connections (Server.swift `retire`, #237).
  func connectionClosed(_ connection: ConnectionState) {
    intervention.release(connection: connection.id)
  }
}

/// An observation's clearing of the re-query flag, taken when it read the app and applied when it answers.
struct PendingClearing {
  let key: String
  /// The ledger sequence to clear to; nil while the debounce is live (or the app is not driven), leaving the flag set.
  let point: Int?
}

extension ConnectionState {
  /// Adds `pids` to the processes driven for the app `key`; answers them all.
  @discardableResult
  func driveProcesses(_ key: String, _ pids: Set<pid_t>) -> Set<pid_t> {
    interventionProcesses[key, default: []].formUnion(pids)
    return interventionProcesses[key]!
  }

  /// A completed observation's clearing: to `point` when the debounce had expired (a nil point leaves the flag set), and
  /// only for an app this connection drives.
  func clearIntervention(_ key: String, point: Int?) {
    guard interventionCleared[key] != nil, let point else { return }
    interventionCleared[key] = point
  }
}
