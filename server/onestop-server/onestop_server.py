#!/usr/bin/env python3
"""OneStop Local server — run this on your laptop.

It keeps the one shared copy of the OneStop Local data and serves the Admin website.
The Customer and Business Android apps connect to it over Tailscale,
so a registration, booking or order made on the phone shows up in the Admin website, and the
admin's approvals show up on the phone.

    python3 onestop_server.py              # port 8787
    python3 onestop_server.py --port 9000
    python3 onestop_server.py --reset      # start again with no data
    python3 onestop_server.py --renumber   # give older accounts the new CUS-/BIZ- IDs

The terminal shows a live activity log: who connected (e.g. CUS-1001 (Aditi Verma)), who signed in or
out, and for every save what actually changed (new order, status change, approval, payment ...).

Needs only Python 3.8+ (no packages). Data is saved next to this file in onestop-data.txt.
"""
import argparse, base64, gzip, hmac, json, os, re, shutil, socket, subprocess, sys, threading, time
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse, parse_qs, unquote

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.join(HERE, 'admin')
DATA = os.environ.get('ONESTOP_DATA') or os.path.join(HERE, 'onestop-data.txt')
MAX_BODY = 25 * 1024 * 1024
OFFLINE_AFTER = 15          # seconds without any request before a device is reported as gone
LOCK = threading.Lock()
PRINT = threading.Lock()
STATE = {'version': 0, 'data': '', 'parsed': None}
STATS = {'saves': 0, 'conflicts': 0}
DEVICES = {}                # device key -> {app, dev, id, name, ip, seen, online}
APPS = {'customer': 'Customer app', 'business': 'Business app', 'admin': 'Admin website'}

# ---------------------------------------------------------------- output
COLOR = sys.stdout.isatty() and os.environ.get('NO_COLOR') is None
if COLOR and os.name == 'nt':
    os.system('')           # turns on colour codes in the Windows console


def c(code, s):
    return '\033[%sm%s\033[0m' % (code, s) if COLOR else s


GREEN, RED, CYAN, YELLOW, DIM, BOLD = '32', '31', '36', '33', '2', '1'


def out(tag, color, head, lines=()):
    with PRINT:
        print(c(DIM, time.strftime('%H:%M:%S')), c(color, tag.ljust(12)), head, flush=True)
        for l in lines:
            print(' ' * 22 + c(DIM, '• ') + l, flush=True)


# ---------------------------------------------------------------- data file
def load():
    if not os.path.exists(DATA):
        return
    with open(DATA, 'r', encoding='utf-8') as f:
        first = f.readline().strip()
        rest = f.read()
    try:
        STATE['version'] = int(first)
        STATE['data'] = rest
        STATE['parsed'] = parse(rest)
    except ValueError:
        print('! onestop-data.txt is not readable; starting empty (the old file is kept as onestop-data.bad)')
        shutil.copyfile(DATA, DATA + '.bad')


BACKUPS_KEPT = 7


def backup():
    """Once a day, before the first save, keep a copy of the data file (the last 7 days are kept)."""
    if not os.path.exists(DATA):
        return
    day = DATA + '.backup-' + time.strftime('%Y-%m-%d')
    if os.path.exists(day):
        return
    try:
        shutil.copyfile(DATA, day)
        folder, base = os.path.split(DATA)
        old = sorted(f for f in os.listdir(folder or '.') if f.startswith(base + '.backup-'))
        for f in old[:-BACKUPS_KEPT]:
            os.remove(os.path.join(folder, f))
    except OSError as e:
        print('! could not write the daily backup: %s' % e, flush=True)


def save():
    backup()
    tmp = DATA + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        f.write(str(STATE['version']) + '\n' + STATE['data'])
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, DATA)


def parse(text):
    try:
        d = json.loads(text) if text and text.strip() else None
        return d if isinstance(d, dict) else None
    except Exception:
        return None


# ---------------------------------------------------------------- who is who
def label_cust(d, cid):
    c_ = ((d or {}).get('customers') or {}).get(cid)
    return '%s (%s)' % (cid, c_['name']) if c_ else str(cid)


def label_biz(d, bid):
    b = ((d or {}).get('businesses') or {}).get(bid)
    return '%s (%s)' % (bid, b['name']) if b else str(bid)


