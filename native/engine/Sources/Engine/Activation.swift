import AppKit
import ApplicationServices
import Foundation
import os

// Route 3, fake activation (the spec's Design, "Input" route 3; R/F-helper-logic.md §5.4–5.5, R/sky-behaviour.md §12):
// the app is made to believe it is active while the user's app stays frontmost. To the target pid: an AppKit-defined
// event of subtype 1 (application activated; flags 0xC0000, the window number) plus a left click at the window's
// AXActivationPoint with route 2's recipe, the click posted there only where a hit-test shows the point inert (the window or
// chrome that is no control) and inside the window's frame (cua's declared differences, U13 and the focus hold's review),
// else at an inert point outside the frame. Around it, when another app is frontmost: screen updates held with the
// private SLSDisableUpdate/SLSReenableUpdate, released when the guard ends or, by a timer, at `activationHoldCapMs`
// (for a shared-mode pointer whose activation clicked its in-window activation point, #321 and #324:
// `activationPointHoldCapMs` after the pointer's events, never past `activationPointHoldCeilingMs` from the hold's start),
// whichever is first, so a slow guard (a raise waiting out its AX timeout included) never freezes the display for long;
// the release itself runs on a serial queue of its own, off the request path (ScreenUpdateReleases), since it blocks
// while one of the engine's own windows animates (the agent cursor's panel, #235); and a 10 ms poll for up to 1 s that
// answers the target's window ordering above the user's focused window within its layer (`windowIsInFront`) with AXRaise on the user's window. The guard fails, and the action is
// refused as activationFailed with its own events never posted (never retried with ⌘), when the poll times out or the
// user's app loses frontmost: when the engine's own action brought the target to the front (the target's process, or
// the bound app's when the target is a panel served by another process) the user's app is made frontmost again first;
// when a third app did (most likely the user's own switch) the front is left alone; an app that takes the front again
// after that re-activation is answered by the after-action watch, run from the refusal (#671). After the action's events, the
// matching deactivation (subtype 2) unless the app has really become active.
//
// Per action for synthesized clicks, drags and paste (the second sitting's ruling); held across an interaction for
// element actions and key equivalents (FocusHold.swift) and for a recorded menu (MenuSpan.swift); every one taken
// through HeldActivations, so a process's activation is shared and withdrawn only by its last holder. Only the target's
// pid and window are posted to; the vendor's per-process taps and its SystemFocusStealPreventer, which tap the user's
// own app as well, are not built. The private calls are resolved with dlsym and skipped when absent. F does not give
// the poll's exit test; here it is the user's app frontmost and the target window not above the user's on three
// consecutive samples.
//
// A hold never ends with its arm set (the Decision Log's #187 inert-click entry, 2026-11-01, amended): where the click at
// the activation point is skipped, an inert click stamped with the window's number goes outside its frame
// (`activationClickPlan`), right after subtype 1 for a route with no left mouse down of its own (and for such a holder
// joining an unconsumed hold), else before subtype 2 when the route's own left mouse down never went; it replaced the
// paste slot's outside-frame lift and its engine.json switch. A route with its own left mouse down joining a hold of its
// connection whose arm was spent early re-arms it (`HeldActivations.acquire`, the Decision Log's "#261's hold join"),
// since #282 only into a view known to accept first mouse. #282's device mode (Routes.swift) decides, per connection,
// whether a left pointer defers the inert click (shared) or takes it early (dedicated), and whether one into a Chromium
// web area is refused before subtype 1 (`refusesPointerWithoutActivationPointClick`).

/// How long the screen-update hold may last: well under the guard's 1 s poll, and above the guards the sittings
/// measured (37–58 ms, a coordinate click into TextEdit 82), so a guard of the usual length holds as the vendor's does.
let activationHoldCapMs: Double = 100
/// #321 (the design session's ruling 90ec27dd): a shared-mode pointer action (a click of any button, a drag) whose
/// activation clicked its in-window activation point. Its own mouse down then makes the target's window order itself
/// above the person's (Safari 81 of 100 clicks, TextEdit as a target too; 4 to 160 ms after the activation's first
/// event, measured on the hosted runner), so its delivery guard reads the order on, every `deliveryGuardSampleMs`, for at
/// least `activationPointGuardMinimumMs` after the events and until the order reads back as it was, and its hold is
/// released then, or by the timer at this cap even when the order never reads back. A click without that activation
/// click (Chromium's point lies outside its window) keeps `activationHoldCapMs` and `deliveryGuardMinimumMs`. Any
/// raise of this cap goes back to the design session.
///
/// #324 (the design session's ruling 8c206e91): the cap counts from the pointer's events, not the hold's start, so a
/// slow activation (#321's residue: events 133 to 201 ms into the hold, 65 ms or less of hold after them) still holds
/// 200 ms past its events; and the hold never outlasts `activationPointHoldCeilingMs` from its start, whichever comes
/// first. The worst freeze is the ceiling, on the about 2% of clicks whose activation is slow. Any raise of the ceiling
/// goes back to the design session.
let activationPointHoldCapMs: Double = 200
let activationPointHoldCeilingMs: Double = 300
let activationPointGuardMinimumMs: Double = 150
/// #324's hosted A/B (runs 42480471918, 42480982911): a release by the hold's timer came late, the real freeze a
/// median 68 ms past the 300 ms ceiling (349 to 377 ms frozen) and 26 ms past main's 200 ms cap (up to 79), while a
/// release at the guard's own end came on time (a median 0.1 ms), so the lateness is the timer's, most likely the
/// dispatch timer's coalescing in a background process with no UI. `holdTimerStrict`: the hold's timers are a strict
/// dispatch source with no leeway on a queue of their own (`scheduleHoldTimer`); off, the global queue's `asyncAfter`
/// as before. Re-measured (run 42487558851, ruling 5e4f745d): the ceiling's real freeze to the SLSReenableUpdate call
/// 300.7 / 302.8 / 303.6 ms (p50 / p95 / max) against 368.5 / 375.6 / 378.2 without it, main's 100 ms cap 100.8 /
/// 103.2 / 103.2 against 124.3 / 149.9 / 158.1. A latency-critical ProcessInfo activity for the hold's lifetime made no
/// difference, alone or with it, and was removed.
let holdTimerStrict = true
/// The strict timer's dispatch flags and leeway (`scheduleHoldTimer`).
var holdTimerFlags: DispatchSource.TimerFlags { .strict }
let holdTimerLeewayNs = 0

/// The queue the hold's strict timers fire on: its own, so no other work starves them; the release they run only
/// enqueues the re-enable (ScreenUpdateReleases).
private let holdTimerQueue = DispatchQueue(label: "cua.engine.hold-timer", qos: .userInteractive)

/// Runs `work` once, `ms` milliseconds from now: under `holdTimerStrict` by a one-shot dispatch source timer
/// (`holdTimerFlags`, `holdTimerLeewayNs`) on `holdTimerQueue`, cancelled as it fires; else as before.
func scheduleHoldTimer(_ ms: Double, _ work: @escaping @Sendable () -> Void) {
  let deadline = DispatchTime.now() + .microseconds(Int(max(0, ms) * 1000))
  guard holdTimerStrict else {
    DispatchQueue.global(qos: .userInteractive).asyncAfter(deadline: deadline, execute: work)
    return
  }
  let timer = DispatchSource.makeTimerSource(flags: holdTimerFlags, queue: holdTimerQueue)
  timer.schedule(deadline: deadline, repeating: .never, leeway: .nanoseconds(holdTimerLeewayNs))
  timer.setEventHandler {
    timer.cancel()  // a one-shot: the cancel also lets the source and this handler go
    work()
  }
  timer.resume()
}

/// How long a delivery guard waits, in real time, for its hold's SLSReenableUpdate to be called on
/// ScreenUpdateReleases' queue (`frozenMs`, #324) before it answers without it.
let screenReenableStampWaitMs: Double = 100
/// The guard's poll: every 10 ms for up to 1 s (F §5.5).
let activationGuardTimeoutMs: Double = 1_000
let activationGuardSampleMs: Double = 10
/// The consecutive stable samples the activation's guard ends on: three, or one when a delivery guard follows the
/// action's events inside the same hold and checks both again (#200).
let activationGuardStableSamples = 3
let activationGuardStableSamplesBeforeDelivery = 1
/// The delivery guard's (#200): the stable samples it ends on, and the least time it waits after the events before it
/// may end, so an app slow to handle the click still raises while the guard watches (60: the first live samples saw
/// TextEdit raise 21 and 38 ms after the click, 2026-11-01).
let deliveryGuardStableSamples = 3
let deliveryGuardMinimumMs: Double = 60
/// The delivery guard's poll inside the hold (a short sleep: the reads themselves take most of a sample under load), and
/// how long after the events a raise is still repaired once the hold is released, by the guard itself past the cap and
/// by the after-action watch on every action (#200's first live samples: the app raised 38 ms after the click, past a
/// hold that began 42 ms before it, and 21 ms after a guard that had settled at 14 ms).
let deliveryGuardSampleMs: Double = 2
let deliveryRepairWindowMs: Double = 1_000
/// The window follow's Accessibility reads on the person's app (#701, `GuardedWindow`) are bounded (the high review of
/// 7f53f16f7): they run on the click's path and under the after-action watch's lock, and a busy or hung app would hold
/// each for its own 1 s messaging timeout. A repair's reads before its raise share this budget, and its reads after the
/// raise another as long; each read is given what is left as its timeout, and none is sent once it is spent. A read cut
/// off raises nothing that sample (never the window kept: their app may be busy opening the window of their Return,
/// which that one must not be raised over), and the next sample reads again. Measured on the hosted runners with a 250 ms
/// budget (run 49794917230, 949 follows): an app answers a repair's reads before its raise in 0.8 to 0.9 ms at the
/// median (TextEdit while the person types: 1.7 ms at the 90th percentile, 38 ms at most); an app handling the person's
/// Return (opening a window) in up to 54.5 ms, and its windows after a raise in up to 45 ms. A 50 ms budget would have
/// cut a follow in 5 of those 18 Return rows (run 49581434939's, whose repairs then raised the window kept, left the old
/// window over the new one in 4 of 17). This is about twice the slowest. Under it (run 49811143211, 626 follows) the
/// slowest reads before a raise took 83 ms (a Return row whose front read was repeated), and one windows read after a
/// raise, of TextEdit with no window opening, was cut at 100 ms.
let windowFollowBudgetMs: Double = 100
/// How many times a follow reads their app's front window before its raise, until their app's windows read just after
/// it are those read just before it (`GuardedWindow.targetAbove`); past it, nothing is raised that sample.
let windowFollowFrontReads = 3
/// The least of that budget a read is sent with: below it nothing is sent (a messaging timeout of 0 would set the
/// system's default instead).
let windowFollowReadFloorMs: Double = 1
/// The input types that count as the person's hands on the machine, for every watch that stands down once the person
/// acts (`PersonInput.acted`: #683's menu press watch first, and since #695 #458/#463's pop-up signals; route 3's guards
/// and watches read those that can make a switch, `personSwitchTypes`, since #701): every type a person's devices produce. A key or mouse button going down or up, a modifier
/// changing (a Command released ends a Command-Tab), a scroll wheel, a mouse move or drag (a move away and back leaves
/// the cursor where it was), a media or power key (system-defined, 14), a tablet's point and proximity (23, 24), and the
/// trackpad's gestures and Mission Control's swipes (AppKit's rotate 18, begin and end gesture 19 and 20, gesture 29,
/// magnify and the Dock's control 30, swipe 31). The cursor's position is read as well (`personMoveTolerance`), for a
/// move whose event the HID state did not record. Never the HID state's any-type reading (`~0`): the system posts a null event
/// (type 0) to the HID system state as the engine's own requests begin (#695: route 3's clicks in either mode, keyed
/// type_text, press_key and route 4's click, run 49299478551), which that reading counts, and the reading of any type
/// from 32 up is the any-type one again: the "type 32" that fired on an untouched runner as Finder took the front (run
/// 48546435397, #683) was it, and so was the bare event that ended a watch there (run 48521873306). None of these types
/// moved on any of the engine's own actions in #695's diagnosis.
let personInputTypes: [CGEventType] = [.keyDown, .keyUp, .flagsChanged, .leftMouseDown, .leftMouseUp, .rightMouseDown, .rightMouseUp,
                                       .otherMouseDown, .otherMouseUp, .scrollWheel, .mouseMoved, .leftMouseDragged,
                                       .rightMouseDragged, .otherMouseDragged, .tabletPointer, .tabletProximity]
  + [14, 18, 19, 20, 29, 30, 31].compactMap { CGEventType(rawValue: $0) }
