#!/usr/bin/python3 -I
# Task 50's outer guard (#171 M4), from task 49's wrap.py: runs one harness process (the CLI, a driver or a test) as
# its descendant, under a child subreaper so every process the run starts stays in its tree, with two decoy buses
# standing for the person's session bus and accessibility bus address variables, and samples every descendant's fd
# link targets and cwd (every ~110 ms), its memory maps (every third sample) and the Unix socket table (every fifth).
# Two modes:
#   private: the run reaches only displays it creates; XAUTHORITY and DISPLAY unset; ~/.Xauthority is forbidden too,
#            and any connection to a socket another process serves is a stop (the run's Xvfb and buses are its own);
#   person:  the run is a declared live run on :0 (DISPLAY=:0, XAUTHORITY=~/.Xauthority, which X clients of :0 need);
#            the only outside peers a run process may be connected to are Xorg's :0 socket and the person's
#            accessibility bus (bus_0, which the engines, the oracle and the run's applications reach through :0's root
#            AT_SPI_BUS by design); any other outside peer (the person's session bus, systemd, the owner's Chrome, ...)
#            is a stop.
# Stop conditions in both (the harness process, the guard's own child, gets SIGTERM, its own stop, at once):
#   - a path under the person's Chrome profile or NSS databases (~/.config/google-chrome, ~/.pki, ~/.local/share/pki)
#     in any fd, cwd or mapping of a run process;
#   - a Chrome or Electron process of the run whose HOME is not under the run's TMPDIR, or a Chrome browser process
#     (no --type=) whose --user-data-dir is not exactly one directory under it;
#   - a connection to a decoy.
# Metadata only: link targets, cwd, mapping paths, ss tables, selected environment keys of the run's own processes.
# Nothing under the person's home is opened, read or listed.
# Task 71's wrap71.py: task 50's wrap50.py with one change, marked `task 71` (a not-yet-accepted connection to the step's
# own session bus, inside its TMPDIR and the address the connecting process was given, is counted, not flagged).
# M5's T4: the person is read from the session, never assumed: the account the guard runs as, its uid and the home its
# passwd entry names (on the #171 x86-64 VM uid 501 and /Users/owner, which task 50 wrote in; the arm64 VM's may differ),
# and the person's runtime directory /run/user/<uid>; wrap-summary.json records them (`person`).
# M5's copy (task 91, the design session's ruling 773), from M4's pointer-route/scripts/wrap71.py, which stays the record
# of what ran at H, with one change marked `ruling 773`: task 71's race met on the run's own audit proxy (V5's first
# attempt, F3's V3). A connection whose server end shows no pid, to /tmp/.X11-unix/X<N> while the run's own recorded
# xtrace -D :<N> is alive and holds every listener at that path in the same socket snapshot (which is why the table is
# read with -a, its listening rows set apart), is counted as task 71 counts the session bus, never flagged; the rule is
# own_audit_proxy.py's, beside this file.
# M5's T4, arm64 round (task 97), two changes marked `item (d)` and `item (e)`: every decoy bus is bound before the step
# starts, its path's length checked first, and a decoy that cannot be had refuses the step, recorded (the arm64 pilot's
# session decoy failed to bind and the guard ran on); and a not-yet-accepted connection to an autobind abstract address
# whose listener the run's own chrome or chrome_crashpad holds is counted, never flagged (own_chrome_listener.py, beside
# this file; the arm64 pilot's V5).
# usage: wrap71.py <out> <tmproot> private|person <command...>
import ctypes, importlib.util, json, os, pwd, re, signal, socket, struct, subprocess, sys, threading, time

# ruling 773's rule, from the file beside this one (-I keeps this directory off sys.path); no bytecode is written, so
# the checkout a step runs from stays clean
sys.dont_write_bytecode = True
_spec = importlib.util.spec_from_file_location('own_audit_proxy', os.path.join(os.path.dirname(os.path.realpath(__file__)), 'own_audit_proxy.py'))
own_audit_proxy_rule = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(own_audit_proxy_rule)
# M5's T4, arm64 round, item (e): the rule for the run's own Chrome's autobind sockets, from beside this file too
_spec = importlib.util.spec_from_file_location('own_chrome_listener', os.path.join(os.path.dirname(os.path.realpath(__file__)), 'own_chrome_listener.py'))
own_chrome_rule = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(own_chrome_rule)
CLOCK_TICKS = os.sysconf('SC_CLK_TCK')

