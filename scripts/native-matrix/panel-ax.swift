// The matrix's own Accessibility writes on TextEdit's panels (#117 M5, rulings 1195 and 1196), outside either engine:
// the harness's device side, never the engine under test, so the lanes meet the same panel and no pointer event is
// posted. Run as a binary compiled into the run directory (./matrix-device.mjs `place` and `panel cancel`):
//   panel-ax move <pid> <x,y,w,h> <x,y,w,h>
//       The window of <pid> at the first bounds (global top-left points, the window list's; within 2 pt) given the
//       second frame's origin: AXPosition alone, never AXSize (ruling 1203: the panel service refuses to shrink the
//       Open panel, and the matrix keeps its size; the frame's size is the caller's record), then its frame read back.
//       -> {"trusted", "found", "windows", "kind", "size", "position", "readBack"}: the AXError of the write (0 is
//       success, null when not attempted; `size` always null) and the frame read back (null when unread). With no
//       top-level window at the bounds, an AXSheet child of one of the app's windows at them (a Save sheet: its own
//       window in the window list, a child in AX) is the panel, `kind` "sheet": a sheet takes no position of its own, so
//       its parent is moved by the sheet's offset from the frame's origin ("parentPosition", that write's AXError),
//       position stays null, and the sheet's frame is read back.
//   panel-ax element <pid> <x,y,w,h> focused|search|name [hit]
//       A read, no write: the frame of an element of that window (or sheet), where the alert guard checks a key case's
//       input lands when the panel could not be placed clear of the alerts (ruling 1203's fallback): `focused`, the
//       app's AXFocusedUIElement when it lies in that window; `search`, its first AXSearchField (breadth first, as
//       cancel walks). -> {"trusted", "found", "windows", "kind", "element", "inWindow", "frame", "walked",
//       "focusedElement"?}: `frame` null when no such element was found or its frame unread; for `focused`,
//       `focusedElement` names the app's focused element wherever it lies ({"role", "subrole", "identifier"}: its
//       AXIdentifier, an app's constant, cut at 80 characters; null when there is none), pilot C-4's question of
//       whether a panel field the trailer showed unfocused held the focus. `name`: the Save sheet's name field (the
//       first element whose AXIdentifier is saveAsNameTextField). For `search` and `name` asked with `hit` (the
//       post-refusal diagnostic alone, never the guard's read: a system-wide hit-test), `hit` names the element
//       Accessibility finds at the field's centre ({"role", "subrole", "identifier", "isField"}: the field or one under
//       it), where a click on the field lands (ruling 1214), null when the field or its frame was not read.
//   panel-ax cancel <pid> <x,y,w,h>
//       That window (or sheet, found as `move` finds it) cancelled: its AXCancelButton pressed; else the first AXButton titled Cancel (or 취소) under it,
//       breadth first (at most 5000 elements, 40 levels); else the window's own AXCancel action.
//       -> {"trusted", "found", "windows", "via": "cancelButton" | "button" | "action" | null, "pressed", "walked"}:
//       `pressed` the AXError of the press (0 is success, null when nothing was found to press).
//   panel-ax empty <pid> <x,y,w,h> <role> <name>
//       A text field of that top-level window emptied (ruling 1229(b): the composing groups' setup, the same write on
//       both lanes and never the engine under test): the one element of <role> under the window (breadth first, as
//       cancel walks) whose AXIdentifier, AXDescription or AXTitle is <name>, its AXValue written "" and its value read
//       back, up to 4 reads 250 ms apart while it is not empty (a web view's value follows its DOM asynchronously).
//       -> {"trusted", "found", "windows", "kind", "count", "walked", "settable", "write", "readBack", "reads"}: `count`
//       the elements that matched (nothing is written unless exactly one did), `settable` whether AXValue is settable
//       there, `write` the AXError of the write (0 is success, null when not attempted), `readBack` the value's length
//       read back (null when unread), never the value.
//   panel-ax caret <pid> <x,y,w,h> <role> <name>
//       TextEdit's document kept around the warm-up's typing (ruling 1278 (b)): it is the scene's fixed text, so it is
//       never emptied. The field found as `empty` finds it. `caret` writes its AXSelectedTextRange at its start and
//       reads its value's length (UTF-16 units) and SHA-256 digest (hex, of its UTF-8) -> {"trusted", "found",
//       "windows", "kind", "windowMatches", "count", "walked", "write", "caret": {"location", "length"} | null,
//       "length", "digest"} (to ./matrix-device.mjs, which keeps them on the device, and compares the reopened
//       document's with them, never printing either).
//   panel-ax close <pid> <x,y,w,h>
//       That top-level window (never a sheet; exactly one of the app's windows at the bounds, as `empty` finds it)
//       closed: its AXCloseButton pressed (ruling 1292: TextEdit's edited document closed once a pristine copy stands
//       beside it, ../repl-parity/scenes-mac.mjs reopenTextEdit). Then, for up to 2 s, until the window is gone: a sheet
//       the close raised on it (the save prompt, which the scene's launch argument NSCloseAlwaysConfirmsChanges NO keeps
//       from asking) is answered by its own button titled Don't Save, never Save or any other; a sheet without that
//       button is left unanswered. -> {"trusted", "found", "windows", "kind", "windowMatches", "pressed", "sheet":
//       "none" | "answered" | "unanswered" | null, "answered"}: `pressed` the AXError of the press (0 is success, null
//       when nothing was pressed), `sheet` null when nothing was pressed, `answered` the AXError of the Don't Save press.
//   panel-ax readings <pid> <x,y,w,h> <role> <name>
//       A read, no write (ruling 1292's probe readings, recorded and never judged): the window's Accessibility tree
//       size, the field's AXValue read once and timed, and the app's Edit > Undo item. The window and the field found as
//       `empty` finds them. -> {"trusted", "found", "windows", "kind", "windowMatches", "count", "walked", "elements",
//       "capped", "valueMs", "valueLength", "undo"}: `elements` the elements under the window (breadth first, at most 5000
//       elements and 40 levels; `capped` true when the walk stopped at its 5000), null unless exactly one window
//       matched; `valueMs` the one AXValue read's time in ms (null when no one field matched or its value was unread),
//       `valueLength` its UTF-16 length; `undo` {"item": "undo" | "cantUndo" | "other" | null, "action": one of
//       UNDO_ACTIONS | "other" | null, "enabled": bool | null}: the Edit menu's first item titled Undo or Can't Undo, as
//       Accessibility reads it without opening the menu (AppKit validates a menu item's title and state when it updates
//       the menu, so it may lag the document), `item` null when the menu bar, its Edit menu or that item was unread.
//   panel-ax raise <pid> <x,y,w,h>
//       That top-level window (never a sheet) raised: its AXRaise action (ruling 1221, H2: a background row's user
//       window that its activation left under another, ../repl-parity/scenes-mac.mjs activateScene `top`).
//       -> {"trusted", "found", "windows", "kind", "raised"}: the AXError of the action (0 is success, null when no
//       top-level window was at the bounds).
// Numbers and booleans only: a title is compared inside, never printed (readings' undo item by fixed codes alone).
// Hosted only (rulings 1188, 1195, 1221, 1229(b), 1278 (b) and 1292): move, cancel, empty, caret, close and raise act on another app's windows, and element and
// readings serve only hosted runs, so each refuses off a GitHub-hosted runner here, before any Accessibility call, however the binary was run (exit 3). It never asks
// for a grant: an untrusted process answers {"trusted": false} and touches nothing.
// Only a fixture's own process (ruling 1141; the whole-branch review's scalpel-2#7): the pid must be one the run's scenes
// run under or the Open and Save panel service, by its bundle id (FIXTURE_BUNDLES), checked here at the action's
// boundary, before any Accessibility call, whatever the caller chose; any other pid, a system prompt's above all
// (UserNotificationCenter, universalAccessAuthWarn, SecurityAgent, CoreServicesUIAgent), is refused (exit 3).
import AppKit
import ApplicationServices
import CryptoKit
import Foundation

