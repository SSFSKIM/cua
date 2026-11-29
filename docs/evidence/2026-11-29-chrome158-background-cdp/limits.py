# #610 (ruling 1305): the stall distribution the proposed limits are sized from, read from the hosted macOS runs' rows.
# Run with -I, from this directory:   python3 -I limits.py
# Three groups of commands to a tab Chrome held in the background band:
#   hidden   one burner per core: the active tab of a window that is fully covered or minimized (run 46283159073, cell
#            win2 in arrangements covered, covered-chrome, minimized) and the tab the host created (cell inactive, runs
#            46283159073 and 46276440406 on the runners that settled)
#   harder   the passes that ran while the runner was still starting, plus burners (run 46242949467's loaded passes
#            without --disable-renderer-backgrounding; run 46276440406's third runner): cell inactive
#   front    for comparison, the tab in front under the same single burner per core (cell active, not covered)
# For each: single commands (those that need no frame, and those that wait for one), then whole rounds, a round being
# the 5 or 8 commands sent to one tab one after another, which is what an action's budget has to cover.
import glob, gzip, json, os

HERE = os.path.dirname(os.path.abspath(__file__))
FRAME = {'click-move', 'wheel', 'frames-2', 'screenshot'}


def rows(pattern):
    out = []
    for path in sorted(glob.glob(os.path.join(HERE, pattern))):
        arrangement = next((a for a in ('covered-chrome', 'covered', 'minimized', 'none') if f'arr-{a}-' in os.path.basename(path)), None)
        for line in gzip.open(path, 'rt'):
            r = json.loads(line)
            if r['kind'] == 'sample':
                r['_file'], r['_arr'] = path, arrangement
                out.append(r)
    return out


arr = rows('macos/run-46283159073-arr*/arr-*.jsonl.gz')
ab = rows('macos/run-46276440406-ab[23]/ab[123]-v*.jsonl.gz')
hidden = [r for r in arr if (r['cell'] == 'win2' and r['_arr'] != 'none') or r['cell'] == 'inactive'] + [r for r in ab if r['cell'] == 'inactive']
front = [r for r in arr if r['cell'] == 'active' and r['_arr'] != 'covered'] + [r for r in ab if r['cell'] == 'active']
harder = [r for r in rows('macos/run-46242949467/m*-cpu[12].jsonl.gz') + rows('macos/run-46276440406-ab1/ab[123]-v*.jsonl.gz')
          if r['cell'] == 'inactive' and 'norb' not in r['_file']]


def pct(values, q):
    return values[min(len(values) - 1, int(q * len(values)))]


def line(name, values, failed=0):
    v = sorted(values)
    n = len(v)
    over = lambda limit: f'{sum(1 for x in v if x >= limit)} ({100 * sum(1 for x in v if x >= limit) / n:.2f}%)'
    print(f'| {name} | {n} | {pct(v, .5):.0f} | {pct(v, .9):.0f} | {pct(v, .95):.0f} | {pct(v, .99):.0f} | {pct(v, .999):.0f} | {v[-1]:.0f} | '
          f'{over(1000)} | {over(3000)} | {over(5000)} | {over(10000)} | {over(30000)} | {failed} |')


HEAD = '| n | p50 | p90 | p95 | p99 | p99.9 | max | >=1 s | >=3 s | >=5 s | >=10 s | >=30 s | unanswered at 30 s |\n|---|' + '---|' * 13
print('## single commands, ms\n\n| group ' + HEAD)
for name, group in (('hidden, one burner per core', hidden), ('harder load', harder), ('front, one burner per core', front)):
    for kind, pick in (('needs no frame', lambda r: r['cmd'] not in FRAME), ('waits for a frame', lambda r: r['cmd'] in FRAME)):
        mine = [r for r in group if r.get('phase') != 'frames' or r['cmd'] in FRAME]
        mine = [r for r in mine if pick(r)]
        if mine:
            line(f'{name}: {kind}', [r['ms'] for r in mine], sum(1 for r in mine if not r['ok']))

# a round: every command of one round to one cell in one pass (the frame rounds apart)
print('\n## whole rounds (the commands sent to one tab one after another), ms\n\n| group ' + HEAD)
for name, group in (('hidden, one burner per core', hidden), ('harder load', harder), ('front, one burner per core', front)):
    sums = {}
    for r in group:
        if r.get('phase') == 'frames':
            continue
        key = (r['_file'], r['cell'], r['round'])
        sums.setdefault(key, [0, 0, 0])
        sums[key][0] += r['ms']
        sums[key][1] += 1
        sums[key][2] += 0 if r['ok'] else 1
    for size in sorted({v[1] for v in sums.values()}):
        mine = [v for v in sums.values() if v[1] == size]
        if len(mine) >= 20:
            line(f'{name}: {size} commands', [v[0] for v in mine], sum(1 for v in mine if v[2]))

# the service's screenshot and the two-frame wait on a hidden tab
print('\n## what waits for frames on a hidden tab, one burner per core, ms\n\n| command ' + HEAD)
for cmd in ('click-move', 'wheel', 'frames-2', 'screenshot'):
    mine = [r for r in hidden if r['cmd'] == cmd]
    if mine:
        line(cmd, [r['ms'] for r in mine], sum(1 for r in mine if not r['ok']))

# an action of k commands: blocks of k commands sent one after another to the same hidden tab (in the order sent,
# blocks not overlapping), their latencies added up
print('\n## k commands in a row to a hidden tab, one burner per core: their sum, ms\n')
print('| k | blocks | p50 | p95 | p99 | p99.9 | max | >=3 s | >=5 s | >=10 s | >=15 s | >=20 s | >=30 s | >=60 s |')
print('|---|' + '---|' * 13)
streams = {}
for r in hidden:
    if r.get('phase') != 'frames':
        streams.setdefault((r['_file'], r['cell']), []).append(r['ms'])
for k in (1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 30):
    sums = sorted(sum(s[i:i + k]) for s in streams.values() for i in range(0, len(s) - k + 1, k))
    n = len(sums)
    share = lambda limit: f'{100 * sum(1 for x in sums if x >= limit) / n:.2f}%'
    print(f'| {k} | {n} | {pct(sums, .5):.0f} | {pct(sums, .95):.0f} | {pct(sums, .99):.0f} | {pct(sums, .999):.0f} | {sums[-1]:.0f} | '
          + ' | '.join(share(t) for t in (3000, 5000, 10000, 15000, 20000, 30000, 60000)) + ' |')

# single commands against candidate per-command limits
print('\n## single commands to a hidden tab, one burner per core, against a per-command limit\n')
print('| limit | commands over it, of ' + str(len(hidden)) + ' | one in |')
print('|---|---|---|')
every = sorted(r['ms'] for r in hidden)
for limit in (100, 250, 500, 1000, 2000, 3000, 4000, 5000, 6000, 10000, 12000, 15000, 20000, 30000):
    over = sum(1 for x in every if x >= limit)
    print(f"| {limit / 1000:g} s | {over} ({100 * over / len(every):.3f}%) | {'never' if not over else round(len(every) / over)} |")
