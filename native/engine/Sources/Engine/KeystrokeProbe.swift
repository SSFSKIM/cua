import AppKit
import Carbon
import CoreGraphics
import Foundation
import IOKit

// `cua-engine --probe keystroke --user-pid <n> --user-bounds <x,y,w,h> [--user-title-hash <sha256>] [--at <unix ms>]
// [--await-front <ms> [--after-front <ms>]] [--key-codes-only|--ansi-keys] <text>` or `… --keys <spec>…`. `--await-front`: the named window
// need not be in front when the wait is over; the probe polls for it up to that many milliseconds and types as soon as
// it is (every gate below unchanged), else exits as a front lost. #654's cell types so into an app route 4 brought
// forward for a moment, as a person pressing a key just then would (`awaitFront`); `--after-front` waits that many
// milliseconds more once it is in front, before the gates, so a key can land later in the app's moment in front. `--user-title-hash`: the SHA-256 of the named window's
// title as the harness read it when it selected the window (the focus probe's `titleHash`; ruling 1362), so the window
// is bound at its selection and not by whatever holds its bounds once the wait is over.
// (Interfaces, UserProbe): the stand-in user. Waits for `--at`, checks that the front window is the named one, then
// types `text` from an HID-state event source at the HID event tap, checking before every unit that the named window is
// in front and holds the keyboard (`keystrokeGate`).
// A sheet on the named window that is focused and in front holds its keyboard for it (ruling 1383: `focusHold`, its
// AXParent passing the named window's own check); the sheet's frame is then reported (`throughSheet`). It
// prints the post time, when its first key down went (`KeystrokeSend`), the layout it keyed through and the presses it posted.
//
// By default each typed unit is what type_text's keyed route posts: the layout's key press, its key down and up
// carrying the character (CGEventKeyboardSetUnicodeString), a character the layout cannot key sent as a string run.
// `--key-codes-only` posts the same key codes and flags with no string on any event, so whatever the target reads comes
// from the key codes through its input method alone (the Decision Log's "M2b pre-flight" item 1, MAWS P4-B2); a text
// with a character the layout cannot key is refused before anything is sent, since it has no key to press.
// `--ansi-keys` posts the physical keys whatever the layout: each character's key code from press_key's fixed ANSI
// table (`keyTable`, the vendor's pressKey table, F §6.4; r is 15, k is 40, a newline Return), no modifier flag and no
// string on any event, which is what the vendor's pressKey r, k posted in MAWS P4-B2; a character outside that table,
// or one the table keys only under a modifier (an upper-case letter), is refused before anything is sent.
// `--keys` (MAWS P4-B2's L6 and L7) takes press_key's key string instead of a text, one spec per argument, in order:
// `--keys r k BackSpace k`, `--keys alt+Return`. Each argument is one of press_key's space-separated combinations, so the
// arguments joined by spaces are the key string press_key would be given, parsed by press_key's own parser over its
// whole table (`parseKeySequence`, `keyTable`): letters are their fixed ANSI codes, modifiers press_key's exact names
// (option is `alt`, `Alt_L` or `Alt_R`). Each spec is one unit, posted as a keyboard posts it: a flags-changed event
// down per modifier, the key down and up carrying the flags, a flags-changed event up per modifier, no string on any
// event. An unknown or malformed spec is refused (exit 5) before the wait and before anything is sent. A chord keeps
// press_key's `+`: the harness's probe arguments admit `+` for it (launchProbe), so the probe takes press_key's syntax
// verbatim rather than a second spelling of it that would need translating back before the shared parser.

/// A probe's malformed command line: the message the probe prints before it exits 64.
struct ProbeUsage: Error, Equatable {
  let message: String
}

/// What each key press carries: the layout's press with its character's string (the default, as type_text keys), the
/// layout's press alone, the fixed ANSI key alone, or press_key's key specs posted as a keyboard does.
enum KeystrokeMode: String, Equatable {
  case typed, keyCodesOnly, ansiKeys, keySpecs
}

/// The keystroke command's arguments.
struct KeystrokeRequest: Equatable {
  let pid: pid_t
  let bounds: CGRect
  let at: Int64?
  let mode: KeystrokeMode
  /// The text to type, or (key specs) press_key's key string: the spec arguments joined by spaces.
  let text: String
  /// The SHA-256 of the named window's title when the harness selected it, or nil when it gave none.
  var titleHash: String? = nil
  /// How long to wait for the named window to come in front after `at`; nil: it must be in front then.
  var awaitFrontMs: Int? = nil
  /// How long to wait once the awaited window is in front, before the gates (only with `awaitFrontMs`).
  var afterFrontMs: Int? = nil

