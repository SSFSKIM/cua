# fr-v158-noconfig (Google Chrome for Testing 158.0.8127.36, setup product): 574 rows, ended ok=None

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 18 | 0 | 209.6 | 315.4 | 501.2 | 501.2 | 7 | 0 |
| active | dom-query | 18 | 0 | 218.1 | 390.0 | 859.8 | 859.8 | 8 | 0 |
| active | locator-query | 18 | 0 | 240.8 | 428.2 | 548.2 | 548.2 | 9 | 0 |
| active | locator-attr | 18 | 0 | 215.6 | 313.5 | 334.8 | 334.8 | 5 | 0 |
| active | click-move | 18 | 0 | 227.4 | 416.9 | 526.0 | 526.0 | 8 | 0 |
| active | click-press | 18 | 0 | 209.2 | 248.7 | 520.8 | 520.8 | 2 | 0 |
| active | click-release | 18 | 0 | 277.5 | 404.5 | 427.9 | 427.9 | 10 | 0 |
| active | click-verify | 18 | 0 | 212.1 | 386.7 | 2299.6 | 2299.6 | 7 | 1 |
| inactive | evaluate | 18 | 0 | 420.6 | 593.1 | 980.6 | 980.6 | 16 | 0 |
| inactive | dom-query | 18 | 0 | 391.0 | 443.3 | 575.3 | 575.3 | 16 | 0 |
| inactive | locator-query | 18 | 0 | 378.0 | 693.6 | 920.6 | 920.6 | 16 | 0 |
| inactive | locator-attr | 18 | 0 | 322.3 | 435.8 | 586.6 | 586.6 | 16 | 0 |
| inactive | click-move | 18 | 0 | 530.0 | 762.6 | 910.6 | 910.6 | 18 | 0 |
| inactive | click-press | 18 | 0 | 472.5 | 758.2 | 890.2 | 890.2 | 18 | 0 |
| inactive | click-release | 18 | 0 | 513.3 | 695.9 | 890.5 | 890.5 | 18 | 0 |
| inactive | click-verify | 18 | 0 | 356.2 | 516.3 | 924.3 | 924.3 | 17 | 0 |
| hang | evaluate | 18 | 0 | 414.6 | 878.5 | 1025.1 | 1025.1 | 18 | 1 |
| hang | dom-query | 18 | 0 | 387.3 | 572.6 | 909.8 | 909.8 | 16 | 0 |
| hang | locator-query | 17 | 0 | 419.2 | 574.7 | 691.3 | 691.3 | 16 | 0 |
| hang | locator-attr | 17 | 0 | 328.3 | 535.0 | 1036.0 | 1036.0 | 15 | 1 |
| hang | click-move | 17 | 0 | 531.4 | 783.0 | 922.6 | 922.6 | 17 | 0 |
| hang | click-press | 17 | 0 | 371.1 | 507.0 | 628.8 | 628.8 | 17 | 0 |
| hang | click-release | 17 | 0 | 421.6 | 628.8 | 660.3 | 660.3 | 17 | 0 |
| hang | click-verify | 17 | 0 | 353.7 | 415.6 | 692.4 | 692.4 | 16 | 0 |
| other | evaluate | 17 | 0 | 417.4 | 585.8 | 994.1 | 994.1 | 17 | 0 |
| other | dom-query | 17 | 0 | 405.9 | 535.5 | 9618.6 | 9618.6 | 15 | 1 |
| other | locator-query | 17 | 0 | 436.8 | 648.8 | 2633.3 | 2633.3 | 14 | 1 |
| other | locator-attr | 17 | 0 | 317.9 | 470.8 | 691.9 | 691.9 | 13 | 0 |
| other | click-move | 17 | 0 | 536.0 | 713.4 | 1031.7 | 1031.7 | 17 | 1 |
| other | click-press | 17 | 0 | 416.4 | 559.7 | 856.4 | 856.4 | 17 | 0 |
| other | click-release | 17 | 0 | 506.7 | 766.5 | 985.3 | 985.3 | 16 | 0 |
| other | click-verify | 17 | 0 | 331.0 | 429.5 | 513.6 | 513.6 | 15 | 0 |

clicks the page saw, per cell: active 18/18, inactive 18/18, hang 17/17, other 17/17

window changes: none
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x1; renderer nice -10 pri 4 threads [] x6; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 99 | [8, 21, 38, 62, 82, 113] | 40 | 2005 |
| quiet-0 | inactive | visible | True | 26 | [207, 207, 312, 416, 518, 518] | 16 | 2163 |
| quiet-0 | hang | visible | True | 24 | [209, 415, 415, 416, 521, 521] | 15 | 2164 |
| quiet-0 | other | visible | True | 25 | [104, 104, 209, 313, 416, 521] | 15 | 2164 |

## Samples at or over 250 ms

