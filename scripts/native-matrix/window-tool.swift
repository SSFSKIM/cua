// The harness's own hand on windows for #663 and #664's hosted cells (./focus-space-stage.mjs builds and runs it; never
// the engine): reads of an app's windows, their Spaces and the front, and the setup steps the cells need done from
// outside the engine. Hosted runners only, on the pids the cell launched. Each command prints one JSON object; `watch`
// prints one per change, then a summary. Ported from #367's kit (probe/367-live, scripts/probe-367/oracle.swift).
//
//   close <pid>                      every AXWindow's close button pressed (#659)
//   roles <pid>                      the focused and main window and AXWindows by role, subrole and number (#659)
//   info <pid> [--window=<n>]        AX windows (number, frame, minimized, fullScreen), the pinned window's CG
//                                    membership (its Spaces, whether in the on-screen list; still read when AXWindows
//                                    no longer lists it on another Space), the active Space, every managed Space, the front
//   minimize <pid> <true|false> [--window=<n>]   AXMinimized on the window
//   fullscreen <pid> <true|false> [--window=<n>] AXFullScreen on the window
//   switch-left | switch-right       Control-arrow through System Events (the route #367 found to switch Spaces there)
//   watch <pid> <interval ms> <duration ms>      the app's AXFocusedUIElement read every interval; a line per change
//                                    {at, role, frame} (unix ms), then {done, reads, failed}
import AppKit
import ApplicationServices
import Darwin
import Foundation

guard ProcessInfo.processInfo.environment["RUNNER_ENVIRONMENT"] == "github-hosted" else { fputs("hosted runners only\n", stderr); exit(2) }
@_silgen_name("_AXUIElementGetWindow") func windowNumber(_ element: AXUIElement, _ number: UnsafeMutablePointer<CGWindowID>) -> AXError
let sky = dlopen("/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", RTLD_LAZY)!
func symbol<T>(_ name: String, _: T.Type) -> T? { dlsym(sky, name).map { unsafeBitCast($0, to: T.self) } }
let connection = symbol("CGSMainConnectionID", (@convention(c) () -> Int32).self)?() ?? 0
let activeSpace = symbol("CGSGetActiveSpace", (@convention(c) (Int32) -> UInt64).self)
let managedSpaces = symbol("CGSCopyManagedDisplaySpaces", (@convention(c) (Int32) -> Unmanaged<CFArray>?).self)
let windowSpaces = symbol("CGSCopySpacesForWindows", (@convention(c) (Int32, Int32, CFArray) -> Unmanaged<CFArray>?).self)

let rawArgs = Array(CommandLine.arguments.dropFirst())
let pinned = rawArgs.first(where: { $0.hasPrefix("--window=") }).flatMap { UInt32($0.dropFirst(9)) }
let args = rawArgs.filter { !$0.hasPrefix("--window=") }
func now() -> Double { Date().timeIntervalSince1970 * 1000 }
func emit(_ object: [String: Any]) {
  let data = try! JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])
  print(String(data: data, encoding: .utf8)!)
  fflush(stdout)
}
func attr(_ e: AXUIElement, _ key: String) -> CFTypeRef? { var v: CFTypeRef?; return AXUIElementCopyAttributeValue(e, key as CFString, &v) == .success ? v : nil }
func axWindows(_ pid: pid_t) -> [AXUIElement] { attr(AXUIElementCreateApplication(pid), kAXWindowsAttribute) as? [AXUIElement] ?? [] }
func number(_ w: AXUIElement) -> UInt32? { var n: CGWindowID = 0; return windowNumber(w, &n) == .success && n > 0 ? n : nil }
func selected(_ pid: pid_t) -> AXUIElement? {
  let ws = axWindows(pid)
  guard let pinned else { return ws.first }
  return ws.first { number($0) == pinned }
}
func rect(_ r: CGRect) -> [String: Double] { ["x": r.origin.x, "y": r.origin.y, "width": r.size.width, "height": r.size.height] }
func frame(_ e: AXUIElement) -> CGRect? {
  guard let p = attr(e, kAXPositionAttribute), let s = attr(e, kAXSizeAttribute), CFGetTypeID(p) == AXValueGetTypeID(), CFGetTypeID(s) == AXValueGetTypeID() else { return nil }
  var pt = CGPoint.zero, sz = CGSize.zero
  guard AXValueGetValue(p as! AXValue, .cgPoint, &pt), AXValueGetValue(s as! AXValue, .cgSize, &sz) else { return nil }
  return CGRect(origin: pt, size: sz)
}
func spaces(of n: UInt32) -> [UInt64] {
  (windowSpaces?(connection, 7, [NSNumber(value: n)] as CFArray)?.takeRetainedValue() as? [NSNumber])?.map { $0.uint64Value } ?? []
}