/// The seconds since the latest of `personInputTypes`, each read by `read` (the HID system state's, in the engine).
func secondsSinceLatestPersonInput(_ read: (CGEventType) -> Double) -> Double {
  personInputTypes.map(read).min() ?? .infinity
}
/// The person's input that can make a switch of theirs, and so stops every repair and re-activation route 3's guards and
/// watches make (#701, the coordinator's ruling 1696): a mouse button going down or up, a drag, a modifier changing
/// (⌘-Tab, ⌘`, ⌘-Space, fn), a tablet's point and proximity, a system-defined key (14: Mission Control, Launchpad, the
/// media and function row), the trackpad's gestures and Mission Control's swipes. Never a key down or up, a move or a
/// scroll: none of them switches an app or reorders a window, so the target's steal or raise is still put back while
/// the person types, moves the pointer or scrolls, and a self-activating app does not keep the front and their keys.
let personSwitchTypes: [CGEventType] = personInputTypes.filter { ![.keyDown, .keyUp, .mouseMoved, .scrollWheel].contains($0) }
/// The seconds since the latest of `personSwitchTypes`, each read by `read`.
func secondsSinceLatestPersonSwitchInput(_ read: (CGEventType) -> Double) -> Double {
  personSwitchTypes.map(read).min() ?? .infinity
}
/// How far the cursor must be from where it was when a watch began for the watch to count the person's move as theirs
/// (points): a real move goes further, an event that moves nothing does not.
let personMoveTolerance: CGFloat = 4

/// What a watch found the person did since it began (`PersonInput.acted`): an input of `personInputTypes`, or a move of
/// the cursor.
enum PersonAct: Equatable { case input, moved }

/// The person's input since a moment, as every watch that stands down for it reads it (#695, after #683's menu press
/// watch): their hands on the machine since `at` (`ActivationSystem.secondsSincePersonInput`, on the system's clock), or
/// the cursor found more than `personMoveTolerance` from `cursor`, where it was at `at` (nil: it could not be read, and no
/// move is counted). The person's own input during a watch always ends it, and a switch the person made is never undone.
struct PersonInput: Equatable {
  let at: Double
  let cursor: CGPoint?

  /// From now on `system`'s clock, the cursor read now.
  init(_ system: ActivationSystem) { self.init(at: system.now(), cursor: system.cursorLocation()) }
  init(at: Double, cursor: CGPoint?) {
    self.at = at
    self.cursor = cursor
  }

  /// What the person did since `at`, nil when nothing: `secondsSinceInput` (`secondsSincePersonInput`'s reading, at `now`)
  /// names an input after `at` (or at it, when `inclusive`), else the cursor (`cursorNow`, read only then) has moved.
  func acted(secondsSinceInput: Double, now: Double, inclusive: Bool = false, cursorNow: () -> CGPoint?) -> PersonAct? {
    let since = now - at, input = secondsSinceInput * 1000
    if inclusive ? input <= since : input < since { return .input }
    guard let cursor, let moved = cursorNow() else { return nil }
    return hypot(moved.x - cursor.x, moved.y - cursor.y) > personMoveTolerance ? .moved : nil
  }

  /// `acted` on `system`'s readings.
  func acted(_ system: ActivationSystem) -> PersonAct? {
    acted(secondsSinceInput: system.secondsSincePersonInput(), now: system.now(), cursorNow: system.cursorLocation)
  }

  /// Whether the person gave input that can make a switch since `at` (`personSwitchTypes`, on `system`'s reading): the one
  /// rule of every repair and re-activation route 3's guards and watches make (#701, ruling 1696), so a switch the person
  /// made is never undone, and their typing, moves and scrolls never leave a steal or a raise in place. The cursor is not
  /// read: a move makes no switch. #683's menu press watch and the pop-up's signals read `acted`, any input at all.
  func stops(_ system: ActivationSystem) -> Bool {
    acted(secondsSinceInput: system.secondsSincePersonSwitchInput(), now: system.now(), cursorNow: { nil }) != nil
  }

  /// Whether the person pressed a key since `at` (#701): what alone, among input that stops no repair, may open a window
  /// of their own app (their Return), so what a guard reads before following their app's front window (`GuardedWindow`).
  func typed(_ system: ActivationSystem) -> Bool {
    acted(secondsSinceInput: system.secondsSinceKeyPress(), now: system.now(), cursorNow: { nil }) != nil
  }
}

/// A menu press's watch runs longer (#683): Finder's New Finder Window took the front 345 to 872 ms after the press on
/// GitHub's hosted runners, and a slower app or machine shows its window later still; the watch costs the press
/// nothing, and the person's own input ends it.
let menuPressRepairWindowMs: Double = 3_000

/// SkyLight's update hold (F §11, salts 16 and 17) and the connection it takes.
private enum SkyLight {
  typealias ConnectionID = @convention(c) () -> Int32
  typealias Update = @convention(c) (Int32) -> Int32
  static let mainConnectionID: ConnectionID? = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "SLSMainConnectionID").map { unsafeBitCast($0, to: ConnectionID.self) }
  static let disableUpdate: Update? = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "SLSDisableUpdate").map { unsafeBitCast($0, to: Update.self) }
  static let reenableUpdate: Update? = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "SLSReenableUpdate").map { unsafeBitCast($0, to: Update.self) }

  /// Holds screen updates on the main connection and answers the release (nothing to release when the calls are absent).
  /// `stamp` (#324) is armed once the update is disabled, and stamped just before SLSReenableUpdate is called.
  static func hold(stamping stamp: ReenableStamp) -> () -> Void {
    guard let connection = mainConnectionID?(), let disableUpdate, let reenableUpdate else { return {} }
    _ = disableUpdate(connection)
    stamp.arm()
    return {
      stamp.stamp(monotonicMilliseconds())
      _ = reenableUpdate(connection)
    }
  }
}

/// The process holding key focus, by the private CPSGetKeyFocusProcess and the Process Manager's GetProcessPID (both
/// by dlsym; nil when either is absent or fails). CPSGetKeyFocusProcess takes a second, out Boolean (F §11's
/// `getKeyFocusProcess(_:flag:)`): called with one argument it answers 1003 while the process has no window-server
/// connection and faults once it has one, which the engine always does.
private enum KeyFocus {
  typealias GetKeyFocusProcess = @convention(c) (UnsafeMutablePointer<ProcessSerialNumber>, UnsafeMutablePointer<DarwinBoolean>) -> Int32
  typealias GetProcessPID = @convention(c) (UnsafePointer<ProcessSerialNumber>, UnsafeMutablePointer<pid_t>) -> Int32
  static let getKeyFocusProcess: GetKeyFocusProcess? = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "CPSGetKeyFocusProcess").map { unsafeBitCast($0, to: GetKeyFocusProcess.self) }
  static let getProcessPID: GetProcessPID? = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "GetProcessPID").map { unsafeBitCast($0, to: GetProcessPID.self) }

  static func pid() -> pid_t? {
    guard let getKeyFocusProcess, let getProcessPID else { return nil }
    var process = ProcessSerialNumber()
    var flag = DarwinBoolean(false)
    guard getKeyFocusProcess(&process, &flag) == 0 else { return nil }
    var pid: pid_t = 0
    return getProcessPID(&process, &pid) == 0 && pid > 0 ? pid : nil
  }
}

func frontmostPid() -> pid_t? { NSWorkspace.shared.frontmostApplication?.processIdentifier }

/// What route 3 reads and does outside its own state (the posting, the frontmost app, key focus, the screen-update hold,
/// the user's re-activation, the user's window and the window order, the activation point and the clock) as replaceable
/// calls, the real ones by default: a unit test runs the activation's sequencing through stubs, so nothing is posted,
/// activated, raised or held.
struct ActivationSystem {
  var post: (CGEvent, pid_t) -> Void = gatedPost
  var frontmost: () -> pid_t? = frontmostPid
  var keyFocus: () -> pid_t? = { KeyFocus.pid() }
  /// Answers the release, which returns at once: the re-enable runs on ScreenUpdateReleases' queue, and stamps its
  /// `ReenableStamp` as it is called (#324).
  var holdScreenUpdates: (ReenableStamp) -> () -> Void = { stamp in
    DesktopGate.allows("SLSDisableUpdate") ? ScreenUpdateReleases.shared.hold { SkyLight.hold(stamping: stamp) } : {}
  }
  var reactivate: (pid_t) -> Bool = { DesktopGate.allows("NSRunningApplication.activate") && (NSRunningApplication(processIdentifier: $0)?.activate(options: []) ?? false) }
  /// The user's focused window and its window number, the one the target's window must stay behind (its frame read only
  /// when the SPI gives no number).
  var userWindow: (pid_t) -> (element: AXUIElement, id: CGWindowID)? = { user in
    guard let window = elementAttribute(prepare(AXUIElementCreateApplication(user)), kAXFocusedWindowAttribute),
          let id = windowNumber(of: window, pid: user, readFrame: { frame(of: window) }) else { return nil }
    return (window, id)
  }
  /// The user's front window by its number alone, from the window list (no Accessibility call on the user's app): the
  /// menu's held activation, whose restore is by activation only.
  var userWindowNumber: (pid_t) -> CGWindowID? = frontWindowNumber
  /// #701's window follow (`GuardedWindow`), each read bounded by what the second argument answers of its repair's
  /// budget (ms, `windowFollowBudgetMs`; `boundedRead`): the user's focused window as `userWindow` reads it; their app's
  /// windows, front to back (nil when unread); and a window's number when it is one the person works in (a standard
  /// window or a dialog), by the SPI alone (nil for a panel, a pop-up or a window it cannot number).
  var followedWindow: (pid_t, () -> Double) -> (element: AXUIElement, id: CGWindowID)? = { user, left in
    guard let window = boundedRead(AXUIElementCreateApplication(user), left, { elementAttribute($0, kAXFocusedWindowAttribute) }),
          let id = boundedRead(window, left, { windowNumber(of: $0, pid: user, readFrame: { frame(of: window, within: left) }) })
    else { return nil }
    return (window, id)
  }
  var userWindows: (pid_t, () -> Double) -> [AXUIElement]? = { user, left in
    boundedRead(AXUIElementCreateApplication(user), left) { application in
      let (value, error) = copyAttribute(application, kAXWindowsAttribute)
      return error == .success ? elementList(value).map(prepare) : nil
    }
  }
  var workingWindowNumber: (AXUIElement, () -> Double) -> CGWindowID? = { window, left in
    guard let subrole = boundedRead(window, left, { stringAttribute($0, kAXSubroleAttribute) }),
          subrole == kAXStandardWindowSubrole || subrole == kAXDialogSubrole else { return nil }
    return boundedRead(window, left, axWindowNumber)
  }
  /// Whether the target's window is in front of the user's within its layer; the third argument is the target window's
  /// layer as read before the activation (`windowLayer`), nil when it was not read (`windowIsInFront`, #654).
  var isInFront: (CGWindowID, CGWindowID, Int?) -> Bool = { windowIsInFront($0, of: $1, layerBefore: $2) }
  /// A window's layer on the on-screen window list; nil when it is not listed.
  var windowLayer: (CGWindowID) -> Int? = onScreenWindowLayer
  var raise: (AXUIElement) -> Void = { _ = systemPerform($0, kAXRaiseAction) }
  var activationPoint: (AXUIElement) -> CGPoint? = { point(attribute($0, "AXActivationPoint")) }
  /// The window's frame and number as an activation reads them (the paste's; the unit tests place a window of their own).
  var windowPlacement: (AXUIElement, pid_t) -> (frame: CGRect?, id: CGWindowID?) = { window, pid in
    let windowFrame = frame(of: window)
    return (windowFrame, windowNumber(of: window, pid: pid, frame: windowFrame))
  }
  /// What the process answers at a global point (the activation click's hit-test), read from its application element.
  var hitAt: (pid_t, CGPoint) -> ActivationHit? = { pid, point in
    hitTest(application: pid, at: point).map { ActivationHit(role: attribute($0, kAXRoleAttribute) as? String, actions: establishedActionNames(of: $0)) }
  }
  var now: () -> Double = monotonicMilliseconds
  /// The events of an activation's own click at a target (empty when AppKit made none, `clickEvents`).
  var activationClickEvents: (ClickTarget) -> [CGEvent] = { clickEvents($0, button: .left, count: 1, flags: []) }
  var sleep: (Double) -> Void = { usleep(UInt32(max(0, $0) * 1000)) }
  /// Seconds since the last key down or mouse button down machine-wide on the HID system state (no Input Monitoring
  /// needed; moves and scrolls do not count): route 4's idle check (#655, ForegroundAssist).
  var secondsSincePress: () -> Double = {
    [CGEventType.keyDown, .leftMouseDown, .rightMouseDown, .otherMouseDown]
      .map { CGEventSource.secondsSinceLastEventType(.hidSystemState, eventType: $0) }.min() ?? .infinity
  }
  /// The same reading split in two, for route 4's reading after its restore (#654): seconds since the last key down, and
  /// since the last mouse button down, machine-wide on the HID system state.
  var secondsSinceKeyPress: () -> Double = { CGEventSource.secondsSinceLastEventType(.hidSystemState, eventType: .keyDown) }
  /// Seconds since the person's last input of a type their devices produce, machine-wide on the HID system state
  /// (`personInputTypes`): what every watch that stands down for the person reads, with the cursor (`PersonInput`).
  var secondsSincePersonInput: () -> Double = {
    secondsSinceLatestPersonInput { CGEventSource.secondsSinceLastEventType(.hidSystemState, eventType: $0) }
  }
  /// The same for the input that can make a switch (`personSwitchTypes`): what route 3's guards and watches read before
  /// every repair and re-activation (`PersonInput.stops`, #701).
  var secondsSincePersonSwitchInput: () -> Double = {
    secondsSinceLatestPersonSwitchInput { CGEventSource.secondsSinceLastEventType(.hidSystemState, eventType: $0) }
  }
  /// Where the cursor is now (global, top-left origin); nil when no event can be made: every watch compares it with the
  /// cursor as it began (`PersonInput`, `personMoveTolerance`).
  var cursorLocation: () -> CGPoint? = { CGEvent(source: nil)?.location }
  var secondsSinceButtonPress: () -> Double = {
    [CGEventType.leftMouseDown, .rightMouseDown, .otherMouseDown]
      .map { CGEventSource.secondsSinceLastEventType(.hidSystemState, eventType: $0) }.min() ?? .infinity
  }
  /// Runs `work` after the given milliseconds on another thread: the after-action watch's samples, whose window-order
  /// reads and repairs (an AXRaise) may block up to the AX timeout, so never on the hold's release queue.
  var schedule: (Double, @escaping @Sendable () -> Void) -> Void = { ms, work in
    DispatchQueue.global(qos: .userInteractive).asyncAfter(deadline: .now() + .microseconds(Int(max(0, ms) * 1000)), execute: work)
  }
  /// Runs a hold's release after the given milliseconds (the cap's and the ceiling's timers, kept while the guard is
  /// blocked; #324): `scheduleHoldTimer`, strict under `holdTimerStrict`, on a queue that runs nothing but releases,
  /// each of which only enqueues the re-enable. Nothing else may use it: a blocking block there would hold every
  /// release behind it (the review of e2e452c9..5dc2e65b, one P1).
  var scheduleHoldRelease: (Double, @escaping @Sendable () -> Void) -> Void = scheduleHoldTimer
  /// The wall clock the delivery record's Unix times are read on (Unix ms).
  var unixNow: () -> Int64 = unixMilliseconds
  /// Waits up to the given milliseconds of real time for a hold's re-enable stamp (#324, `ReenableStamp.wait`).
  var awaitReenable: (ReenableStamp, Double) -> Double? = { stamp, ms in stamp.wait(upToMs: ms) }