  /// The flags in any order, one text argument (one or more spec arguments with `--keys`); throws ProbeUsage naming
  /// what is wrong.
  static func parse(_ arguments: [String]) throws(ProbeUsage) -> KeystrokeRequest {
    var pid: pid_t?
    var bounds: CGRect?
    var at: Int64?
    var titleHash: String?
    var awaitFrontMs: Int?
    var afterFrontMs: Int?
    var modes: [KeystrokeMode] = []
    var texts: [String] = []
    var index = 0
    func value() -> String? { index + 1 < arguments.count ? arguments[index + 1] : nil }
    while index < arguments.count {
      switch arguments[index] {
      case "--user-pid":
        guard let number = value().flatMap({ Int32($0) }) else { throw ProbeUsage(message: "--user-pid needs a number") }
        pid = number; index += 2
      case "--user-bounds":
        guard let rect = value().flatMap(parseBounds) else { throw ProbeUsage(message: "--user-bounds needs x,y,w,h") }
        bounds = rect; index += 2
      case "--at":
        guard let time = value().flatMap({ Int64($0) }) else { throw ProbeUsage(message: "--at needs a unix ms number") }
        at = time; index += 2
      case "--await-front":
        guard let ms = value().flatMap({ Int($0) }), ms >= 0, value()?.allSatisfy(\.isNumber) == true else {
          throw ProbeUsage(message: "--await-front needs the milliseconds to wait")
        }
        awaitFrontMs = ms; index += 2
      case "--after-front":
        guard let ms = value().flatMap({ Int($0) }), ms >= 0, value()?.allSatisfy(\.isNumber) == true else {
          throw ProbeUsage(message: "--after-front needs the milliseconds to wait")
        }
        afterFrontMs = ms; index += 2
      case "--user-title-hash":
        guard let hash = value(), hash.count == 64, hash.allSatisfy({ "0123456789abcdef".contains($0) }) else {
          throw ProbeUsage(message: "--user-title-hash needs a SHA-256, 64 lowercase hex digits")
        }
        titleHash = hash; index += 2
      case "--key-codes-only":
        modes.append(.keyCodesOnly); index += 1
      case "--ansi-keys":
        modes.append(.ansiKeys); index += 1
      case "--keys":
        modes.append(.keySpecs); index += 1
      // No other flag (ruling 1370: the one table, scripts/native-matrix/probe-args.json): a misspelt or unknown one is
      // a usage error, never the text.
      case let flag where flag.hasPrefix("--") && flag.count > 2:
        throw ProbeUsage(message: "keystroke takes no flag \(flag)")
      default:
        texts.append(arguments[index]); index += 1
      }
    }
    guard let pid, let bounds, !texts.isEmpty else { throw ProbeUsage(message: "keystroke needs --user-pid, --user-bounds and a text") }
    guard Set(modes).count <= 1 else { throw ProbeUsage(message: "keystroke takes at most one of --key-codes-only, --ansi-keys and --keys") }
    let mode = modes.first ?? .typed
    guard mode == .keySpecs || texts.count == 1 else { throw ProbeUsage(message: "keystroke takes one text argument") }
    return KeystrokeRequest(pid: pid, bounds: bounds, at: at, mode: mode, text: texts.joined(separator: " "), titleHash: titleHash,
                            awaitFrontMs: awaitFrontMs, afterFrontMs: afterFrontMs)
  }

  private static func parseBounds(_ text: String) -> CGRect? {
    let parts = text.split(separator: ",").compactMap { Double($0) }
    guard parts.count == 4 else { return nil }
    return CGRect(x: parts[0], y: parts[1], width: parts[2], height: parts[3])
  }
}

/// The events the probe posts for `text`, one group per unit (the front window is checked before each group). Typed:
/// the typed units' events. Key codes only: every unit's layout press with no string on any event; nil when a character
/// has no key in the layout. ANSI keys: one press per character from the fixed table, no flag and no string; nil when a
/// character is outside it or keyed there only under a modifier. Key specs: `keySpecUnits`, nil when a spec is refused.
/// `press` is the current layout's (unused for ANSI keys and key specs).
func keystrokeUnits(_ text: String, mode: KeystrokeMode, press: (UInt16) -> KeyPress?) -> [[KeyEvent]]? {
  switch mode {
  case .typed:
    return typedUnits(text, press: press).map(\.events)
  case .keyCodesOnly:
    var keyed: [[KeyEvent]] = []
    for unit in typedUnits(text, press: press) {
      guard let press = unit.press else { return nil }
      keyed.append(keyPressEvents(press))
    }
    return keyed
  case .ansiKeys:
    var keyed: [[KeyEvent]] = []
    for character in text {
      let name = character.unicodeScalars.allSatisfy({ $0 == "\n" || $0 == "\r" }) ? "Return" : String(character)
      guard let fixed = keyTable[name], fixed.keyCode != nil, fixed.modifiers.isEmpty else { return nil }
      keyed.append(keyPressEvents(fixed))
    }
    return keyed
  case .keySpecs:
    return try? keySpecUnits(text)
  }
}

/// The modifier keys in the order a chord presses them (⌃⌥⇧⌘, the menus' order), each with its left-hand key code and
/// that key's device bit (NX_DEVICELCTLKEYMASK, …LALT…, …LSHIFT…, …LCMD…), which a physical keyboard's events carry
/// beside the generic mask; released in reverse.
private let modifierKeys: [(CarbonModifiers, CGKeyCode, device: UInt64)] = [
  (.control, CGKeyCode(kVK_Control), 0x01), (.option, CGKeyCode(kVK_Option), 0x20),
  (.shift, CGKeyCode(kVK_Shift), 0x02), (.command, CGKeyCode(kVK_Command), 0x08),
]