func emit(_ object: [String: Any]) {
  let data = try! JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])
  FileHandle.standardOutput.write(data + Data("\n".utf8))
}
let args = CommandLine.arguments
// The verbs that act on one text field of one top-level window, and their argument counts.
let fieldVerbs = ["empty": 6, "caret": 6, "readings": 6]
guard args.count >= 4, ["move", "cancel", "element", "empty", "caret", "close", "readings", "raise"].contains(args[1]), let pid = Int32(args[2]),
      args.count == (["cancel", "close", "raise"].contains(args[1]) ? 4 : fieldVerbs[args[1]] ?? 5) || (args[1] == "element" && args.count == 6 && args[5] == "hit" && args[4] != "focused"),
      args[1] != "element" || ["focused", "search", "name"].contains(args[4]) else {
  FileHandle.standardError.write(Data("usage: panel-ax move <pid> <x,y,w,h> <x,y,w,h> | panel-ax element <pid> <x,y,w,h> focused|search|name | panel-ax cancel|close|raise <pid> <x,y,w,h> | panel-ax empty|caret|readings <pid> <x,y,w,h> <role> <name>\n".utf8))
  exit(64)
}
if ProcessInfo.processInfo.environment["RUNNER_ENVIRONMENT"] != "github-hosted" {
  FileHandle.standardError.write(Data("panel-ax \(args[1]): refused: it runs only on a GitHub-hosted runner (RUNNER_ENVIRONMENT=github-hosted), never on a Mac of the owner's\n".utf8))
  exit(3)
}
// The scenes' apps (../repl-parity/scenes-mac.mjs SCENES: TextEdit, Finder, Chrome for Testing, the Electron fixture) and
// the service that serves TextEdit's Open and Save panels out of process.
let FIXTURE_BUNDLES: Set<String> = ["com.apple.TextEdit", "com.apple.finder", "com.google.chrome.for.testing", "io.github.ssfskim.cua.fixture.electron", "com.apple.appkit.xpc.openAndSavePanelService"]
// A process's bundle id: NSRunningApplication's, else (an XPC service it does not answer for) its executable's enclosing
// bundle's (<bundle>/Contents/MacOS/<executable>). nil when neither is read.
func bundleIdentifier(of pid: pid_t) -> String? {
  if let id = NSRunningApplication(processIdentifier: pid)?.bundleIdentifier { return id }
  var path = [CChar](repeating: 0, count: 4 * Int(MAXPATHLEN))
  guard proc_pidpath(pid, &path, UInt32(path.count)) > 0 else { return nil }
  let executable = URL(fileURLWithPath: String(cString: path))
  guard executable.deletingLastPathComponent().lastPathComponent == "MacOS" else { return nil }
  return Bundle(url: executable.deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent())?.bundleIdentifier
}
let owner = bundleIdentifier(of: pid)
guard let owner, FIXTURE_BUNDLES.contains(owner) else {
  FileHandle.standardError.write(Data("panel-ax \(args[1]): refused: pid \(pid) is \(owner ?? "no readable bundle"), not a fixture's process: only the run's scene apps and the Open and Save panel service are acted on or read, never a system prompt\n".utf8))
  exit(3)
}
guard AXIsProcessTrusted() else { emit(["trusted": false]); exit(0) }
let app = AXUIElementCreateApplication(pid)

