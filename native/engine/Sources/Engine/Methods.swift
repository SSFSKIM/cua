import AppKit
import ApplicationServices
import Foundation
import ScreenCaptureKit
import os

private let methodsLog = Logger(subsystem: "io.github.ssfskim.cua.engine", category: "menu")

// The protocol's methods (Interfaces, EngineProtocol): ping, status, approve, shutdown, execute with the facade's
// method vocabulary plus resolve_app, and cursor (the agent cursor's per-session identity, switch and hide, #235; additive
// to cua-engine-1: an older engine answers it methodNotFound, which the service takes as no cursor), and endTask (end_task's
// release of the connection's web enablement, #292; additive likewise). Nothing here asks for a permission before a request needs it: status reads the
// grants with the non-prompting preflight calls only. Every execute and the read-only discoverApps are refused while
// the Mac is locked (the spec's Design, "Lock screen"); doctor can still read status.

struct ExecutionContext {
  let connection: ConnectionState
  let receivedAt: Int64
  let hidIdleMs: Int
  let deadline: Int64
  let lineage: String?
}

struct Outcome {
  let result: Result<Any, EngineError>
  var exitAfter = false
}

/// The input methods: every error they return carries the input meta (Interfaces, input errors), paste's included, so a
/// lock-screen refusal reads the same on every input method.
/// The methods that act through the keyboard alone: they move no cursor, but they are its activity.
private let keyboardOnlyMethods: Set<String> = ["press_key", "type_text", "paste"]

private let inputMethods: Set<String> = ["click", "press_key", "type_text", "paste", "drag", "perform_secondary_action", "scroll", "select_text", "set_value"]

/// Only the prologue knows that an interrupted request never reached its method.
/// Absence of a method's meta after dispatch isn't proof that input was withheld.
private func checkBeforeDispatch(_ method: String, _ context: @autoclosure () -> ExecutionContext) throws {
  guard NativeStop.current?.requested == true else { return }
  if inputMethods.contains(method) { throw withMeta(nativeStopRequested, .beforeInput(context())) }
  throw nativeStopRequested
}

/// The methods that only observe, which leave a menu press's after-action watch running (#683).
let observingMethods: Set<String> = ["get_app_state", "list_apps", "resolve_app"]

