// #683 (the spike, then the gate's raw control): a menu item pressed from outside the engine, by Accessibility alone, on
// the named pid's menu bar, optionally inside a bare fake activation (AppKit-defined subtype 1 posted to the pid before
// the press, subtype 2 after), so the hosted run can tell the app's own activation from one the engine's held activation
// leaks. Hosted runners only. Prints one JSON object {pressStart, pressEnd, activatedAt?, deactivatedAt?, error?} (unix
// ms).
//   menu-press <pid> <menu bar item title> <menu item title> [none|release|hold] [hold ms]
//     none     AXPress on the item, nothing else
//     release  subtype 1, AXPress, subtype 2 as soon as the press returns (the engine's span ends there)
//     hold     subtype 1, AXPress, subtype 2 after <hold ms> (default 2000)
import AppKit
import ApplicationServices
import Foundation

guard ProcessInfo.processInfo.environment["RUNNER_ENVIRONMENT"] == "github-hosted" else { fputs("hosted runners only\n", stderr); exit(2) }
let args = Array(CommandLine.arguments.dropFirst())
guard args.count >= 3, let pid = pid_t(args[0]) else { fputs("usage: menu-press <pid> <bar item> <item> [none|release|hold] [hold ms]\n", stderr); exit(64) }
let mode = args.count > 3 ? args[3] : "none"
let holdMs = args.count > 4 ? Double(args[4]) ?? 2000 : 2000
func now() -> Double { (Date().timeIntervalSince1970 * 1000).rounded() }
func emit(_ object: [String: Any]) {
  let data = try! JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])
  print(String(data: data, encoding: .utf8)!)
  fflush(stdout)
}
func attr(_ e: AXUIElement, _ key: String) -> CFTypeRef? { var v: CFTypeRef?; return AXUIElementCopyAttributeValue(e, key as CFString, &v) == .success ? v : nil }
func children(_ e: AXUIElement) -> [AXUIElement] { attr(e, kAXChildrenAttribute) as? [AXUIElement] ?? [] }
func title(_ e: AXUIElement) -> String? { attr(e, kAXTitleAttribute) as? String }
func role(_ e: AXUIElement) -> String? { attr(e, kAXRoleAttribute) as? String }

let app = AXUIElementCreateApplication(pid)
AXUIElementSetMessagingTimeout(app, 5)
guard let barRef = attr(app, kAXMenuBarAttribute) else { emit(["error": "no menu bar"]); exit(1) }
let bar = barRef as! AXUIElement
guard let barItem = children(bar).first(where: { role($0) == kAXMenuBarItemRole && title($0) == args[1] }),
      let menu = children(barItem).first(where: { role($0) == kAXMenuRole }),
      let item = children(menu).first(where: { role($0) == kAXMenuItemRole && title($0) == args[2] }) else {
  emit(["error": "no \(args[1]) > \(args[2])"]); exit(1)
}

func postAppKit(_ subtype: Int16) -> Bool {
  guard let event = NSEvent.otherEvent(with: .appKitDefined, location: .zero, modifierFlags: NSEvent.ModifierFlags(rawValue: 0xC0000), timestamp: 0,
                                       windowNumber: 0, context: nil, subtype: subtype, data1: 0, data2: 0)?.cgEvent else { return false }
  event.timestamp = DispatchTime.now().uptimeNanoseconds
  event.postToPid(pid)
  return true
}

var out: [String: Any] = ["mode": mode]
if mode != "none" {
  out["activatedAt"] = now()
  out["activationPosted"] = postAppKit(1)
  usleep(30_000)  // the app reads its activation before the press, as the engine's guard leaves it time to
}
out["pressStart"] = now()
let error = AXUIElementPerformAction(item, kAXPressAction as CFString)
out["pressEnd"] = now()
out["pressError"] = Int(error.rawValue)
if mode == "release" {
  out["deactivatedAt"] = now()
  out["deactivationPosted"] = postAppKit(2)
} else if mode == "hold" {
  usleep(UInt32(holdMs * 1000))
  out["deactivatedAt"] = now()
  out["deactivationPosted"] = postAppKit(2)
}
emit(out)