def actor_label(info):
    app = APPS.get(info.get('app'), 'App')
    dev = info.get('dev') or info.get('ip')
    if info.get('app') == 'admin':
        return 'Admin', 'Admin website, device %s' % dev
    if info.get('id'):
        return '%s (%s)' % (info['id'], info.get('name') or '?'), '%s, device %s' % (app, dev)
    return '%s, not signed in' % app, 'device %s' % dev


def parse_who(header, ip):
    parts = [unquote(p) for p in (header or '').split('|')]
    if len(parts) < 4 or parts[0] not in APPS:
        return None
    return {'app': parts[0], 'dev': parts[1][:12], 'id': parts[2][:40], 'name': parts[3][:80], 'ip': ip}


def seen(info, ip):
    """Track a device; report connects, sign-ins and sign-outs."""
    if info is None:        # an older app that doesn't say who it is: track by address
        info = {'app': '', 'dev': '', 'id': '', 'name': '', 'ip': ip}
        key = 'ip:' + ip
    else:
        key = info['app'] + ':' + (info['dev'] or ip)
    now = time.time()
    with LOCK:
        old = DEVICES.get(key)
        DEVICES[key] = dict(info, seen=now, online=True)
    if old is None or not old.get('online'):
        if not info['app']:
            out('CONNECTED', GREEN, 'an app at %s (older version, can\'t tell who)' % ip)
        else:
            who, where = actor_label(info)
            out('CONNECTED', GREEN, c(BOLD, who) + c(DIM, '  · %s · %s' % (where, ip)))
        return info
    if info['app'] and old.get('id') != info['id']:
        if old.get('id'):
            who, where = actor_label(old)
            out('SIGNED OUT', YELLOW, c(BOLD, who) + c(DIM, '  · ' + where))
        if info['id']:
            who, where = actor_label(info)
            out('SIGNED IN', GREEN, c(BOLD, who) + c(DIM, '  · ' + where))
    return info


def watch_devices():
    while True:
        time.sleep(3)
        now = time.time()
        gone = []
        with LOCK:
            for k, d in DEVICES.items():
                if d.get('online') and now - d['seen'] > OFFLINE_AFTER:
                    d['online'] = False
                    gone.append(dict(d))
        for d in gone:
            if not d['app']:
                out('DISCONNECTED', RED, 'the app at %s' % d['ip'])
            else:
                who, where = actor_label(d)
                out('DISCONNECTED', RED, c(BOLD, who) + c(DIM, '  · %s · no contact for %d s (closed, asleep or off the network)' % (where, OFFLINE_AFTER)))


# ---------------------------------------------------------------- what changed in a save
def inr(n):
    try:
        return '₹%s' % format(int(n), ',')
    except Exception:
        return '₹%s' % n


def namer(d, actor):
    """Turns 'Aditi Verma placed order ...' into 'CUS-1001 (Aditi Verma) placed order ...'."""
    names = {}
    for cid, cu in (d.get('customers') or {}).items():
        names.setdefault(cu.get('name') or '', []).append(cid)
    for bid, b in (d.get('businesses') or {}).items():
        names.setdefault(b.get('name') or '', []).append(bid)
    names.pop('', None)
    if not names:
        return lambda s: s
    pick = {}
    for n, ids in names.items():
        pick[n] = actor.get('id') if actor.get('id') in ids else ids[-1]
    rx = re.compile('|'.join(re.escape(n) for n in sorted(names, key=len, reverse=True)))
    return lambda s: rx.sub(lambda m: '%s (%s)' % (pick[m.group(0)], m.group(0)), s)


def tx_index(d):
    return {t['id']: t for k in ('bookings', 'orders') for t in (d.get(k) or []) if isinstance(t, dict) and 'id' in t}


STATUS_WORDS = {'pending': 'requested', 'accepted': 'accepted', 'rejected': 'declined', 'in_progress': 'in progress',
                'ready': 'ready for pickup', 'out_for_delivery': 'out for delivery', 'completed': 'completed', 'cancelled': 'cancelled'}

BIZ_FIELDS = [('name', 'name'), ('owner', 'owner'), ('phone', 'contact number'), ('email', 'email'), ('address', 'address'),
              ('desc', 'description'), ('cap', 'bookings per slot'), ('hrs', 'opening hours'), ('logo', 'logo'),
              ('loc', 'locality'), ('cat', 'category')]
