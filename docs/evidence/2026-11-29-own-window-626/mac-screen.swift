// #626 (probe branch only): the main display's frame and work area (visibleFrame: less the menu bar and the Dock), in
// screen points from the top left, as one JSON object.   swiftc -O -o mac-screen mac-screen.swift && ./mac-screen
import AppKit

let screen = NSScreen.main!
let f = screen.frame, v = screen.visibleFrame
let out: [String: Any] = [
    "frame": ["x": f.origin.x, "y": 0, "w": f.size.width, "h": f.size.height],
    "work": ["x": v.origin.x, "y": f.size.height - (v.origin.y + v.size.height), "w": v.size.width, "h": v.size.height],
    "scale": screen.backingScaleFactor,
]
FileHandle.standardOutput.write(try! JSONSerialization.data(withJSONObject: out))
FileHandle.standardOutput.write("\n".data(using: .utf8)!)
