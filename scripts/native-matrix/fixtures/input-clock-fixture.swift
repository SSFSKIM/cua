// The input-clock gates' AppKit fixture (#695; scripts/native-matrix/input-clock-hosted.mjs): one window behind the
// person's TextEdit with what each engine action under test needs, and modes that raise the window or activate the app
// after the action, so route 3's delivery guard, the after-action watch and #458/#463's pop-up restore have something
// to repair or report.
//
//   input-clock-fixture --log <file> --mode <mode> [--x <n> --y <n>] [--menu-close-ms <n>] [--raise-from-ms <n>]
//                       [--raise-ms <n>] [--raise-every-ms <n>] [--raise-after-ms <n>] [--activation-point inert]
//                       [--latency-critical 1] [--close-after-ms <n>]
//
// The window holds a target view that accepts first mouse (route 3's coordinate click; its AXActivationPoint is its
// centre, so route 3 posts its inert click outside the frame, as the guard-layer fixture's), an NSButton "Press" (the
// element click's AXPress), an NSTextField "Field", first responder (type_text and press_key), and an NSPopUpButton
// "Choice" (#458's pop-up click). Its menu closes itself `--menu-close-ms` after it opens (900 by default).
// `--activation-point inert` (#697): the AXActivationPoint on the content's bare top-right part instead, which a hit-test
// answers as the window, so route 3 clicks it and its shared-mode click holds until the order reads back (#321's hold,
// capped 200 ms after the events under #324's 300 ms ceiling), as TextEdit's and Safari's do.
//
//   plain           nothing more
//   raise-hold      once the app becomes active while another app is in front, ordered to the front every `--raise-every-ms`
//                   (20) from `--raise-from-ms` (0) for `--raise-ms` (1500) after it: from 0, a raise outlasting the
//                   delivery guard's hold, which the guard repairs; from later, raises after the guard has settled, which
//                   the after-action watch repairs
//   popup-raise     the window ordered to the front once, `--raise-after-ms` (60) after the pop-up's menu opens (the
//                   restore's case)
//   popup-activate  the app activated (NSApp.activate) `--raise-after-ms` after the pop-up's menu opens (#463's
//                   `activated` case)
//   steal           #701: once the app becomes active while another app is in front, it activates itself (NSApp.activate)
//                   `--raise-after-ms` (60) after it and again every `--raise-every-ms` (20) for `--raise-ms` (1500)
//                   after the first: an app that takes the front while the person types into theirs
//   person-return   #701: the person's own app (launched under a bundle id of its own): their Return opens a window of
//                   its own, key and in front, closed again `--close-after-ms` (4000) after
//
// Log lines (JSON; `t` Unix ms): ready {pid, frame, target, button, field, popup, activationPoint} in global top-left
// coordinates; view {kind: down|up}; press; menu {state: open|close}; raised; activateCall; active {state: become|resign,
// front}; mouse {x, y, active} for every left mouse down the app dispatches (the engine's and the person's alike);
// key {code} for every key down it dispatches (#701: the person's keys in an app that took the front); opened and closed
// {window} (person-return's window, by its number).
import AppKit
import Foundation

var options: [String: String] = [:]
do {
  let args = Array(CommandLine.arguments.dropFirst())
  var i = 0
  while i + 1 < args.count {
    if args[i].hasPrefix("--") { options[String(args[i].dropFirst(2))] = args[i + 1] }
    i += 2
  }
}
let mode = options["mode"] ?? "plain"
let menuCloseMs = Double(options["menu-close-ms"] ?? "") ?? 900
let raiseFromMs = Double(options["raise-from-ms"] ?? "") ?? 0
let raiseMs = Double(options["raise-ms"] ?? "") ?? 1_500
let raiseEveryMs = Double(options["raise-every-ms"] ?? "") ?? 20
let raiseAfterMs = Double(options["raise-after-ms"] ?? "") ?? 60
let closeAfterMs = Double(options["close-after-ms"] ?? "") ?? 4_000
let inertActivationPoint = options["activation-point"] == "inert"
// #701: `--latency-critical 1` holds a latency-critical activity for the app's life, so its raise timer is not coalesced
// while it is in the background, with no tolerance, and a raise from 0 goes at once: route 3's activation guard meets it
// at its first sample and keeps repairing, which a timer's first raise came too late for (tab-guard, run 49410578746).
// It keeps no delivery guard from settling: raises every 5 ms under it let the guard settle in 23 of 24 rows (run
// 49424558074).
let latencyCritical = options["latency-critical"] == "1"
let activity = latencyCritical
  ? ProcessInfo.processInfo.beginActivity(options: [.userInitiated, .latencyCritical], reason: "input-clock raises") : nil
