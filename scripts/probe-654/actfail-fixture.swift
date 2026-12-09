// #654 phase 2(a) spike only (probe/654-activation-failed, never for merge): an AppKit app that counts every left mouse
// down and up its process sees, and what reaches its one control, so the harness can tell how many mouse pairs route 3's
// failed guard and route 4's fallback deliver to one pid. Built by actfail-hosted.mjs into a throwaway .app bundle.
//
//   ActFail --log <file> --mode plain|floating|utility|ontop|raise-once|raise-hold|steal --activation-point button|titlebar [--first-mouse yes] [--x <n> --y <n>]
//
//   plain     an ordinary titled window
//   floating  the window at NSWindow.Level.floating and kept on screen when inactive: route 3's guard reads it in front of
//             the person's window on every sample and times out ("did not stay behind ... within 1 s")
//   steal     the app activates itself for real when it becomes active while another app is frontmost (the fake
//             activation's subtype 1 is enough): route 3's guard sees it come to the front
//   --activation-point  what the window answers for AXActivationPoint: the control's centre (a control, so route 3 plans
//             its inert click outside the frame) or a point in the title bar (inert chrome, so route 3 clicks there)
//
// Log lines (JSON, Unix ms `t`): ready {frame, target} in global top-left coordinates; event {kind: down|up, level:
// process|view, inside, windowNumber, active}; appkit {subtype}; active {state: become|resign}.
import AppKit
import Foundation

guard ProcessInfo.processInfo.environment["RUNNER_ENVIRONMENT"] == "github-hosted" || ProcessInfo.processInfo.environment["ACTFAIL_ANY_HOST"] == "1" else {
  fputs("hosted runners only\n", stderr)
  exit(2)
}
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
let activationPointMode = options["activation-point"] ?? "button"
let logPath = options["log"] ?? "/tmp/actfail-fixture.jsonl"
FileManager.default.createFile(atPath: logPath, contents: nil)
let logHandle = FileHandle(forWritingAtPath: logPath)!
func unixMs() -> Double { (Date().timeIntervalSince1970 * 1000).rounded() }
func log(_ object: [String: Any]) {
  var line = object
  line["t"] = unixMs()
  if let data = try? JSONSerialization.data(withJSONObject: line) { logHandle.write(data + Data("\n".utf8)) }
}
func primaryHeight() -> CGFloat { NSScreen.screens.first?.frame.height ?? 0 }
/// A Cocoa screen rect in global top-left coordinates (AX's and CGEvent's).
func topLeft(_ r: NSRect) -> [String: Double] {
  ["x": Double(r.minX), "y": Double(primaryHeight() - r.maxY), "width": Double(r.width), "height": Double(r.height)]
}

final class TargetView: NSView {
  override func acceptsFirstMouse(for event: NSEvent?) -> Bool { options["first-mouse"] == "yes" }
  override func mouseDown(with event: NSEvent) { log(["event": "view", "kind": "down", "active": NSApp.isActive]) }
  override func mouseUp(with event: NSEvent) { log(["event": "view", "kind": "up", "active": NSApp.isActive]) }
  override func draw(_ dirtyRect: NSRect) { NSColor.systemTeal.setFill(); bounds.fill() }
  override func isAccessibilityElement() -> Bool { true }
  override func accessibilityRole() -> NSAccessibility.Role? { .button }
  override func accessibilityLabel() -> String? { "Target" }
  override func accessibilityPerformPress() -> Bool { log(["event": "axpress"]); return true }
}

final class FixtureWindow: NSWindow {
  var target: TargetView?
  override func accessibilityActivationPoint() -> NSPoint {
    if activationPointMode == "titlebar" { return NSPoint(x: frame.minX + 120, y: frame.maxY - 12) }
    guard let target else { return super.accessibilityActivationPoint() }
    let inWindow = target.convert(NSPoint(x: target.bounds.midX, y: target.bounds.midY), to: nil)
    return convertPoint(toScreen: inWindow)
  }
}

/// The utility panel (`--mode utility`): NSPanel's floating utility window, kept on screen when its app is inactive.
final class FixturePanel: NSPanel {
  var target: TargetView?
  override func accessibilityActivationPoint() -> NSPoint {
    guard let target else { return super.accessibilityActivationPoint() }
    return convertPoint(toScreen: target.convert(NSPoint(x: target.bounds.midX, y: target.bounds.midY), to: nil))
  }
}

