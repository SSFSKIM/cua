## The key-route diagnostic (ruling 1198)

A diagnostic: its status is INFO and never changes this sitting's verdict; only a cleanup failure, named, is a FAIL. Where `pressKey("Escape")` lands while TextEdit's Open panel is focused, per engine through its own lane; fields 40 and 41 are the event's target and source unix pids as the listen-only taps saw them, read only inside the press's own window ("unavailable": a field the event did not carry).

| engine | Escape sent | posted to (field 40) | posted by (field 41) | seen by tap | panel closed by the Escape | note |
|---|---|---|---|---|---|---|
| vendor | yes | 32712 | 33836 | panelService | yes | |
| cua | yes | 36983 | 37666 | panelService | yes | |

### vendor's lane: TextEdit pid 32698

| cua's keyboardTarget (native/engine/Sources/Engine/KeyTarget.swift:100, #582), predicted from the observed chain | the focused element's public AXUIElementGetPid owner (cua's target before #582) | the focused element's ActualPid | the selected ancestor (the static reading's walk) | the static reading's rule |
|---|---|---|---|---|
| 32712 | 32698 | 32712 | depth 0, pid 32712 | 32712 |

| depth | role | AXUIElementGetPid | _AXUIElementGetActualPid | owner | activation policy | finished launching |
|---|---|---|---|---|---|---|
| 0 | AXList | 32698 | 32712 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 1 | AXScrollArea | 32698 | 32712 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 2 | AXScrollArea | 32698 | 32712 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 3 | AXBrowser | 32698 | 32712 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 4 | AXSplitGroup | 32698 | 32712 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 5 | AXSplitGroup | 32698 | 32712 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 6 | AXWindow | 32698 | 32698 | com.apple.TextEdit | regular | yes |
| 7 | AXApplication | 32698 | 32698 | com.apple.TextEdit | regular | yes |

| route | read | pids | matches ActualPid | matches the selected ancestor |
|---|---|---|---|---|
| windowListAtPanelFrame | yes | 32698 | no | no |
| windowListTopAtPanelCenter | yes | 32698 | no | no |
| frontmostWindowOwner | yes | 32698 | no | no |
| runningApplicationsPanelService | yes | 32712 | yes | yes |
| axWindowPid | yes | none | no | no |
| appFocusedWindowPid | yes | 32698 | no | no |
| systemWideFocusedElementPid | yes | 32698 | no | no |
| systemWideFocusedApplicationPid | yes | 32698 | no | no |
| frontmostApplication | yes | 32698 | no | no |

### cua's lane: TextEdit pid 36974

| cua's keyboardTarget (native/engine/Sources/Engine/KeyTarget.swift:100, #582), predicted from the observed chain | the focused element's public AXUIElementGetPid owner (cua's target before #582) | the focused element's ActualPid | the selected ancestor (the static reading's walk) | the static reading's rule |
|---|---|---|---|---|
| 36983 | 36974 | 36983 | depth 0, pid 36983 | 36983 |

| depth | role | AXUIElementGetPid | _AXUIElementGetActualPid | owner | activation policy | finished launching |
|---|---|---|---|---|---|---|
| 0 | AXList | 36974 | 36983 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 1 | AXScrollArea | 36974 | 36983 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 2 | AXScrollArea | 36974 | 36983 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 3 | AXBrowser | 36974 | 36983 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 4 | AXSplitGroup | 36974 | 36983 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 5 | AXSplitGroup | 36974 | 36983 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 6 | AXWindow | 36974 | 36974 | com.apple.TextEdit | regular | yes |
| 7 | AXApplication | 36974 | 36974 | com.apple.TextEdit | regular | yes |

| route | read | pids | matches ActualPid | matches the selected ancestor |
|---|---|---|---|---|
| windowListAtPanelFrame | yes | 36974 | no | no |
| windowListTopAtPanelCenter | yes | 36974 | no | no |
| frontmostWindowOwner | yes | 36974 | no | no |
| runningApplicationsPanelService | yes | 36983 | yes | yes |
| axWindowPid | yes | none | no | no |
| appFocusedWindowPid | yes | 36974 | no | no |
| systemWideFocusedElementPid | yes | 36974 | no | no |
| systemWideFocusedApplicationPid | yes | 36974 | no | no |
| frontmostApplication | yes | 36974 | no | no |

Input Monitoring granted to io.github.ssfskim.cua.key-route-tap: yes. The engines' TCC rows: unchanged (8 rows).

Cleanup: confirmed.
