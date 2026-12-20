// #721: an AppKit foreground receiver, not an event tap. Measure when the view receives
// each half, not NSEvent.timestamp (set by the sender). Also log every application dispatch:
// a miss outside the pads, an extra post or an AXPress must not look like a clean refusal.
import AppKit
import Foundation

guard ProcessInfo.processInfo.environment["RUNNER_ENVIRONMENT"] == "github-hosted",
      CommandLine.arguments.count == 2 else { exit(2) }
let path = CommandLine.arguments[1]
FileManager.default.createFile(atPath: path, contents: nil)
let output = FileHandle(forWritingAtPath: path)!
@Sendable func log(_ event: String, _ fields: [String: Any] = [:]) {
  var row = fields
  row["event"] = event
  row["ms"] = Double(DispatchTime.now().uptimeNanoseconds) / 1e6
  output.write(try! JSONSerialization.data(withJSONObject: row) + Data("\n".utf8))
}

@MainActor func input(_ event: NSEvent, pad: String? = nil) {
  let kind: String
  var row: [String: Any] = [:]
  switch event.type {
  case .leftMouseDown, .rightMouseDown, .otherMouseDown: kind = "mouseDown"
  case .leftMouseUp, .rightMouseUp, .otherMouseUp: kind = "mouseUp"
  case .keyDown: kind = "keyDown"
  case .keyUp: kind = "keyUp"
  case .flagsChanged: kind = "flagsChanged"
  default: return
  }
  row["kind"] = kind
  row["active"] = NSApp.isActive
  let flags = event.modifierFlags.intersection([.shift, .control, .option, .command])
  row["flags"] = flags.rawValue
  if kind.hasPrefix("mouse") {
    row["button"] = event.buttonNumber
    row["window"] = event.windowNumber
    row["number"] = event.eventNumber
    row["x"] = event.locationInWindow.x
    row["y"] = event.locationInWindow.y
  } else {
    row["code"] = event.keyCode
  }
  if let pad { row["pad"] = pad }
  log(pad == nil ? "dispatch" : "received", row)
}

final class Receiver: NSApplication {
  override func sendEvent(_ event: NSEvent) {
    input(event)
    super.sendEvent(event)
  }
}

// #724: the replacement's ordinary AXPress must still be executing when the
// competing call answers. Release from a different queue: AppKit is in the action
// on the main thread. A missing acknowledgement fails before AX's 1 s timeout.
signal(SIGHUP, SIG_IGN)
let peerAnswered = DispatchSemaphore(value: 0)
let releasePress = DispatchSource.makeSignalSource(signal: SIGHUP, queue: .global())
releasePress.setEventHandler { peerAnswered.signal() }
releasePress.resume()

// Leaf buttons with real AXPress actions but no tracking loops or context menu.
// Only after the stale-point swap can an ordinary D move focus to the other pad.
final class Pad: NSView {
  let name: String
  weak var other: Pad?
  init(_ name: String, _ x: CGFloat) {
    self.name = name
    super.init(frame: NSRect(x: x, y: 40, width: 120, height: 100))
  }
  required init?(coder: NSCoder) { fatalError() }
  override var acceptsFirstResponder: Bool { name != "PointPad" }
  override func isAccessibilityElement() -> Bool { true }
  override func accessibilityRole() -> NSAccessibility.Role? { .button }
  override func accessibilityTitle() -> String? { name }
  override func isAccessibilityFocused() -> Bool { window?.firstResponder === self }
  override func accessibilityPerformPress() -> Bool {
    log("axPress", ["pad": name])
    guard name == "ReplacementPad" else { return true }
    let answered = peerAnswered.wait(timeout: .now() + .milliseconds(900)) == .success
    log("pressEnded", ["peerAnswered": answered])
    return answered
  }
  override func draw(_ dirtyRect: NSRect) {
    NSColor.systemTeal.setFill()
    bounds.fill()
    (name as NSString).draw(at: NSPoint(x: 12, y: 12), withAttributes: nil)
  }
  override func mouseDown(with event: NSEvent) { input(event, pad: name) }
  override func mouseUp(with event: NSEvent) { input(event, pad: name) }
  override func rightMouseDown(with event: NSEvent) { input(event, pad: name) }
  override func rightMouseUp(with event: NSEvent) { input(event, pad: name) }
  override func keyDown(with event: NSEvent) { input(event, pad: name) }
  override func keyUp(with event: NSEvent) {
    input(event, pad: name)
    if event.keyCode == 2, let other { window?.makeFirstResponder(other) }
  }
}

