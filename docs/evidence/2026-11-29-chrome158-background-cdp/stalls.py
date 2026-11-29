# #610: per pass, how the commands of the rounds, the churn and the remedies fared in each cell: n, median, maximum,
# and how many took 250 ms, 1 s and 10 s or more (10 s is the host's default limit, after which it detaches the tab),
# and how many failed. Every command is counted, the ones that wait for a frame too. Run with -I.
#   python3 -I stalls.py [--kinds sample,churn] [--cells a,b] <samples.jsonl[.gz]>...
import gzip, json, os, sys

argv = sys.argv[1:]
opts = {}
while argv and argv[0].startswith('--'):
    opts[argv[0][2:]] = argv[1]
    argv = argv[2:]
kinds = opts.get('kinds', 'sample,churn').split(',')
only = opts['cells'].split(',') if 'cells' in opts else None
print('| pass | Chrome | cell | n | median ms | max ms | >=250 ms | >=1 s | >=10 s | failed |')
print('|---|---|---|---|---|---|---|---|---|---|')
for path in argv:
    rows = [json.loads(line) for line in (gzip.open(path, 'rt') if path.endswith('.gz') else open(path))]
    meta = next((r for r in rows if r['kind'] == 'meta'), {})
    version = (meta.get('chrome') or '').split(' ')[-1]
    label = meta.get('label') or os.path.basename(path)
    cells = []
    for r in rows:
        if r['kind'] in kinds and r['cell'] not in cells:
            cells.append(r['cell'])
    for cell in cells:
        if only and cell not in only:
            continue
        mine = [r for r in rows if r['kind'] in kinds and r['cell'] == cell]
        ms = sorted(r['ms'] for r in mine)
        mid = ms[len(ms) // 2]
        print(f"| {label} | {version} | {cell} | {len(ms)} | {mid:.1f} | {ms[-1]:.0f} | {sum(1 for v in ms if v >= 250)} | "
              f"{sum(1 for v in ms if v >= 1000)} | {sum(1 for v in ms if v >= 10000)} | {sum(1 for r in mine if not r['ok'])} |")
