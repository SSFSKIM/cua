import ApplicationServices
import Foundation

// Settle (the spec's Design, "Settle"; F §8). After an action, the next get_app_state on that app waits for quiet first
// (the vendor's deferred settle), and so does an observation whose preparation launched or reopened the app (sampled
// every 50 ms, its tree discarded); no other observation settles: an AXObserver on the application for ten notifications,
// sampled every 100 ms (250 ms for a web-shaped app), returning once 250 ms have passed since the last notification (or
// since the wait began), unless the primary window's tree shows a busy sign; at 5 s it gives up, which cua reports as
// "capped" where the vendor is silent. The request's deadline ends it sooner, as `timeoutReached` (cua's addition: the
// vendor checks the deadline on receipt only, F §8.9). The counts of what arrived go into `timings`.

/// The ten notifications (F §8.2); `AXValueChanged` is not one.
let settleNotifications: [String] = [
  kAXTitleChangedNotification, kAXLayoutChangedNotification, kAXFocusedWindowChangedNotification,
  kAXFocusedUIElementChangedNotification, "AXElementBusyChanged", kAXMenuOpenedNotification, kAXSheetCreatedNotification,
  kAXWindowCreatedNotification, kAXCreatedNotification, kAXUIElementDestroyedNotification,
]
let settleQuietMs = 250.0
let settleCapMs = 5_000.0
let nativeSettleSampleMs = 100.0
let settleWebSampleMs = 250.0
let openSettleSampleMs = 50.0
let busyMarkerClass = "macos-mac-parity-spinner"

/// The settles that can precede an observation (the Settle paragraph; F §8.6, §8.10–8.11).
enum ObservationSettle: Equatable {
  /// After the engine's own launch or reopen of the app, once its window is there: the vendor's open helper settles
  /// with a 50 ms sampling delay and the 250 ms quiet period (0x100164c08) and destroys the tree (0x100164c0c).
  case afterOpen
  /// After an action on the app since its last observation (the vendor's deferred settle): sampled by the app's shape,
  /// its last busy walk's tree handed to the observation.
  case afterAction

  var reusesTree: Bool { self == .afterAction }
}

/// Which settles run before an observation, in the vendor's order (the preparation's, then the deferred one): after the
/// engine opened the app, and after an action armed one (or a spike cell's `settle` switch forces or skips that one).
/// Nothing else settles: a first observation of a running app whose window is there captures at once, web-shaped or
/// not, and nothing waits for web content to fill (Decision Log, "M2a vendor reading" item 1).
func observationSettles(opened: Bool, armed: Bool, forced: Bool?) -> [ObservationSettle] {
  (opened ? [.afterOpen] : []) + ((forced ?? armed) ? [.afterAction] : [])
}

/// A settle's sampling interval: the open's 50 ms as given; an action's by the app's shape (F §8.1).
func settleSampleMs(_ kind: ObservationSettle, webShaped: Bool) -> Double {
  switch kind {
  case .afterOpen: return openSettleSampleMs
  case .afterAction: return webShaped ? settleWebSampleMs : nativeSettleSampleMs
  }
}

/// One notification as the settle weighs it: `counts` false for a title change that changed nothing.
struct SettleEvent {
  let name: String
  let at: Double
  let counts: Bool
}

struct SettleReport {
  var capped = false
  /// The request's deadline passed before the app settled or the cap was reached.
  var timedOut = false
  var ms = 0.0
  var counts: [String: Int] = [:]
  var ignoredTitleChanges = 0
  var busyWalks = 0
  var busyVetoes = 0
  var observed = true
  /// When the quiet period was first reached (the first busy walk began), ms after the wait began.
  var quietAtMs: Double?
  /// Creating and registering the observer, and removing it (before and after the wait proper).
  var observerMs = 0.0

  var total: Int { counts.values.reduce(0, +) }
}

