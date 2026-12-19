// The harness's own Accessibility reads for #214's select_text cells (./select-text-hosted.mjs), outside the engine
// under test: what a text element holds and what it reports selected, read independently of the engine's answer.
// Hosted runners only, on the run's fixture processes. Each command prints one JSON object.
//
//   read <pid> <locator> [<location> <length>]
//       The element's AXValue, AXNumberOfCharacters, its attributed string over the whole value (text and runs: each
//       run's attribute keys, font name and family), AXSelectedTextRange, AXSelectedText, AXStringForRange of the
//       selected range (and of the range given), AXFocused, whether AXSelectedTextRange is settable, and on a web
//       element AXSelectedTextMarkerRange's text (AXStringForTextMarkerRange).
//   select <pid> <locator> <location> <length> [<settle ms>]
//       AXSelectedTextRange written (the root-cause sweep's write, never the engine's), then after the settle (100 ms
//       by default) the element read as `read` does, with the write's AXError.
//   ranged <pid> <locator>
//       The element's text in its own range space: AXStringForRange of (0, its value's length) and that read's AXError,
//       else the longest prefix it gives (halving), and AXVisibleCharacterRange.
//   focus <pid>
//       The application's AXFocusedUIElement read as the observation's trailer reads it: the AXError, and the element's
//       role and AXDOMIdentifier when one answered.
//   attrs <pid> <locator>
//       Every attribute the element names and its parameterized attributes' names, each value described (a string cut
//       to 80 units, an element by its role, subrole, AXDOMIdentifier and whether it is the element itself, an array by
//       its count and first items), its children's roles, and its ancestors' roles up to the web area: the probe that
//       tells a WebKit page's text area from its contenteditable (#214).
//   units <pid> <locator> [<location> <length>]
//       The element's own text-marker space against its value (#214's last round): AXValue's length,
//       AXNumberOfCharacters, the marker range over the element (AXTextMarkerRangeForUIElement), its length
//       (AXLengthForTextMarkerRange), its text and whether that equals AXValue, the index of the element's end marker
//       (AXIndexForTextMarker), and its first children's role, AXDOMIdentifier, class list, AXEditableAncestor and
//       children; with a range given, AXSelectedTextRange written first and settled 150 ms, as at the read-back.
//   caret <pid> <locator>
//       #716: the selection's place every way the element tells it: AXValue, AXSelectedTextRange, the range space from 0
//       to past the selection (AXStringForRange, halving), the bounds and lines around the selection's start, and on a web
//       element the selected marker range's text, length and bounds, its start marker's index, line, leaf element and
//       paragraph, and the marker space's text from the element's start to the selection's start.
//   caret <pid> <locator>
//       #716: the selection's place every way the element tells it: AXValue, AXSelectedTextRange, the range space from 0
//       to past the selection (AXStringForRange, halving), the bounds and lines around the selection's start, and on a web
//       element the selected marker range's text, length and bounds, its start marker's index, line, leaf element and
//       paragraph, and the marker space's text from the element's start to the selection's start.
//
// <locator>: `dom:<id>`, the first element (breadth first under the app's windows, at most 6000) whose AXDOMIdentifier
// is <id>; or `role:<AXRole>`, the first element of that role.
import AppKit
import ApplicationServices
import Foundation

