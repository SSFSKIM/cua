# pol-urls-user (Google Chrome for Testing 158.0.8127.36, setup product): 742 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 30 | 0 | 20.1 | 45.3 | 70.8 | 70.8 | 0 | 0 |
| active | dom-query | 30 | 0 | 2.5 | 38.8 | 57.9 | 57.9 | 0 | 0 |
| active | locator-query | 30 | 0 | 2.5 | 32.3 | 43.2 | 43.2 | 0 | 0 |
| active | locator-attr | 30 | 0 | 1.3 | 4.5 | 50.0 | 50.0 | 0 | 0 |
| active | click-move | 30 | 0 | 1.8 | 3.9 | 14.1 | 14.1 | 0 | 0 |
| active | click-press | 30 | 0 | 1.9 | 4.4 | 9.7 | 9.7 | 0 | 0 |
| active | click-release | 30 | 0 | 1.7 | 5.8 | 10.4 | 10.4 | 0 | 0 |
| active | click-verify | 30 | 0 | 1.3 | 2.6 | 13.0 | 13.0 | 0 | 0 |
| inactive | evaluate | 30 | 0 | 1.7 | 5.4 | 27.4 | 27.4 | 0 | 0 |
| inactive | dom-query | 30 | 0 | 1.5 | 3.0 | 12.6 | 12.6 | 0 | 0 |
| inactive | locator-query | 30 | 0 | 2.2 | 6.6 | 16.0 | 16.0 | 0 | 0 |
| inactive | locator-attr | 30 | 0 | 1.1 | 5.1 | 26.2 | 26.2 | 0 | 0 |
| inactive | click-move | 30 | 0 | 1.8 | 5.2 | 12.7 | 12.7 | 0 | 0 |
| inactive | click-press | 30 | 0 | 1.9 | 4.1 | 6.4 | 6.4 | 0 | 0 |
| inactive | click-release | 30 | 0 | 2.2 | 4.0 | 7.2 | 7.2 | 0 | 0 |
| inactive | click-verify | 30 | 0 | 1.8 | 2.9 | 8.5 | 8.5 | 0 | 0 |
| other | evaluate | 30 | 0 | 83.3 | 219.3 | 1158.5 | 1158.5 | 2 | 1 |
| other | dom-query | 30 | 0 | 118.9 | 236.0 | 8807.7 | 8807.7 | 2 | 1 |
| other | locator-query | 30 | 0 | 120.3 | 348.3 | 603.9 | 603.9 | 4 | 0 |
| other | locator-attr | 30 | 0 | 127.2 | 229.0 | 528.1 | 528.1 | 1 | 0 |
| other | click-move | 30 | 0 | 236.5 | 429.9 | 1468.1 | 1468.1 | 13 | 1 |
| other | click-press | 30 | 0 | 113.3 | 218.0 | 628.6 | 628.6 | 1 | 0 |
| other | click-release | 30 | 0 | 206.2 | 341.7 | 436.9 | 436.9 | 10 | 0 |
| other | click-verify | 30 | 0 | 109.7 | 323.1 | 422.9 | 422.9 | 5 | 0 |

clicks the page saw, per cell: active 30/30, inactive 30/30, other 30/30

