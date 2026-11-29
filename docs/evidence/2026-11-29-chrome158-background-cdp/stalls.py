# #610: per pass, how the commands of the rounds and the churn fared in each cell: n, median, maximum, how many took
# 250 ms, 1 s and 10 s or more (10 s is the host's default limit, after which it detaches the tab), and how many
# failed. Every command is counted, the ones that wait for a frame too. Run with -I.
#   python3 -I stalls.py [--kinds sample,churn] [--cells a,b] [--by version] <samples.jsonl[.gz]>...
# --by version pools the given passes per Chrome version in place of listing each.
import gzip, json, os, sys

argv = sys.argv[1:]
opts = {}
while argv and argv[0].startswith('--'):
    opts[argv[0][2:]] = argv[1]
    argv = argv[2:]
kinds = opts.get('kinds', 'sample,churn').split(',')
only = opts['cells'].split(',') if 'cells' in opts else None
pooled = opts.get('by') == 'version'
groups, order = {}, []
for path in argv:
    rows = [json.loads(line) for line in (gzip.open(path, 'rt') if path.endswith('.gz') else open(path))]
    meta = next((r for r in rows if r['kind'] == 'meta'), {})
    version = (meta.get('chrome') or '').split(' ')[-1]
    label = meta.get('label') or os.path.basename(path)
    for r in rows:
        if r['kind'] not in kinds or (only and r['cell'] not in only):
            continue
        key = (version, r['cell']) if pooled else (label, version, r['cell'])
        if key not in groups:
            groups[key] = {'rows': [], 'passes': set()}
            order.append(key)
        groups[key]['rows'].append(r)
        groups[key]['passes'].add(path)
if pooled:
    order.sort(key=lambda k: (k[1], k[0]))
head = '| Chrome | cell | passes |' if pooled else '| pass | Chrome | cell |'
print(head + ' n | median ms | max ms | >=250 ms | >=1 s | >=10 s | failed |')
print('|---|---|---|---|---|---|---|---|---|---|')
for key in order:
    mine = groups[key]['rows']
    ms = sorted(r['ms'] for r in mine)
    lead = f"| {key[0]} | {key[1]} | {len(groups[key]['passes'])} |" if pooled else f'| {key[0]} | {key[1]} | {key[2]} |'
    n = len(ms)
    def share(limit):
        hit = sum(1 for v in ms if v >= limit)
        return f'{hit} ({100 * hit / n:.1f}%)' if pooled else str(hit)
    print(f"{lead} {n} | {ms[n // 2]:.1f} | {ms[-1]:.0f} | {share(250)} | {share(1000)} | {share(10000)} | {sum(1 for r in mine if not r['ok'])} |")
