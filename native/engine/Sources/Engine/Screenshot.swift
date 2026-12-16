import AppKit
import CoreGraphics
import Foundation
import ImageIO
import ScreenCaptureKit
import UniformTypeIdentifiers

// Screenshot (the spec's Design, "Screenshot"): a JPEG of the key window through ScreenCaptureKit
// (SCContentFilter(desktopIndependentWindow:), SCScreenshotManager.captureImage), at the vendor's size (U1; R/F-helper-
// logic.md §15): the window's bounds times the backing scale factor of the screen that best matches them, 2.0 when none
// does, each side rounded up, then fitted under engine.json's `screenshotLimit` (#657, `screenshotFittedSize`: by default
// at most 2000 px a side and 4,600 visual tokens, so parity with the vendor's size holds up to that limit); quality 0.8,
// written with mode 0600 into the request's outputDirectory (the engine creates
// it, never through a symbolic link: writePrivately) and returned as a file: URL. CGWindowListCreateImage is deprecated
// and not a fallback. Nothing here runs before a request asks for a capture.

let jpegQuality = 0.8
private let captureTimeoutSeconds = 10

func screenCaptureFailed(_ detail: String) -> EngineError { EngineError(name: "screenCaptureFailed", "The screen capture failed. \(detail)") }

func shareableContent() throws -> SCShareableContent {
  try DesktopGate.check("SCShareableContent")
  let box = Box<Result<SCShareableContent, Error>>()
  let done = DispatchSemaphore(value: 0)
  SCShareableContent.getExcludingDesktopWindows(true, onScreenWindowsOnly: true) { content, error in
    box.value = content.map { .success($0) } ?? .failure(error ?? screenCaptureFailed("No shareable content."))
    done.signal()
  }
  guard done.wait(timeout: .now() + .seconds(captureTimeoutSeconds)) == .success, let outcome = box.value else {
    throw screenCaptureFailed("Listing the shareable content timed out.")
  }
  switch outcome {
  case .success(let content): return content
  case .failure(let error): throw screenCaptureFailed(error.localizedDescription)
  }
}

/// The shareable content, listed once and kept: listing it cost 60 of a 134 ms capture on the MacBook (the spec's
/// Surprises). It is listed again when the on-screen window list changed since, when the window is not in it, or when a
/// cached window fails to capture. A change of order alone (another window brought forward) is not a change of list,
/// and the engine's own windows (the agent cursor's panels, EngineWindows) are left out of it, so a cursor appearing
/// never costs a screenshot a re-list (#235).
final class ShareableWindowCache: @unchecked Sendable {
  private let lock = NSLock()
  private var content: SCShareableContent?
  private var windowIDs: Set<CGWindowID> = []

  /// `onScreen` is the on-screen window list this lookup read (the engine's own windows left out), which the capture
  /// keeps with its image as the windows the screenshot's moment held (#316's rule W, StalePoint.swift `newWindowAbove`).
  func window(_ id: CGWindowID, timings: inout Timings, refresh: Bool = false) throws -> (window: SCWindow?, cached: Bool, onScreen: Set<CGWindowID>?) {
    lock.lock()
    defer { lock.unlock() }
    let onScreen = timings.time("screenshotWindowList") { onScreenWindowIDs().map { Set($0).subtracting(EngineWindows.shared.all) } }
    if !refresh, let content, onScreen == nil || onScreen == windowIDs, let window = content.windows.first(where: { $0.windowID == id }) {
      timings.set("screenshotContentCached", true)
      return (window, true, onScreen)
    }
    let fresh = try timings.time("screenshotContent") { try shareableContent() }
    content = fresh
    windowIDs = onScreen ?? []
    timings.set("screenshotContentCached", false)
    return (fresh.windows.first(where: { $0.windowID == id }), false, onScreen)
  }
}

let shareableWindows = ShareableWindowCache()

