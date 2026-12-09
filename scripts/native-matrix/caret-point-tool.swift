// #259's probe (probe/259-*, ./caret-point-hosted.mjs): the harness's own Accessibility reads of a text field, never the
// engine's. Hosted runners only. Each command prints one JSON object.
//
//   trusted                                  whether this process is trusted for Accessibility
//   field <pid> [offsets]                    the app's first AXTextArea (its focused element first when it is one): its
//                                            frame, AXSelectedTextRange, AXNumberOfCharacters, focused, and for each
//                                            offset of the comma-separated list its AXBoundsForRange {offset, 1}
//   select <pid> <location>                  AXSelectedTextRange {location, 0} written on that text area
//   frame <pid> <x> <y> <w> <h>              the app's first window moved and sized (AXPosition, AXSize), read back
//   modes                                    the main display's mode and its offered modes
//   set2x                                    the main display switched (for the session) to its widest offered HiDPI mode
//                                            (pixels twice its points, usable for the desktop, at least 960x540 points)
import AppKit
import ApplicationServices
import CoreGraphics
import Foundation

guard ProcessInfo.processInfo.environment["RUNNER_ENVIRONMENT"] == "github-hosted" else { fputs("hosted runners only\n", stderr); exit(2) }

func emit(_ object: [String: Any]) {
  let data = try! JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])
  print(String(data: data, encoding: .utf8)!)
  fflush(stdout)
}
func attr(_ e: AXUIElement, _ key: String) -> CFTypeRef? { var v: CFTypeRef?; return AXUIElementCopyAttributeValue(e, key as CFString, &v) == .success ? v : nil }
func rectWire(_ r: CGRect) -> [String: Double] { ["x": r.origin.x, "y": r.origin.y, "width": r.size.width, "height": r.size.height] }
func frame(_ e: AXUIElement) -> CGRect? {
  guard let p = attr(e, kAXPositionAttribute), let s = attr(e, kAXSizeAttribute), CFGetTypeID(p) == AXValueGetTypeID(), CFGetTypeID(s) == AXValueGetTypeID() else { return nil }
  var pt = CGPoint.zero, sz = CGSize.zero
  guard AXValueGetValue(p as! AXValue, .cgPoint, &pt), AXValueGetValue(s as! AXValue, .cgSize, &sz) else { return nil }
  return CGRect(origin: pt, size: sz)
}
func role(_ e: AXUIElement) -> String? { attr(e, kAXRoleAttribute) as? String }
func children(_ e: AXUIElement) -> [AXUIElement] { attr(e, kAXChildrenAttribute) as? [AXUIElement] ?? [] }
func windows(_ pid: pid_t) -> [AXUIElement] { attr(AXUIElementCreateApplication(pid), kAXWindowsAttribute) as? [AXUIElement] ?? [] }

// The first AXTextArea breadth-first under the app's windows (bounded), its focused element first when it is one.
func textArea(_ pid: pid_t) -> AXUIElement? {
  let app = AXUIElementCreateApplication(pid)
  if let focused = attr(app, kAXFocusedUIElementAttribute), CFGetTypeID(focused) == AXUIElementGetTypeID() {
    let element = focused as! AXUIElement
    if role(element) == kAXTextAreaRole { return element }
  }
  var queue = windows(pid), next = 0
  while next < queue.count, next < 4000 {
    let node = queue[next]
    next += 1
    if role(node) == kAXTextAreaRole { return node }
    queue.append(contentsOf: children(node))
  }
  return nil
}
func range(_ e: AXUIElement) -> [String: Int]? {
  guard let value = attr(e, kAXSelectedTextRangeAttribute), CFGetTypeID(value) == AXValueGetTypeID() else { return nil }
  var r = CFRange()
  guard AXValueGetValue(value as! AXValue, .cfRange, &r) else { return nil }
  return ["location": r.location, "length": r.length]
}
func bounds(_ e: AXUIElement, _ index: Int) -> CGRect? {
  var r = CFRange(location: index, length: 1)
  guard let rangeValue = AXValueCreate(.cfRange, &r) else { return nil }
  var result: CFTypeRef?
  guard AXUIElementCopyParameterizedAttributeValue(e, kAXBoundsForRangeParameterizedAttribute as CFString, rangeValue, &result) == .success,
        let result, CFGetTypeID(result) == AXValueGetTypeID() else { return nil }
  var rect = CGRect.zero
  return AXValueGetValue(result as! AXValue, .cgRect, &rect) ? rect : nil
}