  func believesItHasFocus(_ pid: pid_t) -> Bool { frontmost() == pid || keyFocus() == pid }
}

/// The on-screen order of two windows within a layer: true when `window` is listed in front of `other` (CGWindowList
/// lists front to back, higher layers first) and its layer is not above `other`'s. A window in a higher layer than the
/// user's (a floating or utility panel, an always-on-top window) is above it by its level, not by anything route 3 did,
/// and is never undone (#654: the guard timed out on every click into one). `layerBefore`, the window's layer read before
/// the activation, keeps a window the activation moved up a layer counted as raised: the lower of the two layers is
/// compared. With no such reading (the window was not listed before the activation, or nothing read it) the order alone
/// decides, as before #654: a missing baseline is no proof that the window was already above by its level. True too when
/// `other` is not listed, as before.
func windowIsInFront(_ window: CGWindowID, of other: CGWindowID, layerBefore: Int? = nil) -> Bool {
  guard let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else { return false }
  return windowIsInFront(window, of: other, layerBefore: layerBefore, in: list)
}

/// `windowIsInFront` over a window list as CGWindowListCopyWindowInfo answers it.
func windowIsInFront(_ window: CGWindowID, of other: CGWindowID, layerBefore: Int?, in list: [[String: Any]]) -> Bool {
  var windowLayer: Int?
  for info in list {
    guard let number = (info[kCGWindowNumber as String] as? Int).map({ CGWindowID($0) }) else { continue }
    let layer = info[kCGWindowLayer as String] as? Int ?? 0
    if number == window {
      guard let layerBefore else { return true }  // no baseline: the order alone
      windowLayer = min(layer, layerBefore)
    }
    if number == other { return windowLayer.map { $0 <= layer } ?? false }
  }
  return windowLayer != nil
}

/// A window's layer on the on-screen window list; nil when it is not listed.
func onScreenWindowLayer(_ window: CGWindowID) -> Int? {
  guard let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else { return nil }
  return list.first { (($0[kCGWindowNumber as String] as? Int).map { CGWindowID($0) }) == window }.map { $0[kCGWindowLayer as String] as? Int ?? 0 }
}

/// The frontmost on-screen window of `pid` in the ordinary layer (CGWindowList lists front to back); nil when it has none.
func frontWindowNumber(of pid: pid_t) -> CGWindowID? {
  guard let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else { return nil }
  for info in list where (info[kCGWindowOwnerPID as String] as? Int).map(pid_t.init) == pid && (info[kCGWindowLayer as String] as? Int) == 0 {
    if let number = info[kCGWindowNumber as String] as? Int { return CGWindowID(number) }
  }
  return nil
}

/// Thrown, with nothing posted, for a pointer holder its hold refuses (#282, `PointerHold.refusedWithoutActivationPointClick`):
/// the activation it would meet clicks no activation point; and by the delivery guard for a shared pointer with no
/// activation standing while another app is in front (#538, `keyFocusOnly`, the readings it refused on). Never reaches
/// the wire: its caller answers the refusal, or takes the element route instead (`deliverPointer`).
struct PointerRefused: Error {
  var keyFocusOnly: PointerRefusalRecord? = nil
}

/// #538 (ruling 1173): a shared pointer refused, nothing posted, because no activation stands for it (the app believed it
/// had focus when the activation was decided: key focus without the front, or the front since lost) while another app is
/// in front, where its own mouse down could raise the target's window over the person's with nothing to put it back. The
/// readings are the ones it refused on, read just before the events would have gone: the frontmost app and the process
/// holding window-server key focus. The meta's `pointerRefusal`.
struct PointerRefusalRecord: Equatable {
  let frontmostPid: pid_t
  let keyFocusPid: pid_t?
  /// Key focus is the target's serving process or the app: the state S, as against a front lost since the decision.
  let keyFocusIsTarget: Bool

  var wire: [String: Any] {
    ["reason": "keyFocusOnly", "frontmostPid": Int(frontmostPid), "keyFocusPid": keyFocusPid.map { Int($0) } ?? NSNull(),
     "keyFocusIsTarget": keyFocusIsTarget]
  }
}

/// #538's refusal (`PointerRefusalRecord`): the front as read (key focus named only while the target holds it), that
/// nothing was sent, and what reaches the app without a pointer. Never a retry: a pointer joining a still-held
/// never-activated entry would meet the same refusal however often it observed and clicked again (ruling 1174). Never a
/// remedy that has the model raise the app (the design session's ruling 80a11b9a).
func keyFocusOnlyRefused(_ app: String, noun: String, _ record: PointerRefusalRecord) -> EngineError {
  EngineError(name: "backgroundClickRefused",
    "Another app is in front of \(app)\(record.keyFocusIsTarget ? " while \(app) holds keyboard focus" : ""), so nothing was sent: a \(noun) sent now could bring \(app)'s window over the person's. Act on \(app) through its elements' own actions (performSecondaryAction, setValue) or keys (typeText, pressKey), or ask the person to bring \(app) to the front.")
}

/// Route 3's refusal (Interfaces, input errors): the action's own events were never posted.
func activationFailed(_ detail: String) -> EngineError {
  EngineError(name: "activationFailed", "The action was not performed: \(detail), so the app could not be prepared for input in the background. Nothing was clicked or typed; try again.")
}

/// Route 3's screen-update releases, run off the request path (#235's spec, Decision Log 2026-10-31). SLSReenableUpdate
/// waits on a semaphore for the window server's next frame while the engine's own connection has an on-screen,
/// animating window (the agent cursor's panel): about 5 ms a release, measured, against 0.2 ms with none. So the hold is
/// taken on the request's thread as before, and its release only enqueues the re-enable on one serial queue; the
/// display unfreezes when it did, the request no longer waits for the frame. A screen capture drains the queue first
/// (`drain`), so it never captures a display still held by an action that has returned. A later hold is not ordered
/// after the pending releases: SkyLight counts the holds per connection (SLSDisableUpdate adds an entry to the update
/// manager's outstanding-disable map and tells the window server only on the first; SLSReenableUpdate removes one and
/// `CGSUpdateManager::enable_updates_common` re-enables only when none is left; read from the disassembly on macOS
/// 26.6.2, the task report of 2026-10-31), so a hold taken before an earlier release has run stays held until its own.
final class ScreenUpdateReleases: @unchecked Sendable {
  static let shared = ScreenUpdateReleases(label: "cua.engine.screen-update-release")

  private let queue: DispatchQueue

  init(label: String) {
    queue = DispatchQueue(label: label, qos: .userInteractive)
  }

  /// Takes the hold now (`raw`, on the caller's thread) and answers its release, which enqueues the raw release and
  /// returns. Signposted: the hold from its disable to its re-enable, and the re-enable alone.
  func hold(_ raw: () -> () -> Void) -> () -> Void {
    let held = timingSignposts.isEnabled ? timingSignposts.beginInterval("route3.hold", id: timingSignposts.makeSignpostID()) : nil
    let release = raw()
    let releases = NativeStop.current?.cleanup.screenReleases
    releases?.enter()
    let queue = queue
    return {
      queue.async {
        signposted("route3.release") { release() }
        releases?.leave()
        if let held { timingSignposts.endInterval("route3.hold", held) }
      }
    }
  }

  /// Waits until every release asked for so far has run (a capture's first step).
  func drain() { queue.sync {} }
}

/// When a screen-update hold's SLSReenableUpdate was really called (#324), on the monotonic clock: the cap's timer and
/// the release's queue both run late (the spike measured the display frozen a median 12 to 26 ms past `screenHoldMs`,
/// up to about 100 ms), so the release stamps it itself, just before the call. Armed only once a hold was really taken
/// (SLSDisableUpdate called): an unarmed stamp is never waited for.
final class ReenableStamp: @unchecked Sendable {
  private let condition = NSCondition()
  private var armed = false
  private var at: Double?

  func arm() { condition.withLock { armed = true } }

  func stamp(_ time: Double) {
    condition.withLock {
      if at == nil { at = time }
      condition.broadcast()
    }
  }

  /// The stamp, waited for up to `ms` of real time when the hold was taken; nil when it was not, or not stamped by then.
  func wait(upToMs ms: Double) -> Double? {
    condition.lock()
    defer { condition.unlock() }
    guard armed else { return nil }
    let deadline = Date(timeIntervalSinceNow: ms / 1000)
    while at == nil, condition.wait(until: deadline) {}
    return at
  }
}

/// A release that runs once, however many times and from whichever thread it is asked for (the guard's own end, or the
/// cap's timer).
final class OnceRelease: @unchecked Sendable {
  private let lock = NSLock()
  private var release: (() -> Void)?
  init(_ release: @escaping () -> Void) { self.release = release }
  func callAsFunction() {
    lock.lock()
    let pending = release
    release = nil
    lock.unlock()
    pending?()
  }
}

/// What a pointer action's delivery guard saw and did (#200), for the result's meta (`delivery`).
struct DeliveryGuardOutcome: Equatable {
  /// How many times the target's window was found above the user's and the user's window raised back.
  var restores = 0
  /// The click brought the target's process (or the bound app's) to the front, the user's app was re-activated, and a
  /// later sample saw it frontmost again (kept when the target came back after).
  var frontmostRestored = false
  /// Another app came to the front during the guard (most likely the user's own switch): left alone, the guard ended.
  var otherAppFront = false
  /// From the action's events to the first restore; nil when none was needed.
  var restoreLatencyMs: Double?
  /// From the action's events to the guard's end.
  var guardMs: Double = 0
  /// The screen-update hold, from its start (the activation's, or the guard's own inside a held activation) to its
  /// release, at most the cap.
  var screenHoldMs: Double = 0
  /// #324: the hold's real span, from its start to the moment its SLSReenableUpdate was called (`ReenableStamp`, on the
  /// release's queue), which the cap's timer and the queue make later than `screenHoldMs`'s release; nil when no hold
  /// was taken or the call had not come within `screenReenableStampWaitMs`. It is this hold's own span: SkyLight
  /// re-enables the display only once every hold on the connection is released.
  var frozenMs: Double?
  /// The guard reached the hold's cap before its stable samples: the display was released, the guard ended there.
  var capped = false
  /// The guard's last sample saw the target's window above the user's, or the target's process (or the bound app's) in
  /// front: left as it was, at the cap or after a refused re-activation.
  var raiseLeft = false
  /// When the screen-update hold began (Unix ms; the activation's when this action ran it, else the guard's own): a
  /// raise before it was on the display. Read as `releasedAt` less the hold's own monotonic span, one clock for both.
  var holdStartedAt: Int64 = 0
  /// When the hold was released (Unix ms; the cap's time when the cap released it), for a sitting's own clock.
  var releasedAt: Int64 = 0
  /// When the action's events were posted (Unix ms, on the release's clock): the key of the after-action watch's
  /// repairs (`AfterActionWatches`), which later results report.
  var postedAt: Int64 = 0
  /// A repair (the user's window raised back, or the user's app made frontmost again) made after the hold's release,
  /// inside the repair window: the person may have seen the raise for that long. Counted apart from `restores`.
  var repairedAfterRelease = false
  /// From the action's events to the first repair after the release; nil when none.
  var repairAfterReleaseLatencyMs: Double?
  /// The guard stopped repairing because the person gave input that can make a switch since the action's events, or its
  /// activation's guard when it ran it (`PersonInput.stops`, #701), inside the hold or after its release (#697), and left
  /// the order as it found it.
  var personInput = false
  /// What the guard's samples saw of the target's window ordered above the user's (#321), whatever the hold.
  var transientRaise = TransientRaise()