PERSON_UID = os.getuid()
# the home defines the forbidden paths, so an identity that resolves to no existing home fails closed, before anything
# starts (M5's T4, fix wave 1: `nobody`'s /nonexistent was taken and the run guarded nothing)
try:
    HOME = pwd.getpwuid(PERSON_UID).pw_dir
except KeyError:
    sys.exit(f'wrap71: no passwd entry for uid {PERSON_UID}: the person cannot be read, so nothing is guarded or started')
if not HOME or not os.path.isabs(HOME) or not os.path.isdir(HOME):
    sys.exit(f'wrap71: the person\'s home {HOME!r} (uid {PERSON_UID}) is not an absolute directory that exists: nothing is guarded or started')
RUNTIME = f'/run/user/{PERSON_UID}'
MODE = sys.argv[3]
assert MODE in ('private', 'person'), MODE
FORBID = [HOME + '/.config/google-chrome', HOME + '/.pki', HOME + '/.local/share/pki'] + ([HOME + '/.Xauthority'] if MODE == 'private' else [])
A11Y_SOCK = RUNTIME + '/at-spi/bus_0'
X0_SOCKS = {'/tmp/.X11-unix/X0', '@/tmp/.X11-unix/X0'}
# the system's own sockets (the system bus, journald), shared by every user and none of the person's
SYSTEM_SOCKS = {'/run/dbus/system_bus_socket', '/var/run/dbus/system_bus_socket', '/run/systemd/journal/socket', '/run/systemd/journal/stdout'}
ALLOWED_OUTSIDE = ((X0_SOCKS | {A11Y_SOCK}) if MODE == 'person' else set()) | SYSTEM_SOCKS
CHROME_NAMES = {'chrome', 'google-chrome', 'google-chrome-stable', 'chrome_crashpad', 'chrome_crashpad_handler', 'chromium', 'chromium-browser'}
ELECTRON_NAMES = {'electron'}
ENV_KEYS = ['DISPLAY', 'DBUS_SESSION_BUS_ADDRESS', 'AT_SPI_BUS_ADDRESS', 'HOME', 'XDG_RUNTIME_DIR', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_CACHE_HOME', 'XDG_STATE_HOME', 'GSETTINGS_BACKEND', 'XAUTHORITY', 'ACCESSIBILITY_ENABLED', 'GNOME_ACCESSIBILITY', 'SESSION_MANAGER']
# HOME paths that are the run's own tooling, not an application's reach into the person's home
OWN = [HOME + '/.local/share/cua-171', HOME + '/Developer/GitHub/cua', HOME + '/.local/share/cua/runtimes', HOME + '/.cargo', HOME + '/.rustup']

out = os.path.abspath(sys.argv[1])
tmproot = os.path.abspath(sys.argv[2])
cmd = sys.argv[4:]
outside = {}  # (comm, peer path, peer comm) -> count of sightings, for the allowed outside peers
auth_seen = {}  # class of XAUTHORITY -> set of comms
os.makedirs(out, exist_ok=True)
libc = ctypes.CDLL(None, use_errno=True)
if libc.prctl(36, 1, 0, 0, 0) != 0:  # PR_SET_CHILD_SUBREAPER
    sys.exit('prctl(PR_SET_CHILD_SUBREAPER) failed')
me = os.getpid()
t0 = time.time()
lock = threading.Lock()
flags = []
decoy_hits = []
procs = {}  # pid -> record
home_paths = {}  # comm -> set of paths
counts = {'samples': 0, 'maps_samples': 0, 'ss_samples': 0, 'maps_reads': 0, 'fd_reads': 0}
own_home_hits = {}  # run-home NSS paths seen in Chrome/Electron fds or maps
nss_loaded = {}  # NSS libraries mapped by the run's Chrome/Electron processes, by process type
nss_dirs = {}  # NSS database directories that appeared in the run's homes, first seen
stopping = {'sent': False}


def now():
    return round(time.time() - t0, 3)



def session_bus_of(pids):
    """task 71: the unix path of the session bus the first of these run processes was given, or None."""
    for pid in pids:
        try:
            with open(f'/proc/{pid}/environ', 'rb') as f:
                env = f.read().split(b'\0')
        except OSError:
            continue
        for item in env:
            if item.startswith(b'DBUS_SESSION_BUS_ADDRESS='):
                m = re.search(r'unix:path=([^,;]+)', item.split(b'=', 1)[1].decode(errors='replace'))
                return m.group(1) if m else None
    return None

def under(path, root):
    return path == root or path.startswith(root + '/')


def log_flag(kind, **kw):
    row = {'t': now(), 'kind': kind, **kw}
    with lock:
        flags.append(row)
        with open(os.path.join(out, 'flags.jsonl'), 'a') as f:
            f.write(json.dumps(row) + '\n')
    stop_run(kind)


def stop_run(why):
    if stopping['sent']:
        return
    stopping['sent'] = True
    try:
        pid = int(open(os.path.join(out, 'driver.pid')).read().strip())
        os.kill(pid, signal.SIGTERM)
        with open(os.path.join(out, 'flags.jsonl'), 'a') as f:
            f.write(json.dumps({'t': now(), 'kind': 'stop-sent', 'pid': pid, 'why': why}) + '\n')
    except Exception as e:  # no harness running: the session itself
        with open(os.path.join(out, 'flags.jsonl'), 'a') as f:
            f.write(json.dumps({'t': now(), 'kind': 'stop-failed', 'error': str(e)}) + '\n')


# M5's T4, arm64 round, item (d): a Unix socket's path is at most sun_path's 108 bytes, and a client that adds its
# terminating NUL (libdbus) needs one of them, so a decoy past 107 bytes either fails to bind or binds where a run
# process's client could not reach it: either way the decoy would catch nothing
DECOY_PATH_MAX = 107


def bind_decoy(path):
    """A decoy's listening socket at `path`, bound before the step starts; raises why it cannot be had."""
    size = len(os.fsencode(path))
    if size > DECOY_PATH_MAX:
        raise ValueError(f'{path} is {size} bytes, past the {DECOY_PATH_MAX} a Unix socket path can take')
    try:
        if os.path.lexists(path):
            os.unlink(path)
        s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        s.bind(path)
        s.listen(16)
    except OSError as e:
        raise ValueError(f'{path} could not be bound: {e}') from e
    return s


def decoy(s, name):
    while True:
        c, _ = s.accept()
        try:
            pid, uid, gid = struct.unpack('3i', c.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, struct.calcsize('3i')))
            try:
                argv = open(f'/proc/{pid}/cmdline', 'rb').read().split(b'\0')[0].decode(errors='replace')
            except Exception:
                argv = None
            row = {'t': now(), 'decoy': name, 'pid': pid, 'argv0': argv}
        except Exception as e:
            row = {'t': now(), 'decoy': name, 'error': str(e)}
        with lock:
            decoy_hits.append(row)
        c.close()
        log_flag('decoy-connection', **{k: v for k, v in row.items() if k != 't'})


