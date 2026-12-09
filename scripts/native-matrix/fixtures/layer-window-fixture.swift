// The guard-layer gate's AppKit fixture (#654 phase 2(a); scripts/native-matrix/guard-layer-hosted.mjs): one window,
// placed in a chosen layer or made to raise itself, with one control. It logs every left mouse down and up its process
// sees (inside its window or not) and what reaches the control, so the gate can count deliveries at the pid.
//
//   layer-window-fixture --log <file> --mode <mode> [--x <n> --y <n>]
//
//   plain       an ordinary titled window
//   floating    NSWindow.Level.floating, kept on screen when the app is inactive
//   utility     an NSPanel utility window (`isFloatingPanel`), kept on screen when inactive
//   ontop       NSWindow.Level.statusBar, above every ordinary and floating window (an always-on-top window)
//   raise-once  ordinary; ordered to the front once when the app becomes active while another app is frontmost
//   raise-hold  ordinary; kept ordered to the front for 1.5 s when it becomes active so (a raise outlasting the repairs)
//   rise        ordinary; moved to the floating level when it becomes active so, back to the ordinary level when it
//               resigns (a window the activation moves up a layer)
//
// The control accepts first mouse, so route 3's click can reach it at all. Its AXActivationPoint is the control's
// centre: a control, so route 3 posts its inert click outside the frame rather than a click at the point.
//
// Log lines (JSON, Unix ms `t`): ready {pid, frame, target, level} in global top-left coordinates; process {kind:
// down|up, inside, active}; view {kind}; appkit {subtype}; active {state: become|resign}; raised; level {level}.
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
let logPath = options["log"] ?? "/tmp/layer-window-fixture.jsonl"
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

func activationPoint(_ window: NSWindow, _ target: TargetView?) -> NSPoint? {
  guard let target else { return nil }
  return window.convertPoint(toScreen: target.convert(NSPoint(x: target.bounds.midX, y: target.bounds.midY), to: nil))
}

final class FixtureWindow: NSWindow {
  var target: TargetView?
  override func accessibilityActivationPoint() -> NSPoint { activationPoint(self, target) ?? super.accessibilityActivationPoint() }
}

final class FixturePanel: NSPanel {
  var target: TargetView?
  override func accessibilityActivationPoint() -> NSPoint { activationPoint(self, target) ?? super.accessibilityActivationPoint() }
}

final class FixtureApp: NSApplication {
  override func sendEvent(_ event: NSEvent) {
    switch event.type {
    case .leftMouseDown, .leftMouseUp:
      let window = event.windowNumber > 0 ? NSApp.window(withWindowNumber: event.windowNumber) : nil
      let inside = window.map { NSPointInRect(event.locationInWindow, NSRect(origin: .zero, size: $0.frame.size)) }
      log(["event": "process", "kind": event.type == .leftMouseDown ? "down" : "up", "inside": inside.map { $0 as Any } ?? NSNull(), "active": NSApp.isActive])
    case .appKitDefined:
      log(["event": "appkit", "subtype": Int(event.subtype.rawValue)])
    default:
      break
    }
    super.sendEvent(event)
  }
}

let app = FixtureApp.shared
app.setActivationPolicy(.regular)
let x = CGFloat(Double(options["x"] ?? "") ?? 400), yTop = CGFloat(Double(options["y"] ?? "") ?? 300)
let size = NSSize(width: 480, height: 320)
let contentRect = NSRect(x: x, y: primaryHeight() - yTop - size.height, width: size.width, height: size.height)
let target = TargetView(frame: NSRect(x: 140, y: 100, width: 200, height: 120))
let window: NSWindow
if mode == "utility" {
  let panel = FixturePanel(contentRect: contentRect, styleMask: [.titled, .closable, .utilityWindow], backing: .buffered, defer: false)
  panel.isFloatingPanel = true
  panel.target = target
  window = panel
} else {
  let plain = FixtureWindow(contentRect: contentRect, styleMask: [.titled, .closable], backing: .buffered, defer: false)
  plain.target = target
  window = plain
}
window.title = "Layer \(mode)"
window.isReleasedWhenClosed = false
window.hidesOnDeactivate = false
let content = NSView(frame: NSRect(origin: .zero, size: size))
content.addSubview(target)
window.contentView = content
switch mode {
case "floating": window.level = .floating
case "ontop": window.level = .statusBar
default: break
}
var raiseTimer: Timer?
let center = NotificationCenter.default
center.addObserver(forName: NSApplication.didBecomeActiveNotification, object: nil, queue: .main) { _ in
  let front = NSWorkspace.shared.frontmostApplication?.processIdentifier
  log(["event": "active", "state": "become", "front": front.map { Int($0) } ?? -1])
  guard front != getpid() else { return }
  switch mode {
  case "raise-once":
    window.orderFrontRegardless()
    log(["event": "raised"])
  case "raise-hold":
    let until = Date().addingTimeInterval(1.5)
    raiseTimer?.invalidate()
    raiseTimer = Timer.scheduledTimer(withTimeInterval: 0.02, repeats: true) { timer in
      if Date() > until { timer.invalidate(); return }
      window.orderFrontRegardless()
    }
    log(["event": "raised"])
  case "rise":
    window.level = .floating
    log(["event": "level", "level": window.level.rawValue])
  default:
    break
  }
}
center.addObserver(forName: NSApplication.didResignActiveNotification, object: nil, queue: .main) { _ in
  log(["event": "active", "state": "resign"])
  if mode == "rise" {
    window.level = .normal
    log(["event": "level", "level": window.level.rawValue])
  }
}
window.orderFrontRegardless()
DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
  log(["event": "ready", "pid": Int(getpid()), "mode": mode, "frame": topLeft(window.frame),
       "target": topLeft(window.convertToScreen(target.convert(target.bounds, to: nil))), "level": window.level.rawValue])
}
app.run()
