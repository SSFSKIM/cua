// #610: another application's window over the whole main screen: opaque, borderless, in front of every other
// application's windows. It prints `ready <window number> <x> <y> <width> <height>` and stays until it is killed.
//   swiftc -O -o mac-cover mac-cover.swift && ./mac-cover normal|floating [width]
// (#610's mac-cover.swift; #626 added `width`: the cover spans that many points from the screen's left edge, so a
// window reaching past it keeps a strip on screen.)
// `normal` puts it at an ordinary window's level, in front without making this process the active application;
// `floating` one level above ordinary windows, for a window server that leaves an inactive application's window behind.
import AppKit

let level = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "normal"
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
var frame = NSScreen.main?.frame ?? NSRect(x: 0, y: 0, width: 1920, height: 1080)
if CommandLine.arguments.count > 2, let width = Double(CommandLine.arguments[2]) { frame.size.width = width }
let window = NSWindow(contentRect: frame, styleMask: [.borderless], backing: .buffered, defer: false)
window.isOpaque = true
window.hasShadow = false
window.backgroundColor = NSColor.darkGray
window.ignoresMouseEvents = true
window.level = level == "floating" ? .floating : .normal
window.setFrame(frame, display: true)
window.orderFrontRegardless()
let ready = "ready \(window.windowNumber) \(Int(frame.origin.x)) \(Int(frame.origin.y)) \(Int(frame.size.width)) \(Int(frame.size.height))\n"
FileHandle.standardOutput.write(ready.data(using: .utf8)!)
app.run()