window changes: none
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x8; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x6; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
renderer of active (after-rounds): pid 55500 of 8 renderers, ps priority 20 nice -10 (after its spin: 20, -10); spin answered in 404 ms with 0.33 s of CPU; taskinfo via sudo: QoS time (s): UI: 0.000000 IN: 0.000000 DF: 0.000000 UT: 0.488145 BG: 0.000147 MT: 0.000000 UN: 0.000000 | req apptype: TASK_APPTYPE_DAEMON_STANDARD | req role: TASK_FOREGROUND_APPLICATION (PRIO_DARWIN_ROLE_UI_FOCAL) | req qos clamp: THREAD_QOS_UTILITY | req darwin BG: NO | req darwin BG iotier: THROTTLE_LEVEL_TIER2 (UTILITY) | req suppression (App Nap) behaviors: | eff role: TASK_FOREGROUND_APPLICATION (PRIO_DARWIN_ROLE_UI_FOCAL) | eff latency qos: LATENCY_QOS_TIER_3 | eff thruput qos: THROUGHPUT_QOS_TIER_2 | eff darwin BG: NO | eff iotier: THROTTLE_LEVEL_TIER1 (STANDARD) | eff qos ceiling: THREAD_QOS_USER_INITIATED | eff qos clamp: THREAD_QOS_UTILITY
renderer of inactive (after-rounds): pid 55516 of 8 renderers, ps priority 20 nice -10 (after its spin: 20, -10); spin answered in 404 ms with 0.36 s of CPU; taskinfo via sudo: QoS time (s): UI: 0.000000 IN: 0.000000 DF: 0.000000 UT: 0.440484 BG: 0.000236 MT: 0.000000 UN: 0.000000 | req apptype: TASK_APPTYPE_DAEMON_STANDARD | req role: TASK_FOREGROUND_APPLICATION (PRIO_DARWIN_ROLE_UI_FOCAL) | req qos clamp: THREAD_QOS_UTILITY | req darwin BG: NO | req darwin BG iotier: THROTTLE_LEVEL_TIER2 (UTILITY) | req suppression (App Nap) behaviors: | eff role: TASK_FOREGROUND_APPLICATION (PRIO_DARWIN_ROLE_UI_FOCAL) | eff latency qos: LATENCY_QOS_TIER_3 | eff thruput qos: THROUGHPUT_QOS_TIER_2 | eff darwin BG: NO | eff iotier: THROTTLE_LEVEL_TIER1 (STANDARD) | eff qos ceiling: THREAD_QOS_USER_INITIATED | eff qos clamp: THREAD_QOS_UTILITY
renderer of other (after-rounds): pid 55528 of 8 renderers, ps priority 4 nice -10 (after its spin: 4, -10); spin answered in 526 ms with 0.01 s of CPU; taskinfo via sudo: QoS time (s): UI: 0.000000 IN: 0.000000 DF: 0.000000 UT: 0.422050 BG: 0.000241 MT: 0.000000 UN: 0.000000 | req apptype: TASK_APPTYPE_DAEMON_STANDARD | req role: TASK_BACKGROUND_APPLICATION (PRIO_DARWIN_ROLE_UI_NON_FOCAL) | req qos clamp: THREAD_QOS_UTILITY | req darwin BG: NO | req darwin BG iotier: THROTTLE_LEVEL_TIER2 (UTILITY) | req suppression (App Nap) behaviors: active low-priority-cpu (4) low-priority-cpu (28) timer-throttling (LATEN | eff role: TASK_BACKGROUND_APPLICATION (PRIO_DARWIN_ROLE_UI_NON_FOCAL) | eff latency qos: LATENCY_QOS_TIER_5 | eff thruput qos: THROUGHPUT_QOS_TIER_2 | eff darwin BG: NO | eff iotier: THROTTLE_LEVEL_TIER2 (UTILITY) | eff qos ceiling: THREAD_QOS_USER_INITIATED | eff qos clamp: THREAD_QOS_UTILITY | eff other: low-priority-cpu (4) bg-allsockets bg-newsockets suppression-active (App Nap)
chrome://policy: 597 rows shown; ForceForegroundPriorityForUrls / ["inactive.localhost"] / Platform / Current user / Recommended / OK / Value / [
  "inactive.localhost"
] / Applies to / Current user / Level / Recommended / Status / OK / Error / Warning / Info; ForceForegroundPriorityForAllTabs / Not set. / Value / Applies to / Level / Status / Not set. / Error / Warning / Info
chrome://policy text after ForceForegroundPriorityForUrls: ["inactive.localhost"] / Platform / Current user / Recommended / OK / Value / [
  "inactive.localhost"
] / Applies to / Current user / Level / Recommended / Status / OK
chrome://policy text after ForceForegroundPriorityForAllTabs: Not set. / Value / Applies to / Level / Status / Not set. / Error / Warning / Info / ForceGoogleSafeSearch / Not set. / Value / Applies to
chrome://prefs-internals, the list's pref: {'metadata': ['recommended', 'user_modifiable', 'extension_modifiable'], 'value': ['inactive.localhost']}
chrome://management begins: ['Settings', 'Search settings', 'Your browser is managed by your organization', 'Your administrator can make changes to your profile and browser remotely, analyze information about the browser through reporting, and perform other necessary t']

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 121 | [1, 14, 30, 51, 66, 84] | 40 | 2007 |
| quiet-0 | inactive | visible | True | 121 | [1, 14, 31, 51, 68, 85] | 40 | 2008 |
| quiet-0 | other | visible | True | 7 | [631, 1155, 1471, 1472, 1683, 1788] | 8 | 2102 |
| after-rounds | inactive | visible | True | 122 | [1, 13, 30, 47, 67, 89] | 40 | 2013 |
| after-rounds | active | visible | True | 122 | [1, 13, 30, 46, 67, 89] | 40 | 2013 |
| after-rounds | other | visible | True | 27 | [0, 217, 432, 641, 642, 642] | 17 | 2083 |
visibility log inactive: [[16, 'visible']] lifecycle []
visibility log active: [[24, 'visible']] lifecycle []
visibility log other: [[29, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-30T07:41:42.152Z other click-move 315 ms ok=True round 1 gap 0 
2026-11-30T07:41:42.673Z other click-release 310 ms ok=True round 1 gap 0 
2026-11-30T07:41:44.051Z other click-move 516 ms ok=True round 2 gap 50 
2026-11-30T07:41:45.795Z other click-move 312 ms ok=True round 3 gap 250 
2026-11-30T07:41:46.211Z other click-release 290 ms ok=True round 3 gap 250 
2026-11-30T07:41:54.508Z other click-move 324 ms ok=True round 7 gap 50 
2026-11-30T07:41:55.021Z other click-release 421 ms ok=True round 7 gap 50 
2026-11-30T07:41:55.870Z other evaluate 295 ms ok=True round 8 gap 250 
2026-11-30T07:41:56.644Z other click-move 345 ms ok=True round 8 gap 250 
2026-11-30T07:41:58.779Z other locator-query 424 ms ok=True round 9 gap 1000 
2026-11-30T07:41:59.362Z other click-move 353 ms ok=True round 9 gap 1000 
2026-11-30T07:42:04.192Z other click-release 257 ms ok=True round 10 gap 3000 
2026-11-30T07:42:05.553Z other click-release 311 ms ok=True round 11 gap 0 
2026-11-30T07:42:07.097Z other click-move 448 ms ok=True round 12 gap 50 
2026-11-30T07:42:15.244Z other click-move 250 ms ok=True round 15 gap 3000 
2026-11-30T07:42:18.082Z other click-verify 417 ms ok=True round 17 gap 50 
2026-11-30T07:42:19.290Z other locator-query 576 ms ok=True round 18 gap 250 
2026-11-30T07:42:20.288Z other click-verify 323 ms ok=True round 18 gap 250 
2026-11-30T07:42:22.639Z other click-release 437 ms ok=True round 19 gap 1000 
2026-11-30T07:42:27.082Z other evaluate 1158 ms ok=True round 20 gap 3000 
2026-11-30T07:42:35.890Z other dom-query 8808 ms ok=True round 20 gap 3000 
2026-11-30T07:42:36.502Z other locator-query 604 ms ok=True round 20 gap 3000 
2026-11-30T07:42:37.030Z other locator-attr 528 ms ok=True round 20 gap 3000 
2026-11-30T07:42:38.499Z other click-move 1468 ms ok=True round 20 gap 3000 
2026-11-30T07:42:39.128Z other click-press 629 ms ok=True round 20 gap 3000 
2026-11-30T07:42:39.384Z other click-release 255 ms ok=True round 20 gap 3000 
2026-11-30T07:42:39.680Z other click-verify 297 ms ok=True round 20 gap 3000 
2026-11-30T07:42:40.070Z other dom-query 286 ms ok=True round 21 gap 0 
2026-11-30T07:42:40.614Z other click-move 321 ms ok=True round 21 gap 0 
2026-11-30T07:42:42.417Z other click-verify 423 ms ok=True round 22 gap 50 
2026-11-30T07:42:43.826Z other click-move 430 ms ok=True round 23 gap 250 
2026-11-30T07:42:46.189Z other click-move 357 ms ok=True round 24 gap 1000 
2026-11-30T07:42:46.607Z other click-release 320 ms ok=True round 24 gap 1000 
2026-11-30T07:42:52.053Z other click-move 317 ms ok=True round 26 gap 0 
2026-11-30T07:42:52.596Z other click-release 426 ms ok=True round 26 gap 0 
2026-11-30T07:42:53.013Z other click-verify 417 ms ok=True round 26 gap 0 
2026-11-30T07:42:57.330Z other locator-query 348 ms ok=True round 29 gap 1000 
2026-11-30T07:43:02.521Z other click-release 342 ms ok=True round 30 gap 3000 
