// The windows on screen, front to back, as the window server lists them: one line each, owner, name, layer, bounds.
// Window names need Screen Recording permission; without it they print as "-".
import CoreGraphics
import Foundation

let list = (CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]]) ?? []
var n = 0
for w in list {
    let layer = (w[kCGWindowLayer as String] as? NSNumber)?.intValue ?? 0
    let b = w[kCGWindowBounds as String] as? [String: Any] ?? [:]
    func v(_ k: String) -> Int { (b[k] as? NSNumber)?.intValue ?? 0 }
    if layer < 0 || layer > 3 || v("Width") < 100 || v("Height") < 100 { continue }
    let owner = w[kCGWindowOwnerName as String] as? String ?? "?"
    let name = (w[kCGWindowName as String] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "-"
    print("  \(n). \(owner) | \(name) | layer \(layer) | \(v("X")),\(v("Y")) \(v("Width"))x\(v("Height"))")
    n += 1
}
