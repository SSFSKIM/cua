# #610 (ruling 1314): the Linux priority probe's rows (prio-linux.mjs) as a table. Run with -I.
#   python3 -I prio-table.py linux/prio-*.jsonl
# Per run and kind of page: when the tab's renderer was lowered to nice 5 (kBestEffort on Linux), in seconds after the
# tab was created, and whether a DevTools session that then attached, turned focus emulation on and sent commands
# changed the nice value of a renderer that was at 5 when it attached.
import json, os, sys

print('| run | page | trials | lowered to nice 5 at, s | at nice 5 when the session attached | of those, still 5 after it | the page says |')
print('|---|---|---|---|---|---|---|')
held = lowered_before = 0
for path in sys.argv[1:]:
    trials = [json.loads(line) for line in open(path)]
    label = next((r['label'] for r in trials), os.path.basename(path))
    for page in ('plain', 'hang'):
        mine = [r for r in trials if r['kind'] == 'trial' and r['page'] == page]
        if not mine:
            continue
        at, before, after, says = [], 0, 0, set()
        for r in mine:
            events = dict(r['events'])
            down = next((ms for ms, nice in r['nice'] if nice == 5 and ms > 0), None)
            # the value at the attach, and whether any change came after it
            current = None
            for ms, nice in r['nice']:
                if ms <= events['attached']:
                    current = nice
            later = [nice for ms, nice in r['nice'] if ms > events['attached']]
            if down is not None and down <= events['attached']:
                at.append(down / 1000)
            if current == 5:
                before += 1
                after += 0 if later else 1
            says.add(r['state'])
        lowered_before += before
        held += after
        when = f'{min(at):.2f} to {max(at):.2f}' if at else 'not lowered'
        if at and len(at) < len(mine):
            when += f' ({len(at)} of {len(mine)})'
        print(f"| {label} | {page} | {len(mine)} | {when} | {before} | {after} | {', '.join(sorted(says))} |")
print(f'\n{held} of {lowered_before} renderers that were at nice 5 when the session attached stayed at 5 through the attach, focus emulation and the commands.')
