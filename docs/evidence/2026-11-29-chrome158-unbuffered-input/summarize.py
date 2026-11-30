#!/usr/bin/env python3
# #620: the tables of measure.mjs's rows.
#   python3 -I summarize.py <samples.jsonl>
import json
import statistics
import sys

rows = [json.loads(line) for line in open(sys.argv[1])]


def stats(values):
    values = sorted(v for v in values if v is not None)
    if not values:
        return '-'
    return f"{statistics.median(values):.1f} (max {values[-1]:.1f})"


def of(label, kind, **match):
    return [r for r in rows if r['label'] == label and r['kind'] == kind and all(r.get(k) == v for k, v in match.items())]


hidden = [l for l in dict.fromkeys(r['label'] for r in rows if r['mode'] == 'hidden')]
if hidden:
    print('## A hidden tab (a tab the host created), origin/main\'s service against the fix\'s')
    print()
    print('Medians in ms, maxima in brackets. "later clicks" leaves out each tab\'s first click, which lands while the tab still draws at full rate.')
    print()
    print('| pass | frames in 2 s, before / after | later clicks: move | later clicks: whole click | clicks reached, in order | wheel scroll: whole / wheel event | drag: whole / moves | DOM events | after the host\'s detach: move | person\'s window unchanged |')
    print('|---|---|---|---|---|---|---|---|---|---|')
    for label in hidden:
        frames = {r['when']: r['raf'] for r in of(label, 'frames')}
        clicks = of(label, 'click', phase='clicks')
        later = clicks[1:]
        again = of(label, 'click', phase='after-reattach')
        every = clicks + again
        reached = sum(1 for r in every if r['ok'] and r['reached'])
        ordered = sum(1 for r in every if r['page'] == ['pointermove', 'mousedown', 'mouseup', 'click'])
        sc = of(label, 'scroll')[0]
        wheel = next((e['ms'] for e in sc['events'] if e['type'] == 'mouseWheel'), None)
        dr = of(label, 'drag')[0]
        moves = [e['ms'] for e in dr['events'] if e['type'] == 'mouseMoved']
        dom = of(label, 'dom-events')[0]
        person = of(label, 'person')[0]
        same = person['before'] == person['after']
        print(f"| {label} | {frames.get('before')} / {frames.get('after')} | {stats([r['move'] for r in later])} | {stats([r['ms'] for r in later])} "
              f"| {reached} / {ordered} of {len(every)} | {sc['ms']:.1f} / {wheel if wheel is None else round(wheel, 1)} (moved {sc['moved']}) "
              f"| {dr['ms']:.1f} / {', '.join(f'{m:.1f}' for m in moves)} ({dr['dragMoves']} seen) | {dom['count']} {dom['methods'] or ''} "
              f"| {', '.join(f'{r['move']:.1f}' for r in again)} | {'yes' if same else 'NO: ' + json.dumps(person)} |")
    print()
    print('The tab\'s readying at its first attach, and after the host\'s detach (the commands the service sent before the next click\'s events):')
    print()
    for label in hidden:
        print(f"- {label}: attach `{' '.join(of(label, 'attach')[0]['sent'])}`; reattach `{' '.join(of(label, 'reattach')[0]['sentBeforeFirstEvent'])}` (host: {of(label, 'host-detach')[0]['error']})")

show = [l for l in dict.fromkeys(r['label'] for r in rows if r['mode'] == 'show')]
for label in show:
    print()
    print(f"## The person's own tab, showing ({label})")
    print()
    print(f"- attach: `{' '.join(of(label, 'attach')[0]['sent'])}`")
    for when in dict.fromkeys(r['when'] for r in of(label, 'frames')):
        samples = [r for r in of(label, 'frames') if r['when'] == when]
        print(f"- frames in 2 s, {when}: {', '.join(str(r['raf']) for r in samples)} ({samples[0]['vis']}, focus {samples[0]['focus']})")
    for r in of(label, 'shot'):
        where = 'in the whole window' if r.get('note') else 'in the viewport'
        print(f"- screenshot {r['step']} against {r['vs']}: {r['count']} pixels differ {where}"
              + (f", box {r['box']}" if r.get('box') else '') + (f"; expected: {r['expected']}" if r.get('expected') else '')
              + (f" ({r['note']})" if r.get('note') else ''))
    c = of(label, 'click')[0]
    s = of(label, 'scroll')[0]
    print(f"- click: {c['ms']:.1f} ms, move {c['move']} ms, page counted {c['clicks']}; scroll: {s['ms']:.1f} ms, scrollTop {s['scrollTop']}")
    p = of(label, 'person')[0]
    print(f"- person's window before {p['before']}, after {p['after']}")
framed = [l for l in dict.fromkeys(r['label'] for r in rows if r['mode'] == 'frame')]
if framed:
    print()
    print('## A hidden tab whose content is a cross-origin iframe: coordinate clicks into the iframe, the first one the tab\'s first action')
    print()
    print('| pass | out of process | first click: move / whole | later clicks: move | later clicks: whole | clicks the iframe counted / in order | person\'s window unchanged |')
    print('|---|---|---|---|---|---|---|')
    for label in framed:
        info = of(label, 'frame')[0]
        clicks = of(label, 'click', phase='frame')
        first, later = clicks[0], clicks[1:]
        reached = sum(1 for r in clicks if r['ok'] and r['reached'])
        ordered = sum(1 for r in clicks if r['page'] == ['pointermove', 'mousedown', 'mouseup', 'click'])
        person = of(label, 'person')[0]
        print(f"| {label} | {info['outOfProcess']} | {first['move']} / {first['ms']:.1f} | {stats([r['move'] for r in later])} | {stats([r['ms'] for r in later])} "
              f"| {reached} / {ordered} of {len(clicks)} | {'yes' if person['before'] == person['after'] else 'NO'} |")
    print()
    print('Commands the service sent to the frame\'s session before the first click, and during it:')
    print()
    for label in framed:
        first = of(label, 'click', phase='frame')[0]
        later = sum(len(r.get('toFrame', [])) for r in of(label, 'click', phase='frame')[1:])
        print(f"- {label}: before `{' '.join(of(label, 'frame')[0]['sentToFrame']) or '(none)'}`; during the first click "
              f"`{' '.join(first.get('toFrame', [])) or '(none)'}`; during the later clicks, {later} commands")
for r in rows:
    if r['kind'] == 'error':
        print(f"\nERROR in {r['label']}: {r['error']}")