func info(_ pid: pid_t) -> [String: Any] {
  let on = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
  let onScreen = Set(on.compactMap { $0[kCGWindowNumber as String] as? UInt32 })
  let rows: [[String: Any]] = axWindows(pid).map { w in
    let n = number(w)
    return ["number": n.map { Int($0) } as Any? ?? NSNull(), "title": attr(w, kAXTitleAttribute) as? String ?? "", "frame": frame(w).map(rect) as Any? ?? NSNull(),
            "minimized": attr(w, kAXMinimizedAttribute) as? Bool as Any? ?? NSNull(), "fullScreen": attr(w, "AXFullScreen") as? Bool as Any? ?? NSNull(),
            "spaces": n.map { spaces(of: $0) } as Any? ?? NSNull(), "inOnscreenList": n.map { onScreen.contains($0) } as Any? ?? NSNull()]
  }
  var pinnedRow: [String: Any] = [:]
  if let n = pinned ?? axWindows(pid).first.flatMap(number) {
    let listed = (CGWindowListCopyWindowInfo([.optionIncludingWindow], n) as? [[String: Any]])?.first { ($0[kCGWindowNumber as String] as? UInt32) == n }
    pinnedRow = ["number": Int(n), "found": listed != nil, "ownerPid": listed?[kCGWindowOwnerPID as String] as? Int as Any? ?? NSNull(),
                 "spaces": spaces(of: n), "inOnscreenList": onScreen.contains(n), "inAXWindows": axWindows(pid).contains { number($0) == n }]
  }
  let managed = (managedSpaces?(connection)?.takeRetainedValue() as? [[String: Any]]) ?? []
  let displays: [[String: Any]] = managed.map { d in
    ["current": (d["Current Space"] as? [String: Any])?["ManagedSpaceID"] as? Int as Any? ?? NSNull(),
     "spaces": (d["Spaces"] as? [[String: Any]] ?? []).map { ["id": $0["ManagedSpaceID"] as? Int as Any? ?? NSNull(), "type": $0["type"] as? Int as Any? ?? NSNull()] }]
  }
  let front = NSWorkspace.shared.frontmostApplication
  return ["at": now(), "pid": Int(pid), "windows": rows, "pinned": pinnedRow, "activeSpace": activeSpace.map { Int($0(connection)) } as Any? ?? NSNull(),
          "displays": displays, "frontmost": ["pid": Int(front?.processIdentifier ?? 0), "bundleId": front?.bundleIdentifier ?? ""]]
}

// #659: what the app names as its focused and main window and lists in AXWindows, by role, subrole and window number
// (Finder lists its desktop, AXScrollArea/AXDesktop with no number, among them).
func roles(_ pid: pid_t) -> [String: Any] {
  let app = AXUIElementCreateApplication(pid)
  func describe(_ value: CFTypeRef?) -> Any {
    guard let value, CFGetTypeID(value) == AXUIElementGetTypeID() else { return NSNull() }
    let e = value as! AXUIElement
    return ["role": attr(e, kAXRoleAttribute) as? String as Any? ?? NSNull(), "subrole": attr(e, kAXSubroleAttribute) as? String as Any? ?? NSNull(),
            "number": number(e).map { Int($0) } as Any? ?? NSNull()]
  }
  return ["at": now(), "pid": Int(pid), "focused": describe(attr(app, kAXFocusedWindowAttribute)), "main": describe(attr(app, kAXMainWindowAttribute)),
          "windows": axWindows(pid).map { describe($0) }]
}

