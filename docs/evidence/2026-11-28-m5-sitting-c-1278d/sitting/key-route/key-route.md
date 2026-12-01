## The key-route diagnostic (ruling 1198)

A diagnostic: its status is INFO and never changes this sitting's verdict; only a cleanup failure, named, is a FAIL. Where `pressKey("Escape")` lands while TextEdit's Open panel is focused, per engine through its own lane; fields 40 and 41 are the event's target and source unix pids as the listen-only taps saw them, read only inside the press's own window ("unavailable": a field the event did not carry).

| engine | Escape sent | posted to (field 40) | posted by (field 41) | seen by tap | panel closed by the Escape | note |
|---|---|---|---|---|---|---|
| vendor | yes | 15354 | 16207 | panelService | yes | |
| cua | yes | 19010 | 19631 | panelService | yes | |

### vendor's lane: TextEdit pid 15003

| cua's keyboardTarget (native/engine/Sources/Engine/KeyTarget.swift:100, #582), predicted from the observed chain | the focused element's public AXUIElementGetPid owner (cua's target before #582) | the focused element's ActualPid | the selected ancestor (the static reading's walk) | the static reading's rule |
|---|---|---|---|---|
| 15354 | 15003 | 15354 | depth 0, pid 15354 | 15354 |

| depth | role | AXUIElementGetPid | _AXUIElementGetActualPid | owner | activation policy | finished launching |
|---|---|---|---|---|---|---|
| 0 | AXList | 15003 | 15354 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 1 | AXScrollArea | 15003 | 15354 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 2 | AXScrollArea | 15003 | 15354 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 3 | AXBrowser | 15003 | 15354 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 4 | AXSplitGroup | 15003 | 15354 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 5 | AXSplitGroup | 15003 | 15354 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 6 | AXWindow | 15003 | 15003 | com.apple.TextEdit | regular | yes |
| 7 | AXApplication | 15003 | 15003 | com.apple.TextEdit | regular | yes |

| route | read | pids | matches ActualPid | matches the selected ancestor |
|---|---|---|---|---|
| windowListAtPanelFrame | yes | 15003 | no | no |
| windowListTopAtPanelCenter | yes | 15003 | no | no |
| frontmostWindowOwner | yes | 15003 | no | no |
| runningApplicationsPanelService | yes | 15354 | yes | yes |
| axWindowPid | yes | none | no | no |
| appFocusedWindowPid | yes | 15003 | no | no |
| systemWideFocusedElementPid | yes | 15003 | no | no |
| systemWideFocusedApplicationPid | yes | 15003 | no | no |
| frontmostApplication | yes | 15003 | no | no |

### cua's lane: TextEdit pid 18908

| cua's keyboardTarget (native/engine/Sources/Engine/KeyTarget.swift:100, #582), predicted from the observed chain | the focused element's public AXUIElementGetPid owner (cua's target before #582) | the focused element's ActualPid | the selected ancestor (the static reading's walk) | the static reading's rule |
|---|---|---|---|---|
| 19010 | 18908 | 19010 | depth 0, pid 19010 | 19010 |

| depth | role | AXUIElementGetPid | _AXUIElementGetActualPid | owner | activation policy | finished launching |
|---|---|---|---|---|---|---|
| 0 | AXList | 18908 | 19010 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 1 | AXScrollArea | 18908 | 19010 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 2 | AXScrollArea | 18908 | 19010 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 3 | AXBrowser | 18908 | 19010 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 4 | AXSplitGroup | 18908 | 19010 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 5 | AXSplitGroup | 18908 | 19010 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 6 | AXWindow | 18908 | 18908 | com.apple.TextEdit | regular | yes |
| 7 | AXApplication | 18908 | 18908 | com.apple.TextEdit | regular | yes |

| route | read | pids | matches ActualPid | matches the selected ancestor |
|---|---|---|---|---|
| windowListAtPanelFrame | yes | 18908 | no | no |
| windowListTopAtPanelCenter | yes | 18908 | no | no |
| frontmostWindowOwner | yes | 18908 | no | no |
| runningApplicationsPanelService | yes | 19010 | yes | yes |
| axWindowPid | yes | none | no | no |
| appFocusedWindowPid | yes | 18908 | no | no |
| systemWideFocusedElementPid | yes | 18908 | no | no |
| systemWideFocusedApplicationPid | yes | 18908 | no | no |
| frontmostApplication | yes | 18908 | no | no |

Input Monitoring granted to io.github.ssfskim.cua.key-route-tap: yes. The engines' TCC rows: unchanged (8 rows).

Cleanup: confirmed.