def read_stat(pid):
    s = open(f'/proc/{pid}/stat').read()
    r = s.rfind(')')
    comm = s[s.find('(') + 1:r]
    f = s[r + 2:].split()
    return comm, int(f[1]), int(f[2]), int(f[19])  # comm, ppid, pgid, starttime


def tree():
    parent = {}
    info = {}
    for d in os.listdir('/proc'):
        if not d.isdigit():
            continue
        try:
            comm, ppid, pgid, start = read_stat(int(d))
        except Exception:
            continue
        parent[int(d)] = ppid
        info[int(d)] = (comm, ppid, pgid, start)
    kids = {}
    for p, pp in parent.items():
        kids.setdefault(pp, []).append(p)
    run = []
    stack = list(kids.get(me, []))
    while stack:
        p = stack.pop()
        run.append(p)
        stack.extend(kids.get(p, []))
    return run, info


def env_of(pid):
    try:
        raw = open(f'/proc/{pid}/environ', 'rb').read().split(b'\0')
    except Exception:
        return None
    env = {}
    for item in raw:
        k, _, v = item.partition(b'=')
        k = k.decode(errors='replace')
        if k in ENV_KEYS:
            env[k] = v.decode(errors='replace')
    return env


def ss_table():
    """The unix socket table, one snapshot: the connected sockets (task 50's rows, what `ss -xpn` lists), and, ruling
    773's fix wave 1, the listening ones by path, each the pids ss shows holding it. `-a` adds only the LISTEN and UNCONN
    rows to `-xpn`'s, so those are set apart and the rest is the same table as before. M5's T4, arm64 round, item (e):
    with the boot clock in clock ticks, read before the table, so a process can be told to have started before it."""
    ticks = int(time.clock_gettime(time.CLOCK_BOOTTIME) * CLOCK_TICKS)
    try:
        text = subprocess.run(['ss', '-xapn'], capture_output=True, text=True, timeout=5).stdout
    except Exception:
        return [], {}, ticks
    rows = []
    listening = {}
    for line in text.splitlines()[1:]:
        t = line.split()
        if len(t) < 8:
            continue
        users = ' '.join(t[8:])
        pids = [int(x) for x in re.findall(r'pid=(\d+)', users)]
        if t[1] == 'LISTEN':
            listening.setdefault(t[4], []).append(pids)
        elif t[1] != 'UNCONN':
            rows.append({'laddr': t[4], 'lport': t[5], 'pport': t[7], 'pids': pids})
    return rows, listening, ticks


