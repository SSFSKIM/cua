# #610: checks a downloaded Chrome for Testing archive against the storage bucket's published object record
# (object.json beside it: size and MD5), and records its SHA-256. Run with -I by fetch-cft.sh.
#   python3 -I verify-archive.py <dest-dir> <version> <url> <archive name>      exit 0 when size and MD5 match
import base64, hashlib, json, os, sys

dest, version, url, name = sys.argv[1:5]
rec = json.load(open(os.path.join(dest, 'object.json')))
path = os.path.join(dest, name)
md5, sha = hashlib.md5(), hashlib.sha256()
with open(path, 'rb') as f:
    for chunk in iter(lambda: f.read(1 << 20), b''):
        md5.update(chunk)
        sha.update(chunk)
size = os.path.getsize(path)
want_md5 = base64.b64decode(rec['md5Hash']).hex()
ok = size == int(rec['size']) and md5.hexdigest() == want_md5
out = {'version': version, 'url': url, 'size': size, 'publishedSize': int(rec['size']), 'md5': md5.hexdigest(),
       'publishedMd5': want_md5, 'publishedCrc32c': rec.get('crc32c'), 'generation': rec.get('generation'),
       'updated': rec.get('updated'), 'sha256': sha.hexdigest(), 'matches': ok}
with open(os.path.join(dest, 'verify.json'), 'w') as f:
    json.dump(out, f, indent=1)
    f.write('\n')
print(json.dumps(out))
sys.exit(0 if ok else 1)
