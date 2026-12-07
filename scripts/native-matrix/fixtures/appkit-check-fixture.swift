// The space-minimized cell's AppKit app (#664; scripts/native-matrix/focus-space-device.mjs spaceMinimizedCheck): one
// window with one checkbox, "AppKit check", launched in the background. Every change of the checkbox's state is written
// ("0" or "1", the file replaced whole) to the file named by its one argument ("0" at launch), so the cell reads what a
// press did without Accessibility, the window minimized or not. AppKit acts on an AXPress in a minimized window, which
// the engine keeps exempt from #664's minimized refusal. Built into a bundle by ./focus-space-stage.mjs.
import AppKit

guard CommandLine.arguments.count == 2 else {
  FileHandle.standardError.write("usage: appkit-check-fixture <state file>\n".data(using: .utf8)!)
  exit(64)
}
let stateFile = CommandLine.arguments[1]

final class Fixture: NSObject, NSApplicationDelegate {
  private var window: NSWindow!
  private var check: NSButton!

  func applicationDidFinishLaunching(_ notification: Notification) {
    write()
    window = NSWindow(contentRect: NSRect(x: 560, y: 160, width: 320, height: 160), styleMask: [.titled, .miniaturizable], backing: .buffered, defer: false)
    window.title = "AppKit check fixture"
    check = NSButton(checkboxWithTitle: "AppKit check", target: self, action: #selector(toggled))
    check.frame = NSRect(x: 40, y: 60, width: 220, height: 24)
    window.contentView!.addSubview(check)
    window.orderFront(nil)
  }

  @objc func toggled() { write() }

  private func write() {
    try? (check?.state == .on ? "1" : "0").write(toFile: stateFile, atomically: true, encoding: .utf8)
  }
}

let app = NSApplication.shared
let fixture = Fixture()
app.delegate = fixture
app.setActivationPolicy(.regular)
app.run()