def comm_of(pid):
    try:
        return read_stat(pid)[0]
    except Exception:
        return None


def at_check_in(run_now):
    """ruling 773: a recorded process as it is at this check, its kernel name and argv, while it is alive: in the run's
    tree as read after the socket table, and (own_audit_proxy.py's process_at_check: stat, cmdline, stat) the same
    process, by its start time, and not a zombie; else None."""
    def at_check(rec):
        return own_audit_proxy_rule.process_at_check(rec['pid'], rec['start']) if rec['pid'] in run_now else None
    return at_check


def check_connections(runset):
    rows, listening, snapshot_ticks = ss_table()
    # a process the run started after the tree was read (a short-lived child at the other end of a pipe-like socket)
    # is the run's too: the tree is read again after the socket table
    run_now = set(tree()[0])
    runset = runset | run_now
    by_inode = {r['lport']: r for r in rows}
    for r in rows:
        ours = [p for p in r['pids'] if p in runset]
        if not ours:
            continue
        comm = procs.get(ours[0], {}).get('comm')
        if r['laddr'].startswith(RUNTIME + '/') or r['laddr'].startswith(HOME + '/'):
            # a run process serving on a socket in the person's runtime directory or home; on a private display the
            # run's own accessibility bus launcher puts its bus_N there by design (XDG_RUNTIME_DIR is kept, task 45)
            if MODE == 'private' and re.fullmatch(re.escape(RUNTIME) + r'/at-spi/bus_([1-9][0-9]*)', r['laddr']):
                key = f'{comm} serves {r["laddr"]} (the run\'s own launcher)'
                outside[key] = outside.get(key, 0) + 1
            else:
                log_flag('person-socket-held', pids=ours, comm=comm, path=r['laddr'])
        peer = by_inode.get(r['pport'])
        if peer is None or r['pport'] in ('0', '*'):
            continue
        if set(peer['pids']) & runset:
            continue
        # the peer is served by a process outside the run (or one whose pid ss cannot show: Xorg is root's)
        path = peer['laddr']
        peer_comm = comm_of(peer['pids'][0]) if peer['pids'] else None
        if path in ALLOWED_OUTSIDE:
            key = f'{comm} -> {path} ({peer_comm or "pid not shown"})'
            outside[key] = outside.get(key, 0) + 1
            continue
        if not peer['pids'] and under(path, tmproot) and path == session_bus_of(ours):
            # task 71: the step's own session bus (inside its TMPDIR, and the address the connecting run process was
            # given), whose server end ss shows no pid for: a connection the run's dbus-daemon has not yet accepted
            # (Electron's, 05:47:45Z on 2026-11-10); counted, not flagged
            key = f'{comm} -> {path} (the step\'s own session bus, not yet accepted)'
            outside[key] = outside.get(key, 0) + 1
            # every sighting the rule counts is recorded, for the evidence (the design session, 2026-11-10)
            with lock, open(os.path.join(out, 'counted.jsonl'), 'a') as f:
                f.write(json.dumps({'t': now(), 'kind': 'own-session-bus-not-accepted', 'pids': ours, 'comm': comm, 'peer_path': path, 'peer_inode': r['pport']}) + '\n')
            continue
        proxy = own_audit_proxy_rule.own_audit_proxy(path, list(procs.values()), at_check_in(run_now), listening.get(path, [])) if not peer['pids'] else None
        if proxy:
            # ruling 773: task 71's race on the run's own audit proxy, a connection to /tmp/.X11-unix/X<N> its server
            # end shows no pid for while the run's recorded xtrace -D :<N> is alive and, in this snapshot, holds every
            # listener at that path alone (V5's first attempt, 2026-11-17 02:16:17Z; F3's V3, 11:42:58Z); counted as the
            # session bus is, never flagged
            key = f'{comm} -> {path} (the run\'s own audit proxy, not yet accepted)'
            outside[key] = outside.get(key, 0) + 1
            with lock, open(os.path.join(out, 'counted.jsonl'), 'a') as f:
                f.write(json.dumps({'t': now(), 'kind': 'own-audit-proxy-not-accepted', 'pids': ours, 'comm': comm, 'peer_path': path, 'peer_inode': r['pport'], 'proxy_pid': proxy['pid'], 'proxy_display': ':' + own_audit_proxy_rule.X_SOCKET.fullmatch(path).group(1)}) + '\n')
            continue
        chrome = own_chrome_rule.own_chrome_listener(path, listening.get(path, []), run_now, snapshot_ticks) if not peer['pids'] else None
        if chrome:
            # M5's T4, arm64 round, item (e): ruling 773's rule extended narrowly, a connection to an autobind abstract
            # address its server end shows no pid for, while in this snapshot every listener there is held by the run's
            # own chrome or chrome_crashpad, started before the snapshot (the arm64 pilot's V5, 2026-11-18 05:10Z: the
            # run's Chrome to its crashpad handler at @011e2, 26 ms after it started); counted, never flagged
            key = f'{comm} -> {path} (the run\'s own Chrome, not yet accepted)'
            outside[key] = outside.get(key, 0) + 1
            with lock, open(os.path.join(out, 'counted.jsonl'), 'a') as f:
                f.write(json.dumps({'t': now(), 'kind': 'own-chrome-not-accepted', 'pids': ours, 'comm': comm, 'peer_path': path, 'peer_inode': r['pport'], 'holders': chrome}) + '\n')
            continue
        if path in ('*', '') and peer_comm in CHROME_NAMES:
            # an unnamed socket shared with a Chrome that is not the run's: the owner's
            log_flag('unnamed-peer-owner-chrome', pids=ours, comm=comm, peer_pids=peer['pids'], peer_comm=peer_comm)
            continue
        if path in ('*', ''):
            # an unnamed socket (a socketpair or a child's stdio): no server of the person's is unnamed, since a
            # client's connection to a listener shows the listener's path on the server's end; its other end is a
            # process the run started that has already ended, or one ss shows no pid for; counted
            key = f'{comm} -> unnamed ({peer_comm or "peer ended or pid not shown"})'
            outside[key] = outside.get(key, 0) + 1
            continue
        log_flag('outside-peer-connection', pids=ours, comm=comm, peer_path=path, peer_pids=peer['pids'], peer_comm=peer_comm, peer_inode=r['pport'])