final class Engine: @unchecked Sendable {
  let paths: ServerPaths
  let apps: AppDirectory
  private let appInventory: () -> [[String: Any]]
  /// Per process, the web enablement (Enablement.swift); the server's engine keeps its record (#293).
  let webAccessibility: WebAccessibility
  /// The intervention tap and its ledger (Intervention.swift).
  let intervention: InterventionMonitor
  let inputAdmission = InputAdmission()
  let ownership = AppOwnership()
  let readProcess: (pid_t) -> AppProcess?
  let processPath: (pid_t) -> String?
  /// The owner's per-app route-4 override, `routes` in engine.json as read at launch (Config.swift).
  let routes: [String: Int]
  /// Route 3's consecutive guard failures per app, for `routeAdvice` and status (Routes.swift).
  let routeAdvice = RouteAdviceTracker()
  /// The held activations of menus and focus holds, one per process across connections (MenuSpan.swift, FocusHold.swift).
  let heldActivations = HeldActivations()
  /// press_key's last post per app, which settles a type_text's snapshot soon after (TypeReadbackSettle.swift, #354).
  let recentKeys = RecentKeyPosts()
  /// press_key's last focus-moving key per app and the focus before it, which a key sequence soon after settles (#663,
  /// FocusSettle.swift).
  let recentFocusMoves = RecentFocusMoves<AXUIElement>()
  /// The posted pointer presses and select_text's ranges per process, which an accessibility action on the process's
  /// text waits for or type_text expects (ClickOrdering.swift, #359).
  let clickOrdering = ClickOrdering()
  /// The workspace's real activations and deactivations, which make a held process's activation stale.
  private var activationObservers: [NSObjectProtocol] = []
  /// Whether the Mac is locked now (the session dictionary; replaced in the unit tests).
  let screenLocked: () -> Bool
  /// The pasteboard a paste writes: the general one (Paste.swift; the unit tests write pasteboards of their own).
  let pasteboardAccess: () -> PasteboardAccess
  /// One paste at a time across every connection, from the snapshot through the restore (Pasteboard.swift).
  let pasteLock = FIFOLock()
  /// The outside world of the paste's route-3 activation (Paste.swift): the system's, replaced in the unit tests.
  let pasteActivation: ActivationSystem
  /// The paste's effect reading of the application's focused element within a budget (Paste.swift `effectReading`): the
  /// live one when nil, replaced in the unit tests (#361's, whose fake fields have no process to read).
  let pasteEffectReading: ((AXUIElement, Double) -> EffectReading?)?
  /// The paste's notification source (`pasteNotificationSource`), given the effect watch it reports to: the live rule
  /// when nil, replaced in the unit tests (#600), which post the field's notifications to the watch themselves.
  let pasteNotifications: ((PasteEffect) -> NotificationSource)?
  /// The agent cursor (Cursor/CursorHub.swift): the live one draws; the default keeps its state and draws nothing.
  let cursor: CursorHub
  /// The after-action watches of closed connections, still running (#237, Activation.swift).
  let closedWatches = ClosedConnectionWatches()
  /// The device's switch, `cursor` in engine.json as read at launch (Config.swift): off, no session draws a cursor.
  let cursorEnabled: Bool
  /// The cursor's diagnostic arm, `cursorDebug` in engine.json as read at launch (Config.swift); nil for none.
  let cursorDebug: CursorDebug?
  /// `screenshotLimit` in engine.json as it is now (Config.swift `ScreenshotLimitSetting`, #657): the size a capture fits.
  let screenshotLimits: ScreenshotLimitSetting
  /// The monotonic clock (ms) the web enablement stamps its writes on and the Chromium readiness wait reads (#366,
  /// ChromiumReadiness.swift), and the sleeper that wait runs on: the system's, replaced in the unit tests.
  let monotonicClock: () -> Double
  let pause: (Double) -> Void
  /// The reads that place keyboard events (KeyTarget.swift, #582): the live ones, replaced in the unit tests.
  let keyTargetReads: KeyTargetReads
  weak var server: Server?

  init(paths: ServerPaths, routes: [String: Int] = [:], intervention: InterventionMonitor = InterventionMonitor(),
       screenLocked: @escaping () -> Bool = screenIsLocked, pasteboard: @escaping () -> PasteboardAccess = SystemPasteboard.general,
       pasteActivation: ActivationSystem = ActivationSystem(), pasteEffectReading: ((AXUIElement, Double) -> EffectReading?)? = nil,
       pasteNotifications: ((PasteEffect) -> NotificationSource)? = nil,
       cursor: CursorHub = CursorHub(), cursorEnabled: Bool = true,
       cursorDebug: CursorDebug? = nil, enablementRecord: EnablementRecord? = nil,
       clock: @escaping () -> Double = monotonicMilliseconds, sleep: @escaping (Double) -> Void = { usleep(UInt32(max(0, $0) * 1000)) },
       keyTargetReads: KeyTargetReads = .live(), screenshotLimits: ScreenshotLimitSetting = ScreenshotLimitSetting(),
       readProcess: @escaping (pid_t) -> AppProcess? = AppProcess.read,
       processPath: @escaping (pid_t) -> String? = { NSRunningApplication(processIdentifier: $0)?.bundleURL?.path },
       appInventory: (() -> [[String: Any]])? = nil) {
    self.processPath = processPath
    self.readProcess = readProcess
    self.paths = paths
    self.screenshotLimits = screenshotLimits
    self.keyTargetReads = keyTargetReads
    self.monotonicClock = clock
    self.pause = sleep
    self.webAccessibility = WebAccessibility(record: enablementRecord, now: clock)
    self.apps = AppDirectory(usagePath: paths.usage)
    self.appInventory = appInventory ?? apps.list
    self.routes = routes
    self.cursorEnabled = cursorEnabled
    self.cursorDebug = cursorDebug
    self.intervention = intervention
    self.screenLocked = screenLocked
    self.pasteboardAccess = pasteboard
    self.pasteActivation = pasteActivation
    self.pasteEffectReading = pasteEffectReading
    self.pasteNotifications = pasteNotifications
    self.cursor = cursor
    // The person acting in an app a cursor acts in turns that cursor half-transparent: from the detector's own ledger.
    intervention.ledger.onRecord = { [cursor] pid in cursor.userActed(pid: pid) }
    activationObservers = observeRealActivations(NSWorkspace.shared.notificationCenter, registry: heldActivations)
  }

