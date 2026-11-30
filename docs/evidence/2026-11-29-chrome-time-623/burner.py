#!/usr/bin/env python3
# #623's live proof: one CPU burner on a wall-clock duty cycle. Every burner spins while (now mod PERIOD) < BUSY and
# sleeps for the rest, so all of them leave the CPU in the same window of each period. A renderer put under SCHED_IDLE
# then runs only in those windows: a stand-in for macOS's background band, where a hidden tab's renderer gets the CPU
# only when the foreground work leaves it.
#   python3 -I burner.py <period-ms> <busy-ms>
import sys
import time

period = float(sys.argv[1]) / 1000.0
busy = float(sys.argv[2]) / 1000.0
while True:
    phase = time.time() % period
    if phase < busy:
        end = time.time() - phase + busy
        while time.time() < end:
            pass
    else:
        time.sleep(period - phase)
