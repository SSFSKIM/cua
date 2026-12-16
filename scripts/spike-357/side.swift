// Spike #357's side tool (hosted runners only): one JSON request per stdin line, one JSON answer per stdout line.
//   {op:"front", pid, activate?}   activate the app (unless activate:false) and wait up to 2 s for it to be frontmost
//   {op:"window-title", pid}       the app's focused window's AXTitle, and the frontmost pid
//   {op:"te-reset", pid, text}     TextEdit: the focused text area's value set to `text`, the caret put at its end
//   {op:"te-read", pid}            TextEdit: the focused text area's value and selected range
// Adapted from #354's kit (probe/354-measure, scripts/probe-354/tool.swift).
import AppKit
import ApplicationServices
import Foundation

setvbuf(stdout, nil, _IOFBF, 1 << 20)
func now() -> Double { Date().timeIntervalSince1970 * 1000 }
func attr(_ e: AXUIElement, _ name: String) -> CFTypeRef? {
  var v: CFTypeRef?
  return AXUIElementCopyAttributeValue(e, name as CFString, &v) == .success ? v : nil
}
func el(_ v: CFTypeRef?) -> AXUIElement? {
  guard let v, CFGetTypeID(v) == AXUIElementGetTypeID() else { return nil }
  let e = v as! AXUIElement
  AXUIElementSetMessagingTimeout(e, 0.5)
  return e
}
func app(_ pid: pid_t) -> AXUIElement { let a = AXUIElementCreateApplication(pid); AXUIElementSetMessagingTimeout(a, 0.5); return a }
func frontmost() -> Any { NSWorkspace.shared.frontmostApplication?.processIdentifier as Any? ?? NSNull() }
func textArea(_ pid: pid_t, focusing: Bool = false) -> AXUIElement? {
  if let f = el(attr(app(pid), kAXFocusedUIElementAttribute)), attr(f, kAXRoleAttribute) as? String == "AXTextArea" { return f }
  guard focusing, let window = el(attr(app(pid), kAXFocusedWindowAttribute)) else { return nil }
  // The document's text area, found under the focused window and focused (TextEdit's first activation can leave no
  // focused element).
  var queue = [window], i = 0
  while i < queue.count && i < 500 {
    let e = queue[i]; i += 1
    if attr(e, kAXRoleAttribute) as? String == "AXTextArea" {
      _ = AXUIElementSetAttributeValue(e, kAXFocusedAttribute as CFString, kCFBooleanTrue)
      return e
    }
    queue += (attr(e, kAXChildrenAttribute) as? [AnyObject] ?? []).compactMap { el($0 as CFTypeRef) }
  }
  return nil
}
func range(_ e: AXUIElement) -> [Int]? {
  guard let v = attr(e, kAXSelectedTextRangeAttribute), CFGetTypeID(v) == AXValueGetTypeID() else { return nil }
  var r = CFRange()
  return AXValueGetValue(v as! AXValue, .cfRange, &r) ? [r.location, r.length] : nil
}

while let line = readLine() {
  var answer: [String: Any] = ["startedAt": now()]
  do {
    let q = try JSONSerialization.jsonObject(with: Data(line.utf8)) as! [String: Any]
    let pid = (q["pid"] as? NSNumber)?.int32Value ?? 0
    switch q["op"] as? String ?? "" {
    case "front":
      let deadline = Date().addingTimeInterval(2)
      if q["activate"] as? Bool ?? true { answer["activationAccepted"] = NSRunningApplication(processIdentifier: pid)?.activate(options: []) ?? false }
      while NSWorkspace.shared.frontmostApplication?.processIdentifier != pid && Date() < deadline { RunLoop.current.run(until: Date().addingTimeInterval(0.01)) }
      answer["ok"] = NSWorkspace.shared.frontmostApplication?.processIdentifier == pid
    case "window-title":
      if let w = el(attr(app(pid), kAXFocusedWindowAttribute)), let title = attr(w, kAXTitleAttribute) as? String { answer["windowTitle"] = title } else { answer["error"] = "no focused AX window title" }
    case "te-reset":
      guard let f = textArea(pid, focusing: true) else { answer["error"] = "no focused AXTextArea"; break }
      let text = q["text"] as! String
      answer["setValue"] = AXUIElementSetAttributeValue(f, kAXValueAttribute as CFString, text as CFString).rawValue
      var r = CFRange(location: (text as NSString).length, length: 0)
      answer["setRange"] = AXUIElementSetAttributeValue(f, kAXSelectedTextRangeAttribute as CFString, AXValueCreate(.cfRange, &r)!).rawValue
      answer["value"] = attr(f, kAXValueAttribute) as? String ?? NSNull()
      answer["range"] = range(f) as Any? ?? NSNull()
    case "te-read":
      guard let f = textArea(pid) else { answer["error"] = "no focused AXTextArea"; break }
      answer["value"] = attr(f, kAXValueAttribute) as? String ?? NSNull()
      answer["range"] = range(f) as Any? ?? NSNull()
    default: answer["error"] = "unknown op"
    }
  } catch { answer["error"] = "bad request" }
  answer["frontmostPid"] = frontmost()
  answer["endedAt"] = now()
  print(String(data: try! JSONSerialization.data(withJSONObject: answer, options: [.sortedKeys]), encoding: .utf8)!)
  fflush(stdout)
}