  func handle(_ request: Request, on connection: ConnectionState, receivedAt: Int64) -> Outcome {
    do {
      try server?.admit(request, on: connection)
      switch request.method {
      case "ping": return Outcome(result: .success(try ping(request.params, connection)))
      case "status": return Outcome(result: .success(status(connection)))
      case "approve": return Outcome(result: .success(approve()))
      case "shutdown":
        let holders = server?.beginShutdown(connection) ?? []
        if !holders.isEmpty { throw EngineError(name: "busy", "busy", extra: ["connections": holders.count, "holders": holders]) }
        return Outcome(result: .success([String: Any]()), exitAfter: true)
      case "execute":
        return Outcome(result: .success(try connection.nativeExecute(request) {
          try execute(request.params, connection, receivedAt)
        }))
      case "stopNative": return Outcome(result: .success(try connection.stopNative(request)))
      case "discoverApps": return Outcome(result: .success(try discoverApps(request.params, receivedAt)))
      case "cursor": return Outcome(result: .success(try cursorRequest(request.params, connection)))
      // end_task (#292): the session's task ended, so the enablement no other connection observes goes now, not after
      // the close's grace. The service sends it just before it closes the connection; an older engine answers
      // methodNotFound and the close's grace applies.
      case "endTask": return Outcome(result: .success(connection.endTask(web: webAccessibility)))
      default: throw EngineError(rpc: .methodNotFound, "Method not found: \(request.method.prefix(64))")
      }
    } catch let error as EngineError {
      return Outcome(result: .failure(error))
    } catch {
      return Outcome(result: .failure(EngineError(name: "internalError", "The engine failed: \(error.localizedDescription)")))
    }
  }

  /// #725: optional browser-state inventory can outlive its caller in a synchronous OS read. Unlike execute,
  /// it must neither reserve input across sessions nor touch a connection's holds, watches or cursor.
  /// Accept no target, action or arguments and expose only the same inventory as explicit list_apps.
  private func discoverApps(_ params: [String: Any], _ receivedAt: Int64) throws -> [[String: Any]] {
    guard params.count == 1, let raw = numberArg(params["deadlineUnixMilliseconds"]), let deadline = Int64(exactly: raw) else {
      throw EngineError(rpc: .invalidParams, "discoverApps takes only an integer deadlineUnixMilliseconds")
    }
    guard deadline > receivedAt else { throw EngineError(rpc: .deadlineExceeded, "Request deadline exceeded") }
    try refuseWhenLocked(isLocked: screenLocked)
    let rows = appInventory()
    guard deadline > unixMilliseconds() else { throw EngineError(rpc: .deadlineExceeded, "Request deadline exceeded") }
    try refuseWhenLocked(isLocked: screenLocked)
    return rows
  }

  /// `ping {clientApiVersion, desktop?}`: the handshake. `desktop` ("shared" | "dedicated", #282) is the session's device
  /// mode, kept on the connection for its pointer actions (Routes.swift); a ping without one leaves the connection's
  /// as it is (shared from the start), and any other value is invalid params, the connection's mode unchanged.
  private func ping(_ params: [String: Any], _ connection: ConnectionState) throws -> [String: Any] {
    guard let client = params["clientApiVersion"] as? String else {
      throw EngineError(rpc: .invalidParams, "Invalid params: clientApiVersion is required")
    }
    guard client == serverApiVersion else {
      throw EngineError(.incompatibleClientVersion, "The client speaks \(client.prefix(64)); this engine speaks \(serverApiVersion).")
    }
    if let given = params["desktop"] {
      guard let mode = (given as? String).flatMap(DesktopMode.init(rawValue:)) else {
        throw EngineError(rpc: .invalidParams, "Invalid params: desktop must be shared or dedicated")
      }
      connection.desktop = mode
    }
    var identity: [String: Any] = ["serverApiVersion": serverApiVersion, "engineVersion": engineVersion, "build": engineBuild, "appOwnership": 1]
    identity["nativeStop"] = 1
    if let engineVariant { identity["variant"] = engineVariant }
    return identity
  }