  var wire: [String: Any] {
    var wire: [String: Any] = ["restores": restores, "frontmostRestored": frontmostRestored, "otherAppFront": otherAppFront,
                               "guardMs": guardMs, "screenHoldMs": screenHoldMs, "capped": capped, "raiseLeft": raiseLeft,
                               "holdStartedAt": Int(holdStartedAt), "releasedAt": Int(releasedAt), "postedAt": Int(postedAt),
                               "repairedAfterRelease": repairedAfterRelease, "personInput": personInput]
    if let restoreLatencyMs { wire["restoreLatencyMs"] = restoreLatencyMs }
    if let frozenMs { wire["frozenMs"] = frozenMs }
    if let repairAfterReleaseLatencyMs { wire["repairAfterReleaseLatencyMs"] = repairAfterReleaseLatencyMs }
    wire["transientRaise"] = transientRaise.wire
    return wire
  }
}

/// The delivery guard's reading of a reorder (#321): whether a sample saw the target's window above the user's; how long
/// from that first sample to the sample that read the order back as it was after the last one that saw it (to the
/// guard's end when none did); and whether the order had not read back by the hold's release (the person may have seen
/// it). `raiseLeft` is apart: what the guard's last sample saw.
struct TransientRaise: Equatable {
  var seen = false
  var ms: Double?
  var outlivedHold = false

  var wire: [String: Any] {
    var wire: [String: Any] = ["seen": seen, "outlivedHold": outlivedHold]
    if let ms { wire["ms"] = ms }
    return wire
  }
}

/// The user a guard keeps in front: the frontmost app, and its window the target's must stay behind (`GuardedWindow`).
fileprivate struct GuardedUser {
  let pid: pid_t
  let window: GuardedWindow?
}

/// The person's window a guard keeps the target's behind, and how it is brought back on top, followed to their app's
/// front window (#701, ruling 1696): their typing no longer stops a repair, and a key of theirs may open a window of
/// their own app (a Return), which the window the guard first read must never be raised over (its AXRaise makes it their
/// app's front window again: run 49461597413, every row). So once the target's window reads above the kept one, their
/// app's front window is read again (`front`: its focused window by Accessibility, numbered by the SPI, which a window
/// opened inside the screen-update hold has before the on-screen list shows it; the menu's held activation, by the window
/// list alone); when it is another window now, that one is kept from then on (the guard, the delivery guard and the
/// after-action watch of the action share it), and the target's is above only if it is above that one. Nothing is raised
/// on a sample whose front window could not be read: never a window that may no longer be their front. It is followed
/// only once the person has pressed a key since the kept window was first read (`typed`, `PersonInput.typed` from then,
/// whichever guard or watch reads it): nothing else of theirs that stops no repair opens a window of their app, and each
/// follow's Accessibility calls on their app slow the guard's samples (with them on every repair sample, the hosted
/// `guard` cell's delivery guard missed its hold's cap, answering at about 750 ms instead of 80, in 26 of 48 rows against
/// main's 11 of 48: runs 49461597413 to 49540878504). Without such a key the window kept is raised as it is, and nothing
/// of their app is read; a key that came between that repair's reading of their keys and its raise withholds the raise
/// to the next sample, which follows. Nor is anything read once the person's input that stops the repair has come
/// (`stopped`): the caller ends on it.
///
/// The read of their front window and its raise are two messages to their app, and their Return may be handled between
/// them (run 49471201620: 1 of 16 rows, the old window raised over the new one, which its AXRaise then made their front
/// window). So on a repair that follows, their app's windows are read just before the front read and again after the
/// raise (`windows`, by Accessibility, compared by element): when the window raised was there before, a window there now
/// that was not, one they work in (`opened`), was opened in between, under the one just raised or over it, and is raised
/// back on top and kept, unless the repair is no longer live by then (`restore`'s `live`: the person's input that stops a
/// repair, or the caller's repair window closed). Only that repair's own read before can show such a window (the high
/// review of 7f53f16f7): one there before it was not opened by a Return handled during the raise. Their app may also
/// answer the front read itself halfway through handling their Return, with the old window still focused, so its windows
/// are read again just after the front read, which is read again while they changed across it (`windowFollowFrontReads`):
/// the raise is of a front window read while their app's windows stood still. A key handled during a
/// raise made without a follow (no key yet when that repair read its keys, nor just before the raise) is not caught: no
/// read of their app preceded that raise (logged). The menu's held activation reads none: its restore re-activates their
/// app, which keeps its own windows' order.
///
/// The follow's reads are bounded (`windowFollowBudgetMs`, the high review of 7f53f16f7): those of one repair before its
/// raise share one budget and those after it another, each read given what is left as its messaging timeout and none sent
/// once it is spent. A front read cut off or failed raises nothing that sample: with their app busy (opening the window
/// of their Return), raising the window kept would put it over that window (run 49581434939, whose repairs raised the
/// window kept once a 50 ms budget was spent: the old window over the new one in 4 of 17 Return rows).
///
/// Each follow's reads, their times and what they found, are logged at debug level (category `watch`, read by the
/// input-clock gates: `followLine` in scripts/native-matrix/input-clock-hosted.mjs).
/// What one follow's reads before its raise took (`GuardedWindow`'s debug line): the windows reads' and front reads' times
/// summed (ms, nil when none was sent), how many front reads, and how the last windows read ended.
private struct FollowReading {
  var windowsMs: Double?
  var frontMs: Double?
  var fronts = 0
  var listed = false
  var lastWindows = "unsent"

  mutating func windows(_ read: (value: [AXUIElement]?, ms: Double?)?) {
    guard let read else { return }
    listed = true
    if let ms = read.ms { windowsMs = (windowsMs ?? 0) + ms }
    lastWindows = read.ms == nil ? "unsent" : read.value == nil ? "unread" : String(read.value?.count ?? 0)
  }

  mutating func front(_ ms: Double?) {
    guard let ms else { return }
    fronts += 1
    frontMs = (frontMs ?? 0) + ms
  }
}

fileprivate final class GuardedWindow: @unchecked Sendable {
  typealias Window = (id: CGWindowID, element: AXUIElement?, restore: () -> Void)
  /// A follow's read, given what is left of its budget (ms).
  typealias Read<T> = (_ left: () -> Double) -> T?
  /// What `restore` raises after the last `targetAbove` that answered true; when that repair followed (read their front
  /// window), their app's windows it read just before (`before`, nil when unread).
  private struct Ready {
    let window: Window
    var followed = false
    var before: Set<ElementKey>? = nil
  }
  private let lock = NSLock()
  private var kept: Window
  /// Nil when nothing can be raised safely.
  private var ready: Ready?
  private let front: Read<Window>
  private let windows: Read<[AXUIElement]>?
  private let opened: (AXUIElement, () -> Double) -> Window?
  private let typed: () -> Bool
  private let now: () -> Double

  init(_ kept: Window, front: @escaping Read<Window>, windows: Read<[AXUIElement]>? = nil,
       opened: @escaping (AXUIElement, () -> Double) -> Window? = { _, _ in nil }, typed: @escaping () -> Bool,
       now: @escaping () -> Double) {
    self.kept = kept
    self.front = front
    self.windows = windows
    self.opened = opened
    self.typed = typed
    self.now = now
  }

  /// `read` sent with what is left before `deadline`, and how long it took (ms, nil when not sent); nil, nothing sent,
  /// once less than `windowFollowReadFloorMs` is left.
  private func sent<T>(before deadline: Double, _ read: (() -> Double) -> T?) -> (value: T?, ms: Double?) {
    let left = { deadline - self.now() }
    guard left() >= windowFollowReadFloorMs else { return (nil, nil) }
    let started = now()
    let value = read(left)
    return (value, now() - started)
  }

  /// Whether `target` is above the window kept (`isInFront(target, kept)`), following the person's app's front window
  /// once they have typed, unless `stopped` answers true first (then nothing is read and nothing will be raised).
  func targetAbove(_ target: CGWindowID, unless stopped: () -> Bool, _ isInFront: (CGWindowID, CGWindowID) -> Bool) -> Bool {
    lock.withLock {
      ready = nil
      guard isInFront(target, kept.id) else { return false }
      guard typed() else {
        ready = Ready(window: kept)
        return true
      }
      if stopped() { return true }
      let deadline = now() + windowFollowBudgetMs
      let keys = { (list: [AXUIElement]) in Set(list.map(ElementKey.init)) }
      var reading = FollowReading()
      let listed = windows.map { sent(before: deadline, $0) }
      reading.windows(listed)
      var before = listed?.value.map(keys)
      var found: Window?
      // Their front window, read until their app's windows read just after it are those read just before it (at most
      // `windowFollowFrontReads` times): an app handling their Return may answer the front read halfway, before the
      // window it opens takes focus, and the old window raised then lands over the new one (run 49794917230: 1 of 18
      // Return rows, the front read taking 24 ms and the new window listed only after it). With their windows unread
      // before it, the front read is taken as it is.
      while reading.fronts < windowFollowFrontReads {
        let read = sent(before: deadline, front)
        reading.front(read.ms)
        guard let window = read.value else {
          // Unread (failed, or the budget spent: their app busy or hung): nothing raised this sample.
          logFollow(reading, before?.count, read.ms == nil ? "unsent" : "unread")
          return true
        }
        guard let windows, before != nil else { found = window; break }
        let again = sent(before: deadline, windows)
        reading.windows(again)
        guard let after = again.value.map(keys) else {
          logFollow(reading, nil, "unchecked")  // read, but their windows after it unread: nothing raised this sample
          return true
        }
        if after == before { found = window; break }
        before = after
      }
      guard let now = found else {
        logFollow(reading, before?.count, "unsettled")  // their app's windows changing across every front read
        return true
      }
      let moved = now.id != kept.id
      logFollow(reading, before?.count, moved ? "moved" : "kept")
      kept = now
      if moved, !isInFront(target, now.id) { return false }
      ready = Ready(window: now, followed: true, before: before)
      return true
    }
  }

  /// The kept window brought back on top, as the last `targetAbove` found it, and a window their app opened between that
  /// repair's read and this raise raised over it and kept, each raise made only while `live` answers true just before
  /// it (the person's input that stops a repair, the caller's repair window); false when nothing was raised (then the
  /// caller samples again). A raise made without a follow is withheld when a key of theirs has come since that repair
  /// read their keys: the next sample follows.
  @discardableResult
  func restore(while live: () -> Bool) -> Bool {
    lock.withLock {
      guard let ready, live() else { return false }
      if !ready.followed {
        if typed() {
          followLog.debug("window follow: withheld (a key since the repair read)")
          return false
        }
        ready.window.restore()
        if typed() { followLog.debug("window follow: a key during a raise without a follow") }
        return true
      }
      ready.window.restore()
      guard let before = ready.before, let raised = ready.window.element.map(ElementKey.init), before.contains(raised),
            let windows else { return true }
      let deadline = now() + windowFollowBudgetMs
      let listed = sent(before: deadline, windows)
      guard let after = listed.value else {
        logAfter(listed.ms, listed.ms == nil ? "unsent" : "unread", "none")
        return true
      }
      var outcome = "none"
      for element in after where ElementKey(element: element) != raised && !before.contains(ElementKey(element: element)) {
        guard let opened = sent(before: deadline, { self.opened(element, $0) }).value else { continue }
        if live() {
          opened.restore()
          kept = opened
          outcome = "raised"
        } else {
          outcome = "stopped"
        }
        break
      }
      logAfter(listed.ms, String(after.count), outcome)
      return true
    }
  }

  /// One follow's reads before its raise, in the form the input-clock gates parse: their app's windows (every such read's
  /// time, summed, and the count last read, or unread/unsent/none) and its front window (every front read's time, summed,
  /// and kept/moved/unread/unsent/unsettled/unchecked), how many front reads it took, and the budget.
  private func logFollow(_ reading: FollowReading, _ count: Int?, _ found: String) {
    let ms = { (value: Double?) in value.map { String(format: "%.2f", $0) } ?? "-" }
    let windowsFound = !reading.listed ? "none" : count.map(String.init) ?? reading.lastWindows
    followLog.debug("window follow: windows=\(ms(reading.windowsMs), privacy: .public)/\(windowsFound, privacy: .public) front=\(ms(reading.frontMs), privacy: .public)/\(found, privacy: .public) budget=\(windowFollowBudgetMs, format: .fixed(precision: 0)) fronts=\(reading.fronts)")
  }

  /// A follow's read after its raise (time, count or unread/unsent) and what it raised of a window opened meanwhile.
  private func logAfter(_ ms: Double?, _ found: String, _ outcome: String) {
    let text = ms.map { String(format: "%.2f", $0) } ?? "-"
    followLog.debug("window follow raise: after=\(text, privacy: .public)/\(found, privacy: .public) opened=\(outcome, privacy: .public)")
  }
}

