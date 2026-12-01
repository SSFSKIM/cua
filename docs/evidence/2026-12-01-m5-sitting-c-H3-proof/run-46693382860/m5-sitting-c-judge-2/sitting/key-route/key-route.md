## The key-route diagnostic (ruling 1198)

A diagnostic: its status is INFO and never changes this sitting's verdict; only a cleanup failure, named, is a FAIL. Where `pressKey("Escape")` lands while TextEdit's Open panel is focused, per engine through its own lane; fields 40 and 41 are the event's target and source unix pids as the listen-only taps saw them, read only inside the press's own window ("unavailable": a field the event did not carry).

| engine | Escape sent | posted to (field 40) | posted by (field 41) | seen by tap | panel closed by the Escape | note |
|---|---|---|---|---|---|---|
| vendor | yes | 7710 | 8870 | panelService | yes | |
| cua | yes | 12812 | 13489 | panelService | yes | |

### vendor's lane: TextEdit pid 7504

| cua's keyboardTarget (native/engine/Sources/Engine/KeyTarget.swift:100, #582), predicted from the observed chain | the focused element's public AXUIElementGetPid owner (cua's target before #582) | the focused element's ActualPid | the selected ancestor (the static reading's walk) | the static reading's rule |
|---|---|---|---|---|
| 7710 | 7504 | 7710 | depth 0, pid 7710 | 7710 |

| depth | role | AXUIElementGetPid | _AXUIElementGetActualPid | owner | activation policy | finished launching |
|---|---|---|---|---|---|---|
| 0 | AXList | 7504 | 7710 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 1 | AXScrollArea | 7504 | 7710 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 2 | AXScrollArea | 7504 | 7710 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 3 | AXBrowser | 7504 | 7710 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 4 | AXSplitGroup | 7504 | 7710 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 5 | AXSplitGroup | 7504 | 7710 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 6 | AXWindow | 7504 | 7504 | com.apple.TextEdit | regular | yes |
| 7 | AXApplication | 7504 | 7504 | com.apple.TextEdit | regular | yes |

| route | read | pids | matches ActualPid | matches the selected ancestor |
|---|---|---|---|---|
| windowListAtPanelFrame | yes | 7504 | no | no |
| windowListTopAtPanelCenter | yes | 7504 | no | no |
| frontmostWindowOwner | yes | 7504 | no | no |
| runningApplicationsPanelService | yes | 7710 | yes | yes |
| axWindowPid | yes | none | no | no |
| appFocusedWindowPid | yes | 7504 | no | no |
| systemWideFocusedElementPid | yes | 7504 | no | no |
| systemWideFocusedApplicationPid | yes | 7504 | no | no |
| frontmostApplication | yes | 7504 | no | no |

### cua's lane: TextEdit pid 12795

| cua's keyboardTarget (native/engine/Sources/Engine/KeyTarget.swift:100, #582), predicted from the observed chain | the focused element's public AXUIElementGetPid owner (cua's target before #582) | the focused element's ActualPid | the selected ancestor (the static reading's walk) | the static reading's rule |
|---|---|---|---|---|
| 12812 | 12795 | 12812 | depth 0, pid 12812 | 12812 |

| depth | role | AXUIElementGetPid | _AXUIElementGetActualPid | owner | activation policy | finished launching |
|---|---|---|---|---|---|---|
| 0 | AXList | 12795 | 12812 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 1 | AXScrollArea | 12795 | 12812 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 2 | AXScrollArea | 12795 | 12812 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 3 | AXBrowser | 12795 | 12812 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 4 | AXSplitGroup | 12795 | 12812 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 5 | AXSplitGroup | 12795 | 12812 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 6 | AXWindow | 12795 | 12795 | com.apple.TextEdit | regular | yes |
| 7 | AXApplication | 12795 | 12795 | com.apple.TextEdit | regular | yes |

| route | read | pids | matches ActualPid | matches the selected ancestor |
|---|---|---|---|---|
| windowListAtPanelFrame | yes | 12795 | no | no |
| windowListTopAtPanelCenter | yes | 12795 | no | no |
| frontmostWindowOwner | yes | 12795 | no | no |
| runningApplicationsPanelService | yes | 12812 | yes | yes |
| axWindowPid | yes | none | no | no |
| appFocusedWindowPid | yes | 12795 | no | no |
| systemWideFocusedElementPid | yes | 12795 | no | no |
| systemWideFocusedApplicationPid | yes | 12795 | no | no |
| frontmostApplication | yes | 12795 | no | no |

Input Monitoring granted to io.github.ssfskim.cua.key-route-tap: yes. The engines' TCC rows: unchanged (8 rows).

Cleanup: confirmed.