CUST_FIELDS = [('name', 'name'), ('phone', 'mobile number'), ('email', 'email'), ('loc', 'locality')]


def describe(old, new, actor):
    """A list of plain-English lines saying what this save changed."""
    if new is None:
        return ['cleared all data'] if old else ['saved an empty data file']
    if not old:
        n_c, n_b = len(new.get('customers') or {}), len(new.get('businesses') or {})
        return ['started the OneStop data file (%d customers, %d businesses)' % (n_c, n_b)]
    nm = namer(new, actor)
    lines = []

    # 1. the apps' own activity records (sign-ups, bookings, orders, approvals, reviews ...)
    old_ev = {e.get('id') for e in (old.get('events') or []) if isinstance(e, dict)}
    fresh = [e for e in (new.get('events') or []) if isinstance(e, dict) and e.get('id') not in old_ev]
    told_tx = set()
    for e in reversed(fresh):
        text = str(e.get('text', ''))
        lines.append(nm(text))
        told_tx.update(re.findall(r'\b(?:BK|OD|ORD)-\d+\b', text))

    # 2. new customers / businesses (also shown when the app didn't record an event)
    oc, nc = old.get('customers') or {}, new.get('customers') or {}
    ob, nb = old.get('businesses') or {}, new.get('businesses') or {}
    for cid in nc:
        if cid not in oc and not any(nc[cid].get('name', '\0') in l for l in lines):
            cu = nc[cid]
            lines.append('new customer %s, mobile %s' % (label_cust(new, cid), cu.get('phone', '?')))
    for bid in nb:
        if bid not in ob and not any(nb[bid].get('name', '\0') in l for l in lines):
            lines.append('new business %s registered, waiting for approval' % label_biz(new, bid))
    for cid in oc:
        if cid not in nc:
            lines.append('customer %s removed' % label_cust(old, cid))
    for bid in ob:
        if bid not in nb:
            lines.append('business %s removed' % label_biz(old, bid))

    # 3. profile / settings edits
    for cid, cu in nc.items():
        o = oc.get(cid)
        if not o:
            continue
        ch = [w for k, w in CUST_FIELDS if o.get(k) != cu.get(k)]
        if ch:
            lines.append('%s updated profile: %s' % (label_cust(new, cid), ', '.join(ch)))
        oa = [a.get('text') for a in (o.get('addresses') or [])]
        na = [a.get('text') for a in (cu.get('addresses') or [])]
        for a in cu.get('addresses') or []:
            if a.get('text') not in oa:
                lines.append('%s saved address "%s": %s' % (label_cust(new, cid), a.get('label', ''), a.get('text', '')))
        for a in o.get('addresses') or []:
            if a.get('text') not in na:
                lines.append('%s removed address "%s"' % (label_cust(new, cid), a.get('label', '')))
        orc, nrc = o.get('recent') or [], cu.get('recent') or []
        if nrc[:1] and nrc[:1] != orc[:1]:
            lines.append('%s opened the page of %s' % (label_cust(new, cid), label_biz(new, nrc[0])))
        of, nf = set(o.get('favs') or []), set(cu.get('favs') or [])
        for b in nf - of:
            lines.append('%s added %s to favourites' % (label_cust(new, cid), label_biz(new, b)))
        for b in of - nf:
            lines.append('%s removed %s from favourites' % (label_cust(new, cid), label_biz(new, b)))
        if o.get('status') != cu.get('status') and not any(cu.get('name', '\0') in l for l in lines):
            lines.append('customer %s is now %s' % (label_cust(new, cid), cu.get('status')))
    for bid, b in nb.items():
        o = ob.get(bid)
        if not o:
            continue
        who = label_biz(new, bid)
        ch = [w for k, w in BIZ_FIELDS if o.get(k) != b.get(k)]
        if ch:
            lines.append('%s updated business details: %s' % (who, ', '.join(ch)))
        if o.get('accepting') != b.get('accepting'):
            lines.append('%s %s new bookings and orders' % (who, 'resumed' if b.get('accepting') else 'paused'))
        od, ndl = o.get('delivery') or {}, b.get('delivery') or {}
        if od != ndl:
            if od.get('on') != ndl.get('on'):
                lines.append('%s turned delivery %s' % (who, 'on' if ndl.get('on') else 'off'))
            else:
                lines.append('%s changed delivery: fee %s, free over %s' % (who, inr(ndl.get('fee', 0)), inr(ndl.get('freeOver', 0)) if ndl.get('freeOver') else 'never'))
        if o.get('status') != b.get('status') and not any(b.get('name', '\0') in l for l in lines):
            lines.append('%s is now %s' % (who, b.get('status')))
        for kind in ('services', 'products'):
            oi = {i.get('id'): i for i in (o.get(kind) or [])}
            for it in b.get(kind) or []:
                p = oi.get(it.get('id'))
                if p and p.get('on') != it.get('on'):
                    lines.append('%s turned %s "%s" %s' % (who, kind[:-1], it.get('name'), 'on' if it.get('on') else 'off'))
                elif p and kind == 'products' and p.get('stock') != it.get('stock') and not told_tx and not fresh:
                    lines.append('%s set stock of "%s": %s → %s' % (who, it.get('name'), p.get('stock'), it.get('stock')))

    # 4. bookings and orders that moved without their own activity record
    ot, ntx = tx_index(old), tx_index(new)
    for tid, t in ntx.items():
        p = ot.get(tid)
        if p is None:
            if tid not in told_tx:
                lines.append('new %s %s: %s → %s, %s' % (t.get('kind', 'request'), tid, label_cust(new, t.get('custId')), label_biz(new, t.get('bizId')), inr(t.get('amount', 0))))
            continue
        if p.get('status') != t.get('status') and tid not in told_tx:
            lines.append('%s %s: %s → %s' % ('booking' if t.get('kind') == 'booking' else 'order', tid,
                                                  STATUS_WORDS.get(p.get('status'), p.get('status')), STATUS_WORDS.get(t.get('status'), t.get('status'))))
        if p.get('when') != t.get('when') and t.get('when') and tid not in told_tx:
            lines.append('booking %s moved to %s' % (tid, time.strftime('%d %b %H:%M', time.localtime(t['when'] / 1000))))

    # 5. money (simulated payments and refunds)
    op = {x.get('id') for x in (old.get('payments') or []) if isinstance(x, dict)}
    for x in reversed(new.get('payments') or []):
        if isinstance(x, dict) and x.get('id') not in op:
            if x.get('kind') == 'refund':
                lines.append('refund %s of %s to %s for %s' % (x.get('id'), inr(-x.get('amount', 0)), label_cust(new, x.get('custId')), x.get('refId')))
            elif x.get('kind') in ('booking', 'order'):
                lines.append('payment %s: %s paid %s to %s for %s by %s (simulated)' % (x.get('id'), label_cust(new, x.get('custId')), inr(x.get('amount', 0)), label_biz(new, x.get('bizId')), x.get('refId'), str(x.get('method') or '').upper() or '?'))
            else:
                lines.append('payment %s: %s %s (simulated)' % (x.get('id'), x.get('kind'), inr(x.get('amount', 0))))

    # 6. reviews: replies and moderation the events don't cover
    orv = {r.get('id'): r for r in (old.get('reviews') or []) if isinstance(r, dict)}
    for r in new.get('reviews') or []:
        p = orv.get(r.get('id'))
        if p and p.get('reply') != r.get('reply') and r.get('reply'):
            lines.append('%s replied to review %s: "%s"' % (label_biz(new, r.get('bizId')), r.get('id'), str(r.get('reply'))[:80]))

    # 7. admin settings
    os_, ns = old.get('settings') or {}, new.get('settings') or {}
    if os_.get('commissionPct') != ns.get('commissionPct') and not any('commission' in l.lower() for l in lines):
        lines.append('commission %s%% → %s%%' % (os_.get('commissionPct'), ns.get('commissionPct')))
    oc_ = {x.get('id') for x in old.get('categories') or []}
    nc_ = {x.get('id') for x in new.get('categories') or []}
    ol_ = {x.get('id') for x in old.get('localities') or []}
    nl_ = {x.get('id') for x in new.get('localities') or []}
    if (oc_ != nc_ or ol_ != nl_) and not any('categor' in l.lower() or 'localit' in l.lower() for l in lines):
        lines.append('categories/localities changed (%d categories, %d localities)' % (len(nc_), len(nl_)))

    # 8. notifications read
    onr = {x.get('id') for x in old.get('notifications') or [] if not x.get('read')}
    read = [x for x in new.get('notifications') or [] if x.get('read') and x.get('id') in onr]
    if read:
        to = read[0].get('to', '')
        whom = 'admin' if to == 'admin' else label_cust(new, to[2:]) if to.startswith('c:') else label_biz(new, to[2:]) if to.startswith('b:') else to
        lines.append('%s read %d notification%s' % (whom, len(read), '' if len(read) == 1 else 's'))

    if not lines:
        lines.append(quiet_change(old, new))
    return lines