/// One press as a keyboard posts it: a flags-changed event per modifier going down, carrying that modifier's key code and
/// the flags held so far; the key down and up carrying every flag; a flags-changed event per modifier coming up, in
/// reverse, carrying the flags still held. A held modifier's flags are its generic mask and its left-hand device bit. Every flag is explicit (no `restore`, which reads the session's state back)
/// and no event carries a string. A press of modifiers alone is its flags-changed events.
func keyboardPressEvents(_ press: KeyPress) -> [KeyEvent] {
  let held = modifierKeys.filter { press.modifiers.contains($0.0) }
  var flags: CGEventFlags = []
  var events: [KeyEvent] = []
  for (modifier, code, device) in held {
    flags.formUnion(modifier.eventFlags.union(CGEventFlags(rawValue: device)))
    events.append(KeyEvent(kind: .flags, keyCode: code, flags: flags, text: nil))
  }
  if let code = press.keyCode {
    events.append(KeyEvent(kind: .down, keyCode: code, flags: flags, text: nil))
    events.append(KeyEvent(kind: .up, keyCode: code, flags: flags, text: nil))
  }
  for (modifier, code, device) in held.reversed() {
    flags.subtract(modifier.eventFlags.union(CGEventFlags(rawValue: device)))
    events.append(KeyEvent(kind: .flags, keyCode: code, flags: flags, text: nil))
  }
  return events
}

/// The events the probe posts for press_key's key string `keys`, one group per spec: press_key's parse (which throws its
/// invalidKey or invalidArguments error), each press as a keyboard posts it.
func keySpecUnits(_ keys: String) throws -> [[KeyEvent]] {
  try parseKeySequence(keys).map(keyboardPressEvents)
}

/// Key specs' flags-changed events as the probe reports them, a list per unit (empty for a key without modifiers):
/// each event's key code (the modifier key's) and flags (CGEventFlags' raw value). `presses` carries each unit's key
/// down, as in every mode.
func flagsChangedWire(_ units: [[KeyEvent]]) -> [[[String: Any]]] {
  units.map { unit in unit.filter { $0.kind == .flags }.map { ["keyCode": Int($0.keyCode), "flags": Int($0.flags.rawValue)] } }
}

/// The presses as the probe reports them: per unit, its key down's key code, flags (CGEventFlags' raw value) and the
/// string it carried (null with none).
func pressesWire(_ units: [[KeyEvent]]) -> [[String: Any]] {
  units.compactMap { unit in
    unit.first { $0.kind == .down }.map { down in
      ["keyCode": Int(down.keyCode), "flags": Int(down.flags.rawValue),
       "unicode": down.text.map { String(utf16CodeUnits: $0, count: $0.count) as Any } ?? NSNull()]
    }
  }
}

/// What the probe's gate found at a post boundary, before each unit.
enum KeystrokeGate: Equatable {
  /// The named window is in front and holds the keyboard: the unit may go.
  case open
  /// The named window holds the keyboard through the sheet on it, focused and in front (ruling 1383): the unit may go,
  /// and the sheet's own frame is recorded.
  case openThroughSheet(CGRect)
  /// The named window is not the frontmost layer-0 window: the gate as it always was (`aborted`).
  case frontLost
  /// The named window is in front but is not shown to hold the keyboard: why nothing more is posted.
  case refused(String)
}

/// The system's prompts and alerts by bundle id, with the process names they run under (the harness's SYSTEM_PROMPTS,
/// scripts/hosted-sittings/alert-guard.mjs): windows that can take the keyboard above every application window.
let systemPromptOwners: [String: String] = [
  "com.apple.UserNotificationCenter": "UserNotificationCenter",
  "com.apple.accessibility.universalAccessAuthWarn": "universalAccessAuthWarn",
  "com.apple.SecurityAgent": "SecurityAgent",
  "com.apple.coreservices.uiagent": "CoreServicesUIAgent",
  "com.apple.LocalAuthenticationRemoteService": "LocalAuthenticationRemoteService",
]

/// Why the named window's title could not be fixed before anything was sent.
struct TitleRefusal: Error, Equatable { let message: String }

/// The named window's title (the closing check's r5 item 1), from its application's windows as Accessibility lists them
/// (`windows`: each one's frame and title; nil: the list could not be read): the one window at the named bounds, within
/// a point, and its title. None there, two there (they could not be told apart), or its title unread: refused, and
/// nothing is sent. No private window-number API: the frame and the title are all the identity read.
func namedWindowTitle(_ windows: [(frame: CGRect?, title: String?)]?, bounds: CGRect) -> Result<String, TitleRefusal> {
  guard let windows else { return .failure(TitleRefusal(message: "the named application's windows could not be read")) }
  let probe = NamedWindow(pid: 1, bounds: bounds)
  let there = windows.filter { probe.matches(pid: 1, frame: $0.frame) }
  guard !there.isEmpty else { return .failure(TitleRefusal(message: "the named window is not among its application's windows")) }
  guard there.count == 1 else { return .failure(TitleRefusal(message: "the named window cannot be told from another window of its application at the same bounds")) }
  guard let title = there[0].title else { return .failure(TitleRefusal(message: "the named window's title could not be read")) }
  return .success(title)
}