final class FixtureApp: NSApplication {
  override func sendEvent(_ event: NSEvent) {
    switch event.type {
    case .leftMouseDown, .leftMouseUp:
      let window = event.windowNumber > 0 ? NSApp.window(withWindowNumber: event.windowNumber) : nil
      let inside = window.map { NSPointInRect(event.locationInWindow, NSRect(origin: .zero, size: $0.frame.size)) }
      log(["event": "process", "kind": event.type == .leftMouseDown ? "down" : "up", "windowNumber": event.windowNumber,
           "inside": inside.map { $0 as Any } ?? NSNull(), "active": NSApp.isActive])
    case .appKitDefined:
      log(["event": "appkit", "subtype": Int(event.subtype.rawValue), "active": NSApp.isActive])
    default:
      break
    }
    super.sendEvent(event)
  }
}

let app = FixtureApp.shared
app.setActivationPolicy(.regular)
let x = CGFloat(Double(options["x"] ?? "") ?? 400), yTop = CGFloat(Double(options["y"] ?? "") ?? 260)
let size = NSSize(width: 480, height: 320)
let contentRect = NSRect(x: x, y: primaryHeight() - yTop - size.height, width: size.width, height: size.height)
let window: NSWindow
if mode == "utility" {
  let panel = FixturePanel(contentRect: contentRect, styleMask: [.titled, .closable, .utilityWindow], backing: .buffered, defer: false)
  panel.isFloatingPanel = true
  window = panel
} else {
  window = FixtureWindow(contentRect: contentRect, styleMask: [.titled, .closable], backing: .buffered, defer: false)
}
window.title = "ActFail \(mode)"
window.isReleasedWhenClosed = false
let content = NSView(frame: NSRect(origin: .zero, size: size))
let target = TargetView(frame: NSRect(x: 140, y: 100, width: 200, height: 120))
content.addSubview(target)
window.contentView = content
(window as? FixtureWindow)?.target = target
(window as? FixturePanel)?.target = target
switch mode {
case "floating": window.level = .floating
case "ontop": window.level = .statusBar  // an always-on-top window above every ordinary and floating one
default: break
}
window.hidesOnDeactivate = false
// raise-once: the window ordered to the front once when the app becomes active while another app is frontmost (an app
// that raises its window on activation); raise-hold: kept ordered to the front for 1.5 s (a raise the guard cannot win).
var raiseTimer: Timer?
let center = NotificationCenter.default
center.addObserver(forName: NSApplication.didBecomeActiveNotification, object: nil, queue: .main) { _ in
  let front = NSWorkspace.shared.frontmostApplication?.processIdentifier
  log(["event": "active", "state": "become", "front": front.map { Int($0) } ?? -1])
  if mode == "raise-once", front != getpid() {
    window.orderFrontRegardless()
    log(["event": "raised"])
  }
  if mode == "raise-hold", front != getpid() {
    let until = Date().addingTimeInterval(1.5)
    raiseTimer?.invalidate()
    raiseTimer = Timer.scheduledTimer(withTimeInterval: 0.02, repeats: true) { timer in
      if Date() > until { timer.invalidate(); return }
      window.orderFrontRegardless()
    }
    log(["event": "raised"])
  }
  if mode == "steal", front != getpid() {
    DispatchQueue.main.async {
      let took = NSRunningApplication.current.activate(options: [.activateIgnoringOtherApps])
      NSApp.activate(ignoringOtherApps: true)
      log(["event": "steal", "answered": took])
    }
  }
}
center.addObserver(forName: NSApplication.didResignActiveNotification, object: nil, queue: .main) { _ in
  log(["event": "active", "state": "resign"])
}
window.orderFrontRegardless()
DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
  let targetRect = window.convertToScreen(target.convert(target.bounds, to: nil))
  log(["event": "ready", "pid": Int(getpid()), "mode": mode, "activationPoint": activationPointMode, "windowNumber": window.windowNumber,
       "frame": topLeft(window.frame), "target": topLeft(targetRect), "level": window.level.rawValue])
}
app.run()
