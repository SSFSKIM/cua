#!/usr/bin/env python3
# #620: the table of click-measure.mjs's rows, one line per pass, the first click of each tab apart (it lands while the
# tab still draws at full rate; Linux throttles it from that click on).
#   python3 -I summarize.py <samples.jsonl>
import json
import statistics
import sys

rows = [json.loads(line) for line in open(sys.argv[1])]
labels = list(dict.fromkeys(r['label'] for r in rows))


def fmt(values):
    if not values:
        return '-'
    values = sorted(values)
    return f"median {statistics.median(values):.1f} ms, min {values[0]:.1f}, max {values[-1]:.1f}"


print('| pass | frames in 2 s before / after | first click: Input events | later clicks: Input events | later clicks: whole click | reached the page | page saw move, down, up, click in order |')
print('|---|---|---|---|---|---|---|')
for label in labels:
    mine = [r for r in rows if r['label'] == label]
    frames = {r['when']: r['raf'] for r in mine if r['kind'] == 'frames'}
    clicks = [r for r in mine if r['kind'] == 'click']
    first, later = clicks[:1], clicks[1:]
    reached = sum(1 for r in clicks if r['reached'] and r['ok'])
    ordered = sum(1 for r in clicks if r['page'] == ['pointermove', 'mousedown', 'mouseup', 'click'])
    print(f"| {label} | {frames.get('before', '-')} / {frames.get('after', '-')} | {fmt([r['inputMs'] for r in first])} "
          f"| {fmt([r['inputMs'] for r in later])} | {fmt([r['ms'] for r in later])} | {reached} of {len(clicks)} | {ordered} of {len(clicks)} |")

print()
print('Later clicks by the idle gap before them (Input events, median ms):')
for label in labels:
    later = [r for r in rows if r['label'] == label and r['kind'] == 'click'][1:]
    gaps = sorted({r['gap'] for r in later})
    print(f"- {label}: " + ', '.join(f"gap {g} ms: {statistics.median([r['inputMs'] for r in later if r['gap'] == g]):.1f}" for g in gaps))
