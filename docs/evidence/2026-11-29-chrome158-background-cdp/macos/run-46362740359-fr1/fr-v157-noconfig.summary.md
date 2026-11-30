# fr-v157-noconfig (Google Chrome for Testing 157.0.8103.78, setup product): 529 rows, ended ok=None

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 17 | 0 | 220.1 | 319.5 | 415.8 | 415.8 | 7 | 0 |
| active | dom-query | 17 | 0 | 228.3 | 407.9 | 487.9 | 487.9 | 7 | 0 |
| active | locator-query | 17 | 0 | 310.9 | 451.4 | 512.7 | 512.7 | 10 | 0 |
| active | locator-attr | 17 | 0 | 221.9 | 328.4 | 499.5 | 499.5 | 8 | 0 |
| active | click-move | 17 | 0 | 212.3 | 279.7 | 319.8 | 319.8 | 5 | 0 |
| active | click-press | 16 | 0 | 218.8 | 327.4 | 1170.1 | 1170.1 | 6 | 1 |
| active | click-release | 16 | 0 | 228.3 | 492.7 | 5111.5 | 5111.5 | 6 | 1 |
| active | click-verify | 16 | 0 | 212.0 | 314.8 | 327.9 | 327.9 | 5 | 0 |
| inactive | evaluate | 16 | 0 | 366.3 | 485.4 | 515.9 | 515.9 | 14 | 0 |
| inactive | dom-query | 16 | 0 | 439.6 | 709.4 | 719.0 | 719.0 | 15 | 0 |
| inactive | locator-query | 16 | 0 | 418.2 | 634.0 | 721.9 | 721.9 | 15 | 0 |
| inactive | locator-attr | 16 | 0 | 324.9 | 558.8 | 569.8 | 569.8 | 11 | 0 |
| inactive | click-move | 16 | 0 | 470.6 | 667.6 | 780.8 | 780.8 | 16 | 0 |
| inactive | click-press | 16 | 0 | 333.3 | 537.1 | 725.2 | 725.2 | 16 | 0 |
| inactive | click-release | 16 | 0 | 448.1 | 612.0 | 629.8 | 629.8 | 14 | 0 |
| inactive | click-verify | 16 | 0 | 312.4 | 427.0 | 451.3 | 451.3 | 13 | 0 |
| hang | evaluate | 16 | 0 | 398.1 | 428.4 | 610.9 | 610.9 | 15 | 0 |
| hang | dom-query | 16 | 0 | 318.0 | 436.8 | 444.2 | 444.2 | 13 | 0 |
| hang | locator-query | 16 | 0 | 411.5 | 644.1 | 763.4 | 763.4 | 13 | 0 |
| hang | locator-attr | 16 | 0 | 402.6 | 650.7 | 800.5 | 800.5 | 15 | 0 |
| hang | click-move | 16 | 0 | 533.8 | 678.9 | 854.9 | 854.9 | 16 | 0 |
| hang | click-press | 16 | 0 | 491.2 | 708.1 | 724.2 | 724.2 | 15 | 0 |
| hang | click-release | 16 | 0 | 430.3 | 645.8 | 684.7 | 684.7 | 15 | 0 |
| hang | click-verify | 16 | 0 | 375.9 | 613.0 | 615.9 | 615.9 | 14 | 0 |
| other | evaluate | 16 | 0 | 406.8 | 629.3 | 1432.6 | 1432.6 | 14 | 1 |
| other | dom-query | 16 | 0 | 389.1 | 530.1 | 845.6 | 845.6 | 15 | 0 |
| other | locator-query | 16 | 0 | 406.8 | 735.2 | 933.2 | 933.2 | 14 | 0 |
| other | locator-attr | 16 | 0 | 396.4 | 524.9 | 534.2 | 534.2 | 16 | 0 |
| other | click-move | 16 | 0 | 531.5 | 750.1 | 912.1 | 912.1 | 16 | 0 |
| other | click-press | 16 | 0 | 360.2 | 643.1 | 966.0 | 966.0 | 12 | 0 |
| other | click-release | 16 | 0 | 430.1 | 668.7 | 846.9 | 846.9 | 15 | 0 |
| other | click-verify | 16 | 0 | 407.7 | 505.9 | 676.3 | 676.3 | 16 | 0 |

clicks the page saw, per cell: active 16/16, inactive 16/16, hang 16/16, other 16/16

window changes: none
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x1; renderer nice -10 pri 4 threads [] x6; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 91 | [13, 47, 55, 63, 77, 91] | 40 | 2015 |
| quiet-0 | hang | visible | True | 28 | [104, 105, 210, 315, 316, 419] | 18 | 2040 |
| quiet-0 | inactive | visible | True | 28 | [104, 105, 210, 315, 315, 419] | 18 | 2040 |
| quiet-0 | other | visible | True | 30 | [104, 105, 210, 315, 316, 419] | 17 | 2041 |

## Samples at or over 250 ms