  func status(_ connection: ConnectionState) -> [String: Any] {
    [
      "engineVersion": engineVersion,
      "build": engineBuild,
      "accessibility": AXIsProcessTrusted(),
      "screenRecording": CGPreflightScreenCaptureAccess(),
      "inputMonitoring": CGPreflightListenEventAccess(),  // the non-prompting listen preflight; the engine never requests it
      "canPostHid": CGPreflightPostEventAccess(),
      "socket": paths.socket,
      "pid": Int(getpid()),
      "bundlePath": Bundle.main.bundlePath,
      "connections": server?.others(than: connection) ?? 0,
      // Who those connections are (#237): {pid, label} each, so whoever is refused as busy knows whom to ask.
      "holders": server?.holders(than: connection) ?? [],
      // What doctor reports beside the grants: the per-app route-4 override as this engine read it at launch, and the
      // apps route 3's guard has failed three actions in a row for (each named by `routeAdvice` on its refusal).
      "routes": routes,
      "routeAdvice": routeAdvice.advised,
      // The agent cursor's device switch as read at launch (`cursor` in engine.json).
      "cursor": cursorEnabled ? "on" : "off",
      "cursorDebug": cursorDebug?.rawValue ?? NSNull(),
      // #582: whether `_AXUIElementGetActualPid` resolved, so keys reach a remote-view panel's service (an Open or Save
      // panel); false, they go to the app as before, and doctor says so.
      "actualPid": keyTargetReads.actualPid != nil,
    ]
  }

  /// `cursor`: the session's label, colour and switch, or `{"hide": true}` (end_task). The answer says whether this
  /// session's cursor is on, and if not, whose switch turned it off: the device's (engine.json) wins over the session's.
  private func cursorRequest(_ params: [String: Any], _ connection: ConnectionState) throws -> [String: Any] {
    let request = try CursorRequest(params)
    // The session's label names this connection in the others' status (#237), whether or not a cursor is drawn.
    if case .configure(let label?, _, _) = request, let kept = sessionLabel(label) { connection.holderLabel = kept }
    if cursorEnabled {
      if request == .hide {
        cursor.hide(connection: connection.id)
      } else {
        connection.cursor.apply(request)
        cursor.configure(connection: connection.id, connection.cursor.identity(connection: connection.id), enabled: connection.cursor.enabled)
      }
    }
    let reason: String? = !cursorEnabled ? "engine.json" : !connection.cursor.enabled ? "session" : nil
    return ["cursor": reason == nil ? "on" : "off", "reason": reason ?? NSNull()]
  }

  /// Requests both grants with their prompts; once both are granted, captures one display image and discards it,
  /// which raises the capture confirmation of a new on-disk copy. Only the owner, at the console, answers these.
  private func approve() -> [String: Any] {
    let accessibility = gatedAccessibilityPrompt()
    let screenRecording = CGPreflightScreenCaptureAccess() || gatedScreenCaptureRequest()
    var captured = false
    if accessibility && screenRecording, let content = try? shareableContent(), let display = content.displays.first {
      let configuration = SCStreamConfiguration()
      configuration.width = display.width
      configuration.height = display.height
      captured = (try? captureImage(SCContentFilter(display: display, excludingWindows: []), configuration)) != nil
    }
    return ["accessibility": accessibility, "screenRecording": screenRecording, "captured": captured]
  }

  /// The method `execute` runs once its request's prologue is through (`dispatchMethod`; replaced in the unit tests).
  typealias MethodDispatch = (_ method: String, _ args: [String: Any], _ context: ExecutionContext, _ target: ResolvedApp?) throws -> Any

