// #610: the windows on screen, front to back, as the window server lists them: one JSON array on stdout.
//   swiftc -O -o mac-windows mac-windows.swift && ./mac-windows
// Each window: its owner's name and pid, its layer (0 for an ordinary window), its bounds in screen points from the
// top left, its number. A minimized window is not on screen and so not listed. Owner names and bounds need no
// permission of the system; window titles would, and are not read.
import CoreGraphics
import Foundation

let options: CGWindowListOption = [.optionOnScreenOnly, .excludeDesktopElements]
let list = (CGWindowListCopyWindowInfo(options, kCGNullWindowID) as? [[String: Any]]) ?? []
var out: [[String: Any]] = []
for window in list {
    let bounds = window[kCGWindowBounds as String] as? [String: Any] ?? [:]
    func number(_ key: String) -> Double { (bounds[key] as? NSNumber)?.doubleValue ?? 0 }
    out.append([
        "owner": window[kCGWindowOwnerName as String] as? String ?? "",
        "pid": (window[kCGWindowOwnerPID as String] as? NSNumber)?.intValue ?? 0,
        "layer": (window[kCGWindowLayer as String] as? NSNumber)?.intValue ?? 0,
        "number": (window[kCGWindowNumber as String] as? NSNumber)?.intValue ?? 0,
        "x": number("X"), "y": number("Y"), "w": number("Width"), "h": number("Height"),
    ])
}
let data = try JSONSerialization.data(withJSONObject: out)
FileHandle.standardOutput.write(data)
FileHandle.standardOutput.write("\n".data(using: .utf8)!)