func read(_ e: AXUIElement, _ attribute: String) -> CFTypeRef? {
  var value: CFTypeRef?
  return AXUIElementCopyAttributeValue(e, attribute as CFString, &value) == .success ? value : nil
}
func axValue<T>(_ value: CFTypeRef?, _ type: AXValueType, _ empty: T) -> T? {
  guard let value, CFGetTypeID(value) == AXValueGetTypeID() else { return nil }
  var out = empty
  return AXValueGetValue(value as! AXValue, type, &out) ? out : nil
}
func frame(_ e: AXUIElement) -> CGRect? {
  guard let origin = axValue(read(e, kAXPositionAttribute), .cgPoint, CGPoint.zero),
        let size = axValue(read(e, kAXSizeAttribute), .cgSize, CGSize.zero) else { return nil }
  return CGRect(origin: origin, size: size)
}
func rectWire(_ r: CGRect?) -> Any {
  guard let r else { return NSNull() }
  return ["x": Double(r.minX), "y": Double(r.minY), "width": Double(r.width), "height": Double(r.height)]
}
func rect(_ text: String) -> CGRect? {
  let parts = text.split(separator: ",").compactMap { Double($0) }
  return parts.count == 4 ? CGRect(x: parts[0], y: parts[1], width: parts[2], height: parts[3]) : nil
}
func near(_ a: CGRect, _ b: CGRect) -> Bool {
  abs(a.minX - b.minX) <= 2 && abs(a.minY - b.minY) <= 2 && abs(a.width - b.width) <= 2 && abs(a.height - b.height) <= 2
}

