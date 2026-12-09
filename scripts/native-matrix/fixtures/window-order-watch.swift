// The guard-layer gate's sampler (#654; scripts/native-matrix/guard-layer-hosted.mjs, from the phase 2 spikes): the
// front app and the window order of the named pids (every layer, each entry "pid:window:layer"), sampled every
// <interval> ms on the main run loop (so NSWorkspace's front is current) for as long as it runs; one JSON line per change
// {t, front, cps, top, order: [...] front to back}. Ends on SIGTERM or stdin's EOF.
//   window-order-watch <interval ms> <pid,pid,...>
import AppKit
import Foundation

guard ProcessInfo.processInfo.environment["RUNNER_ENVIRONMENT"] == "github-hosted" else { fputs("hosted runners only\n", stderr); exit(2) }
let args = Array(CommandLine.arguments.dropFirst())
guard args.count == 2, let interval = Double(args[0]) else { fputs("usage: order-watch <interval ms> <pid,...>\n", stderr); exit(64) }
let pids = Set(args[1].split(separator: ",").compactMap { Int32($0) })
typealias GetFrontProcess = @convention(c) (UnsafeMutablePointer<ProcessSerialNumber>) -> Int16
typealias GetProcessPID = @convention(c) (UnsafePointer<ProcessSerialNumber>, UnsafeMutablePointer<pid_t>) -> Int32
let getFront = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "GetFrontProcess").map { unsafeBitCast($0, to: GetFrontProcess.self) }
let getPID = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "GetProcessPID").map { unsafeBitCast($0, to: GetProcessPID.self) }
func cpsFront() -> Int32 {
  guard let getFront, let getPID else { return -1 }
  var psn = ProcessSerialNumber()
  var pid: pid_t = 0
  return getFront(&psn) == 0 && getPID(&psn, &pid) == 0 ? pid : -1
}
var last = ""
var samples = 0
func sample() {
  samples += 1
  let front = NSWorkspace.shared.frontmostApplication?.processIdentifier ?? -1
  let cps = cpsFront()
  var order: [String] = []
  var top: Int32 = -1
  if let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] {
    for info in list {
      guard let owner = (info[kCGWindowOwnerPID as String] as? Int).map(Int32.init), let number = info[kCGWindowNumber as String] as? Int else { continue }
      let layer = info[kCGWindowLayer as String] as? Int ?? -1
      if top == -1 && layer == 0 { top = owner }
      if pids.contains(owner) && layer >= 0 && layer < 1000 { order.append("\(owner):\(number):\(layer)") }
    }
  }
  let key = "\(front)|\(cps)|\(top)|\(order.joined(separator: ","))"
  guard key != last else { return }
  last = key
  let line: [String: Any] = ["t": (Date().timeIntervalSince1970 * 1000).rounded(), "front": front, "cps": cps, "top": top, "order": order]
  if let data = try? JSONSerialization.data(withJSONObject: line), let text = String(data: data, encoding: .utf8) { print(text); fflush(stdout) }
}
signal(SIGTERM, SIG_IGN)
let term = DispatchSource.makeSignalSource(signal: SIGTERM, queue: .main)
term.setEventHandler { print("{\"done\":true,\"samples\":\(samples)}"); fflush(stdout); exit(0) }
term.resume()
FileHandle.standardInput.readabilityHandler = { handle in
  if handle.availableData.isEmpty { DispatchQueue.main.async { print("{\"done\":true,\"samples\":\(samples)}"); fflush(stdout); exit(0) } }
}
let timer = Timer(timeInterval: interval / 1000, repeats: true) { _ in sample() }
RunLoop.main.add(timer, forMode: .common)
sample()
RunLoop.main.run()