2026-11-30T07:23:45.810Z active evaluate 315 ms ok=True round 1 gap 0 
2026-11-30T07:23:46.469Z active locator-query 428 ms ok=True round 1 gap 0 
2026-11-30T07:23:47.200Z active click-move 526 ms ok=True round 1 gap 0 
2026-11-30T07:23:47.721Z active click-press 521 ms ok=True round 1 gap 0 
2026-11-30T07:23:48.126Z active click-release 405 ms ok=True round 1 gap 0 
2026-11-30T07:23:48.438Z active click-verify 310 ms ok=True round 1 gap 0 
2026-11-30T07:23:48.973Z inactive evaluate 534 ms ok=True round 1 gap 0 
2026-11-30T07:23:49.478Z inactive locator-query 310 ms ok=True round 1 gap 0 
2026-11-30T07:23:49.910Z inactive locator-attr 431 ms ok=True round 1 gap 0 
2026-11-30T07:23:50.554Z inactive click-move 644 ms ok=True round 1 gap 0 
2026-11-30T07:23:51.072Z inactive click-press 513 ms ok=True round 1 gap 0 
2026-11-30T07:23:51.495Z inactive click-release 422 ms ok=True round 1 gap 0 
2026-11-30T07:23:51.923Z inactive click-verify 428 ms ok=True round 1 gap 0 
2026-11-30T07:23:52.245Z hang evaluate 322 ms ok=True round 1 gap 0 
2026-11-30T07:23:52.729Z hang dom-query 484 ms ok=True round 1 gap 0 
2026-11-30T07:23:53.088Z hang locator-query 359 ms ok=True round 1 gap 0 
2026-11-30T07:23:54.125Z hang locator-attr 1036 ms ok=True round 1 gap 0 
2026-11-30T07:23:55.048Z hang click-move 923 ms ok=True round 1 gap 0 
2026-11-30T07:23:55.679Z hang click-press 629 ms ok=True round 1 gap 0 
2026-11-30T07:23:56.308Z hang click-release 629 ms ok=True round 1 gap 0 
2026-11-30T07:23:56.628Z hang click-verify 319 ms ok=True round 1 gap 0 
2026-11-30T07:23:57.140Z other evaluate 512 ms ok=True round 1 gap 0 
2026-11-30T07:24:06.760Z other dom-query 9619 ms ok=True round 1 gap 0 
2026-11-30T07:24:09.394Z other locator-query 2633 ms ok=True round 1 gap 0 
2026-11-30T07:24:09.909Z other locator-attr 515 ms ok=True round 1 gap 0 
2026-11-30T07:24:10.430Z other click-move 521 ms ok=True round 1 gap 0 
2026-11-30T07:24:10.849Z other click-press 418 ms ok=True round 1 gap 0 
2026-11-30T07:24:11.310Z other click-release 462 ms ok=True round 1 gap 0 
2026-11-30T07:24:11.649Z other click-verify 338 ms ok=True round 1 gap 0 
2026-11-30T07:24:12.240Z active dom-query 390 ms ok=True round 2 gap 50 
2026-11-30T07:24:12.797Z active locator-attr 328 ms ok=True round 2 gap 50 
2026-11-30T07:24:13.214Z active click-move 417 ms ok=True round 2 gap 50 
2026-11-30T07:24:13.915Z inactive evaluate 276 ms ok=True round 2 gap 50 
2026-11-30T07:24:14.237Z inactive dom-query 321 ms ok=True round 2 gap 50 
2026-11-30T07:24:14.765Z inactive locator-attr 313 ms ok=True round 2 gap 50 
2026-11-30T07:24:15.676Z inactive click-move 911 ms ok=True round 2 gap 50 
2026-11-30T07:24:16.339Z inactive click-press 664 ms ok=True round 2 gap 50 
2026-11-30T07:24:16.666Z inactive click-release 326 ms ok=True round 2 gap 50 
2026-11-30T07:24:17.055Z inactive click-verify 389 ms ok=True round 2 gap 50 
2026-11-30T07:24:17.404Z hang evaluate 349 ms ok=True round 2 gap 50 
2026-11-30T07:24:17.837Z hang dom-query 433 ms ok=True round 2 gap 50 
2026-11-30T07:24:18.928Z hang locator-attr 871 ms ok=True round 2 gap 50 
2026-11-30T07:24:19.711Z hang click-move 783 ms ok=True round 2 gap 50 
2026-11-30T07:24:20.037Z hang click-press 326 ms ok=True round 2 gap 50 
2026-11-30T07:24:20.342Z hang click-release 304 ms ok=True round 2 gap 50 
2026-11-30T07:24:20.664Z hang click-verify 322 ms ok=True round 2 gap 50 
2026-11-30T07:24:21.082Z other evaluate 417 ms ok=True round 2 gap 50 
2026-11-30T07:24:21.535Z other dom-query 453 ms ok=True round 2 gap 50 
2026-11-30T07:24:22.095Z other locator-query 560 ms ok=True round 2 gap 50 
2026-11-30T07:24:22.873Z other click-move 540 ms ok=True round 2 gap 50 
2026-11-30T07:24:23.301Z other click-press 428 ms ok=True round 2 gap 50 
2026-11-30T07:24:23.776Z other click-release 475 ms ok=True round 2 gap 50 
2026-11-30T07:24:24.103Z other click-verify 326 ms ok=True round 2 gap 50 
2026-11-30T07:24:24.732Z active evaluate 378 ms ok=True round 3 gap 250 
2026-11-30T07:24:25.123Z active dom-query 387 ms ok=True round 3 gap 250 
2026-11-30T07:24:25.519Z active locator-query 395 ms ok=True round 3 gap 250 
2026-11-30T07:24:27.083Z inactive dom-query 417 ms ok=True round 3 gap 250 
2026-11-30T07:24:27.514Z inactive locator-query 431 ms ok=True round 3 gap 250 
2026-11-30T07:24:28.101Z inactive locator-attr 587 ms ok=True round 3 gap 250 
2026-11-30T07:24:28.631Z inactive click-move 530 ms ok=True round 3 gap 250 
2026-11-30T07:24:29.390Z inactive click-press 758 ms ok=True round 3 gap 250 
2026-11-30T07:24:29.806Z inactive click-release 416 ms ok=True round 3 gap 250 
2026-11-30T07:24:30.118Z inactive click-verify 311 ms ok=True round 3 gap 250 
2026-11-30T07:24:30.652Z hang evaluate 534 ms ok=True round 3 gap 250 
2026-11-30T07:24:30.951Z hang dom-query 299 ms ok=True round 3 gap 250 
2026-11-30T07:24:31.360Z hang locator-query 408 ms ok=True round 3 gap 250 
2026-11-30T07:24:31.792Z hang locator-attr 432 ms ok=True round 3 gap 250 
2026-11-30T07:24:32.324Z hang click-move 531 ms ok=True round 3 gap 250 
2026-11-30T07:24:32.789Z hang click-press 465 ms ok=True round 3 gap 250 
2026-11-30T07:24:33.198Z hang click-release 409 ms ok=True round 3 gap 250 
2026-11-30T07:24:33.473Z hang click-verify 275 ms ok=True round 3 gap 250 
2026-11-30T07:24:33.974Z other evaluate 500 ms ok=True round 3 gap 250 
2026-11-30T07:24:34.379Z other dom-query 405 ms ok=True round 3 gap 250 
2026-11-30T07:24:34.842Z other locator-query 462 ms ok=True round 3 gap 250 
2026-11-30T07:24:35.130Z other locator-attr 288 ms ok=True round 3 gap 250 
2026-11-30T07:24:35.844Z other click-move 713 ms ok=True round 3 gap 250 
2026-11-30T07:24:36.160Z other click-press 316 ms ok=True round 3 gap 250 
2026-11-30T07:24:36.584Z other click-release 424 ms ok=True round 3 gap 250 
2026-11-30T07:24:37.014Z other click-verify 430 ms ok=True round 3 gap 250 
2026-11-30T07:24:38.473Z active dom-query 310 ms ok=True round 4 gap 1000 
2026-11-30T07:24:38.784Z active locator-query 311 ms ok=True round 4 gap 1000 
2026-11-30T07:24:39.732Z active click-release 313 ms ok=True round 4 gap 1000 
2026-11-30T07:24:42.032Z active click-verify 2300 ms ok=True round 4 gap 1000 
2026-11-30T07:24:43.013Z inactive evaluate 981 ms ok=True round 4 gap 1000 
2026-11-30T07:24:43.323Z inactive dom-query 310 ms ok=True round 4 gap 1000 
2026-11-30T07:24:44.244Z inactive locator-query 921 ms ok=True round 4 gap 1000 
2026-11-30T07:24:44.732Z inactive locator-attr 487 ms ok=True round 4 gap 1000 
2026-11-30T07:24:45.356Z inactive click-move 624 ms ok=True round 4 gap 1000 
2026-11-30T07:24:45.734Z inactive click-press 377 ms ok=True round 4 gap 1000 
2026-11-30T07:24:46.293Z inactive click-release 559 ms ok=True round 4 gap 1000 
2026-11-30T07:24:46.649Z inactive click-verify 356 ms ok=True round 4 gap 1000 
2026-11-30T07:24:47.201Z hang evaluate 552 ms ok=True round 4 gap 1000 
2026-11-30T07:24:47.535Z hang dom-query 333 ms ok=True round 4 gap 1000 
2026-11-30T07:24:47.963Z hang locator-query 428 ms ok=True round 4 gap 1000 
2026-11-30T07:24:48.561Z hang click-move 585 ms ok=True round 4 gap 1000 
2026-11-30T07:24:49.068Z hang click-press 507 ms ok=True round 4 gap 1000 
2026-11-30T07:24:49.424Z hang click-release 355 ms ok=True round 4 gap 1000 
2026-11-30T07:24:49.833Z hang click-verify 409 ms ok=True round 4 gap 1000 
2026-11-30T07:24:50.246Z other evaluate 413 ms ok=True round 4 gap 1000 
2026-11-30T07:24:51.290Z other click-move 419 ms ok=True round 4 gap 1000 
2026-11-30T07:24:51.609Z other click-press 319 ms ok=True round 4 gap 1000 
2026-11-30T07:24:52.116Z other click-release 507 ms ok=True round 4 gap 1000 
2026-11-30T07:24:52.379Z other click-verify 262 ms ok=True round 4 gap 1000 
2026-11-30T07:24:55.671Z active evaluate 288 ms ok=True round 5 gap 3000 
2026-11-30T07:24:56.170Z active locator-query 392 ms ok=True round 5 gap 3000 
2026-11-30T07:24:56.708Z active click-move 304 ms ok=True round 5 gap 3000 
2026-11-30T07:24:57.234Z active click-release 309 ms ok=True round 5 gap 3000 
2026-11-30T07:24:57.521Z active click-verify 287 ms ok=True round 5 gap 3000 
2026-11-30T07:24:58.054Z inactive dom-query 318 ms ok=True round 5 gap 3000 
2026-11-30T07:24:58.647Z inactive locator-attr 382 ms ok=True round 5 gap 3000 
2026-11-30T07:24:58.967Z inactive click-move 319 ms ok=True round 5 gap 3000 
2026-11-30T07:24:59.436Z inactive click-press 469 ms ok=True round 5 gap 3000 
2026-11-30T07:24:59.754Z inactive click-release 316 ms ok=True round 5 gap 3000 
2026-11-30T07:25:00.271Z inactive click-verify 516 ms ok=True round 5 gap 3000 
2026-11-30T07:25:01.296Z hang evaluate 1025 ms ok=True round 5 gap 3000 
2026-11-30T07:25:01.920Z hang locator-query 419 ms ok=True round 5 gap 3000 
2026-11-30T07:25:02.233Z hang locator-attr 312 ms ok=True round 5 gap 3000 
2026-11-30T07:25:02.643Z hang click-move 410 ms ok=True round 5 gap 3000 
2026-11-30T07:25:03.059Z hang click-press 416 ms ok=True round 5 gap 3000 
2026-11-30T07:25:03.683Z hang click-release 624 ms ok=True round 5 gap 3000 
2026-11-30T07:25:04.208Z hang click-verify 524 ms ok=True round 5 gap 3000 
2026-11-30T07:25:05.203Z other evaluate 994 ms ok=True round 5 gap 3000 
2026-11-30T07:25:05.627Z other dom-query 424 ms ok=True round 5 gap 3000 
2026-11-30T07:25:06.361Z other locator-query 734 ms ok=True round 5 gap 3000 
2026-11-30T07:25:06.818Z other locator-attr 456 ms ok=True round 5 gap 3000 
2026-11-30T07:25:07.354Z other click-move 536 ms ok=True round 5 gap 3000 
2026-11-30T07:25:08.196Z other click-press 842 ms ok=True round 5 gap 3000 
2026-11-30T07:25:08.984Z other click-release 787 ms ok=True round 5 gap 3000 
2026-11-30T07:25:09.399Z other click-verify 415 ms ok=True round 5 gap 3000 
2026-11-30T07:25:10.268Z active locator-query 434 ms ok=True round 6 gap 0 
2026-11-30T07:25:11.090Z active click-release 302 ms ok=True round 6 gap 0 
2026-11-30T07:25:11.405Z active click-verify 315 ms ok=True round 6 gap 0 
2026-11-30T07:25:12.285Z inactive evaluate 880 ms ok=True round 6 gap 0 
2026-11-30T07:25:12.717Z inactive dom-query 431 ms ok=True round 6 gap 0 
2026-11-30T07:25:13.147Z inactive locator-query 430 ms ok=True round 6 gap 0 
2026-11-30T07:25:13.838Z inactive click-move 477 ms ok=True round 6 gap 0 
2026-11-30T07:25:14.149Z inactive click-press 311 ms ok=True round 6 gap 0 
2026-11-30T07:25:14.664Z inactive click-release 514 ms ok=True round 6 gap 0 
2026-11-30T07:25:14.977Z inactive click-verify 313 ms ok=True round 6 gap 0 
2026-11-30T07:25:15.599Z hang evaluate 622 ms ok=True round 6 gap 0 
2026-11-30T07:25:15.909Z hang dom-query 310 ms ok=True round 6 gap 0 
2026-11-30T07:25:16.349Z hang locator-query 440 ms ok=True round 6 gap 0 
2026-11-30T07:25:16.671Z hang locator-attr 322 ms ok=True round 6 gap 0 
2026-11-30T07:25:17.567Z hang click-move 895 ms ok=True round 6 gap 0 
2026-11-30T07:25:17.983Z hang click-press 417 ms ok=True round 6 gap 0 
2026-11-30T07:25:18.405Z hang click-release 422 ms ok=True round 6 gap 0 
2026-11-30T07:25:18.759Z hang click-verify 354 ms ok=True round 6 gap 0 
2026-11-30T07:25:19.197Z other evaluate 437 ms ok=True round 6 gap 0 
2026-11-30T07:25:19.617Z other dom-query 420 ms ok=True round 6 gap 0 
2026-11-30T07:25:20.106Z other locator-query 489 ms ok=True round 6 gap 0 
2026-11-30T07:25:20.798Z other locator-attr 692 ms ok=True round 6 gap 0 
2026-11-30T07:25:21.830Z other click-move 1032 ms ok=True round 6 gap 0 
2026-11-30T07:25:22.360Z other click-press 530 ms ok=True round 6 gap 0 
2026-11-30T07:25:23.346Z other click-release 985 ms ok=True round 6 gap 0 
2026-11-30T07:25:23.679Z other click-verify 333 ms ok=True round 6 gap 0 
2026-11-30T07:25:24.233Z active evaluate 501 ms ok=True round 7 gap 50 
2026-11-30T07:25:24.558Z active dom-query 325 ms ok=True round 7 gap 50 
2026-11-30T07:25:25.107Z active locator-query 548 ms ok=True round 7 gap 50 
2026-11-30T07:25:25.610Z active click-move 324 ms ok=True round 7 gap 50 
2026-11-30T07:25:26.405Z active click-verify 387 ms ok=True round 7 gap 50 
2026-11-30T07:25:26.950Z inactive evaluate 545 ms ok=True round 7 gap 50 
2026-11-30T07:25:27.341Z inactive dom-query 391 ms ok=True round 7 gap 50 
2026-11-30T07:25:27.653Z inactive locator-query 311 ms ok=True round 7 gap 50 
2026-11-30T07:25:27.974Z inactive locator-attr 320 ms ok=True round 7 gap 50 
2026-11-30T07:25:28.398Z inactive click-move 424 ms ok=True round 7 gap 50 
2026-11-30T07:25:28.773Z inactive click-press 374 ms ok=True round 7 gap 50 
2026-11-30T07:25:29.547Z inactive click-release 770 ms ok=True round 7 gap 50 
2026-11-30T07:25:29.987Z inactive click-verify 439 ms ok=True round 7 gap 50 
2026-11-30T07:25:30.460Z hang evaluate 473 ms ok=True round 7 gap 50 
2026-11-30T07:25:30.993Z hang dom-query 533 ms ok=True round 7 gap 50 
2026-11-30T07:25:31.408Z hang locator-query 415 ms ok=True round 7 gap 50 
2026-11-30T07:25:31.831Z hang locator-attr 422 ms ok=True round 7 gap 50 
2026-11-30T07:25:32.283Z hang click-move 452 ms ok=True round 7 gap 50 
2026-11-30T07:25:32.589Z hang click-press 306 ms ok=True round 7 gap 50 
2026-11-30T07:25:33.032Z hang click-release 443 ms ok=True round 7 gap 50 
2026-11-30T07:25:33.423Z hang click-verify 391 ms ok=True round 7 gap 50 
2026-11-30T07:25:33.744Z other evaluate 321 ms ok=True round 7 gap 50 
2026-11-30T07:25:34.150Z other dom-query 406 ms ok=True round 7 gap 50 
2026-11-30T07:25:34.592Z other locator-query 442 ms ok=True round 7 gap 50 
2026-11-30T07:25:35.424Z other click-move 634 ms ok=True round 7 gap 50 
2026-11-30T07:25:35.800Z other click-press 375 ms ok=True round 7 gap 50 
2026-11-30T07:25:36.321Z other click-release 521 ms ok=True round 7 gap 50 
2026-11-30T07:25:36.631Z other click-verify 310 ms ok=True round 7 gap 50 
2026-11-30T07:25:37.676Z active locator-query 428 ms ok=True round 8 gap 250 
2026-11-30T07:25:38.214Z active click-move 321 ms ok=True round 8 gap 250 
2026-11-30T07:25:39.146Z inactive evaluate 416 ms ok=True round 8 gap 250 
2026-11-30T07:25:39.722Z inactive dom-query 575 ms ok=True round 8 gap 250 
2026-11-30T07:25:40.042Z inactive locator-query 320 ms ok=True round 8 gap 250 
2026-11-30T07:25:40.377Z inactive locator-attr 335 ms ok=True round 8 gap 250 
2026-11-30T07:25:41.028Z inactive click-move 651 ms ok=True round 8 gap 250 
2026-11-30T07:25:41.599Z inactive click-press 571 ms ok=True round 8 gap 250 
2026-11-30T07:25:41.920Z inactive click-release 321 ms ok=True round 8 gap 250 
2026-11-30T07:25:42.784Z hang evaluate 619 ms ok=True round 8 gap 250 
2026-11-30T07:25:43.357Z hang dom-query 572 ms ok=True round 8 gap 250 
2026-11-30T07:25:43.836Z hang locator-query 478 ms ok=True round 8 gap 250 
2026-11-30T07:25:44.166Z hang locator-attr 330 ms ok=True round 8 gap 250 
2026-11-30T07:25:44.924Z hang click-move 757 ms ok=True round 8 gap 250 
2026-11-30T07:25:45.289Z hang click-press 365 ms ok=True round 8 gap 250 
2026-11-30T07:25:45.698Z hang click-release 409 ms ok=True round 8 gap 250 
2026-11-30T07:25:46.017Z hang click-verify 319 ms ok=True round 8 gap 250 
2026-11-30T07:25:46.439Z other evaluate 422 ms ok=True round 8 gap 250 
2026-11-30T07:25:46.761Z other dom-query 322 ms ok=True round 8 gap 250 
2026-11-30T07:25:47.110Z other locator-query 348 ms ok=True round 8 gap 250 
2026-11-30T07:25:47.422Z other locator-attr 312 ms ok=True round 8 gap 250 
2026-11-30T07:25:47.959Z other click-move 537 ms ok=True round 8 gap 250 
2026-11-30T07:25:48.816Z other click-press 856 ms ok=True round 8 gap 250 
2026-11-30T07:25:49.583Z other click-release 767 ms ok=True round 8 gap 250 
2026-11-30T07:25:49.992Z other click-verify 409 ms ok=True round 8 gap 250 
2026-11-30T07:25:51.885Z active locator-attr 314 ms ok=True round 9 gap 1000 
2026-11-30T07:25:53.139Z inactive evaluate 489 ms ok=True round 9 gap 1000 
2026-11-30T07:25:53.558Z inactive dom-query 419 ms ok=True round 9 gap 1000 
2026-11-30T07:25:53.928Z inactive locator-query 369 ms ok=True round 9 gap 1000 
2026-11-30T07:25:54.334Z inactive locator-attr 406 ms ok=True round 9 gap 1000 
2026-11-30T07:25:54.839Z inactive click-move 504 ms ok=True round 9 gap 1000 
2026-11-30T07:25:55.311Z inactive click-press 473 ms ok=True round 9 gap 1000 
2026-11-30T07:25:56.202Z inactive click-release 891 ms ok=True round 9 gap 1000 
2026-11-30T07:25:57.050Z inactive click-verify 847 ms ok=True round 9 gap 1000 
2026-11-30T07:25:57.457Z hang evaluate 407 ms ok=True round 9 gap 1000 
2026-11-30T07:25:58.030Z hang dom-query 573 ms ok=True round 9 gap 1000 
2026-11-30T07:25:58.450Z hang locator-query 419 ms ok=True round 9 gap 1000 
2026-11-30T07:25:58.830Z hang locator-attr 381 ms ok=True round 9 gap 1000 
2026-11-30T07:25:59.241Z hang click-move 410 ms ok=True round 9 gap 1000 
2026-11-30T07:25:59.557Z hang click-press 316 ms ok=True round 9 gap 1000 
2026-11-30T07:25:59.981Z hang click-release 424 ms ok=True round 9 gap 1000 
2026-11-30T07:26:00.334Z hang click-verify 353 ms ok=True round 9 gap 1000 
2026-11-30T07:26:00.920Z other evaluate 586 ms ok=True round 9 gap 1000 
2026-11-30T07:26:01.316Z other dom-query 396 ms ok=True round 9 gap 1000 
2026-11-30T07:26:01.734Z other locator-query 417 ms ok=True round 9 gap 1000 
2026-11-30T07:26:02.052Z other locator-attr 318 ms ok=True round 9 gap 1000 
2026-11-30T07:26:02.483Z other click-move 431 ms ok=True round 9 gap 1000 
2026-11-30T07:26:03.012Z other click-press 529 ms ok=True round 9 gap 1000 
2026-11-30T07:26:03.444Z other click-release 431 ms ok=True round 9 gap 1000 
2026-11-30T07:26:03.776Z other click-verify 331 ms ok=True round 9 gap 1000 
2026-11-30T07:26:07.297Z active dom-query 313 ms ok=True round 10 gap 3000 
2026-11-30T07:26:08.970Z inactive evaluate 322 ms ok=True round 10 gap 3000 
2026-11-30T07:26:09.413Z inactive dom-query 443 ms ok=True round 10 gap 3000 
2026-11-30T07:26:09.778Z inactive locator-query 365 ms ok=True round 10 gap 3000 
2026-11-30T07:26:10.080Z inactive locator-attr 301 ms ok=True round 10 gap 3000 
2026-11-30T07:26:10.804Z inactive click-move 723 ms ok=True round 10 gap 3000 
2026-11-30T07:26:11.596Z inactive click-press 792 ms ok=True round 10 gap 3000 
2026-11-30T07:26:11.957Z inactive click-release 360 ms ok=True round 10 gap 3000 
2026-11-30T07:26:12.297Z inactive click-verify 341 ms ok=True round 10 gap 3000 
2026-11-30T07:26:12.622Z hang evaluate 324 ms ok=True round 10 gap 3000 
2026-11-30T07:26:13.010Z hang dom-query 387 ms ok=True round 10 gap 3000 
2026-11-30T07:26:13.416Z hang locator-query 405 ms ok=True round 10 gap 3000 
2026-11-30T07:26:13.951Z hang locator-attr 535 ms ok=True round 10 gap 3000 
2026-11-30T07:26:14.440Z hang click-move 488 ms ok=True round 10 gap 3000 
2026-11-30T07:26:14.959Z hang click-press 519 ms ok=True round 10 gap 3000 
2026-11-30T07:26:15.360Z hang click-release 401 ms ok=True round 10 gap 3000 
2026-11-30T07:26:15.774Z hang click-verify 413 ms ok=True round 10 gap 3000 
2026-11-30T07:26:16.098Z other evaluate 324 ms ok=True round 10 gap 3000 
2026-11-30T07:26:16.613Z other dom-query 515 ms ok=True round 10 gap 3000 
2026-11-30T07:26:17.232Z other locator-attr 410 ms ok=True round 10 gap 3000 
2026-11-30T07:26:17.816Z other click-move 584 ms ok=True round 10 gap 3000 
2026-11-30T07:26:18.150Z other click-press 333 ms ok=True round 10 gap 3000 
2026-11-30T07:26:18.767Z other click-release 617 ms ok=True round 10 gap 3000 
2026-11-30T07:26:19.235Z other click-verify 468 ms ok=True round 10 gap 3000 
2026-11-30T07:26:19.511Z active evaluate 276 ms ok=True round 11 gap 0 
2026-11-30T07:26:20.385Z active click-move 314 ms ok=True round 11 gap 0 
2026-11-30T07:26:20.660Z active click-press 274 ms ok=True round 11 gap 0 
2026-11-30T07:26:20.938Z active click-release 277 ms ok=True round 11 gap 0 
2026-11-30T07:26:21.468Z inactive evaluate 427 ms ok=True round 11 gap 0 
2026-11-30T07:26:21.882Z inactive dom-query 414 ms ok=True round 11 gap 0 
2026-11-30T07:26:22.307Z inactive locator-query 424 ms ok=True round 11 gap 0 
2026-11-30T07:26:22.668Z inactive locator-attr 360 ms ok=True round 11 gap 0 
2026-11-30T07:26:23.013Z inactive click-move 345 ms ok=True round 11 gap 0 
2026-11-30T07:26:23.674Z inactive click-press 661 ms ok=True round 11 gap 0 
2026-11-30T07:26:23.984Z inactive click-release 310 ms ok=True round 11 gap 0 
2026-11-30T07:26:24.397Z inactive click-verify 413 ms ok=True round 11 gap 0 
2026-11-30T07:26:24.807Z hang evaluate 410 ms ok=True round 11 gap 0 
2026-11-30T07:26:25.693Z hang dom-query 886 ms ok=True round 11 gap 0 
2026-11-30T07:26:26.072Z hang locator-query 378 ms ok=True round 11 gap 0 
2026-11-30T07:26:26.400Z hang locator-attr 328 ms ok=True round 11 gap 0 
2026-11-30T07:26:26.818Z hang click-move 417 ms ok=True round 11 gap 0 
2026-11-30T07:26:27.138Z hang click-press 319 ms ok=True round 11 gap 0 
2026-11-30T07:26:27.657Z hang click-release 518 ms ok=True round 11 gap 0 
2026-11-30T07:26:28.291Z other evaluate 411 ms ok=True round 11 gap 0 
2026-11-30T07:26:28.827Z other dom-query 536 ms ok=True round 11 gap 0 
2026-11-30T07:26:29.390Z other locator-attr 368 ms ok=True round 11 gap 0 
2026-11-30T07:26:29.915Z other click-move 524 ms ok=True round 11 gap 0 
2026-11-30T07:26:30.409Z other click-press 494 ms ok=True round 11 gap 0 
2026-11-30T07:26:30.818Z other click-release 409 ms ok=True round 11 gap 0 
2026-11-30T07:26:31.247Z active evaluate 272 ms ok=True round 12 gap 50 
2026-11-30T07:26:32.725Z active click-release 369 ms ok=True round 12 gap 50 
2026-11-30T07:26:33.357Z inactive evaluate 421 ms ok=True round 12 gap 50 
2026-11-30T07:26:33.673Z inactive dom-query 316 ms ok=True round 12 gap 50 
2026-11-30T07:26:34.523Z inactive locator-query 849 ms ok=True round 12 gap 50 
2026-11-30T07:26:34.842Z inactive locator-attr 318 ms ok=True round 12 gap 50 
2026-11-30T07:26:35.433Z inactive click-move 591 ms ok=True round 12 gap 50 
2026-11-30T07:26:35.869Z inactive click-press 436 ms ok=True round 12 gap 50 
2026-11-30T07:26:36.375Z inactive click-release 505 ms ok=True round 12 gap 50 
2026-11-30T07:26:36.819Z inactive click-verify 444 ms ok=True round 12 gap 50 
2026-11-30T07:26:37.137Z hang evaluate 317 ms ok=True round 12 gap 50 
2026-11-30T07:26:37.519Z hang dom-query 382 ms ok=True round 12 gap 50 
2026-11-30T07:26:37.931Z hang locator-query 411 ms ok=True round 12 gap 50 
2026-11-30T07:26:38.249Z hang locator-attr 318 ms ok=True round 12 gap 50 
2026-11-30T07:26:38.773Z hang click-move 523 ms ok=True round 12 gap 50 
2026-11-30T07:26:39.089Z hang click-press 316 ms ok=True round 12 gap 50 
2026-11-30T07:26:39.400Z hang click-release 311 ms ok=True round 12 gap 50 
2026-11-30T07:26:39.712Z hang click-verify 312 ms ok=True round 12 gap 50 
2026-11-30T07:26:40.142Z other evaluate 429 ms ok=True round 12 gap 50 
2026-11-30T07:26:40.441Z other dom-query 299 ms ok=True round 12 gap 50 
2026-11-30T07:26:40.778Z other locator-query 337 ms ok=True round 12 gap 50 
2026-11-30T07:26:41.077Z other locator-attr 299 ms ok=True round 12 gap 50 
2026-11-30T07:26:41.607Z other click-move 530 ms ok=True round 12 gap 50 
2026-11-30T07:26:42.004Z other click-press 396 ms ok=True round 12 gap 50 
2026-11-30T07:26:42.757Z other click-verify 514 ms ok=True round 12 gap 50 
2026-11-30T07:26:44.487Z active click-release 287 ms ok=True round 13 gap 250 
2026-11-30T07:26:44.974Z active click-verify 487 ms ok=True round 13 gap 250 
2026-11-30T07:26:45.475Z inactive evaluate 501 ms ok=True round 13 gap 250 
2026-11-30T07:26:45.905Z inactive dom-query 429 ms ok=True round 13 gap 250 
2026-11-30T07:26:46.283Z inactive locator-query 378 ms ok=True round 13 gap 250 
2026-11-30T07:26:46.720Z inactive locator-attr 436 ms ok=True round 13 gap 250 
2026-11-30T07:26:47.513Z inactive click-move 793 ms ok=True round 13 gap 250 
2026-11-30T07:26:47.830Z inactive click-press 317 ms ok=True round 13 gap 250 
2026-11-30T07:26:48.527Z inactive click-release 696 ms ok=True round 13 gap 250 
2026-11-30T07:26:48.841Z inactive click-verify 315 ms ok=True round 13 gap 250 
2026-11-30T07:26:49.157Z hang evaluate 315 ms ok=True round 13 gap 250 
2026-11-30T07:26:49.672Z hang dom-query 515 ms ok=True round 13 gap 250 
2026-11-30T07:26:50.247Z hang locator-query 575 ms ok=True round 13 gap 250 
2026-11-30T07:26:50.715Z hang locator-attr 468 ms ok=True round 13 gap 250 
2026-11-30T07:26:51.344Z hang click-move 626 ms ok=True round 13 gap 250 
2026-11-30T07:26:51.657Z hang click-press 313 ms ok=True round 13 gap 250 
2026-11-30T07:26:51.971Z hang click-release 314 ms ok=True round 13 gap 250 
2026-11-30T07:26:52.282Z hang click-verify 310 ms ok=True round 13 gap 250 
2026-11-30T07:26:52.593Z other evaluate 310 ms ok=True round 13 gap 250 
2026-11-30T07:26:53.116Z other locator-query 313 ms ok=True round 13 gap 250 
2026-11-30T07:26:53.459Z other locator-attr 342 ms ok=True round 13 gap 250 
2026-11-30T07:26:53.987Z other click-move 528 ms ok=True round 13 gap 250 
2026-11-30T07:26:54.313Z other click-press 325 ms ok=True round 13 gap 250 
2026-11-30T07:26:54.867Z other click-release 554 ms ok=True round 13 gap 250 
2026-11-30T07:26:55.192Z other click-verify 325 ms ok=True round 13 gap 250 
2026-11-30T07:26:56.451Z active evaluate 256 ms ok=True round 14 gap 1000 
2026-11-30T07:26:57.311Z active dom-query 860 ms ok=True round 14 gap 1000 
2026-11-30T07:26:57.659Z active locator-query 347 ms ok=True round 14 gap 1000 
2026-11-30T07:26:57.942Z active locator-attr 283 ms ok=True round 14 gap 1000 
2026-11-30T07:26:58.792Z active click-release 428 ms ok=True round 14 gap 1000 
2026-11-30T07:26:59.080Z active click-verify 288 ms ok=True round 14 gap 1000 
2026-11-30T07:26:59.673Z inactive evaluate 593 ms ok=True round 14 gap 1000 
2026-11-30T07:27:00.012Z inactive dom-query 338 ms ok=True round 14 gap 1000 
2026-11-30T07:27:00.706Z inactive locator-query 694 ms ok=True round 14 gap 1000 
2026-11-30T07:27:01.021Z inactive locator-attr 315 ms ok=True round 14 gap 1000 
2026-11-30T07:27:01.628Z inactive click-move 606 ms ok=True round 14 gap 1000 
2026-11-30T07:27:02.068Z inactive click-press 440 ms ok=True round 14 gap 1000 
2026-11-30T07:27:02.590Z inactive click-release 522 ms ok=True round 14 gap 1000 
2026-11-30T07:27:02.920Z inactive click-verify 329 ms ok=True round 14 gap 1000 
2026-11-30T07:27:03.661Z hang evaluate 741 ms ok=True round 14 gap 1000 
2026-11-30T07:27:03.980Z hang dom-query 319 ms ok=True round 14 gap 1000 
2026-11-30T07:27:04.293Z hang locator-query 312 ms ok=True round 14 gap 1000 
2026-11-30T07:27:04.606Z hang locator-attr 312 ms ok=True round 14 gap 1000 
2026-11-30T07:27:05.022Z hang click-move 415 ms ok=True round 14 gap 1000 
2026-11-30T07:27:05.440Z hang click-press 417 ms ok=True round 14 gap 1000 
2026-11-30T07:27:05.858Z hang click-release 418 ms ok=True round 14 gap 1000 
2026-11-30T07:27:06.551Z hang click-verify 692 ms ok=True round 14 gap 1000 
2026-11-30T07:27:06.948Z other evaluate 396 ms ok=True round 14 gap 1000 
2026-11-30T07:27:07.332Z other dom-query 384 ms ok=True round 14 gap 1000 
2026-11-30T07:27:07.758Z other locator-query 426 ms ok=True round 14 gap 1000 
2026-11-30T07:27:08.075Z other locator-attr 317 ms ok=True round 14 gap 1000 
2026-11-30T07:27:08.721Z other click-move 645 ms ok=True round 14 gap 1000 
2026-11-30T07:27:09.133Z other click-press 412 ms ok=True round 14 gap 1000 
2026-11-30T07:27:09.668Z other click-release 535 ms ok=True round 14 gap 1000 
2026-11-30T07:27:09.980Z other click-verify 312 ms ok=True round 14 gap 1000 
2026-11-30T07:27:13.466Z active dom-query 335 ms ok=True round 15 gap 3000 
2026-11-30T07:27:13.938Z active locator-attr 257 ms ok=True round 15 gap 3000 
2026-11-30T07:27:14.291Z active click-move 353 ms ok=True round 15 gap 3000 
2026-11-30T07:27:14.879Z active click-release 339 ms ok=True round 15 gap 3000 
2026-11-30T07:27:15.405Z inactive evaluate 434 ms ok=True round 15 gap 3000 
2026-11-30T07:27:15.816Z inactive dom-query 411 ms ok=True round 15 gap 3000 
2026-11-30T07:27:16.226Z inactive locator-query 410 ms ok=True round 15 gap 3000 
2026-11-30T07:27:16.539Z inactive locator-attr 312 ms ok=True round 15 gap 3000 
2026-11-30T07:27:16.851Z inactive click-move 312 ms ok=True round 15 gap 3000 
2026-11-30T07:27:17.375Z inactive click-press 523 ms ok=True round 15 gap 3000 
2026-11-30T07:27:17.988Z inactive click-release 613 ms ok=True round 15 gap 3000 
2026-11-30T07:27:18.462Z inactive click-verify 473 ms ok=True round 15 gap 3000 
2026-11-30T07:27:18.776Z hang evaluate 313 ms ok=True round 15 gap 3000 
2026-11-30T07:27:19.132Z hang dom-query 356 ms ok=True round 15 gap 3000 
2026-11-30T07:27:19.742Z hang locator-query 610 ms ok=True round 15 gap 3000 
2026-11-30T07:27:20.582Z hang click-move 618 ms ok=True round 15 gap 3000 
2026-11-30T07:27:20.914Z hang click-press 332 ms ok=True round 15 gap 3000 
2026-11-30T07:27:21.525Z hang click-release 610 ms ok=True round 15 gap 3000 
2026-11-30T07:27:21.943Z hang click-verify 416 ms ok=True round 15 gap 3000 
2026-11-30T07:27:22.705Z other evaluate 762 ms ok=True round 15 gap 3000 
2026-11-30T07:27:23.280Z other dom-query 575 ms ok=True round 15 gap 3000 
2026-11-30T07:27:23.887Z other locator-query 606 ms ok=True round 15 gap 3000 
2026-11-30T07:27:24.789Z other click-move 733 ms ok=True round 15 gap 3000 
2026-11-30T07:27:25.205Z other click-press 416 ms ok=True round 15 gap 3000 
2026-11-30T07:27:25.678Z other click-release 472 ms ok=True round 15 gap 3000 
2026-11-30T07:27:26.023Z other click-verify 345 ms ok=True round 15 gap 3000 
2026-11-30T07:27:26.666Z active dom-query 427 ms ok=True round 16 gap 0 
2026-11-30T07:27:27.082Z active locator-query 415 ms ok=True round 16 gap 0 
2026-11-30T07:27:27.418Z active locator-attr 335 ms ok=True round 16 gap 0 
2026-11-30T07:27:27.848Z active click-move 430 ms ok=True round 16 gap 0 
2026-11-30T07:27:28.885Z inactive evaluate 413 ms ok=True round 16 gap 0 
2026-11-30T07:27:29.420Z inactive locator-query 326 ms ok=True round 16 gap 0 
2026-11-30T07:27:29.743Z inactive locator-attr 322 ms ok=True round 16 gap 0 
2026-11-30T07:27:30.506Z inactive click-move 763 ms ok=True round 16 gap 0 
2026-11-30T07:27:31.061Z inactive click-press 555 ms ok=True round 16 gap 0 
2026-11-30T07:27:31.575Z inactive click-release 513 ms ok=True round 16 gap 0 
2026-11-30T07:27:32.499Z inactive click-verify 924 ms ok=True round 16 gap 0 
2026-11-30T07:27:33.378Z hang evaluate 878 ms ok=True round 16 gap 0 
2026-11-30T07:27:34.288Z hang dom-query 910 ms ok=True round 16 gap 0 
2026-11-30T07:27:34.723Z hang locator-query 434 ms ok=True round 16 gap 0 
2026-11-30T07:27:35.045Z hang locator-attr 321 ms ok=True round 16 gap 0 
2026-11-30T07:27:35.698Z hang click-move 653 ms ok=True round 16 gap 0 
2026-11-30T07:27:36.126Z hang click-press 428 ms ok=True round 16 gap 0 
2026-11-30T07:27:36.782Z hang click-release 656 ms ok=True round 16 gap 0 
2026-11-30T07:27:37.174Z hang click-verify 391 ms ok=True round 16 gap 0 
2026-11-30T07:27:37.500Z other evaluate 326 ms ok=True round 16 gap 0 
2026-11-30T07:27:37.840Z other dom-query 339 ms ok=True round 16 gap 0 
2026-11-30T07:27:38.489Z other locator-query 649 ms ok=True round 16 gap 0 
2026-11-30T07:27:38.960Z other locator-attr 471 ms ok=True round 16 gap 0 
2026-11-30T07:27:39.298Z other click-move 337 ms ok=True round 16 gap 0 
2026-11-30T07:27:39.857Z other click-press 560 ms ok=True round 16 gap 0 
2026-11-30T07:27:40.366Z other click-release 508 ms ok=True round 16 gap 0 
2026-11-30T07:27:42.204Z active click-release 422 ms ok=True round 17 gap 50 
2026-11-30T07:27:42.783Z inactive evaluate 356 ms ok=True round 17 gap 50 
2026-11-30T07:27:43.114Z inactive dom-query 331 ms ok=True round 17 gap 50 
2026-11-30T07:27:43.758Z inactive locator-query 643 ms ok=True round 17 gap 50 
2026-11-30T07:27:44.405Z inactive click-move 417 ms ok=True round 17 gap 50 
2026-11-30T07:27:44.739Z inactive click-press 334 ms ok=True round 17 gap 50 
2026-11-30T07:27:45.262Z inactive click-release 522 ms ok=True round 17 gap 50 
2026-11-30T07:27:45.574Z inactive click-verify 312 ms ok=True round 17 gap 50 
2026-11-30T07:27:45.989Z hang evaluate 415 ms ok=True round 17 gap 50 
2026-11-30T07:27:46.930Z hang locator-query 691 ms ok=True round 17 gap 50 
2026-11-30T07:27:47.255Z hang locator-attr 320 ms ok=True round 17 gap 50 
2026-11-30T07:27:47.777Z hang click-move 522 ms ok=True round 17 gap 50 
2026-11-30T07:27:48.149Z hang click-press 371 ms ok=True round 17 gap 50 
2026-11-30T07:27:48.809Z hang click-release 660 ms ok=True round 17 gap 50 
2026-11-30T07:27:49.189Z hang click-verify 379 ms ok=True round 17 gap 50 
2026-11-30T07:27:49.517Z other evaluate 328 ms ok=True round 17 gap 50 
2026-11-30T07:27:49.933Z other dom-query 416 ms ok=True round 17 gap 50 
2026-11-30T07:27:50.371Z other locator-query 437 ms ok=True round 17 gap 50 
2026-11-30T07:27:50.740Z other locator-attr 369 ms ok=True round 17 gap 50 
2026-11-30T07:27:51.213Z other click-move 473 ms ok=True round 17 gap 50 
2026-11-30T07:27:51.604Z other click-press 391 ms ok=True round 17 gap 50 
2026-11-30T07:27:51.934Z other click-release 330 ms ok=True round 17 gap 50 
2026-11-30T07:27:52.243Z other click-verify 308 ms ok=True round 17 gap 50 
2026-11-30T07:27:54.127Z inactive evaluate 318 ms ok=True round 18 gap 250 
2026-11-30T07:27:54.668Z inactive dom-query 540 ms ok=True round 18 gap 250 
2026-11-30T07:27:55.292Z inactive locator-query 624 ms ok=True round 18 gap 250 
2026-11-30T07:27:55.692Z inactive locator-attr 399 ms ok=True round 18 gap 250 
2026-11-30T07:27:56.049Z inactive click-move 357 ms ok=True round 18 gap 250 
2026-11-30T07:27:56.940Z inactive click-press 890 ms ok=True round 18 gap 250 
2026-11-30T07:27:57.534Z inactive click-release 593 ms ok=True round 18 gap 250 
2026-11-30T07:27:57.847Z inactive click-verify 313 ms ok=True round 18 gap 250 
2026-11-30T07:27:58.751Z hang evaluate 904 ms ok=True round 18 gap 250 
2026-11-30T07:27:59.169Z hang dom-query 418 ms ok=True round 18 gap 250 
