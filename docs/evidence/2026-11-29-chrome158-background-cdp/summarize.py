# #610: one run's samples.jsonl as tables. Run with -I.
#   python3 -I summarize.py <samples.jsonl> [--states] [--slow <ms>]
# Per cell and command: n, failures, the latency's median, 90th and 99th percentile and maximum (ms), and how many
# samples took 250 ms and 1 s or more. --states prints each page's own account of its state at every probe;
# --slow lists every sample at or over the given latency.
import gzip, json, sys

path = sys.argv[1]
flags = sys.argv[2:]
rows = [json.loads(line) for line in (gzip.open(path, 'rt') if path.endswith('.gz') else open(path))]
CELLS = ['active', 'inactive', 'win2', 'win2-inactive', 'minimized', 'minimized-inactive', 'hang', 'other']
CMDS = ['evaluate', 'dom-query', 'locator-query', 'locator-attr', 'click-move', 'click-press', 'click-release', 'click-verify', 'frames-2', 'wheel', 'screenshot']


def pct(sorted_values, q):
    if not sorted_values:
        return float('nan')
    i = min(len(sorted_values) - 1, max(0, round(q * (len(sorted_values) - 1))))
    return sorted_values[i]


def table(kind, title):
    picked = [r for r in rows if r['kind'] == kind]
    if not picked:
        return
    print(f'\n## {title}\n')
    print('| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |')
    print('|---|---|---|---|---|---|---|---|---|---|')
    for cell in CELLS + ['churn']:
        for cmd in CMDS:
            mine = [r for r in picked if r['cell'] == cell and r['cmd'] == cmd]
            if not mine:
                continue
            ms = sorted(r['ms'] for r in mine)
            failed = sum(1 for r in mine if not r['ok'])
            print(f"| {cell} | {cmd} | {len(ms)} | {failed} | {pct(ms, .5):.1f} | {pct(ms, .9):.1f} | {pct(ms, .99):.1f} | {ms[-1]:.1f} | "
                  f"{sum(1 for v in ms if v >= 250)} | {sum(1 for v in ms if v >= 1000)} |")


meta = next((r for r in rows if r['kind'] == 'meta'), {})
end = next((r for r in rows if r['kind'] == 'end'), {})
# the reduced reproduction's rows (repro-run.mjs): the extension's own two rows and its tabs' renderers
if any(r['kind'] == 'repro' for r in rows):
    about = next((r for r in rows if r['kind'] == 'repro-meta'), {})
    r = next(r for r in rows if r['kind'] == 'repro')
    print(f"# {r.get('label')} (the reduced reproduction, {about.get('version')}, {about.get('platform')}): front {about.get('front')}, background {about.get('back')}")
    if r.get('exception'):
        print('exception:', r['exception'])
    if r.get('result'):
        print('\n| tab | n | median ms | p95 ms | max ms | >=250 ms | >=1 s |')
        print('|---|---|---|---|---|---|---|')
        for tab in ('front', 'background'):
            v = r['result'][tab]
            print(f"| {tab} | {v['n']} | {v['median ms']} | {v['p95 ms']} | {v['max ms']} | {v['>= 250 ms']} | {v['>= 1 s']} |")
    for key, tab in (('back', 'background'), ('front', 'front')):
        p = (r.get('renderers') or {}).get(key) or {}
        task = p.get('task') or {}
        print(f"renderer of the {tab} tab: pid {p.get('pid')}, ps priority {p.get('pri')} nice {p.get('nice')} (later {p.get('priLater')}, {p.get('niceLater')}), {p.get('cpuSeconds')} s of CPU in its spin"
              + (f"; taskinfo via {task.get('via')}: " + ' | '.join(task.get('lines', [])) if task else ''))
    print(f"all renderers then (ps priority, nice, kind): {(r.get('renderers') or {}).get('all')}; the extension's run took {r.get('seconds')} s")
    sys.exit(0)
print(f"# {meta.get('label')} ({meta.get('chrome')}, setup {meta.get('setup')}): {len(rows)} rows, ended ok={end.get('ok')}")
for r in rows:
    if r['kind'] == 'fatal':
        print('FATAL', r['message'][:600])
    if r['kind'] == 'detach':
        print('DETACH', json.dumps(r))