guard let bounds = rect(args[3]) else { emit(["trusted": true, "found": false, "failed": "bounds"]); exit(64) }
let windows = (read(app, kAXWindowsAttribute) as? [AXUIElement]) ?? []
let atBounds = { (w: AXUIElement) -> Bool in frame(w).map { near($0, bounds) } ?? false }
// `empty`, `caret` and `readings`, the verbs on a window's contents, and `close` need exactly one of the app's top-level
// windows at the bounds, so a same-app window within the tolerance is never the one written or closed: its target and
// its count come from one scan, so a window whose frame moved between two scans cannot be the one written. The other
// commands take the first match, in one scan of their own.
let emptyMatches: [AXUIElement]? = fieldVerbs[args[1]] != nil || args[1] == "close" ? windows.filter(atBounds) : nil
let topLevel: AXUIElement? = emptyMatches.map { $0.first } ?? windows.first(where: atBounds)
// A Save sheet has a window of its own in the window list but is an AXSheet child of its document in AX
// (scripts/cursor-sitting/ax-state.swift reads it so): with no top-level window at the bounds, the sheet at them, by
// role and frame, under one of the app's windows.
var sheetParent: AXUIElement? = nil
let sheet: AXUIElement? = topLevel != nil ? nil : windows.lazy.compactMap { parent -> AXUIElement? in
  let children = (read(parent, kAXChildrenAttribute) as? [AXUIElement]) ?? []
  guard let found = children.first(where: { (read($0, kAXRoleAttribute) as? String) == kAXSheetRole && (frame($0).map { near($0, bounds) } ?? false) }) else { return nil }
  sheetParent = parent
  return found
}.first
let window = topLevel ?? sheet
var answer: [String: Any] = ["trusted": true, "found": window != nil, "windows": windows.count, "kind": sheet != nil ? "sheet" as Any : (topLevel != nil ? "window" as Any : NSNull())]

if args[1] == "raise" {
  answer["raised"] = topLevel.map { Int(AXUIElementPerformAction($0, kAXRaiseAction as CFString).rawValue) as Any } ?? NSNull()
  emit(answer)
  exit(0)
}