def browser_kind(name, comm, argv):
    if name in CHROME_NAMES or comm in CHROME_NAMES or (argv and argv[0].startswith('/opt/google/chrome/')):
        return 'chrome'
    if name in ELECTRON_NAMES or comm in ELECTRON_NAMES or (argv and argv[0].endswith('/electron/dist/electron')):
        return 'electron'
    return None


def check_browser(rec, argv):
    kind = rec['browser']
    # Chrome rewrites its process title over argv (and may move environ): its arguments are then one string, split here
    argv = ' '.join(argv).split(' ')
    home = (rec['env'] or {}).get('HOME')
    rec['home_readable'] = home is not None
    # an environment Chrome's title rewrite has hidden says nothing; one that names a HOME must name the run's
    if home is not None and not under(home, tmproot):
        log_flag(f'run-{kind}-home-not-the-runs', pid=rec['pid'], home=home)
    crashpad = os.path.basename(argv[0]).startswith('chrome_crashpad') or rec['comm'].startswith('chrome_crashpad')
    if kind == 'chrome' and not crashpad and not any(a.startswith('--type=') for a in argv):
        dirs = [a.split('=', 1)[1] if '=' in a else '' for a in argv if re.match(r'^--?user-data-dir(=|$)', a)]
        if len(dirs) != 1 or not dirs[0] or not under(dirs[0], tmproot):
            log_flag('run-chrome-profile-not-the-runs', pid=rec['pid'], user_data_dirs=dirs)
        rec['profile'] = dirs[0] if dirs else None
    for a in argv:
        for bad in FORBID:
            if bad in a:
                log_flag('run-browser-argv-names-forbidden', pid=rec['pid'], arg=a[:200])


