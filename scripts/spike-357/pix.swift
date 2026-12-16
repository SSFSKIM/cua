// Spike #357's pixel comparison (hosted runners only): one JSON request per stdin line,
//   {a, b, rect: {x, y, width, height}, cropA?, cropB?}
// with `a` and `b` two screenshots of the same window at the same size and `rect` in their pixels; answers
//   {width, height, diff, loose, maxDelta, bbox, inkA, inkB}
// where `diff` counts the pixels inside `rect` whose largest channel difference passes 40 (`loose`: 16), `bbox` bounds
// them, and `ink` counts a crop's dark pixels (any channel under 128), so a blank capture shows as no ink. `cropA` and
// `cropB` write the crops as PNG for the evidence.
import AppKit
import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

setvbuf(stdout, nil, _IOFBF, 1 << 16)
func load(_ path: String) -> (CGImage, [UInt8])? {
  guard let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil),
        let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else { return nil }
  let w = image.width, h = image.height
  var pixels = [UInt8](repeating: 0, count: w * h * 4)
  let space = CGColorSpaceCreateDeviceRGB()
  guard let context = CGContext(data: &pixels, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: space,
                                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
  context.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
  return (image, pixels)
}
func writeCrop(_ image: CGImage, _ rect: CGRect, _ path: String) {
  guard let crop = image.cropping(to: rect),
        let destination = CGImageDestinationCreateWithURL(URL(fileURLWithPath: path) as CFURL, UTType.png.identifier as CFString, 1, nil) else { return }
  CGImageDestinationAddImage(destination, crop, nil)
  CGImageDestinationFinalize(destination)
}
while let line = readLine() {
  var answer: [String: Any] = [:]
  do {
    let q = try JSONSerialization.jsonObject(with: Data(line.utf8)) as! [String: Any]
    let r = q["rect"] as! [String: Any]
    guard let (ia, a) = load(q["a"] as! String), let (ib, b) = load(q["b"] as! String) else { throw NSError(domain: "pix", code: 1) }
    guard ia.width == ib.width, ia.height == ib.height else {
      answer["error"] = "sizes differ: \(ia.width)x\(ia.height) vs \(ib.width)x\(ib.height)"
      throw NSError(domain: "pix", code: 2)
    }
    let w = ia.width, h = ia.height
    let x0 = max(0, Int((r["x"] as! NSNumber).doubleValue.rounded())), y0 = max(0, Int((r["y"] as! NSNumber).doubleValue.rounded()))
    let x1 = min(w, x0 + Int((r["width"] as! NSNumber).doubleValue.rounded())), y1 = min(h, y0 + Int((r["height"] as! NSNumber).doubleValue.rounded()))
    var diff = 0, loose = 0, maxDelta = 0, inkA = 0, inkB = 0
    var bx0 = Int.max, by0 = Int.max, bx1 = -1, by1 = -1
    if x1 > x0 && y1 > y0 {
      for y in y0..<y1 {
        for x in x0..<x1 {
          let i = (y * w + x) * 4
          var d = 0
          for c in 0..<3 { d = max(d, abs(Int(a[i + c]) - Int(b[i + c]))) }
          if a[i] < 128 || a[i + 1] < 128 || a[i + 2] < 128 { inkA += 1 }
          if b[i] < 128 || b[i + 1] < 128 || b[i + 2] < 128 { inkB += 1 }
          maxDelta = max(maxDelta, d)
          if d > 16 { loose += 1 }
          if d > 40 { diff += 1; bx0 = min(bx0, x); by0 = min(by0, y); bx1 = max(bx1, x); by1 = max(by1, y) }
        }
      }
    }
    answer = ["width": w, "height": h, "rect": [x0, y0, x1 - x0, y1 - y0], "diff": diff, "loose": loose, "maxDelta": maxDelta,
              "bbox": diff > 0 ? [bx0, by0, bx1 - bx0 + 1, by1 - by0 + 1] : NSNull(), "inkA": inkA, "inkB": inkB]
    let crop = CGRect(x: x0, y: y0, width: max(1, x1 - x0), height: max(1, y1 - y0))
    if let path = q["cropA"] as? String { writeCrop(ia, crop, path) }
    if let path = q["cropB"] as? String { writeCrop(ib, crop, path) }
  } catch { if answer["error"] == nil { answer["error"] = "unreadable request or image" } }
  print(String(data: try! JSONSerialization.data(withJSONObject: answer, options: [.sortedKeys]), encoding: .utf8)!)
  fflush(stdout)
}
