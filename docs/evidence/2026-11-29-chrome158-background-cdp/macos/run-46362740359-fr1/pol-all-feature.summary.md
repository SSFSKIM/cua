# pol-all-feature (Google Chrome for Testing 158.0.8127.36, setup product): 742 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 30 | 0 | 3.6 | 42.1 | 68.9 | 68.9 | 0 | 0 |
| active | dom-query | 30 | 0 | 1.7 | 36.0 | 41.8 | 41.8 | 0 | 0 |
| active | locator-query | 30 | 0 | 2.5 | 6.2 | 45.8 | 45.8 | 0 | 0 |
| active | locator-attr | 30 | 0 | 1.3 | 2.7 | 3.4 | 3.4 | 0 | 0 |
| active | click-move | 30 | 0 | 1.7 | 5.8 | 11.8 | 11.8 | 0 | 0 |
| active | click-press | 30 | 0 | 1.8 | 3.7 | 6.9 | 6.9 | 0 | 0 |
| active | click-release | 30 | 0 | 1.5 | 4.4 | 7.2 | 7.2 | 0 | 0 |
| active | click-verify | 30 | 0 | 1.2 | 2.5 | 6.1 | 6.1 | 0 | 0 |
| inactive | evaluate | 30 | 0 | 1.2 | 3.7 | 8.0 | 8.0 | 0 | 0 |
| inactive | dom-query | 30 | 0 | 1.3 | 4.2 | 6.5 | 6.5 | 0 | 0 |
| inactive | locator-query | 30 | 0 | 1.9 | 4.0 | 7.1 | 7.1 | 0 | 0 |
| inactive | locator-attr | 30 | 0 | 1.4 | 2.6 | 19.7 | 19.7 | 0 | 0 |
| inactive | click-move | 30 | 0 | 1.9 | 4.4 | 6.3 | 6.3 | 0 | 0 |
| inactive | click-press | 30 | 0 | 1.5 | 3.0 | 4.3 | 4.3 | 0 | 0 |
| inactive | click-release | 30 | 0 | 1.5 | 3.4 | 7.3 | 7.3 | 0 | 0 |
| inactive | click-verify | 30 | 0 | 1.2 | 3.1 | 4.9 | 4.9 | 0 | 0 |
| other | evaluate | 30 | 0 | 1.4 | 2.9 | 3.5 | 3.5 | 0 | 0 |
| other | dom-query | 30 | 0 | 1.2 | 3.4 | 6.3 | 6.3 | 0 | 0 |
| other | locator-query | 30 | 0 | 1.7 | 4.4 | 7.6 | 7.6 | 0 | 0 |
| other | locator-attr | 30 | 0 | 1.1 | 2.8 | 3.6 | 3.6 | 0 | 0 |
| other | click-move | 30 | 0 | 1.9 | 3.8 | 7.0 | 7.0 | 0 | 0 |
| other | click-press | 30 | 0 | 1.9 | 3.6 | 6.3 | 6.3 | 0 | 0 |
| other | click-release | 30 | 0 | 1.4 | 4.2 | 4.9 | 4.9 | 0 | 0 |
| other | click-verify | 30 | 0 | 1.2 | 3.0 | 4.1 | 4.1 | 0 | 0 |

clicks the page saw, per cell: active 30/30, inactive 30/30, other 30/30