/// The named window's title as the window the harness selected (ruling 1362): the one window at the named bounds
/// (`namedWindowTitle`), whose title must hash to `titleHash`, the title the harness read at its selection. A window of the
/// same app that took the bounds during the wait has another title: refused, and nothing is sent. With no hash given,
/// the listing's title.
func selectedWindowTitle(_ windows: [(frame: CGRect?, title: String?)]?, bounds: CGRect, titleHash: String?) -> Result<String, TitleRefusal> {
  let listed = namedWindowTitle(windows, bounds: bounds)
  guard let titleHash, case .success(let title) = listed else { return listed }
  return valueHash(title) == titleHash ? .success(title)
    : .failure(TitleRefusal(message: "the window at the named bounds is not the window the harness selected: its title is another"))
}

/// The probe's gate at its post boundary (rulings 1342, 1344 and 1347): its keys go to the global HID tap, so the
/// application receiving key events gets them, and the frontmost layer-0 window alone does not say which that is.
/// `frontLost` when that window, the engine's own passed over (the agent cursor's panels, never key), is not the named
/// one. Refused when the on-screen window list (`windows`, front to back at every layer), the focused application and
/// its focused window (`focus`, by Accessibility) or the frontmost application (`frontmost`) cannot be read, and on any
/// disagreement: open only when the frontmost application is the named window's and Accessibility names that
/// application and the named window as focused, by pid, bounds and title (r5 item 1: a window of the same app at the same
/// bounds is another window when its title differs; a title unread refuses). A prompt or alert merely on screen, neither key nor frontmost (a
/// venue's held alerts, clear of the scenes), is no refusal; one that is frontmost or focused is named as a prompt.
/// The named window holds the keyboard through a sheet on it as `focusHold` rules (ruling 1383): then the sheet, not
/// the named window, must be the front layer-0 window (`frontHolds`).
func keystrokeGate(named: NamedWindow, windows: [[String: Any]]?, isEngine: (pid_t) -> Bool, bundleId: (pid_t) -> String?,
                   focus: FocusReading, frontmost: pid_t?) -> KeystrokeGate {
  guard let windows else { return .refused("the window list could not be read") }
  let hold = named.title.map { focusHold(named: named, title: $0, focus: focus) }
  guard let front = Probe.frontLayer0Window(windows, skipping: isEngine), frontHolds(front, named: named, hold: hold) else { return .frontLost }
  guard let appPid = focus.appPid, let windowPid = focus.windowPid, focus.windowFrame != nil else {
    return .refused("which window holds the keyboard could not be read")
  }
  guard let frontmost else { return .refused("the frontmost application could not be read fresh") }
  /// An application as a refusal names it: a system prompt as one, by its bundle id or its windows' process name.
  func described(_ pid: pid_t) -> String {
    let bundle = bundleId(pid)
    let name = windows.first { ($0[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value == pid }?[kCGWindowOwnerName as String] as? String
    let prompt = bundle.map { systemPromptOwners[$0] != nil } ?? name.map { systemPromptOwners.values.contains($0) } ?? false
    return "\(prompt ? "a system prompt, " : "")\(bundle ?? name ?? "pid \(pid)")"
  }
  guard frontmost == named.pid else {
    return .refused("the frontmost application is not the named window's: \(described(frontmost)) receives the keys")
  }
  let holder = "the named window does not hold the keyboard: \(described(appPid))'s focused window does"
  guard appPid == named.pid, windowPid == named.pid else { return .refused(holder) }
  guard let hold else { return .refused("the named window's title was not read") }
  switch hold {
  case .window: return .open
  case .sheet(let frame): return .openThroughSheet(frame)
  case .unread(let what): return .refused("\(what) could not be read")
  case .other: return .refused(holder)
  }
}

/// Which window Accessibility's focused window (`focus`) holds the keyboard for, against the named window and the title
/// bound to it (`title`; rulings 1362 and 1383). The gate and every key down judge by it alike. A focused window is the
/// named one by the named window's own check: the same pid, bounds within a point and the same title. A focused AXSheet
/// (a part of the window it lies on in Accessibility, though a window of its own in the window list) of the named pid
/// holds the named window's keyboard only when its AXParent passes that same check, never a looser one; its own title,
/// which a sheet does not carry, is not read. A sheet whose parent, or whose parent's pid, frame or title, could not be
/// read is `unread`, as is a focused window whose title could not be read. Anything else is another window.
enum FocusHold: Equatable {
  /// The named window itself.
  case window
  /// A sheet on the named window, with the sheet's own frame.
  case sheet(CGRect)
  /// What ties the focused window to the named one could not be read: what that was.
  case unread(String)
  /// Another window.
  case other
}

func focusHold(named: NamedWindow, title: String, focus: FocusReading) -> FocusHold {
  /// The named window's own check of a window read as `pid`, `frame` and `title`: nil when it is the named window by pid
  /// and bounds but its title was not read.
  func isNamed(pid: pid_t?, frame: CGRect?, title read: String?) -> Bool? {
    guard named.matches(pid: pid, frame: frame) else { return false }
    // By its UTF-8 bytes, as the bound hash is taken: String's == is canonical equivalence, so a decomposed spelling of
    // the bound title would pass it (HIGH review P1-2).
    return read.map { $0.utf8.elementsEqual(title.utf8) }
  }
  guard focus.windowRole == kAXSheetRole as String else {
    switch isNamed(pid: focus.windowPid, frame: focus.windowFrame, title: focus.windowTitle) {
    case true?: return .window
    case false?: return .other
    case nil: return .unread("the focused window's title")
    }
  }
  guard focus.windowPid == named.pid, let sheetFrame = focus.windowFrame else { return .other }
  guard let parent = focus.sheetParent, parent.pid != nil, parent.frame != nil else { return .unread("the focused sheet's parent window") }
  switch isNamed(pid: parent.pid, frame: parent.frame, title: parent.title) {
  case true?: return .sheet(sheetFrame)
  case false?: return .other
  case nil: return .unread("the focused sheet's parent window's title")
  }
}

/// Whether the front layer-0 window (`front`, a window-list entry) is the one the keys reach through: the sheet's own,
/// by the named pid and the sheet's frame, when the named window holds the keyboard through a sheet on it (`hold`);
/// else the named window, by its pid and bounds.
func frontHolds(_ front: [String: Any], named: NamedWindow, hold: FocusHold?) -> Bool {
  if case .sheet(let frame)? = hold { return Probe.matchesFront(front, pid: named.pid, bounds: frame) }
  return Probe.matchesFront(front, pid: named.pid, bounds: named.bounds)
}

/// The frontmost application read fresh at a post boundary (HIGH round 2, P1-2; round 3, S2). NSWorkspace's
/// `frontmostApplication` is updated only as the main run loop runs, which the probe does not otherwise do, and lags the
/// activation notification (CursorSystem's FrontmostApp: 1-17 ms). `service` runs the main run loop's pending sources
/// first, so every activation delivered by then is applied, and answers whether it reached idle; a spent budget may
/// leave an activation queued behind the sources it handled, so it is unread. The reading counts only when the last
/// activation notification (`notified`) and NSWorkspace's property (`property`) agree. Disagreement is that lag window:
/// nil, unread, so the gate refuses. An activation not yet delivered at all is caught by the Accessibility read of the
/// focused application made after this one, which must name the same application.
func freshFrontmost(service: () -> Bool, notified: () -> pid_t?, property: () -> pid_t?) -> pid_t? {
  guard service() else { return nil }
  guard let notified = notified(), let property = property(), notified == property else { return nil }
  return property
}

/// Runs `pass` (one pending source handled: true) until a pass handles none, at most `budget` times. -> whether it
/// reached idle; false when every pass of the budget handled a source.
func serviceRunLoop(budget: Int = 100, pass: () -> Bool) -> Bool {
  for _ in 0..<budget where !pass() { return true }
  return false
}

/// The main run loop's pending sources run, and no more: bounded, it never waits. -> whether it reached idle.
func serviceMainRunLoop() -> Bool {
  serviceRunLoop { CFRunLoopRunInMode(.defaultMode, 0, true) == .handledSource }
}

/// What posting a keystroke's units did, and when the person's key went out: `sentAt`, the Unix ms read immediately
/// before the first key down's post, and `sentDoneAt`, immediately after that post returned (nil while none went).
/// `postedAt`, read before the front-window check ahead of the first unit, keeps its meaning for the rows that place the
/// probe by it; a reader ordering another process's events against the person's own reads these (ruling 1341's review).
struct KeystrokeSend: Equatable {
  enum Outcome: Equatable { case posted, aborted, refused(String), eventFailed }
  var outcome: Outcome
  var sentAt: Int64?
  var sentDoneAt: Int64?
  /// The frames of the sheet the named window held the keyboard through, as the checks that opened found them, distinct
  /// and in order (ruling 1383); empty when every check found the named window itself.
  var throughSheet: [CGRect] = []

  var wire: [String: Any] {
    guard let sentAt, let sentDoneAt else { return [:] }
    return ["sentAt": Int(sentAt), "sentDoneAt": Int(sentDoneAt)]
  }
}

/// Whether the named window holds the front (`holds`, the check before anything is sent): read once, or with
/// `--await-front` (`boundMs`) read again every `sleep` until it does or the bound has passed since the first read.
func awaitFront(_ boundMs: Int?, now: () -> Int64, sleep: () -> Void, holds: () -> Bool) -> Bool {
  guard let boundMs else { return holds() }
  let started = now()
  while true {
    if holds() { return true }
    guard now() - started < Int64(boundMs) else { return false }
    sleep()
  }
}

/// The check immediately before a key down (HIGH round 3, S1; the closing check's r4 item 1): the frontmost
/// application, read fresh (`freshFrontmost`), then Accessibility's focused application and its focused window (`focus`),
/// read after it: the application the named window's, and its focused window the named one (pid, bounds and title), as
/// the unit's gate asks.
/// Any change since the gate (another app, or another window of the named app taking the key), or anything unread,
/// refuses. Through a sheet on the named window, `front` (the front layer-0 window, read fresh; nil: unread) must be the
/// sheet, or the front is lost.
func keyDownCheck(named: NamedWindow, frontmost: pid_t?, focus: FocusReading, front: () -> [String: Any]? = { nil }) -> KeystrokeGate {
  guard let frontmost else { return .refused("the frontmost application could not be read fresh at the key down") }
  guard let focusedApp = focus.appPid, focus.windowPid != nil, focus.windowFrame != nil else {
    return .refused("which window holds the keyboard could not be read at the key down")
  }
  guard frontmost == named.pid else { return .refused("the keyboard moved before the key down: pid \(frontmost) is the frontmost application") }
  guard focusedApp == named.pid else { return .refused("the keyboard moved before the key down: pid \(focusedApp) is the focused application") }
  let moved = "the keyboard moved before the key down: the focused window is not the named one"
  guard let title = named.title else { return .refused("the named window's title was not read") }
  let hold = focusHold(named: named, title: title, focus: focus)
  switch hold {
  case .window: return .open
  case .sheet(let frame):
    // Through a sheet, the sheet must still be the front layer-0 window, read fresh after the focus, as the gate's
    // `frontHolds` judges it (HIGH review P1-1); one unread is the front lost too.
    guard let read = front(), frontHolds(read, named: named, hold: hold) else { return .frontLost }
    return .openThroughSheet(frame)
  case .unread(let what): return .refused("\(what) could not be read at the key down")
  case .other: return .refused(moved)
  }
}

/// Posts `units` in order through `post`, `gate` checked before each unit, `keyDown` immediately before each key down,
/// and `pause` after each event: aborted when the gate or the key-down check finds the front lost, refused with its
/// reason when either refuses, nothing posted from there on but a stopped unit's modifier releases (its events after
/// its key up), so no modifier stays held; eventFailed when an event could not be made; the first key down's post
/// stamped on `unixNow`, after its check.
///
/// The key-down check narrows the window in which the keys can reach another window to the key down itself: global HID
/// posting leaves a window there that no check can close, a key holder that changes after the last check and before
/// the event is delivered. What bounds it is a fresh frontmost read (the run loop serviced, the notification and the
/// workspace agreeing) and Accessibility's focused-application and focused-window read (pid, bounds and title), taken at
/// each key down, immediately before it.
func postKeystrokeUnits(_ units: [[KeyEvent]], gate: () -> KeystrokeGate, keyDown: () -> KeystrokeGate = { .open },
                        post: (KeyEvent) -> Bool, pause: () -> Void = { usleep(250) },
                        unixNow: () -> Int64 = unixMilliseconds) -> KeystrokeSend {
  var send = KeystrokeSend(outcome: .posted)
  // A check that opened through the named window's sheet records the sheet's frame (ruling 1383).
  func noteSheet(_ result: KeystrokeGate) {
    if case .openThroughSheet(let frame) = result, !send.throughSheet.contains(frame) { send.throughSheet.append(frame) }
  }
  for unit in units {
    let opened = gate()
    switch opened {
    case .open, .openThroughSheet: noteSheet(opened)
    case .frontLost: send.outcome = .aborted; return send
    case .refused(let why): send.outcome = .refused(why); return send
    }
    for spec in unit {
      if spec.kind == .down {
        // Anything but open stops the send, the front lost included (HIGH review P1-1).
        let checked = keyDown()
        let stopped: KeystrokeSend.Outcome?
        switch checked {
        case .open, .openThroughSheet: stopped = nil
        case .frontLost: stopped = .aborted
        case .refused(let why): stopped = .refused(why)
        }
        if let stopped {
          let releases = unit.lastIndex { $0.kind == .up }.map { unit[($0 + 1)...] } ?? []
          for release in releases where release.kind == .flags || release.kind == .restore { _ = post(release) }
          send.outcome = stopped
          return send
        }
        noteSheet(checked)
      }
      // The first key down: the event the engine's intervention monitor sees (interventionEventMask has no
      // flags-changed, which a typed unit opens with).
      let first = send.sentAt == nil && spec.kind == .down
      let at = first ? unixNow() : 0
      guard post(spec) else { send.outcome = .eventFailed; return send }
      if first { send.sentAt = at; send.sentDoneAt = unixNow() }
      pause()
    }
  }
  return send
}

/// The keystroke's answer once its units were sent, and the status it exits with: every unit posted (0, with `size`),
/// the front lost at a gate (`aborted`, 4), refused at a gate (`refused`, its reason, 6), each with the post time, the
/// unit count and the send's times when any event went; an event that could not be made (5).
func keystrokeAnswer(_ send: KeystrokeSend, report: [String: Any], postedAt: Int64, units: Int, size: [String: Any]) -> (answer: [String: Any], status: Int32) {
  var base = report.merging(["postedAt": Int(postedAt), "units": units]) { $1 }.merging(send.wire) { $1 }
  // The sheet the keys went through (ruling 1383), by its own frame; absent when they went to the named window itself.
  if !send.throughSheet.isEmpty { base["throughSheet"] = send.throughSheet.map(rectWire) }
  switch send.outcome {
  case .posted: return (base.merging(size) { $1 }, 0)
  case .aborted: return (base.merging(["aborted": true]) { $1 }, 4)
  case .refused(let why): return (base.merging(["refused": why]) { $1 }, 6)
  case .eventFailed: return (["error": "a key event could not be created"], 5)
  }
}

/// This machine as the VM it is: its platform UUID and its boot time, in whole seconds.
struct MachineIdentity: Equatable {
  let platformUuid: String
  let bootSeconds: Int
}

/// Why the keystroke probe may not post here, or nil where it may (ruling 1392). A stray key on a hosted VM reaches
/// nobody; on a person's Mac it reaches whatever they are typing into. So the probe posts only on the GitHub-hosted VM
/// its runner record (`record`: the bytes of the record setup writes, nil when there is none) was written on, in that
/// boot, the binding the harness's hosted-only writes need (scripts/hosted-sittings/runner.mjs bindRecord): a record of
/// kind github-hosted whose vm.platformUuid and vm.bootedAt are this machine's (`here`, nil when unread). The probe is
/// started through LaunchServices, which hands it none of the harness's environment, so the bound record is the marker.
func keystrokeVenueRefusal(record: Data?, here: MachineIdentity?) -> String? {
  let refused = { (why: String) in "the keystroke probe posts only on the GitHub-hosted VM its runner record names (ruling 1392): \(why); nothing was sent" }
  guard let record else { return refused("no runner record on this machine") }
  let parsed = (try? JSONSerialization.jsonObject(with: record)) as? [String: Any]
  let vm = parsed?["vm"] as? [String: Any]
  let fractional = ISO8601DateFormatter(), whole = ISO8601DateFormatter()
  fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
  guard parsed?["kind"] as? String == "github-hosted", let uuid = vm?["platformUuid"] as? String, let booted = vm?["bootedAt"] as? String,
        let bootedAt = fractional.date(from: booted) ?? whole.date(from: booted) else {
    return refused("not a hosted runner's record")
  }
  guard let here else { return refused("this machine's identity (its platform UUID and boot time) could not be read") }
  guard uuid == here.platformUuid, Int(bootedAt.timeIntervalSince1970) == here.bootSeconds else {
    return refused("the record was written on another VM or in another boot")
  }
  return nil
}

/// This machine's identity as the harness reads it (runner.mjs vmIdentity): IOPlatformExpertDevice's platform UUID and
/// kern.boottime's seconds; nil when either cannot be read.
func machineIdentity() -> MachineIdentity? {
  let service = IOServiceGetMatchingService(kIOMainPortDefault, IOServiceMatching("IOPlatformExpertDevice"))
  guard service != 0 else { return nil }
  defer { IOObjectRelease(service) }
  guard let uuid = IORegistryEntryCreateCFProperty(service, kIOPlatformUUIDKey as CFString, kCFAllocatorDefault, 0)?.takeRetainedValue() as? String else { return nil }
  var boot = timeval(), size = MemoryLayout<timeval>.size, mib: [Int32] = [CTL_KERN, KERN_BOOTTIME]
  guard sysctl(&mib, 2, &boot, &size, nil, 0) == 0, boot.tv_sec > 0 else { return nil }
  return MachineIdentity(platformUuid: uuid, bootSeconds: Int(boot.tv_sec))
}

/// The venue check as the probe runs it: the runner record under the home setup writes it to
/// (runner.mjs RUNNER_RECORD_IN_HOME), against this machine's identity.
func liveKeystrokeVenueRefusal() -> String? {
  let path = (NSHomeDirectory() as NSString).appendingPathComponent(".local/share/cua-hosted/runner.json")
  return keystrokeVenueRefusal(record: FileManager.default.contents(atPath: path), here: machineIdentity())
}

extension Probe {
  /// `keystroke …`: exits 0 when every unit was posted, 4 when the front window is not the named one, nor the sheet on it
  /// through which it holds the keyboard (before or between units), 5 when the layout or an event could not be made, the
  /// mode cannot key the text or a key spec is unknown or malformed, 6 when a gate refused because the named window is
  /// not shown to hold the keyboard (`keystrokeGate`) or off the hosted VM its runner record names (`venue`,
  /// keystrokeVenueRefusal: before the wait, nothing read or sent), 64 on a usage error.
  static func keystroke(_ arguments: [String], venue: () -> String? = liveKeystrokeVenueRefusal) -> Int32 {
    let request: KeystrokeRequest
    do { request = try KeystrokeRequest.parse(arguments) } catch { return emit(["error": error.message], status: 64) }
    if let refused = venue() { return emit(["refused": refused], status: 6) }
    // Key specs need no layout: one press_key refuses is refused at once, with press_key's reason, before the wait.
    if request.mode == .keySpecs {
      do { _ = try keySpecUnits(request.text) } catch {
        let why = (error as? EngineError)?.message ?? "\(error)"
        return emit(["error": "\(why); nothing was sent", "mode": request.mode.rawValue], status: 5)
      }
    }
    // Activations from here on are applied as the gate services the main run loop (freshFrontmost).
    let activated = FrontmostApp(center: NSWorkspace.shared.notificationCenter, initial: NSWorkspace.shared.frontmostApplication?.processIdentifier)
    if let at = request.at { while unixMilliseconds() < at { usleep(1_000) } }
    guard let layout = KeyLayout.current() else { return emit(["error": "Unable to get the current keyboard layout."], status: 5) }
    guard let units = keystrokeUnits(request.text, mode: request.mode, press: layout.press(for:)) else {
      let why = request.mode == .ansiKeys ? "the fixed ANSI key table cannot key every character of the text without a modifier"
        : "the current layout cannot key every character of the text with key codes alone"
      return emit(["error": "\(why); nothing was sent", "layout": layout.layoutID, "mode": request.mode.rawValue], status: 5)
    }
    // The current layout is reported in every mode, though ANSI keys and key specs never consult it.
    var report: [String: Any] = ["pid": Int(getpid()), "layout": layout.layoutID, "mode": request.mode.rawValue, "presses": pressesWire(units)]
    if request.mode == .keySpecs { report.merge(["keys": request.text, "flagsChanged": flagsChangedWire(units)]) { $1 } }
    let poster = EventPoster.toHIDTap()
    let postedAt = unixMilliseconds()
    let size: [String: Any] = request.mode == .keySpecs ? [:] : ["chars": request.text.utf16.count]
    // The named window's title, read once from its application's windows before anything is sent (r5 item 1), and the
    // one the harness selected (ruling 1362: its hash, `--user-title-hash`).
    let listed = attribute(prepare(AXUIElementCreateApplication(request.pid)), kAXWindowsAttribute).map {
      elementList($0).map { window -> (frame: CGRect?, title: String?) in (frame(of: window), stringAttribute(window, kAXTitleAttribute)) }
    }
    let title: String
    switch selectedWindowTitle(listed, bounds: request.bounds, titleHash: request.titleHash) {
    case .success(let read): title = read
    case .failure(let refusal):
      let (answer, status) = keystrokeAnswer(KeystrokeSend(outcome: .refused(refusal.message)), report: report, postedAt: postedAt, units: units.count, size: size)
      return emit(answer, status: status)
    }
    let named = NamedWindow(pid: request.pid, bounds: request.bounds, title: title)
    let engine = runsFrom(bundle: (Bundle.main.bundlePath as NSString).resolvingSymlinksInPath, path: executablePath)
    let focus = liveFocusSource()
    // The front window the named one, or the sheet on it through which it holds the keyboard (ruling 1383), judged as
    // the gate judges it (`frontHolds` by `focusHold`), once its title is bound and before anything is sent.
    let windowHeld = { frontWindow().map { frontHolds($0, named: named, hold: focusHold(named: named, title: title, focus: focus.reading())) } ?? false }
    // Awaiting the front (#654), the named window's application must be the frontmost one too, read fresh as the gate
    // reads it: the window list alone can put the named window first while another application holds the keyboard
    // (the hosted cell's first run, 47640087848: every probe refused at its gate with TextEdit frontmost).
    // The frontmost read first, the cheaper one: the window list and Accessibility only once it names the app, so the
    // poll keeps pace with an app in front for some tens of milliseconds (#654's gaps, 13-176 ms hosted).
    let frontHeld = {
      (request.awaitFrontMs == nil || freshFrontmost(service: serviceMainRunLoop, notified: { activated.pid },
                                                     property: { NSWorkspace.shared.frontmostApplication?.processIdentifier }) == request.pid)
        && windowHeld()
    }
    guard awaitFront(request.awaitFrontMs, now: unixMilliseconds, sleep: { usleep(500) }, holds: frontHeld) else {
      if let bound = request.awaitFrontMs { return emit(["error": "the named window did not come in front within \(bound) ms; nothing was sent"], status: 4) }
      return emit(["error": "the front window is not the named one; nothing was sent"], status: 4)
    }
    if request.awaitFrontMs != nil, let after = request.afterFrontMs { usleep(UInt32(after) * 1000) }  // the gates read again after it
    let send = postKeystrokeUnits(units, gate: {
      // The frontmost application first, then the window list and Accessibility's focus, synchronous queries that must
      // agree with it (freshFrontmost).
      let frontmost = freshFrontmost(service: serviceMainRunLoop, notified: { activated.pid },
                                     property: { NSWorkspace.shared.frontmostApplication?.processIdentifier })
      let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]]
      return keystrokeGate(named: named, windows: windows, isEngine: engine, bundleId: { NSRunningApplication(processIdentifier: $0)?.bundleIdentifier },
                           focus: focus.reading(), frontmost: frontmost)
    }, keyDown: {
      // Immediately before each key down: the frontmost application fresh, then Accessibility's focused window.
      let frontmost = freshFrontmost(service: serviceMainRunLoop, notified: { activated.pid },
                                     property: { NSWorkspace.shared.frontmostApplication?.processIdentifier })
      return keyDownCheck(named: named, frontmost: frontmost, focus: focus.reading(), front: { frontWindow() })
    }, post: poster.post)
    let (answer, status) = keystrokeAnswer(send, report: report, postedAt: postedAt, units: units.count, size: size)
    return emit(answer, status: status)
  }
}
