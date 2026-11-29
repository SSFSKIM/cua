## single commands, ms

| group | n | p50 | p90 | p95 | p99 | p99.9 | max | >=1 s | >=3 s | >=5 s | >=10 s | >=30 s | unanswered at 30 s |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| hidden, one burner per core: needs no frame | 13440 | 113 | 232 | 320 | 1034 | 6961 | 30013 | 140 (1.04%) | 41 (0.31%) | 22 (0.16%) | 7 (0.05%) | 1 (0.01%) | 1 |
| hidden, one burner per core: waits for a frame | 3972 | 240 | 440 | 540 | 1425 | 9403 | 11166 | 59 (1.49%) | 18 (0.45%) | 13 (0.33%) | 2 (0.05%) | 0 (0.00%) | 0 |
| harder load: needs no frame | 351 | 735 | 30007 | 30010 | 30018 | 30022 | 30022 | 159 (45.30%) | 113 (32.19%) | 100 (28.49%) | 85 (24.22%) | 73 (20.80%) | 75 |
| harder load: waits for a frame | 48 | 960 | 30007 | 30009 | 30023 | 30023 | 30023 | 23 (47.92%) | 16 (33.33%) | 14 (29.17%) | 12 (25.00%) | 9 (18.75%) | 9 |
| front, one burner per core: needs no frame | 7680 | 2 | 37 | 41 | 50 | 66 | 97 | 0 (0.00%) | 0 (0.00%) | 0 (0.00%) | 0 (0.00%) | 0 (0.00%) | 0 |
| front, one burner per core: waits for a frame | 2100 | 2 | 43 | 62 | 171 | 440 | 632 | 0 (0.00%) | 0 (0.00%) | 0 (0.00%) | 0 (0.00%) | 0 (0.00%) | 0 |

## whole rounds (the commands sent to one tab one after another), ms

| group | n | p50 | p90 | p95 | p99 | p99.9 | max | >=1 s | >=3 s | >=5 s | >=10 s | >=30 s | unanswered at 30 s |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| hidden, one burner per core: 5 commands | 2520 | 758 | 1139 | 1445 | 5572 | 13573 | 16572 | 420 (16.67%) | 46 (1.83%) | 30 (1.19%) | 7 (0.28%) | 0 (0.00%) | 0 |
| hidden, one burner per core: 8 commands | 480 | 1227 | 2184 | 5193 | 21892 | 76674 | 76674 | 388 (80.83%) | 36 (7.50%) | 25 (5.21%) | 10 (2.08%) | 1 (0.21%) | 1 |
| harder load: 8 commands | 46 | 8086 | 240043 | 240060 | 240082 | 240082 | 240082 | 46 (100.00%) | 31 (67.39%) | 26 (56.52%) | 22 (47.83%) | 17 (36.96%) | 12 |
| front, one burner per core: 5 commands | 1080 | 21 | 118 | 125 | 178 | 214 | 217 | 0 (0.00%) | 0 (0.00%) | 0 (0.00%) | 0 (0.00%) | 0 (0.00%) | 0 |
| front, one burner per core: 8 commands | 480 | 18 | 126 | 134 | 218 | 278 | 278 | 0 (0.00%) | 0 (0.00%) | 0 (0.00%) | 0 (0.00%) | 0 (0.00%) | 0 |

## what waits for frames on a hidden tab, one burner per core, ms

| command | n | p50 | p90 | p95 | p99 | p99.9 | max | >=1 s | >=3 s | >=5 s | >=10 s | >=30 s | unanswered at 30 s |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| click-move | 3000 | 231 | 426 | 530 | 1594 | 9999 | 11166 | 48 (1.60%) | 15 (0.50%) | 11 (0.37%) | 2 (0.07%) | 0 (0.00%) | 0 |
| wheel | 324 | 324 | 448 | 538 | 774 | 3269 | 3269 | 2 (0.62%) | 1 (0.31%) | 0 (0.00%) | 0 (0.00%) | 0 (0.00%) | 0 |
| frames-2 | 324 | 261 | 502 | 608 | 1017 | 9403 | 9403 | 4 (1.23%) | 2 (0.62%) | 2 (0.62%) | 0 (0.00%) | 0 (0.00%) | 0 |
| screenshot | 324 | 308 | 474 | 545 | 1305 | 1893 | 1893 | 5 (1.54%) | 0 (0.00%) | 0 (0.00%) | 0 (0.00%) | 0 (0.00%) | 0 |

## k commands in a row to a hidden tab, one burner per core: their sum, ms

