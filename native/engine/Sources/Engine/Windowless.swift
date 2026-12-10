import ApplicationServices
import Foundation

// A running app with no window (#659; the Decision Log's #659 entry, which amends ruling 1290). An app the primary-window
// pick (Skyshot.swift's `primaryWindow`, Finder's desktop skipped) finds no window for is observed as it is, with no
// reopen and no wait: the observation walks its menu bar alone, takes no screenshot (`screenshotOmitted: "noWindow"`),
// and its Skyshot's `window` carries no title or frame and the placement "noWindow", which the service prints as one line
// naming the remedy, opening a window through the menu bar (src/services/engine/render.mjs). A declared difference from
// the vendor, which reopens a running app it reads as windowless and fails `timeoutReached` when no window comes within
// 5 s. The order of the preparation is kept: a failed read is retried, and an absence asks Placement.swift's
// another-Space check first, so an app whose windows are all on another Space is still refused `windowOnAnotherSpace`;
// a minimized-only app has a window (its minimized one) and keeps Minimized.swift's rule. An app the observation
// launches is still waited for; one that shows no window within the wait is observed windowless too.
//
// The menu bar works on the handle (an element click, a secondary action; the menu record holds route 3's activation as
// for any app). Everything aimed at a window is refused before anything is sent, naming the remedy: a click, scroll or
// drag at a point, keys, typed text and pastes. Keys matter most: posted to a windowless app they reach whatever holds
// its focus, which for Finder is the desktop, where type-select or ⌘⌫ would act on the person's icons. Element methods
// need no rule: a windowless observation numbers only menu-bar elements.

/// The reason a requested screenshot was not taken for an app with no window, as the Skyshot and the result's meta carry
/// it; the Skyshot's `window.placement` too.
let noWindowReason = "noWindow"

/// The refusal of input that needs a window, for an app that has none; `what` names the input ("keys", "a scroll").
func noOpenWindow(app: String, what: String) -> EngineError {
  EngineError(name: "noWindowsAvailable", "\(app) has no open window, so there is nowhere for \(what) to go; nothing was sent. Open a window through its menu bar (getAXState lists it), then observe again.")
}

/// Keys, typed text and pastes (`what`) checked against the app's primary window, picked once as the observation picks
/// it: refused when it reads minimized (Minimized.swift), when it is on another Space or, with none to read, when the
/// app's windows are (#664, Placement.swift), and when the app has no window at all (#659). Called after the intervention
/// guard and the forbidden check, before anything is posted, the pasteboard included. An app with a window whose focus
/// is on Finder's desktop is refused too (`refuseKeysToTheDesktop`).
/// `spaceCheck` stands in for the live another-Space check (a test's).
func refuseKeyboardInput(application: AXUIElement, pid: pid_t, app: String, what: String, ax: AXOps = .live,
                         spaceCheck: ((AXUIElement?) throws -> Void)? = nil) throws {
  let window = primaryWindow(of: application, ax: ax)
  try refuseMinimizedKeyboardInput(window: window, app: app, ax: ax)
  try (spaceCheck ?? { try refuseKeysOnAnotherSpace(window: $0, pid: pid, app: app) })(window)
  if window == nil { throw noOpenWindow(app: app, what: what) }
  try refuseKeysToTheDesktop(application: application, app: app, what: what, ax: ax)
}

/// The observation's last window read, which it commits to: a window; a confirmed absence, asked `absentRefusal` first
/// (an app whose windows moved to another Space since the preparation is refused, not reported windowless) and then
/// nil, the windowless observation; a read that failed, `noWindowsAvailable` as before #659, never a windowless claim.
func committedWindow(_ read: WindowRead, absentRefusal: () -> EngineError?) throws -> AXUIElement? {
  switch read {
  case .window(let window): return window
  case .absent:
    if let refusal = absentRefusal() { throw refusal }
    return nil
  case .failed: throw EngineError(name: "noWindowsAvailable", "noWindowsAvailable")
  }
}

/// Keys go to the focused element's process, so when Finder's desktop holds the app's focus (its focused window is the
/// desktop) they act on the desktop's icons whatever other window the app has: refused, naming the remedy.
func refuseKeysToTheDesktop(application: AXUIElement, app: String, what: String, ax: AXOps) throws {
  guard let focused = ax.element(application, kAXFocusedWindowAttribute), isDesktop(role: ax.role(focused)) else { return }
  throw EngineError(name: "noWindowsAvailable", "\(app)'s desktop has the keyboard focus, so \(what) would act on the desktop's icons; nothing was sent. Open a window through its menu bar (getAXState lists it), or ask the user to click in one, then observe again.")
}

/// The Skyshot's `window` for an app with no window: no title, no frame, the app's pid, and the placement "noWindow".
func windowlessWire(pid: pid_t) -> [String: Any] {
  ["title": NSNull(), "frame": NSNull(), "pid": Int(pid), "placement": noWindowReason]
}
