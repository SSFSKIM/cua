// The screenshot-cap gate's AppKit fixture (#657; scripts/native-matrix/screenshot-cap-hosted.mjs): one window as large
// as the screen allows, filled with a grid of plain coloured cells, each a known colour, so a point read off a
// screenshot names the cell the image shows there, and the event that arrives names the cell it reached. It logs every
// left mouse down and up and every scroll its process sees, with the cell under the event.
//
//   grid-window-fixture --log <file> [--columns <n> --rows <n> --margin <points>]
//
// Log lines (JSON, Unix ms `t`): ready {pid, frame, cells: [{index, frame, rgb}], scale} in global top-left coordinates;
// event {kind: down|up|scroll, cell (index or null)}.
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
let logPath = options["log"] ?? "/tmp/grid-window-fixture.jsonl"
let columns = Int(options["columns"] ?? "") ?? 4, rows = Int(options["rows"] ?? "") ?? 3
let margin = CGFloat(Double(options["margin"] ?? "") ?? 40)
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

// Twelve colours far apart, so a JPEG's shift cannot make one read as another.
let palette: [(Int, Int, Int)] = [(230, 25, 75), (60, 180, 75), (255, 225, 25), (0, 130, 200), (245, 130, 48), (145, 30, 180),
                                  (70, 240, 240), (240, 50, 230), (128, 0, 0), (0, 0, 128), (0, 128, 128), (170, 110, 40)]

final class CellView: NSView {
  let index: Int
  let rgb: (Int, Int, Int)
  init(frame: NSRect, index: Int) {
    self.index = index
    rgb = palette[index % palette.count]
    super.init(frame: frame)
  }
  required init?(coder: NSCoder) { fatalError() }
  override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
  override func draw(_ dirtyRect: NSRect) {
    NSColor(srgbRed: CGFloat(rgb.0) / 255, green: CGFloat(rgb.1) / 255, blue: CGFloat(rgb.2) / 255, alpha: 1).setFill()
    bounds.fill()
  }
}

final class GridView: NSView {
  override func draw(_ dirtyRect: NSRect) { NSColor(white: 0.5, alpha: 1).setFill(); bounds.fill() }
}

final class FixtureApp: NSApplication {
  override func sendEvent(_ event: NSEvent) {
    let kind: String? = switch event.type {
    case .leftMouseDown: "down"
    case .leftMouseUp: "up"
    case .scrollWheel: "scroll"
    default: nil
    }
    if let kind {
      let window = event.windowNumber > 0 ? NSApp.window(withWindowNumber: event.windowNumber) : nil
      let content = window?.contentView
      let hit = content.flatMap { view in view.hitTest(view.convert(event.locationInWindow, from: nil)) }
      log(["event": "event", "kind": kind, "cell": (hit as? CellView).map { $0.index as Any } ?? NSNull()])
    }
    super.sendEvent(event)
  }
}

let app = FixtureApp.shared
app.setActivationPolicy(.regular)
let visible = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1280, height: 800)
let contentRect = NSRect(x: visible.minX + margin / 2, y: visible.minY + margin / 2, width: visible.width - margin, height: visible.height - margin - 28)
let window = NSWindow(contentRect: contentRect, styleMask: [.titled, .closable], backing: .buffered, defer: false)
window.title = "Grid"
window.isReleasedWhenClosed = false
window.hidesOnDeactivate = false
let grid = GridView(frame: NSRect(origin: .zero, size: contentRect.size))
let gap: CGFloat = 12
let cellWidth = (contentRect.width - gap * CGFloat(columns + 1)) / CGFloat(columns)
let cellHeight = (contentRect.height - gap * CGFloat(rows + 1)) / CGFloat(rows)
var cells: [CellView] = []
for row in 0..<rows {
  for column in 0..<columns {
    // Row 0 at the top: AppKit's y grows upwards.
    let frame = NSRect(x: gap + CGFloat(column) * (cellWidth + gap), y: contentRect.height - CGFloat(row + 1) * (cellHeight + gap),
                       width: cellWidth, height: cellHeight)
    let cell = CellView(frame: frame, index: row * columns + column)
    grid.addSubview(cell)
    cells.append(cell)
  }
}
window.contentView = grid
window.makeKeyAndOrderFront(nil)
app.activate(ignoringOtherApps: true)
DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
  log(["event": "ready", "pid": Int(getpid()), "frame": topLeft(window.frame), "scale": Double(window.backingScaleFactor),
       "cells": cells.map { ["index": $0.index, "frame": topLeft(window.convertToScreen($0.convert($0.bounds, to: nil))), "rgb": [$0.rgb.0, $0.rgb.1, $0.rgb.2]] as [String: Any] }])
}
app.run()
