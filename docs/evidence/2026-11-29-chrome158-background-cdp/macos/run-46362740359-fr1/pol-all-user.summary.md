# pol-all-user (Google Chrome for Testing 158.0.8127.36, setup product): 742 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 30 | 0 | 3.0 | 41.1 | 52.0 | 52.0 | 0 | 0 |
| active | dom-query | 30 | 0 | 1.8 | 41.1 | 59.4 | 59.4 | 0 | 0 |
| active | locator-query | 30 | 0 | 2.1 | 20.4 | 49.6 | 49.6 | 0 | 0 |
| active | locator-attr | 30 | 0 | 0.8 | 1.7 | 8.9 | 8.9 | 0 | 0 |
| active | click-move | 30 | 0 | 1.2 | 2.3 | 10.5 | 10.5 | 0 | 0 |
| active | click-press | 30 | 0 | 1.2 | 2.9 | 9.5 | 9.5 | 0 | 0 |
| active | click-release | 30 | 0 | 1.1 | 3.8 | 8.5 | 8.5 | 0 | 0 |
| active | click-verify | 30 | 0 | 0.9 | 3.0 | 6.3 | 6.3 | 0 | 0 |
| inactive | evaluate | 30 | 0 | 1.0 | 3.4 | 16.5 | 16.5 | 0 | 0 |
| inactive | dom-query | 30 | 0 | 1.2 | 2.3 | 10.9 | 10.9 | 0 | 0 |
| inactive | locator-query | 30 | 0 | 1.6 | 4.2 | 5.6 | 5.6 | 0 | 0 |
| inactive | locator-attr | 30 | 0 | 1.0 | 3.2 | 10.5 | 10.5 | 0 | 0 |
| inactive | click-move | 30 | 0 | 1.4 | 4.4 | 11.3 | 11.3 | 0 | 0 |
| inactive | click-press | 30 | 0 | 1.5 | 3.1 | 4.4 | 4.4 | 0 | 0 |
| inactive | click-release | 30 | 0 | 1.2 | 2.8 | 9.0 | 9.0 | 0 | 0 |
| inactive | click-verify | 30 | 0 | 0.8 | 2.2 | 3.1 | 3.1 | 0 | 0 |
| other | evaluate | 30 | 0 | 0.9 | 3.3 | 3.9 | 3.9 | 0 | 0 |
| other | dom-query | 30 | 0 | 0.9 | 2.1 | 3.2 | 3.2 | 0 | 0 |
| other | locator-query | 30 | 0 | 1.5 | 3.2 | 5.3 | 5.3 | 0 | 0 |
| other | locator-attr | 30 | 0 | 0.8 | 3.1 | 17.3 | 17.3 | 0 | 0 |
| other | click-move | 30 | 0 | 1.4 | 3.7 | 10.8 | 10.8 | 0 | 0 |
| other | click-press | 30 | 0 | 1.4 | 2.8 | 4.4 | 4.4 | 0 | 0 |
| other | click-release | 30 | 0 | 1.3 | 3.8 | 4.9 | 4.9 | 0 | 0 |
| other | click-verify | 30 | 0 | 0.9 | 2.0 | 3.7 | 3.7 | 0 | 0 |

clicks the page saw, per cell: active 30/30, inactive 30/30, other 30/30

