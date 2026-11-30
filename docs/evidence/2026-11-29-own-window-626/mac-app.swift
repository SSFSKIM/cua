// #626 (probe branch only): "another application the person works in", an ordinary app with one titled window, so
// that the session's first tab can be opened while another app is frontmost. Built into a bundle (hosted-front.sh) and
// launched with `open`, as a person launches an app: LaunchServices makes it the active application.
//   mac-app <x> <y> <width> <height>     (screen points, from the top left)
// It prints `ready <pid> <window number>` once its window is up, and `key <true|false> main <true|false> active
// <true|false>` at every change of its window's key or main state or of its own active state, each line with the time.
import AppKit

let a = CommandLine.arguments.dropFirst().compactMap { Double($0) }
let (x, y, w, h) = a.count == 4 ? (a[0], a[1], a[2], a[3]) : (120.0, 120.0, 640.0, 420.0)
let app = NSApplication.shared
app.setActivationPolicy(.regular)
let screen = NSScreen.main?.frame ?? NSRect(x: 0, y: 0, width: 1920, height: 1080)
let window = NSWindow(contentRect: NSRect(x: x, y: screen.height - y - h, width: w, height: h),
                      styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false)
window.title = "cua626 fixture"
let say = { (line: String) in
    FileHandle.standardOutput.write("\(Date().timeIntervalSince1970) \(line)\n".data(using: .utf8)!)
}
let report = { say("key \(window.isKeyWindow) main \(window.isMainWindow) active \(app.isActive)") }
for name in [NSWindow.didBecomeKeyNotification, NSWindow.didResignKeyNotification, NSWindow.didBecomeMainNotification,
             NSWindow.didResignMainNotification] {
    NotificationCenter.default.addObserver(forName: name, object: window, queue: .main) { _ in report() }
}
for name in [NSApplication.didBecomeActiveNotification, NSApplication.didResignActiveNotification] {
    NotificationCenter.default.addObserver(forName: name, object: app, queue: .main) { _ in report() }
}
// SIGUSR1: what the person's click on this window does: the window comes to the front, key, and the app active.
signal(SIGUSR1, SIG_IGN)
let click = DispatchSource.makeSignalSource(signal: SIGUSR1, queue: .main)
click.setEventHandler { window.orderFrontRegardless(); window.makeKeyAndOrderFront(nil); app.activate(ignoringOtherApps: true); say("clicked"); report() }
click.resume()
window.makeKeyAndOrderFront(nil)
app.activate(ignoringOtherApps: true)
say("ready \(ProcessInfo.processInfo.processIdentifier) \(window.windowNumber)")
report()
app.run()
