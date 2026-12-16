// Spike #357's AX timeline (hosted runners only): `axwatch <pid>` observes the application element for AXValueChanged and
// prints one JSON line per notification, {at, role, description, value}, with the element's value read in the callback,
// so the harness knows when the app's accessibility first held each value. For TextEdit this is the document's timeline.
import AppKit
import ApplicationServices
import Foundation

setvbuf(stdout, nil, _IOLBF, 1 << 16)
guard CommandLine.arguments.count == 2, let pid = Int32(CommandLine.arguments[1]) else { fputs("usage: axwatch <pid>\n", stderr); exit(2) }
func now() -> Double { Date().timeIntervalSince1970 * 1000 }
func attr(_ e: AXUIElement, _ name: String) -> CFTypeRef? {
  var v: CFTypeRef?
  return AXUIElementCopyAttributeValue(e, name as CFString, &v) == .success ? v : nil
}
let callback: AXObserverCallback = { _, element, notification, _ in
  let at = now()
  AXUIElementSetMessagingTimeout(element, 0.2)
  let row: [String: Any] = ["at": at, "n": notification as String, "role": attr(element, kAXRoleAttribute) as? String ?? NSNull(),
                            "description": attr(element, kAXDescriptionAttribute) as? String ?? NSNull(),
                            "value": attr(element, kAXValueAttribute) as? String ?? NSNull(), "readAt": now()]
  if let data = try? JSONSerialization.data(withJSONObject: row, options: [.sortedKeys]), let text = String(data: data, encoding: .utf8) { print(text) }
}
var observer: AXObserver?
guard AXObserverCreate(pid, callback, &observer) == .success, let observer else { fputs("AXObserverCreate failed\n", stderr); exit(1) }
let application = AXUIElementCreateApplication(pid)
let added = AXObserverAddNotification(observer, application, kAXValueChangedNotification as CFString, nil)
print("{\"ready\":true,\"added\":\(added.rawValue),\"at\":\(now())}")
CFRunLoopAddSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(observer), .defaultMode)
CFRunLoopRun()
