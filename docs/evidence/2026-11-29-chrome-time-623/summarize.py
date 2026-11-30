#!/usr/bin/env python3
# #623's live proof: the table of a pair of runs (main's limits, #623's), from their rows.jsonl.
#   python3 -I summarize.py <run-dir> [<run-dir> ...]
import json
import re
import sys


def rows(path):
    with open(path) as f:
        return [json.loads(line) for line in f if line.strip()]


print('| run | action | succeeded | each took (ms) | how the failures ended | slowest command (ms) |')
print('|---|---|---|---|---|---|')
for run in sys.argv[1:]:
    data = rows(f'{run}/rows.jsonl')
    label = data[0]['label']
    actions = [r for r in data if r['kind'] == 'action']
    groups = {}
    for a in actions:
        groups.setdefault(re.sub(r' \d+$', '', a['name']), []).append(a)
    for name, group in groups.items():
        ok = sum(1 for a in group if a['ok'])
        took = ', '.join(str(a['ms']) for a in group)
        ended = sorted({re.sub(r'\d+ms', 'Nms', a['error']) for a in group if not a['ok']})
        slowest = max(a['maxCommandMs'] for a in group)
        print(f'| {label} | {name} | {ok} of {len(group)} | {took} | {"; ".join(ended) or "-"} | {slowest} |')
    pages = next((r for r in data if r['kind'] == 'pages'), None)
    if pages:
        print(f'| {label} | the pages afterwards | | | hidden {json.dumps(pages["hidden"])}, showing {json.dumps(pages["showing"])} | |')