// A value with every lone UTF-16 surrogate (a range read that cut a pair) replaced by U+FFFD, which JSON can carry.
func clean(_ value: Any) -> Any {
  if let s = value as? String {
    let units = Array(s.utf16)
    var out: [UInt16] = []
    var i = 0
    while i < units.count {
      let u = units[i]
      if UTF16.isLeadSurrogate(u), i + 1 < units.count, UTF16.isTrailSurrogate(units[i + 1]) { out += [u, units[i + 1]]; i += 2; continue }
      out.append(UTF16.isLeadSurrogate(u) || UTF16.isTrailSurrogate(u) ? 0xFFFD : u)
      i += 1
    }
    return String(utf16CodeUnits: out, count: out.count)
  }
  if let d = value as? [String: Any] { return d.mapValues(clean) }
  if let a = value as? [Any] { return a.map(clean) }
  return value
}
func emit(_ object: [String: Any]) {
  if let data = try? JSONSerialization.data(withJSONObject: clean(object), options: [.sortedKeys]) {
    FileHandle.standardOutput.write(data + Data("\n".utf8))
  } else {
    FileHandle.standardOutput.write(Data("{\"unserializable\":true}\n".utf8))
  }
}
let args = CommandLine.arguments
guard args.count >= 3, ["read", "select", "focus", "ranged", "attrs", "units", "caret"].contains(args[1]), let pid = Int32(args[2]),
      args[1] == "focus" || args.count >= 4 else {
  FileHandle.standardError.write(Data("usage: select-text-ax read <pid> <locator> [<location> <length>] | select <pid> <locator> <location> <length> [<settle ms>] | ranged <pid> <locator> | attrs <pid> <locator> | focus <pid>\n".utf8))
  exit(64)
}
if ProcessInfo.processInfo.environment["RUNNER_ENVIRONMENT"] != "github-hosted" {
  FileHandle.standardError.write(Data("select-text-ax: refused: it runs only on a GitHub-hosted runner (RUNNER_ENVIRONMENT=github-hosted)\n".utf8))
  exit(3)
}
let FIXTURE_BUNDLES: Set<String> = ["com.apple.TextEdit", "com.google.chrome.for.testing", "io.github.ssfskim.cua.fixture.electron", "com.apple.Safari"]
guard let owner = NSRunningApplication(processIdentifier: pid)?.bundleIdentifier, FIXTURE_BUNDLES.contains(owner) else {
  FileHandle.standardError.write(Data("select-text-ax: refused: pid \(pid) is not one of the run's fixture apps\n".utf8))
  exit(3)
}
guard AXIsProcessTrusted() else { emit(["trusted": false]); exit(0) }
let app = AXUIElementCreateApplication(pid)
AXUIElementSetMessagingTimeout(app, 3)

func copy(_ e: AXUIElement, _ attribute: String) -> (CFTypeRef?, AXError) {
  var value: CFTypeRef?
  let error = AXUIElementCopyAttributeValue(e, attribute as CFString, &value)
  return (error == .success ? value : nil, error)
}
func read(_ e: AXUIElement, _ attribute: String) -> CFTypeRef? { copy(e, attribute).0 }
func string(_ value: CFTypeRef?) -> String? {
  guard let value else { return nil }
  if CFGetTypeID(value) == CFStringGetTypeID() { return (value as! String) }
  if CFGetTypeID(value) == CFAttributedStringGetTypeID() { return (value as! NSAttributedString).string }
  return nil
}
func rangeOf(_ value: CFTypeRef?) -> CFRange? {
  guard let value, CFGetTypeID(value) == AXValueGetTypeID() else { return nil }
  var range = CFRange()
  return AXValueGetValue(value as! AXValue, .cfRange, &range) ? range : nil
}
func rangeWire(_ r: CFRange?) -> Any { r.map { ["location": $0.location, "length": $0.length] as [String: Any] } ?? NSNull() }
func parameterized(_ e: AXUIElement, _ attribute: String, _ parameter: CFTypeRef) -> (CFTypeRef?, AXError) {
  var value: CFTypeRef?
  let error = AXUIElementCopyParameterizedAttributeValue(e, attribute as CFString, parameter, &value)
  return (error == .success ? value : nil, error)
}
func axRange(_ location: Int, _ length: Int) -> AXValue {
  var range = CFRange(location: location, length: length)
  return AXValueCreate(.cfRange, &range)!
}
func utf16Length(_ s: String) -> Int { (s as NSString).length }
func children(_ e: AXUIElement) -> [AXUIElement] { (read(e, kAXChildrenAttribute) as? [AXUIElement]) ?? [] }

func locate(_ locator: String) -> (AXUIElement?, Int) {
  let (kind, name) = locator.hasPrefix("dom:") ? ("dom", String(locator.dropFirst(4))) : ("role", String(locator.dropFirst(5)))
  var queue: [AXUIElement] = (read(app, kAXWindowsAttribute) as? [AXUIElement]) ?? []
  var walked = 0
  while !queue.isEmpty, walked < 6000 {
    let e = queue.removeFirst()
    walked += 1
    if kind == "dom", string(read(e, "AXDOMIdentifier")) == name { return (e, walked) }
    if kind == "role", string(read(e, kAXRoleAttribute)) == name { return (e, walked) }
    queue += children(e)
  }
  return (nil, walked)
}