let logPath = options["log"] ?? "/tmp/input-clock-fixture.jsonl"
FileManager.default.createFile(atPath: logPath, contents: nil)
let logHandle = FileHandle(forWritingAtPath: logPath)!
func log(_ object: [String: Any]) {
  var line = object
  line["t"] = (Date().timeIntervalSince1970 * 1000).rounded()
  if let data = try? JSONSerialization.data(withJSONObject: line) { logHandle.write(data + Data("\n".utf8)) }
}
func primaryHeight() -> CGFloat { NSScreen.screens.first?.frame.height ?? 0 }
func topLeft(_ r: NSRect) -> [String: Double] {
  ["x": Double(r.minX), "y": Double(primaryHeight() - r.maxY), "width": Double(r.width), "height": Double(r.height)]
}

final class TargetView: NSView {
  override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
  override func mouseDown(with event: NSEvent) { log(["event": "view", "kind": "down"]) }
  override func mouseUp(with event: NSEvent) { log(["event": "view", "kind": "up"]) }
  override func draw(_ dirtyRect: NSRect) { NSColor.systemTeal.setFill(); bounds.fill() }
  override func isAccessibilityElement() -> Bool { true }
  override func accessibilityRole() -> NSAccessibility.Role? { .button }
  override func accessibilityLabel() -> String? { "Target" }
}

final class FixtureWindow: NSWindow {
  var target: TargetView?
  override func accessibilityActivationPoint() -> NSPoint {
    // The content's top-right, clear of every control (they end at x 460) and of the person's window at the screen's
    // left, where only the window answers a hit-test.
    if inertActivationPoint, let content = contentView { return convertPoint(toScreen: NSPoint(x: content.bounds.maxX - 60, y: content.bounds.maxY - 60)) }
    guard let target else { return super.accessibilityActivationPoint() }
    return convertPoint(toScreen: target.convert(NSPoint(x: target.bounds.midX, y: target.bounds.midY), to: nil))
  }
}

final class Actions: NSObject, NSMenuDelegate {
  var window: NSWindow?
  var closeTimer: Timer?
  @objc func pressed(_ sender: Any?) { log(["event": "press"]) }
  func menuWillOpen(_ menu: NSMenu) {
    log(["event": "menu", "state": "open"])
    // In the menu's tracking loop: timers in the common modes fire there.
    let close = Timer(timeInterval: menuCloseMs / 1000, repeats: false) { _ in menu.cancelTracking() }
    RunLoop.main.add(close, forMode: .common)
    closeTimer = close
    guard mode == "popup-raise" || mode == "popup-activate" else { return }
    let act = Timer(timeInterval: raiseAfterMs / 1000, repeats: false) { [weak self] _ in
      if mode == "popup-raise" {
        self?.window?.orderFrontRegardless()
        log(["event": "raised"])
      } else {
        log(["event": "activateCall"])
        NSApp.activate(ignoringOtherApps: true)
      }
    }
    RunLoop.main.add(act, forMode: .common)
  }
  func menuDidClose(_ menu: NSMenu) {
    closeTimer?.invalidate()
    log(["event": "menu", "state": "close"])
  }
}

let app = NSApplication.shared
app.setActivationPolicy(.regular)
let actions = Actions()
let x = CGFloat(Double(options["x"] ?? "") ?? 220), yTop = CGFloat(Double(options["y"] ?? "") ?? 120)
let size = NSSize(width: 580, height: 420)
let window = FixtureWindow(contentRect: NSRect(x: x, y: primaryHeight() - yTop - size.height, width: size.width, height: size.height),
                           styleMask: [.titled, .closable], backing: .buffered, defer: false)
