// The route4-idle cell's target app (#655; scripts/native-matrix/residue-device.mjs route4IdleCheck): one window with
// one plain text view, launched in the background behind the person's TextEdit. Every change to the view's text is
// written whole to the file named by its one argument (an empty file at launch), so the cell reads what reached it
// without Accessibility. Built into a bundle by scripts/native-matrix/route4-idle-hosted.mjs, whose bundle id the
// prepared engine.json gives route 4.
import AppKit

guard CommandLine.arguments.count == 2 else {
  FileHandle.standardError.write("usage: route4-idle-fixture <text file>\n".data(using: .utf8)!)
  exit(64)
}
let textFile = CommandLine.arguments[1]

final class Fixture: NSObject, NSApplicationDelegate, NSTextViewDelegate {
  private var window: NSWindow!

  func applicationDidFinishLaunching(_ notification: Notification) {
    write("")
    window = NSWindow(contentRect: NSRect(x: 520, y: 140, width: 420, height: 320), styleMask: [.titled], backing: .buffered, defer: false)
    window.title = "route4 idle fixture"
    let scroll = NSScrollView(frame: window.contentView!.bounds)
    scroll.autoresizingMask = [.width, .height]
    scroll.hasVerticalScroller = true
    let text = NSTextView(frame: scroll.bounds)
    text.isRichText = false
    text.autoresizingMask = [.width]
    text.delegate = self
    scroll.documentView = text
    window.contentView = scroll
    window.orderFront(nil)
    window.makeFirstResponder(text)
  }

  func textDidChange(_ notification: Notification) {
    guard let view = notification.object as? NSTextView else { return }
    write(view.string)
  }

  private func write(_ text: String) {
    try? text.write(toFile: textFile, atomically: true, encoding: .utf8)
  }
}

let app = NSApplication.shared
let fixture = Fixture()
app.delegate = fixture
app.setActivationPolicy(.regular)
app.run()