| k | blocks | p50 | p95 | p99 | p99.9 | max | >=3 s | >=5 s | >=10 s | >=15 s | >=20 s | >=25 s | >=30 s | >=60 s |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 16440 | 122 | 402 | 1105 | 7751 | 30013 | 0.34% | 0.20% | 0.05% | 0.02% | 0.01% | 0.01% | 0.01% | 0.00% |
| 2 | 8220 | 308 | 678 | 2328 | 11131 | 51909 | 0.85% | 0.43% | 0.15% | 0.06% | 0.02% | 0.01% | 0.01% | 0.00% |
| 3 | 5472 | 443 | 954 | 4348 | 14517 | 68850 | 1.32% | 0.79% | 0.22% | 0.09% | 0.04% | 0.02% | 0.02% | 0.02% |
| 4 | 4110 | 604 | 1303 | 5320 | 17612 | 71038 | 2.00% | 1.14% | 0.36% | 0.17% | 0.05% | 0.02% | 0.02% | 0.02% |
| 5 | 3288 | 758 | 1566 | 6813 | 18700 | 72811 | 2.46% | 1.64% | 0.52% | 0.18% | 0.06% | 0.03% | 0.03% | 0.03% |
| 6 | 2736 | 916 | 1919 | 7076 | 24907 | 74632 | 3.11% | 1.83% | 0.58% | 0.33% | 0.15% | 0.07% | 0.07% | 0.04% |
| 7 | 2304 | 1072 | 2305 | 7428 | 25012 | 75881 | 3.86% | 2.30% | 0.69% | 0.39% | 0.17% | 0.13% | 0.09% | 0.04% |
| 8 | 2034 | 1234 | 2769 | 9525 | 23797 | 76674 | 4.72% | 2.75% | 0.88% | 0.49% | 0.29% | 0.10% | 0.05% | 0.05% |
| 10 | 1644 | 1551 | 3770 | 11160 | 33112 | 77603 | 6.20% | 3.65% | 1.16% | 0.61% | 0.43% | 0.12% | 0.12% | 0.06% |
| 12 | 1362 | 1883 | 4395 | 13865 | 46723 | 78343 | 8.66% | 4.33% | 1.47% | 0.66% | 0.51% | 0.22% | 0.15% | 0.07% |
| 15 | 1092 | 2362 | 6439 | 15505 | 50718 | 80658 | 16.76% | 6.04% | 2.01% | 1.10% | 0.73% | 0.27% | 0.27% | 0.09% |
| 20 | 822 | 3170 | 8474 | 19302 | 85181 | 85181 | 62.04% | 10.46% | 3.53% | 1.82% | 0.97% | 0.61% | 0.36% | 0.12% |
| 30 | 540 | 4849 | 11815 | 26475 | 94477 | 94477 | 100.00% | 44.63% | 7.04% | 2.78% | 1.48% | 1.11% | 0.74% | 0.37% |

## single commands to a hidden tab, one burner per core, against a per-command limit

| limit | commands over it, of 17412 | one in | of the 13440 that need no frame | one in |
|---|---|---|---|---|
| 0.1 s | 14366 (82.506%) | 1 | 10407 (77.433%) | 1 |
| 0.25 s | 2839 (16.305%) | 6 | 1011 (7.522%) | 13 |
| 0.5 s | 586 (3.365%) | 30 | 319 (2.374%) | 42 |
| 1 s | 199 (1.143%) | 87 | 140 (1.042%) | 96 |
| 2 s | 89 (0.511%) | 196 | 63 (0.469%) | 213 |
| 3 s | 59 (0.339%) | 295 | 41 (0.305%) | 328 |
| 4 s | 47 (0.270%) | 370 | 32 (0.238%) | 420 |
| 5 s | 35 (0.201%) | 497 | 22 (0.164%) | 611 |
| 6 s | 25 (0.144%) | 696 | 17 (0.126%) | 791 |
| 8 s | 16 (0.092%) | 1088 | 12 (0.089%) | 1120 |
| 10 s | 9 (0.052%) | 1935 | 7 (0.052%) | 1920 |
| 12 s | 4 (0.023%) | 4353 | 4 (0.030%) | 3360 |
| 13 s | 4 (0.023%) | 4353 | 4 (0.030%) | 3360 |
| 15 s | 3 (0.017%) | 5804 | 3 (0.022%) | 4480 |
| 20 s | 2 (0.011%) | 8706 | 2 (0.015%) | 6720 |
| 30 s | 1 (0.006%) | 17412 | 1 (0.007%) | 13440 |

## an action on a hidden tab, one burner per core: how often a limit ends it