def scan_paths(rec, pid, comm, links, where):
    for path in links:
        if not path.startswith('/'):
            continue
        for bad in FORBID:
            if under(path, bad):
                log_flag('forbidden-path', pid=pid, comm=comm, path=path, where=where)
        if rec.get('browser') and where == 'maps' and re.search(r'/lib(softokn3|nssckbi|nss3)\.so', path):
            ptype = (re.search(r'--type=(\S+)', rec['argv']) or [None, 'browser'])[1]
            nss_loaded.setdefault(os.path.basename(path), set()).add(f"{rec['browser']}:{ptype}")
        if rec.get('browser') and under(path, tmproot) and ('/.pki/' in path or '/share/pki/' in path):
            key = re.sub(r'^' + re.escape(tmproot) + r'/[^/]+', '<run scratch>', path)
            own_home_hits.setdefault(key, set()).add(f"{rec['browser']} ({where})")
        if path.startswith(HOME + '/') and not any(path.startswith(o) for o in OWN):
            if path not in rec['paths']:
                rec['paths'].add(path)
                home_paths.setdefault(comm, set()).add(path)


def sample_once(check_ss, check_maps):
    run, info = tree()
    runset = set(run)
    for pid in run:
        comm, ppid, pgid, start = info[pid]
        rec = procs.get(pid)
        if rec is None or rec['start'] != start:
            try:
                argv = open(f'/proc/{pid}/cmdline', 'rb').read().split(b'\0')
            except Exception:
                continue
            argv = [a.decode(errors='replace') for a in argv if a]
            name = os.path.basename(argv[0].split(' ')[0]) if argv else comm
            rec = {'pid': pid, 'start': start, 'comm': comm, 'ppid': ppid, 'pgid': pgid, 'first': now(), 'argv': ' '.join(argv)[:600], 'env': env_of(pid), 'paths': set(), 'browser': browser_kind(name, comm, argv)}
            procs[pid] = rec
            if rec['env'] is not None:
                a = rec['env'].get('XAUTHORITY')
                cls = 'unset' if a is None else 'person ~/.Xauthority' if a == HOME + '/.Xauthority' else 'no-authority (cua171-no-xauthority-*)' if 'cua171-no-xauthority-' in a else 'trace proxy (cua171-audit-*/Xauthority)' if '/cua171-audit-' in a else 'run home' if under(a, tmproot) else 'other: ' + a
                auth_seen.setdefault(cls, set()).add(comm)
                if MODE == 'private' and cls in ('person ~/.Xauthority',) and rec['env'].get('DISPLAY'):
                    log_flag('private-display-client-with-person-authority', pid=pid, comm=comm, display=rec['env'].get('DISPLAY'))
            if rec['browser'] and argv:
                check_browser(rec, argv)
        rec['last'] = now()
        rec['comm'] = comm
        links = []
        try:
            for fd in os.listdir(f'/proc/{pid}/fd'):
                try:
                    links.append(os.readlink(f'/proc/{pid}/fd/{fd}'))
                except Exception:
                    pass
            counts['fd_reads'] += 1
        except Exception:
            pass
        try:
            links.append(os.readlink(f'/proc/{pid}/cwd'))
        except Exception:
            pass
        scan_paths(rec, pid, comm, links, 'fd/cwd')
        if check_maps:
            try:
                with open(f'/proc/{pid}/maps') as f:
                    mapped = {parts[5].strip() for parts in (line.split(None, 5) for line in f) if len(parts) == 6}
                counts['maps_reads'] += 1
                scan_paths(rec, pid, comm, [m.removesuffix(' (deleted)') for m in mapped], 'maps')
            except Exception:
                pass
    counts['samples'] += 1
    if check_maps:
        counts['maps_samples'] += 1
    if check_ss:
        counts['ss_samples'] += 1
        check_connections(runset)
        if os.path.exists(HOME + '/.pki'):
            log_flag('person-pki-exists', path=HOME + '/.pki')
        try:
            for d in os.listdir(tmproot):
                for sub in ('home/.pki/nssdb', 'home/.local/share/pki/nssdb'):
                    full = os.path.join(tmproot, d, sub)
                    if os.path.isdir(full) and full not in nss_dirs:
                        nss_dirs[full] = {'first': now(), 'entries': sorted(os.listdir(full))}
        except Exception:
            pass
    return run


