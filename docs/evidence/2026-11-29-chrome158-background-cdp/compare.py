# #610: several runs' samples side by side, one Markdown table per kind of row. Run with -I.
#   python3 -I compare.py [--kind sample|dwell|fix] [--cmds a,b] [--cells a,b] <name>=<samples.jsonl[.gz]> ...
# Each run's column reads: median / 99th percentile / maximum in ms, then in brackets how many of its n samples took
# 250 ms or more, and how many failed when any did. --kind fix lists the remedies of the fixes phase in place of cells.
import gzip, json, sys

argv = sys.argv[1:]
opts = {}
while argv and argv[0].startswith('--'):
    opts[argv[0][2:]] = argv[1]
    argv = argv[2:]
kind = opts.get('kind', 'sample')
group = 'fix' if kind == 'fix' else 'cell'
CELLS = ['active', 'inactive', 'win2', 'win2-inactive', 'minimized', 'minimized-inactive']
CMDS = ['evaluate', 'dom-query', 'locator-query', 'locator-attr', 'click-move', 'click-press', 'click-release', 'click-verify', 'frames-2', 'wheel',
        'screenshot', 'click-pipelined']
runs = []
for spec in argv:
    name, path = spec.split('=', 1)
    runs.append((name, [json.loads(line) for line in (gzip.open(path, 'rt') if path.endswith('.gz') else open(path))]))
if kind == 'churn':
    CELLS = ['churn']
if kind == 'fix':
    CELLS = []
    for _, rows in runs:
        for r in rows:
            if r['kind'] == 'fix' and r['fix'] not in CELLS:
                CELLS.append(r['fix'])
cells = opts['cells'].split(',') if 'cells' in opts else CELLS
cmds = opts['cmds'].split(',') if 'cmds' in opts else CMDS


def pct(values, q):
    return values[min(len(values) - 1, max(0, round(q * (len(values) - 1))))]


def fmt(v):
    return f'{v:.0f}' if v >= 100 else f'{v:.1f}'


print(f"| {'remedy' if kind == 'fix' else 'cell'} | command | " + ' | '.join(name for name, _ in runs) + ' |')
print('|---|---|' + '---|' * len(runs))
for cell in cells:
    for cmd in cmds:
        out = []
        any_rows = False
        for _, rows in runs:
            mine = [r for r in rows if r['kind'] == kind and r[group] == cell and r['cmd'] == cmd]
            if not mine:
                out.append('')
                continue
            any_rows = True
            ms = sorted(r['ms'] for r in mine)
            failed = sum(1 for r in mine if not r['ok'])
            slow = sum(1 for v in ms if v >= 250)
            tail = f', {failed} failed' if failed else ''
            out.append(f'{fmt(pct(ms, .5))} / {fmt(pct(ms, .99))} / {fmt(ms[-1])} [{slow} of {len(ms)}{tail}]')
        if any_rows:
            print(f'| {cell} | {cmd} | ' + ' | '.join(out) + ' |')