table('sample', 'Rounds')
table('dwell', 'Dwell')
table('churn', 'Churn (a new tab each time: created, attached, navigated, driven at once, closed)')
opens = [r for r in rows if r['kind'] == 'churn-open']
if opens:
    done = [r for r in opens if r.get('ok')]
    print(f'\nchurn: {len(done)} of {len(opens)} tabs opened and driven; ' + '; '.join(
        f"{key[:-2]} median {pct(sorted(r[key] for r in done if key in r), .5):.0f} ms, max {max([r[key] for r in done if key in r] or [0]):.0f} ms"
        for key in ('createMs', 'attachMs', 'navigateMs', 'loadMs', 'closeMs')))
    for r in opens:
        if not r.get('ok'):
            print(f"churn {r['i']} failed: {r.get('error')}")

clicks = [r for r in rows if r['kind'] == 'sample' and r['cmd'] == 'click-verify']
if clicks:
    print('\nclicks the page saw, per cell: ' + ', '.join(
        f"{cell} {sum(1 for r in clicks if r['cell'] == cell and r.get('landed'))}/{sum(1 for r in clicks if r['cell'] == cell)}" for cell in CELLS
        if any(r['cell'] == cell for r in clicks)))
changes = [r for r in rows if r['kind'] == 'window-change']
if changes:
    by = {}
    for r in changes:
        key = (r['cell'], r['cmd'], r['activeIs'], r['cMap'])
        by[key] = by.get(key, 0) + 1
    print('\nwindow changes (cell, after command, active window, third window): ' + '; '.join(f'{k} x{v}' for k, v in by.items()))
else:
    print('\nwindow changes: none')

fix_rows = [r for r in rows if r['kind'] == 'fix']
if fix_rows:
    print('\n## Fixes (a created, inactive tab; each remedy applied, four clicks, then 10 samples)\n')
    print('| remedy | applied | frames in 2 s | command | n | failed | p50 | max | >=250 ms |')
    print('|---|---|---|---|---|---|---|---|---|')
    notes = {r['fix']: r for r in rows if r['kind'] == 'fix-summary'}
    order = []
    for r in fix_rows:
        if r['fix'] not in order:
            order.append(r['fix'])
    for fix in order:
        for cmd in ['evaluate', 'click-move', 'frames-2', 'screenshot', 'click-pipelined']:
            mine = [r for r in fix_rows if r['fix'] == fix and r['cmd'] == cmd]
            if not mine:
                continue
            ms = sorted(r['ms'] for r in mine)
            note = notes.get(fix, {})
            print(f"| {fix} | {note.get('applied')} | {note.get('frames')} | {cmd} | {len(ms)} | {sum(1 for r in mine if not r['ok'])} | {pct(ms, .5):.1f} | "
                  f"{ms[-1]:.1f} | {sum(1 for v in ms if v >= 250)} |")
    for fix in order:
        note = notes.get(fix, {})
        print(f"fix {fix}: clicks seen {note.get('clicks')}, first window still active {note.get('activeIsFirst')}, its title {note.get('firstWindowTitle')!r}")
    for r in rows:
        if r['kind'] == 'fix-note':
            print(f"fix {r['fix']}: screencast frames received {r.get('framesSeen')}")

shots = [r for r in rows if r['kind'] == 'sample' and r['cmd'] == 'screenshot']
if shots:
    print('\nscreenshots by route, per cell: ' + '; '.join(
        f"{cell} " + ', '.join(f"{via} {sum(1 for r in shots if r['cell'] == cell and r.get('via') == via)}" for via in ('screencast', 'capture', 'none')
                               if any(r['cell'] == cell and r.get('via') == via for r in shots))
        for cell in CELLS if any(r['cell'] == cell for r in shots)))
two = [r for r in rows if r['kind'] == 'sample' and r['cmd'] == 'frames-2']
if two:
    print('two-frame waits cut at the 5 s cap, per cell: ' + ', '.join(
        f"{cell} {sum(1 for r in two if r['cell'] == cell and r.get('capped'))}/{sum(1 for r in two if r['cell'] == cell)}" for cell in CELLS
        if any(r['cell'] == cell for r in two)))

for r in rows:
    if r['kind'] == 'capture-build':
        print(f"\ncapture build {r['extension']}: {r['has']}")
    if r['kind'] == 'capture':
        if r.get('ok'):
            print(f"capture {r['when']} {r['cell']}: started; track settings {r.get('settings')}")
        else:
            print(f"capture {r['when']} {r['cell']}: NOT started; step {r.get('step')}; Chrome said: {r.get('error')}")
    if r['kind'] == 'capture-popup':
        print(f"chrome.action.openPopup(): ok={r.get('ok')} {r.get('error', '')}")
    if r['kind'] == 'capture-list':
        print(f"chrome.tabCapture.getCapturedTabs(): {r.get('list')}")
