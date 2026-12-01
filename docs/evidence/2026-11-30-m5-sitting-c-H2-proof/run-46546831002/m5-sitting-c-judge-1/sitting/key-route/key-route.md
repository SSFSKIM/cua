## The key-route diagnostic (ruling 1198)

A diagnostic: its status is INFO and never changes this sitting's verdict; only a cleanup failure, named, is a FAIL. Where `pressKey("Escape")` lands while TextEdit's Open panel is focused, per engine through its own lane; fields 40 and 41 are the event's target and source unix pids as the listen-only taps saw them, read only inside the press's own window ("unavailable": a field the event did not carry).

| engine | Escape sent | posted to (field 40) | posted by (field 41) | seen by tap | panel closed by the Escape | note |
|---|---|---|---|---|---|---|
| vendor | yes | 9240 | 10499 | panelService | yes | |
| cua | yes | 15030 | 15521 | panelService | yes | |

### vendor's lane: TextEdit pid 9219

| cua's keyboardTarget (native/engine/Sources/Engine/KeyTarget.swift:100, #582), predicted from the observed chain | the focused element's public AXUIElementGetPid owner (cua's target before #582) | the focused element's ActualPid | the selected ancestor (the static reading's walk) | the static reading's rule |
|---|---|---|---|---|
| 9240 | 9219 | 9240 | depth 0, pid 9240 | 9240 |

| depth | role | AXUIElementGetPid | _AXUIElementGetActualPid | owner | activation policy | finished launching |
|---|---|---|---|---|---|---|
| 0 | AXList | 9219 | 9240 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 1 | AXScrollArea | 9219 | 9240 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 2 | AXScrollArea | 9219 | 9240 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 3 | AXBrowser | 9219 | 9240 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 4 | AXSplitGroup | 9219 | 9240 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 5 | AXSplitGroup | 9219 | 9240 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 6 | AXWindow | 9219 | 9219 | com.apple.TextEdit | regular | yes |
| 7 | AXApplication | 9219 | 9219 | com.apple.TextEdit | regular | yes |

| route | read | pids | matches ActualPid | matches the selected ancestor |
|---|---|---|---|---|
| windowListAtPanelFrame | yes | 9219 | no | no |
| windowListTopAtPanelCenter | yes | 9219 | no | no |
| frontmostWindowOwner | yes | 9219 | no | no |
| runningApplicationsPanelService | yes | 9240 | yes | yes |
| axWindowPid | yes | none | no | no |
| appFocusedWindowPid | yes | 9219 | no | no |
| systemWideFocusedElementPid | yes | 9219 | no | no |
| systemWideFocusedApplicationPid | yes | 9219 | no | no |
| frontmostApplication | yes | 9219 | no | no |

### cua's lane: TextEdit pid 14844

| cua's keyboardTarget (native/engine/Sources/Engine/KeyTarget.swift:100, #582), predicted from the observed chain | the focused element's public AXUIElementGetPid owner (cua's target before #582) | the focused element's ActualPid | the selected ancestor (the static reading's walk) | the static reading's rule |
|---|---|---|---|---|
| 15030 | 14844 | 15030 | depth 0, pid 15030 | 15030 |

| depth | role | AXUIElementGetPid | _AXUIElementGetActualPid | owner | activation policy | finished launching |
|---|---|---|---|---|---|---|
| 0 | AXList | 14844 | 15030 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 1 | AXScrollArea | 14844 | 15030 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 2 | AXScrollArea | 14844 | 15030 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 3 | AXBrowser | 14844 | 15030 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 4 | AXSplitGroup | 14844 | 15030 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 5 | AXSplitGroup | 14844 | 15030 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 6 | AXWindow | 14844 | 14844 | com.apple.TextEdit | regular | yes |
| 7 | AXApplication | 14844 | 14844 | com.apple.TextEdit | regular | yes |

| route | read | pids | matches ActualPid | matches the selected ancestor |
|---|---|---|---|---|
| windowListAtPanelFrame | yes | 14844 | no | no |
| windowListTopAtPanelCenter | yes | 14844 | no | no |
| frontmostWindowOwner | yes | 14844 | no | no |
| runningApplicationsPanelService | yes | 15030 | yes | yes |
| axWindowPid | yes | none | no | no |
| appFocusedWindowPid | yes | 14844 | no | no |
| systemWideFocusedElementPid | yes | 14844 | no | no |
| systemWideFocusedApplicationPid | yes | 14844 | no | no |
| frontmostApplication | yes | 14844 | no | no |

Input Monitoring granted to io.github.ssfskim.cua.key-route-tap: yes. The engines' TCC rows: unchanged (8 rows).

Cleanup: confirmed.