// #659: every AXWindow of the app closed by its close button (a harness step, never the engine's): the person's TextEdit
// left with no document, with no AppleEvent to TextEdit, which a hosted runner's automation consent can hang.
func close(_ pid: pid_t) -> [String: Any] {
  let results: [Int] = axWindows(pid).filter { attr($0, kAXRoleAttribute) as? String == kAXWindowRole }.map { w in
    guard let value = attr(w, kAXCloseButtonAttribute), CFGetTypeID(value) == AXUIElementGetTypeID() else { return -1 }
    return Int(AXUIElementPerformAction(value as! AXUIElement, kAXPressAction as CFString).rawValue)
  }
  return ["at": now(), "pressed": results]
}

func set(_ pid: pid_t, _ key: String, _ value: Bool) -> [String: Any] {
  guard let w = selected(pid) else { return ["error": "no such AX window"] }
  return ["axResult": Int(AXUIElementSetAttributeValue(w, key as CFString, value ? kCFBooleanTrue : kCFBooleanFalse).rawValue), "at": now()]
}

func switchSpace(_ left: Bool) -> [String: Any] {
  let script = "with timeout of 3 seconds\n tell application \"System Events\" to key code \(left ? 123 : 124) using control down\nend timeout"
  let task = Process(), errors = Pipe()
  task.executableURL = URL(fileURLWithPath: "/usr/bin/osascript")
  task.arguments = ["-e", script]
  task.standardOutput = FileHandle.nullDevice
  task.standardError = errors
  do { try task.run() } catch { return ["error": error.localizedDescription] }
  let deadline = ProcessInfo.processInfo.systemUptime + 6
  while task.isRunning && ProcessInfo.processInfo.systemUptime < deadline { Thread.sleep(forTimeInterval: 0.05) }
  if task.isRunning { task.terminate(); return ["error": "osascript did not finish within 6 s"] }
  let stderr = String(data: errors.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8) ?? ""
  return ["exitCode": Int(task.terminationStatus), "stderr": String(stderr.prefix(300)), "at": now()]
}

func watch(_ pid: pid_t, intervalMs: Double, durationMs: Double) {
  let app = AXUIElementCreateApplication(pid)
  AXUIElementSetMessagingTimeout(app, 0.1)
  let end = now() + durationMs
  var last: String? = nil, reads = 0, failed = 0
  emit(["ready": true, "at": now()])
  while now() < end {
    let t0 = now()
    var value: CFTypeRef?
    let error = AXUIElementCopyAttributeValue(app, kAXFocusedUIElementAttribute as CFString, &value)
    reads += 1
    var row: [String: Any] = ["at": t0]
    if error == .success, let value, CFGetTypeID(value) == AXUIElementGetTypeID() {
      let element = value as! AXUIElement
      AXUIElementSetMessagingTimeout(element, 0.1)
      row["role"] = attr(element, kAXRoleAttribute) as? String ?? NSNull()
      row["frame"] = frame(element).map(rect) as Any? ?? NSNull()
    } else {
      if error != .noValue && error != .attributeUnsupported { failed += 1 }
      row["role"] = NSNull()
      row["error"] = Int(error.rawValue)
    }
    let key = "\(row["role"] ?? "")|\(row["frame"] ?? "")"
    if key != last { last = key; row["readMs"] = now() - t0; emit(row) }
    let rest = intervalMs - (now() - t0)
    if rest > 0 { Thread.sleep(forTimeInterval: rest / 1000) }
  }
  emit(["done": true, "reads": reads, "failed": failed, "at": now()])
}

let command = args.first ?? ""
if command == "switch-left" || command == "switch-right" { emit(switchSpace(command == "switch-left")); exit(0) }
guard args.count >= 2, let pid = pid_t(args[1]) else { emit(["error": "usage: info|roles|close|minimize|fullscreen|watch <pid> …, or switch-left|switch-right"]); exit(64) }
switch command {
case "info": emit(info(pid))
case "roles": emit(roles(pid))
case "close": emit(close(pid))
case "minimize" where args.count == 3: emit(set(pid, kAXMinimizedAttribute, args[2] == "true"))
case "fullscreen" where args.count == 3: emit(set(pid, "AXFullScreen", args[2] == "true"))
case "watch" where args.count == 4: watch(pid, intervalMs: Double(args[2]) ?? 5, durationMs: Double(args[3]) ?? 3_000)
default: emit(["error": "unknown command"]); exit(64)
}
