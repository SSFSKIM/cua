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
print('| k | blocks | p50 | p95 | p99 | p99.9 | max | >=3 s | >=5 s | >=10 s | >=15 s | >=20 s | >=25 s | >=30 s | >=60 s |')
print('|---|' + '---|' * 14)
streams = {}
for r in hidden:
    if r.get('phase') != 'frames':
        streams.setdefault((r['_file'], r['cell']), []).append(r['ms'])
for k in (1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 30):
    sums = sorted(sum(s[i:i + k]) for s in streams.values() for i in range(0, len(s) - k + 1, k))
    n = len(sums)
    share = lambda limit: f'{100 * sum(1 for x in sums if x >= limit) / n:.2f}%'
    print(f'| {k} | {n} | {pct(sums, .5):.0f} | {pct(sums, .95):.0f} | {pct(sums, .99):.0f} | {pct(sums, .999):.0f} | {sums[-1]:.0f} | '
          + ' | '.join(share(t) for t in (3000, 5000, 10000, 15000, 20000, 25000, 30000, 60000)) + ' |')

# single commands against candidate per-command limits: all of them, and those that need no frame (what an object
# release is, the call the service sends with a 100 ms or 500 ms limit)
print('\n## single commands to a hidden tab, one burner per core, against a per-command limit\n')
plain = sorted(r['ms'] for r in hidden if r['cmd'] not in FRAME)
every = sorted(r['ms'] for r in hidden)
print(f'| limit | commands over it, of {len(every)} | one in | of the {len(plain)} that need no frame | one in |')
print('|---|---|---|---|---|')
for limit in (100, 250, 500, 1000, 2000, 3000, 4000, 5000, 6000, 8000, 10000, 12000, 13000, 15000, 20000, 30000):
    cells = []
    for values in (every, plain):
        over = sum(1 for x in values if x >= limit)
        cells += [f'{over} ({100 * over / len(values):.3f}%)', 'never' if not over else str(round(len(values) / over))]
    print(f"| {limit / 1000:g} s | " + ' | '.join(cells) + ' |')

# an action as the service sends it, judged by today's limits and by two sets of proposed ones. Its commands are taken
# as that many commands in a row to the same hidden tab (in the order sent, the frame rounds apart, trials not
# overlapping), whatever the commands were. Commands that share a budget fail together once their sum reaches it.
# What the rows do not hold is left out: the attach request itself, the load of a page, the wait for a load a click
# starts. So "first in a task" is the three setup commands on the attach's critical path and no more.
# Proposed, per action: `setup` for the commands that ready Chrome (the attach's, and a document's first use of the
# locator engine), `floor` more for a locator command in flight when the action's 3 s end, `events` for a click's
# three input events, `cap` for the action as a whole; a screenshot 20 s in all; the page's 10 s from the navigation;
# typing key by key until the cap (without a cap: its 5 s and the events' budget).
def trials(n):
    for s in streams.values():
        for i in range(0, len(s) - n + 1, n):
            yield s[i:i + n]


def spent(values, budget):
    return sum(values) >= budget


TYPED = (3, 5, 10, 20)


def proposed(setup, floor, events, cap):
    late = lambda l: cap is not None and sum(l) >= cap
    return {
        'click at a point': lambda l: spent(l, events),
        'click at a point, first in a task': lambda l: spent(l[:3], setup) or spent(l[3:], events) or late(l),
        'locator read': lambda l: l[0] >= 3000 + floor,
        'locator read, first in a task and a document': lambda l: spent(l[:6], setup) or l[6] >= 3000 + floor or late(l),
        'locator click': lambda l: l[0] >= 3000 + floor or spent(l[1:], events) or late(l),
        'locator click, first in a task and a document': lambda l: spent(l[:6], setup) or l[6] >= 3000 + floor or spent(l[7:], events) or late(l),
        'screenshot': lambda l: spent(l, 20000),
        'goto, up to the navigation': lambda l: spent(l[:3], setup) or spent(l[3:], 10000) or late(l),
        **{f'pressSequentially, {n} characters': (lambda l: late(l) if cap is not None else spent(l, 5000 + events)) for n in TYPED},
    }