/// A screen-update hold kept open for a delivery guard: its release (once, by the guard or the cap's timer), when it
/// began, the user it keeps in front, and when its SLSReenableUpdate was called (`stamp`, #324).
private struct OpenHold {
  let release: OnceRelease
  let startedAt: Double
  let user: GuardedUser
  let stamp: ReenableStamp
  /// The person's input from the activation's guard on (#701), which the delivery guard and the after-action watch read
  /// for the action that ran it, so a switch made while the activation was guarded counts wherever its front lands; nil
  /// for a hold the delivery guard opens itself (from the events, as before).
  var person: PersonInput? = nil
  /// Held until the order reads back (#321), to `activationPointHoldCapMs` after the events and never past
  /// `activationPointHoldCeilingMs` from its start (#324); else to `activationHoldCapMs`.
  var untilOrderReadsBack = false
  /// The timer set as the hold opens, before any events: the ceiling, or main's cap.
  var openingCapMs: Double { untilOrderReadsBack ? activationPointHoldCeilingMs : activationHoldCapMs }
  /// The cap from the hold's start once the events went at `posted` (#324): whichever comes first of the cap after the
  /// events and the ceiling; main's cap for any other hold.
  func capMs(eventsAt posted: Double) -> Double {
    untilOrderReadsBack ? min(posted - startedAt + activationPointHoldCapMs, activationPointHoldCeilingMs) : activationHoldCapMs
  }
}

/// The fake activations' own posts made on the calling thread (#212): subtype 1, the activation's clicks (at the
/// window's activation point, or the inert one outside its frame, early, on a join or as a hold unwinds), and subtype 2
/// as an activation ends (a per-action lease's as it unwinds included, which no span's release count sees: the
/// whole-branch review's scalpel-5#2). A request runs on its connection's thread, so the change across a request is what
/// that request posted, whichever holder's activation it ran, joined or released; a joiner that shares an activation and
/// consumes no arm posts nothing, and a release another holder outlives posts no deactivation.
final class ActivationPosts {
  var activations = 0
  var clicks = 0
  var deactivations = 0

  static var current: ActivationPosts {
    let key = "cua.activationPosts"
    if let posts = Thread.current.threadDictionary[key] as? ActivationPosts { return posts }
    let posts = ActivationPosts()
    Thread.current.threadDictionary[key] = posts
    return posts
  }

  /// This thread's counts now, to read the effects since.
  static var reading: (activations: Int, clicks: Int, deactivations: Int) { (current.activations, current.clicks, current.deactivations) }

  /// The effects posted on this thread since `since` (a `reading`).
  static func effects(since: (activations: Int, clicks: Int, deactivations: Int)) -> [InputEffect] {
    let now = current
    return (now.activations > since.activations ? [.activation] : []) + (now.clicks > since.clicks ? [.activationClick] : [])
      + (now.deactivations > since.deactivations ? [.activationRelease] : [])
  }
}

/// One action's fake activation of the app `pid` for its window.
final class FakeActivation {
  let pid: pid_t
  /// The bound app, which a panel's process (`pid`) serves; its coming to the front is the engine's doing too.
  let appPid: pid_t
  let window: AXUIElement
  let windowFrame: CGRect?
  let windowID: CGWindowID?
  /// Where the activation click must not land (the target of a click with another button than the left,
  /// `activationSparing`); no activation click goes there, the inert one included.
  let sparing: CGRect?
  /// The guard keeps the user's window on top by re-activating the user's app rather than by AXRaise on its window, and
  /// reads that window from the window list: no Accessibility call on any other app (the menu's held activation).
  let restoresByActivationOnly: Bool
  private let system: ActivationSystem
  private let stillRunning: () -> Bool
  private(set) var activated = false
  /// How long the guard held after the activation pair, for the result's meta; nil when no guard ran.
  private(set) var guardMs: Double?
  /// Set by a pointer action before its activation runs (#200): the guard ends on one stable sample and leaves its
  /// screen-update hold open for the delivery guard that follows the action's events (`deliver`).
  var holdsThroughDelivery = false
  /// Set by a shared-mode pointer action before its activation runs (#321): when the activation clicks its in-window
  /// activation point, the hold it leaves open for the delivery guard is held until the order reads back
  /// (`activationPointHoldCapMs` after the events, `activationPointHoldCeilingMs` from its start).
  var holdsUntilOrderReadsBack = false
  private let openHoldLock = NSLock()
  private var openHold: OpenHold?

  init(pid: pid_t, appPid: pid_t? = nil, window: AXUIElement, windowFrame: CGRect?, windowID: CGWindowID?, sparing: CGRect? = nil,
       restoresByActivationOnly: Bool = false, system: ActivationSystem = ActivationSystem()) {
    self.pid = pid
    stillRunning = AppRequest.current?.lifetime([pid]) ?? { true }
    self.sparing = sparing
    self.restoresByActivationOnly = restoresByActivationOnly
    self.appPid = appPid ?? pid
    self.window = window
    self.windowFrame = windowFrame
    self.windowID = windowID
    self.system = system
  }

  /// The window's frame and number read from the Accessibility API.
  convenience init(pid: pid_t, appPid: pid_t? = nil, window: AXUIElement, sparing: CGRect? = nil, restoresByActivationOnly: Bool = false,
                   system: ActivationSystem = ActivationSystem()) {
    let windowFrame = frame(of: window)
    self.init(pid: pid, appPid: appPid, window: window, windowFrame: windowFrame,
              windowID: windowNumber(of: window, pid: pid, frame: windowFrame), sparing: sparing,
              restoresByActivationOnly: restoresByActivationOnly, system: system)
  }

  /// What the inert-point rule decided at the activation point, once subtype 1 was posted; nil when it was not.
  private(set) var click: ActivationClick?
  /// The click that consumed the arm (at the activation point, the inert one, the holder's own) or why none could; nil
  /// before subtype 1, and while a holder's own left mouse down is still awaited (`defersArmClick`).
  var clickKind: ActivationClickKind? { armLock.withLock { kind } }
  /// Set by the registry before the activation runs (#187): its holder posts its own left mouse down within the hold (a
  /// left click, a drag), which consumes the arm on AppKit's armed branch with no ordering (#200's reading), so the
  /// inert click is kept for the release (`consumeArm`) rather than posted early; a click at an inert activation point
  /// is posted as ever.
  var defersArmClick = false
  /// Set by the registry before the activation runs (#282, `PointerHold`): its holder's own left mouse down may not meet
  /// an arm left by an activation that clicks no activation point, so `activate` throws `PointerRefused` there before
  /// anything is posted.
  var refusesPointerWithoutActivationPointClick = false
  /// The arm's state, behind its own lock (a holder joining on another connection may consume it): set from subtype 1
  /// until a mouse down to the process, and the inert click kept for it. `armClaimed`: a pointer holder's events, which
  /// open with its own left mouse down, are going out (`postAction`); an inert click waits until they are out.
  private let armLock = NSCondition()
  private var kind: ActivationClickKind?
  private let cleanup = NativeStop.current?.cleanup
  private var armSet = false
  private var armClaimed = false
  private var keptInert: (point: CGPoint, place: InertClickPoint)?
  /// Where the activation point lay against the window's frame, once the activation pair was posted; nil before.
  private(set) var pointPlace: ActivationPointPlace?
  /// The window's layer read just before this activation's subtype 1 (#654): what its guard, delivery guard and
  /// after-action watch compare the user's window against; nil when not read (no guard ran, or the window was not listed).
  private(set) var layerBefore: Int?
  /// When the activation's subtype 1 and its click were posted, on the system's clock; nil when not.
  private(set) var activatedAt: Double?
  private(set) var clickPostedAt: Double?
  /// The process's real-activation epoch (HeldActivations), read once the activation's subtype 1 is posted, or when it
  /// finds the app already believing it has focus; nil when no registry tracks it.
  var realEpoch: (() -> Int)?
  /// The epoch that reading answered: a real activation or deactivation since makes this activation stale.
  private(set) var epoch: Int?

  /// The vendor's safelyEnforceActiveState: nothing when the app believes it has focus; otherwise the activation pair,
  /// guarded so the user's app stays frontmost with its window on top. A throw after the pair (the guard's failure)
  /// leaves the activation in place — every caller's `defer { deactivate() }` undoes it on all of its own paths, so
  /// nothing here may undo it too, or a successful pair is undone before the caller's events are posted.
  ///
  /// The click's plan is read before subtype 1 (the activation point and the hit-test there are window geometry, which
  /// subtype 1 does not move), so a holder refused for it (`refusesPointerWithoutActivationPointClick`, #282) is refused
  /// with nothing posted and no screen-update hold taken.
  ///
  /// #671: the guard's refusal because the target (or the bound app) came to the front makes the user's app frontmost
  /// again and, given `refusalWatch` (the connection's watches), starts the after-action watch from the refusal under its
  /// own rules, so an app that activates itself again once the user's app is back is answered too, to
  /// `deliveryRepairWindowMs` after the refusal or until the next request cancels it. Not after a refused re-activation
  /// (the watch ends on one), nor on the other refusals: a third app's front is the user's, and the guard's timeout has
  /// just raised the user's window back. Nil (a dedicated-mode pointer): the one re-activation alone, as before.
  /// #701: not after the person's input that can make a switch, read from the moment the guard read the user's front
  /// (`PersonInput.stops`, ruling 1696): the target's front may be their own switch, so it is left, nothing watches, and
  /// the refusal says so; their typing, moves and scrolls make none, and the refusal restores and watches through them.
  /// On the same input the guard raises the user's window back no more: its wait ends with the order as it is, and the
  /// delivery guard that follows reads that input too.
  func activate(refusalWatch watches: AfterActionWatches? = nil) throws {
    guard !system.believesItHasFocus(pid) else {
      epoch = realEpoch?()
      return
    }
    let planned = planClick()
    if refusesPointerWithoutActivationPointClick, planned.kind != .activationPoint { throw PointerRefused() }
    guard let user = system.frontmost(), user != pid else {
      try NativeStop.check()
      postActivation(planned)
      return
    }
    let system = system
    // #701: the person's input from the moment the guard read whom it keeps in front (`PersonInput`), which the refusal
    // reads before it makes their app frontmost again, and the delivery guard and after-action watch of the action that
    // holds this activation through its events (`OpenHold.person`).
    let person = PersonInput(system)
    let guarded = guardedUser(user)
    let userWindow = guarded.window
    layerBefore = windowID.flatMap(system.windowLayer)
    let layerBefore = layerBefore
    let holdStarted = system.now()
    let stamp = ReenableStamp()
    try NativeStop.check()
    let release = OnceRelease(system.holdScreenUpdates(stamp))
    var keepsHold = false
    defer { if !keepsHold { release() } }
    let untilOrderReadsBack = holdsThroughDelivery && holdsUntilOrderReadsBack && planned.kind == .activationPoint
    // #324: a hold kept until the order reads back is timed at its ceiling here; its cap after the events is set once
    // they go (`deliver`).
    system.scheduleHoldRelease(untilOrderReadsBack ? activationPointHoldCeilingMs : activationHoldCapMs) { release() }
    try NativeStop.check()
    postActivation(planned)
    let started = system.now()
    defer { guardMs = ((system.now() - started) * 1000).rounded() / 1000 }
    let needed = holdsThroughDelivery ? activationGuardStableSamplesBeforeDelivery : activationGuardStableSamples
    var stable = 0
    let expired = { activationFailed("the app's window did not stay behind the frontmost window within 1 s") }
    while stable < needed {
      system.sleep(activationGuardSampleMs)
      // An expired guard takes no further sample (#701's high review), its sleep included.
      if system.now() - started >= activationGuardTimeoutMs { throw expired() }
      let front = signposted("route3.guard.frontmost") { system.frontmost() }
      if front != user {
        if let front, front == pid || front == appPid {
          // #701: after the person's input that can make a switch the target's front may be their own (a click into its
          // window, ⌘-Tab, a swipe), so their app is not made frontmost again and nothing watches; the click is refused
          // all the same, nothing of it posted.
          if person.stops(system) {
            throw activationFailed("the app came to the front after the person's own input, and was left in front")
          }
          let restored = system.reactivate(user)
          if !restored { NativeStop.current?.cleanup.uncertain() }
          if restored, let watches {
            let refusedAt = PersonInput(system)
            watches.begin(AfterActionWatch(system: system, user: guarded, pid: pid, appPid: appPid, window: windowID, layerBefore: layerBefore,
                                           posted: refusedAt.at, postedAt: system.unixNow(), repairWindow: nil, person: refusedAt, sink: watches))
          }
          throw activationFailed(restored
            ? "the app came to the front, and the frontmost app was restored"
            : "the app came to the front, and the frontmost app could not be restored")
        }
        throw activationFailed("another app came to the front")
      }
      if let windowID, let userWindow, signposted("route3.guard.windowOrder", {
        userWindow.targetAbove(windowID, unless: { person.stops(system) }) { system.isInFront($0, $1, layerBefore) }
      }) {
        // #701 (ruling 1696): the person's own switch since the guard began (a click into another window of theirs) is
        // not undone by raising the window it read back; the wait ends with the order as it is.
        if person.stops(system) { break }
        stable = 0
        userWindow.restore(while: { !person.stops(system) })
      } else {
        stable += 1
      }
      // Its time read after the sample's reads and repair (#701's high review: a follow's reads may take a sample past
      // the timeout, and an expired guard takes no further sample).
      if stable < needed && system.now() - started >= activationGuardTimeoutMs { throw expired() }
    }
    if holdsThroughDelivery {
      keepsHold = true
      openHoldLock.withLock {
        openHold = OpenHold(release: release, startedAt: holdStarted, user: guarded, stamp: stamp, person: person,
                            untilOrderReadsBack: untilOrderReadsBack)
      }
    }
  }