func runs(_ attributed: NSAttributedString) -> [[String: Any]] {
  var out: [[String: Any]] = []
  attributed.enumerateAttributes(in: NSRange(location: 0, length: attributed.length)) { attributes, run, _ in
    let font = attributes[NSAttributedString.Key("AXFont")] as? [String: Any]
    var row: [String: Any] = ["location": run.location, "length": run.length,
                              "keys": attributes.keys.map { $0.rawValue }.sorted()]
    if let name = font?["AXFontName"] as? String { row["font"] = name }
    if let family = font?["AXFontFamily"] as? String { row["family"] = family }
    out.append(row)
  }
  return out
}

func describe(_ e: AXUIElement, given: CFRange?) -> [String: Any] {
  var out: [String: Any] = ["trusted": true, "found": true]
  out["role"] = string(read(e, kAXRoleAttribute)) ?? NSNull()
  out["subrole"] = string(read(e, kAXSubroleAttribute)) ?? NSNull()
  out["focused"] = (read(e, kAXFocusedAttribute) as? Bool) ?? NSNull()
  var settable: DarwinBoolean = false
  out["rangeSettable"] = AXUIElementIsAttributeSettable(e, kAXSelectedTextRangeAttribute as CFString, &settable) == .success ? settable.boolValue : NSNull()
  let (rawValue, valueError) = copy(e, kAXValueAttribute)
  let value = string(rawValue)
  out["value"] = value ?? NSNull()
  out["valueError"] = valueError.rawValue
  out["valueLength"] = value.map { ($0 as NSString).length } ?? NSNull()
  out["numberOfCharacters"] = (read(e, kAXNumberOfCharactersAttribute) as? Int) ?? NSNull()
  if let value, utf16Length(value) > 0 {
    let (attributed, error) = parameterized(e, kAXAttributedStringForRangeParameterizedAttribute, axRange(0, utf16Length(value)))
    if let attributed, CFGetTypeID(attributed) == CFAttributedStringGetTypeID() {
      let a = attributed as! NSAttributedString
      out["attributed"] = ["string": a.string, "length": a.length, "runs": runs(a)]
    } else {
      out["attributed"] = NSNull()
      out["attributedError"] = error.rawValue
    }
  }
  let (rawRange, rangeError) = copy(e, kAXSelectedTextRangeAttribute)
  let selected = rangeOf(rawRange)
  out["selectedRange"] = rangeWire(selected)
  out["selectedRangeError"] = rangeError.rawValue
  let (rawText, textError) = copy(e, kAXSelectedTextAttribute)
  out["selectedText"] = string(rawText) ?? NSNull()
  out["selectedTextError"] = textError.rawValue
  if let selected {
    let (text, error) = parameterized(e, kAXStringForRangeParameterizedAttribute, axRange(selected.location, selected.length))
    out["rangeString"] = string(text) ?? NSNull()
    out["rangeStringError"] = error.rawValue
    // The caret's neighbourhood: 12 units each side of the selection, in the range space.
    let before = max(0, selected.location - 12)
    out["rangeBefore"] = string(parameterized(e, kAXStringForRangeParameterizedAttribute, axRange(before, selected.location - before)).0) ?? NSNull()
    out["rangeAfter"] = string(parameterized(e, kAXStringForRangeParameterizedAttribute, axRange(selected.location + selected.length, 12)).0) ?? NSNull()
  }
  if let given {
    let (text, error) = parameterized(e, kAXStringForRangeParameterizedAttribute, axRange(given.location, given.length))
    out["givenRange"] = rangeWire(given)
    out["givenRangeString"] = string(text) ?? NSNull()
    out["givenRangeStringError"] = error.rawValue
  }
  if let markers = read(e, "AXSelectedTextMarkerRange") {
    let (text, error) = parameterized(e, "AXStringForTextMarkerRange", markers)
    out["markerText"] = string(text) ?? NSNull()
    out["markerTextError"] = error.rawValue
  }
  return out
}