if args[1] == "move" {
  guard let target = rect(args[4]) else { emit(["trusted": true, "found": false, "failed": "frame"]); exit(64) }
  answer["size"] = NSNull(); answer["position"] = NSNull(); answer["readBack"] = NSNull()
  if let sheet, let parent = sheetParent {
    // A sheet takes no size or position of its own: its parent is moved by the sheet's offset from the frame's origin,
    // so the sheet lands there at its own size, and the sheet's frame is read back.
    answer["parentPosition"] = NSNull()
    if let at = frame(sheet), let from = frame(parent) {
      var origin = CGPoint(x: from.minX + target.minX - at.minX, y: from.minY + target.minY - at.minY)
      if let value = AXValueCreate(.cgPoint, &origin) { answer["parentPosition"] = Int(AXUIElementSetAttributeValue(parent, kAXPositionAttribute as CFString, value).rawValue) }
      usleep(200_000)
    }
    answer["readBack"] = rectWire(frame(sheet))
  } else if let window {
    var origin = target.origin
    if let value = AXValueCreate(.cgPoint, &origin) { answer["position"] = Int(AXUIElementSetAttributeValue(window, kAXPositionAttribute as CFString, value).rawValue) }
    usleep(200_000)
    answer["readBack"] = rectWire(frame(window))
  }
  emit(answer)
  exit(0)
}

func title(_ e: AXUIElement) -> String? { read(e, kAXTitleAttribute) as? String }
func role(_ e: AXUIElement) -> String? { read(e, kAXRoleAttribute) as? String }
var walked = 0
// The first element under `root` (breadth first, at most 5000 elements, 40 levels) that `matches`.
func walk(_ root: AXUIElement, _ matches: (AXUIElement) -> Bool) -> AXUIElement? {
  var level: [AXUIElement] = [root], depth = 0
  while !level.isEmpty, depth < 40, walked < 5_000 {
    var next: [AXUIElement] = []
    for e in level where walked < 5_000 {
      walked += 1
      if matches(e) { return e }
      next.append(contentsOf: (read(e, kAXChildrenAttribute) as? [AXUIElement]) ?? [])
    }
    level = next
    depth += 1
  }
  return nil
}

func digest(_ text: String) -> String { SHA256.hash(data: Data(text.utf8)).map { String(format: "%02x", $0) }.joined() }
func value(_ e: AXUIElement) -> String? { read(e, kAXValueAttribute) as? String }
func writeRange(_ e: AXUIElement, _ location: Int, _ length: Int) -> Int? {
  var range = CFRange(location: location, length: length)
  guard let wire = AXValueCreate(.cfRange, &range) else { return nil }
  return Int(AXUIElementSetAttributeValue(e, kAXSelectedTextRangeAttribute as CFString, wire).rawValue)
}
func selectedRange(_ e: AXUIElement) -> CFRange? { axValue(read(e, kAXSelectedTextRangeAttribute), .cfRange, CFRange()) }
func children(_ e: AXUIElement) -> [AXUIElement] { (read(e, kAXChildrenAttribute) as? [AXUIElement]) ?? [] }
// The undo actions TextEdit's text view names (its undo manager's action names, an app's constants); any other is "other".
let UNDO_ACTIONS = ["Typing", "Paste", "Cut", "Delete", "Change", "Replace", "Set Value", "Paste and Match Style"]
// The app's Edit > Undo item, read without opening the menu: the Edit menu's first item titled Undo, Undo <action> or
// Can't Undo, by fixed codes alone (readings' `undo`).
func undoItem() -> [String: Any] {
  var out: [String: Any] = ["item": NSNull(), "action": NSNull(), "enabled": NSNull()]
  guard let raw = read(app, kAXMenuBarAttribute), CFGetTypeID(raw) == AXUIElementGetTypeID(),
        let edit = children(raw as! AXUIElement).first(where: { title($0) == "Edit" }) else { return out }
  let items = children(edit).flatMap { children($0) }
  let undoTitle = { (t: String) -> Bool in t == "Undo" || t.hasPrefix("Undo ") || t.hasPrefix("Can't Undo") || t.hasPrefix("Can\u{2019}t Undo") }
  guard let item = items.first(where: { title($0).map(undoTitle) ?? false }), let text = title(item) else { return out }
  let cant = text.hasPrefix("Can")
  out["item"] = cant ? "cantUndo" : "undo"
  if !cant && text.count > 5 { let action = String(text.dropFirst(5)); out["action"] = UNDO_ACTIONS.contains(action) ? action : "other" }
  out["enabled"] = (read(item, kAXEnabledAttribute) as? Bool).map { $0 as Any } ?? NSNull()
  return out
}