def quiet_change(old, new):
    """Fallback: name the parts of the data that changed."""
    parts = []
    for k in sorted(set(old) | set(new)):
        if old.get(k) == new.get(k):
            continue
        if k in ('customers', 'businesses') and isinstance(new.get(k), dict):
            for i, x in (new.get(k) or {}).items():
                y = (old.get(k) or {}).get(i)
                if isinstance(x, dict) and isinstance(y, dict) and x != y:
                    f = sorted(f for f in set(x) | set(y) if x.get(f) != y.get(f))
                    parts.append('%s: %s' % (label_cust(new, i) if k == 'customers' else label_biz(new, i), ', '.join(f)))
        else:
            parts.append(k)
    if not parts:
        return 'saved again with no change'
    if all(p in ('progress', 'rev', 'reqs', 'epoch', 'v') for p in parts):
        return 'app bookkeeping only (%s)' % ', '.join(parts)
    return 'changed ' + '; '.join(parts)


# ---------------------------------------------------------------- security
# Both are off unless set, so the laptop + Tailscale setup works as before.
#   ONESTOP_ADMIN_PASSCODE  the browser asks for it before showing the Admin website (any user name)
#   ONESTOP_APP_KEY         the phone apps send it with every request (built into the APKs)
ADMIN_PASSCODE = os.environ.get('ONESTOP_ADMIN_PASSCODE', '')
APP_KEY = os.environ.get('ONESTOP_APP_KEY', '')
BEHIND_PROXY = os.environ.get('ONESTOP_BEHIND_PROXY', '').strip().lower() in ('1', 'yes', 'true')
MIN_PASSCODE, MIN_APP_KEY = 10, 24
MAX_FAILS, FAIL_WINDOW, LOCK_FOR = 10, 15 * 60, 15 * 60   # 10 wrong tries in 15 min locks that address for 15 min
FAILS = {}                  # client address -> {'times': [...], 'until': t}
FAILS_LOCK = threading.Lock()