// A value for the attrs probe: its kind and a bounded description.
func described(_ value: CFTypeRef?, of element: AXUIElement, depth: Int = 0) -> Any {
  guard let value else { return NSNull() }
  let type = CFGetTypeID(value)
  if type == CFStringGetTypeID() { let s = value as! String; return (s as NSString).length > 80 ? (s as NSString).substring(to: 80) + "…" : s }
  if type == CFAttributedStringGetTypeID() { return ["attributed": ((value as! NSAttributedString).string as NSString).length] }
  if type == CFBooleanGetTypeID() { return (value as! Bool) }
  if type == CFNumberGetTypeID() { return (value as! NSNumber) }
  if type == AXUIElementGetTypeID() {
    let e = value as! AXUIElement
    let out: [String: Any] = ["role": string(read(e, kAXRoleAttribute)) as Any? ?? NSNull(), "subrole": string(read(e, kAXSubroleAttribute)) as Any? ?? NSNull(),
                              "dom": string(read(e, "AXDOMIdentifier")) as Any? ?? NSNull(), "self": CFEqual(e, element)]
    return out
  }
  if type == AXValueGetTypeID() {
    let v = value as! AXValue
    switch AXValueGetType(v) {
    case .cfRange: var r = CFRange(); AXValueGetValue(v, .cfRange, &r); return ["range": [r.location, r.length]]
    case .cgPoint: var p = CGPoint(); AXValueGetValue(v, .cgPoint, &p); return ["point": [p.x, p.y]]
    case .cgSize: var z = CGSize(); AXValueGetValue(v, .cgSize, &z); return ["size": [z.width, z.height]]
    case .cgRect: var r = CGRect(); AXValueGetValue(v, .cgRect, &r); return ["rect": [r.origin.x, r.origin.y, r.width, r.height]]
    default: return ["axValue": AXValueGetType(v).rawValue]
    }
  }
  if type == CFArrayGetTypeID() {
    let items = value as! [AnyObject]
    return ["count": items.count, "first": depth > 0 ? [] : items.prefix(6).map { described($0, of: element, depth: depth + 1) }]
  }
  if type == CFDictionaryGetTypeID() { return ["dictionaryKeys": ((value as! NSDictionary).allKeys.compactMap { $0 as? String }).sorted()] }
  return ["type": String(describing: CFCopyTypeIDDescription(type) as String)]
}