TODAY = {
    'click at a point': (3, lambda l: spent(l, 3000)),
    'click at a point, first in a task': (6, lambda l: spent(l, 3000)),
    'locator read': (1, lambda l: l[0] >= 3000),
    'locator read, first in a task and a document': (7, lambda l: spent(l, 3000)),
    'locator click': (4, lambda l: l[0] >= 3000 or spent(l[1:], 3000)),
    'locator click, first in a task and a document': (10, lambda l: spent(l[:7], 3000) or spent(l[7:], 3000)),
    'screenshot': (5, lambda l: any(x >= 10000 for x in l)),
    'goto, up to the navigation': (5, lambda l: spent(l, 10000)),
    # a character is a focus check and a key down and up, 50 ms apart; the whole in 5 s whatever the caller asks
    **{f'pressSequentially, {n} characters': (3 * n, (lambda n: lambda l: sum(l) + 50 * (n - 1) >= 5000)(n)) for n in TYPED},
}
WIDE, NARROW = proposed(20000, 10000, 15000, 25000), proposed(8000, 5000, 10000, None)
print('\n## an action on a hidden tab, one burner per core: how often a limit ends it\n')
print('| action | commands | trials | today | proposed: setup 20 s, reply 10 s, events 15 s, 25 s in all | smaller: setup 8 s, reply 5 s, events 10 s, no cap |')
print('|---|---|---|---|---|---|')
for name, (n, today) in TODAY.items():
    every = list(trials(n))
    cell = lambda rule: (lambda hit: f"{hit} ({100 * hit / len(every):.2f}%, one in {'never' if not hit else round(len(every) / hit)})")(sum(1 for l in every if rule(l)))
    print(f'| {name} | {n} | {len(every)} | {cell(today)} | {cell(WIDE[name])} | {cell(NARROW[name])} |')

# a press that took 3 s or more, or got no answer in 30 s, in any hosted pass that ran with the service's setup (the
# -bare passes, without focus emulation, apart): was the click in the page when the round read its counter afterwards
print('\n## presses of 3 s or more, every hosted pass with the service\'s setup: did the click reach the page\n')
print('| pass | cell | round | press, ms | release, ms | the page\'s click counter afterwards |')
print('|---|---|---|---|---|---|')
rounds = {}
for path in sorted(glob.glob(os.path.join(HERE, 'macos/run-*/*.jsonl.gz'))):
    if '-bare' in os.path.basename(path):
        continue
    for text in gzip.open(path, 'rt'):
        r = json.loads(text)
        if r['kind'] == 'sample' and r['cmd'] in ('click-press', 'click-release', 'click-verify'):
            rounds.setdefault((os.path.relpath(path, HERE), r['cell'], r['round']), {})[r['cmd']] = r
shown = lambda r: 'not sent' if r is None else f"{r['ms']:.0f}" if r['ok'] else 'no answer in 30 s'
tally = {}
presses = 0
for (path, cell, number), d in sorted(rounds.items()):
    press, verify = d.get('click-press'), d.get('click-verify')
    if press is None or cell == 'active':
        continue
    presses += 1
    if press['ok'] and press['ms'] < 3000:
        continue
    seen = 'not read' if verify is None or not verify['ok'] else 'the click' if verify.get('landed') else 'no click'
    key = ('answered late' if press['ok'] else 'no answer', seen)
    tally[key] = tally.get(key, 0) + 1
    print(f"| {path} | {cell} | {number} | {shown(press)} | {shown(d.get('click-release'))} | {seen} |")
print(f'\n{presses} presses to tabs other than the one in front; of those above: ' + ', '.join(f'{n} {a}, {b}' for (a, b), n in sorted(tally.items())))
