# #610: the rounds of several runs in one short Markdown table: per cell and run, the commands that need no frame
# taken together, and the mouse move on its own. Run with -I.
#   python3 -I condense.py [--cells a,b] <name>=<samples.jsonl[.gz]> ...
# "no frame" pools Runtime.evaluate, DOM.getDocument, DOM.querySelector, DOM.getAttributes, and the mouse's pressed and
# released: n, median and maximum in ms, and how many took 250 ms or more or failed. "mouseMoved" is the click's first
# event: median / maximum, and how many of n took 250 ms or more.
import gzip, json, sys

argv = sys.argv[1:]
CELLS = ['active', 'inactive', 'win2', 'win2-inactive', 'minimized', 'minimized-inactive']
if argv and argv[0] == '--cells':
    CELLS = argv[1].split(',')
    argv = argv[2:]
NO_FRAME = {'evaluate', 'dom-query', 'locator-query', 'locator-attr', 'click-press', 'click-release', 'click-verify'}
runs = []
for spec in argv:
    name, path = spec.split('=', 1)
    rows = [json.loads(line) for line in (gzip.open(path, 'rt') if path.endswith('.gz') else open(path))]
    runs.append((name, [r for r in rows if r['kind'] == 'sample' and r.get('phase') != 'frames']))


def fmt(v):
    return f'{v:.0f}' if v >= 100 else f'{v:.1f}'


def cell_of(rows, cell, pick):
    mine = [r for r in rows if r['cell'] == cell and pick(r['cmd'])]
    if not mine:
        return ''
    ms = sorted(r['ms'] for r in mine)
    slow = sum(1 for v in ms if v >= 250)
    failed = sum(1 for r in mine if not r['ok'])
    tail = f', {failed} failed' if failed else ''
    return f'{fmt(ms[len(ms) // 2])} / {fmt(ms[-1])} [{slow} of {len(ms)}{tail}]'


print('| cell | ' + ' | '.join(f'{name}: no frame | {name}: mouseMoved' for name, _ in runs) + ' |')
print('|---|' + '---|---|' * len(runs))
for cell in CELLS:
    out = []
    for _, rows in runs:
        out.append(cell_of(rows, cell, lambda c: c in NO_FRAME))
        out.append(cell_of(rows, cell, lambda c: c == 'click-move'))
    if any(out):
        print(f'| {cell} | ' + ' | '.join(out) + ' |')