  /// The user's app and its window the target's must stay behind, read as the guard reads them.
  private func guardedUser(_ user: pid_t) -> GuardedUser {
    let system = system
    // #701: the person's keys from before the window is read, whichever guard or watch later reads them.
    let readFrom = PersonInput(at: system.now(), cursor: nil)
    let typed = { readFrom.typed(system) }
    if restoresByActivationOnly {
      let restore = { _ = system.reactivate(user) }
      return GuardedUser(pid: user, window: system.userWindowNumber(user).map { id in
        GuardedWindow((id, nil, restore), front: { _ in system.userWindowNumber(user).map { ($0, nil, restore) } }, typed: typed,
                      now: system.now)
      })
    }
    let raise = { (found: (element: AXUIElement, id: CGWindowID)) -> GuardedWindow.Window in
      (found.id, found.element, { system.raise(found.element) })
    }
    return GuardedUser(pid: user, window: system.userWindow(user).map { found in
      GuardedWindow(raise(found), front: { system.followedWindow(user, $0).map(raise) }, windows: { system.userWindows(user, $0) },
                    opened: { element, left in system.workingWindowNumber(element, left).map { raise((element, $0)) } },
                    typed: typed, now: system.now)
    })
  }

  /// The hold this activation's guard left open for its delivery (`holdsThroughDelivery`), taken once.
  private func takeOpenHold() -> OpenHold? {
    openHoldLock.withLock {
      defer { openHold = nil }
      return openHold
    }
  }

  /// Releases a hold left open for a delivery that did not happen (a stop before the events, an event not made).
  func releaseOpenHold() { takeOpenHold()?.release() }

  /// The delivery guard (#200): `post` (the action's events) inside a screen-update hold, then the activation's guard
  /// again on what the events did. A route-3 click's own mouse down raises the target's window above the user's by
  /// AppKit's rule (`isOrderingMouseDown`), after the activation's guard has ended, and may bring its process forward;
  /// AppKit gives no way, from outside the app, to deliver a click to a view that refuses the first mouse without it
  /// (#200's readings). So a target window above the user's is answered with the user's window raised back, and the
  /// target's process (or the bound app's) in front with the user's app made frontmost again, until
  /// `deliveryGuardStableSamples` consecutive samples find both right, no sooner than `deliveryGuardMinimumMs` after the
  /// events, all before the hold is released. The window checked is the action's (`window`, the one its events name),
  /// else the activation's: a held or shared activation keeps its first holder's window, and a later click may aim at
  /// another window of the process (a dialog). The hold is the activation's own when this action ran it
  /// (`holdsThroughDelivery`), else one of the guard's own inside a held or shared activation: one hold an action.
  /// Past the hold's cap it repairs on inside the repair window, reported apart (`repairedAfterRelease`), and ends there
  /// leaving the order as it is (`capped`, `raiseLeft`); a third app in front is the user's and is left alone. No repair
  /// that could undo a switch of the person's is made once they have given input that can make one since the events
  /// (since the activation's guard began, when this action ran it), inside the hold as well as past its cap (#697: a
  /// switch the person made in the hold's first 100 to 300 ms was undone): neither their app made frontmost again nor
  /// their window raised back (`PersonInput.stops`, #701, ruling 1696); their typing, moves and scrolls make no switch
  /// and stop neither. The guard ends there, leaves the order as it is (`personInput`, `raiseLeft`) and releases the
  /// hold. Once it returns, the
  /// after-action watch (`AfterActionWatch`) runs on to the repair window's end under the same rules, on `watches` (the
  /// connection's), so a raise after the guard settled is repaired too, as a flash a later result reports; the action
  /// does not wait for it. Nil, with `post` run alone, when no fake activation stands (for a pointer, only when no other
  /// app is in front: #538 below) or the user's app is not another app in front: nothing to guard. An action whose
  /// events go on after `post` (the paste route's later lines and Returns) passes its `repairWindow`: the watch then
  /// runs while the action does and until the repair window after its last event, not after `post`'s.
  ///
  /// #321: a shared-mode pointer action (`pointer`) whose activation, its own or the one it shares, clicked its
  /// in-window activation point (`clickKind`) holds until the order reads back: the guard samples for at least
  /// `activationPointGuardMinimumMs` after the events and ends on its stable samples as ever, and the hold is released
  /// then, or by the timer whatever the order at `activationPointHoldCapMs` after the events or
  /// `activationPointHoldCeilingMs` after the hold's start, whichever is first (#324). Every other delivery is as
  /// before. Each records what its samples saw of a reorder (`transientRaise`) and the hold's real span (`frozenMs`).
  ///
  /// `ranBy` is the activation the calling action made (nil when it made none): the hold this activation's guard left
  /// open is its own action's alone, cap and least wait included, so an action of another connection sharing the
  /// activation before that action's events (a paste joining a pointer's, or the other way round) takes a hold of its
  /// own under its own classification, never the pending one (#321's review).
  ///
  /// #538 (ruling 1173): a pointer (`pointer`, shared mode's: dedicated mode never comes here) with no activation standing,
  /// its own or a joined entry's that exited early because the app believed it had focus, reads the front once more,
  /// with route 3's identity (`frontmostIsTarget`) for the pointer's own bound app (`action`'s, ruling 1174: the
  /// registry shares an entry by serving process alone, so a joined entry may have been made for another app on the same
  /// process), as the last step before its events: this path makes no lookup of its own, so nothing lies between the read
  /// and the events. Another app in front throws `PointerRefused` with the
  /// readings (`PointerRefusalRecord`) and posts nothing; no app frontmost, or the target's, posts alone as before. Every
  /// other delivery (an activation standing, the paste route's keys) is unchanged.
  func deliver(window: CGWindowID? = nil, watches: AfterActionWatches? = nil, repairWindow: RepairWindow? = nil, pointer: Bool = false,
               ranBy action: FakeActivation?, _ post: () -> Void) throws -> DeliveryGuardOutcome? {
    let system = system
    let hold: OpenHold
    if action === self, let open = takeOpenHold() {
      hold = open
    } else {
      guard activated else {
        let bound = action?.appPid ?? appPid
        if pointer, let front = system.frontmost(), !frontmostIsTarget(front, pid: pid, appPid: bound) {
          let key = system.keyFocus()
          throw PointerRefused(keyFocusOnly: PointerRefusalRecord(frontmostPid: front, keyFocusPid: key,
                                                                  keyFocusIsTarget: key.map { $0 == pid || $0 == bound } ?? false))
        }
        post()
        return nil
      }
      guard let user = system.frontmost(), !frontmostIsTarget(user, pid: pid, appPid: appPid) else {
        post()
        return nil
      }
      let guarded = guardedUser(user)
      let started = system.now()
      let stamp = ReenableStamp()
      try NativeStop.check()
      let release = OnceRelease(system.holdScreenUpdates(stamp))
      let opened = OpenHold(release: release, startedAt: started, user: guarded, stamp: stamp,
                            untilOrderReadsBack: pointer && clickKind == .activationPoint)
      system.scheduleHoldRelease(opened.openingCapMs) { release() }
      hold = opened
    }
    let minimumMs = hold.untilOrderReadsBack ? activationPointGuardMinimumMs : deliveryGuardMinimumMs
    let targetWindow = window ?? windowID
    // The target window's layer before the events: the activation's reading for its own window, else the window the
    // events are stamped with read now, before they go (a joined activation's click into another of the process's windows).
    let targetLayerBefore = targetWindow == windowID ? layerBefore : targetWindow.flatMap(system.windowLayer)
    var outcome = DeliveryGuardOutcome()
    post()
    let posted = system.now()
    // #695: the person's input from the events on (`PersonInput`; #701: what can make a switch, `stops`), read by the
    // guard before every repair, inside the hold as well (#697), and by the after-action watch it hands over to. #701: from the activation's guard on when this action ran it, as its refusal reads it, so
    // a switch the person made while it was guarded counts after the events too: its front lands tens of ms after their
    // input (a click's 60 to 270 ms on the hosted runners, #697's and #701's runs).
    let person = hold.person ?? PersonInput(at: posted, cursor: system.cursorLocation())
    // #324: a hold kept until the order reads back is capped from its events, by a timer of its own beside the ceiling's.
    let capMs = hold.capMs(eventsAt: posted)
    if hold.untilOrderReadsBack {
      let release = hold.release
      system.scheduleHoldRelease(max(0, hold.startedAt + capMs - posted)) { release() }
    }
    let round = { (ms: Double) in (ms * 1000).rounded() / 1000 }
    // The cap's timer releases the hold on its own, so the deadline is read again after whatever may block (the poll's
    // sleep, the reads, a restore). Past it a repair shows on the display, so it is made only inside the repair window
    // after the events, and reported apart (`repairedAfterRelease`). Inside the hold or past it, no repair is made that
    // could undo the person's own switch since the events (#697): a click into the app or into another of their windows,
    // a ⌘-Tab. A re-activation and a raise alike wait on their input that can make a switch, and on nothing else
    // (`PersonInput.stops`, #701, ruling 1696). The guard ends on it. Read only when there is something to repair, so a
    // guard with nothing to repair reads nothing more.
    let capPassed = { system.now() - hold.startedAt >= capMs }
    var stable = 0
    // What the last sample saw, after every repair made before it: the report rests on it, not on a call's own answer
    // (a re-activation the system accepts may leave the target in front).
    var targetFront = false
    var targetAbove = false
    var reactivationPending = false
    var refused = false
    // A reorder's first sample, and the sample that read the order back after the last that saw it (`transientRaise`).
    var raiseSeen: Double?
    var orderReadBack: Double?
    while stable < deliveryGuardStableSamples || system.now() - posted < minimumMs {
      system.sleep(capPassed() ? activationGuardSampleMs : deliveryGuardSampleMs)
      let front = signposted("route3.delivery.frontmost") { system.frontmost() }
      if front != hold.user.pid {
        guard let front, front == pid || front == appPid else {
          outcome.otherAppFront = true
          targetFront = false
          targetAbove = false
          break
        }
        targetFront = true
        targetAbove = false
      } else {
        targetFront = false
        if reactivationPending { outcome.frontmostRestored = true }
        reactivationPending = false
        if let targetWindow, let window = hold.user.window {
          targetAbove = signposted("route3.delivery.windowOrder") {
            window.targetAbove(targetWindow, unless: { person.stops(system) }) { system.isInFront($0, $1, targetLayerBefore) }
          }
          let at = system.now()
          if targetAbove {
            if raiseSeen == nil { raiseSeen = at }
            orderReadBack = nil
          } else if raiseSeen != nil, orderReadBack == nil {
            orderReadBack = at
          }
        } else {
          targetAbove = false
        }
      }
      let released = capPassed()
      if released {
        outcome.capped = outcome.capped || stable < deliveryGuardStableSamples
        if system.now() - posted >= deliveryRepairWindowMs { break }
      }
      if targetFront || targetAbove, person.stops(system) {
        outcome.personInput = true
        break
      }
      let repairedAt = { (latency: Double) in
        if released {
          outcome.repairedAfterRelease = true
          if outcome.repairAfterReleaseLatencyMs == nil { outcome.repairAfterReleaseLatencyMs = latency }
        } else if outcome.restoreLatencyMs == nil {
          outcome.restoreLatencyMs = latency
        }
      }
      if targetFront {
        stable = 0
        let accepted = system.reactivate(hold.user.pid)
        repairedAt(round(system.now() - posted))
        guard accepted else { refused = true; break }  // refused: the target stays in front, reported
        reactivationPending = true
      } else if targetAbove, let window = hold.user.window {
        // Nothing raised (their front window unread, or not yet resolved; the repair window closed past the cap): sampled
        // again, the raise not counted. Each raise is made only while the repair is live just before it (#701's high
        // review: the follow's reads, and the read after a raise, take time).
        if window.restore(while: { !person.stops(system) && !(capPassed() && system.now() - posted >= deliveryRepairWindowMs) }) {
          if !released { outcome.restores += 1 }
          repairedAt(round(system.now() - posted))
        }
        stable = 0
      } else {
        stable += 1
      }
    }
    outcome.guardMs = round(system.now() - posted)
    outcome.screenHoldMs = round(min(system.now() - hold.startedAt, capMs))
    outcome.raiseLeft = targetFront || targetAbove
    if outcome.raiseLeft && !outcome.personInput && !outcome.otherAppFront { NativeStop.current?.cleanup.uncertain() }
    let ended = system.now()
    if let raiseSeen {
      let readBackInsideHold = orderReadBack.map { $0 - hold.startedAt < capMs } ?? false
      outcome.transientRaise = TransientRaise(seen: true, ms: round((orderReadBack ?? ended) - raiseSeen), outlivedHold: !readBackInsideHold)
    }
    let held = ended - hold.startedAt
    // The Unix anchor is read with `ended`, before the release and the wait for its stamp (up to
    // `screenReenableStampWaitMs`), so the wait never shifts the hold's, the release's or the events' Unix times.
    let now = system.unixNow()
    hold.release()
    outcome.frozenMs = system.awaitReenable(hold.stamp, screenReenableStampWaitMs).map { round($0 - hold.startedAt) }
    outcome.holdStartedAt = now - Int64(held.rounded())
    outcome.releasedAt = outcome.holdStartedAt + Int64(min(held, capMs).rounded())
    outcome.postedAt = now - Int64((ended - posted).rounded())
    // The watch takes over where the guard could still repair: not past the window, not after the person's input, a
    // third app's front or a refused re-activation.
    if let watches, !outcome.otherAppFront, !outcome.personInput, !refused,
       repairWindow?.contains(ended, firstEvent: posted) ?? (ended - posted < deliveryRepairWindowMs) {
      watches.begin(AfterActionWatch(system: system, user: hold.user, pid: pid, appPid: appPid, window: targetWindow, layerBefore: targetLayerBefore, posted: posted,
                                     postedAt: outcome.postedAt, repairWindow: repairWindow, person: person, sink: watches))
    }
    return outcome
  }