window changes: none
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x9; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; utility nice -10 pri 20 threads [] x2
renderer of active (after-rounds): pid 61713 of 7 renderers, ps priority 20 nice -10 (after its spin: 20, -10); spin answered in 403 ms with 0.36 s of CPU; taskinfo via sudo: QoS time (s): UI: 0.000000 IN: 0.000000 DF: 0.000000 UT: 0.339153 BG: 0.000072 MT: 0.000000 UN: 0.000000 | req apptype: TASK_APPTYPE_DAEMON_STANDARD | req role: TASK_FOREGROUND_APPLICATION (PRIO_DARWIN_ROLE_UI_FOCAL) | req qos clamp: THREAD_QOS_UTILITY | req darwin BG: NO | req darwin BG iotier: THROTTLE_LEVEL_TIER2 (UTILITY) | req suppression (App Nap) behaviors: | eff role: TASK_FOREGROUND_APPLICATION (PRIO_DARWIN_ROLE_UI_FOCAL) | eff latency qos: LATENCY_QOS_TIER_3 | eff thruput qos: THROUGHPUT_QOS_TIER_2 | eff darwin BG: NO | eff iotier: THROTTLE_LEVEL_TIER1 (STANDARD) | eff qos ceiling: THREAD_QOS_USER_INITIATED | eff qos clamp: THREAD_QOS_UTILITY
renderer of inactive (after-rounds): pid 61712 of 7 renderers, ps priority 20 nice -10 (after its spin: 20, -10); spin answered in 420 ms with 0.34 s of CPU; taskinfo via sudo: QoS time (s): UI: 0.000000 IN: 0.000000 DF: 0.000000 UT: 0.324374 BG: 0.000111 MT: 0.000000 UN: 0.000000 | req apptype: TASK_APPTYPE_DAEMON_STANDARD | req role: TASK_FOREGROUND_APPLICATION (PRIO_DARWIN_ROLE_UI_FOCAL) | req qos clamp: THREAD_QOS_UTILITY | req darwin BG: NO | req darwin BG iotier: THROTTLE_LEVEL_TIER2 (UTILITY) | req suppression (App Nap) behaviors: | eff role: TASK_FOREGROUND_APPLICATION (PRIO_DARWIN_ROLE_UI_FOCAL) | eff latency qos: LATENCY_QOS_TIER_3 | eff thruput qos: THROUGHPUT_QOS_TIER_2 | eff darwin BG: NO | eff iotier: THROTTLE_LEVEL_TIER1 (STANDARD) | eff qos ceiling: THREAD_QOS_USER_INITIATED | eff qos clamp: THREAD_QOS_UTILITY
renderer of other (after-rounds): pid 61739 of 7 renderers, ps priority 20 nice -10 (after its spin: 20, -10); spin answered in 402 ms with 0.35 s of CPU; taskinfo via sudo: QoS time (s): UI: 0.000000 IN: 0.000000 DF: 0.000000 UT: 0.317740 BG: 0.000137 MT: 0.000000 UN: 0.000000 | req apptype: TASK_APPTYPE_DAEMON_STANDARD | req role: TASK_FOREGROUND_APPLICATION (PRIO_DARWIN_ROLE_UI_FOCAL) | req qos clamp: THREAD_QOS_UTILITY | req darwin BG: NO | req darwin BG iotier: THROTTLE_LEVEL_TIER2 (UTILITY) | req suppression (App Nap) behaviors: | eff role: TASK_FOREGROUND_APPLICATION (PRIO_DARWIN_ROLE_UI_FOCAL) | eff latency qos: LATENCY_QOS_TIER_3 | eff thruput qos: THROUGHPUT_QOS_TIER_2 | eff darwin BG: NO | eff iotier: THROTTLE_LEVEL_TIER1 (STANDARD) | eff qos ceiling: THREAD_QOS_USER_INITIATED | eff qos clamp: THREAD_QOS_UTILITY
chrome://policy: 597 rows shown; ForceForegroundPriorityForAllTabs / Not set. / Value / Applies to / Level / Status / Not set. / Error / Warning / Info; ForceForegroundPriorityForUrls / Not set. / Value / Applies to / Level / Status / Not set. / Error / Warning / Info
chrome://policy text after ForceForegroundPriorityForUrls: Not set. / Value / Applies to / Level / Status / Not set. / Error / Warning / Info / ForceGoogleSafeSearch / Not set. / Value / Applies to
chrome://policy text after ForceForegroundPriorityForAllTabs: Not set. / Value / Applies to / Level / Status / Not set. / Error / Warning / Info / ForceForegroundPriorityForUrls / Not set. / Value / Applies to
chrome://prefs-internals, the list's pref: {'metadata': ['default', 'user_modifiable', 'extension_modifiable'], 'value': []}
chrome://management begins: ['Settings', 'Search settings', 'This browser is not managed by a company or other organization. Activity on this device may be managed outside of Chromium.', 'Learn more']

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | other | visible | True | 121 | [1, 13, 31, 47, 70, 79] | 40 | 2008 |
| quiet-0 | active | visible | True | 121 | [1, 13, 31, 46, 66, 80] | 40 | 2010 |
| quiet-0 | inactive | visible | True | 122 | [1, 13, 31, 47, 66, 80] | 40 | 2011 |
| after-rounds | inactive | visible | True | 121 | [0, 4, 20, 41, 55, 74] | 40 | 2003 |
| after-rounds | active | visible | True | 121 | [1, 4, 20, 41, 55, 74] | 40 | 2004 |
| after-rounds | other | visible | True | 121 | [0, 3, 20, 41, 55, 74] | 40 | 2003 |
visibility log inactive: [[16, 'visible']] lifecycle []
visibility log active: [[33, 'visible']] lifecycle []
visibility log other: [[41, 'visible']] lifecycle []

## Samples at or over 250 ms

