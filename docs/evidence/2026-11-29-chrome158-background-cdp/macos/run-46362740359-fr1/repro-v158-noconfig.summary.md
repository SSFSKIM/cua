# repro-v158-noconfig (the reduced reproduction, Chrome/158.0.8127.36, darwin): front https://example.org/, background https://example.com/

| tab | n | median ms | p95 ms | max ms | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|
| front | 200 | 107.4 | 316.2 | 5512.1 | 14 | 1 |
| background | 200 | 216.5 | 525.8 | 2220.3 | 80 | 2 |
renderer of the background tab: pid None, ps priority None nice None (later None, None), 0 s of CPU in its spin
renderer of the front tab: pid 11549, ps priority 20 nice -10 (later 20, -10), 0.35 s of CPU in its spin; taskinfo via sudo: QoS time (s): UI: 0.000000 IN: 0.000000 DF: 0.000000 UT: 0.541481 BG: 0.000079 MT: 0.000000 UN: 0.000000 | req apptype: TASK_APPTYPE_DAEMON_STANDARD | req role: TASK_FOREGROUND_APPLICATION (PRIO_DARWIN_ROLE_UI_FOCAL) | req qos clamp: THREAD_QOS_UTILITY | req darwin BG: NO | req darwin BG iotier: THROTTLE_LEVEL_TIER2 (UTILITY) | req suppression (App Nap) behaviors: | eff role: TASK_FOREGROUND_APPLICATION (PRIO_DARWIN_ROLE_UI_FOCAL) | eff latency qos: LATENCY_QOS_TIER_3 | eff thruput qos: THROUGHPUT_QOS_TIER_2 | eff darwin BG: NO | eff iotier: THROTTLE_LEVEL_TIER1 (STANDARD) | eff qos ceiling: THREAD_QOS_USER_INITIATED | eff qos clamp: THREAD_QOS_UTILITY
all renderers then (ps priority, nice, kind): [[4, -10, 'page'], [4, -10, 'page'], [20, -10, 'page'], [4, -10, 'extension'], [4, -10, 'extension'], [4, -10, 'extension'], [4, -10, 'page']]; the extension's run took 113 s
