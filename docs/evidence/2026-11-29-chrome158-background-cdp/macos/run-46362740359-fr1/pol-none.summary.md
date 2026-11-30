# pol-none (Google Chrome for Testing 158.0.8127.36, setup product): 742 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 30 | 0 | 23.2 | 43.2 | 69.8 | 69.8 | 0 | 0 |
| active | dom-query | 30 | 0 | 3.5 | 45.6 | 52.5 | 52.5 | 0 | 0 |
| active | locator-query | 30 | 0 | 2.5 | 28.0 | 50.6 | 50.6 | 0 | 0 |
| active | locator-attr | 30 | 0 | 1.3 | 2.7 | 52.4 | 52.4 | 0 | 0 |
| active | click-move | 30 | 0 | 2.0 | 5.2 | 36.0 | 36.0 | 0 | 0 |
| active | click-press | 30 | 0 | 2.2 | 5.3 | 22.4 | 22.4 | 0 | 0 |
| active | click-release | 30 | 0 | 2.0 | 4.1 | 10.9 | 10.9 | 0 | 0 |
| active | click-verify | 30 | 0 | 1.3 | 3.2 | 4.5 | 4.5 | 0 | 0 |
| inactive | evaluate | 30 | 0 | 105.6 | 259.9 | 597.1 | 597.1 | 4 | 0 |
| inactive | dom-query | 30 | 0 | 119.6 | 228.8 | 549.8 | 549.8 | 2 | 0 |
| inactive | locator-query | 30 | 0 | 127.1 | 234.8 | 535.6 | 535.6 | 2 | 0 |
| inactive | locator-attr | 30 | 0 | 113.7 | 192.4 | 227.1 | 227.1 | 0 | 0 |
| inactive | click-move | 30 | 0 | 331.2 | 570.0 | 1027.6 | 1027.6 | 21 | 1 |
| inactive | click-press | 30 | 0 | 194.9 | 307.7 | 324.2 | 324.2 | 4 | 0 |
| inactive | click-release | 30 | 0 | 214.0 | 320.0 | 1931.8 | 1931.8 | 6 | 1 |
| inactive | click-verify | 30 | 0 | 112.5 | 235.4 | 7854.9 | 7854.9 | 3 | 1 |
| other | evaluate | 30 | 0 | 107.0 | 302.7 | 653.5 | 653.5 | 4 | 0 |
| other | dom-query | 30 | 0 | 118.2 | 212.6 | 310.4 | 310.4 | 2 | 0 |
| other | locator-query | 30 | 0 | 131.6 | 237.8 | 729.7 | 729.7 | 2 | 0 |
| other | locator-attr | 30 | 0 | 108.4 | 227.9 | 417.9 | 417.9 | 3 | 0 |
| other | click-move | 30 | 0 | 287.3 | 633.3 | 1382.7 | 1382.7 | 17 | 2 |
| other | click-press | 30 | 0 | 121.0 | 313.8 | 813.4 | 813.4 | 5 | 0 |
| other | click-release | 30 | 0 | 118.2 | 406.2 | 541.3 | 541.3 | 7 | 0 |
| other | click-verify | 30 | 0 | 117.9 | 409.3 | 956.2 | 956.2 | 8 | 0 |

clicks the page saw, per cell: active 30/30, inactive 30/30, other 30/30