let app = Receiver.shared
app.setActivationPolicy(.regular)
let size = NSSize(width: 300, height: 180)
let window = NSWindow(contentRect: NSRect(x: 100, y: 200, width: size.width, height: size.height),
                      styleMask: [.titled, .closable], backing: .buffered, defer: false)
window.title = "HeldInput"
// Launch in the upper left of the hosted screen, away from capture alerts and the Dock.
// Only place this fixture, once, before it appears. Never move an obstruction.
window.setFrameTopLeftPoint(NSPoint(x: 24, y: (NSScreen.screens.first?.frame.maxY ?? 0) - 56))
let content = NSView(frame: NSRect(origin: .zero, size: size))
window.contentView = content
let element = Pad("ElementPad", 20)
let point = Pad("PointPad", 160)
content.addSubview(element)
content.addSubview(point)
window.initialFirstResponder = element
window.makeKeyAndOrderFront(nil)
window.makeFirstResponder(element)

let reportFront: @MainActor @Sendable (String) -> Void = { event in
  log(event, ["front": Int(NSWorkspace.shared.frontmostApplication?.processIdentifier ?? -1),
              "active": app.isActive, "key": window.isKeyWindow, "focused": window.firstResponder === element,
              "pad": (window.firstResponder as? Pad)?.name ?? "none"])
}
for notification in [NSApplication.didResignActiveNotification, NSWindow.didResignKeyNotification] {
  NotificationCenter.default.addObserver(forName: notification, object: nil, queue: .main) { _ in
    MainActor.assumeIsolated { reportFront("resigned") }
  }
}

// Between observation and input change the identity *under the same in-bounds pixel*.
signal(SIGUSR1, SIG_IGN)
let swapPad = DispatchSource.makeSignalSource(signal: SIGUSR1, queue: .main)
swapPad.setEventHandler {
  MainActor.assumeIsolated {
    point.removeFromSuperview()
    let replacement = Pad("ReplacementPad", 160)
    element.other = replacement
    replacement.other = element
    content.addSubview(replacement)
    window.displayIfNeeded()
    log("swapped")
  }
}
swapPad.resume()
signal(SIGUSR2, SIG_IGN)
let checkpoint = DispatchSource.makeSignalSource(signal: SIGUSR2, queue: .main)
checkpoint.setEventHandler { MainActor.assumeIsolated { reportFront("checkpoint") } }
checkpoint.resume()

DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
  // Separate the fixture's own accessibility geometry from the engine's independent, cross-process hit.
  let pads = [element, point].map { pad in
    let frame = window.convertToScreen(pad.convert(pad.bounds, to: nil))
    let center = NSPoint(x: frame.midX, y: frame.midY)
    return ["frameMatches": pad.accessibilityFrame() == frame,
            "viewHit": content.hitTest(window.convertPoint(fromScreen: center)) === pad,
            "accessibleHit": (window.accessibilityHitTest(center) as? Pad) === pad]
  }
  let target = window.convertToScreen(point.convert(point.bounds, to: nil))
  log("ready", ["pads": pads, "pid": Int(getpid()), "window": window.windowNumber,
                "width": window.frame.width, "height": window.frame.height,
                "x": target.midX - window.frame.minX, "y": window.frame.maxY - target.midY])
}
app.run()
