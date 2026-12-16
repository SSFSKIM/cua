// Spike #521 (not for merge): what Accessibility answers at a screen point of an app, read raw, so the harness can check
// that the fixture's AXTitle slot is a CFNumber (its type), not text and not absent. Hosted runners only.
//   ax-read <pid> <x> <y>   -> {"trusted":bool, "role":..., "title":{"status":n,"type":"CFNumber"|..., "text":...}, "description":{...}}
import ApplicationServices
import Foundation

func emit(_ object: [String: Any]) {
  let data = try! JSONSerialization.data(withJSONObject: object)
  FileHandle.standardOutput.write(data + Data("\n".utf8))
}
let args = CommandLine.arguments
guard args.count == 4, let pid = Int32(args[1]), let x = Float(args[2]), let y = Float(args[3]) else { emit(["error": "usage"]); exit(2) }
guard AXIsProcessTrusted() else { emit(["trusted": false]); exit(0) }
let app = AXUIElementCreateApplication(pid)
AXUIElementSetMessagingTimeout(app, 1.0)
var hit: AXUIElement?
let status = AXUIElementCopyElementAtPosition(app, x, y, &hit)
guard status == .success, let hit else { emit(["trusted": true, "hitStatus": Int(status.rawValue)]); exit(0) }
func slot(_ attribute: String) -> [String: Any] {
  var value: CFTypeRef?
  let status = AXUIElementCopyAttributeValue(hit, attribute as CFString, &value)
  var out: [String: Any] = ["status": Int(status.rawValue)]
  if let value {
    let type = CFGetTypeID(value)
    out["type"] = type == CFStringGetTypeID() ? "CFString" : type == CFNumberGetTypeID() ? "CFNumber" : type == CFNullGetTypeID() ? "CFNull"
      : (CFCopyTypeIDDescription(type) as String?) ?? "?"
    if type == CFStringGetTypeID() { out["text"] = value as! String }
    if type == CFNumberGetTypeID() { out["number"] = (value as! NSNumber).doubleValue }
  }
  return out
}
var multi: CFArray?
let names = [kAXTitleAttribute, kAXDescriptionAttribute] as CFArray
let batch = AXUIElementCopyMultipleAttributeValues(hit, names, AXCopyMultipleAttributeOptions(rawValue: 0), &multi)
let batchTypes = (multi as? [AnyObject])?.map { value -> String in
  let type = CFGetTypeID(value)
  return type == CFStringGetTypeID() ? "CFString" : type == CFNumberGetTypeID() ? "CFNumber" : (CFCopyTypeIDDescription(type) as String?) ?? "?"
} ?? []
var frame: [String: Double] = [:]
var position: CFTypeRef?, extent: CFTypeRef?
if AXUIElementCopyAttributeValue(hit, kAXPositionAttribute as CFString, &position) == .success,
   AXUIElementCopyAttributeValue(hit, kAXSizeAttribute as CFString, &extent) == .success {
  var p = CGPoint.zero, s = CGSize.zero
  AXValueGetValue(position as! AXValue, .cgPoint, &p)
  AXValueGetValue(extent as! AXValue, .cgSize, &s)
  frame = ["x": Double(p.x), "y": Double(p.y), "width": Double(s.width), "height": Double(s.height)]
}
emit(["trusted": true, "role": slot(kAXRoleAttribute)["text"] ?? NSNull(), "title": slot(kAXTitleAttribute), "description": slot(kAXDescriptionAttribute), "frame": frame,
      "batchStatus": Int(batch.rawValue), "batchTypes": batchTypes])