  /// After the action's events: the deactivation subtype, unless the app really is active now, after the kept inert click
  /// when no mouse down consumed the arm (a hold never ends with its arm set). False only when the deactivation was due
  /// and its event could not be made (the app may still believe itself active).
  @discardableResult
  func deactivate() -> Bool {
    guard activated else { return true }
    guard stillRunning() else { cleanup?.uncertain(); NativeStop.current?.cleanup.uncertain(); return false }
    guard system.frontmost() != pid else { return true }
    consumeArm(.release)
    if armLock.withLock({ armSet }) { cleanup?.uncertain() }  // no safe point with which to disarm
    guard post(subtype: NSEvent.EventSubtype.applicationDeactivated.rawValue) else {
      cleanup?.uncertain()
      NativeStop.current?.cleanup.uncertain()
      return false
    }
    ActivationPosts.current.deactivations += 1
    AppRequest.current?.note("activationRelease", pid: pid)
    activated = false
    return true
  }

  /// The vendor's enforceActiveState for an app that does not believe it is active: subtype 1, then a left click at the
  /// window's AXActivationPoint when the point is inert (`activationClickDecision`), else the inert click outside the
  /// window's frame (`activationClickPlan`), so the arm subtype 1 sets is consumed before the holder's input; for a
  /// holder that posts its own left mouse down (`defersArmClick`) the inert click is kept for the release instead, which
  /// posts it only when no mouse down consumed the arm. No click only where none can be stamped and placed safely. The
  /// click goes to the process alone: the agent cursor is told of an action's own events by its route (`announce`),
  /// never of this one.
  private func postActivation(_ planned: PlannedClick) {
    if post(subtype: NSEvent.EventSubtype.applicationActivated.rawValue) {
      ActivationPosts.current.activations += 1
      AppRequest.current?.note("activation", pid: pid)
    }
    activated = true
    epoch = realEpoch?()  // right after subtype 1: a real event from here on supersedes this activation
    activatedAt = system.now()
    pointPlace = activationPointPlace(planned.activationPoint, windowFrame: windowFrame)
    click = planned.decision
    if case .inertOutside(let place, _) = planned.kind, defersArmClick, let point = planned.point {
      armLock.withLock { (armSet, kind, keptInert) = (true, nil, (point, place)) }
      return
    }
    armLock.withLock { (armSet, kind, keptInert) = (planned.point == nil, planned.kind, nil) }  // a skip leaves the arm set
    guard let point = planned.point else { return }
    postClick(at: point)
  }

  /// What the activation will click after subtype 1, read from the window's AXActivationPoint and the hit-test there.
  private struct PlannedClick {
    let activationPoint: CGPoint?
    let decision: ActivationClick
    let kind: ActivationClickKind
    let point: CGPoint?
  }

  private func planClick() -> PlannedClick {
    let activationPoint = system.activationPoint(window)
    let system = system, pid = pid
    let decision = activationClickDecision(activationPoint, windowFrame: windowFrame, sparing: sparing) {
      activationPoint.flatMap { system.hitAt(pid, $0) }
    }
    let plan = activationClickPlan(decision, activationPoint: activationPoint, windowFrame: windowFrame, windowID: windowID, sparing: sparing)
    return PlannedClick(activationPoint: activationPoint, decision: decision, kind: plan.kind, point: plan.point)
  }

  /// Whether this activation ran and clicked no AXActivationPoint (its arm consumed by an inert click or a holder's own
  /// mouse down, or still set): a pointer joining it meets its arm or a window that click made key, never one the
  /// activation point's click prepared (#282).
  var activatedWithoutActivationPointClick: Bool {
    activated && armLock.withLock { kind } != .activationPoint
  }

  private func postClick(at point: CGPoint) {
    guard stillRunning() else { cleanup?.uncertain(); NativeStop.current?.cleanup.uncertain(); return }
    let target = ClickTarget(point: point, windowFrame: windowFrame, windowID: windowID, pid: pid)
    let events = system.activationClickEvents(target)
    guard events.count == 2 else { cleanup?.uncertain(); return }
    _ = postToProcess(events, pid: pid, post: system.post)
    ActivationPosts.current.clicks += 1
    AppRequest.current?.note("activationClick", pid: pid)
    clickPostedAt = system.now()
  }

  /// Posts the kept inert click when the arm is still set (`when`: a holder with no left mouse down of its own joined, or
  /// the last holder releases); true when it did. It waits out a pointer holder's events going out (`postAction`), whose
  /// own mouse down consumes the arm, and its two events go out under the arm's lock, so no pointer holder's events
  /// interleave with them: never between a drag's down and its up.
  @discardableResult
  func consumeArm(_ when: ActivationClickWhen) -> Bool {
    armLock.lock()
    defer { armLock.unlock() }
    while armClaimed { armLock.wait() }
    guard armSet, let kept = keptInert else { return false }
    (armSet, kind, keptInert) = (false, .inertOutside(kept.place, when), nil)
    postClick(at: kept.point)
    return true
  }

  /// Whether a holder's own left mouse down would meet an arm this activation no longer has, where a new one would give
  /// it one: subtype 1 was posted and its arm consumed early, by the inert click outside the frame or an earlier holder's
  /// own mouse down. Not when the click at an inert activation point consumed it, which a new activation would post
  /// again, nor while the arm is set or claimed.
  var armSpentOutsideActivationPoint: Bool {
    armLock.withLock { !armSet && !armClaimed && kind != nil && kind != .activationPoint }
  }

  /// A holder's own events going out to the process (`post`, which posts them all): a left mouse down stamped with a
  /// window number consumes the arm (AppKit routes by that number alone), so while the arm is set the holder claims it
  /// first, under the arm's lock, and an inert click waits until the events are out (`consumeArm`); true when this one
  /// consumed it. A holder stopped before its events never claims, and the arm stays set for the release's inert click.
  @discardableResult
  func postAction(_ events: [CGEvent], _ post: () -> Bool) -> Bool {
    let claimed = events.contains(where: { $0.type == .leftMouseDown && $0.getIntegerValueField(eventField(91)) != 0 }) && armLock.withLock {
      while armClaimed { armLock.wait() }
      guard armSet else { return false }
      armClaimed = true
      return true
    }
    let posted = post()
    guard claimed else { return false }
    armLock.withLock {
      if posted { (armSet, kind, keptInert) = (false, .action, nil) }
      armClaimed = false
      armLock.broadcast()
    }
    return posted
  }

  @discardableResult
  private func post(subtype: Int16) -> Bool {
    guard let event = NSEvent.otherEvent(with: .appKitDefined, location: .zero, modifierFlags: NSEvent.ModifierFlags(rawValue: 0xC0000),
                                         timestamp: 0, windowNumber: Int(windowID ?? 0), context: nil, subtype: subtype, data1: 0, data2: 0)?.cgEvent
    else { return false }
    event.timestamp = DispatchTime.now().uptimeNanoseconds
    guard stillRunning() else { cleanup?.uncertain(); NativeStop.current?.cleanup.uncertain(); return false }
    system.post(event, pid)
    return true
  }
}

/// The repair window of an action whose events go on after its delivery guard (the paste route's later lines and their
/// Returns, #200 on the paste route): open while the action runs, however long its waits, and closed
/// `deliveryRepairWindowMs` after its last event once it has ended. The person's input is still read against the
/// action's first event (`AfterActionWatch`), so their input at any point of the action ends the watch.
final class RepairWindow: @unchecked Sendable {
  private let lock = NSLock()
  private var running = true
  private var lastEvent: Double?

  /// One of the action's events was posted at `at`, on the action's system clock.
  func posted(at: Double) { lock.withLock { lastEvent = max(lastEvent ?? at, at) } }

  /// The action has ended: the window closes `deliveryRepairWindowMs` after its last event.
  func ended() { lock.withLock { running = false } }

  /// Whether `now` lies inside the window of an action whose first event was posted at `firstEvent`.
  func contains(_ now: Double, firstEvent: Double) -> Bool {
    lock.withLock { running || now - (lastEvent ?? firstEvent) < deliveryRepairWindowMs }
  }
}

/// One pointer action's after-action watch (#200): from its delivery guard's return to `deliveryRepairWindowMs` after its
/// events (after its last, when the action passed a `RepairWindow`: the paste route's), or from route 3's guard refusing
/// because the target came to the front to `deliveryRepairWindowMs` after the refusal (#671, `FakeActivation.activate`:
/// `posted` is the refusal's time, and the repairs' key), a sample every
/// `activationGuardSampleMs` on `schedule`'s thread, under the guard's rules: the target's window above the user's is
/// answered with the user's window raised back, the target's process (or the bound app's) in front with the user's app
/// made frontmost again; it ends at the window's end, at the person's input since the events that stops the repair it
/// would make (`person`: their input that can make a switch, #701's `PersonInput.stops`; a menu press's watch, #683, any
/// of their input or a move of the cursor, #695's `acted`), when a third app is in front (theirs), when a re-activation
/// is refused, or when cancelled. A sample runs under the
/// watch's lock, which `cancel` takes: once `cancel` returns no repair starts. Each repair is a flash (no hold is open),
/// recorded on the connection (`AfterActionWatches.record`), which the watch holds weakly: the connection holds its live
/// watch, until the watch ends or is cancelled, and never the other way round. A refused re-activation is no repair.
final class AfterActionWatch: @unchecked Sendable {
  private let lock = NSLock()
  private var cancelled = false
  private let system: ActivationSystem
  private let user: GuardedUser
  private let pid: pid_t
  private let appPid: pid_t
  private let window: CGWindowID?
  private let layerBefore: Int?
  private let posted: Double
  private let postedAt: Int64
  private let repairWindow: RepairWindow?
  /// A menu press's watch (#683): an observation does not end it (`AfterActionWatches.cancel(observing:)`), and neither
  /// does a sample that reads no app in front or a re-activation refused (both possible while the app's own activation
  /// is still landing): it samples on to its window's end.
  fileprivate let afterMenuPress: Bool
  /// The re-activations this watch had refused (a menu press's, which samples on after one).
  private var refusals = 0
  /// The person's input that ends the watch (#695, `PersonInput`): from `posted` on (the delivery guard's reading, the
  /// cursor as the events went), from the refusal for #671's watch, and for a menu press's watch from the press's start,
  /// the cursor as it began, so a click the person made while the press ran is theirs too (#683's review).
  private let person: PersonInput
  private weak var sink: AfterActionWatches?
  private let cleanup = NativeStop.current?.cleanup

