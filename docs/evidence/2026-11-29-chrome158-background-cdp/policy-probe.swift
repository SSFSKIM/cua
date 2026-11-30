// #610 (ruling 1314): what macOS tells Chrome of a policy key, through the two calls Chrome's own loader makes for it
// (components/policy/core/common/policy_loader_mac.mm, preferences_mac.mm): whether the key has a value in the
// preference domain, and whether macOS counts that value as forced, which is what makes the policy mandatory; any
// other value is taken at the recommended level.
//   policy-probe <domain> <key>...
import Foundation

let arguments = CommandLine.arguments
guard arguments.count >= 3 else {
  FileHandle.standardError.write("usage: policy-probe <domain> <key>...\n".data(using: .utf8)!)
  exit(2)
}
let domain = arguments[1] as CFString
CFPreferencesAppSynchronize(domain)
for key in arguments.dropFirst(2) {
  let forced = CFPreferencesAppValueIsForced(key as CFString, domain)
  if let value = CFPreferencesCopyAppValue(key as CFString, domain) {
    let words = String(describing: value).components(separatedBy: .whitespacesAndNewlines).filter { !$0.isEmpty }
    print("\(key): value \(words.joined(separator: " ").prefix(120)), forced \(forced)")
  } else {
    print("\(key): no value, forced \(forced)")
  }
}
