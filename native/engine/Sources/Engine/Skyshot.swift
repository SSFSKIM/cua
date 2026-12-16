import AppKit
import ApplicationServices
import Foundation

// Observation (the spec's Design, "Observation (skyshot)"): get_app_state settles first when the engine just launched the
// app or the app was acted on since its last observation (Settle.swift), enables a web-shaped app's
// accessibility (Enablement.swift), observes a minimized primary window in place with no screenshot (Minimized.swift),
// one off every display or on another Space with no screenshot and its placement named (Placement.swift), and an app
// with no window by its menu bar alone (#659, Windowless.swift), then walks the app's primary window (AXFocusedWindow,
// else AXMainWindow, else the last of AXWindows; Finder's desktop is never one) plus the menu bar's top-level
// items (Walk.swift) and returns a `Skyshot` JSON tree; rendering to the model's text is the service's. `timings`
// carries the per-phase durations and counts the M0 spike measures; the request's switches choose what it prices.

/// How long an app the observation launched is waited for: the vendor's `waitUntilHasPrimaryWindow` 0x1006fbdf0, 5.0 s
/// at 0x100164ae8, polled every 50 ms.
let launchWindowWaitMs: Int64 = 5_000

/// What reading an app's primary window found (F §1.7's three steps): the window; a confirmed absence, every step
/// answered with no window; or a read that failed (the app could not answer, e.g. `kAXErrorCannotComplete`).
enum WindowRead { case window(AXUIElement), absent, failed(AXError) }

/// The errors that confirm an attribute has no window rather than that the app could not be read.
private let absentErrors: Set<AXError> = [.noValue, .attributeUnsupported]

/// Finder's desktop (#659): Finder lists it in AXWindows, and names it its focused and main window when the desktop has
/// focus, but it is no window: a frame over the whole display, no window number, nothing a screenshot or a key could be
/// aimed at. Its role is AXScrollArea, which no window has; its subrole is AXDesktop on the owner's macOS 27 and none
/// on the hosted runner's (run 48491490027), so the role is what names it. Every pick of a primary window skips it, at
/// each of its three steps, so a Finder with no window reads as having none, as any other app does.
func isDesktop(role: String?) -> Bool { role == kAXScrollAreaRole }

/// The element's role as the pick reads it (one attribute read; nil when unread, which is not the desktop).
func liveRole(_ element: AXUIElement) -> String? { stringAttribute(element, kAXRoleAttribute) }

/// The primary window read through `read` (one attribute's value and error), Finder's desktop skipped (`role`, each
/// candidate prepared first, so its read carries the element's timeout): an attribute that names only the desktop
/// answers as one that names no window.
func readPrimaryWindow(_ read: (String) -> (value: CFTypeRef?, error: AXError), role: (AXUIElement) -> String? = liveRole) -> WindowRead {
  var failure: AXError?
  for name in [kAXFocusedWindowAttribute, kAXMainWindowAttribute] {
    let (value, error) = read(name)
    if error == .success, let value, CFGetTypeID(value) == AXUIElementGetTypeID() {
      let window = prepare(value as! AXUIElement)
      if !isDesktop(role: role(window)) { return .window(window) }
    }
    if error != .success, !absentErrors.contains(error) { failure = failure ?? error }
  }
  let (windows, error) = read(kAXWindowsAttribute)
  if error == .success, let last = elementList(windows).reversed().lazy.map(prepare).first(where: { !isDesktop(role: role($0)) }) { return .window(last) }
  if error != .success, !absentErrors.contains(error) { failure = failure ?? error }
  return failure.map { .failed($0) } ?? .absent
}

/// `readPrimaryWindow` on the live application, each read (the application's attributes and the candidates' roles)
/// bounded by the request's deadline as `deadlineBounded` bounds them.
func livePrimaryWindowRead(_ application: AXUIElement, deadline: Int64) -> WindowRead {
  readPrimaryWindow(deadlineBounded(deadline: deadline, now: unixMilliseconds, setTimeout: { AXUIElementSetMessagingTimeout(application, $0) },
                                    copy: { copyAttribute(application, $0) }),
                    role: { element in
                      guard let timeout = boundedMessagingTimeout(leftMs: Double(deadline - unixMilliseconds())) else { return nil }
                      AXUIElementSetMessagingTimeout(element, timeout)
                      return liveRole(element)
                    })
}