| action | commands | trials | today | proposed: setup 20 s, reply 10 s, events 15 s, 25 s in all | smaller: setup 8 s, reply 5 s, events 10 s, no cap |
|---|---|---|---|---|---|
| click at a point | 3 | 5472 | 72 (1.32%, one in 76) | 5 (0.09%, one in 1094) | 12 (0.22%, one in 456) |
| click at a point, first in a task | 6 | 2736 | 85 (3.11%, one in 32) | 2 (0.07%, one in 1368) | 14 (0.51%, one in 195) |
| locator read | 1 | 16440 | 56 (0.34%, one in 294) | 4 (0.02%, one in 4110) | 15 (0.09%, one in 1096) |
| locator read, first in a task and a document | 7 | 2304 | 89 (3.86%, one in 26) | 4 (0.17%, one in 576) | 19 (0.82%, one in 121) |
| locator click | 4 | 4110 | 61 (1.48%, one in 67) | 3 (0.07%, one in 1370) | 14 (0.34%, one in 294) |
| locator click, first in a task and a document | 10 | 1644 | 81 (4.93%, one in 20) | 3 (0.18%, one in 548) | 17 (1.03%, one in 97) |
| screenshot | 5 | 3288 | 7 (0.21%, one in 470) | 2 (0.06%, one in 1644) | 2 (0.06%, one in 1644) |
| goto, up to the navigation | 5 | 3288 | 17 (0.52%, one in 193) | 7 (0.21%, one in 470) | 16 (0.49%, one in 206) |
| pressSequentially, 3 characters | 9 | 1806 | 62 (3.43%, one in 29) | 3 (0.17%, one in 602) | 7 (0.39%, one in 258) |
| pressSequentially, 5 characters | 15 | 1092 | 70 (6.41%, one in 16) | 3 (0.27%, one in 364) | 12 (1.10%, one in 91) |
| pressSequentially, 10 characters | 30 | 540 | 340 (62.96%, one in 2) | 6 (1.11%, one in 90) | 15 (2.78%, one in 36) |
| pressSequentially, 20 characters | 60 | 270 | 270 (100.00%, one in 1) | 7 (2.59%, one in 39) | 36 (13.33%, one in 8) |

## presses of 3 s or more, every hosted pass with the service's setup: did the click reach the page

| pass | cell | round | press, ms | release, ms | the page's click counter afterwards |
|---|---|---|---|---|---|
| macos/run-46242949467/m157-churn-cpu1.jsonl.gz | inactive | 1 | no answer in 30 s | no answer in 30 s | not read |
| macos/run-46242949467/m157-fixes-cpu1.jsonl.gz | inactive | 1 | no answer in 30 s | no answer in 30 s | not read |
| macos/run-46242949467/m157-fixes-cpu1.jsonl.gz | inactive | 4 | 27588 | 1185 | the click |
| macos/run-46242949467/m157-fixes-cpu2.jsonl.gz | inactive | 1 | no answer in 30 s | no answer in 30 s | not read |
| macos/run-46242949467/m157-fixes-cpu2.jsonl.gz | inactive | 2 | no answer in 30 s | no answer in 30 s | not read |
| macos/run-46242949467/m157-fixes-cpu2.jsonl.gz | inactive | 3 | 6609 | 4892 | no click |
| macos/run-46242949467/m158-churn-cpu1.jsonl.gz | inactive | 1 | no answer in 30 s | no answer in 30 s | not read |
| macos/run-46242949467/m158n-churn-cpu1.jsonl.gz | inactive | 1 | 4950 | 14743 | the click |
| macos/run-46242949467/m158n-churn-cpu1.jsonl.gz | inactive | 2 | no answer in 30 s | no answer in 30 s | not read |
| macos/run-46242949467/m158n-churn-cpu2.jsonl.gz | inactive | 5 | 3760 | 11089 | the click |
| macos/run-46276440406-ab1/ab1-v157.jsonl.gz | inactive | 1 | no answer in 30 s | no answer in 30 s | not read |
| macos/run-46276440406-ab1/ab2-v157.jsonl.gz | inactive | 3 | 6883 | 6455 | the click |
| macos/run-46276440406-ab1/ab2-v157.jsonl.gz | inactive | 4 | 5469 | 1173 | not read |
| macos/run-46276440406-ab1/ab3-v157.jsonl.gz | inactive | 6 | no answer in 30 s | no answer in 30 s | not read |
| macos/run-46276440406-ab1/abfix-v157.jsonl.gz | inactive | 1 | no answer in 30 s | no answer in 30 s | not read |
| macos/run-46276440406-ab1/abfix-v157.jsonl.gz | inactive | 2 | no answer in 30 s | not sent | not read |
| macos/run-46276440406-ab2/ab1-v158.jsonl.gz | inactive | 26 | 11471 | 1348 | the click |
| macos/run-46276440406-ab3/ab1-v157.jsonl.gz | inactive | 5 | 5139 | 727 | the click |
| macos/run-46276440406-ab3/ab1-v157.jsonl.gz | inactive | 15 | 3616 | 1603 | the click |

2412 presses to tabs other than the one in front; of those above: 1 answered late, no click, 1 answered late, not read, 7 answered late, the click, 10 no answer, not read