2026-11-30T07:32:11.685Z active evaluate 304 ms ok=True round 1 gap 0 
2026-11-30T07:32:12.427Z active locator-attr 307 ms ok=True round 1 gap 0 
2026-11-30T07:32:12.699Z active click-move 272 ms ok=True round 1 gap 0 
2026-11-30T07:32:13.013Z active click-press 313 ms ok=True round 1 gap 0 
2026-11-30T07:32:13.332Z active click-release 318 ms ok=True round 1 gap 0 
2026-11-30T07:32:13.639Z active click-verify 306 ms ok=True round 1 gap 0 
2026-11-30T07:32:13.999Z inactive evaluate 360 ms ok=True round 1 gap 0 
2026-11-30T07:32:14.439Z inactive dom-query 440 ms ok=True round 1 gap 0 
2026-11-30T07:32:14.970Z inactive locator-attr 314 ms ok=True round 1 gap 0 
2026-11-30T07:32:15.387Z inactive click-move 416 ms ok=True round 1 gap 0 
2026-11-30T07:32:16.112Z inactive click-press 725 ms ok=True round 1 gap 0 
2026-11-30T07:32:16.422Z inactive click-release 310 ms ok=True round 1 gap 0 
2026-11-30T07:32:16.742Z inactive click-verify 319 ms ok=True round 1 gap 0 
2026-11-30T07:32:17.166Z hang evaluate 424 ms ok=True round 1 gap 0 
2026-11-30T07:32:17.481Z hang dom-query 315 ms ok=True round 1 gap 0 
2026-11-30T07:32:17.796Z hang locator-query 314 ms ok=True round 1 gap 0 
2026-11-30T07:32:18.262Z hang locator-attr 466 ms ok=True round 1 gap 0 
2026-11-30T07:32:18.941Z hang click-move 679 ms ok=True round 1 gap 0 
2026-11-30T07:32:19.357Z hang click-press 415 ms ok=True round 1 gap 0 
2026-11-30T07:32:19.672Z hang click-release 315 ms ok=True round 1 gap 0 
2026-11-30T07:32:19.997Z hang click-verify 325 ms ok=True round 1 gap 0 
2026-11-30T07:32:20.412Z other evaluate 415 ms ok=True round 1 gap 0 
2026-11-30T07:32:20.829Z other dom-query 416 ms ok=True round 1 gap 0 
2026-11-30T07:32:21.457Z other locator-query 627 ms ok=True round 1 gap 0 
2026-11-30T07:32:21.880Z other locator-attr 422 ms ok=True round 1 gap 0 
2026-11-30T07:32:22.574Z other click-move 694 ms ok=True round 1 gap 0 
2026-11-30T07:32:22.936Z other click-press 361 ms ok=True round 1 gap 0 
2026-11-30T07:32:23.420Z other click-release 484 ms ok=True round 1 gap 0 
2026-11-30T07:32:23.728Z other click-verify 308 ms ok=True round 1 gap 0 
2026-11-30T07:32:25.800Z inactive evaluate 366 ms ok=True round 2 gap 50 
2026-11-30T07:32:26.149Z inactive dom-query 348 ms ok=True round 2 gap 50 
2026-11-30T07:32:26.468Z inactive locator-query 319 ms ok=True round 2 gap 50 
2026-11-30T07:32:27.003Z inactive click-move 319 ms ok=True round 2 gap 50 
2026-11-30T07:32:27.317Z inactive click-press 313 ms ok=True round 2 gap 50 
2026-11-30T07:32:27.844Z inactive click-release 527 ms ok=True round 2 gap 50 
2026-11-30T07:32:28.154Z inactive click-verify 310 ms ok=True round 2 gap 50 
2026-11-30T07:32:28.581Z hang evaluate 427 ms ok=True round 2 gap 50 
2026-11-30T07:32:28.893Z hang dom-query 312 ms ok=True round 2 gap 50 
2026-11-30T07:32:29.657Z hang locator-query 763 ms ok=True round 2 gap 50 
2026-11-30T07:32:30.060Z hang locator-attr 403 ms ok=True round 2 gap 50 
2026-11-30T07:32:30.482Z hang click-move 422 ms ok=True round 2 gap 50 
2026-11-30T07:32:30.974Z hang click-press 491 ms ok=True round 2 gap 50 
2026-11-30T07:32:31.399Z hang click-release 424 ms ok=True round 2 gap 50 
2026-11-30T07:32:33.034Z other evaluate 1433 ms ok=True round 2 gap 50 
2026-11-30T07:32:33.880Z other dom-query 846 ms ok=True round 2 gap 50 
2026-11-30T07:32:34.295Z other locator-query 414 ms ok=True round 2 gap 50 
2026-11-30T07:32:34.616Z other locator-attr 321 ms ok=True round 2 gap 50 
2026-11-30T07:32:35.362Z other click-move 746 ms ok=True round 2 gap 50 
2026-11-30T07:32:35.692Z other click-press 329 ms ok=True round 2 gap 50 
2026-11-30T07:32:36.360Z other click-release 669 ms ok=True round 2 gap 50 
2026-11-30T07:32:36.717Z other click-verify 356 ms ok=True round 2 gap 50 
2026-11-30T07:32:37.386Z active evaluate 416 ms ok=True round 3 gap 250 
2026-11-30T07:32:38.281Z active click-move 269 ms ok=True round 3 gap 250 
2026-11-30T07:32:39.799Z inactive locator-query 576 ms ok=True round 3 gap 250 
2026-11-30T07:32:40.423Z inactive click-move 418 ms ok=True round 3 gap 250 
2026-11-30T07:32:40.950Z inactive click-press 527 ms ok=True round 3 gap 250 
2026-11-30T07:32:41.467Z inactive click-verify 308 ms ok=True round 3 gap 250 
2026-11-30T07:32:41.792Z hang evaluate 324 ms ok=True round 3 gap 250 
2026-11-30T07:32:42.316Z hang locator-query 314 ms ok=True round 3 gap 250 
2026-11-30T07:32:43.117Z hang locator-attr 800 ms ok=True round 3 gap 250 
2026-11-30T07:32:43.539Z hang click-move 422 ms ok=True round 3 gap 250 
2026-11-30T07:32:44.065Z hang click-press 526 ms ok=True round 3 gap 250 
2026-11-30T07:32:44.596Z hang click-release 531 ms ok=True round 3 gap 250 
2026-11-30T07:32:44.916Z hang click-verify 319 ms ok=True round 3 gap 250 
2026-11-30T07:32:45.320Z other evaluate 404 ms ok=True round 3 gap 250 
2026-11-30T07:32:45.727Z other dom-query 407 ms ok=True round 3 gap 250 
2026-11-30T07:32:46.135Z other locator-query 407 ms ok=True round 3 gap 250 
2026-11-30T07:32:46.649Z other locator-attr 514 ms ok=True round 3 gap 250 
2026-11-30T07:32:47.562Z other click-move 912 ms ok=True round 3 gap 250 
2026-11-30T07:32:48.528Z other click-press 966 ms ok=True round 3 gap 250 
2026-11-30T07:32:49.375Z other click-release 847 ms ok=True round 3 gap 250 
2026-11-30T07:32:50.052Z other click-verify 676 ms ok=True round 3 gap 250 
2026-11-30T07:32:51.319Z active evaluate 265 ms ok=True round 4 gap 1000 
2026-11-30T07:32:53.266Z inactive evaluate 485 ms ok=True round 4 gap 1000 
2026-11-30T07:32:53.787Z inactive dom-query 521 ms ok=True round 4 gap 1000 
2026-11-30T07:32:54.421Z inactive locator-query 634 ms ok=True round 4 gap 1000 
2026-11-30T07:32:54.981Z inactive locator-attr 559 ms ok=True round 4 gap 1000 
2026-11-30T07:32:55.533Z inactive click-move 552 ms ok=True round 4 gap 1000 
2026-11-30T07:32:56.065Z inactive click-press 532 ms ok=True round 4 gap 1000 
2026-11-30T07:32:56.583Z inactive click-release 518 ms ok=True round 4 gap 1000 
2026-11-30T07:32:57.011Z inactive click-verify 427 ms ok=True round 4 gap 1000 
2026-11-30T07:32:57.622Z hang evaluate 611 ms ok=True round 4 gap 1000 
2026-11-30T07:32:58.042Z hang dom-query 420 ms ok=True round 4 gap 1000 
2026-11-30T07:32:58.651Z hang locator-query 608 ms ok=True round 4 gap 1000 
2026-11-30T07:32:59.079Z hang locator-attr 428 ms ok=True round 4 gap 1000 
2026-11-30T07:32:59.580Z hang click-move 501 ms ok=True round 4 gap 1000 
2026-11-30T07:33:00.034Z hang click-press 454 ms ok=True round 4 gap 1000 
2026-11-30T07:33:00.431Z hang click-release 397 ms ok=True round 4 gap 1000 
2026-11-30T07:33:01.045Z hang click-verify 613 ms ok=True round 4 gap 1000 
2026-11-30T07:33:01.469Z other evaluate 424 ms ok=True round 4 gap 1000 
2026-11-30T07:33:01.857Z other dom-query 387 ms ok=True round 4 gap 1000 
2026-11-30T07:33:02.592Z other locator-query 735 ms ok=True round 4 gap 1000 
2026-11-30T07:33:03.118Z other locator-attr 525 ms ok=True round 4 gap 1000 
2026-11-30T07:33:03.708Z other click-move 590 ms ok=True round 4 gap 1000 
2026-11-30T07:33:04.135Z other click-press 427 ms ok=True round 4 gap 1000 
2026-11-30T07:33:04.593Z other click-release 457 ms ok=True round 4 gap 1000 
2026-11-30T07:33:04.934Z other click-verify 341 ms ok=True round 4 gap 1000 
2026-11-30T07:33:08.683Z active locator-query 331 ms ok=True round 5 gap 3000 
2026-11-30T07:33:14.418Z active click-release 5112 ms ok=True round 5 gap 3000 
2026-11-30T07:33:15.038Z inactive evaluate 406 ms ok=True round 5 gap 3000 
2026-11-30T07:33:15.757Z inactive dom-query 719 ms ok=True round 5 gap 3000 
2026-11-30T07:33:16.070Z inactive locator-query 313 ms ok=True round 5 gap 3000 
2026-11-30T07:33:16.389Z inactive locator-attr 318 ms ok=True round 5 gap 3000 
2026-11-30T07:33:16.917Z inactive click-move 528 ms ok=True round 5 gap 3000 
2026-11-30T07:33:17.336Z inactive click-press 419 ms ok=True round 5 gap 3000 
2026-11-30T07:33:17.784Z inactive click-release 448 ms ok=True round 5 gap 3000 
2026-11-30T07:33:18.109Z inactive click-verify 325 ms ok=True round 5 gap 3000 
2026-11-30T07:33:18.420Z hang evaluate 311 ms ok=True round 5 gap 3000 
2026-11-30T07:33:18.738Z hang dom-query 318 ms ok=True round 5 gap 3000 
2026-11-30T07:33:19.183Z hang locator-query 439 ms ok=True round 5 gap 3000 
2026-11-30T07:33:19.933Z hang click-move 534 ms ok=True round 5 gap 3000 
2026-11-30T07:33:20.657Z hang click-press 724 ms ok=True round 5 gap 3000 
2026-11-30T07:33:21.081Z hang click-release 423 ms ok=True round 5 gap 3000 
2026-11-30T07:33:21.457Z hang click-verify 376 ms ok=True round 5 gap 3000 
2026-11-30T07:33:21.772Z other evaluate 314 ms ok=True round 5 gap 3000 
2026-11-30T07:33:22.095Z other dom-query 322 ms ok=True round 5 gap 3000 
2026-11-30T07:33:22.460Z other locator-query 364 ms ok=True round 5 gap 3000 
2026-11-30T07:33:22.878Z other locator-attr 418 ms ok=True round 5 gap 3000 
2026-11-30T07:33:23.375Z other click-move 496 ms ok=True round 5 gap 3000 
2026-11-30T07:33:23.799Z other click-press 424 ms ok=True round 5 gap 3000 
2026-11-30T07:33:24.212Z other click-release 412 ms ok=True round 5 gap 3000 
2026-11-30T07:33:24.699Z other click-verify 487 ms ok=True round 5 gap 3000 
2026-11-30T07:33:25.174Z active dom-query 256 ms ok=True round 6 gap 0 
2026-11-30T07:33:25.536Z active locator-query 361 ms ok=True round 6 gap 0 
2026-11-30T07:33:26.255Z active click-press 298 ms ok=True round 6 gap 0 
2026-11-30T07:33:27.088Z inactive evaluate 453 ms ok=True round 6 gap 0 
2026-11-30T07:33:27.415Z inactive dom-query 327 ms ok=True round 6 gap 0 
2026-11-30T07:33:27.834Z inactive locator-query 418 ms ok=True round 6 gap 0 
2026-11-30T07:33:28.460Z inactive click-move 418 ms ok=True round 6 gap 0 
2026-11-30T07:33:28.771Z inactive click-press 311 ms ok=True round 6 gap 0 
2026-11-30T07:33:29.291Z inactive click-verify 310 ms ok=True round 6 gap 0 
2026-11-30T07:33:29.614Z hang evaluate 323 ms ok=True round 6 gap 0 
2026-11-30T07:33:29.940Z hang dom-query 325 ms ok=True round 6 gap 0 
2026-11-30T07:33:30.285Z hang locator-query 345 ms ok=True round 6 gap 0 
2026-11-30T07:33:30.600Z hang locator-attr 313 ms ok=True round 6 gap 0 
2026-11-30T07:33:31.122Z hang click-move 521 ms ok=True round 6 gap 0 
2026-11-30T07:33:31.630Z hang click-press 508 ms ok=True round 6 gap 0 
2026-11-30T07:33:31.945Z hang click-release 315 ms ok=True round 6 gap 0 
2026-11-30T07:33:32.247Z hang click-verify 301 ms ok=True round 6 gap 0 
2026-11-30T07:33:32.654Z other evaluate 407 ms ok=True round 6 gap 0 
2026-11-30T07:33:32.944Z other dom-query 290 ms ok=True round 6 gap 0 
2026-11-30T07:33:33.371Z other locator-query 427 ms ok=True round 6 gap 0 
2026-11-30T07:33:33.768Z other locator-attr 396 ms ok=True round 6 gap 0 
2026-11-30T07:33:34.199Z other click-move 430 ms ok=True round 6 gap 0 
2026-11-30T07:33:34.522Z other click-press 323 ms ok=True round 6 gap 0 
2026-11-30T07:33:35.171Z other click-release 648 ms ok=True round 6 gap 0 
2026-11-30T07:33:35.545Z other click-verify 374 ms ok=True round 6 gap 0 
2026-11-30T07:33:36.069Z active dom-query 312 ms ok=True round 7 gap 50 
2026-11-30T07:33:36.584Z active locator-attr 329 ms ok=True round 7 gap 50 
2026-11-30T07:33:37.449Z active click-release 441 ms ok=True round 7 gap 50 
2026-11-30T07:33:37.989Z inactive evaluate 327 ms ok=True round 7 gap 50 
2026-11-30T07:33:38.415Z inactive dom-query 426 ms ok=True round 7 gap 50 
2026-11-30T07:33:38.756Z inactive locator-query 341 ms ok=True round 7 gap 50 
2026-11-30T07:33:39.165Z inactive locator-attr 408 ms ok=True round 7 gap 50 
2026-11-30T07:33:39.766Z inactive click-move 601 ms ok=True round 7 gap 50 
2026-11-30T07:33:40.077Z inactive click-press 310 ms ok=True round 7 gap 50 
2026-11-30T07:33:40.390Z inactive click-release 313 ms ok=True round 7 gap 50 
2026-11-30T07:33:40.922Z hang evaluate 323 ms ok=True round 7 gap 50 
2026-11-30T07:33:41.233Z hang dom-query 310 ms ok=True round 7 gap 50 
2026-11-30T07:33:41.533Z hang locator-query 300 ms ok=True round 7 gap 50 
2026-11-30T07:33:41.843Z hang locator-attr 310 ms ok=True round 7 gap 50 
2026-11-30T07:33:42.472Z hang click-move 629 ms ok=True round 7 gap 50 
2026-11-30T07:33:42.904Z hang click-press 431 ms ok=True round 7 gap 50 
2026-11-30T07:33:43.394Z hang click-release 490 ms ok=True round 7 gap 50 
2026-11-30T07:33:43.722Z hang click-verify 327 ms ok=True round 7 gap 50 
2026-11-30T07:33:44.044Z other evaluate 322 ms ok=True round 7 gap 50 
2026-11-30T07:33:44.557Z other dom-query 513 ms ok=True round 7 gap 50 
2026-11-30T07:33:44.872Z other locator-query 315 ms ok=True round 7 gap 50 
2026-11-30T07:33:45.237Z other locator-attr 364 ms ok=True round 7 gap 50 
2026-11-30T07:33:45.760Z other click-move 522 ms ok=True round 7 gap 50 
2026-11-30T07:33:46.155Z other click-press 395 ms ok=True round 7 gap 50 
2026-11-30T07:33:46.593Z other click-release 438 ms ok=True round 7 gap 50 
2026-11-30T07:33:46.896Z other click-verify 300 ms ok=True round 7 gap 50 
2026-11-30T07:33:47.439Z active evaluate 289 ms ok=True round 8 gap 250 
2026-11-30T07:33:47.855Z active dom-query 408 ms ok=True round 8 gap 250 
2026-11-30T07:33:48.307Z active locator-query 451 ms ok=True round 8 gap 250 
2026-11-30T07:33:48.830Z active click-move 320 ms ok=True round 8 gap 250 
2026-11-30T07:33:49.090Z active click-press 260 ms ok=True round 8 gap 250 
2026-11-30T07:33:49.357Z active click-release 267 ms ok=True round 8 gap 250 
2026-11-30T07:33:50.074Z inactive evaluate 516 ms ok=True round 8 gap 250 
2026-11-30T07:33:50.467Z inactive dom-query 392 ms ok=True round 8 gap 250 
2026-11-30T07:33:50.783Z inactive locator-query 316 ms ok=True round 8 gap 250 
2026-11-30T07:33:51.159Z inactive locator-attr 376 ms ok=True round 8 gap 250 
2026-11-30T07:33:51.940Z inactive click-move 781 ms ok=True round 8 gap 250 
2026-11-30T07:33:52.252Z inactive click-press 311 ms ok=True round 8 gap 250 
2026-11-30T07:33:52.667Z inactive click-release 415 ms ok=True round 8 gap 250 
2026-11-30T07:33:53.189Z hang evaluate 312 ms ok=True round 8 gap 250 
2026-11-30T07:33:53.502Z hang dom-query 313 ms ok=True round 8 gap 250 
2026-11-30T07:33:54.146Z hang locator-query 644 ms ok=True round 8 gap 250 
2026-11-30T07:33:54.797Z hang locator-attr 651 ms ok=True round 8 gap 250 
2026-11-30T07:33:55.463Z hang click-move 666 ms ok=True round 8 gap 250 
2026-11-30T07:33:55.992Z hang click-press 528 ms ok=True round 8 gap 250 
2026-11-30T07:33:56.468Z hang click-release 476 ms ok=True round 8 gap 250 
2026-11-30T07:33:57.067Z hang click-verify 599 ms ok=True round 8 gap 250 
2026-11-30T07:33:57.700Z other evaluate 629 ms ok=True round 8 gap 250 
2026-11-30T07:33:58.058Z other dom-query 358 ms ok=True round 8 gap 250 
2026-11-30T07:33:58.360Z other locator-query 301 ms ok=True round 8 gap 250 
2026-11-30T07:33:58.673Z other locator-attr 313 ms ok=True round 8 gap 250 
2026-11-30T07:33:59.104Z other click-move 431 ms ok=True round 8 gap 250 
2026-11-30T07:33:59.485Z other click-press 380 ms ok=True round 8 gap 250 
2026-11-30T07:34:00.032Z other click-release 547 ms ok=True round 8 gap 250 
2026-11-30T07:34:00.348Z other click-verify 315 ms ok=True round 8 gap 250 
2026-11-30T07:34:02.299Z active locator-query 513 ms ok=True round 9 gap 1000 
2026-11-30T07:34:02.599Z active locator-attr 299 ms ok=True round 9 gap 1000 
2026-11-30T07:34:03.510Z active click-release 493 ms ok=True round 9 gap 1000 
2026-11-30T07:34:03.825Z active click-verify 315 ms ok=True round 9 gap 1000 
2026-11-30T07:34:04.139Z inactive evaluate 313 ms ok=True round 9 gap 1000 
2026-11-30T07:34:04.566Z inactive dom-query 427 ms ok=True round 9 gap 1000 
2026-11-30T07:34:04.981Z inactive locator-query 414 ms ok=True round 9 gap 1000 
2026-11-30T07:34:05.713Z inactive click-move 524 ms ok=True round 9 gap 1000 
2026-11-30T07:34:06.023Z inactive click-press 309 ms ok=True round 9 gap 1000 
2026-11-30T07:34:06.530Z inactive click-release 507 ms ok=True round 9 gap 1000 
2026-11-30T07:34:06.982Z inactive click-verify 451 ms ok=True round 9 gap 1000 
2026-11-30T07:34:07.892Z hang locator-attr 384 ms ok=True round 9 gap 1000 
2026-11-30T07:34:08.537Z hang click-move 645 ms ok=True round 9 gap 1000 
2026-11-30T07:34:09.150Z hang click-press 613 ms ok=True round 9 gap 1000 
2026-11-30T07:34:09.581Z hang click-release 430 ms ok=True round 9 gap 1000 
2026-11-30T07:34:10.032Z hang click-verify 451 ms ok=True round 9 gap 1000 
2026-11-30T07:34:10.645Z other dom-query 389 ms ok=True round 9 gap 1000 
2026-11-30T07:34:11.578Z other locator-query 933 ms ok=True round 9 gap 1000 
2026-11-30T07:34:12.025Z other locator-attr 447 ms ok=True round 9 gap 1000 
2026-11-30T07:34:12.520Z other click-move 495 ms ok=True round 9 gap 1000 
2026-11-30T07:34:13.161Z other click-release 428 ms ok=True round 9 gap 1000 
2026-11-30T07:34:13.667Z other click-verify 506 ms ok=True round 9 gap 1000 
2026-11-30T07:34:17.169Z active dom-query 304 ms ok=True round 10 gap 3000 
2026-11-30T07:34:17.480Z active locator-query 311 ms ok=True round 10 gap 3000 
2026-11-30T07:34:17.980Z active locator-attr 499 ms ok=True round 10 gap 3000 
2026-11-30T07:34:18.515Z active click-press 327 ms ok=True round 10 gap 3000 
2026-11-30T07:34:19.376Z inactive evaluate 438 ms ok=True round 10 gap 3000 
2026-11-30T07:34:20.058Z inactive dom-query 682 ms ok=True round 10 gap 3000 
2026-11-30T07:34:20.673Z inactive locator-query 614 ms ok=True round 10 gap 3000 
2026-11-30T07:34:21.121Z inactive locator-attr 448 ms ok=True round 10 gap 3000 
2026-11-30T07:34:21.559Z inactive click-move 438 ms ok=True round 10 gap 3000 
2026-11-30T07:34:21.880Z inactive click-press 321 ms ok=True round 10 gap 3000 
2026-11-30T07:34:22.244Z inactive click-release 363 ms ok=True round 10 gap 3000 
2026-11-30T07:34:22.540Z inactive click-verify 295 ms ok=True round 10 gap 3000 
2026-11-30T07:34:22.938Z hang evaluate 398 ms ok=True round 10 gap 3000 
2026-11-30T07:34:23.665Z hang locator-query 514 ms ok=True round 10 gap 3000 
2026-11-30T07:34:23.990Z hang locator-attr 325 ms ok=True round 10 gap 3000 
2026-11-30T07:34:24.541Z hang click-move 550 ms ok=True round 10 gap 3000 
2026-11-30T07:34:25.011Z hang click-press 469 ms ok=True round 10 gap 3000 
2026-11-30T07:34:25.697Z hang click-release 685 ms ok=True round 10 gap 3000 
2026-11-30T07:34:26.073Z hang click-verify 376 ms ok=True round 10 gap 3000 
2026-11-30T07:34:26.496Z other evaluate 423 ms ok=True round 10 gap 3000 
2026-11-30T07:34:26.826Z other dom-query 330 ms ok=True round 10 gap 3000 
2026-11-30T07:34:27.376Z other locator-query 550 ms ok=True round 10 gap 3000 
2026-11-30T07:34:27.692Z other locator-attr 315 ms ok=True round 10 gap 3000 
2026-11-30T07:34:28.151Z other click-move 459 ms ok=True round 10 gap 3000 
2026-11-30T07:34:28.775Z other click-release 416 ms ok=True round 10 gap 3000 
2026-11-30T07:34:29.086Z other click-verify 310 ms ok=True round 10 gap 3000 
2026-11-30T07:34:30.053Z active locator-attr 317 ms ok=True round 11 gap 0 
2026-11-30T07:34:30.365Z active click-move 312 ms ok=True round 11 gap 0 
2026-11-30T07:34:31.369Z inactive evaluate 483 ms ok=True round 11 gap 0 
2026-11-30T07:34:31.975Z inactive dom-query 606 ms ok=True round 11 gap 0 
2026-11-30T07:34:32.500Z inactive locator-query 525 ms ok=True round 11 gap 0 
2026-11-30T07:34:33.054Z inactive locator-attr 553 ms ok=True round 11 gap 0 
2026-11-30T07:34:33.488Z inactive click-move 434 ms ok=True round 11 gap 0 
2026-11-30T07:34:33.822Z inactive click-press 333 ms ok=True round 11 gap 0 
2026-11-30T07:34:34.452Z inactive click-release 630 ms ok=True round 11 gap 0 
2026-11-30T07:34:34.779Z inactive click-verify 327 ms ok=True round 11 gap 0 
2026-11-30T07:34:35.188Z hang evaluate 409 ms ok=True round 11 gap 0 
2026-11-30T07:34:35.532Z hang dom-query 343 ms ok=True round 11 gap 0 
2026-11-30T07:34:35.944Z hang locator-query 412 ms ok=True round 11 gap 0 
2026-11-30T07:34:36.373Z hang locator-attr 429 ms ok=True round 11 gap 0 
2026-11-30T07:34:36.896Z hang click-move 523 ms ok=True round 11 gap 0 
2026-11-30T07:34:37.469Z hang click-press 573 ms ok=True round 11 gap 0 
2026-11-30T07:34:37.793Z hang click-release 323 ms ok=True round 11 gap 0 
2026-11-30T07:34:38.254Z hang click-verify 461 ms ok=True round 11 gap 0 
2026-11-30T07:34:38.758Z other evaluate 504 ms ok=True round 11 gap 0 
2026-11-30T07:34:39.206Z other dom-query 448 ms ok=True round 11 gap 0 
2026-11-30T07:34:39.662Z other locator-query 455 ms ok=True round 11 gap 0 
2026-11-30T07:34:40.198Z other locator-attr 534 ms ok=True round 11 gap 0 
2026-11-30T07:34:40.627Z other click-move 428 ms ok=True round 11 gap 0 
2026-11-30T07:34:40.930Z other click-press 302 ms ok=True round 11 gap 0 
2026-11-30T07:34:41.217Z other click-release 287 ms ok=True round 11 gap 0 
2026-11-30T07:34:41.521Z other click-verify 304 ms ok=True round 11 gap 0 
2026-11-30T07:34:42.212Z active dom-query 472 ms ok=True round 12 gap 50 
2026-11-30T07:34:42.665Z active locator-query 452 ms ok=True round 12 gap 50 
2026-11-30T07:34:42.992Z active locator-attr 327 ms ok=True round 12 gap 50 
2026-11-30T07:34:43.693Z active click-verify 299 ms ok=True round 12 gap 50 
2026-11-30T07:34:44.039Z inactive evaluate 346 ms ok=True round 12 gap 50 
2026-11-30T07:34:44.433Z inactive dom-query 394 ms ok=True round 12 gap 50 
2026-11-30T07:34:45.156Z inactive locator-query 722 ms ok=True round 12 gap 50 
2026-11-30T07:34:45.726Z inactive locator-attr 570 ms ok=True round 12 gap 50 
2026-11-30T07:34:46.134Z inactive click-move 407 ms ok=True round 12 gap 50 
2026-11-30T07:34:46.618Z inactive click-press 484 ms ok=True round 12 gap 50 
2026-11-30T07:34:47.031Z inactive click-release 413 ms ok=True round 12 gap 50 
2026-11-30T07:34:47.667Z hang evaluate 425 ms ok=True round 12 gap 50 
2026-11-30T07:34:47.996Z hang dom-query 329 ms ok=True round 12 gap 50 
2026-11-30T07:34:48.581Z hang locator-query 585 ms ok=True round 12 gap 50 
2026-11-30T07:34:48.943Z hang locator-attr 361 ms ok=True round 12 gap 50 
2026-11-30T07:34:49.798Z hang click-move 855 ms ok=True round 12 gap 50 
2026-11-30T07:34:50.506Z hang click-press 708 ms ok=True round 12 gap 50 
2026-11-30T07:34:51.235Z hang click-verify 482 ms ok=True round 12 gap 50 
2026-11-30T07:34:51.651Z other evaluate 416 ms ok=True round 12 gap 50 
2026-11-30T07:34:52.398Z other locator-attr 330 ms ok=True round 12 gap 50 
2026-11-30T07:34:52.827Z other click-move 428 ms ok=True round 12 gap 50 
2026-11-30T07:34:53.164Z other click-press 337 ms ok=True round 12 gap 50 
2026-11-30T07:34:53.590Z other click-release 426 ms ok=True round 12 gap 50 
2026-11-30T07:34:54.009Z other click-verify 419 ms ok=True round 12 gap 50 
2026-11-30T07:34:54.514Z active evaluate 253 ms ok=True round 13 gap 250 
2026-11-30T07:34:55.003Z active dom-query 488 ms ok=True round 13 gap 250 
2026-11-30T07:34:55.429Z active locator-query 427 ms ok=True round 13 gap 250 
2026-11-30T07:34:55.751Z active locator-attr 321 ms ok=True round 13 gap 250 
2026-11-30T07:34:56.705Z active click-verify 311 ms ok=True round 13 gap 250 
2026-11-30T07:34:57.041Z inactive evaluate 336 ms ok=True round 13 gap 250 
2026-11-30T07:34:57.607Z inactive dom-query 566 ms ok=True round 13 gap 250 
2026-11-30T07:34:58.138Z inactive locator-query 530 ms ok=True round 13 gap 250 
2026-11-30T07:34:58.463Z inactive locator-attr 325 ms ok=True round 13 gap 250 
2026-11-30T07:34:58.934Z inactive click-move 471 ms ok=True round 13 gap 250 
2026-11-30T07:34:59.248Z inactive click-press 313 ms ok=True round 13 gap 250 
2026-11-30T07:34:59.727Z inactive click-release 479 ms ok=True round 13 gap 250 
2026-11-30T07:35:00.148Z inactive click-verify 421 ms ok=True round 13 gap 250 
2026-11-30T07:35:00.462Z hang evaluate 314 ms ok=True round 13 gap 250 
2026-11-30T07:35:00.907Z hang dom-query 444 ms ok=True round 13 gap 250 
2026-11-30T07:35:01.518Z hang locator-attr 383 ms ok=True round 13 gap 250 
2026-11-30T07:35:01.946Z hang click-move 428 ms ok=True round 13 gap 250 
2026-11-30T07:35:02.837Z hang click-release 646 ms ok=True round 13 gap 250 
2026-11-30T07:35:03.152Z hang click-verify 314 ms ok=True round 13 gap 250 
2026-11-30T07:35:03.462Z other evaluate 310 ms ok=True round 13 gap 250 
2026-11-30T07:35:03.992Z other dom-query 530 ms ok=True round 13 gap 250 
2026-11-30T07:35:04.309Z other locator-query 317 ms ok=True round 13 gap 250 
2026-11-30T07:35:04.623Z other locator-attr 314 ms ok=True round 13 gap 250 
2026-11-30T07:35:05.155Z other click-move 531 ms ok=True round 13 gap 250 
2026-11-30T07:35:05.786Z other click-release 421 ms ok=True round 13 gap 250 
2026-11-30T07:35:06.214Z other click-verify 428 ms ok=True round 13 gap 250 
2026-11-30T07:35:08.548Z active click-press 310 ms ok=True round 14 gap 1000 
2026-11-30T07:35:09.108Z active click-verify 328 ms ok=True round 14 gap 1000 
2026-11-30T07:35:09.430Z inactive evaluate 322 ms ok=True round 14 gap 1000 
2026-11-30T07:35:10.140Z inactive dom-query 709 ms ok=True round 14 gap 1000 
2026-11-30T07:35:10.456Z inactive locator-query 315 ms ok=True round 14 gap 1000 
2026-11-30T07:35:10.782Z inactive locator-attr 325 ms ok=True round 14 gap 1000 
2026-11-30T07:35:11.202Z inactive click-move 420 ms ok=True round 14 gap 1000 
2026-11-30T07:35:11.740Z inactive click-press 537 ms ok=True round 14 gap 1000 
2026-11-30T07:35:12.056Z inactive click-release 316 ms ok=True round 14 gap 1000 
2026-11-30T07:35:12.368Z inactive click-verify 312 ms ok=True round 14 gap 1000 
2026-11-30T07:35:12.797Z hang evaluate 428 ms ok=True round 14 gap 1000 
2026-11-30T07:35:13.122Z hang dom-query 324 ms ok=True round 14 gap 1000 
2026-11-30T07:35:13.700Z hang locator-query 577 ms ok=True round 14 gap 1000 
2026-11-30T07:35:14.173Z hang locator-attr 472 ms ok=True round 14 gap 1000 
2026-11-30T07:35:14.745Z hang click-move 572 ms ok=True round 14 gap 1000 
2026-11-30T07:35:15.194Z hang click-press 449 ms ok=True round 14 gap 1000 
2026-11-30T07:35:15.575Z hang click-release 381 ms ok=True round 14 gap 1000 
2026-11-30T07:35:16.307Z other dom-query 299 ms ok=True round 14 gap 1000 
2026-11-30T07:35:16.619Z other locator-query 312 ms ok=True round 14 gap 1000 
2026-11-30T07:35:16.936Z other locator-attr 317 ms ok=True round 14 gap 1000 
2026-11-30T07:35:17.588Z other click-move 652 ms ok=True round 14 gap 1000 
2026-11-30T07:35:18.257Z other click-release 428 ms ok=True round 14 gap 1000 
2026-11-30T07:35:18.665Z other click-verify 408 ms ok=True round 14 gap 1000 
2026-11-30T07:35:22.160Z active dom-query 326 ms ok=True round 15 gap 3000 
2026-11-30T07:35:22.487Z active locator-query 327 ms ok=True round 15 gap 3000 
2026-11-30T07:35:22.873Z active click-move 280 ms ok=True round 15 gap 3000 
2026-11-30T07:35:23.364Z active click-release 292 ms ok=True round 15 gap 3000 
2026-11-30T07:35:24.109Z inactive dom-query 325 ms ok=True round 15 gap 3000 
2026-11-30T07:35:24.628Z inactive locator-query 519 ms ok=True round 15 gap 3000 
2026-11-30T07:35:25.445Z inactive click-move 596 ms ok=True round 15 gap 3000 
2026-11-30T07:35:25.872Z inactive click-press 426 ms ok=True round 15 gap 3000 
2026-11-30T07:35:26.484Z inactive click-release 612 ms ok=True round 15 gap 3000 
2026-11-30T07:35:26.894Z inactive click-verify 410 ms ok=True round 15 gap 3000 
2026-11-30T07:35:27.312Z hang evaluate 418 ms ok=True round 15 gap 3000 
2026-11-30T07:35:27.626Z hang dom-query 313 ms ok=True round 15 gap 3000 
2026-11-30T07:35:27.937Z hang locator-query 311 ms ok=True round 15 gap 3000 
2026-11-30T07:35:28.251Z hang locator-attr 313 ms ok=True round 15 gap 3000 
2026-11-30T07:35:28.564Z hang click-move 313 ms ok=True round 15 gap 3000 
2026-11-30T07:35:28.875Z hang click-press 311 ms ok=True round 15 gap 3000 
2026-11-30T07:35:29.335Z hang click-release 459 ms ok=True round 15 gap 3000 
2026-11-30T07:35:29.857Z hang click-verify 522 ms ok=True round 15 gap 3000 
2026-11-30T07:35:30.180Z other evaluate 322 ms ok=True round 15 gap 3000 
2026-11-30T07:35:30.547Z other dom-query 366 ms ok=True round 15 gap 3000 
2026-11-30T07:35:31.082Z other locator-attr 313 ms ok=True round 15 gap 3000 
2026-11-30T07:35:31.832Z other click-move 750 ms ok=True round 15 gap 3000 
2026-11-30T07:35:32.193Z other click-press 360 ms ok=True round 15 gap 3000 
2026-11-30T07:35:32.856Z other click-verify 422 ms ok=True round 15 gap 3000 
2026-11-30T07:35:33.176Z active evaluate 319 ms ok=True round 16 gap 0 
2026-11-30T07:35:33.730Z active locator-query 326 ms ok=True round 16 gap 0 
2026-11-30T07:35:34.059Z active locator-attr 328 ms ok=True round 16 gap 0 
2026-11-30T07:35:35.451Z active click-press 1170 ms ok=True round 16 gap 0 
2026-11-30T07:35:36.134Z inactive evaluate 387 ms ok=True round 16 gap 0 
2026-11-30T07:35:36.656Z inactive dom-query 522 ms ok=True round 16 gap 0 
2026-11-30T07:35:37.073Z inactive locator-query 416 ms ok=True round 16 gap 0 
2026-11-30T07:35:37.391Z inactive locator-attr 317 ms ok=True round 16 gap 0 
2026-11-30T07:35:38.058Z inactive click-move 668 ms ok=True round 16 gap 0 
2026-11-30T07:35:38.371Z inactive click-press 312 ms ok=True round 16 gap 0 
2026-11-30T07:35:38.948Z inactive click-release 577 ms ok=True round 16 gap 0 
2026-11-30T07:35:39.252Z inactive click-verify 303 ms ok=True round 16 gap 0 
2026-11-30T07:35:39.574Z hang evaluate 322 ms ok=True round 16 gap 0 
2026-11-30T07:35:40.011Z hang dom-query 437 ms ok=True round 16 gap 0 
2026-11-30T07:35:40.646Z hang locator-attr 418 ms ok=True round 16 gap 0 
2026-11-30T07:35:41.120Z hang click-move 473 ms ok=True round 16 gap 0 
2026-11-30T07:35:41.396Z hang click-press 276 ms ok=True round 16 gap 0 
2026-11-30T07:35:41.925Z hang click-release 529 ms ok=True round 16 gap 0 
2026-11-30T07:35:42.541Z hang click-verify 616 ms ok=True round 16 gap 0 
2026-11-30T07:35:42.929Z other evaluate 388 ms ok=True round 16 gap 0 
2026-11-30T07:35:43.359Z other dom-query 430 ms ok=True round 16 gap 0 
2026-11-30T07:35:43.680Z other locator-query 321 ms ok=True round 16 gap 0 
2026-11-30T07:35:44.167Z other locator-attr 487 ms ok=True round 16 gap 0 
2026-11-30T07:35:44.813Z other click-move 645 ms ok=True round 16 gap 0 
2026-11-30T07:35:45.457Z other click-press 643 ms ok=True round 16 gap 0 
2026-11-30T07:35:45.887Z other click-release 430 ms ok=True round 16 gap 0 
2026-11-30T07:35:46.298Z other click-verify 410 ms ok=True round 16 gap 0 
2026-11-30T07:35:46.741Z active evaluate 391 ms ok=True round 17 gap 50 
2026-11-30T07:35:47.224Z active locator-query 268 ms ok=True round 17 gap 50 