/// One attribute read bounded by the request's deadline: each read gets the time left (at most the usual 1 s, at least
/// 50 ms) as its messaging timeout, and once the deadline has passed no read is sent (it answers as a failed read,
/// which the preparation turns into `timeoutReached`).
func deadlineBounded(deadline: Int64, now: @escaping () -> Int64, setTimeout: @escaping (Float) -> Void,
                     copy: @escaping (String) -> (value: CFTypeRef?, error: AXError)) -> (String) -> (value: CFTypeRef?, error: AXError) {
  { name in
    guard let timeout = boundedMessagingTimeout(leftMs: Double(deadline - now())) else { return (nil, .cannotComplete) }
    setTimeout(timeout)
    return copy(name)
  }
}

/// The observation's preparation, the vendor's (0x10014c494 → 0x10014c4f0, its open helper 0x100164860 →
/// 0x1001648c4): an app that is not running is launched. The vendor also reopens a running app whose primary window
/// reads as absent (a non-activating open, which some apps, TextEdit and Finder, answer by opening a window); cua does
/// not (#659, its fourth declared difference here, Windowless.swift): such an app is observed as it is, with no window.
/// The other three (Decision Log, M1b.5; ruling 1ea561bc:782): an app whose read failed is never taken for windowless
/// (its read is retried until the deadline, then `timeoutReached`), where the vendor's failed read reads as no window;
/// a minimized primary window is a window, observed in place, never reopened; and a running app read as having no
/// window is asked `absentRefusal` first, so one whose windows are on another Space, where accessibility lists none
/// (Electron), is refused rather than observed as windowless; the check runs only on an absence, so an app with a
/// window pays nothing for it. The reads are charged to the request's deadline: no launch is sent once it has passed.
/// The launch's own process is the one observed after it, so an app replaced meanwhile is followed. -> {opened, the
/// launch's process (nil when nothing was launched), the pid to observe}.
func prepareTarget<Running>(pid: pid_t?, deadline: Int64, now: () -> Int64, sleep: () -> Void,
                            read: (pid_t) -> WindowRead, absentRefusal: (pid_t) -> EngineError?,
                            open: (_ deadline: Int64) throws -> (running: Running, pid: pid_t)) throws -> (opened: Bool, running: Running?, pid: pid_t) {
  let timeout = EngineError(name: "timeoutReached", "timeoutReached")
  func openNow() throws -> (opened: Bool, running: Running?, pid: pid_t) {
    guard now() < deadline else { throw timeout }
    let (running, openedPid) = try open(min(deadline, now() + launchWindowWaitMs))
    return (true, running, openedPid)
  }
  guard now() < deadline else { throw timeout }
  guard let pid else { return try openNow() }
  while true {
    let found = read(pid)
    guard now() < deadline else { throw timeout }  // a read that ends past the deadline is not accepted
    switch found {
    case .window: return (false, nil, pid)
    case .absent:
      if let refusal = absentRefusal(pid) { throw refusal }
      return (false, nil, pid)
    case .failed:
      sleep()
      guard now() < deadline else { throw timeout }
    }
  }
}

/// Per-phase timings, counts and labels of one observation, returned as `Skyshot.timings`.
struct Timings {
  private var phases: [String: Double] = [:]
  private var values: [String: Any] = [:]

  mutating func add(_ phase: String, _ ms: Double) { phases[phase, default: 0] += ms }
  mutating func set(_ name: String, _ value: Any) { values[name] = value }
  mutating func count(_ name: String, _ by: Int) { values[name] = ((values[name] as? Int) ?? 0) + by }

  /// Runs `body` and adds its duration to `phase`.
  mutating func time<T>(_ phase: String, _ body: () throws -> T) rethrows -> T {
    let start = monotonicMilliseconds()
    defer { add(phase, monotonicMilliseconds() - start) }
    return try body()
  }

  /// Adds another record's phases and takes its values (a concurrent part of the same observation).
  mutating func merge(_ other: Timings) {
    for (phase, ms) in other.phases { add(phase, ms) }
    for (name, value) in other.values { values[name] = value }
  }

  mutating func merge(_ costs: FetchCosts) {
    for (phase, ms) in costs.ms { add(phase, ms) }
    for (name, n) in costs.counts { count(name, n) }
  }

  var wire: [String: Any] {
    var object = values
    for (phase, ms) in phases { object[phase + "Ms"] = (ms * 1000).rounded() / 1000 }
    return object
  }
}

/// A capture started on its own thread; `wait()` joins it and hands back its result with the timings it recorded.
/// `result` and `timings` are written once on that thread before `done` is signalled and read only after `wait()` has
/// taken the signal, which orders the two.
final class PendingCapture<Value>: @unchecked Sendable {
  private let done = DispatchSemaphore(value: 0)
  private var result: Result<Value, Error> = .failure(EngineError(name: "screenCaptureFailed", "The capture did not run."))
  private var timings = Timings()