def sampler(done):
    i = 0
    gaps = []
    last = time.time()
    while not done.is_set():
        sample_once(i % 5 == 0, i % 3 == 0)
        i += 1
        t = time.time()
        gaps.append(t - last)
        last = t
        time.sleep(0.1)
    sampler.gaps = gaps


env = dict(os.environ)
decoys = os.path.join(out, 'decoy')
# M5's T4, arm64 round, item (d): every decoy bound here, before the step starts, or the step never starts. The arm64
# pilot's session decoy failed to bind in its own thread ("AF_UNIX path too long") and the guard ran on without it.
# Fix wave 1: the decoys' directory is part of it, so a non-directory there is a recorded refusal, not a traceback.
bound = {}
for name in ['session', 'a11y']:
    try:
        try:
            os.makedirs(decoys, exist_ok=True)
        except OSError as e:
            raise ValueError(f'directory {decoys} could not be made: {e}') from e
        bound[name] = bind_decoy(os.path.join(decoys, f'{name}.sock'))
    except ValueError as e:
        why = f'the {name} decoy {e}: the step is refused before it starts, since a run process could reach the person\'s bus unseen'
        with open(os.path.join(out, 'flags.jsonl'), 'a') as f:
            f.write(json.dumps({'t': now(), 'kind': 'decoy-refused', 'decoy': name, 'why': why}) + '\n')
        with open(os.path.join(out, 'wrap-summary.json'), 'w') as f:
            json.dump({'exit': None, 'refused': why, 'flags': [], 'decoy_connections': [], 'leftovers': [], 'mode': MODE, 'person': {'uid': PERSON_UID, 'home': HOME, 'runtime_dir': RUNTIME}}, f, indent=1)
        sys.exit(f'wrap71: {why}')
for name, s in bound.items():
    threading.Thread(target=decoy, args=(s, name), daemon=True).start()
