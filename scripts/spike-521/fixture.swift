// Spike #521's AppKit fixture (not for merge; scripts/spike-521/hosted.mjs): one control, `A`, that the harness has the
// app re-create in place as another control, `B`, between the engine's observation and its click. Each control is a view
// exposed to Accessibility as one element of `--role` (button or checkbox) whose AXTitle is the slot `--a-title` /
// `--b-title` names: `num` a CFNumber (42) through the legacy attribute read, `none` no title, `text:<s>` the text. Neither
// has a description. A click or an AXPress on either is logged with the control's id, so a click that lands on B after the
// engine kept A's point is a press of the replacement.
//
//   --over yes    a deeper accessibility group (wrap > badge, at A's frame) lies over the control and survives every swap,
//                 transparent to the mouse: the record's deepest node at the point is the badge, the hit the control (#305)
//   --bare yes    the window's own buttons removed (close, minimize, zoom), so a button target has no same-role peer
//   SIGUSR2       reset: the current control removed, a fresh A created          -> {"event":"reset","seq":n,"target":{...}}
//   SIGUSR1       swap: A removed (and released), B created at its frame          -> {"event":"swapped","seq":n}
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
let logPath = options["log"] ?? "/tmp/spike-521-fixture.jsonl"
FileManager.default.createFile(atPath: logPath, contents: nil)
let logHandle = FileHandle(forWritingAtPath: logPath)!
func log(_ object: [String: Any]) {
  var line = object
  line["t"] = Date().timeIntervalSince1970 * 1000
  if let data = try? JSONSerialization.data(withJSONObject: line) { logHandle.write(data + Data("\n".utf8)) }
}
func primaryHeight() -> CGFloat { NSScreen.screens.first?.frame.height ?? 0 }
func topLeft(_ r: NSRect) -> [String: Double] {
  ["x": Double(r.minX), "y": Double(primaryHeight() - r.maxY), "width": Double(r.width), "height": Double(r.height)]
}

let role: NSAccessibility.Role = options["role"] == "checkbox" ? .checkBox : .button
let over = options["over"] == "yes"
let bare = options["bare"] == "yes"

/// One control: drawn, clickable on the first click in a background window, its AX title the slot it was given.
final class Control: NSView {
  let id: String
  let slot: String
  init(id: String, slot: String, frame: NSRect) {
    self.id = id
    self.slot = slot
    super.init(frame: frame)
  }
  required init?(coder: NSCoder) { fatalError() }
  deinit { log(["event": "released", "id": id]) }
  override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
  override func mouseDown(with event: NSEvent) { log(["event": "click", "kind": "down", "id": id]) }
  override func mouseUp(with event: NSEvent) { log(["event": "click", "kind": "up", "id": id]) }
  override func draw(_ dirtyRect: NSRect) {
    (id == "A" ? NSColor.systemTeal : NSColor.systemOrange).setFill()
    bounds.fill()
  }
  override func isAccessibilityElement() -> Bool { true }
  override func accessibilityRole() -> NSAccessibility.Role? { role }
  override func accessibilityTitle() -> String? { slot.hasPrefix("text:") ? String(slot.dropFirst(5)) : nil }
  override func accessibilityLabel() -> String? { nil }
  override func accessibilityPerformPress() -> Bool {
    log(["event": "press", "id": id])
    return true
  }
  override func accessibilityAttributeNames() -> [NSAccessibility.Attribute] {
    var names = super.accessibilityAttributeNames()
    if slot == "num", !names.contains(.title) { names.append(.title) }
    return names
  }
  /// The numeric title: a CFNumber in the AXTitle slot, as an app answering through the legacy protocol may.
  override func accessibilityAttributeValue(_ attribute: NSAccessibility.Attribute) -> Any? {
    if attribute == .title, slot == "num" { return NSNumber(value: 42) }
    return super.accessibilityAttributeValue(attribute)
  }
}

/// A plain accessibility group, transparent to the mouse (`pointer-events: none`).
final class Group: NSView {
  override func hitTest(_ point: NSPoint) -> NSView? { nil }
  override func isAccessibilityElement() -> Bool { true }
  override func accessibilityRole() -> NSAccessibility.Role? { .group }
  override func draw(_ dirtyRect: NSRect) {}
}

let app = NSApplication.shared
app.setActivationPolicy(.regular)
let x = CGFloat(Double(options["x"] ?? "") ?? 400), yTop = CGFloat(Double(options["y"] ?? "") ?? 300)
let size = NSSize(width: 420, height: 260)
let window = NSWindow(contentRect: NSRect(x: x, y: primaryHeight() - yTop - size.height, width: size.width, height: size.height),
                      styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
window.title = "Spike 521"
window.isReleasedWhenClosed = false
window.hidesOnDeactivate = false
let content = NSView(frame: NSRect(origin: .zero, size: size))
window.contentView = content
if bare {
  for kind in [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton] { window.standardWindowButton(kind)?.removeFromSuperview() }
}
let controlFrame = NSRect(x: 160, y: 100, width: 100, height: 40)
var wrap: Group?
if over {
  let outer = Group(frame: controlFrame.insetBy(dx: -10, dy: -10))
  let badge = Group(frame: NSRect(x: 10, y: 10, width: controlFrame.width, height: controlFrame.height))
  outer.addSubview(badge)
  content.addSubview(outer)
  wrap = outer
}
var current: Control?
var seq = 0
func place(_ control: Control) {
  if let wrap { content.addSubview(control, positioned: .below, relativeTo: wrap) } else { content.addSubview(control) }
  current = control
}
func targetFrame() -> [String: Double] { topLeft(window.convertToScreen(content.convert(controlFrame, to: nil))) }
func reset() {
  current?.removeFromSuperview()
  current = nil
  place(Control(id: "A", slot: options["a-title"] ?? "num", frame: controlFrame))
  seq += 1
  log(["event": "reset", "seq": seq, "target": targetFrame()])
}
func swap() {
  current?.removeFromSuperview()
  current = nil
  place(Control(id: "B", slot: options["b-title"] ?? "none", frame: controlFrame))
  log(["event": "swapped", "seq": seq])
}
signal(SIGUSR1, SIG_IGN)
signal(SIGUSR2, SIG_IGN)
let swapSource = DispatchSource.makeSignalSource(signal: SIGUSR1, queue: .main)
swapSource.setEventHandler { swap() }
swapSource.resume()
let resetSource = DispatchSource.makeSignalSource(signal: SIGUSR2, queue: .main)
resetSource.setEventHandler { reset() }
resetSource.resume()

reset()
window.orderFrontRegardless()
DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
  log(["event": "ready", "pid": Int(getpid()), "role": role.rawValue, "over": over, "bare": bare, "frame": topLeft(window.frame),
       "target": targetFrame(), "windowNumber": window.windowNumber])
}
app.run()
