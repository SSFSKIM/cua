# #610: adds a run-owned extension id to a run's own native-messaging manifests. Run with -I.
#   python3 -I allow-origin.py <extension id> <manifest>...
import json, sys
origin = 'chrome-extension://' + sys.argv[1] + '/'
for path in sys.argv[2:]:
    manifest = json.load(open(path))
    if origin not in manifest['allowed_origins']:
        manifest['allowed_origins'].append(origin)
    with open(path, 'w') as f:
        json.dump(manifest, f, indent=2)
        f.write('\n')