/// The on-screen window numbers, front to back, from `CGWindowListCreate` (public, but unavailable to Swift by name,
/// so resolved with dlsym; about half a millisecond warm). Nil when it cannot be resolved.
private typealias WindowListCreate = @convention(c) (CGWindowListOption, CGWindowID) -> Unmanaged<CFArray>?
private let windowListCreate: WindowListCreate? = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "CGWindowListCreate").map { unsafeBitCast($0, to: WindowListCreate.self) }

func onScreenWindowIDs() -> [CGWindowID]? {
  guard let windowListCreate, let list = windowListCreate(.optionOnScreenOnly, kCGNullWindowID)?.takeRetainedValue() else { return nil }
  // The array holds the window numbers themselves in its value slots, not CFNumbers.
  return (0..<CFArrayGetCount(list)).map { CGWindowID(UInt(bitPattern: CFArrayGetValueAtIndex(list, $0))) }
}

func captureImage(_ filter: SCContentFilter, _ configuration: SCStreamConfiguration) throws -> CGImage {
  try DesktopGate.check("SCScreenshotManager.captureImage")
  let box = Box<Result<CGImage, Error>>()
  let done = DispatchSemaphore(value: 0)
  SCScreenshotManager.captureImage(contentFilter: filter, configuration: configuration) { image, error in
    box.value = image.map { .success($0) } ?? .failure(error ?? screenCaptureFailed("No image."))
    done.signal()
  }
  guard done.wait(timeout: .now() + .seconds(captureTimeoutSeconds)) == .success, let outcome = box.value else {
    throw screenCaptureFailed("The capture timed out.")
  }
  switch outcome {
  case .success(let image): return image
  case .failure(let error): throw screenCaptureFailed(error.localizedDescription)
  }
}

func jpegData(_ image: CGImage) -> Data? {
  let data = NSMutableData()
  guard let destination = CGImageDestinationCreateWithData(data, UTType.jpeg.identifier as CFString, 1, nil) else { return nil }
  CGImageDestinationAddImage(destination, image, [kCGImageDestinationLossyCompressionQuality: jpegQuality] as CFDictionary)
  return CGImageDestinationFinalize(destination) ? data as Data : nil
}

/// A screen as the size rule reads it: its frame in CoreGraphics' global space (top-left origin, as AX reports window
/// frames) and its backing scale factor.
struct ScreenScale: Equatable {
  let frame: CGRect
  let backingScale: CGFloat
}

/// The vendor's scale for a window frame (F §15, `CGWindow.scale`): the backing scale factor of the best-matching
/// screen, 2.0 when none matches. Best matching is read as the largest intersection with the frame (F §15 marks the
/// reducer unread and infers this), the first screen winning a tie. Read when capturing only: a coordinate click divides
/// by the scale of the image the model was given (`ObservedScreenshot`), whatever the screens say by then.
func screenshotScale(for frame: CGRect, screens: [ScreenScale]) -> CGFloat {
  var best: (area: CGFloat, scale: CGFloat)?
  for screen in screens {
    let overlap = screen.frame.intersection(frame)
    guard !overlap.isNull, overlap.width > 0, overlap.height > 0 else { continue }
    let area = overlap.width * overlap.height
    if best == nil || area > best!.area { best = (area, screen.backingScale) }
  }
  return best?.scale ?? 2.0
}

/// Cocoa screen frames (bottom-left origin at the primary screen, the first) as CoreGraphics' top-left global frames.
func topLeftFrames(cocoa frames: [CGRect]) -> [CGRect] {
  guard let primary = frames.first else { return [] }
  return frames.map { CGRect(x: $0.minX, y: primary.maxY - $0.maxY, width: $0.width, height: $0.height) }
}

/// This Mac's screens now. AppKit keeps NSScreen on the main thread, so this is called there only.
func readScreenScales() -> [ScreenScale] {
  MainActor.assumeIsolated {
    let screens = NSScreen.screens
    return zip(topLeftFrames(cocoa: screens.map(\.frame)), screens).map { ScreenScale(frame: $0, backingScale: $1.backingScaleFactor) }
  }
}