window changes: none
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
renderer of active (after-rounds): pid 50341 of 8 renderers, ps priority 20 nice -10 (after its spin: 20, -10); spin answered in 424 ms with 0.34 s of CPU; taskinfo via sudo: QoS time (s): UI: 0.000000 IN: 0.000000 DF: 0.000000 UT: 0.546095 BG: 0.000085 MT: 0.000000 UN: 0.000000 | req apptype: TASK_APPTYPE_DAEMON_STANDARD | req role: TASK_FOREGROUND_APPLICATION (PRIO_DARWIN_ROLE_UI_FOCAL) | req qos clamp: THREAD_QOS_UTILITY | req darwin BG: NO | req darwin BG iotier: THROTTLE_LEVEL_TIER2 (UTILITY) | req suppression (App Nap) behaviors: | eff role: TASK_FOREGROUND_APPLICATION (PRIO_DARWIN_ROLE_UI_FOCAL) | eff latency qos: LATENCY_QOS_TIER_3 | eff thruput qos: THROUGHPUT_QOS_TIER_2 | eff darwin BG: NO | eff iotier: THROTTLE_LEVEL_TIER1 (STANDARD) | eff qos ceiling: THREAD_QOS_USER_INITIATED | eff qos clamp: THREAD_QOS_UTILITY
renderer of inactive (after-rounds): pid 50545 of 8 renderers, ps priority 4 nice -10 (after its spin: 4, -10); spin answered in 582 ms with 0.01 s of CPU; taskinfo via sudo: QoS time (s): UI: 0.000000 IN: 0.000000 DF: 0.000000 UT: 0.467261 BG: 0.000172 MT: 0.000000 UN: 0.000000 | req apptype: TASK_APPTYPE_DAEMON_STANDARD | req role: TASK_BACKGROUND_APPLICATION (PRIO_DARWIN_ROLE_UI_NON_FOCAL) | req qos clamp: THREAD_QOS_UTILITY | req darwin BG: NO | req darwin BG iotier: THROTTLE_LEVEL_TIER2 (UTILITY) | req suppression (App Nap) behaviors: active low-priority-cpu (4) low-priority-cpu (28) timer-throttling (LATEN | eff role: TASK_BACKGROUND_APPLICATION (PRIO_DARWIN_ROLE_UI_NON_FOCAL) | eff latency qos: LATENCY_QOS_TIER_5 | eff thruput qos: THROUGHPUT_QOS_TIER_2 | eff darwin BG: NO | eff iotier: THROTTLE_LEVEL_TIER2 (UTILITY) | eff qos ceiling: THREAD_QOS_USER_INITIATED | eff qos clamp: THREAD_QOS_UTILITY | eff other: low-priority-cpu (4) bg-allsockets bg-newsockets suppression-active (App Nap)
renderer of other (after-rounds): pid 50548 of 8 renderers, ps priority 4 nice -10 (after its spin: 4, -10); spin answered in 528 ms with 0.02 s of CPU; taskinfo via sudo: QoS time (s): UI: 0.000000 IN: 0.000000 DF: 0.000000 UT: 0.433216 BG: 0.000151 MT: 0.000000 UN: 0.000000 | req apptype: TASK_APPTYPE_DAEMON_STANDARD | req role: TASK_BACKGROUND_APPLICATION (PRIO_DARWIN_ROLE_UI_NON_FOCAL) | req qos clamp: THREAD_QOS_UTILITY | req darwin BG: NO | req darwin BG iotier: THROTTLE_LEVEL_TIER2 (UTILITY) | req suppression (App Nap) behaviors: active low-priority-cpu (4) low-priority-cpu (28) timer-throttling (LATEN | eff role: TASK_BACKGROUND_APPLICATION (PRIO_DARWIN_ROLE_UI_NON_FOCAL) | eff latency qos: LATENCY_QOS_TIER_5 | eff thruput qos: THROUGHPUT_QOS_TIER_2 | eff darwin BG: NO | eff iotier: THROTTLE_LEVEL_TIER2 (UTILITY) | eff qos ceiling: THREAD_QOS_USER_INITIATED | eff qos clamp: THREAD_QOS_UTILITY | eff other: low-priority-cpu (4) bg-allsockets bg-newsockets suppression-active (App Nap)
chrome://policy: 597 rows shown; ForceForegroundPriorityForAllTabs / Not set. / Value / Applies to / Level / Status / Not set. / Error / Warning / Info; ForceForegroundPriorityForUrls / Not set. / Value / Applies to / Level / Status / Not set. / Error / Warning / Info
chrome://policy text after ForceForegroundPriorityForUrls: Not set. / Value / Applies to / Level / Status / Not set. / Error / Warning / Info / ForceGoogleSafeSearch / Not set. / Value / Applies to
chrome://policy text after ForceForegroundPriorityForAllTabs: Not set. / Value / Applies to / Level / Status / Not set. / Error / Warning / Info / ForceForegroundPriorityForUrls / Not set. / Value / Applies to
chrome://prefs-internals, the list's pref: {'metadata': ['default', 'user_modifiable', 'extension_modifiable'], 'value': []}
chrome://management begins: ['Settings', 'Search settings', 'This browser is not managed by a company or other organization. Activity on this device may be managed outside of Chromium.', 'Learn more']

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 122 | [1, 3, 20, 36, 53, 69] | 40 | 2007 |
| quiet-0 | other | visible | True | 31 | [105, 106, 210, 314, 315, 315] | 16 | 2023 |
| quiet-0 | inactive | visible | True | 31 | [106, 210, 210, 315, 315, 418] | 16 | 2023 |
| after-rounds | active | visible | True | 122 | [1, 9, 26, 43, 60, 76] | 40 | 2011 |
| after-rounds | inactive | visible | True | 22 | [210, 313, 313, 627, 732, 732] | 13 | 2016 |
| after-rounds | other | visible | True | 20 | [103, 521, 521, 638, 639, 743] | 15 | 2236 |
visibility log active: [[21, 'visible']] lifecycle []
visibility log inactive: [[28, 'visible']] lifecycle []
visibility log other: [[59, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-30T07:38:55.485Z inactive click-move 426 ms ok=True round 1 gap 0 
2026-11-30T07:38:56.663Z other evaluate 549 ms ok=True round 1 gap 0 
2026-11-30T07:38:58.040Z other click-verify 259 ms ok=True round 1 gap 0 
2026-11-30T07:38:58.761Z inactive click-move 300 ms ok=True round 2 gap 50 
2026-11-30T07:38:59.313Z inactive click-release 320 ms ok=True round 2 gap 50 
2026-11-30T07:39:01.041Z other click-verify 638 ms ok=True round 2 gap 50 
2026-11-30T07:39:02.090Z inactive dom-query 550 ms ok=True round 3 gap 250 
2026-11-30T07:39:02.906Z inactive click-move 604 ms ok=True round 3 gap 250 
2026-11-30T07:39:03.751Z inactive click-release 756 ms ok=True round 3 gap 250 
2026-11-30T07:39:04.878Z other locator-query 730 ms ok=True round 3 gap 250 
2026-11-30T07:39:05.296Z other locator-attr 418 ms ok=True round 3 gap 250 
2026-11-30T07:39:06.013Z other click-move 716 ms ok=True round 3 gap 250 
2026-11-30T07:39:06.827Z other click-press 813 ms ok=True round 3 gap 250 
2026-11-30T07:39:07.353Z other click-release 526 ms ok=True round 3 gap 250 
2026-11-30T07:39:07.878Z other click-verify 524 ms ok=True round 3 gap 250 
2026-11-30T07:39:09.656Z inactive evaluate 597 ms ok=True round 4 gap 1000 
2026-11-30T07:39:09.979Z inactive dom-query 323 ms ok=True round 4 gap 1000 
2026-11-30T07:39:11.238Z inactive click-move 1028 ms ok=True round 4 gap 1000 
2026-11-30T07:39:12.523Z other evaluate 653 ms ok=True round 4 gap 1000 
2026-11-30T07:39:13.002Z other locator-attr 294 ms ok=True round 4 gap 1000 
2026-11-30T07:39:13.419Z other click-move 417 ms ok=True round 4 gap 1000 
2026-11-30T07:39:13.734Z other click-press 314 ms ok=True round 4 gap 1000 
2026-11-30T07:39:17.898Z inactive locator-query 536 ms ok=True round 5 gap 3000 
2026-11-30T07:39:18.564Z inactive click-move 570 ms ok=True round 5 gap 3000 
2026-11-30T07:39:19.109Z inactive click-release 339 ms ok=True round 5 gap 3000 
2026-11-30T07:39:20.776Z inactive evaluate 329 ms ok=True round 6 gap 0 
2026-11-30T07:39:21.593Z inactive click-move 357 ms ok=True round 6 gap 0 
2026-11-30T07:39:22.123Z inactive click-release 320 ms ok=True round 6 gap 0 
2026-11-30T07:39:22.434Z inactive click-verify 311 ms ok=True round 6 gap 0 
2026-11-30T07:39:24.020Z other click-move 1123 ms ok=True round 6 gap 0 
2026-11-30T07:39:25.672Z inactive locator-query 354 ms ok=True round 7 gap 50 
2026-11-30T07:39:26.368Z inactive click-move 559 ms ok=True round 7 gap 50 
2026-11-30T07:39:26.679Z inactive click-press 311 ms ok=True round 7 gap 50 
2026-11-30T07:39:28.611Z inactive click-release 1932 ms ok=True round 7 gap 50 
2026-11-30T07:39:36.467Z inactive click-verify 7855 ms ok=True round 7 gap 50 
2026-11-30T07:39:36.770Z other evaluate 303 ms ok=True round 7 gap 50 
2026-11-30T07:39:38.696Z other click-move 1383 ms ok=True round 7 gap 50 
2026-11-30T07:39:39.354Z other click-release 450 ms ok=True round 7 gap 50 
2026-11-30T07:39:39.764Z other click-verify 409 ms ok=True round 7 gap 50 
2026-11-30T07:39:41.041Z inactive click-move 322 ms ok=True round 8 gap 250 
2026-11-30T07:39:41.558Z inactive click-verify 301 ms ok=True round 8 gap 250 
2026-11-30T07:39:42.373Z other click-move 318 ms ok=True round 8 gap 250 
2026-11-30T07:39:44.702Z inactive click-move 594 ms ok=True round 9 gap 1000 
2026-11-30T07:39:45.975Z other click-move 332 ms ok=True round 9 gap 1000 
2026-11-30T07:39:50.262Z inactive click-move 344 ms ok=True round 10 gap 3000 
2026-11-30T07:39:51.678Z other locator-attr 291 ms ok=True round 10 gap 3000 
2026-11-30T07:39:55.179Z other click-verify 394 ms ok=True round 11 gap 0 
2026-11-30T07:39:55.803Z inactive evaluate 554 ms ok=True round 12 gap 50 
2026-11-30T07:39:56.543Z inactive click-move 327 ms ok=True round 12 gap 50 
2026-11-30T07:39:57.751Z other click-move 327 ms ok=True round 12 gap 50 
2026-11-30T07:40:00.407Z other click-move 252 ms ok=True round 13 gap 250 
2026-11-30T07:40:00.831Z other click-press 423 ms ok=True round 13 gap 250 
2026-11-30T07:40:01.237Z other click-release 406 ms ok=True round 13 gap 250 
2026-11-30T07:40:03.425Z inactive click-move 344 ms ok=True round 14 gap 1000 
2026-11-30T07:40:04.883Z other click-move 414 ms ok=True round 14 gap 1000 
2026-11-30T07:40:05.520Z other click-release 541 ms ok=True round 14 gap 1000 
2026-11-30T07:40:08.903Z inactive evaluate 260 ms ok=True round 15 gap 3000 
2026-11-30T07:40:09.703Z inactive click-move 459 ms ok=True round 15 gap 3000 
2026-11-30T07:40:10.675Z other locator-query 322 ms ok=True round 15 gap 3000 
2026-11-30T07:40:11.303Z other click-move 519 ms ok=True round 15 gap 3000 
2026-11-30T07:40:12.561Z other click-verify 956 ms ok=True round 15 gap 3000 
2026-11-30T07:40:13.590Z inactive click-move 352 ms ok=True round 16 gap 0 
2026-11-30T07:40:16.233Z inactive click-move 331 ms ok=True round 17 gap 50 
2026-11-30T07:40:17.383Z other click-move 287 ms ok=True round 17 gap 50 
2026-11-30T07:40:17.685Z other click-press 301 ms ok=True round 17 gap 50 
2026-11-30T07:40:20.549Z other click-press 314 ms ok=True round 18 gap 250 
2026-11-30T07:40:20.800Z other click-release 250 ms ok=True round 18 gap 250 
2026-11-30T07:40:22.887Z inactive click-move 328 ms ok=True round 19 gap 1000 
2026-11-30T07:40:28.675Z inactive click-press 308 ms ok=True round 20 gap 3000 
2026-11-30T07:40:29.305Z other dom-query 310 ms ok=True round 20 gap 3000 
2026-11-30T07:40:29.969Z other click-move 340 ms ok=True round 20 gap 3000 
2026-11-30T07:40:31.666Z other evaluate 311 ms ok=True round 21 gap 0 
2026-11-30T07:40:32.294Z other click-move 314 ms ok=True round 21 gap 0 
2026-11-30T07:40:32.947Z other click-verify 318 ms ok=True round 21 gap 0 
2026-11-30T07:40:34.021Z inactive click-press 308 ms ok=True round 22 gap 50 
2026-11-30T07:40:34.613Z other dom-query 273 ms ok=True round 22 gap 50 
2026-11-30T07:40:35.719Z other click-verify 324 ms ok=True round 22 gap 50 
2026-11-30T07:40:36.823Z inactive click-move 409 ms ok=True round 23 gap 250 
2026-11-30T07:40:40.064Z inactive click-move 338 ms ok=True round 24 gap 1000 
2026-11-30T07:40:46.583Z other click-move 339 ms ok=True round 25 gap 3000 
2026-11-30T07:40:47.036Z other click-release 330 ms ok=True round 25 gap 3000 
2026-11-30T07:40:48.004Z inactive click-move 434 ms ok=True round 26 gap 0 
2026-11-30T07:40:48.412Z inactive click-release 302 ms ok=True round 26 gap 0 
2026-11-30T07:40:49.411Z other click-move 302 ms ok=True round 26 gap 0 
2026-11-30T07:40:51.060Z inactive click-move 320 ms ok=True round 27 gap 50 
2026-11-30T07:40:56.887Z inactive click-press 324 ms ok=True round 29 gap 1000 
2026-11-30T07:40:58.412Z other click-move 633 ms ok=True round 29 gap 1000 
2026-11-30T07:40:58.843Z other click-release 335 ms ok=True round 29 gap 1000 
2026-11-30T07:41:02.866Z inactive click-move 345 ms ok=True round 30 gap 3000 
2026-11-30T07:41:04.252Z other click-move 518 ms ok=True round 30 gap 3000 
