// The refusal-watch gates' fixture (#671; scripts/native-matrix/refusal-watch-hosted.mjs), ported unchanged in behaviour
// from #671's spike (branch probe/671-steal-after-guard): an AppKit app with one real NSButton, which activates itself
// for real when it believes it became active while another app is frontmost (`steal`), so route 3's guard often sees it
// come to the front and refuses, and the app then takes the front again; `plain` does nothing on activation and
// `raise-once` orders its window front once. It logs, each line stamped `t` (Unix ms) and `u` (uptime ms, the clock the
// engine stamps its posted events with):
//
//   dequeue   every left mouse down and up and every AppKit-defined subtype 1/2 that NSApplication.nextEvent hands out
//             (the run loop's and any tracking loop's), with `depth`: how many sendEvent calls it was dequeued inside
//   process   NSApplication.sendEvent's left downs and ups; `window`: NSWindow.sendEvent's, with the window key or not
//   discard   NSApplication/NSWindow.discardEvents(matching:before:) calls, their mask
//   view      the button's mouseDown (its tracking loop starts), `trackEnd` (the loop returned), `action` (it fired)
//   watchdog  the tracking loop held a down with no up for 1.5 s: an up posted into the fixture's own queue to free it
//   active    become/resign; steal {delayMs}: the fixture's own activation call
//
//   steal-fixture --log <file> --mode plain|steal|raise-once [--steal-delay <ms>] [--first-mouse yes] [--x <n> --y <n>]
//
// `--steal-delay 0` (the default) activates on the next main-queue turn after didBecomeActive, as #654's fixture did.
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
let stealDelayMs = Double(options["steal-delay"] ?? "") ?? 0
let firstMouse = options["first-mouse"] == "yes"
let logPath = options["log"] ?? "/tmp/steal-fixture.jsonl"
FileManager.default.createFile(atPath: logPath, contents: nil)
let logHandle = FileHandle(forWritingAtPath: logPath)!
func uptimeMs() -> Double { Double(DispatchTime.now().uptimeNanoseconds) / 1e6 }
func log(_ object: [String: Any]) {
  var line = object
  line["t"] = Date().timeIntervalSince1970 * 1000
  line["u"] = uptimeMs()
  if let data = try? JSONSerialization.data(withJSONObject: line) { logHandle.write(data + Data("\n".utf8)) }
}
func primaryHeight() -> CGFloat { NSScreen.screens.first?.frame.height ?? 0 }
func topLeft(_ r: NSRect) -> [String: Double] {
  ["x": Double(r.minX), "y": Double(primaryHeight() - r.maxY), "width": Double(r.width), "height": Double(r.height)]
}
func kindOf(_ event: NSEvent) -> String? {
  switch event.type {
  case .leftMouseDown: return "down"
  case .leftMouseUp: return "up"
  case .appKitDefined where event.subtype.rawValue == 1 || event.subtype.rawValue == 2: return "st\(event.subtype.rawValue)"
  default: return nil
  }
}

var sendDepth = 0
var trackingSince: Double?
var trackingWindow = 0

final class TargetButton: NSButton {
  override func acceptsFirstMouse(for event: NSEvent?) -> Bool { firstMouse }
  override func mouseDown(with event: NSEvent) {
    log(["event": "view", "kind": "down", "active": NSApp.isActive, "key": window?.isKeyWindow ?? false, "eu": event.timestamp * 1000])
    trackingSince = uptimeMs()
    trackingWindow = window?.windowNumber ?? 0
    super.mouseDown(with: event)
    trackingSince = nil
    log(["event": "view", "kind": "trackEnd", "active": NSApp.isActive])
  }
  override func mouseUp(with event: NSEvent) {
    log(["event": "view", "kind": "up", "eu": event.timestamp * 1000])
    super.mouseUp(with: event)
  }
}

final class Actions: NSObject {
  @objc func fire(_ sender: Any?) { log(["event": "action", "active": NSApp.isActive]) }
}
let actions = Actions()

final class FixtureWindow: NSWindow {
  var target: NSView?
  override func accessibilityActivationPoint() -> NSPoint {
    guard let target else { return super.accessibilityActivationPoint() }
    return convertPoint(toScreen: target.convert(NSPoint(x: target.bounds.midX, y: target.bounds.midY), to: nil))
  }
  override func sendEvent(_ event: NSEvent) {
    if event.type == .leftMouseDown || event.type == .leftMouseUp {
      log(["event": "window", "kind": event.type == .leftMouseDown ? "down" : "up", "key": isKeyWindow, "main": isMainWindow, "active": NSApp.isActive,
           "eu": event.timestamp * 1000])
    }
    super.sendEvent(event)
  }
  override func discardEvents(matching mask: NSEvent.EventTypeMask, before lastEvent: NSEvent?) {
    log(["event": "discard", "level": "window", "mask": String(mask.rawValue, radix: 16), "before": lastEvent.flatMap(kindOf) ?? NSNull()])
    super.discardEvents(matching: mask, before: lastEvent)
  }
}