  init(_ body: @escaping @Sendable (inout Timings) throws -> Value) {
    let thread = Thread { [self] in
      var recorded = Timings()
      let outcome = Result { try body(&recorded) }
      timings = recorded
      result = outcome
      done.signal()
    }
    thread.name = "cua-engine capture"
    thread.start()
  }

  func wait() -> (result: Result<Value, Error>, timings: Timings) {
    done.wait()
    return (result, timings)
  }
}

/// The primary window (F §1.7): AXFocusedWindow, else AXMainWindow, else the last of AXWindows, Finder's desktop skipped
/// at every step (#659, `isDesktop`). Every pick of the app's window goes through here: the input methods', the key
/// window the keyboard refusals read; the observation's through `readPrimaryWindow`, which keeps a failed read apart.
func primaryWindow(of application: AXUIElement, ax: AXOps = .live) -> AXUIElement? {
  let window = { (name: String) in ax.element(application, name).flatMap { isDesktop(role: ax.role($0)) ? nil : $0 } }
  return window(kAXFocusedWindowAttribute) ?? window(kAXMainWindowAttribute)
    ?? elementList(ax.read(application, kAXWindowsAttribute)).reversed().lazy.map(prepare).first(where: { !isDesktop(role: ax.role($0)) })
}

extension Engine {
  /// `get_app_state {app, disableDiff?, includeScreenshot?, outputDirectory}` → Skyshot. The M0 spike's measuring
  /// switches the facade never sends: `valueMarkdown: false` (skip the Markdown fetch), `focusableSelectable: false`
  /// (skip the focusable and selectable settability reads), `webAreaWait: false` (skip the web-area wait), `settle:
  /// true | false` (force or skip the settle that an earlier action otherwise arms). The request's deadline cancels a
  /// settle or a launch wait still running when it passes, as `timeoutReached`.
  func getAppState(_ args: [String: Any], _ context: ExecutionContext) throws -> [String: Any] {
    var timings = Timings()
    let started = monotonicMilliseconds()
    try requireAccessibility()
    let includeScreenshot = args["includeScreenshot"] as? Bool ?? false
    let outputDirectory = args["outputDirectory"] as? String
    if includeScreenshot { guard outputDirectory?.hasPrefix("/") == true else { throw EngineError.invalidArguments("outputDirectory must be an absolute path") } }
    let markdownEnabled = args["valueMarkdown"] as? Bool ?? true
    let interactionFlags = args["focusableSelectable"] as? Bool ?? true
    let webAreaWaitEnabled = args["webAreaWait"] as? Bool ?? true
    // Spike #357 (branch only): `spike357Reuse` "main" (the default: main's adoption), "off" (never adopt the settle's
    // tree) or "reread" (adopt it, less what it read of every text-entry element and of the focused element);
    // `spike357Diag {roles, prefixes}` reads afresh, after the walk, the value of every element read whose role is one of
    // `roles` or whose read string value starts with one of `prefixes`, and answers the timestamps of the reads.
    let spikeReuse = args["spike357Reuse"] as? String ?? "main"
    guard ["main", "off", "reread", "watch"].contains(spikeReuse) else { throw EngineError.invalidArguments("spike357Reuse must be main, off, reread or watch") }
    let spikeDiag = args["spike357Diag"] as? [String: Any]

    var app = try timings.time("resolve") { try resolveApp(args) }
    let target = try timings.time("prepare") {
      try prepareTarget(pid: app.pid, deadline: context.deadline, now: unixMilliseconds, sleep: { usleep(50_000) },
                        read: { pid in livePrimaryWindowRead(AXUIElementCreateApplication(pid), deadline: context.deadline) },
                        absentRefusal: { pid in absentWindowRefusal(pid: pid, app: app.displayName) },
                        open: { deadline in let running = try apps.launch(app, deadline: deadline); return (running, running.processIdentifier) })
    }
    if let running = target.running {
      timings.set(app.isRunning ? "reopened" : "launched", true)
      app = ResolvedApp(appPath: app.appPath, bundleIdentifier: running.bundleIdentifier ?? app.bundleIdentifier, displayName: running.localizedName ?? app.displayName, running: running)
    }
    let opened = target.opened
    let appPid = target.pid
    let application = prepare(AXUIElementCreateApplication(appPid))
    let connection = context.connection
    // The connection drives the app from here: a user event during the observation keeps the re-query flag set.
    observationBegins(app, pid: appPid, connection: connection)
    let webShaped = webAccessibility.isWebShaped(app.appPath)
    timings.set("webShaped", webShaped)

    // After its own launch the engine waits for the window (5 s, polled every 50 ms) and then settles once before the
    // observation; the settle an earlier action armed (or the request forces) runs next. Nothing else settles
    // (observationSettles). A wait or a settle cut by the request's deadline is timeoutReached (the vendor's wait throws
    // it at its own end too, 0x1006fbf70, where cua observes the app windowless, #659), an action's staying armed; a
    // capped settle is reported on the observation.
    if opened {
      _ = timings.time("window") {
        awaitPrimaryWindow(of: application, until: min(context.deadline, unixMilliseconds() + launchWindowWaitMs))
      }
      if unixMilliseconds() >= context.deadline { throw EngineError(name: "timeoutReached", "timeoutReached") }
    }
    var settleMarker: Any?
    var settled: Settled?
    // The process's enablement count before any settle reads the tree: a settled tree is adopted only when no
    // connection has enabled the process since (adoptsSettledTree).
    let generation = processGeneration(launchDate: app.running?.launchDate, pid: appPid)
    let enablementsBefore = webAccessibility.enablements(pid: appPid, launched: generation)
    // When the settles began reading the tree: a settled tree read before the process's Chromium readiness is not adopted.
    let settlesFrom = monotonicClock()
    // Spike #357's "watch" arm: an observer from before the settles to the adoption, so the settle's tree is adopted only
    // when no notification arrived after its last busy walk began (the settle's ten, and value, selection and live-region
    // changes); the notifications that arrived are reported either way.
    let spikeWatched = settleNotifications + [kAXValueChangedNotification, kAXSelectedTextChangedNotification, kAXSelectedChildrenChangedNotification,
                                              kAXRowCountChangedNotification, "AXLiveRegionChanged", "AXLiveRegionCreated", "AXLoadComplete"]
    let spikeWatch = spikeReuse == "watch" ? NotificationObserver(pid: appPid, names: spikeWatched, keep: true) : nil
    for kind in observationSettles(opened: opened, armed: connection.needsSettle.contains(app.key), forced: args["settle"] as? Bool) {
      let prefix = kind == .afterOpen ? "openSettle" : "settle"
      let settleCosts = FetchCosts()
      let requestDeadline = monotonicMilliseconds() + Double(context.deadline - unixMilliseconds())
      let outcome = settle(application, pid: appPid, sampleMs: settleSampleMs(kind, webShaped: webShaped), deadline: requestDeadline, costs: settleCosts)
      let report = outcome.report
      if report.timedOut { throw EngineError(name: "timeoutReached", "timeoutReached") }
      if kind.reusesTree { settled = outcome }  // the open's tree is discarded, as the vendor's (0x100164c0c)
      timings.add(prefix, report.ms)
      let busyWalk = prefix + "BusyWalk"
      for (phase, ms) in settleCosts.ms { timings.add(phase == "settleBusyWalk" ? busyWalk : busyWalk + phase.prefix(1).uppercased() + phase.dropFirst(), ms) }
      for (name, n) in settleCosts.counts { timings.count(busyWalk + name.prefix(1).uppercased() + name.dropFirst(), n) }
      timings.set(prefix, report.capped ? "capped" : "settled")
      timings.set(prefix + "Notifications", report.total)
      timings.set(prefix + "NotificationCounts", report.counts)
      timings.set(prefix + "IgnoredTitleChanges", report.ignoredTitleChanges)
      timings.set(prefix + "BusyWalks", report.busyWalks)
      timings.set(prefix + "BusyVetoes", report.busyVetoes)
      timings.set(prefix + "Observed", report.observed)
      timings.add(prefix + "Observer", report.observerMs)
      if let quietAt = report.quietAtMs { timings.set(prefix + "QuietAtMs", (quietAt * 1000).rounded() / 1000) }
      if report.capped { settleMarker = "capped" }
    }
    connection.needsSettle.remove(app.key)

    var enabledNow = false
    let eligible = enablementEligible(bundleIdentifier: app.bundleIdentifier, webShaped: webShaped)
    // The application element's role read, then the enablement (Enablement.swift `observeEnablement`), on eligible apps.
    if let enabling = webAccessibility.observeEnablement(eligible: eligible, pid: appPid, launched: generation, connection: connection.id,
                                                         access: .live(pid: appPid, launched: generation), timings: &timings) {
      // What the attribute read before this observation touched it: "true", "false" or "unreadable", or "owned" when the
      // engine owns what it set earlier and read nothing; absent when the app lists neither attribute (or is not eligible).
      if let prior = enabling.prior { timings.set("enablementPrior", prior.wire) }
      if let attribute = enabling.set {
        timings.set("enabled", attribute)
        enabledNow = true
      }
    }
    let enablementsAfter = webAccessibility.enablements(pid: appPid, launched: generation)
    // Whether this observation enabled the process's accessibility (#312): its enablement step set the process's
    // `freshSince`, as the process's first observation or a write does. Firefox's accessibility comes on at that first
    // contact with nothing written (its attribute then reads true).
    let enabledAt = webAccessibility.freshSince(pid: appPid, launched: generation).flatMap { $0 >= started ? $0 : nil }
    // Ruling 772 (ChromiumReadiness.swift): a Chromium-family process's tree is read once its complete mode has arrived,
    // the rest of the window after the last accepted enablement write waited out first, within the deadline. One the
    // deadline cuts reads anyway, its entries recorded before readiness (`LineageEntry.recordedAt`), which the action's
    // backstop reads again from their handles.
    let readiness = signposted("observation.chromiumReady") {
      timings.time("chromiumReady") {
        awaitObservationReadiness(app: app, pid: appPid, launched: generation, budgetMs: Double(context.deadline - unixMilliseconds()))
      }
    }
    if readiness.waitedMs > 0 { timings.set("chromiumReadyWaitMs", readiness.waitedMs) }
    if case .deadline = readiness { timings.set("chromiumReady", "deadline") }
    let readyAt = chromiumReadyAt(engine: webAccessibility.pageEngine(app.appPath),
                                  lastWrite: webAccessibility.lastEnablementWrite(pid: appPid, launched: generation))

    // The window is there by now when the engine launched the app and it opened one (waited above); otherwise it is read
    // once more, keeping a failed read apart (`committedWindow`): a confirmed absence is #659's windowless observation
    // (Windowless.swift), the menu bar alone, no screenshot.
    let window = try timings.time("window") {
      try committedWindow(livePrimaryWindowRead(application, deadline: context.deadline), absentRefusal: { absentWindowRefusal(pid: appPid, app: app.displayName) })
    }
    if window == nil { timings.set("windowless", true) }
    // A minimized primary window is observed in place with no screenshot, or refused when it exposes no tree (unless a
    // recorded menu-bar item roots the walk instead of the window).
    let minimized = window.map(isMinimized) ?? false
    if minimized { timings.set("minimized", true) }
    let exposesTree = !minimized || connection.menuRoot(app: app.key) != nil || !elementList(window.flatMap { attribute($0, kAXChildrenAttribute) }).isEmpty
    let minimizedPlan = window == nil
      ? (capture: false, screenshotOmitted: includeScreenshot ? noWindowReason : nil)
      : try minimizedObservation(minimized: minimized, exposesTree: exposesTree, includeScreenshot: includeScreenshot, app: app.displayName)
    // The wait follows any enabling (the named bundles' too) and every Chromium window.
    var waited = false
    var chromium = false
    if webShaped, let window {
      chromium = timings.time("chromiumCheck") { isChromiumWindow(window) }
      timings.set("chromium", chromium)
    }
    let seenBefore = webAccessibility.hasSeenWebArea(pid: appPid, launched: generation)
    if seenBefore { timings.set("webAreaSeen", true) }
    if let window, webAreaWaitNeeded(switchOn: webAreaWaitEnabled, enabledNow: enabledNow, chromium: chromium, seen: seenBefore) {
      let found = timings.time("webAreaWait") { waitForWebArea(under: window) }
      timings.set("webAreaFound", found)
      if found { webAccessibility.noteWebArea(pid: appPid, launched: generation) }
      waited = true
    }

    if args["disableDiff"] as? Bool == true { connection.lineages[app.key] = nil }
    for key in connection.lineages.keys where key.hasPrefix(app.appPath + "#") && key != app.key { connection.lineages[key] = nil }
    let lineage = connection.lineages[app.key] ?? Lineage()
    connection.lineages[app.key] = lineage
    // The watch starts before the walk reads: the app's process and every process whose elements the last revision held.
    timings.time("monitor") {
      lineage.watch(Set([appPid]).union(lineage.current?.owners ?? []), afterRead: false)
      lineage.resetWatches()
    }

    // A recorded menu-bar item (MenuRecord.swift) roots the walk in place of the window and the menu bar, with no
    // screenshot; the header stays the window's.
    let menuRoot = connection.menuRoot(app: app.key)
    if menuRoot != nil { timings.set("menuRoot", true) }
    let menuBarElement = menuRoot != nil ? nil : timings.time("menuBar") { elementAttribute(application, kAXMenuBarAttribute) }
    let menuItems = timings.time("menuBar") { menuBarElement.map { elementList(attribute($0, kAXChildrenAttribute)) } ?? [] }
    let windowFrame = window.flatMap(frame(of:))
    // A window off every display or on another Space (Placement.swift, #367) is observed with no screenshot and its
    // placement named; a minimized window is the minimized rule's.
    let placement = minimized ? nil : window.flatMap { livePlacement(of: $0, application: application, frame: windowFrame) }
    if let placement { timings.set("placement", placement.rawValue) }
    let plan = placementObservation(placement, plan: minimizedPlan, includeScreenshot: includeScreenshot)
    // The window capture runs beside the tree walk (in-sitting tuning iteration 1): it needs only the window and its
    // frame, and the walk does not depend on it, so the observation costs the longer of the two, not their sum.
    // Its file is named with the revision this observation commits, which the Skyshot reports.
    let captureRevision = lineage.nextRevision, displayName = app.displayName
    var pendingCapture: PendingCapture<CapturedScreenshot>?
    if plan.capture, menuRoot == nil, let window {
      // Sound though the SDK does not mark AXUIElement Sendable: the element is an immutable reference (its process and
      // element token never change), and the capture thread only passes it to AX calls, which any thread may make, as
      // the walk's own reads of the same window on this thread do.
      nonisolated(unsafe) let captureWindow = window
      let capturePid = pid(of: window)
      pendingCapture = PendingCapture { [self] timings in
        try capture(window: captureWindow, pid: capturePid, frame: windowFrame, into: outputDirectory!, name: displayName,
                    revision: captureRevision, timings: &timings)
      }
    }
    // The settle's reads stand for the tree only when nothing changed it since (adoptsSettledTree).
    let source: ElementSource
    var spikeInvalidated: Int?
    var spikeAdoptable: ElementSource?
    if let settled, let reused = settled.source, let busyWindow = settled.window, !(readyAt.map { settlesFrom < $0 } ?? false),
       adoptsSettledTree(sameWindow: window.map { CFEqual(busyWindow, $0) } ?? false, enablementsBefore: enablementsBefore, enablementsAfter: enablementsAfter,
                         waited: waited, loadedWebArea: settled.loadedWebArea) {
      spikeAdoptable = reused
    }
    let spikeWouldReuse = spikeAdoptable != nil
    var spikeSince: [String: Int]?
    if let spikeWatch {
      let from = settled?.spike357WalkStartedMono ?? .infinity
      spikeSince = spikeWatch.drain().filter { $0.at >= from }.reduce(into: [:]) { $0[$1.name, default: 0] += 1 }
      spikeWatch.invalidate()
      if !(spikeSince?.isEmpty ?? true) { spikeAdoptable = nil }
      timings.set("spike357WatchRegistered", spikeWatch.registered.count)
    }
    if let reused = spikeAdoptable, spikeReuse != "off" {
      source = reused
      timings.set("settleTreeReused", true)
      if spikeReuse == "reread" {
        let rereadStart = monotonicMilliseconds()
        let focusedKey = elementAttribute(application, kAXFocusedUIElementAttribute).map { ElementKey(element: prepare($0)) }
        spikeInvalidated = reused.spike357Invalidate { element, data in
          typeReadbackTextRoles.contains(data.role) || focusedKey == ElementKey(element: element)
        }
        timings.add("spike357Reread", monotonicMilliseconds() - rereadStart)
      }
    } else {
      source = ElementSource()
      if settled != nil { timings.set("settleTreeReused", false) }
    }
    let deadline = monotonicMilliseconds() + Double(min(observationDeadlineMs, max(0, context.deadline - unixMilliseconds())))
    // On the observation that enabled accessibility, a clipping frame read unplaced is polled until it is a place or its
    // bound passes (`TreeWalk.settleUnplacedClip`, #312); any other observation waits for nothing.
    let clipRereadPoll = enabledAt.map { ClipRereadPoll(enabledAt: $0, deadline: deadline) }
    let walk = TreeWalk(source: source, lineage: lineage, limits: WalkLimits(deadline: deadline), markdown: markdownEnabled,
                        interactionFlags: interactionFlags, chromium: chromium, visibleFrame: menuRoot == nil ? windowFrame : nil,
                        recordsScreenshot: pendingCapture != nil, clipRereadPoll: clipRereadPoll)
    walk.revision.recordedAt = monotonicClock()
    let spikeWalkStartedAt = spike357Now()
    timings.time("walk") { walk.run(window: menuRoot ?? window, menuBar: menuBarElement, menuItems: menuItems) }
    let spikeWalkEndedAt = spike357Now()
    var spikeFresh: [[String: Any]] = []
    var spikeFreshMs = 0.0
    if let spikeDiag {
      let roles = Set(spikeDiag["roles"] as? [String] ?? [])
      let prefixes = spikeDiag["prefixes"] as? [String] ?? []
      let freshStart = monotonicMilliseconds()
      let asString: (CFTypeRef?) -> String? = { value in value.flatMap { CFGetTypeID($0) == CFStringGetTypeID() ? ($0 as! String) : nil } }
      for (element, data) in source.spike357Entries() {
        let cached = asString(data.value)
        guard roles.contains(data.role) || (cached.map { text in prefixes.contains { text.hasPrefix($0) } } ?? false) else { continue }
        let fresh = copyAttribute(element, kAXValueAttribute)
        spikeFresh.append(["role": data.role, "description": data.description ?? NSNull(), "title": data.title ?? NSNull(),
                           "cached": cached ?? NSNull(), "fresh": asString(fresh.value) ?? NSNull(), "freshError": Int(fresh.error.rawValue),
                           "at": spike357Now()])
      }
      spikeFreshMs = monotonicMilliseconds() - freshStart
    }
    walk.revision.menuRoot = menuRoot
    timings.merge(source.costs)
    timings.set("nodes", walk.nodes.count + walk.menuBar.count)
    timings.set("markdownFetches", walk.markdownFetches)
    timings.set("estimatedBytes", walk.bytes)
    timings.set("fetchFailures", walk.failures)
    // A web area the walk itself emitted counts as seen too, so a process whose page was already exposed never waits.
    if webShaped, walk.nodes.contains(where: { $0["role"] as? String == "AXWebArea" }) {
      webAccessibility.noteWebArea(pid: appPid, launched: generation)
    }
    if walk.deadlineHit { timings.set("deadlineHit", true) }
    if walk.budgetHit { timings.set("budgetHit", true) }
    if walk.nodeCapHit { timings.set("nodeCapHit", true) }
    // The guard's record-only reads (#301 item 4).
    if walk.recordOnlyReads > 0 { timings.set("recordOnlyNodes", walk.recordOnlyReads) }
    walk.reportUnplacedClips(&timings)

    var focused: Any = NSNull()
    var selectedText: Any = NSNull()
    var selectedElements: [String] = []
    var focusRead: String?
    timings.time("focus") {
      // The vendor's focus is the application's AXFocusedUIElement (ApplicationUIElement.focusedUIElementContext()
      // 0x100774a9c, tolerating no value and an unsupported attribute; F §1.7), with no fallback. Why a read answered
      // nothing is kept in the timings, so a live comparison can tell an app that answered no focus from one whose
      // focused element the walk did not reach.
      let read = copyAttribute(application, kAXFocusedUIElementAttribute)
      guard let value = read.value, CFGetTypeID(value) == AXUIElementGetTypeID() else {
        focusRead = read.error == .success ? "notAnElement" : "AXError \(read.error.rawValue)"
        return
      }
      let element = prepare(value as! AXUIElement)
      if let token = walk.token(of: element) { focused = token } else { focusRead = "outsideTheWalk" }
      if let text = focusedSelectedText(request: { fetchAttributes(element, $0) }) { selectedText = text }
      // The selected elements the trailer names: the focused element's selected children, else its selected rows.
      for name in [kAXSelectedChildrenAttribute, kAXSelectedRowsAttribute] {
        let selected = elementList(attribute(element, name)).compactMap { walk.token(of: $0) }
        if !selected.isEmpty { selectedElements = selected; break }
      }
    }
    if let focusRead { timings.set("focusRead", focusRead) }
    lineage.commit(walk.revision)
    // A process the walk met for the first time (a panel's service) is watched from now on; it cannot vouch for the time
    // since its elements were read, so it invalidates until the next observation.
    timings.time("monitor") { lineage.watch(Set([appPid]).union(walk.revision.owners), afterRead: true) }
    timings.set("watchedProcesses", lineage.watched)
    // The re-query flag's clearing, taken at the read and applied only once the observation answers (Intervention.swift;
    // R/sky-behaviour.md §23.4); the processes the walk met count as the app's from now on (a panel's service).
    let clearing = observationRead(app, owners: walk.revision.owners, connection: connection)

    // The screenshot's join is the observation's last step that can fail; nothing after it throws.
    let screenshot: Any = try observationAnswered(clearing, connection: connection) {
      guard let pendingCapture else { return NSNull() }
      let joined = timings.time("screenshotJoin") { pendingCapture.wait() }
      timings.merge(joined.timings)
      let image = try joined.result.get()
      guard let window else { return NSNull() }  // a capture runs only for a window
      // What this window's coordinate clicks divide by, and the tree they are checked against (#296), every element of it
      // with whether its children all were recorded (#330).
      let record = timings.time("stalePointRecord") {
        (screenshotRecord(walk.screenshotReads) { AnyHashable(ElementKey(element: $0)) },
         screenshotChildrenRecorded(walk.screenshotReads) { ElementKey(element: $0) })
      }
      lineage.screenshot = ObservedScreenshot(window: window, image: image, nodes: record.0.nodes, frameless: record.0.frameless,
                                              recorded: record.1)
      return image.wire
    }
    timings.add("total", monotonicMilliseconds() - started)

    var truncated: [String: Any] = [:]
    if walk.depthHit { truncated["depth"] = maxDepth }
    if walk.omitted > 0 {
      truncated["count"] = walk.omitted
      // Where the omitted lie (#301), for a walk of the window, which has what it shows to place them by.
      if menuRoot == nil, windowFrame != nil {
        truncated["above"] = walk.omittedAbove
        truncated["below"] = walk.omittedBelow
      }
    }
    // Whether the app is a Catalyst app, which filterActions consults (FUN_100782c24; the renderer's): the vendor's
    // ApplicationUIElement.isCatalystApp 0x100704c88 reads the application's `exhibitsMacCatalystBehavior`
    // (`_AXExhibitsMacCatalystBehavior`, false when it answers none), and the transformation context's init 0x100747490
    // calls it [inference: the context's isCatalyst is the param_2 filterActions reads].
    var appWire = app.appWire
    appWire["catalyst"] = bool(attribute(application, "_AXExhibitsMacCatalystBehavior")) ?? false
    var skyshot: [String: Any] = [
      "app": appWire,
      "window": window.map { windowWire(title: windowTitle($0, pid: pid(of: $0), frame: windowFrame), frame: windowFrame, pid: pid(of: $0), placement: placement) }
        ?? windowlessWire(pid: appPid),
      "lineage": lineage.id,
      "revision": lineage.revision,
      "nodes": walk.nodes,
      "menuBar": walk.menuBar,
      "truncated": truncated.isEmpty ? NSNull() : truncated,
      "screenshot": screenshot,
      "focused": focused,
      "selectedText": selectedText,
      "selectedElements": selectedElements,
      "timings": timings.wire,
    ]
    if let settleMarker { skyshot["settle"] = settleMarker }
    if spikeDiag != nil || spikeReuse != "main" {
      skyshot["spike357"] = [
        "arm": spikeReuse, "wouldReuse": spikeWouldReuse, "invalidated": spikeInvalidated ?? NSNull(),
        "settleStartedAt": settled?.spike357StartedAt ?? NSNull(), "busyWalkStartedAt": settled?.spike357WalkStartedAt ?? NSNull(),
        "busyWalkEndedAt": settled?.spike357WalkEndedAt ?? NSNull(), "walkStartedAt": spikeWalkStartedAt, "walkEndedAt": spikeWalkEndedAt,
        "fresh": spikeFresh, "freshMs": spikeFreshMs, "answeredAt": spike357Now(), "sinceBusyWalk": spikeSince ?? NSNull(),
      ] as [String: Any]
    }
    if let omitted = plan.screenshotOmitted { skyshot["screenshotOmitted"] = omitted }
    // The connection's after-action repairs (#200), as input results carry them: an observation after the last action
    // reports that action's too.
    if let afterActionRepairs = connection.afterAction.wire { skyshot["afterActionRepairs"] = afterActionRepairs }
    return skyshot
  }