/// The screens as last read on the main thread: read at the engine's start and again on every
/// `NSApplication.didChangeScreenParametersNotification` (a display added, removed, rearranged or rescaled), and read by
/// a capture under a lock, so a capture never waits on the main thread.
final class ScreenScaleCache: @unchecked Sendable {
  private let lock = NSLock()
  private var screens: [ScreenScale] = []
  private let read: () -> [ScreenScale]
  private var observer: NSObjectProtocol?

  init(read: @escaping () -> [ScreenScale] = readScreenScales) { self.read = read }

  /// Reads the screens now and on every change of the screen parameters; called on the main thread, where AppKit posts
  /// the notification.
  func start() {
    refresh()
    observer = NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: nil) {
      [weak self] _ in self?.refresh()
    }
  }

  private func refresh() {
    let fresh = read()
    lock.lock()
    screens = fresh
    lock.unlock()
  }

  var current: [ScreenScale] {
    lock.lock()
    defer { lock.unlock() }
    return screens
  }

  deinit { observer.map(NotificationCenter.default.removeObserver) }
}

let screenScales = ScreenScaleCache()

/// The capture's size in pixels for a window frame in points: each side times the scale, rounded up (the vendor's
/// `frintp`, F §15).
func screenshotPixelSize(_ frame: CGRect, scale: CGFloat) -> (width: Int, height: Int) {
  (Int((frame.width * scale).rounded(.up)), Int((frame.height * scale).rounded(.up)))
}

/// #657: the size a capture of `width` × `height` pixels is taken at under `limit` (Config.swift `ScreenshotLimit`): the
/// size itself when it fits, else the largest size of the same aspect with each side at most the limit's and at most
/// its visual tokens, ⌈w / 28⌉ × ⌈h / 28⌉. Anthropic's reference `resized_size`
/// (platform.claude.com/docs/en/build-with-claude/vision-coordinates, "Resize your image before uploading"): a binary
/// search along the long side, the short side rounded.
func screenshotFittedSize(_ width: Int, _ height: Int, limit: ScreenshotLimit) -> (width: Int, height: Int) {
  guard case let .fit(maxSide, maxTokens) = limit, width > 0, height > 0 else { return (width, height) }
  func fits(_ w: Int, _ h: Int) -> Bool {
    w <= maxSide && h <= maxSide && ((w + 27) / 28) * ((h + 27) / 28) <= maxTokens
  }
  if fits(width, height) { return (width, height) }
  if height > width {
    let turned = screenshotFittedSize(height, width, limit: limit)
    return (turned.height, turned.width)
  }
  let aspect = Double(width) / Double(height)
  let short = { (long: Int) in max(Int((Double(long) / aspect).rounded()), 1) }
  var lo = 1, hi = width  // lo always fits (one pixel a side is one token); hi never does
  while lo + 1 < hi {
    let mid = (lo + hi) / 2
    if fits(mid, short(mid)) { lo = mid } else { hi = mid }
  }
  return (lo, short(lo))
}

/// The screenshot's file name: the engine's pid, the revision its observation reports, and a random part.
func screenshotFileName(revision: Int) -> String { "cua-engine-\(getpid())-\(revision)-\(UUID().uuidString.prefix(8)).jpg" }

/// A screenshot as the capture returned it, with the window frame (in points) it was sized for and the screen's scale
/// it was sized by (a capped image's pixels per point are smaller: its size over the frame, ObservedScreenshot).
struct CapturedScreenshot {
  let url: String
  let width: Int
  let height: Int
  let frame: CGRect
  let scale: CGFloat
  /// The on-screen window numbers read just before the capture (#316): what the screenshot's window list held.
  var windowList: Set<CGWindowID>? = nil
  /// #453: the on-screen windows with their owners, layers and bounds, front to back, read with `windowList` (nil when
  /// unread), and the captured window's number: which of the app's windows lay over it where (OverlayClick.swift
  /// `recordedOverlays`).
  var windowsListed: [ListedWindow]? = nil
  var windowNumber: CGWindowID? = nil

  var wire: [String: Any] { ["url": url, "width": width, "height": height, "scale": Double(scale)] }
}