def same(a, b):
    return hmac.compare_digest(a.encode('utf-8'), b.encode('utf-8'))


def secrets_problem():
    """Why the passcode / key settings are unsafe, or None if they are fine."""
    if APP_KEY and not ADMIN_PASSCODE:
        return 'ONESTOP_APP_KEY is set but ONESTOP_ADMIN_PASSCODE is not. Set both, or the Admin website cannot reach the data.'
    if ADMIN_PASSCODE and len(ADMIN_PASSCODE) < MIN_PASSCODE:
        return 'ONESTOP_ADMIN_PASSCODE must be at least %d characters.' % MIN_PASSCODE
    if APP_KEY and len(APP_KEY) < MIN_APP_KEY:
        return 'ONESTOP_APP_KEY must be at least %d characters.' % MIN_APP_KEY
    if APP_KEY and same(APP_KEY, ADMIN_PASSCODE):
        return 'ONESTOP_APP_KEY and ONESTOP_ADMIN_PASSCODE must be different (the app key is inside the APKs).'
    return None


def is_locked(ip):
    with FAILS_LOCK:
        e = FAILS.get(ip)
        return bool(e and e['until'] > time.time())


def note_failure(ip):
    """Count a wrong passcode or key. Returns True if this address is now locked out."""
    now = time.time()
    with FAILS_LOCK:
        if len(FAILS) > 5000:       # forget quiet addresses so the table can't grow without end
            for k in [k for k, e in FAILS.items() if e['until'] < now and not any(now - t < FAIL_WINDOW for t in e['times'])]:
                del FAILS[k]
        e = FAILS.setdefault(ip, {'times': [], 'until': 0})
        e['times'] = [t for t in e['times'] if now - t < FAIL_WINDOW] + [now]
        if len(e['times']) >= MAX_FAILS:
            e['times'], e['until'] = [], now + LOCK_FOR
            return True
    return False