arranged = [r for r in rows if r['kind'] == 'arrange']
if arranged:
    print(f"\narrangement {arranged[0]['arrangement']}: held at every check: {all(r['held'] for r in arranged if r['when'] != 'after-press')}")
    for r in arranged:
        seen = '; '.join(f"{w['owner']} {w['w']:.0f}x{w['h']:.0f}+{w['x']:.0f}+{w['y']:.0f}" for w in r['onScreen'])
        print(f"  {r['when']}: held={r['held']} ({r['why']}); cover {r['cover']}; Chrome says win2's window is {r['win2'].get('windowState')}; on screen front to back: {seen}")
for r in rows:
    if r['kind'] == 'press-test':
        print(f"press test ({r['arrangement']}): the page saw the click: {r['clickSeen']}; the arrangement after it: held={r['held']} ({r['why']})")

procs = [r for r in rows if r['kind'] == 'processes']
for r in procs:
    kinds = {}
    for p in r['list']:
        key = (p['type'], p['ni'], p.get('pri'), tuple(p['threadNice']))
        kinds[key] = kinds.get(key, 0) + 1
    print(f"processes {r['when']}: " + '; '.join(f'{k[0]} nice {k[1]} pri {k[2]} threads {list(k[3])} x{v}' for k, v in sorted(kinds.items(), key=str)))

for r in rows:
    if r['kind'] == 'cellproc':
        task = r.get('task') or {}
        print(f"renderer of {r['cell']} ({r['when']}): pid {r['pid']} of {r.get('renderers')} renderers, ps priority {r.get('pri')} nice {r.get('ni')}"
              f" (after its spin: {r.get('priAfterSpin')}, {r.get('niAfterSpin')}); spin answered in {r.get('spinMs')} ms with {r.get('cpuSeconds')} s of CPU"
              + (f"; taskinfo via {task.get('via')}: " + ' | '.join(task.get('lines', [])) if task else ''))
    if r['kind'] == 'policy':
        if 'error' in r:
            print(f"policy read failed: {r['error']}")
            continue
        page = r.get('policyPage') or {}
        print(f"chrome://policy: {page.get('policyRows')} rows shown; " + ('; '.join(' / '.join(row) for row in page.get('rows', [])) or 'none of the two policies')
              + (f"; page error {page['error']}" if 'error' in page else ''))
        for name, window in zip(('ForceForegroundPriorityForUrls', 'ForceForegroundPriorityForAllTabs'), page.get('windows') or []):
            if window:
                print(f"chrome://policy text after {name}: " + ' / '.join(window[1:]))
        print(f"chrome://prefs-internals, the list's pref: {(r.get('profilePrefs') or {}).get('urls')}")
        print(f"chrome://management begins: {r.get('management')}")

if '--states' in flags:
    print('\n## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)\n')
    print('| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |')
    print('|---|---|---|---|---|---|---|---|')
    for r in rows:
        if r['kind'] == 'state':
            if r.get('ok'):
                print(f"| {r['when']} | {r['cell']} | {r['vis']} | {r['focus']} | {r['raf']} | {r.get('rafAt')} | {r['ticks']} | {r['elapsed']} |")
            else:
                print(f"| {r['when']} | {r['cell']} | FAILED {r.get('error')} | | | | | {r.get('ms')} |")
    for r in rows:
        if r['kind'] == 'hunt':
            print(f"hunt: {r['cmd']} ({r['method']}) answered ok={r['ok']} in {r['ms']:.1f} ms")
    for r in rows:
        if r['kind'] == 'state' and r['when'].startswith('after') and r.get('ok'):
            print(f"visibility log {r['cell']}: {r['visLog']} lifecycle {r['life']}")
    for r in rows:
        if r['kind'] == 'windows' and 'active' in r:
            print(f"windows {r['when']}: active {r['active']}; " + '; '.join(f"{k} {r[k]['id']} {r[k]['map']} {r[k]['width']}x{r[k]['height']}+{r[k]['x']}+{r[k]['y']} {r[k]['wm']}" for k in 'ABC'))

if '--slow' in flags:
    limit = float(flags[flags.index('--slow') + 1])
    print(f'\n## Samples at or over {limit:.0f} ms\n')
    for r in rows:
        if r['kind'] in ('sample', 'dwell') and r['ms'] >= limit:
            where = f"round {r['round']} gap {r['gap']}" if r['kind'] == 'sample' else f"dwell i {r['i']} wait {r['wait']} second {r.get('second')}"
            print(f"{r['at']} {r['cell']} {r['cmd']} {r['ms']:.0f} ms ok={r['ok']} {where} {r.get('error', '')}")
