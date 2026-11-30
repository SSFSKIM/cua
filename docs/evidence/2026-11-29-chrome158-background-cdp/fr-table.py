# #610 (ruling 1314): the tables of the hosted run with the reproduction, the loading voter and the policies. Run with -I.
#   python3 -I fr-table.py macos/run-<id>-fr1 macos/run-<id>-fr2 ...
# Per pass (one Chrome launch) and cell: every command of the rounds (the churn's for cell churn), with the standing
# of the renderer the cell's tab ran in as the pass read it after its rounds (measure.mjs --map-cells): ps's priority,
# and taskinfo's role and suppression lines where the tool answered. Then what Chrome showed of the two policies, and
# the reproduction extension's own rows.
import glob, gzip, json, os, re, sys

CELLS = ['active', 'inactive', 'hang', 'other', 'churn']


def rows_of(path):
    return [json.loads(line) for line in (gzip.open(path, 'rt') if path.endswith('.gz') else open(path))]


def pct(values, q):
    return values[min(len(values) - 1, int(q * len(values)))]


def task_words(task):
    """taskinfo's lines that say the role and the suppression, shortened"""
    if not task or not task.get('lines'):
        return 'none' if task else ''
    keep = [l for l in task['lines'] if re.search(r'role|sup|darwin|bg', l, re.I) and not re.search(r'thread', l, re.I)]
    return '; '.join(dict.fromkeys(keep[:8]))


passes, repros = [], []
for d in sys.argv[1:]:
    runner = os.path.basename(d.rstrip('/'))
    for path in sorted(glob.glob(os.path.join(d, '*.jsonl.gz')) + glob.glob(os.path.join(d, '*.jsonl'))):
        rows = rows_of(path)
        (repros if any(r['kind'] == 'repro' for r in rows) else passes).append((runner, rows))

print('## commands per pass and cell, ms\n')
print('| runner | pass | cell | n | median | p95 | max | 250 ms or more | 1 s or more | no answer in 30 s | renderer: ps priority | taskinfo |')
print('|---|---|---|---|---|---|---|---|---|---|---|---|')
for runner, rows in passes:
    label = next((r['label'] for r in rows), '?')
    procs = {r['cell']: r for r in rows if r['kind'] == 'cellproc'}
    for cell in CELLS:
        mine = [r for r in rows if (r['kind'] == 'churn' if cell == 'churn' else r['kind'] == 'sample' and r['cell'] == cell and r.get('phase') != 'frames')]
        if not mine:
            continue
        ms = sorted(r['ms'] for r in mine)
        p = procs.get(cell, {})
        print(f"| {runner} | {label} | {cell} | {len(ms)} | {pct(ms, .5):.1f} | {pct(ms, .95):.1f} | {ms[-1]:.0f} | {sum(1 for v in ms if v >= 250)} ({100 * sum(1 for v in ms if v >= 250) / len(ms):.1f}%) | "
              f"{sum(1 for v in ms if v >= 1000)} | {sum(1 for r in mine if not r['ok'])} | {p.get('pri', '')} | {task_words(p.get('task'))} |")

shown = [(runner, rows) for runner, rows in passes if any(r['kind'] == 'policy' for r in rows)]
if shown:
    print('\n## what Chrome showed of the two policies at each pass\'s end\n')
    print('| runner | pass | chrome://policy, the rows of the two policies | the list\'s pref (chrome://prefs-internals) | chrome://management begins |')
    print('|---|---|---|---|---|')
    for runner, rows in shown:
        label = next((r['label'] for r in rows), '?')
        r = next(r for r in rows if r['kind'] == 'policy')
        if 'error' in r:
            print(f"| {runner} | {label} | not read: {r['error']} | | |")
            continue
        page = r.get('policyPage') or {}
        policy_rows = [row for row in page.get('rows', []) if 'Not set.' not in row[:3]]
        text = '; '.join(' / '.join(row) for row in policy_rows) or ('none set' if 'rows' in page else f"not read: {page.get('error')}")
        pref = (r.get('profilePrefs') or {}).get('urls')
        management = r.get('management')
        words = next((w for w in management if 'manage' in w.lower()), management) if isinstance(management, list) else management
        print(f"| {runner} | {label} | {text} | {json.dumps(pref)} | {words} |")

if repros:
    print('\n## the reduced reproduction (repro-ext/): its own two rows, ms\n')
    print('| runner | pass | tab | n | median | p95 | max | 250 ms or more | 1 s or more | its renderer: ps priority | taskinfo |')
    print('|---|---|---|---|---|---|---|---|---|---|---|')
    for runner, rows in repros:
        label = next((r['label'] for r in rows), '?')
        r = next(r for r in rows if r['kind'] == 'repro')
        if not r.get('result'):
            print(f"| {runner} | {label} | no result: {r.get('exception')} | | | | | | | | |")
            continue
        for tab, key in (('front', 'front'), ('background', 'back')):
            v, proc = r['result'][tab], (r.get('renderers') or {}).get(key) or {}
            print(f"| {runner} | {label} | {tab} | {v['n']} | {v['median ms']} | {v['p95 ms']} | {v['max ms']:.0f} | {v['>= 250 ms']} | {v['>= 1 s']} | {proc.get('pri', '')} | {task_words(proc.get('task'))} |")