  /// The header's title for the observed window (Derivations.swift, `headerTitle`): the window server's name for it,
  /// else its AXTitle; nil when it has neither.
  func windowTitle(_ window: AXUIElement, pid owner: pid_t, frame: CGRect?) -> String? {
    let server = windowNumber(of: window, pid: owner, frame: frame).map(windowServerName) ?? (name: nil, desktopLevel: false)
    let ownerIsFinder = server.desktopLevel && NSRunningApplication(processIdentifier: owner)?.bundleIdentifier == "com.apple.finder"
    return headerTitle(windowName: server.name, axTitle: stringAttribute(window, kAXTitleAttribute).map(bounded),
                       desktopLevel: server.desktopLevel, ownerIsFinder: ownerIsFinder)
  }

}

/// The focused element's selected text the trailer prints, bounded; nil when it has none, and for a password field or
/// one whose role or subrole cannot be read: AXSelectedText is read in one batch with the role and subrole and dropped
/// when that reply classifies the element closed (#405, `classifiedRead`).
func focusedSelectedText(request: ([String]) -> AttributeRead?) -> String? {
  guard case .read(let read) = classifiedRead([kAXSelectedTextAttribute], request: request),
        let value = read.values[kAXSelectedTextAttribute], CFGetTypeID(value) == CFStringGetTypeID() else { return nil }
  let text = value as! String
  return text.isEmpty ? nil : bounded(text)
}

/// The primary window, polled every 50 ms until `deadline` (Unix ms); nil past it (#659's windowless observation at the
/// caller, where the vendor's wait throws `timeoutReached`, 0x1006fbf70).
func awaitPrimaryWindow(of application: AXUIElement, until deadline: Int64) -> AXUIElement? {
  while true {
    if let window = primaryWindow(of: application) { return window }
    if unixMilliseconds() >= deadline { return nil }
    usleep(50_000)
  }
}
