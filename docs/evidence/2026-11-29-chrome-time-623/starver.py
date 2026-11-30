#!/usr/bin/env python3
# #623's live proof: a renderer let run RUN ms out of every PERIOD ms (SIGCONT, then SIGSTOP for the rest), every one of
# its threads alike: a stand-in for a hidden tab's renderer in macOS's background band under load, where the whole
# process waits for the CPU (#610: 0.12 s a command at the median, single ones in seconds). SCHED_IDLE beside burners
# starved only the commands that need the renderer's main thread here; input events and the attach's setup went
# through at once. On SIGTERM (and on any exit) the renderer is left running.
#   python3 -I starver.py <pid> <period-ms> <run-ms>
import os
import signal
import sys
import time

pid, period, run = int(sys.argv[1]), float(sys.argv[2]) / 1000.0, float(sys.argv[3]) / 1000.0


def resume(*_):
    try:
        os.kill(pid, signal.SIGCONT)
    except ProcessLookupError:
        pass
    sys.exit(0)


signal.signal(signal.SIGTERM, resume)
signal.signal(signal.SIGINT, resume)
try:
    while True:
        os.kill(pid, signal.SIGCONT)
        time.sleep(run)
        os.kill(pid, signal.SIGSTOP)
        time.sleep(period - run)
except ProcessLookupError:
    pass
finally:
    resume()
