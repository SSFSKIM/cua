# #610: carries a hosted run's rows out through its log, the only thing a ci-kit gate leaves. Run with -I. (#610's
# pack-log.py, copied unchanged for #626 from docs/evidence/2026-11-29-chrome158-background-cdp on branch 610-preflight.)
#   python3 -I pack-log.py pack <samples.jsonl> <label>     prints CUA610-DATA lines (gzip, base64) and a CUA610-END line
#   python3 -I pack-log.py pack-file <file> <name>          prints CUA610-FILE lines (base64) and a CUA610-FEND line
#   python3 -I pack-log.py unpack <log file> <out dir>      writes <label>.jsonl for every run packed in the log, and every file
# The log is public. The rows hold fixture data only (loopback URLs, tab ids, timings, this run's process list);
# the one field dropped is the throwaway profile's extension instance id.
import base64, gzip, hashlib, json, os, re, sys

mode = sys.argv[1]
if mode == 'pack':
    path, label = sys.argv[2:4]
    rows = []
    for line in open(path):
        row = json.loads(line)
        row.pop('info', None)
        rows.append(json.dumps(row, separators=(',', ':')))
    packed = gzip.compress(('\n'.join(rows) + '\n').encode(), 9, mtime=0)
    text = base64.b64encode(packed).decode()
    for n, at in enumerate(range(0, len(text), 3000)):
        print(f'CUA610-DATA {label} {n} {text[at:at + 3000]}')
    print(f'CUA610-END {label} {len(rows)} {hashlib.sha256(packed).hexdigest()}')
elif mode == 'pack-file':
    path, name = sys.argv[2:4]
    data = open(path, 'rb').read()
    text = base64.b64encode(data).decode()
    for n, at in enumerate(range(0, len(text), 3000)):
        print(f'CUA610-FILE {name} {n} {text[at:at + 3000]}')
    print(f'CUA610-FEND {name} {len(data)} {hashlib.sha256(data).hexdigest()}')
elif mode == 'unpack':
    log, out = sys.argv[2:4]
    os.makedirs(out, exist_ok=True)
    chunks, ends = {}, {}
    for line in open(log, errors='replace'):
        m = re.search(r'CUA610-DATA (\S+) (\d+) (\S+)', line)
        if m:
            chunks.setdefault(m.group(1), {})[int(m.group(2))] = m.group(3)
        m = re.search(r'CUA610-END (\S+) (\d+) ([0-9a-f]{64})', line)
        if m:
            ends[m.group(1)] = (int(m.group(2)), m.group(3))
    bad = 0
    for label, parts in sorted(chunks.items()):
        packed = base64.b64decode(''.join(parts[i] for i in sorted(parts)))
        rows, digest = ends.get(label, (None, None))
        if hashlib.sha256(packed).hexdigest() != digest:
            print(label + ': the packed bytes do not match the hash in the log')
            bad += 1
            continue
        data = gzip.decompress(packed)
        with open(os.path.join(out, label + '.jsonl'), 'wb') as f:
            f.write(data)
        count = data.count(b'\n')
        print(f'{label}: {count} rows (the log says {rows})')
    files, fends = {}, {}
    for line in open(log, errors='replace'):
        m = re.search(r'CUA610-FILE (\S+) (\d+) (\S+)', line)
        if m:
            files.setdefault(m.group(1), {})[int(m.group(2))] = m.group(3)
        m = re.search(r'CUA610-FEND (\S+) (\d+) ([0-9a-f]{64})', line)
        if m:
            fends[m.group(1)] = m.group(3)
    for name, parts in sorted(files.items()):
        data = base64.b64decode(''.join(parts[i] for i in sorted(parts)))
        if hashlib.sha256(data).hexdigest() != fends.get(name):
            print(name + ': the bytes do not match the hash in the log')
            bad += 1
            continue
        with open(os.path.join(out, os.path.basename(name)), 'wb') as f:
            f.write(data)
        print(f'{name}: {len(data)} bytes')
    sys.exit(1 if bad or not (chunks or files) else 0)
else:
    sys.exit('usage: pack-log.py pack <samples.jsonl> <label> | unpack <log file> <out dir>')
