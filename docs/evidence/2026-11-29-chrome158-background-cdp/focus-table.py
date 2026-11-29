# #610 follow-up: focus-linux.mjs's trials as a Markdown table. Run with -I.
#   python3 -I focus-table.py <trials.jsonl[.gz]>
# Per focus emulation, action and window: trials, how many began from the arrangement as made, in how many the window
# took the focus, in how many a minimized window was restored, and in how many the page saw the click.
import gzip, json, sys

path = sys.argv[1]
rows = [json.loads(line) for line in (gzip.open(path, 'rt') if path.endswith('.gz') else open(path))]
meta = next((r for r in rows if r['kind'] == 'meta'), {})
print(f"{meta.get('browser')}, {meta.get('rounds')} rounds; ended: {any(r['kind'] == 'end' for r in rows)}\n")
print('| focus emulation | action | window | trials | arranged before | took the focus | restored from minimized | the page saw a click |')
print('|---|---|---|---|---|---|---|---|')
trials = [r for r in rows if r['kind'] == 'trial']
for emulation in (False, True):
    for action in ('evaluate', 'moved', 'click'):
        for window in ('covered', 'minimized'):
            mine = [r for r in trials if r['emulation'] == emulation and r['action'] == action and r['window'] == window]
            if not mine:
                continue
            n = len(mine)
            restored = f"{sum(1 for r in mine if r['restored'])} of {n}" if window == 'minimized' else ''
            print(f"| {'on' if emulation else 'off'} | {action} | {window} | {n} | {sum(1 for r in mine if r['arranged'])} | "
                  f"{sum(1 for r in mine if r['tookFocus'])} of {n} | {restored} | {sum(1 for r in mine if r['clickSeen'])} of {n} |")
