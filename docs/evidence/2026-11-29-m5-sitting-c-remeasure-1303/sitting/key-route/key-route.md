## The key-route diagnostic (ruling 1198)

A diagnostic: its status is INFO and never changes this sitting's verdict; only a cleanup failure, named, is a FAIL. Where `pressKey("Escape")` lands while TextEdit's Open panel is focused, per engine through its own lane; fields 40 and 41 are the event's target and source unix pids as the listen-only taps saw them, read only inside the press's own window ("unavailable": a field the event did not carry).

| engine | Escape sent | posted to (field 40) | posted by (field 41) | seen by tap | panel closed by the Escape | note |
|---|---|---|---|---|---|---|
| vendor | yes | 10311 | 11267 | panelService | yes | |
| cua | yes | 15197 | 15527 | panelService | yes | |

### vendor's lane: TextEdit pid 10103

| cua's keyboardTarget (native/engine/Sources/Engine/KeyTarget.swift:100, #582), predicted from the observed chain | the focused element's public AXUIElementGetPid owner (cua's target before #582) | the focused element's ActualPid | the selected ancestor (the static reading's walk) | the static reading's rule |
|---|---|---|---|---|
| 10311 | 10103 | 10311 | depth 0, pid 10311 | 10311 |

| depth | role | AXUIElementGetPid | _AXUIElementGetActualPid | owner | activation policy | finished launching |
|---|---|---|---|---|---|---|
| 0 | AXList | 10103 | 10311 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 1 | AXScrollArea | 10103 | 10311 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 2 | AXScrollArea | 10103 | 10311 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 3 | AXBrowser | 10103 | 10311 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 4 | AXSplitGroup | 10103 | 10311 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 5 | AXSplitGroup | 10103 | 10311 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 6 | AXWindow | 10103 | 10103 | com.apple.TextEdit | regular | yes |
| 7 | AXApplication | 10103 | 10103 | com.apple.TextEdit | regular | yes |

| route | read | pids | matches ActualPid | matches the selected ancestor |
|---|---|---|---|---|
| windowListAtPanelFrame | yes | 10103 | no | no |
| windowListTopAtPanelCenter | yes | 10103 | no | no |
| frontmostWindowOwner | yes | 10103 | no | no |
| runningApplicationsPanelService | yes | 10311 | yes | yes |
| axWindowPid | yes | none | no | no |
| appFocusedWindowPid | yes | 10103 | no | no |
| systemWideFocusedElementPid | yes | 10103 | no | no |
| systemWideFocusedApplicationPid | yes | 10103 | no | no |
| frontmostApplication | yes | 10103 | no | no |

### cua's lane: TextEdit pid 15059

| cua's keyboardTarget (native/engine/Sources/Engine/KeyTarget.swift:100, #582), predicted from the observed chain | the focused element's public AXUIElementGetPid owner (cua's target before #582) | the focused element's ActualPid | the selected ancestor (the static reading's walk) | the static reading's rule |
|---|---|---|---|---|
| 15197 | 15059 | 15197 | depth 0, pid 15197 | 15197 |

| depth | role | AXUIElementGetPid | _AXUIElementGetActualPid | owner | activation policy | finished launching |
|---|---|---|---|---|---|---|
| 0 | AXList | 15059 | 15197 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 1 | AXScrollArea | 15059 | 15197 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 2 | AXScrollArea | 15059 | 15197 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 3 | AXBrowser | 15059 | 15197 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 4 | AXSplitGroup | 15059 | 15197 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 5 | AXSplitGroup | 15059 | 15197 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 6 | AXWindow | 15059 | 15059 | com.apple.TextEdit | regular | yes |
| 7 | AXApplication | 15059 | 15059 | com.apple.TextEdit | regular | yes |

| route | read | pids | matches ActualPid | matches the selected ancestor |
|---|---|---|---|---|
| windowListAtPanelFrame | yes | 15059 | no | no |
| windowListTopAtPanelCenter | yes | 15059 | no | no |
| frontmostWindowOwner | yes | 15059 | no | no |
| runningApplicationsPanelService | yes | 15197 | yes | yes |
| axWindowPid | yes | none | no | no |
| appFocusedWindowPid | yes | 15059 | no | no |
| systemWideFocusedElementPid | yes | 15059 | no | no |
| systemWideFocusedApplicationPid | yes | 15059 | no | no |
| frontmostApplication | yes | 15059 | no | no |

Input Monitoring granted to io.github.ssfskim.cua.key-route-tap: yes. The engines' TCC rows: unchanged (8 rows).

Cleanup: confirmed.