func describe(_ mode: CGDisplayMode) -> [String: Any] {
  ["width": mode.width, "height": mode.height, "pixelWidth": mode.pixelWidth, "pixelHeight": mode.pixelHeight, "usable": mode.isUsableForDesktopGUI(),
   "modeId": mode.ioDisplayModeID]
}
let modeOptions = [kCGDisplayShowDuplicateLowResolutionModes: kCFBooleanTrue] as CFDictionary
func modes() -> [CGDisplayMode] { (CGDisplayCopyAllDisplayModes(CGMainDisplayID(), modeOptions) as? [CGDisplayMode]) ?? [] }

let args = Array(CommandLine.arguments.dropFirst())
switch args.first {
case "trusted":
  emit(["trusted": AXIsProcessTrusted()])
case "field" where args.count >= 2:
  guard let pid = pid_t(args[1]), let area = textArea(pid) else { emit(["error": "no text area"]); exit(0) }
  var out: [String: Any] = ["role": role(area) ?? NSNull(), "frame": frame(area).map(rectWire) ?? NSNull(), "range": range(area) ?? NSNull(),
                            "characters": (attr(area, kAXNumberOfCharactersAttribute) as? NSNumber)?.intValue ?? NSNull(),
                            "focused": (attr(area, kAXFocusedAttribute) as? NSNumber)?.boolValue ?? NSNull()]
  if args.count >= 3 {
    var boxes: [String: Any] = [:]
    for part in args[2].split(separator: ",") { if let i = Int(part) { boxes[String(i)] = bounds(area, i).map(rectWire) ?? NSNull() } }
    out["bounds"] = boxes
  }
  emit(out)
case "select" where args.count == 3:
  guard let pid = pid_t(args[1]), let location = Int(args[2]), let area = textArea(pid) else { emit(["error": "no text area"]); exit(0) }
  var r = CFRange(location: location, length: 0)
  let written = AXUIElementSetAttributeValue(area, kAXSelectedTextRangeAttribute as CFString, AXValueCreate(.cfRange, &r)!)
  emit(["written": Int(written.rawValue), "range": range(area) ?? NSNull()])
case "frame" where args.count == 6:
  guard let pid = pid_t(args[1]), let w = windows(pid).first, let x = Double(args[2]), let y = Double(args[3]), let width = Double(args[4]), let height = Double(args[5]) else {
    emit(["error": "no window"]); exit(0)
  }
  var origin = CGPoint(x: x, y: y), size = CGSize(width: width, height: height)
  let a = AXUIElementSetAttributeValue(w, kAXSizeAttribute as CFString, AXValueCreate(.cgSize, &size)!)
  let b = AXUIElementSetAttributeValue(w, kAXPositionAttribute as CFString, AXValueCreate(.cgPoint, &origin)!)
  let c = AXUIElementSetAttributeValue(w, kAXSizeAttribute as CFString, AXValueCreate(.cgSize, &size)!)
  usleep(300_000)
  emit(["written": [Int(a.rawValue), Int(b.rawValue), Int(c.rawValue)], "frame": frame(w).map(rectWire) ?? NSNull()])
case "modes":
  let id = CGMainDisplayID()
  emit(["bounds": rectWire(CGDisplayBounds(id)), "current": CGDisplayCopyDisplayMode(id).map(describe) ?? NSNull(), "modes": modes().map(describe)])
case "set2x":
  let id = CGMainDisplayID()
  let hidpi = modes().filter { $0.pixelWidth == 2 * $0.width && $0.pixelHeight == 2 * $0.height && $0.isUsableForDesktopGUI() && $0.width >= 960 && $0.height >= 540 }
    .sorted { $0.width * $0.height > $1.width * $1.height }
  guard let mode = hidpi.first else { emit(["error": "no HiDPI mode of at least 960x540 points offered"]); exit(0) }
  var config: CGDisplayConfigRef?
  guard CGBeginDisplayConfiguration(&config) == .success, let config else { emit(["error": "CGBeginDisplayConfiguration"]); exit(0) }
  let configured = CGConfigureDisplayWithDisplayMode(config, id, mode, nil)
  guard configured == .success else { CGCancelDisplayConfiguration(config); emit(["error": "CGConfigureDisplayWithDisplayMode \(configured.rawValue)"]); exit(0) }
  let completed = CGCompleteDisplayConfiguration(config, .forSession)
  emit(["completed": Int(completed.rawValue), "set": describe(mode), "bounds": rectWire(CGDisplayBounds(id)),
        "current": CGDisplayCopyDisplayMode(id).map(describe) ?? NSNull()])
default:
  emit(["error": "usage: trusted | field <pid> [offsets] | select <pid> <location> | frame <pid> x y w h | modes | set2x"]); exit(64)
}