// #716's caret probe: what tells a caret's place in a rich text's value, read every way the element answers.
func rectWire(_ value: CFTypeRef?) -> Any {
  guard let value, CFGetTypeID(value) == AXValueGetTypeID() else { return NSNull() }
  var r = CGRect()
  return AXValueGetValue(value as! AXValue, .cgRect, &r) ? [r.origin.x, r.origin.y, r.width, r.height] : NSNull()
}
func cut48(_ s: String) -> String { let n = s as NSString; return n.length > 48 ? n.substring(to: 48) : s }
func caret(_ e: AXUIElement) -> [String: Any] {
  var out: [String: Any] = ["trusted": true, "found": true]
  let value = string(read(e, kAXValueAttribute))
  out["value"] = value ?? NSNull()
  out["valueLength"] = value.map(utf16Length) ?? NSNull()
  let selected = rangeOf(read(e, kAXSelectedTextRangeAttribute))
  out["selectedRange"] = rangeWire(selected)
  out["selectedText"] = string(read(e, kAXSelectedTextAttribute)) ?? NSNull()
  out["insertionLine"] = (read(e, "AXInsertionPointLineNumber") as? Int) ?? NSNull()
  guard let selected else { return out }
  let end = selected.location + selected.length
  // The range space from 0 to three units past the selection (by halving where the element refuses that far).
  func prefix(_ n: Int) -> String? { string(parameterized(e, kAXStringForRangeParameterizedAttribute, axRange(0, n)).0) }
  var ranged = prefix(end + 3)
  if ranged == nil {
    var given = 0, refused = end + 3
    while refused - given > 1 { let middle = (given + refused) / 2; if let t = prefix(middle) { given = middle; ranged = t } else { refused = middle } }
  }
  out["ranged"] = ranged ?? NSNull()
  out["boundsBefore"] = selected.location > 0 ? rectWire(parameterized(e, kAXBoundsForRangeParameterizedAttribute, axRange(selected.location - 1, 1)).0) : NSNull()
  out["boundsAt"] = rectWire(parameterized(e, kAXBoundsForRangeParameterizedAttribute, axRange(selected.location, 1)).0)
  out["boundsCaret"] = rectWire(parameterized(e, kAXBoundsForRangeParameterizedAttribute, axRange(selected.location, 0)).0)
  out["lineAt"] = (parameterized(e, kAXLineForIndexParameterizedAttribute, selected.location as CFNumber).0 as? Int) ?? NSNull()
  out["lineBefore"] = selected.location > 0 ? ((parameterized(e, kAXLineForIndexParameterizedAttribute, (selected.location - 1) as CFNumber).0 as? Int) as Any? ?? NSNull()) : NSNull()
  guard let markers = read(e, "AXSelectedTextMarkerRange") else { out["markers"] = false; return out }
  out["markers"] = true
  out["markerText"] = string(parameterized(e, "AXStringForTextMarkerRange", markers).0) ?? NSNull()
  out["markerLength"] = (parameterized(e, "AXLengthForTextMarkerRange", markers).0 as? Int) ?? NSNull()
  out["markerBounds"] = rectWire(parameterized(e, "AXBoundsForTextMarkerRange", markers).0)
  let (start, startError) = parameterized(e, "AXStartTextMarkerForTextMarkerRange", markers)
  out["startError"] = startError.rawValue
  guard let start else { return out }
  out["startIndex"] = (parameterized(e, "AXIndexForTextMarker", start).0 as? Int) ?? NSNull()
  out["startLine"] = (parameterized(e, "AXLineForTextMarker", start).0 as? Int) ?? NSNull()
  let (leaf, leafError) = parameterized(e, "AXUIElementForTextMarker", start)
  out["leafError"] = leafError.rawValue
  if let leaf, CFGetTypeID(leaf) == AXUIElementGetTypeID() {
    let l = leaf as! AXUIElement
    out["leaf"] = ["role": string(read(l, kAXRoleAttribute)) as Any? ?? NSNull(), "self": CFEqual(l, e),
                   "value": string(read(l, kAXValueAttribute)).map(cut48) as Any? ?? NSNull()]
  }
  if let paragraph = parameterized(e, "AXParagraphTextMarkerRangeForTextMarker", start).0 {
    out["paragraph"] = string(parameterized(e, "AXStringForTextMarkerRange", paragraph).0).map(cut48) ?? NSNull()
  }
  // The element's own text from its start to the caret, in the marker space.
  let (whole, wholeError) = parameterized(e, "AXTextMarkerRangeForUIElement", e)
  out["wholeError"] = wholeError.rawValue
  if let whole, let first = parameterized(e, "AXStartTextMarkerForTextMarkerRange", whole).0 {
    let (span, spanError) = parameterized(e, "AXTextMarkerRangeForUnorderedTextMarkers", [first, start] as CFArray)
    out["spanError"] = spanError.rawValue
    if let span {
      let text = string(parameterized(e, "AXStringForTextMarkerRange", span).0)
      out["prefixLength"] = (parameterized(e, "AXLengthForTextMarkerRange", span).0 as? Int) ?? NSNull()
      out["prefixTextLength"] = text.map(utf16Length) ?? NSNull()
      out["prefixTail"] = text.map { s -> String in let n = s as NSString; return n.length > 16 ? n.substring(from: n.length - 16) : s } ?? NSNull()
    }
  }
  return out
}