if args[1] == "close" {
  let windowMatches = emptyMatches?.count ?? 0
  answer["windowMatches"] = windowMatches; answer["pressed"] = NSNull(); answer["sheet"] = NSNull(); answer["answered"] = NSNull()
  if windowMatches == 1, let topLevel, let raw = read(topLevel, kAXCloseButtonAttribute), CFGetTypeID(raw) == AXUIElementGetTypeID() {
    let pressed = Int(AXUIElementPerformAction(raw as! AXUIElement, kAXPressAction as CFString).rawValue)
    answer["pressed"] = pressed
    if pressed == 0 {
      answer["sheet"] = "none"
      // The closed window reads no role any more; a sheet on it is its AXSheet child.
      for i in 0..<8 {
        if i > 0 { usleep(250_000) }
        if role(topLevel) == nil { break }
        guard let sheet = children(topLevel).first(where: { role($0) == kAXSheetRole }) else { continue }
        let dontSave = { (t: String) -> Bool in t == "Don't Save" || t == "Don\u{2019}t Save" }
        if let button = walk(sheet, { role($0) == kAXButtonRole && (title($0).map(dontSave) ?? false) }) {
          answer["sheet"] = "answered"
          answer["answered"] = Int(AXUIElementPerformAction(button, kAXPressAction as CFString).rawValue)
        } else { answer["sheet"] = "unanswered" }
        break
      }
    }
  }
  emit(answer)
  exit(0)
}

if fieldVerbs[args[1]] != nil {
  let wanted = args[5]
  let named = { (e: AXUIElement) -> Bool in [kAXIdentifierAttribute, kAXDescriptionAttribute, kAXTitleAttribute].contains { (read(e, $0) as? String) == wanted } }
  var matches: [AXUIElement] = []
  let windowMatches = emptyMatches?.count ?? 0
  // Every match counted (the walk's own bound), so a name two fields share is refused rather than the first written.
  answer["windowMatches"] = windowMatches
  if windowMatches == 1, let topLevel { _ = walk(topLevel, { e in if role(e) == args[4] && named(e) { matches.append(e) }; return false }) }
  answer["count"] = windowMatches == 1 ? matches.count as Any : NSNull(); answer["walked"] = walked
  let field: AXUIElement? = windowMatches == 1 && matches.count == 1 ? matches.first : nil
  if args[1] == "caret" {
    answer["write"] = NSNull(); answer["caret"] = NSNull(); answer["length"] = NSNull(); answer["digest"] = NSNull()
    if let field {
      answer["write"] = writeRange(field, 0, 0).map { $0 as Any } ?? NSNull()
      if let range = selectedRange(field) { answer["caret"] = ["location": range.location, "length": range.length] }
      if let text = value(field) { answer["length"] = text.utf16.count; answer["digest"] = digest(text) }
    }
    emit(answer)
    exit(0)
  }
  if args[1] == "readings" {
    answer["elements"] = windowMatches == 1 ? walked as Any : NSNull(); answer["capped"] = windowMatches == 1 ? (walked >= 5_000) as Any : NSNull()
    answer["valueMs"] = NSNull(); answer["valueLength"] = NSNull()
    if let field {
      let from = DispatchTime.now().uptimeNanoseconds
      let text = value(field)
      let ms = Double(DispatchTime.now().uptimeNanoseconds - from) / 1_000_000
      if let text { answer["valueMs"] = (ms * 100).rounded() / 100; answer["valueLength"] = text.utf16.count }
    }
    answer["undo"] = undoItem()
    emit(answer)
    exit(0)
  }
  answer["settable"] = NSNull(); answer["write"] = NSNull(); answer["readBack"] = NSNull(); answer["reads"] = 0
  if let field {
    var settable: DarwinBoolean = false
    if AXUIElementIsAttributeSettable(field, kAXValueAttribute as CFString, &settable) == .success { answer["settable"] = settable.boolValue }
    answer["write"] = Int(AXUIElementSetAttributeValue(field, kAXValueAttribute as CFString, "" as CFString).rawValue)
    var length: Int? = nil, reads = 0
    while reads < 4, length != 0 {
      if reads > 0 { usleep(250_000) }
      length = (read(field, kAXValueAttribute) as? String).map { $0.utf16.count }
      reads += 1
    }
    answer["readBack"] = length.map { $0 as Any } ?? NSNull(); answer["reads"] = reads
  }
  emit(answer)
  exit(0)
}