  /// `execute`, its request's whole lifecycle. #212: a userIntervened answer of a request that ended a held activation
  /// (a menu span or a focus hold), as it began or while it unwound, names that end among what may have taken effect,
  /// and so does one whose thread posted an activation, its click or its deactivation anywhere in the request, both read
  /// once every one of the request's own cleanups has run.
  func execute(_ params: [String: Any], _ connection: ConnectionState, _ receivedAt: Int64, dispatch: MethodDispatch? = nil) throws -> Any {
    let requested = params["method"] as? String ?? ""
    let ordinary = HeldInput.ordinaryMethod(requested)
    // Even an observation can end a held activation in the prologue. Admit before cancelling
    // watches, taking locks or resolving a target, not just around the final event posts.
    do {
      try checkBeforeDispatch(ordinary ?? requested, ExecutionContext(connection: connection, receivedAt: receivedAt,
                                                                     hidIdleMs: hidIdleMilliseconds(), deadline: receivedAt,
                                                                     lineage: params["lineage"] as? String))
      return try inputAdmission.withRequest(exclusive: ordinary != nil) {
        var normalized = params
        if let ordinary { normalized["method"] = ordinary }
        return try admittedExecute(normalized, connection, receivedAt, enhanced: ordinary == nil ? nil : requested, dispatch: dispatch)
      }
    } catch let error as EngineError where error.errorName == "permissionsPending" {
      // The permission checks only preflight. Never wait on the system prompt
      // with a process reservation or the engine's held-input exclusion.
      try NativeStop.check()
      switch (error.extra["meta"] as? [String: Any])?["permission"] as? String {
      case "accessibility": _ = gatedAccessibilityPrompt()
      case "screenRecording": _ = gatedScreenCaptureRequest()
      default: break
      }
      throw error
    } catch let error as EngineError where error.errorName == "inputBusy" && error.extra["meta"] == nil && (ordinary != nil || inputMethods.contains(requested)) {
      let context = ExecutionContext(connection: connection, receivedAt: receivedAt, hidIdleMs: hidIdleMilliseconds(),
                                     deadline: receivedAt, lineage: params["lineage"] as? String)
      throw withMeta(error, .beforeInput(context))
    }
  }

  private func admittedExecute(_ params: [String: Any], _ connection: ConnectionState, _ receivedAt: Int64,
                               enhanced: String?, dispatch: MethodDispatch?) throws -> Any {
    let released = connection.menuSpan.released + connection.focusHold.released
    let activationPosts = ActivationPosts.reading
    do {
      let method = params["method"] as? String ?? ""
      guard inputMethods.contains(method) || method == "get_app_state" else {
        return try AppRequest.$current.withValue(nil) {
          try executeRequest(params, connection, receivedAt, enhanced: enhanced, dispatch: dispatch ?? dispatchMethod)
        }
      }
      let request = AppRequest(engine: self, connection: connection, params: params, paired: enhanced != nil)
      return try AppRequest.$current.withValue(request) {
        do {
          let result = try executeRequest(params, connection, receivedAt, enhanced: enhanced, dispatch: dispatch ?? dispatchMethod)
          // A successful action can close its own app; only an observation
          // needs that process to have survived the entire read.
          if let veto = request.veto { throw veto }
          if request.observing { try request.validate() }
          let sequence = request.finish()
          return request.answer(result, sequence: sequence)
        } catch {
          _ = request.finish()
          guard let error = error as? EngineError else { throw error }
          throw request.failure(error, input: inputMethods.contains(method), receivedAt: receivedAt)
        }
      }
    } catch let error as EngineError where error.interruption != nil {
      // Activation posts the method's meta could not see, made while the request joined or unwound a hold.
      let ended: [InputEffect] = connection.menuSpan.released + connection.focusHold.released != released ? [.activationRelease] : []
      throw error.interrupted(adding: ActivationPosts.effects(since: activationPosts) + ended)
    }
  }