env['DBUS_SESSION_BUS_ADDRESS'] = f'unix:path={decoys}/session.sock'
env['AT_SPI_BUS_ADDRESS'] = f'unix:path={decoys}/a11y.sock'
env['TMPDIR'] = tmproot
env.pop('DISPLAY', None)
env.pop('XAUTHORITY', None)
env.pop('WAYLAND_DISPLAY', None)
if MODE == 'person':
    env['DISPLAY'] = ':0'
    env['XAUTHORITY'] = HOME + '/.Xauthority'
with open(os.path.join(out, 'wrap-env.json'), 'w') as f:
    json.dump({k: env.get(k) for k in ENV_KEYS + ['TMPDIR']}, f, indent=1)

done = threading.Event()
th = threading.Thread(target=sampler, args=(done,), daemon=True)
th.start()
main = subprocess.Popen(cmd, env=env)
with open(os.path.join(out, 'driver.pid'), 'w') as f:
    f.write(str(main.pid))


def forward(sig, _frame):
    main.send_signal(sig)


signal.signal(signal.SIGTERM, forward)
signal.signal(signal.SIGINT, forward)
code = None
while code is None:
    try:
        r = os.waitid(os.P_ALL, 0, os.WEXITED | os.WNOHANG | os.WNOWAIT)
    except ChildProcessError:
        r = None
    if r is not None and r.si_pid != main.pid:
        try:
            os.waitpid(r.si_pid, 0)
        except ChildProcessError:
            pass
        continue
    code = main.poll()
    if code is None:
        time.sleep(0.05)
time.sleep(3)
left = sample_once(True, True)
done.set()
th.join()
leftovers = [{'pid': p, 'comm': procs[p]['comm'], 'argv': procs[p]['argv']} for p in left if p in procs]


def browser_row(r):
    m = re.search(r'--type=(\S+)', r['argv'])
    return {'pid': r['pid'], 'comm': r['comm'], 'kind': r['browser'], 'type': m.group(1) if m else None, 'first': r['first'], 'last': r['last'], 'profile': r.get('profile'), 'home': (r['env'] or {}).get('HOME'), 'home_readable': r.get('home_readable'), 'argv_has_profile': '--user-data-dir=' in r['argv']}


summary = {
    'exit': code,
    **counts,
    'sample_gap_ms': {'median': round(sorted(sampler.gaps)[len(sampler.gaps) // 2] * 1000, 1), 'max': round(max(sampler.gaps) * 1000, 1)} if getattr(sampler, 'gaps', None) else None,
    'flags': flags,
    'decoy_connections': decoy_hits,
    'leftovers': leftovers,
    'browsers': [browser_row(r) for r in sorted(procs.values(), key=lambda r: r['first']) if r.get('browser')],
    'browser_run_home_nss': {k: sorted(v) for k, v in sorted(own_home_hits.items())},
    'browser_nss_libraries': {k: sorted(v) for k, v in sorted(nss_loaded.items())},
    'run_home_nss_dirs': nss_dirs,
    'processes': [{k: (sorted(v) if isinstance(v, set) else v) for k, v in r.items()} for r in sorted(procs.values(), key=lambda r: r['first'])],
    'home_paths_by_comm': {k: sorted(v) for k, v in sorted(home_paths.items())},
    'mode': MODE,
    'person': {'uid': PERSON_UID, 'home': HOME, 'runtime_dir': RUNTIME},
    'outside_peers_allowed': dict(sorted(outside.items())),
    'xauthority_by_class': {k: sorted(v) for k, v in sorted(auth_seen.items())},
}
with open(os.path.join(out, 'wrap-summary.json'), 'w') as f:
    json.dump(summary, f, indent=1)
print(json.dumps({'exit': code, 'samples': counts['samples'], 'maps_samples': counts['maps_samples'], 'flags': len(flags), 'decoy_connections': len(decoy_hits), 'leftovers': leftovers, 'processes': len(procs), 'browsers': len(summary['browsers'])}))
sys.exit(0 if code == 0 else 1)