final class FixtureApp: NSApplication {
  override func nextEvent(matching mask: NSEvent.EventTypeMask, until expiration: Date?, inMode mode: RunLoop.Mode, dequeue deqFlag: Bool) -> NSEvent? {
    let event = super.nextEvent(matching: mask, until: expiration, inMode: mode, dequeue: deqFlag)
    if deqFlag, let event, let kind = kindOf(event) {
      log(["event": "dequeue", "kind": kind, "depth": sendDepth, "mode": mode.rawValue, "eu": event.timestamp * 1000, "active": NSApp.isActive,
           "windowNumber": event.windowNumber])
    }
    return event
  }
  override func sendEvent(_ event: NSEvent) {
    switch event.type {
    case .leftMouseDown, .leftMouseUp:
      let window = event.windowNumber > 0 ? NSApp.window(withWindowNumber: event.windowNumber) : nil
      let inside = window.map { NSPointInRect(event.locationInWindow, NSRect(origin: .zero, size: $0.frame.size)) }
      log(["event": "process", "kind": event.type == .leftMouseDown ? "down" : "up", "inside": inside.map { $0 as Any } ?? NSNull(), "active": NSApp.isActive,
           "eu": event.timestamp * 1000, "depth": sendDepth])
    case .appKitDefined:
      log(["event": "appkit", "subtype": Int(event.subtype.rawValue), "active": NSApp.isActive, "eu": event.timestamp * 1000])
    default:
      break
    }
    sendDepth += 1
    super.sendEvent(event)
    sendDepth -= 1
  }
  override func discardEvents(matching mask: NSEvent.EventTypeMask, before lastEvent: NSEvent?) {
    log(["event": "discard", "level": "app", "mask": String(mask.rawValue, radix: 16), "before": lastEvent.flatMap(kindOf) ?? NSNull()])
    super.discardEvents(matching: mask, before: lastEvent)
  }
}

let app = FixtureApp.shared
app.setActivationPolicy(.regular)
let x = CGFloat(Double(options["x"] ?? "") ?? 400), yTop = CGFloat(Double(options["y"] ?? "") ?? 300)
let size = NSSize(width: 480, height: 320)
let contentRect = NSRect(x: x, y: primaryHeight() - yTop - size.height, width: size.width, height: size.height)
let window = FixtureWindow(contentRect: contentRect, styleMask: [.titled, .closable], backing: .buffered, defer: false)
let button = TargetButton(frame: NSRect(x: 140, y: 100, width: 200, height: 120))
button.title = "Target"
button.bezelStyle = .regularSquare
button.target = actions
button.action = #selector(Actions.fire(_:))
// `--control view`: #654's control instead, a plain view that logs its mouseDown and mouseUp and runs no tracking loop.
final class TargetView: NSView {
  override func acceptsFirstMouse(for event: NSEvent?) -> Bool { firstMouse }
  override func mouseDown(with event: NSEvent) { log(["event": "view", "kind": "down", "active": NSApp.isActive, "key": window?.isKeyWindow ?? false, "eu": event.timestamp * 1000]) }
  override func mouseUp(with event: NSEvent) { log(["event": "view", "kind": "up", "eu": event.timestamp * 1000]) }
  override func draw(_ dirtyRect: NSRect) { NSColor.systemTeal.setFill(); bounds.fill() }
  override func isAccessibilityElement() -> Bool { true }
  override func accessibilityRole() -> NSAccessibility.Role? { .button }
  override func accessibilityLabel() -> String? { "Target" }
}
let target: NSView = options["control"] == "view" ? TargetView(frame: button.frame) : button
window.target = target
window.title = "Steal \(mode)"
window.isReleasedWhenClosed = false
window.hidesOnDeactivate = false
let content = NSView(frame: NSRect(origin: .zero, size: size))
content.addSubview(target)
window.contentView = content

// The watchdog: a tracking loop holding a down with no up for 1.5 s is freed by an up posted into the fixture's own
// queue (a timer in the common modes fires inside the tracking loop's run loop mode).
let watchdog = Timer(timeInterval: 0.1, repeats: true) { _ in
  guard let since = trackingSince, uptimeMs() - since > 1_500 else { return }
  trackingSince = nil
  let centre = button.convert(NSPoint(x: button.bounds.midX, y: button.bounds.midY), to: nil)
  if let up = NSEvent.mouseEvent(with: .leftMouseUp, location: centre, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
                                 windowNumber: trackingWindow, context: nil, eventNumber: 0, clickCount: 1, pressure: 0) {
    log(["event": "watchdog"])
    NSApp.postEvent(up, atStart: true)
  }
}
RunLoop.main.add(watchdog, forMode: .common)

let center = NotificationCenter.default
center.addObserver(forName: NSApplication.didBecomeActiveNotification, object: nil, queue: .main) { _ in
  let front = NSWorkspace.shared.frontmostApplication?.processIdentifier
  log(["event": "active", "state": "become", "front": front.map { Int($0) } ?? -1, "key": window.isKeyWindow])
  guard front != getpid() else { return }
  switch mode {
  case "raise-once":
    window.orderFrontRegardless()
    log(["event": "raised"])
  case "steal":
    let steal = {
      log(["event": "stealCall", "delayMs": stealDelayMs])
      let took = NSRunningApplication.current.activate(options: [.activateIgnoringOtherApps])
      NSApp.activate(ignoringOtherApps: true)
      log(["event": "steal", "answered": took])
    }
    if stealDelayMs > 0 {
      DispatchQueue.main.asyncAfter(deadline: .now() + .microseconds(Int(stealDelayMs * 1000)), execute: steal)
    } else {
      DispatchQueue.main.async(execute: steal)
    }
  default:
    break
  }
}
center.addObserver(forName: NSApplication.didResignActiveNotification, object: nil, queue: .main) { _ in
  log(["event": "active", "state": "resign"])
}
window.orderFrontRegardless()
DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
  log(["event": "ready", "pid": Int(getpid()), "mode": mode, "stealDelayMs": stealDelayMs, "firstMouse": firstMouse, "frame": topLeft(window.frame),
       "control": options["control"] ?? "button", "target": topLeft(window.convertToScreen(target.convert(target.bounds, to: nil))), "windowNumber": window.windowNumber])
}
app.run()
