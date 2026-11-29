# m158n-churn-cpu2 (Google Chrome for Testing 158.0.8127.88, setup product): 146 rows, ended ok=None

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 5 | 0 | 2.1 | 3.9 | 3.9 | 3.9 | 0 | 0 |
| active | dom-query | 5 | 0 | 1.9 | 2.3 | 2.3 | 2.3 | 0 | 0 |
| active | locator-query | 5 | 0 | 2.1 | 2.8 | 2.8 | 2.8 | 0 | 0 |
| active | locator-attr | 5 | 0 | 1.2 | 1.7 | 1.7 | 1.7 | 0 | 0 |
| active | click-move | 5 | 0 | 1.5 | 3.9 | 3.9 | 3.9 | 0 | 0 |
| active | click-press | 5 | 0 | 1.7 | 7.9 | 7.9 | 7.9 | 0 | 0 |
| active | click-release | 5 | 0 | 1.5 | 2.9 | 2.9 | 2.9 | 0 | 0 |
| active | click-verify | 5 | 0 | 2.2 | 3.5 | 3.5 | 3.5 | 0 | 0 |
| inactive | evaluate | 5 | 0 | 771.6 | 1432.6 | 1432.6 | 1432.6 | 3 | 2 |
| inactive | dom-query | 5 | 0 | 526.9 | 2092.3 | 2092.3 | 2092.3 | 3 | 2 |
| inactive | locator-query | 5 | 0 | 524.0 | 2410.5 | 2410.5 | 2410.5 | 4 | 2 |
| inactive | locator-attr | 5 | 0 | 424.6 | 1255.9 | 1255.9 | 1255.9 | 3 | 2 |
| inactive | click-move | 5 | 0 | 1247.3 | 4175.4 | 4175.4 | 4175.4 | 5 | 3 |
| inactive | click-press | 5 | 0 | 831.7 | 3760.4 | 3760.4 | 3760.4 | 4 | 2 |
| inactive | click-release | 5 | 0 | 938.8 | 11088.9 | 11088.9 | 11088.9 | 4 | 2 |
| inactive | click-verify | 5 | 0 | 1146.9 | 6354.2 | 6354.2 | 6354.2 | 4 | 3 |

## Churn (a new tab each time: created, attached, navigated, driven at once, closed)

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| churn | evaluate | 7 | 0 | 314.7 | 3330.3 | 16539.2 | 16539.2 | 5 | 2 |
| churn | dom-query | 7 | 0 | 107.1 | 1361.3 | 1576.7 | 1576.7 | 3 | 2 |
| churn | locator-query | 7 | 1 | 210.7 | 631.3 | 30003.0 | 30003.0 | 3 | 1 |
| churn | locator-attr | 6 | 0 | 208.4 | 418.7 | 945.1 | 945.1 | 2 | 0 |
| churn | click-move | 6 | 0 | 417.3 | 635.4 | 732.5 | 732.5 | 5 | 0 |
| churn | click-press | 6 | 0 | 105.0 | 934.1 | 940.7 | 940.7 | 3 | 0 |
| churn | click-release | 6 | 0 | 207.0 | 312.8 | 423.6 | 423.6 | 3 | 0 |
| churn | click-verify | 6 | 0 | 105.2 | 422.5 | 728.7 | 728.7 | 2 | 0 |

churn: 2 of 2 tabs opened and driven; create median 55 ms, max 79 ms; attach median 831 ms, max 6871 ms; navigate median 8 ms, max 35 ms; load median 25 ms, max 2366 ms; close median 7 ms, max 35 ms

clicks the page saw, per cell: active 5/5, inactive 5/5

window changes: none
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 121 | [2, 21, 37, 54, 71, 88] | 40 | 2004 |
| quiet-0 | inactive | visible | True | 4 | [208, 312, 1351, 2082] | 5 | 2082 |
| after-rounds | active | visible | True | 121 | [1, 15, 34, 49, 65, 82] | 40 | 2007 |
| after-rounds | inactive | visible | True | 4 | [625, 1573, 1890, 2517] | 4 | 2517 |
visibility log active: [[11, 'visible']] lifecycle []
visibility log inactive: [[11, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T08:54:03.058Z inactive evaluate 1433 ms ok=True round 1 gap 0 
2026-11-29T08:54:05.150Z inactive dom-query 2092 ms ok=True round 1 gap 0 
2026-11-29T08:54:06.509Z inactive locator-query 1359 ms ok=True round 1 gap 0 
2026-11-29T08:54:07.655Z inactive locator-attr 1145 ms ok=True round 1 gap 0 
2026-11-29T08:54:11.831Z inactive click-move 4175 ms ok=True round 1 gap 0 
2026-11-29T08:54:13.497Z inactive click-press 1666 ms ok=True round 1 gap 0 
2026-11-29T08:54:14.230Z inactive click-release 733 ms ok=True round 1 gap 0 
2026-11-29T08:54:17.163Z inactive click-verify 2933 ms ok=True round 1 gap 0 
2026-11-29T08:54:18.627Z inactive evaluate 1397 ms ok=True round 2 gap 50 
2026-11-29T08:54:19.154Z inactive dom-query 527 ms ok=True round 2 gap 50 
2026-11-29T08:54:21.565Z inactive locator-query 2411 ms ok=True round 2 gap 50 
2026-11-29T08:54:22.826Z inactive locator-attr 1256 ms ok=True round 2 gap 50 
2026-11-29T08:54:24.073Z inactive click-move 1247 ms ok=True round 2 gap 50 
2026-11-29T08:54:24.905Z inactive click-press 832 ms ok=True round 2 gap 50 
2026-11-29T08:54:25.323Z inactive click-verify 313 ms ok=True round 2 gap 50 
2026-11-29T08:54:26.371Z inactive locator-query 524 ms ok=True round 3 gap 250 
2026-11-29T08:54:27.322Z inactive click-move 740 ms ok=True round 3 gap 250 
2026-11-29T08:54:28.057Z inactive click-press 734 ms ok=True round 3 gap 250 
2026-11-29T08:54:29.203Z inactive click-release 1146 ms ok=True round 3 gap 250 
2026-11-29T08:54:31.195Z inactive evaluate 772 ms ok=True round 4 gap 1000 
2026-11-29T08:54:32.554Z inactive dom-query 1359 ms ok=True round 4 gap 1000 
2026-11-29T08:54:32.867Z inactive locator-query 313 ms ok=True round 4 gap 1000 
2026-11-29T08:54:33.601Z inactive click-move 629 ms ok=True round 4 gap 1000 
2026-11-29T08:54:34.753Z inactive click-release 939 ms ok=True round 4 gap 1000 
2026-11-29T08:54:35.900Z inactive click-verify 1147 ms ok=True round 4 gap 1000 
2026-11-29T08:54:39.675Z inactive locator-attr 425 ms ok=True round 5 gap 3000 
2026-11-29T08:54:41.571Z inactive click-move 1896 ms ok=True round 5 gap 3000 
2026-11-29T08:54:45.332Z inactive click-press 3760 ms ok=True round 5 gap 3000 
2026-11-29T08:54:56.421Z inactive click-release 11089 ms ok=True round 5 gap 3000 
2026-11-29T08:55:02.775Z inactive click-verify 6354 ms ok=True round 5 gap 3000 
