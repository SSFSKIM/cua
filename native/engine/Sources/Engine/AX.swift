import ApplicationServices
import Foundation

// Thin helpers over the Accessibility API. Every element the engine touches gets a 1 s messaging timeout (a timeout set
// on the application element does not reach its descendants), so a hung app costs a bounded wait per call.

let elementMessagingTimeout: Float = 1.0

/// The shortest messaging timeout a bounded read is given.
let messagingTimeoutFloorMs: Double = 50

/// The messaging timeout of a read bounded by `leftMs` of a deadline: the time left, at most the usual 1 s and at least
/// `messagingTimeoutFloorMs`; nil once nothing is left (no read is sent).
func boundedMessagingTimeout(leftMs: Double) -> Float? {
  guard leftMs > 0 else { return nil }
  return Float(max(messagingTimeoutFloorMs / 1000, min(Double(elementMessagingTimeout), leftMs / 1000)))
}

func prepare(_ element: AXUIElement) -> AXUIElement {
  AXUIElementSetMessagingTimeout(element, elementMessagingTimeout)
  return element
}

func copyAttribute(_ element: AXUIElement, _ attribute: String) -> (value: CFTypeRef?, error: AXError) {
  var value: CFTypeRef?
  let error = AXUIElementCopyAttributeValue(element, attribute as CFString, &value)
  return (error == .success ? value : nil, error)
}

func attribute(_ element: AXUIElement, _ name: String) -> CFTypeRef? { copyAttribute(element, name).value }

func elementAttribute(_ element: AXUIElement, _ name: String) -> AXUIElement? {
  guard let value = attribute(element, name), CFGetTypeID(value) == AXUIElementGetTypeID() else { return nil }
  return prepare(value as! AXUIElement)
}

func stringAttribute(_ element: AXUIElement, _ name: String) -> String? {
  guard let value = attribute(element, name), CFGetTypeID(value) == CFStringGetTypeID() else { return nil }
  return (value as! String)
}

func pid(of element: AXUIElement) -> pid_t {
  var pid: pid_t = 0
  AXUIElementGetPid(element, &pid)
  return pid
}

/// A value from a batched fetch: nil for the error placeholders AXUIElementCopyMultipleAttributeValues puts in the
/// slot of an attribute the element lacks.
func present(_ value: Any?) -> CFTypeRef? {
  guard let value else { return nil }
  let ref = value as CFTypeRef
  if CFGetTypeID(ref) == AXValueGetTypeID(), AXValueGetType(ref as! AXValue) == .axError { return nil }
  if CFGetTypeID(ref) == CFNullGetTypeID() { return nil }
  return ref
}

/// #453 (ruling 1083): whether a batched fetch's slot explicitly says the attribute is absent: an error placeholder of
/// kAXErrorNoValue or kAXErrorAttributeUnsupported. A missing slot or a null one says nothing.
func absentSlot(_ value: Any?) -> Bool {
  guard let value else { return false }
  let ref = value as CFTypeRef
  guard CFGetTypeID(ref) == AXValueGetTypeID(), AXValueGetType(ref as! AXValue) == .axError else { return false }
  var error = AXError.success
  guard AXValueGetValue(ref as! AXValue, .axError, &error) else { return false }
  return error == .noValue || error == .attributeUnsupported
}

/// #500 (rulings 1083, 1131): whether a batched fetch's slot holds kCFNull: neither a value nor an absence (`absentSlot`)
/// nor a failed read (`failedSlot`), so the attribute is unknown. Kept apart from a failed read because a label compared
/// with a slot null on both sides passes to the next one (`StalePointLabelRead.null`).
func nullSlot(_ value: Any?) -> Bool {
  guard let value else { return false }
  return CFGetTypeID(value as CFTypeRef) == CFNullGetTypeID()
}

/// Whether a batched fetch's slot holds a failed read: an error placeholder whose error is not the attribute's absence
/// (kAXErrorNoValue, kAXErrorAttributeUnsupported), so the element may carry a value this read could not get.
func failedSlot(_ value: Any?) -> Bool {
  guard let value else { return false }
  let ref = value as CFTypeRef
  guard CFGetTypeID(ref) == AXValueGetTypeID(), AXValueGetType(ref as! AXValue) == .axError else { return false }
  var error = AXError.success
  guard AXValueGetValue(ref as! AXValue, .axError, &error) else { return true }
  return error != .noValue && error != .attributeUnsupported
}

/// The elements of an AXChildren value (an empty list for anything else).
func elementList(_ value: CFTypeRef?) -> [AXUIElement] {
  guard let value, CFGetTypeID(value) == CFArrayGetTypeID() else { return [] }
  return (value as! [AnyObject]).compactMap { CFGetTypeID($0) == AXUIElementGetTypeID() ? ($0 as! AXUIElement) : nil }
}