/// The vendor's loop (F §8.3) over injected time, notifications and readiness, so it can be tested on a fake clock.
/// `ready` answers nil with no window (keep waiting), false when the tree is busy, true when it is quiet. `deadlineMs`,
/// the request's deadline after the wait's start, cancels the wait once reached: the sleep that would cross it is cut
/// there, and no busy walk starts after it. Each decision reads the clock once, so a thread descheduled between two
/// reads can never ask for a negative sleep.
func runSettle(sampleMs: Double, quietMs: Double = settleQuietMs, capMs: Double = settleCapMs, deadlineMs: Double = .infinity,
               now: () -> Double, sleep: (Double) -> Void, drain: () -> [SettleEvent], ready: () -> Bool?) -> SettleReport {
  var report = SettleReport()
  let start = now()
  var last = start
  while true {
    let elapsed = now() - start
    if elapsed >= deadlineMs {
      report.timedOut = true
      break
    }
    if elapsed >= capMs {
      report.capped = true
      break
    }
    sleep(max(0, min(sampleMs, deadlineMs - elapsed)))
    if now() - start >= deadlineMs { continue }
    for event in drain() {
      report.counts[event.name, default: 0] += 1
      if event.counts { last = max(last, event.at) } else { report.ignoredTitleChanges += 1 }
    }
    guard now() - last >= quietMs else { continue }
    if report.quietAtMs == nil { report.quietAtMs = now() - start }
    report.busyWalks += 1
    let answer = ready()
    if answer == true { break }
    if answer == false { report.busyVetoes += 1 }
  }
  report.ms = now() - start
  return report
}

/// What the settle hands the observation: its report and, when it settled, the source its last busy walk read through,
/// with that walk's window, so the observation reads the tree once (F §8.5).
struct Settled {
  var report: SettleReport
  var source: ElementSource?
  var window: AXUIElement?
  var loadedWebArea = false
  /// Spike #357 (branch only): wall-clock ms of the settle's start and of its last busy walk's start and end.
  var spike357StartedAt: Double?
  var spike357WalkStartedAt: Double?
  var spike357WalkEndedAt: Double?
  /// The last busy walk's start in monotonic ms, the clock notifications are stamped with.
  var spike357WalkStartedMono: Double?
}

/// Spike #357 (branch only): wall-clock milliseconds, the clock the fixture page's Date.now() reads.
func spike357Now() -> Double { Date().timeIntervalSince1970 * 1000 }

extension Engine {
  /// Waits for `application` to settle, sampling every `sampleMs` (`settleSampleMs`); `deadline` (monotonic ms) is the
  /// request's, which cancels the wait (`report.timedOut`). The busy walks' fetch costs accumulate in `costs`.
  func settle(_ application: AXUIElement, pid: pid_t, sampleMs: Double, deadline requestDeadline: Double, costs: FetchCosts) -> Settled {
    let setupStart = monotonicMilliseconds()
    let observer = NotificationObserver(pid: pid, names: settleNotifications, keep: true)
    let setupMs = monotonicMilliseconds() - setupStart
    var titles: [ElementKey: String] = [:]
    var last: (source: ElementSource, window: AXUIElement, loadedWebArea: Bool)?
    var spikeWalk: (Double, Double)?
    var spikeWalkMono: Double?
    let spikeStartedAt = spike357Now()
    let started = monotonicMilliseconds()
    let deadline = min(started + settleCapMs, requestDeadline)
    var report = runSettle(
      sampleMs: sampleMs,
      deadlineMs: requestDeadline - started,
      now: monotonicMilliseconds,
      sleep: { usleep(UInt32(max(0, $0) * 1000)) },
      drain: {
        (observer?.drain() ?? []).map { notification in
          guard notification.name == kAXTitleChangedNotification else { return SettleEvent(name: notification.name, at: notification.at, counts: true) }
          // A title change counts only when the title is a readable string other than the one last seen (F §8.2).
          let key = ElementKey(element: notification.element)
          guard let title = stringAttribute(prepare(notification.element), kAXTitleAttribute), titles[key] != title else {
            return SettleEvent(name: notification.name, at: notification.at, counts: false)
          }
          titles[key] = title
          return SettleEvent(name: notification.name, at: notification.at, counts: true)
        }
      },
      ready: {
        // An app confirmed to have no window (#659) has no tree to be busy: quiet is settled, rather than waited out to the
        // cap as an unread walk is; a failed read stays unread.
        let window: AXUIElement
        switch readPrimaryWindow({ copyAttribute(application, $0) }) {
        case .window(let found): window = found
        case .absent: return true
        case .failed: return nil
        }
        // Each busy walk reads afresh; the last one's reads are what the observation reuses.
        let source = ElementSource()
        let spikeWalkStart = spike357Now()
        spikeWalkMono = monotonicMilliseconds()
        let reading = costs.time("settleBusyWalk") { busyWalk(window, source: source, visibleFrame: frame(of: window), deadline: deadline) }
        spikeWalk = (spikeWalkStart, spike357Now())
        costs.merge(source.costs)
        source.costs.reset()
        last = (source, window, reading.loadedWebArea)
        // A walk the deadline cut has no verdict: waiting on reaches the cap, which is reported.
        return reading.busy.map { !$0 }
      })
    report.observed = observer != nil
    let teardownStart = monotonicMilliseconds()
    observer?.invalidate()
    report.observerMs = setupMs + monotonicMilliseconds() - teardownStart
    guard !report.capped, !report.timedOut, let last else { return Settled(report: report, spike357StartedAt: spikeStartedAt) }
    return Settled(report: report, source: last.source, window: last.window, loadedWebArea: last.loadedWebArea,
                   spike357StartedAt: spikeStartedAt, spike357WalkStartedAt: spikeWalk?.0, spike357WalkEndedAt: spikeWalk?.1,
                   spike357WalkStartedMono: spikeWalkMono)
  }
}