  private func executeRequest(_ params: [String: Any], _ connection: ConnectionState, _ receivedAt: Int64,
                              enhanced: String?, dispatch: MethodDispatch) throws -> Any {
    // Before anything else, the connection's after-action watch ends (#200, Activation.swift): no repair of an earlier
    // action is made once this request, which may act or observe, has begun; its own guard takes over. So does every
    // closed connection's watch still running (#237): another client's request is never answered by it either. A request
    // that only observes leaves a menu press's watch running (#683, `AfterActionWatches.cancel(observing:)`).
    let observing = (params["method"] as? String).map(observingMethods.contains) ?? false
    connection.afterAction.cancel(observing: observing)
    closedWatches.cancelAll(observing: observing)
    // The deadline first, before anything is dispatched (the vendor's order, F §8.9); a settle or a launch wait still
    // running when it passes is cancelled as timeoutReached (cua's addition, Skyshot.swift).
    let deadline = (params["deadlineUnixMilliseconds"] as? NSNumber)?.int64Value ?? receivedAt + 120_000
    guard deadline > receivedAt else {
      let expired = EngineError(rpc: .deadlineExceeded, "Request deadline exceeded")
      // #602: an input method's request refused here dispatched nothing, and its input meta records that, as the
      // prologue's refusals' do.
      guard let method = params["method"] as? String, inputMethods.contains(method) else { throw expired }
      throw withMeta(expired, .beforeInput(ExecutionContext(connection: connection, receivedAt: receivedAt, hidIdleMs: hidIdleMilliseconds(),
                                                            deadline: deadline, lineage: params["lineage"] as? String)))
    }
    guard let method = params["method"] as? String else { throw EngineError(rpc: .invalidParams, "Invalid params: method is required") }
    let interval = timingSignposts.isEnabled ? timingSignposts.beginInterval("request", id: timingSignposts.makeSignpostID(), "\(method, privacy: .public)") : nil
    defer { if let interval { timingSignposts.endInterval("request", interval) } }
    let args = params["args"] as? [String: Any] ?? [:]
    // The prologue's steps are timing intervals of their own (Signposts.swift), so a sitting can place what moves there.
    let hidIdle = signposted("prologue.hidIdle") { hidIdleMilliseconds() }
    let context = ExecutionContext(connection: connection, receivedAt: receivedAt, hidIdleMs: hidIdle,
                                   deadline: deadline, lineage: params["lineage"] as? String)
    let gesture: HeldInput?
    do {
      gesture = try enhanced.map { method in
        guard let app = args["app"] as? String, !app.isEmpty, args["pid"] == nil else {
          throw EngineError.invalidArguments("Held input requires one app")
        }
        return try HeldInput(method: method, args: args, lineage: context.lineage)
      }
      if enhanced == nil, method == "click" || method == "press_key",
         args["duration"] != nil || args["duration_ms"] != nil || args["durationMs"] != nil || (method == "click" && args["key"] != nil) {
        throw EngineError.invalidArguments("Use modified_click or held_press_key for enhanced input")
      }
    } catch let error as EngineError { throw withMeta(error, .beforeInput(context)) }
    // The lock screen, then every app-scoped method resolves, so the forbidden list holds on every call whoever the
    // client is. An input method refused here carries the input meta like any other error of an input method (nothing
    // posted).
    // A request on the connection holds off the menu span's idle bound while it runs; a span that lapsed while idle takes
    // its record with it before anything reads the record (MenuSpan.swift).
    signposted("prologue.holds") {
      if let lapsed = connection.menuSpan.requestBegan() { connection.menuRecords[lapsed] = nil }
      _ = connection.focusHold.requestBegan()  // the focus hold's bound likewise (FocusHold.swift); a lapse there clears nothing
    }
    var target: ResolvedApp?
    // Only a request on the record (an observation of the held app, or a press or record on it) restarts the idle bound,
    // and only one that observes or acts on the focus hold's app restarts that one's.
    defer {
      let onRecord = target != nil && target?.key == connection.menuSpan.app && menuSpanRenewingMethods.contains(method)
      connection.menuSpan.requestEnded(onRecord: onRecord)
      connection.focusHold.requestEnded(onRecord: focusHoldRenews(method: method, app: target?.key, heldApp: connection.focusHold.app))
    }
    do {
      try signposted("prologue.lockCheck") { try refuseWhenLocked(isLocked: screenLocked) }
      if method != "list_apps" && (args["app"] != nil || args["pid"] != nil) { target = try signposted("prologue.resolveApp") { try resolveApp(args) } }
    } catch let error as EngineError where inputMethods.contains(method) {
      throw withMeta(error, .beforeInput(context))
    }
    if let target {
      // resolve_app precedes approval and has no AppRequest of its own.
      if let stop = NativeStop.current {
        stop.apps.insert(target.key)
        if let process = target.process { stop.track([process], in: ownership) }
      }
      try AppRequest.current?.admit(target)
    }
    try checkBeforeDispatch(method, context)
    // The cursor's activity (the spec's Design, "Hooks"): every request counts, a keyboard-only one may bring a faded
    // cursor back at its last point in the app; the 5 s idle runs from the end of the last request.
    // An input to a process is activity for the release of its web enablement, and in a Chromium-family process takes
    // the observation's enablement step, so an action after a grace release re-enables it, fresh (#292, Enablement.swift).
    // The end of an input or an observation is activity too, so the grace runs from the request's end.
    let active = (inputMethods.contains(method) || method == "get_app_state") ? target.flatMap { app in
      app.pid.map { (pid: $0, generation: processGeneration(launchDate: app.running?.launchDate, pid: $0), app: app) }
    } : nil
    // #359: an input that can move the caret leaves select_text's range no longer the one type_text types over.
    if let active, inputMethods.contains(method), !selectionKeepingMethods.contains(method) { clickOrdering.dropSelection(pid: active.pid) }
    if let active, inputMethods.contains(method) {
      webAccessibility.inputEnablement(chromium: webAccessibility.isChromiumFamily(active.app.appPath), pid: active.pid, launched: active.generation,
                                       connection: connection.id, access: .live(pid: active.pid, launched: active.generation))
    }
    defer { if let active { webAccessibility.noteActivity(pid: active.pid, launched: active.generation, connection: connection.id) } }
    timingSignposts.emitEvent("cursor.begin")
    cursor.begin(connection: connection.id, app: target?.key, keyboardOnly: keyboardOnlyMethods.contains(method))
    defer {
      timingSignposts.emitEvent("cursor.end")
      cursor.end(connection: connection.id)
    }
    // The held menu activation: kept for the recorded menu's observations, ended after the item press (unless the
    // request recorded a menu anew), ended before anything aimed elsewhere.
    let step = menuSpanStep(method: method, app: target?.key, heldApp: connection.menuSpan.app,
                            inRecordedMenu: target.map { connection.inRecordedMenu(args, app: $0.key, lineage: context.lineage) } ?? false)
    do {
      try NativeStop.check()
      try connection.enterMenuSpan(step)
    } catch let error as EngineError where inputMethods.contains(method) {
      throw withMeta(error, .beforeInput(context))
    }
    // The focus hold ends before anything aimed at another app.
    try checkBeforeDispatch(method, context)
    if focusHoldEndsBefore(app: target?.key, heldApp: connection.focusHold.app) { connection.endFocusHold() }
    // #366: an element action into a Chromium-family app waits out the rest of 2.5 s after the engine's last enablement
    // write, before the method takes any hold, within the request's deadline (ChromiumReadiness.swift): a window the
    // deadline cannot wait out is timeoutReached with the input meta, nothing dispatched.
    if let active {
      do {
        _ = try signposted("prologue.chromiumReady") {
          try awaitChromiumReadiness(method: method, args: args, app: active.app, pid: active.pid, launched: active.generation,
                                     connection: connection, budgetMs: Double(deadline - unixMilliseconds()))
        }
      } catch let error as EngineError {
        throw withMeta(error, .beforeInput(context))
      }
    }
    let spanBefore = connection.menuSpan.serial
    // #683: an item press ends the menu interaction, and the after-action watch then keeps the app that was in front as
    // the press began there: an item that opens a window has its app take the front as the window shows.
    // The watch starts only when the request posted the press (a refusal before it, nothing pressed, starts none), and
    // the person's input since the press began ends it.
    let pressBegan = monotonicMilliseconds(), postedBefore = connection.inputsPosted  // before the front's read
    let cursorAtPress = step == .endAfter ? ActivationSystem().cursorLocation() : nil
    let menuPressUser = step == .endAfter
      ? menuPressWatchedUser(step: step, desktop: connection.desktop, frontmost: frontmostPid(), target: target?.pid) : nil
    defer {
      if step == .endAfter && connection.menuSpan.serial == spanBefore {
        connection.endMenuInteraction()
        if let menuPressUser, let pid = target?.pid, connection.inputsPosted != postedBefore {
          connection.afterAction.watchAfterMenuPress(user: menuPressUser, pid: pid, pressBegan: pressBegan, cursorAtPress: cursorAtPress)
        } else {
          let posted = connection.inputsPosted != postedBefore
          methodsLog.debug("menu press watch not begun: user \(menuPressUser ?? -1), posted \(posted)")
        }
      }
    }
    try AppRequest.current?.validate()
    try checkBeforeDispatch(method, context)
    let dispatched = monotonicMilliseconds()
    let answer: Any
    if let gesture {
      answer = try performHeld(gesture, args: args, context: context, app: target)
    } else {
      answer = try dispatch(method, args, context, target)
    }
    // #663: a click, set_value or select_text that answered retargets on purpose: the app's settle pending from before
    // it is dropped (a control click's own arm, recorded as it answered, stays).
    if discardsPendingFocusMove(method), let pid = target?.pid { recentFocusMoves.clear(pid: pid, recordedBefore: dispatched) }
    return answer
  }