if args[1] == "element" {
  answer["element"] = args[4]
  var found: AXUIElement? = nil, inWindow: Any = NSNull()
  if let window {
    if args[4] == "focused" {
      answer["focusedElement"] = NSNull()
      if let raw = read(app, kAXFocusedUIElementAttribute), CFGetTypeID(raw) == AXUIElementGetTypeID() {
        let focused = raw as! AXUIElement
        let named = { (attribute: String) -> Any in (read(focused, attribute) as? String).map { String($0.prefix(80)) as Any } ?? NSNull() }
        answer["focusedElement"] = ["role": named(kAXRoleAttribute), "subrole": named(kAXSubroleAttribute), "identifier": named(kAXIdentifierAttribute)]
        // In the panel: its own window is the panel's, or (a sheet's) it is found under the panel.
        let own = read(focused, kAXWindowAttribute)
        let inside = (own.map { CFEqual($0, window) } ?? false) || CFEqual(focused, window) || walk(window, { CFEqual($0, focused) }) != nil
        inWindow = inside
        if inside { found = focused }
      }
    } else {
      found = args[4] == "search" ? walk(window, { (read($0, kAXSubroleAttribute) as? String) == kAXSearchFieldSubrole })
        : walk(window, { (read($0, kAXIdentifierAttribute) as? String) == "saveAsNameTextField" })
      if args.count == 6 { answer["hit"] = NSNull() }
      if args.count == 6, let field = found, let box = frame(field) {
        var hit: AXUIElement?
        if AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(), Float(box.midX), Float(box.midY), &hit) == .success, let hit {
          let named = { (attribute: String) -> Any in (read(hit, attribute) as? String).map { String($0.prefix(80)) as Any } ?? NSNull() }
          answer["hit"] = ["role": named(kAXRoleAttribute), "subrole": named(kAXSubroleAttribute), "identifier": named(kAXIdentifierAttribute),
                           "isField": CFEqual(hit, field) || walk(field, { CFEqual($0, hit) }) != nil]
        }
      }
    }
  }
  answer["inWindow"] = inWindow
  answer["frame"] = rectWire(found.flatMap { frame($0) })
  answer["walked"] = walked
  emit(answer)
  exit(0)
}

// cancel
var via: Any = NSNull(), pressed: Any = NSNull()
if let window {
  if let raw = read(window, kAXCancelButtonAttribute), CFGetTypeID(raw) == AXUIElementGetTypeID() {
    via = "cancelButton"
    pressed = Int(AXUIElementPerformAction(raw as! AXUIElement, kAXPressAction as CFString).rawValue)
  } else {
    if let found = walk(window, { role($0) == kAXButtonRole && (title($0).map { ["Cancel", "취소"].contains($0) } ?? false) }) {
      via = "button"
      pressed = Int(AXUIElementPerformAction(found, kAXPressAction as CFString).rawValue)
    } else {
      via = "action"
      pressed = Int(AXUIElementPerformAction(window, kAXCancelAction as CFString).rawValue)
    }
  }
}
answer["via"] = via; answer["pressed"] = pressed; answer["walked"] = walked
emit(answer)