func point(_ value: CFTypeRef?) -> CGPoint? {
  guard let value, CFGetTypeID(value) == AXValueGetTypeID() else { return nil }
  var point = CGPoint.zero
  return AXValueGetValue(value as! AXValue, .cgPoint, &point) ? point : nil
}

func size(_ value: CFTypeRef?) -> CGSize? {
  guard let value, CFGetTypeID(value) == AXValueGetTypeID() else { return nil }
  var size = CGSize.zero
  return AXValueGetValue(value as! AXValue, .cgSize, &size) ? size : nil
}

func bool(_ value: CFTypeRef?) -> Bool? {
  guard let value else { return nil }
  if CFGetTypeID(value) == CFBooleanGetTypeID() { return CFBooleanGetValue((value as! CFBoolean)) }
  if CFGetTypeID(value) == CFNumberGetTypeID() { return (value as! NSNumber).intValue != 0 }
  return nil
}

/// #452 (the review of 023a3bee..e98276d2): a window's frame read before `cutoff` on the engine's clock (`now`), its
/// position and its size each asked with what is left then (`boundedMessagingTimeout`, whose floor a read may run past
/// the cutoff by), and none asked once it has passed.
func frame(of element: AXUIElement, before cutoff: Double, now: () -> Double) -> CGRect? {
  boundedFrame(left: { cutoff - now() }, position: { timeout in
    AXUIElementSetMessagingTimeout(element, timeout)
    defer { AXUIElementSetMessagingTimeout(element, elementMessagingTimeout) }
    return point(attribute(element, kAXPositionAttribute))
  }, size: { timeout in
    AXUIElementSetMessagingTimeout(element, timeout)
    defer { AXUIElementSetMessagingTimeout(element, elementMessagingTimeout) }
    return size(attribute(element, kAXSizeAttribute))
  })
}

/// `frame(of:before:now:)` over its reads: each asked with the messaging timeout of the time `left()` answers just
/// before it, none once that is spent.
func boundedFrame(left: () -> Double, position: (Float) -> CGPoint?, size: (Float) -> CGSize?) -> CGRect? {
  guard let first = boundedMessagingTimeout(leftMs: left()), let origin = position(first),
        let second = boundedMessagingTimeout(leftMs: left()), let extent = size(second) else { return nil }
  return CGRect(origin: origin, size: extent)
}

func frame(of element: AXUIElement) -> CGRect? {
  guard let origin = point(attribute(element, kAXPositionAttribute)), let extent = size(attribute(element, kAXSizeAttribute)) else { return nil }
  return CGRect(origin: origin, size: extent)
}

/// `read` of `element` with what `left` answers (ms) as its messaging timeout, the usual one put back after; nil, nothing
/// sent, once less than `windowFollowReadFloorMs` is left. Unlike `boundedMessagingTimeout` there is no 50 ms floor: the
/// reads it bounds share one short budget (#701's window follow, `windowFollowBudgetMs`).
func boundedRead<T>(_ element: AXUIElement, _ left: () -> Double, _ read: (AXUIElement) -> T?) -> T? {
  let ms = left()
  guard ms >= windowFollowReadFloorMs else { return nil }
  AXUIElementSetMessagingTimeout(element, Float(ms / 1000))
  defer { AXUIElementSetMessagingTimeout(element, elementMessagingTimeout) }
  return read(element)
}

/// A window's frame, its position and its size each a `boundedRead` within what `left` answers.
func frame(of element: AXUIElement, within left: () -> Double) -> CGRect? {
  guard let origin = boundedRead(element, left, { point(attribute($0, kAXPositionAttribute)) }),
        let extent = boundedRead(element, left, { size(attribute($0, kAXSizeAttribute)) }) else { return nil }
  return CGRect(origin: origin, size: extent)
}

func rectWire(_ rect: CGRect?) -> Any {
  guard let rect else { return NSNull() }
  return ["x": Double(rect.origin.x), "y": Double(rect.origin.y), "width": Double(rect.size.width), "height": Double(rect.size.height)]
}

/// The longest a string value runs in a Skyshot: longer ones are cut and marked.
let maxValueLength = 10_000
let truncatedSuffix = "[truncated]"

/// Cuts `text` to `maxValueLength` UTF-16 units without splitting a surrogate pair, marking the cut.
func bounded(_ text: String) -> String {
  let units = text.utf16
  guard units.count > maxValueLength else { return text }
  var end = units.index(units.startIndex, offsetBy: maxValueLength)
  if UTF16.isTrailSurrogate(units[end]) { end = units.index(before: end) }
  return String(text[..<end]) + truncatedSuffix
}