switch args[1] {
case "caret":
  let (element, walked) = locate(args[3])
  guard let element else { emit(["trusted": true, "found": false, "walked": walked]); exit(0) }
  var out = caret(element)
  out["walked"] = walked
  emit(out)
case "units":
  let (element, walked) = locate(args[3])
  guard let element else { emit(["trusted": true, "found": false, "walked": walked]); exit(0) }
  var out: [String: Any] = ["trusted": true, "found": true, "walked": walked]
  if args.count >= 6, let l = Int(args[4]), let n = Int(args[5]) {
    out["written"] = AXUIElementSetAttributeValue(element, kAXSelectedTextRangeAttribute as CFString, axRange(l, n)).rawValue
    usleep(150_000)
  }
  let value = string(read(element, kAXValueAttribute))
  out["valueLength"] = value.map(utf16Length) ?? NSNull()
  out["numberOfCharacters"] = (read(element, kAXNumberOfCharactersAttribute) as? Int) ?? NSNull()
  out["focused"] = (read(element, kAXFocusedAttribute) as? Bool) ?? NSNull()
  out["selectedRange"] = rangeWire(rangeOf(read(element, kAXSelectedTextRangeAttribute)))
  out["insertionLine"] = (read(element, "AXInsertionPointLineNumber") as? Int) ?? NSNull()
  let (markers, markersError) = parameterized(element, "AXTextMarkerRangeForUIElement", element)
  out["markersError"] = markersError.rawValue
  if let markers {
    let (length, lengthError) = parameterized(element, "AXLengthForTextMarkerRange", markers)
    out["markerLength"] = (length as? Int) ?? NSNull()
    out["markerLengthError"] = lengthError.rawValue
    let (text, textError) = parameterized(element, "AXStringForTextMarkerRange", markers)
    let markerText = string(text)
    out["markerText"] = markerText ?? NSNull()
    out["markerTextError"] = textError.rawValue
    out["markerTextLength"] = markerText.map(utf16Length) ?? NSNull()
    out["markerTextIsValue"] = markerText.map { $0 == value } ?? NSNull()
  }
  if let end = read(element, "AXEndTextMarker") {
    let (index, indexError) = parameterized(element, "AXIndexForTextMarker", end)
    out["endIndex"] = (index as? Int) ?? NSNull()
    out["endIndexError"] = indexError.rawValue
  }
  out["children"] = children(element).prefix(3).map { child -> [String: Any] in
    let editable = read(child, "AXEditableAncestor").flatMap { CFGetTypeID($0) == AXUIElementGetTypeID() ? ($0 as! AXUIElement) : nil }
    return ["role": string(read(child, kAXRoleAttribute)) as Any? ?? NSNull(), "subrole": string(read(child, kAXSubroleAttribute)) as Any? ?? NSNull(),
            "dom": string(read(child, "AXDOMIdentifier")) as Any? ?? NSNull(), "classes": described(read(child, "AXDOMClassList"), of: child),
            "editableAncestor": editable.map { ["self": CFEqual($0, element), "role": string(read($0, kAXRoleAttribute)) as Any? ?? NSNull()] as [String: Any] } as Any? ?? NSNull(),
            "children": children(child).count, "roleDescription": string(read(child, kAXRoleDescriptionAttribute)) as Any? ?? NSNull()]
  }
  emit(out)
case "attrs":
  let (element, walked) = locate(args[3])
  guard let element else { emit(["trusted": true, "found": false, "walked": walked]); exit(0) }
  var names: CFArray?
  let namesError = AXUIElementCopyAttributeNames(element, &names)
  var parameterizedNames: CFArray?
  let parameterizedError = AXUIElementCopyParameterizedAttributeNames(element, &parameterizedNames)
  var attributes: [String: Any] = [:]
  for name in ((names as? [String]) ?? []) where name != kAXChildrenAttribute && name != "AXChildrenInNavigationOrder" {
    let (value, error) = copy(element, name)
    attributes[name] = error == .success ? described(value, of: element) : ["error": error.rawValue]
  }
  // Names a WebKit element answers without listing them.
  var unlisted: [String: Any] = [:]
  for name in ["AXEditableAncestor", "AXHighestEditableAncestor", "AXFocusableAncestor", "AXDOMClassList", "AXDOMIdentifier", "AXRoleDescription",
               "AXInsertionPointLineNumber", "AXPlaceholderValue", "AXValueAutofillAvailable", "AXAutocompleteValue", "AXRequired",
               "AXIsMultiline", "AXTextInputMarkedRange", "AXSelectedTextMarkerRange", "AXStartTextMarker", "AXEndTextMarker", "AXLanguage",
               "AXInvalid", "AXDescription", "AXTitle", "AXEnabled", "AXElementBusy", "AXEditable"] where attributes[name] == nil {
    let (value, error) = copy(element, name)
    unlisted[name] = error == .success ? described(value, of: element) : ["error": error.rawValue]
  }
  let kids = children(element)
  var ancestors: [[String: Any]] = []
  var up: AXUIElement? = (read(element, kAXParentAttribute)).flatMap { CFGetTypeID($0) == AXUIElementGetTypeID() ? ($0 as! AXUIElement) : nil }
  while let parent = up, ancestors.count < 8 {
    let role = string(read(parent, kAXRoleAttribute))
    ancestors.append(["role": role as Any? ?? NSNull(), "subrole": string(read(parent, kAXSubroleAttribute)) as Any? ?? NSNull(),
                      "dom": string(read(parent, "AXDOMIdentifier")) as Any? ?? NSNull()])
    if role == "AXWebArea" { break }
    up = (read(parent, kAXParentAttribute)).flatMap { CFGetTypeID($0) == AXUIElementGetTypeID() ? ($0 as! AXUIElement) : nil }
  }
  emit(["trusted": true, "found": true, "walked": walked, "namesError": namesError.rawValue, "names": ((names as? [String]) ?? []).sorted(),
        "parameterizedError": parameterizedError.rawValue, "parameterized": ((parameterizedNames as? [String]) ?? []).sorted(),
        "attributes": attributes, "unlisted": unlisted, "children": ["count": kids.count, "roles": kids.prefix(12).map { string(read($0, kAXRoleAttribute)) ?? "?" }],
        "ancestors": ancestors])
case "focus":
  let (value, error) = copy(app, kAXFocusedUIElementAttribute)
  var out: [String: Any] = ["trusted": true, "error": error.rawValue]
  if let value, CFGetTypeID(value) == AXUIElementGetTypeID() {
    let e = value as! AXUIElement
    out["role"] = string(read(e, kAXRoleAttribute)) ?? NSNull()
    out["dom"] = string(read(e, "AXDOMIdentifier")) ?? NSNull()
  }
  emit(out)
case "ranged":
  let (element, walked) = locate(args[3])
  guard let element else { emit(["trusted": true, "found": false, "walked": walked]); exit(0) }
  let length = string(read(element, kAXValueAttribute)).map(utf16Length) ?? 0
  func prefix(_ n: Int) -> (String?, AXError) { let (v, e) = parameterized(element, kAXStringForRangeParameterizedAttribute, axRange(0, n)); return (string(v), e) }
  var out: [String: Any] = ["trusted": true, "found": true, "valueLength": length, "visible": rangeWire(rangeOf(read(element, "AXVisibleCharacterRange")))]
  let (whole, wholeError) = prefix(length)
  out["wholeError"] = wholeError.rawValue
  var text = whole
  if text == nil {
    var given = 0, refused = length
    while refused - given > 1 { let middle = (given + refused) / 2; if let t = prefix(middle).0 { given = middle; text = t } else { refused = middle } }
  }
  out["text"] = text ?? NSNull()
  out["length"] = text.map(utf16Length) ?? NSNull()
  emit(out)
case "read":
  let (element, walked) = locate(args[3])
  guard let element else { emit(["trusted": true, "found": false, "walked": walked]); exit(0) }
  var given: CFRange?
  if args.count >= 6, let l = Int(args[4]), let n = Int(args[5]) { given = CFRange(location: l, length: n) }
  var out = describe(element, given: given)
  out["walked"] = walked
  emit(out)
default:  // select
  guard args.count >= 6, let l = Int(args[4]), let n = Int(args[5]) else { exit(64) }
  let settle = args.count >= 7 ? (Int(args[6]) ?? 100) : 100
  let (element, walked) = locate(args[3])
  guard let element else { emit(["trusted": true, "found": false, "walked": walked]); exit(0) }
  let written = AXUIElementSetAttributeValue(element, kAXSelectedTextRangeAttribute as CFString, axRange(l, n))
  usleep(useconds_t(settle * 1000))
  var out = describe(element, given: CFRange(location: l, length: n))
  out["walked"] = walked
  out["written"] = written.rawValue
  emit(out)
}