  private func dispatchMethod(_ method: String, _ args: [String: Any], _ context: ExecutionContext, _ target: ResolvedApp?) throws -> Any {
    switch method {
    case "list_apps": return appInventory()
    case "resolve_app":
      let app = try target ?? resolveApp(args)  // resolved once, above, for the menu span's decision too
      apps.recordUse(app)
      var result = app.wire
      result["resolvedProcess"] = app.process?.resolutionID ?? "unavailable"
      return result
    case "get_app_state": return try getAppState(args, context)
    case "click": return try click(args, context)
    case "press_key": return try pressKey(args, context)
    case "type_text": return try typeText(args, context)
    case "paste": return try paste(args, context)
    case "set_value": return try setValue(args, context)
    case "select_text": return try selectText(args, context)
    case "perform_secondary_action": return try performSecondaryAction(args, context)
    case "scroll": return try scroll(args, context)
    case "drag": return try drag(args, context)
    default:
      throw EngineError(name: "unknownMethod", "Unknown method: \(method.prefix(64))")
    }
  }

  /// The app a request names, by `app` (bundle id, name or path) or `pid`.
  func resolveApp(_ args: [String: Any]) throws -> ResolvedApp {
    // All method bodies use the exact resolution admitted by the prologue.
    if let target = AppRequest.current?.target { return target }
    if let app = args["app"] as? String { return try apps.resolve(app) }
    if let pid = args["pid"] as? NSNumber { return try apps.resolve(pid: pid_t(truncatingIfNeeded: pid.int64Value)) }
    throw EngineError.invalidArguments("app is required")
  }