/// The screenshot coordinate clicks are placed in: the window it shows and its pixels per point on each axis, the
/// returned image's size over the window's frame at the observation. A coordinate click arrives in that image's pixels
/// and is divided by this scale, never by the scale of the display under the window when the click comes: after a
/// display is unplugged or sleeps, or the window moves to another display, that scale can differ and the click would
/// land at twice or half the offset. The vendor keeps its observation's scaling factor the same way
/// (R/F-helper-logic.md §5.2).
///
/// It keeps the tree the observation walked as the screenshot showed it (`nodes`, #296's stale-point record,
/// StalePoint.swift): an observation without a screenshot leaves it, as it leaves the screenshot.
struct ObservedScreenshot {
  let window: AXUIElement
  let scaleX: CGFloat
  let scaleY: CGFloat
  let nodes: [ScreenshotNode<AXUIElement>]
  /// The window's origin (global points, top-left) when the image was captured, which the nodes' frames are relative to:
  /// a click into the moved window is compared in the screenshot's space (StalePoint.swift `stalePointVerdict`).
  let windowOrigin: CGPoint
  /// The on-screen window numbers when the image was captured (#316's rule W, StalePoint.swift `newWindowAbove`): a
  /// window of the app's above this one that the list did not hold is new since the screenshot. Nil when unread.
  let windowList: Set<CGWindowID>?
  /// #453: the windows listed with their bounds when the image was captured, and this window's number then
  /// (`CapturedScreenshot.windowsListed`).
  let windowsListed: [ListedWindow]?
  let windowNumber: CGWindowID?
  /// The image's size in pixels, the space the model's coordinates arrive in (#328: a point outside it is refused).
  let width: Int
  let height: Int
  /// Every element the walk recorded, framed or frameless, with whether it recorded all of the element's children
  /// (#330's rule dL, StalePoint.swift `screenshotChildrenRecorded`).
  let recorded: [ElementKey: Bool]
  /// The walk's frameless elements (#435, StalePoint.swift `screenshotRecord`), which #431's twin search reads beside
  /// `nodes`.
  let frameless: [ScreenshotNode<AXUIElement>]

  init(window: AXUIElement, image: CapturedScreenshot, nodes: [ScreenshotNode<AXUIElement>] = [],
       frameless: [ScreenshotNode<AXUIElement>] = [], recorded: [ElementKey: Bool] = [:]) {
    self.window = window
    self.recorded = recorded
    self.frameless = frameless
    width = image.width
    height = image.height
    windowOrigin = image.frame.origin
    windowList = image.windowList
    windowsListed = image.windowsListed
    windowNumber = image.windowNumber
    scaleX = CGFloat(image.width) / image.frame.width  // the capture refuses a frame under one point
    scaleY = CGFloat(image.height) / image.frame.height
    self.nodes = nodes
  }

  /// A point in the image's pixels as the window-local point in points.
  func windowPoint(_ x: Double, _ y: Double) -> CGPoint { CGPoint(x: CGFloat(x) / scaleX, y: CGFloat(y) / scaleY) }

  /// Whether a point in the image's pixels lies in the image: 0 ≤ x < width and 0 ≤ y < height.
  func contains(_ x: Double, _ y: Double) -> Bool { x >= 0 && x < Double(width) && y >= 0 && y < Double(height) }
}

/// #328: a pointer action's point outside the screenshot it was given in, refused before anything is posted. Such a
/// point lies outside the window the screenshot shows, where an event lands on whatever is there (another app's window,
/// the desktop) or nowhere.
func pointOutsideScreenshot(_ x: Double, _ y: Double, width: Int, height: Int) -> EngineError {
  EngineError(name: "pointOutsideScreenshot",
    "The point (\(coordinateText(x)), \(coordinateText(y))) lies outside the screenshot, which is \(width) × \(height) pixels. Give a point inside it: x from 0 to \(width - 1) and y from 0 to \(height - 1).")
}