/// One busy walk's reading: `busy` true at the first sign, false when the window is quiet, nil when the walk was cut by
/// the settle's deadline (no verdict: the settle waits on and reports "capped"); and whether it passed a loaded
/// AXWebArea, after which the observation's web-area wait finds one at its first check and changes nothing.
struct BusyReading {
  var busy: Bool?
  var loadedWebArea = false
}

/// The busy walk (F §8.4) through the observation's element source: an `AXBusyIndicator`, an `AXWebArea` whose `AXLoaded`
/// is false, `AXElementBusy` true, or the DOM class `macos-mac-parity-spinner` anywhere under the window (a progress
/// indicator is not a sign). It walks what the observation would (the width rule, the depth and node caps), stopping at
/// the first sign or at `deadline`.
func busyWalk(_ window: AXUIElement, source: ElementSource, visibleFrame: CGRect?, deadline: Double) -> BusyReading {
  var reading = BusyReading()
  var stack: [(AXUIElement, Int)] = [(prepare(window), 0)]
  var seen = Set<ElementKey>()
  while let (element, depth) = stack.popLast(), seen.count < maxObservedNodes {
    guard monotonicMilliseconds() < deadline else { return reading }
    guard seen.insert(ElementKey(element: element)).inserted, let data = source.data(element) else { continue }
    if data.role == "AXBusyIndicator" || data.elementBusy == true || data.domClassList?.contains(busyMarkerClass) == true {
      reading.busy = true
      return reading
    }
    if data.role == "AXWebArea" {
      if data.loaded == false {
        reading.busy = true
        return reading
      }
      reading.loadedWebArea = true
    }
    if depth < maxDepth {
      let children = chooseChildren(of: element, data: data, source: source, visibleFrame: visibleFrame, shownIn: visibleFrame,
                                    expired: { monotonicMilliseconds() >= deadline }).children
      for child in children.reversed() {
        stack.append((prepare(child), depth + 1))
      }
    }
  }
  // A walk the deadline cut, however its last element ended (a width-rule search it stopped keeps none), is no verdict.
  guard monotonicMilliseconds() < deadline else { return reading }
  reading.busy = false
  return reading
}

/// Whether the observation reads the tree the settle's last busy walk fetched (F §8.5): only for the same window, with
/// no enablement of the process since, by this observation or any other connection's (the process's enablement count,
/// `WebAccessibility.enablements`, read before the settles and after the enablement step, unchanged), and no web-area
/// wait unless that walk already passed a loaded web area.
func adoptsSettledTree(sameWindow: Bool, enablementsBefore: UInt64, enablementsAfter: UInt64, waited: Bool, loadedWebArea: Bool) -> Bool {
  sameWindow && enablementsBefore == enablementsAfter && (!waited || loadedWebArea)
}
