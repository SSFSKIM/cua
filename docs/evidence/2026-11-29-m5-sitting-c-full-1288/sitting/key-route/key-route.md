## The key-route diagnostic (ruling 1198)

A diagnostic: its status is INFO and never changes this sitting's verdict; only a cleanup failure, named, is a FAIL. Where `pressKey("Escape")` lands while TextEdit's Open panel is focused, per engine through its own lane; fields 40 and 41 are the event's target and source unix pids as the listen-only taps saw them, read only inside the press's own window ("unavailable": a field the event did not carry).

| engine | Escape sent | posted to (field 40) | posted by (field 41) | seen by tap | panel closed by the Escape | note |
|---|---|---|---|---|---|---|
| vendor | yes | 12763 | 13770 | panelService | yes | |
| cua | yes | 16883 | 17191 | panelService | yes | |

### vendor's lane: TextEdit pid 12602

| cua's keyboardTarget (native/engine/Sources/Engine/KeyTarget.swift:100, #582), predicted from the observed chain | the focused element's public AXUIElementGetPid owner (cua's target before #582) | the focused element's ActualPid | the selected ancestor (the static reading's walk) | the static reading's rule |
|---|---|---|---|---|
| 12763 | 12602 | 12763 | depth 0, pid 12763 | 12763 |

| depth | role | AXUIElementGetPid | _AXUIElementGetActualPid | owner | activation policy | finished launching |
|---|---|---|---|---|---|---|
| 0 | AXList | 12602 | 12763 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 1 | AXScrollArea | 12602 | 12763 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 2 | AXScrollArea | 12602 | 12763 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 3 | AXBrowser | 12602 | 12763 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 4 | AXSplitGroup | 12602 | 12763 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 5 | AXSplitGroup | 12602 | 12763 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 6 | AXWindow | 12602 | 12602 | com.apple.TextEdit | regular | yes |
| 7 | AXApplication | 12602 | 12602 | com.apple.TextEdit | regular | yes |

| route | read | pids | matches ActualPid | matches the selected ancestor |
|---|---|---|---|---|
| windowListAtPanelFrame | yes | 12602 | no | no |
| windowListTopAtPanelCenter | yes | 12602 | no | no |
| frontmostWindowOwner | yes | 12602 | no | no |
| runningApplicationsPanelService | yes | 12763 | yes | yes |
| axWindowPid | yes | none | no | no |
| appFocusedWindowPid | yes | 12602 | no | no |
| systemWideFocusedElementPid | yes | 12602 | no | no |
| systemWideFocusedApplicationPid | yes | 12602 | no | no |
| frontmostApplication | yes | 12602 | no | no |

### cua's lane: TextEdit pid 16742

| cua's keyboardTarget (native/engine/Sources/Engine/KeyTarget.swift:100, #582), predicted from the observed chain | the focused element's public AXUIElementGetPid owner (cua's target before #582) | the focused element's ActualPid | the selected ancestor (the static reading's walk) | the static reading's rule |
|---|---|---|---|---|
| 16883 | 16742 | 16883 | depth 0, pid 16883 | 16883 |

| depth | role | AXUIElementGetPid | _AXUIElementGetActualPid | owner | activation policy | finished launching |
|---|---|---|---|---|---|---|
| 0 | AXList | 16742 | 16883 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 1 | AXScrollArea | 16742 | 16883 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 2 | AXScrollArea | 16742 | 16883 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 3 | AXBrowser | 16742 | 16883 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 4 | AXSplitGroup | 16742 | 16883 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 5 | AXSplitGroup | 16742 | 16883 | com.apple.appkit.xpc.openAndSavePanelService | prohibited | yes |
| 6 | AXWindow | 16742 | 16742 | com.apple.TextEdit | regular | yes |
| 7 | AXApplication | 16742 | 16742 | com.apple.TextEdit | regular | yes |

| route | read | pids | matches ActualPid | matches the selected ancestor |
|---|---|---|---|---|
| windowListAtPanelFrame | yes | 16742 | no | no |
| windowListTopAtPanelCenter | yes | 16742 | no | no |
| frontmostWindowOwner | yes | 16742 | no | no |
| runningApplicationsPanelService | yes | 16883 | yes | yes |
| axWindowPid | yes | none | no | no |
| appFocusedWindowPid | yes | 16742 | no | no |
| systemWideFocusedElementPid | yes | 16742 | no | no |
| systemWideFocusedApplicationPid | yes | 16742 | no | no |
| frontmostApplication | yes | 16742 | no | no |

Input Monitoring granted to io.github.ssfskim.cua.key-route-tap: yes. The engines' TCC rows: unchanged (8 rows).

Cleanup: confirmed.