/// A JSON scalar for an attribute value: strings bounded, numbers and booleans as they are, URLs as their absolute
/// string; anything else (points, ranges, elements) has no text form here and is null.
func scalar(_ value: CFTypeRef?) -> Any? {
  guard let value else { return nil }
  let type = CFGetTypeID(value)
  if type == CFStringGetTypeID() { return bounded(value as! String) }
  if type == CFBooleanGetTypeID() { return CFBooleanGetValue((value as! CFBoolean)) }
  if type == CFNumberGetTypeID() {
    let number = value as! NSNumber
    if CFNumberIsFloatType((value as! CFNumber)) {
      let double = number.doubleValue
      return double.isFinite ? double : nil
    }
    return number.int64Value
  }
  if type == CFURLGetTypeID() { return bounded((value as! URL).absoluteString) }
  if type == CFAttributedStringGetTypeID() { return bounded((value as! NSAttributedString).string) }
  return nil
}

/// The pseudo-identity of an element handle for dictionaries: CFEqual and CFHash, as the lineage table compares them.
struct ElementKey: Hashable {
  let element: AXUIElement
  static func == (a: ElementKey, b: ElementKey) -> Bool { CFEqual(a.element, b.element) }
  func hash(into hasher: inout Hasher) { hasher.combine(CFHash(element)) }
}

/// `_AXUIElementGetWindow`, the window number of a window element: SPI, resolved with dlsym and feature-detected; nil
/// when absent, and the caller then matches the window list by owner and bounds.
private typealias GetWindowFunction = @convention(c) (AXUIElement, UnsafeMutablePointer<CGWindowID>) -> AXError
private let getWindowFunction: GetWindowFunction? = {
  guard let symbol = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "_AXUIElementGetWindow") else { return nil }
  return unsafeBitCast(symbol, to: GetWindowFunction.self)
}()

func windowNumber(of window: AXUIElement, pid: pid_t, frame: CGRect?) -> CGWindowID? {
  windowNumber(of: window, pid: pid, readFrame: { frame })
}

/// `windowNumber(of:pid:frame:)` with the frame read (`readFrame`) only when the SPI cannot answer (#452, the review of
/// 023a3bee: a hit-test numbering another window reads no position or size where the SPI answers).
func windowNumber(of window: AXUIElement, pid: pid_t, readFrame: () -> CGRect?) -> CGWindowID? {
  resolvedWindowNumber(spi: {
    guard let getWindowFunction else { return nil }
    var id: CGWindowID = 0
    return getWindowFunction(window, &id) == .success && id != 0 ? id : nil
  }, readFrame: readFrame, matching: { windowNumber(pid: pid, frame: $0) })
}

/// The window's own number by the SPI alone (`_AXUIElementGetWindow`), with no frame fallback: nil when it gives none
/// (#458's restore, which must never take one window for another of the same size).
func axWindowNumber(_ window: AXUIElement) -> CGWindowID? {
  guard let getWindowFunction else { return nil }
  var id: CGWindowID = 0
  return getWindowFunction(window, &id) == .success && id != 0 ? id : nil
}

/// The SPI's number, else the frame read and matched; the frame is read only when the SPI gives none.
func resolvedWindowNumber(spi: () -> CGWindowID?, readFrame: () -> CGRect?, matching: (CGRect) -> CGWindowID?) -> CGWindowID? {
  if let id = spi() { return id }
  return readFrame().flatMap(matching)
}

/// The number of `pid`'s on-screen layer-0 window whose bounds are `frame` (within a point).
private func windowNumber(pid: pid_t, frame: CGRect) -> CGWindowID? {
  guard let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]]
  else { return nil }
  for info in list where (info[kCGWindowOwnerPID as String] as? Int).map(pid_t.init) == pid && (info[kCGWindowLayer as String] as? Int) == 0 {
    guard let bounds = info[kCGWindowBounds as String] as? NSDictionary, let rect = CGRect(dictionaryRepresentation: bounds) else { continue }
    if abs(rect.minX - frame.minX) < 1 && abs(rect.minY - frame.minY) < 1 && abs(rect.width - frame.width) < 1 && abs(rect.height - frame.height) < 1 {
      return (info[kCGWindowNumber as String] as? Int).map { CGWindowID($0) }
    }
  }
  return nil
}

/// A CFRange as the AXValue AXSelectedTextRange takes.
func axRangeValue(_ range: CFRange) -> AXValue {
  var range = range
  return AXValueCreate(.cfRange, &range)!
}

/// An AXSelectedTextRange value as {location, length}; nil for anything that is not a range.
func rangeWire(_ value: CFTypeRef?) -> [String: Int]? {
  guard let value, CFGetTypeID(value) == AXValueGetTypeID(), AXValueGetType(value as! AXValue) == .cfRange else { return nil }
  var range = CFRange()
  guard AXValueGetValue(value as! AXValue, .cfRange, &range) else { return nil }
  return ["location": range.location, "length": range.length]
}