window.title = "Input clock \(mode)"
window.isReleasedWhenClosed = false
window.hidesOnDeactivate = false
let content = NSView(frame: NSRect(origin: .zero, size: size))
// Everything in the window's right part, clear of the person's TextEdit window the gate places at its left.
let target = TargetView(frame: NSRect(x: 200, y: 260, width: 220, height: 110))
let button = NSButton(title: "Press", target: actions, action: #selector(Actions.pressed(_:)))
button.frame = NSRect(x: 200, y: 200, width: 120, height: 32)
let field = NSTextField(frame: NSRect(x: 200, y: 140, width: 260, height: 24))
field.placeholderString = "Field"
field.setAccessibilityLabel("Field")
let popup = NSPopUpButton(frame: NSRect(x: 200, y: 80, width: 180, height: 28), pullsDown: false)
popup.addItems(withTitles: ["One", "Two", "Three"])
popup.setAccessibilityLabel("Choice")
popup.menu?.delegate = actions
for view in [target, button, field, popup] as [NSView] { content.addSubview(view) }
window.contentView = content
window.target = target
actions.window = window
window.initialFirstResponder = field

var raiseTimer: Timer?
/// #701: when the steal mode last activated the app itself; a become right after it is that activation's own.
var lastStealAt: Date?
let center = NotificationCenter.default
center.addObserver(forName: NSApplication.didBecomeActiveNotification, object: nil, queue: .main) { _ in
  let front = NSWorkspace.shared.frontmostApplication?.processIdentifier
  log(["event": "active", "state": "become", "front": front.map { Int($0) } ?? -1])
  if mode == "steal" {
    // #701: a become just after the app's own activation is that activation taking the front (logged `stolen`), which
    // the workspace may still report as the person's app: it schedules nothing, or each steal would set off the next.
    if let at = lastStealAt, Date().timeIntervalSince(at) < 0.2 {
      log(["event": "active", "state": "stolen"])
      return
    }
    guard front != getpid() else { return }
    // The app's own activations, the first `raiseAfterMs` after the click's, then every `raiseEveryMs` to `raiseMs`.
    var at = raiseAfterMs
    while at <= raiseAfterMs + raiseMs {
      let steal = Timer(timeInterval: at / 1000, repeats: false) { _ in
        log(["event": "activateCall"])
        lastStealAt = Date()
        NSApp.activate(ignoringOtherApps: true)
      }
      steal.tolerance = 0
      RunLoop.main.add(steal, forMode: .common)
      at += max(raiseEveryMs, 1)
    }
    return
  }
  guard front != getpid(), mode == "raise-hold" else { return }
  let from = Date().addingTimeInterval(raiseFromMs / 1000), until = from.addingTimeInterval(raiseMs / 1000)
  raiseTimer?.invalidate()
  var raises = 0
  // Under `--latency-critical`, a raise from 0 goes at once as well, so route 3's activation guard meets it at its first
  // sample rather than settling on it before the timer's first raise.
  if latencyCritical && raiseFromMs == 0 {
    window.orderFrontRegardless()
    raises += 1
  }
  let timer = Timer(timeInterval: raiseEveryMs / 1000, repeats: true) { timer in
    let now = Date()
    if now > until { timer.invalidate(); log(["event": "raised", "count": raises]); return }
    guard now >= from else { return }
    window.orderFrontRegardless()
    raises += 1
  }
  if latencyCritical { timer.tolerance = 0 }
  RunLoop.main.add(timer, forMode: .common)
  raiseTimer = timer
}
center.addObserver(forName: NSApplication.didResignActiveNotification, object: nil, queue: .main) { _ in
  log(["event": "active", "state": "resign"])
}
// Every left mouse down the app dispatches, at its global top-left point: which of them was the person's (#697).
_ = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown]) { event in
  let p = event.cgEvent?.location ?? .zero  // global, top-left: the event's own point, the engine's posted ones included
  log(["event": "mouse", "x": Double(p.x), "y": Double(p.y), "active": NSApp.isActive])
  return event
}
// #701: every key down the app dispatches (the person's keys in an app that took the front), and person-return's window
// opened on Return.
var opened: [NSWindow] = []
_ = NSEvent.addLocalMonitorForEvents(matching: [.keyDown]) { event in
  log(["event": "key", "code": Int(event.keyCode)])
  if mode == "person-return" && event.keyCode == 36 {
    let frame = window.frame.offsetBy(dx: 30, dy: -30)
    let new = NSWindow(contentRect: window.contentRect(forFrameRect: frame), styleMask: [.titled, .closable], backing: .buffered, defer: false)
    new.title = "Opened \(opened.count + 1)"
    new.isReleasedWhenClosed = false
    new.hidesOnDeactivate = false
    new.makeKeyAndOrderFront(nil)
    opened.append(new)
    log(["event": "opened", "window": new.windowNumber])
    DispatchQueue.main.asyncAfter(deadline: .now() + closeAfterMs / 1000) {
      log(["event": "closed", "window": new.windowNumber])
      new.close()
    }
    return nil
  }
  return event
}
window.orderFrontRegardless()
window.makeFirstResponder(field)
DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
  let screen = { (view: NSView) in topLeft(window.convertToScreen(view.convert(view.bounds, to: nil))) }
  let point = window.accessibilityActivationPoint()
  log(["event": "ready", "pid": Int(getpid()), "mode": mode, "frame": topLeft(window.frame), "target": screen(target),
       "button": screen(button), "field": screen(field), "popup": screen(popup),
       "activationPoint": ["x": Double(point.x), "y": Double(primaryHeight() - point.y)]])
}
app.run()