# ---------------------------------------------------------------- HTTP
class Handler(SimpleHTTPRequestHandler):
    server_version = 'OneStopLocal/1.10'
    timeout = 60                # drop connections that go quiet (slow-client attacks)

    def __init__(self, *a, **k):
        super().__init__(*a, directory=SITE, **k)

    def log_message(self, fmt, *args):
        pass  # quiet; activity is printed by the log functions

    def who(self):
        ip = self.client_address[0]
        return seen(parse_who(self.headers.get('X-OneStop-Who'), ip), ip)

    def send_text(self, body, code=200, compress=False):
        b = body.encode('utf-8')
        zipped = compress and len(b) > 2048 and 'gzip' in (self.headers.get('Accept-Encoding') or '')
        if zipped:
            b = gzip.compress(b, 5)
        self.send_response(code)
        if zipped:
            self.send_header('Content-Encoding', 'gzip')
        self.send_header('Content-Type', 'text/plain; charset=utf-8')
        self.send_header('Content-Length', str(len(b)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(b)

    def end_headers(self):
        if not self.path.startswith('/api/'):
            self.send_header('Cache-Control', 'no-store' if ADMIN_PASSCODE else 'no-cache')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Referrer-Policy', 'no-referrer')
        if (self.headers.get('X-Forwarded-Proto') or '').lower() == 'https':
            self.send_header('Strict-Transport-Security', 'max-age=31536000')
        super().end_headers()

    def list_directory(self, path):
        self.send_error(404, 'Not found')   # never list the Admin website's folders
        return None

    def client_ip(self):
        # Anyone can send X-Real-IP, so it is only believed behind a host whose proxy overwrites it
        # (Railway does: set ONESTOP_BEHIND_PROXY=1 there). Otherwise the connection's own address is used.
        if BEHIND_PROXY:
            h = (self.headers.get('X-Real-IP') or '').strip()
            if h:
                return h[:64]
        return self.client_address[0]

    def deny(self, code, text, ask=False):
        b = text.encode('utf-8')
        self.send_response(code)
        if ask:
            self.send_header('WWW-Authenticate', 'Basic realm="OneStop Admin", charset="UTF-8"')
        self.send_header('Content-Type', 'text/plain; charset=utf-8')
        self.send_header('Content-Length', str(len(b)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(b)
        return False

    def passcode_given(self):
        """None if no passcode was sent, else whether it is right."""
        h = self.headers.get('Authorization') or ''
        if not h.startswith('Basic '):
            return None
        try:
            given = base64.b64decode(h[6:].strip(), validate=True).decode('utf-8').split(':', 1)[-1]
        except Exception:
            given = ''
        return bool(ADMIN_PASSCODE) and same(given, ADMIN_PASSCODE)

    def cross_site(self):
        """True if a browser says this request comes from another website (blocks forged requests)."""
        if (self.headers.get('Sec-Fetch-Site') or '').lower() == 'cross-site':
            return True
        origin = self.headers.get('Origin')
        return bool(origin) and urlparse(origin).netloc.lower() != (self.headers.get('Host') or '').lower()

    def allowed(self):
        """Admin pages need the passcode; /api/ needs the app key or the passcode. Sends the refusal itself."""
        if not ADMIN_PASSCODE and not APP_KEY:
            return True
        api = self.path.startswith('/api/')
        if api and urlparse(self.path).path == '/api/hello':
            return True             # "is this a OneStop server?" check; reveals nothing
        ip = self.client_ip()
        if is_locked(ip):
            return self.deny(429, 'Too many wrong passcodes from this address. Try again in 15 minutes.')
        ok = self.passcode_given()
        if ok is False:
            locked_now = note_failure(ip)
            out('WRONG PASSCODE', RED, 'for the Admin website from %s%s' % (ip, ' · address locked for 15 min' if locked_now else ''))
            time.sleep(1)           # slows down guessing
            return self.deny(429, 'Too many wrong passcodes from this address. Try again in 15 minutes.') if locked_now \
                else self.deny(401, 'Wrong passcode.', ask=True)
        if ok:
            if api and self.cross_site():
                return self.deny(403, 'Requests from other websites are not allowed.')
            return True
        if not api:
            return self.deny(401, 'OneStop Admin: passcode needed.', ask=True)
        if not APP_KEY:
            return True             # only the Admin website is locked; the apps don't need a key
        k = self.headers.get('X-OneStop-Key') or ''
        if k and same(k, APP_KEY):
            return True
        if k:
            if note_failure(ip):
                out('WRONG APP KEY', RED, 'from %s · address locked for 15 min' % ip)
        return self.deny(401, 'This app needs updating: it has no OneStop app key.')

    def do_HEAD(self):
        if not self.allowed():
            return
        return super().do_HEAD()

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, X-OneStop-Who, X-OneStop-Key')
        self.end_headers()

    def do_GET(self):
        if not self.allowed():
            return
        u = urlparse(self.path)
        if u.path in ('/api/version', '/api/state'):
            self.who()
        if u.path == '/api/version':
            with LOCK:
                return self.send_text(str(STATE['version']))
        if u.path == '/api/state':
            with LOCK:
                v, d = STATE['version'], STATE['data']
            return self.send_text(str(v) + '\n' + d, compress=True)
        if u.path == '/api/hello':
            return self.send_text('onestop-local')
        if u.path == '/':
            self.path = '/index.html'
        return super().do_GET()

    def do_POST(self):
        u = urlparse(self.path)
        if u.path != '/api/state':
            return self.send_text('not found', 404)
        if not self.allowed():
            return
        info = self.who() or {'app': '', 'dev': '', 'id': '', 'name': '', 'ip': self.client_address[0]}
        try:
            n = int(self.headers.get('Content-Length', '0') or 0)
        except ValueError:
            n = -1
        if n < 0:
            return self.send_text('bad length', 400)
        if n > MAX_BODY:
            return self.send_text('too large', 413)
        try:
            body = self.rfile.read(n).decode('utf-8')
        except (UnicodeDecodeError, OSError):
            return self.send_text('bad data', 400)
        if not body.strip() and (APP_KEY or ADMIN_PASSCODE):
            return self.send_text('empty save refused', 400)   # one request must never wipe the data
        if body.strip() and parse(body) is None:
            return self.send_text('bad data', 400)      # only a JSON object is ever saved
        expect = parse_qs(u.query).get('expect', [''])[0]
        with LOCK:
            if expect and expect != str(STATE['version']):
                STATS['conflicts'] += 1
                conflict = True
            else:
                conflict = False
                if body and not body.rstrip().endswith('}'):
                    return self.send_text('bad data', 400)
                old = STATE['parsed']
                new = parse(body)
                STATE['data'] = body
                STATE['parsed'] = new
                STATE['version'] += 1
                STATS['saves'] += 1
                save()
                v = STATE['version']
        who, where = actor_label(info) if info['app'] else ('app at ' + info['ip'], 'older version')
        if conflict:
            out('RETRY', YELLOW, c(DIM, '%s tried to save over older data; the app re-reads and saves again' % who))
            return self.send_text('conflict')
        try:
            lines = describe(old, new, info)
        except Exception as e:      # never let the log break saving
            lines = ['(could not describe this change: %s)' % e]
        if len(lines) == 1 and lines[0].startswith(('app bookkeeping only', 'saved again')):
            out('SAVED #%d' % v, DIM, c(DIM, '%s · %s' % (who, lines[0])))
        else:
            out('SAVED #%d' % v, CYAN, c(BOLD, who) + c(DIM, '  · %s · %d KB' % (where, len(body) // 1024)), lines)
        return self.send_text('yes:%d' % v)


# ---------------------------------------------------------------- --renumber
def renumber():
    """Older data used IDs like cu3 / b1x2y3: give every customer CUS-1xxx and every business BIZ-1xxx."""
    load()
    d = STATE['parsed']
    if not d:
        sys.exit('Nothing to renumber (no data yet).')
    seq = d.setdefault('seq', {})
    taken_c = {int(k[4:]) for k in d.get('customers', {}) if re.match(r'^CUS-\d+$', k)}
    taken_b = {int(k[4:]) for k in d.get('businesses', {}) if re.match(r'^BIZ-\d+$', k)}
    nxt_c, nxt_b = max(taken_c | {1000}) + 1, max(taken_b | {1000}) + 1
    ren = {}
    for k in sorted(d.get('customers', {}), key=lambda k: d['customers'][k].get('joined', 0)):
        if not re.match(r'^CUS-\d+$', k):
            ren[k] = 'CUS-%d' % nxt_c
            nxt_c += 1
    for k in sorted(d.get('businesses', {}), key=lambda k: d['businesses'][k].get('createdAt', 0)):
        if not re.match(r'^BIZ-\d+$', k):
            ren[k] = 'BIZ-%d' % nxt_b
            nxt_b += 1
    if not ren:
        print('All customers and businesses already have CUS-/BIZ- IDs.')
        return

    def fix(x):
        if isinstance(x, dict):
            return {ren.get(k, k): fix(v) for k, v in x.items()}
        if isinstance(x, list):
            return [fix(v) for v in x]
        if isinstance(x, str):
            if x in ren:
                return ren[x]
            if x[:2] in ('c:', 'b:') and x[2:] in ren:
                return x[:2] + ren[x[2:]]
        return x
    d = fix(d)
    seq['cust'] = nxt_c - 1000
    seq['biz'] = nxt_b - 1000
    d['seq'] = dict(d.get('seq', {}), cust=nxt_c - 1000, biz=nxt_b - 1000)
    shutil.copyfile(DATA, DATA + '.before-renumber')
    STATE['data'] = json.dumps(d, ensure_ascii=False, separators=(',', ':'))
    STATE['version'] += 1
    save()
    for a, b in ren.items():
        print('  %s -> %s' % (a, b))
    print('Renumbered %d accounts (backup: onestop-data.txt.before-renumber). Everyone signs in again once with their mobile number.' % len(ren))


# ---------------------------------------------------------------- start
def addresses(port):
    found = []
    try:
        ts = subprocess.run(['tailscale', 'ip', '-4'], capture_output=True, text=True, timeout=5).stdout.split()
        found += [('Tailscale', ip) for ip in ts if ip]
    except Exception:
        pass
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(('10.255.255.255', 1))
        lan = s.getsockname()[0]
        s.close()
        if not any(ip == lan for _, ip in found):
            found.append(('Wi-Fi / LAN', lan))
    except Exception:
        pass
    return found


def main():
    ap = argparse.ArgumentParser(description='OneStop Local server')
    ap.add_argument('--port', type=int, default=int(os.environ.get('PORT', '8787')))
    ap.add_argument('--host', default='0.0.0.0')
    ap.add_argument('--reset', action='store_true', help='clear all saved data and start empty')
    ap.add_argument('--renumber', action='store_true', help='give older customers/businesses CUS-/BIZ- IDs, then exit')
    a = ap.parse_args()
    if a.renumber:
        return renumber()
    problem = secrets_problem()
    if problem:
        sys.exit('Refusing to start: ' + problem)
    if not os.path.isdir(SITE):
        sys.exit('The admin folder is missing. Keep onestop_server.py next to the admin folder from the zip.')
    if a.reset and os.path.exists(DATA):
        os.replace(DATA, DATA + '.old')
        print('Saved data moved to onestop-data.txt.old; starting with no data.')
    load()
    srv = ThreadingHTTPServer((a.host, a.port), Handler)
    threading.Thread(target=watch_devices, daemon=True).start()
    print('\nOneStop Local server is running.\n')
    print('  Admin website on this laptop:  http://localhost:%d' % a.port)
    print('  Admin passcode: %s    App key: %s    Behind proxy: %s' % ('on' if ADMIN_PASSCODE else 'off', 'on' if APP_KEY else 'off', 'yes' if BEHIND_PROXY else 'no'))
    print('  Data file: %s (daily backups, last %d days kept)' % (DATA, BACKUPS_KEPT))
    for label, ip in addresses(a.port):
        print('  %-11s address for apps:  %s:%d' % (label, ip, a.port))
    d = STATE['parsed'] or {}
    cs, bs = d.get('customers') or {}, d.get('businesses') or {}
    print('\nData: %s (change #%d): %d customers, %d businesses.' % (DATA, STATE['version'], len(cs), len(bs)))
    old_ids = [k for k in list(cs) + list(bs) if not re.match(r'^(CUS|BIZ)-\d+$', k)]
    if old_ids:
        print('  %d older accounts have IDs like %s. For CUS-/BIZ- IDs run once:  python3 onestop_server.py --renumber' % (len(old_ids), old_ids[0]))
    print('Activity log below. Press Ctrl+C to stop.\n')
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print('\nStopped. Your data is saved.')


if __name__ == '__main__':
    main()