  /// Fails `permissionsPending` without the Accessibility grant, asking for it once with the system prompt
  /// (Permissions.swift: the by-hand steps and `meta.permission`).
  func requireAccessibility() throws {
    try EnginePermission.accessibility.require(granted: { AXIsProcessTrusted() }, request: {})
  }

  /// Fails `permissionsPending` without the Screen Recording grant, asking for it with the system prompt; macOS applies
  /// a new grant only to a relaunched engine, which the service does on the next screenshot.
  func requireScreenRecording() throws {
    try EnginePermission.screenRecording.require(granted: { CGPreflightScreenCaptureAccess() }, request: {})
  }

}

/// Fails `screenLocked` (−10020) with the vendor's first sentence (R/sky-behaviour.md §19) while the Mac is locked; no
/// auto-unlock and no guardian (the spec's Design, "Lock screen").
func refuseWhenLocked(isLocked: () -> Bool) throws {
  guard isLocked() else { return }
  throw EngineError(.screenLocked, "The Mac is locked and automatic unlock could not unlock it. Ask the user to unlock the Mac manually before continuing.")
}

/// The session dictionary's lock flag (`CGSSessionScreenIsLocked`); absent reads as unlocked.
func sessionIsLocked(_ session: [String: Any]?) -> Bool {
  (session?["CGSSessionScreenIsLocked"] as? NSNumber)?.boolValue == true
}

/// Whether the console session is locked now.
func screenIsLocked() -> Bool { sessionIsLocked(CGSessionCopyCurrentDictionary() as? [String: Any]) }

/// Milliseconds since the last input event of any kind at the HID level, machine-wide.
func hidIdleMilliseconds() -> Int {
  let anyInput = CGEventType(rawValue: ~0)!
  return Int((CGEventSource.secondsSinceLastEventType(.hidSystemState, eventType: anyInput) * 1000).rounded())
}