/// #334: a drag's end outside the screenshot, which is a drop onto another window or the desktop. That is not
/// supported, so the refusal says the drop cannot be done and gives no range to clamp into, since a clamped end would
/// drop at the source window's edge. Still `pointOutsideScreenshot`. A start outside keeps the sentence above.
let dragEndOutsideScreenshot = EngineError(name: "pointOutsideScreenshot",
  "A drag cannot end outside the window the screenshot shows: dropping onto another app's window or the desktop is not supported. Nothing was sent.")

/// A coordinate as the model wrote it: an integer without a fraction, else at most two decimals.
private func coordinateText(_ value: Double) -> String {
  value == value.rounded() && abs(value) < 1e15 ? String(Int64(value)) : String(format: "%.2f", value)
}

let noScreenshotForCoordinates = EngineError(name: "noScreenshotForCoordinates",
  "There is no screenshot of the app's current window to place the coordinates in. Call getScreenshot to get one, then give coordinates in its pixels.")

extension ConnectionState {
  /// A coordinate click's point in `window`, from its top-left corner in points: (x, y) in the pixels of the
  /// screenshot the app's last observation on this connection returned, divided by that screenshot's scale. Refused,
  /// before anything is posted, when there is no screenshot of `window` to place them in: no observation of the app
  /// returned one yet, the request names a lineage that is not the app's current one (as for an element index), or the
  /// app's primary window is no longer the window the screenshot shows. Refused too when the point lies outside that
  /// screenshot (#328, `pointOutsideScreenshot`): every coordinate a pointer action takes passes here (a click's, a
  /// scroll's, a drag's start and end), so this is the one check. A drag's middle event lies between its two ends, so
  /// inside the screenshot whenever they are. A drag's end (`dragEnd`) outside is refused with #334's sentence.
  func screenshotPoint(_ x: Double, _ y: Double, app: ResolvedApp, window: AXUIElement, lineage wanted: String?,
                       dragEnd: Bool = false) throws -> CGPoint {
    guard let lineage = lineages[app.key], wanted == nil || wanted == lineage.id,
          let screenshot = lineage.screenshot, CFEqual(screenshot.window, window) else { throw noScreenshotForCoordinates }
    guard screenshot.contains(x, y) else {
      throw dragEnd ? dragEndOutsideScreenshot : pointOutsideScreenshot(x, y, width: screenshot.width, height: screenshot.height)
    }
    return screenshot.windowPoint(x, y)
  }
}