window changes: none
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x9; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; utility nice -10 pri 20 threads [] x2
renderer of active (after-rounds): pid 59312 of 7 renderers, ps priority 20 nice -10 (after its spin: 20, -10); spin answered in 403 ms with 0.37 s of CPU; taskinfo via sudo: QoS time (s): UI: 0.000000 IN: 0.000000 DF: 0.000000 UT: 0.302952 BG: 0.000063 MT: 0.000000 UN: 0.000000 | req apptype: TASK_APPTYPE_DAEMON_STANDARD | req role: TASK_FOREGROUND_APPLICATION (PRIO_DARWIN_ROLE_UI_FOCAL) | req qos clamp: THREAD_QOS_UTILITY | req darwin BG: NO | req darwin BG iotier: THROTTLE_LEVEL_TIER2 (UTILITY) | req suppression (App Nap) behaviors: | eff role: TASK_FOREGROUND_APPLICATION (PRIO_DARWIN_ROLE_UI_FOCAL) | eff latency qos: LATENCY_QOS_TIER_3 | eff thruput qos: THROUGHPUT_QOS_TIER_2 | eff darwin BG: NO | eff iotier: THROTTLE_LEVEL_TIER1 (STANDARD) | eff qos ceiling: THREAD_QOS_USER_INITIATED | eff qos clamp: THREAD_QOS_UTILITY
renderer of inactive (after-rounds): pid 59311 of 7 renderers, ps priority 20 nice -10 (after its spin: 20, -10); spin answered in 403 ms with 0.35 s of CPU; taskinfo via sudo: QoS time (s): UI: 0.000000 IN: 0.000000 DF: 0.000000 UT: 0.302559 BG: 0.000046 MT: 0.000000 UN: 0.000000 | req apptype: TASK_APPTYPE_DAEMON_STANDARD | req role: TASK_FOREGROUND_APPLICATION (PRIO_DARWIN_ROLE_UI_FOCAL) | req qos clamp: THREAD_QOS_UTILITY | req darwin BG: NO | req darwin BG iotier: THROTTLE_LEVEL_TIER2 (UTILITY) | req suppression (App Nap) behaviors: | eff role: TASK_FOREGROUND_APPLICATION (PRIO_DARWIN_ROLE_UI_FOCAL) | eff latency qos: LATENCY_QOS_TIER_3 | eff thruput qos: THROUGHPUT_QOS_TIER_2 | eff darwin BG: NO | eff iotier: THROTTLE_LEVEL_TIER1 (STANDARD) | eff qos ceiling: THREAD_QOS_USER_INITIATED | eff qos clamp: THREAD_QOS_UTILITY
renderer of other (after-rounds): pid 59340 of 7 renderers, ps priority 20 nice -10 (after its spin: 20, -10); spin answered in 404 ms with 0.36 s of CPU; taskinfo via sudo: QoS time (s): UI: 0.000000 IN: 0.000000 DF: 0.000000 UT: 0.292518 BG: 0.000167 MT: 0.000000 UN: 0.000000 | req apptype: TASK_APPTYPE_DAEMON_STANDARD | req role: TASK_FOREGROUND_APPLICATION (PRIO_DARWIN_ROLE_UI_FOCAL) | req qos clamp: THREAD_QOS_UTILITY | req darwin BG: NO | req darwin BG iotier: THROTTLE_LEVEL_TIER2 (UTILITY) | req suppression (App Nap) behaviors: | eff role: TASK_FOREGROUND_APPLICATION (PRIO_DARWIN_ROLE_UI_FOCAL) | eff latency qos: LATENCY_QOS_TIER_3 | eff thruput qos: THROUGHPUT_QOS_TIER_2 | eff darwin BG: NO | eff iotier: THROTTLE_LEVEL_TIER1 (STANDARD) | eff qos ceiling: THREAD_QOS_USER_INITIATED | eff qos clamp: THREAD_QOS_UTILITY
chrome://policy: 597 rows shown; ForceForegroundPriorityForAllTabs / true / Platform / Current user / Recommended / OK / Value / true / Applies to / Current user / Level / Recommended / Status / OK / Error / Warning / Info; ForceForegroundPriorityForUrls / Not set. / Value / Applies to / Level / Status / Not set. / Error / Warning / Info
chrome://policy text after ForceForegroundPriorityForUrls: Not set. / Value / Applies to / Level / Status / Not set. / Error / Warning / Info / ForceGoogleSafeSearch / Not set. / Value / Applies to
chrome://policy text after ForceForegroundPriorityForAllTabs: true / Platform / Current user / Recommended / OK / Value / true / Applies to / Current user / Level / Recommended / Status / OK
chrome://prefs-internals, the list's pref: {'metadata': ['default', 'user_modifiable', 'extension_modifiable'], 'value': []}
chrome://management begins: ['Settings', 'Search settings', 'Your browser is managed by your organization', 'Your administrator can make changes to your profile and browser remotely, analyze information about the browser through reporting, and perform other necessary t']

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 122 | [1, 2, 19, 36, 52, 73] | 40 | 2003 |
| quiet-0 | inactive | visible | True | 122 | [1, 2, 19, 36, 53, 73] | 40 | 2003 |
| quiet-0 | other | visible | True | 122 | [0, 2, 19, 35, 52, 73] | 40 | 2002 |
| after-rounds | active | visible | True | 122 | [0, 8, 24, 41, 58, 75] | 40 | 2008 |
| after-rounds | inactive | visible | True | 122 | [0, 7, 24, 41, 57, 74] | 40 | 2012 |
| after-rounds | other | visible | True | 122 | [1, 8, 24, 41, 58, 74] | 40 | 2012 |
visibility log active: [[30, 'visible']] lifecycle []
visibility log inactive: [[37, 'visible']] lifecycle []
visibility log other: [[18, 'visible']] lifecycle []

## Samples at or over 250 ms

