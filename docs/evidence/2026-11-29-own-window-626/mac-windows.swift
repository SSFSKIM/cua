// #626: the frontmost application and every window the window server knows, front to back, as one JSON object on
// stdout. #610's mac-windows.swift (docs/evidence/2026-11-29-chrome158-background-cdp, branch 610-preflight) with two
// additions: the frontmost application, and the windows that are not on screen (a minimized one), each with its
// `onScreen`, so that a window's state is read as well as its order and bounds.
//   swiftc -O -o mac-windows mac-windows.swift && ./mac-windows
// Each window: its owner's name and pid, its layer (0 for an ordinary window), its bounds in screen points from the
// top left, its number, whether it is on screen. Owner names, bounds and the frontmost application need no permission
// of the system; window titles would, and are not read.
import AppKit
import CoreGraphics
import Foundation

let options: CGWindowListOption = [.optionAll, .excludeDesktopElements]
let list = (CGWindowListCopyWindowInfo(options, kCGNullWindowID) as? [[String: Any]]) ?? []
var windows: [[String: Any]] = []
for window in list {
    let bounds = window[kCGWindowBounds as String] as? [String: Any] ?? [:]
    func number(_ key: String) -> Double { (bounds[key] as? NSNumber)?.doubleValue ?? 0 }
    windows.append([
        "owner": window[kCGWindowOwnerName as String] as? String ?? "",
        "pid": (window[kCGWindowOwnerPID as String] as? NSNumber)?.intValue ?? 0,
        "layer": (window[kCGWindowLayer as String] as? NSNumber)?.intValue ?? 0,
        "number": (window[kCGWindowNumber as String] as? NSNumber)?.intValue ?? 0,
        "onScreen": (window[kCGWindowIsOnscreen as String] as? NSNumber)?.boolValue ?? false,
        "x": number("X"), "y": number("Y"), "w": number("Width"), "h": number("Height"),
    ])
}
let front = NSWorkspace.shared.frontmostApplication
let out: [String: Any] = [
    "frontmost": front.map { ["name": $0.localizedName ?? "", "pid": Int($0.processIdentifier), "bundleId": $0.bundleIdentifier ?? ""] } ?? NSNull(),
    "windows": windows,
]
let data = try JSONSerialization.data(withJSONObject: out)
FileHandle.standardOutput.write(data)
FileHandle.standardOutput.write("\n".data(using: .utf8)!)