extension Engine {
  /// The window's JPEG in `directory`, its file named with `revision`, the revision its observation reports.
  func capture(window: AXUIElement, pid: pid_t, frame: CGRect?, into directory: String, name: String, revision: Int, timings: inout Timings) throws -> CapturedScreenshot {
    try requireScreenRecording()
    guard let frame, frame.width >= 1, frame.height >= 1 else { throw EngineError(name: "noCapturableWindow", "No capturable window found: \(name)") }
    guard let number = timings.time("screenshotWindowNumber", { windowNumber(of: window, pid: pid, frame: frame) }) else {
      throw EngineError(name: "noCapturableWindow", "No capturable window found: \(name)")
    }
    var lookup = try shareableWindows.window(number, timings: &timings)
    guard var target = lookup.window else { throw EngineError(name: "noCapturableWindow", "No capturable window found: \(name)") }
    let configuration = SCStreamConfiguration()
    let scale = screenshotScale(for: frame, screens: screenScales.current)
    let native = screenshotPixelSize(frame, scale: scale)
    // #657: a window over the limit is captured smaller (ScreenCaptureKit scales a window down to the configured size),
    // filling the image exactly: the fitted aspect differs from the window's by under a pixel, which the click's two
    // scales (ObservedScreenshot) absorb. A window within it is captured as before, with nothing else set.
    let limit = try screenshotLimits.current()
    let size = screenshotFittedSize(native.width, native.height, limit: limit)
    if size != native {
      configuration.preservesAspectRatio = false
      timings.set("screenshotCapped", ["limit": limit.name, "from": [native.width, native.height], "to": [size.width, size.height]])
    }
    configuration.width = size.width
    configuration.height = size.height
    configuration.showsCursor = false
    configuration.ignoreShadowsSingleWindow = true
    // Route 3 releases its screen-update hold off the request path (Activation.swift): a capture after an action waits
    // for that release, so it never captures a display the action still holds.
    timings.time("screenshotReleaseWait") { ScreenUpdateReleases.shared.drain() }
    // #453: the app's windows over this one, with their bounds, listed just before each capture attempt (about 0.3 ms,
    // p95 1 ms), the list kept the one of the attempt that captured.
    var listedMs = 0.0
    let (image, listed) = try captureSamplingList(cached: lookup.cached, list: { () -> [ListedWindow]? in
      let started = monotonicMilliseconds()
      defer { listedMs += monotonicMilliseconds() - started }
      return onScreenWindowListRead()
    }, capture: {
      // Spike #357 (branch only): when the capture was asked for and answered, wall-clock ms.
      timings.set("spike357CaptureStartedAt", spike357Now())
      defer { timings.set("spike357CaptureEndedAt", spike357Now()) }
      return try timings.time("screenshotCapture") { try captureImage(SCContentFilter(desktopIndependentWindow: target), configuration) }
    }, refresh: {
      // A cached window that no longer captures: list the shareable content again and retry once.
      lookup = try shareableWindows.window(number, timings: &timings, refresh: true)
      guard let fresh = lookup.window else { throw EngineError(name: "noCapturableWindow", "No capturable window found: \(name)") }
      target = fresh
    })
    timings.add("screenshotWindowsListed", listedMs)
    guard let data = timings.time("screenshotEncode", { jpegData(image) }) else { throw screenCaptureFailed("The image could not be encoded.") }
    let path = try timings.time("screenshotWrite") { try writePrivately(data, into: directory, name: screenshotFileName(revision: revision)) }
    return CapturedScreenshot(url: URL(fileURLWithPath: path).absoluteString, width: image.width, height: image.height, frame: frame, scale: scale,
                              windowList: lookup.onScreen, windowsListed: listed, windowNumber: number)
  }
}

/// One capture with its window list sampled immediately before it (#453; the review of c8858c2a..e7e78424, P2): `list`,
/// then `capture`; when that fails on a cached window (`cached`), `refresh` (the shareable content listed again), `list`
/// again and `capture` once more. Answers the image and the list of the attempt that captured it.
func captureSamplingList<Image, List>(cached: Bool, list: () -> List, capture: () throws -> Image,
                                      refresh: () throws -> Void) throws -> (image: Image, list: List) {
  do {
    let listed = list()
    return (try capture(), listed)
  } catch where cached {
    try refresh()
    let listed = list()
    return (try capture(), listed)
  }
}

/// Writes `data` to a new file `name` created with mode 0600 in `directory` (never replacing one) -> the file's path.
/// The directory is the session's (the service names it under the session's run directory): created here with mode 0700
/// when missing, since the sandboxed worker writes nothing in the default mode, and never followed when it is a symbolic
/// link, since under the scoped sandbox the kernel may write in the run directory and a link put in the directory's
/// place would steer this write out of the session. Its parent is the launcher's, which no cell can replace.
func writePrivately(_ data: Data, into directory: String, name: String) throws -> String {
  let failure = { (what: String) in screenCaptureFailed("\(what): \(String(cString: strerror(errno))).") }
  if mkdir(directory, 0o700) != 0 && errno != EEXIST { throw failure("The screenshot directory \(directory) could not be created") }
  let dir = open(directory, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC)
  guard dir >= 0 else { throw failure("The screenshot directory \(directory) could not be opened (a symbolic link is refused)") }
  defer { close(dir) }
  let fd = openat(dir, name, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW | O_CLOEXEC, 0o600)
  guard fd >= 0 else { throw failure("The image file could not be created") }
  defer { close(fd) }
  var done = 0
  while done < data.count {
    let n = data.withUnsafeBytes { write(fd, $0.baseAddress! + done, data.count - done) }
    if n > 0 { done += n; continue }
    if n < 0 && errno == EINTR { continue }
    throw screenCaptureFailed("The image file could not be written: \(String(cString: strerror(errno))).")
  }
  return (directory as NSString).appendingPathComponent(name)
}