  fileprivate init(system: ActivationSystem, user: GuardedUser, pid: pid_t, appPid: pid_t, window: CGWindowID?, layerBefore: Int?, posted: Double,
                   postedAt: Int64, repairWindow: RepairWindow?, afterMenuPress: Bool = false, person: PersonInput, sink: AfterActionWatches) {
    self.person = person
    self.afterMenuPress = afterMenuPress
    self.system = system
    self.user = user
    self.pid = pid
    self.appPid = appPid
    self.window = window
    self.layerBefore = layerBefore
    self.posted = posted
    self.postedAt = postedAt
    self.repairWindow = repairWindow
    self.sink = sink
  }

  private var stillRunning: () -> Bool = { true }

  fileprivate func start() {
    if let request = AppRequest.current {
      let pids: Set<pid_t> = [pid, appPid, user.pid]
      stillRunning = request.lifetime(pids)
      for pid in pids {
        request.park(self, pid: pid, kind: afterMenuPress ? .menuRepair : .repair) { [weak self] in self?.cancel() }
      }
    }
    next()
  }

  /// Ends the watch, waiting out a sample in progress.
  func cancel() { lock.withLock { cancelled = true } }

  /// The next sample, or, once the watch has ended, its release by the connection.
  private func next() {
    system.schedule(activationGuardSampleMs) { [self] in
      if lock.withLock({ if cancelled { endReason = "cancelled" }; return !cancelled && sample() }) { next() } else { endedLog(); sink?.ended(self) }
    }
  }

  /// Why the watch ended: a debug line on the engine's log, read by the hosted gates (#683's `windowless` for a menu
  /// press's, category `menu`; #695's `input-clock-watches` for every other, category `watch`, keyed by `postedAt`).
  private var endReason = "cancelled"
  private func endedLog() {
    let reason = endReason, elapsed = system.now() - posted, user = user.pid, pid = pid, refusals = refusals, postedAt = postedAt
    if afterMenuPress {
      watchLog.debug("menu press watch ended: \(reason, privacy: .public) after \(elapsed, format: .fixed(precision: 1)) ms (user \(user), target \(pid), \(refusals) refused)")
    } else {
      afterActionLog.debug("after-action watch ended: \(reason, privacy: .public) after \(elapsed, format: .fixed(precision: 1)) ms (posted \(postedAt), user \(user), target \(pid))")
    }
  }

  /// One sample and its repair; false when the watch ends.
  private func sample() -> Bool {
    let system = system
    endReason = "window"
    guard stillRunning(), inWindow(system.now()) else { return false }
    let front = signposted("route3.afterAction.frontmost") { system.frontmost() }
    let targetFront: Bool
    if front != user.pid {
      endReason = "thirdApp \(front.map(String.init) ?? "none")"
      if front == nil && afterMenuPress { return true }  // no app in front for a moment: sampled again
      guard let front, front == pid || front == appPid else { return false }  // a third app: the person's front
      targetFront = true
    } else if let window, let userWindow = user.window, signposted("route3.afterAction.windowOrder", {
      userWindow.targetAbove(window, unless: stops) { system.isInFront($0, $1, layerBefore) }
    }) {
      targetFront = false
    } else {
      return true
    }
    // The person acted: a menu press's watch stands down on any of their input or their move (#683, kept by ruling 1696),
    // every other on their input that can make a switch (#701, `PersonInput.stops`).
    switch afterMenuPress ? person.acted(system) : person.stops(system) ? .input : nil {
    case .moved?:
      endReason = "personMoved"
      return false
    case .input?:
      endReason = "personActed"
      if afterMenuPress ? watchLog.isEnabled(type: .debug) : afterActionLog.isEnabled(type: .debug) {  // which kinds, for the gates
        let since = system.now() - person.at
        let kinds = (afterMenuPress ? personInputTypes : personSwitchTypes)
          .filter { CGEventSource.secondsSinceLastEventType(.hidSystemState, eventType: $0) * 1000 < since }
        endReason = "personActed \(kinds.map { String($0.rawValue) }.joined(separator: ","))"
      }
      return false
    case nil:
      break
    }
    if targetFront {
      endReason = "refused"
      guard stillRunning(), system.reactivate(user.pid) else {  // refused: no repair; the watch ends, a menu press's samples on
        refusals += 1
        cleanup?.uncertain()
        return afterMenuPress
      }
      sink?.record(postedAt: postedAt, latencyMs: system.now() - posted, kind: "frontmost")
      // #701: which repairs were re-activations, for the hosted gates (`input-clock-watches`' steal cells), keyed as the end.
      if !afterMenuPress { afterActionLog.debug("after-action watch re-activated the person's app (posted \(self.postedAt))") }
      return true
    }
    // Each raise made only inside the watch's window just before it (#701's high review: a sample begun inside it may
    // spend its follow's reads past its end).
    if user.window?.restore(while: { stillRunning() && !stops() && inWindow(system.now()) }) == true {
      sink?.record(postedAt: postedAt, latencyMs: system.now() - posted, kind: "window")
    }
    return true
  }

  /// Whether the person's input since the watch began stops its repair: any of theirs for a menu press's watch, else what
  /// can make a switch (`PersonInput.stops`).
  private func stops() -> Bool { afterMenuPress ? person.acted(system) != nil : person.stops(system) }

  /// Whether `now` lies inside the watch's repair window: the action's (`RepairWindow`, the paste's), else its own from
  /// `posted`.
  private func inWindow(_ now: Double) -> Bool {
    repairWindow?.contains(now, firstEvent: posted) ?? (now - posted < (afterMenuPress ? menuPressRepairWindowMs : deliveryRepairWindowMs))
  }
}

private let watchLog = Logger(subsystem: "io.github.ssfskim.cua.engine", category: "menu")
private let afterActionLog = Logger(subsystem: "io.github.ssfskim.cua.engine", category: "watch")
/// #701's window follow (`GuardedWindow`): its reads and raises, read by the input-clock gates beside the watch ends.
private let followLog = Logger(subsystem: "io.github.ssfskim.cua.engine", category: "watch")

/// A connection's after-action watches (#200): the one live watch (a connection runs one request at a time, and each
/// action's watch replaces the last), and the repairs they made, which every later input result's meta and observation
/// carry as `afterActionRepairs` {repairs: the connection's total, actions: [{postedAt, repairs, latencyMs}] for the last
/// `reportedActions` actions repaired, each keyed by its delivery's `postedAt`, with its first repair's latency from its
/// events}: the action whose watch repaired had already answered. Each repair is a signpost event too
/// (`route3.afterAction.repair`).
final class AfterActionWatches: @unchecked Sendable {
  static let reportedActions = 8

  private let lock = NSLock()
  private var live: AfterActionWatch?
  /// Run once the live watch ends, on its own or cancelled (`whenLiveEnds`).
  private var whenEnded: (() -> Void)?
  private var repairs = 0
  private var actions: [(postedAt: Int64, repairs: Int, latencyMs: Double)] = []

  /// Ends the live watch, waiting out its sample in progress: no repair starts once this returns. Every request that
  /// acts or observes on the connection calls it first (Methods.swift `execute`), as does every pointer action; a closed
  /// connection's watch is ended by the next such request on any connection (`ClosedConnectionWatches`, #237).
  func cancel() { cancel(observing: false) }

  /// `cancel()`, but for a request that only observes (`observing`: get_app_state, list_apps, resolve_app), which leaves a
  /// menu press's watch running (#683): the observation an agent commonly sends at once after the press settles for
  /// 250 ms or more, past the moment the item's window shows and its app takes the front, and it posts nothing a watch
  /// could misread. Any other watch ends as before.
  func cancel(observing: Bool) {
    let (watch, done) = lock.withLock { () -> (AfterActionWatch?, (() -> Void)?) in
      if observing, live?.afterMenuPress == true { return (nil, nil) }
      defer { live = nil; whenEnded = nil }
      return (live, whenEnded)
    }
    watch?.cancel()
    done?()
  }

  /// Runs `done` once the live watch ends, on its own or cancelled; false, and `done` never run, when none is live.
  func whenLiveEnds(_ done: @escaping () -> Void) -> Bool {
    lock.withLock {
      guard live != nil else { return false }
      whenEnded = done
      return true
    }
  }

  /// #683: the watch after a press on an item of the recorded menu, which ends the menu interaction (MenuSpan.swift): an
  /// item that opens a window (File > New) has its app take the front as the window shows, about 0.3 s after the press,
  /// and nothing else is watching by then. The watch runs from the press's end under its own rules (`menuPressRepairWindowMs`,
  /// the person's input, a third app in front, the next request's cancel unless it only
  /// observes), keeping `user` (the app frontmost as the press began) in front of `pid` by re-activation alone: no window
  /// of the user's is raised, since the menu's activation restores by activation only. Its repairs are keyed by the
  /// press's end (Unix ms); the person's input since `pressBegan` (the system's clock, the request's start) ends it.
  /// A watch already live is the press's own delivery's (a synthesized click on the item, route 3's, whose watch also
  /// checks the window order; the request's start ended every earlier one): it is kept, and none is begun.
  /// `cursorAtPress`: the cursor as the press began, from which a move ends the watch (`PersonInput`).
  func watchAfterMenuPress(user: pid_t, pid: pid_t, pressBegan: Double, cursorAtPress: CGPoint?, system: ActivationSystem = ActivationSystem()) {
    guard !watching else { return }
    begin(AfterActionWatch(system: system, user: GuardedUser(pid: user, window: nil), pid: pid, appPid: pid, window: nil, layerBefore: nil,
                           posted: system.now(), postedAt: system.unixNow(), repairWindow: nil, afterMenuPress: true,
                           person: PersonInput(at: pressBegan, cursor: cursorAtPress), sink: self))
  }

  fileprivate func begin(_ watch: AfterActionWatch) {
    NativeStop.current?.ownsWatch = true
    cancel()
    lock.withLock { live = watch }
    watch.start()
  }

  /// A watch that ended on its own lets go of it.
  fileprivate func ended(_ watch: AfterActionWatch) {
    let done = lock.withLock { () -> (() -> Void)? in
      guard live === watch else { return nil }
      defer { live = nil; whenEnded = nil }
      return whenEnded
    }
    done?()
  }

  fileprivate func record(postedAt: Int64, latencyMs: Double, kind: StaticString) {
    let latency = (latencyMs * 1000).rounded() / 1000
    lock.withLock {
      repairs += 1
      if let last = actions.indices.last, actions[last].postedAt == postedAt {
        actions[last].repairs += 1
      } else {
        actions.append((postedAt, 1, latency))
        if actions.count > Self.reportedActions { actions.removeFirst() }
      }
    }
    if timingSignposts.isEnabled {
      let kind = "\(kind)"
      timingSignposts.emitEvent("route3.afterAction.repair", "postedAt=\(postedAt) latencyMs=\(latency, format: .fixed(precision: 1)) kind=\(kind, privacy: .public)")
    }
  }

  /// Whether a watch is live (the unit tests').
  var watching: Bool { lock.withLock { live != nil } }

  /// The report, nil until the connection's first after-action repair.
  var wire: [String: Any]? {
    lock.withLock {
      repairs == 0 ? nil : ["repairs": repairs,
                            "actions": actions.map { ["postedAt": Int($0.postedAt), "repairs": $0.repairs, "latencyMs": $0.latencyMs] as [String: Any] }]
    }
  }
}

/// The after-action watches of connections that have closed (#237). A client's close (end_task closes the session's
/// connection) does not end its connection's live watch: the watch runs to its natural end under its own rules (the
/// repair window, the person's input, a third app in front, a refused re-activation), so a raise that comes after the
/// client has gone is still repaired. The next request on any connection applies the same cancellation rule as on a
/// live connection (Methods.swift `execute`): only a menu guard can outlast an observation. The registry holds
/// the watches until then, and lets go of them when the watch ends; the closed connection's other state is gone already.
/// An engine shutting down ends them all (Server.swift `stopAndExit`).
final class ClosedConnectionWatches: @unchecked Sendable {
  private let lock = NSLock()
  /// Held for a whole drain: a drain that finds the registry emptied by another still running waits for that one's
  /// cancellations (each waits out its watch's sample), so no caller goes ahead while a watch it raced can still repair
  /// (#237's review). Never taken under `lock`.
  private let draining = NSLock()
  private var held: [ObjectIdentifier: AfterActionWatches] = [:]

  /// A closed connection's watches: held while their watch runs, released at once when none does.
  func adopt(_ watches: AfterActionWatches) {
    let key = ObjectIdentifier(watches)
    lock.withLock { held[key] = watches }
    let live = watches.whenLiveEnds { [weak self] in self?.drop(key) }
    if !live { drop(key) }
  }

  /// Join closed connections' watches too. An observation leaves menu guards
  /// registered until their own end, the same as on an open connection.
  func cancelAll(observing: Bool = false) {
    draining.withLock {
      let all = lock.withLock { () -> [AfterActionWatches] in
        defer { if !observing { held = [:] } }
        return Array(held.values)
      }
      for watches in all { watches.cancel(observing: observing) }
    }
  }

  /// How many closed connections' watches still run (the unit tests').
  var count: Int { lock.withLock { held.count } }

  private func drop(_ key: ObjectIdentifier) { _ = lock.withLock { held.removeValue(forKey: key) } }
}
