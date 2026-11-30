"""Fixes applied to the runtime and data layer in the Android/website bundles (the design project is untouched)."""
import os

RUNTIME_OLD = """  function cssToObj(css) {
    const o = {};
    for (const decl of css.split(";")) {"""
RUNTIME_NEW = """  function splitDecls(css) {
    const out = [];
    let depth = 0, quote = "", start = 0;
    for (let i = 0; i < css.length; i++) {
      const ch = css[i];
      if (quote) { if (ch === quote) quote = ""; continue; }
      if (ch === '"' || ch === "'") quote = ch;
      else if (ch === "(") depth++;
      else if (ch === ")") depth = Math.max(0, depth - 1);
      else if (ch === ";" && depth === 0) { out.push(css.slice(start, i)); start = i + 1; }
    }
    out.push(css.slice(start));
    return out;
  }
  function cssToObj(css) {
    const o = {};
    for (const decl of splitDecls(css)) {"""

PERSIST_OLD = "function persist(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch (e) { return e && /quota/i.test(String(e.name + e.message)) ? false : true; } }"
PERSIST_NEW = ("function persist(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch (e) { "
               "if (e && e.name === 'OneStopConflict') return 'conflict'; if (e && e.name === 'OneStopSaveFailed') return false; "
               "return e && /quota/i.test(String(e.name + e.message)) ? false : true; } }")

ACT_OLD = """  function act(fn) {
    var base = load() || state, draft = JSON.parse(JSON.stringify(base)), out;
    try { out = fn(draft) || { ok: true }; } catch (e) { console.error(e); out = E('Something went wrong: ' + e.message); }
    if (out.ok === false) { if (base.rev !== state.rev || base.epoch !== state.epoch) { state = base; emit(); } return out; }
    out.ok = true; draft.rev = (base.rev || 0) + 1;
    if (!persist(draft)) return E('This browser\\u2019s storage is full. Remove some product images or reset the demo data.');
    state = draft; if (bc) bc.postMessage(state.rev); emit(); return out;
  }"""
ACT_NEW = """  function act(fn) {
    for (var attempt = 0; ; attempt++) {
      var base = load() || state, draft = JSON.parse(JSON.stringify(base)), out;
      try { out = fn(draft) || { ok: true }; } catch (e) { console.error(e); out = E('Something went wrong: ' + e.message); }
      if (out.ok === false) { if (base.rev !== state.rev || base.epoch !== state.epoch) { state = base; emit(); } return out; }
      out.ok = true; draft.rev = (base.rev || 0) + 1;
      window.__oslExpect = true; var saved = persist(draft); window.__oslExpect = false;
      // Android: the other OneStop app saved after this one read the data. Read again and redo the change.
      if (saved === 'conflict') { if (attempt < 4) continue; return E('The other OneStop app was saving at the same moment. Please try again.'); }
      if (!saved) return E(window.__oslShared ? 'Could not save this change. Please try again.' : 'This browser\\u2019s storage is full. Remove some product images or reset the demo data.');
      state = draft; if (bc) bc.postMessage(state.rev); emit(); return out;
    }
  }"""


def write_runtime(src_dir, out):
    """support.js, with inline styles split on ';' only outside url(...) and quotes, so data: image URLs
    (which contain ';base64') survive. Without this, uploaded logos and product photos never show."""
    js = open(os.path.join(src_dir, 'support.js'), encoding='utf-8').read()
    assert js.count(RUNTIME_OLD) == 1
    open(os.path.join(out, 'support.js'), 'w', encoding='utf-8').write(js.replace(RUNTIME_OLD, RUNTIME_NEW))


def write_store(src_dir, out):
    """onestop-store.js, with safe saving across the two Android apps: if the other app saved after this one
    read the data, the phone refuses the save and the change is redone on the newer data. Browsers never
    report a conflict, so nothing changes there."""
    js = open(os.path.join(src_dir, 'onestop-store.js'), encoding='utf-8').read()
    for a, b in ((PERSIST_OLD, PERSIST_NEW), (ACT_OLD, ACT_NEW)):
        assert js.count(a) == 1, a[:60]
        js = js.replace(a, b)
    open(os.path.join(out, 'onestop-store.js'), 'w', encoding='utf-8').write(js)


SEED_OLD = """      session: { cust: null, biz: null, loc: 'iim' }, progress: {} };
    // customers"""
SEED_NEW = """      session: { cust: null, biz: null, loc: 'iim' }, progress: {} };
    // Presentation build: start with no businesses, customers or transactions. Only the platform's settings,
    // plans, categories and localities are set up; everything else is created live in the apps.
    return d;
    // customers"""
BACKEND_OLD = "backend: 'Browser localStorage (this device only). No server is connected.'"
BACKEND_NEW = "backend: 'OneStop Local.'"


def clean_store(path):
    js = open(path, encoding='utf-8').read()
    for a, b in ((SEED_OLD, SEED_NEW), (BACKEND_OLD, BACKEND_NEW)):
        assert js.count(a) == 1, a[:50]
        js = js.replace(a, b)
    open(path, 'w', encoding='utf-8').write(js)


DEMO_SIGNIN = """          <button data-qa="demo-signin" onClick="{{ demoSignIn }}" style="display:flex;align-items:center;gap:12px;text-align:left;border:1.5px solid var(--color-accent);background:var(--color-accent-900);border-radius:12px;padding:12px;min-height:56px"><span style="width:36px;height:36px;border-radius:50%;background:var(--color-surface);color:var(--color-text);display:flex;align-items:center;justify-content:center;font-weight:500;font-size:13px">AV</span><span style="flex:1;display:flex;flex-direction:column"><span style="font-size:14.5px;font-weight:500;color:var(--color-accent-300)">Continue as Aditi Verma</span><span style="font-size:12.5px;color:var(--color-neutral-300)">Demo customer · IIM Ranchi Campus</span></span></button>
          <span style="font-size:12.5px;color:var(--color-neutral-400);text-align:center">or use your own details</span>
"""

PAGE_FIXES = {
    'customer': [
        (DEMO_SIGNIN, ''),
        ('Demo data: every business, transaction and review here is illustrative sample data. Your changes are saved in this browser only. No server is connected and no real money moves.',
         'Payments in this version are simulated. No real money moves.'),
        ('In this prototype no OTP is sent; your number identifies your account on this device.', 'Enter your name and mobile number. Your number identifies your account.'),
        ('It may belong to another account or the demo data was reset.', 'It may belong to another account.'),
        ("Figures come from each business's Trust Passport (illustrative demo data).", "Figures come from each business's Trust Passport."),
    ],
    'business': [
        ('Sign in to a demo business</span>', 'Sign in to your business</span>'),
        ('In this prototype there is no password. Pick a business to open its owner dashboard.', 'Pick your business to open its dashboard, or register a new one.'),
        ('Demo data, stored in this browser. Payments are simulated.', 'Payments are simulated.'),
    ],
    'admin': [
        ("rateNote: 'Commission ' + st.settings.commissionPct + '% · demo data'", "rateNote: 'Commission ' + st.settings.commissionPct + '%'"),
        ("backendNote: S.backend + ' Payments are simulated.'", "backendNote: 'Payments are simulated.'"),
    ],
}


def clean_page(name, html):
    if name == 'customer':   # a cart saved before the clean start would point at shops that no longer exist
        html = html.replace('onestop-local-cart-v3', 'onestop-local-cart-v4')
    for a, b in PAGE_FIXES.get(name, []):
        assert html.count(a) == 1, (name, a[:60], html.count(a))
        html = html.replace(a, b)
    return html


# ---------- rules for the presentation build ----------
RULE_FIXES = [
    # 1 mobile number = 1 customer: an existing number only signs in its own owner (same name)
    ("""      var c = Object.values(d.customers).filter(function (x) { return x.phone === phone; })[0];
      if (!c) {""",
     """      var c = Object.values(d.customers).filter(function (x) { return x.phone === phone; })[0];
      if (c && c.name.trim().toLowerCase() !== name.toLowerCase()) return E('This mobile number is already registered to another customer. Use your own number, or enter the name on that account.');
      if (!c) {"""),
    # 1 contact number = 1 business
    ("""      if (!phoneOk(f.phone)) return E('Enter a valid 10-digit contact number.'); if (!emailOk(f.email)) return E('Enter a valid email address.');""",
     """      if (!phoneOk(f.phone)) return E('Enter a valid 10-digit contact number.'); if (!emailOk(f.email)) return E('Enter a valid email address.');
      if (Object.values(d.businesses).some(function (b) { return b.phone === normPhone(f.phone); })) return E('This contact number is already registered to another business. Use a different number.');"""),
    ("""      var b = d.businesses[bizId]; if (!b) return E('Business not found.');
      if (p.name != null && String(p.name).trim().length < 2) return E('Enter the business name.'); if (p.phone != null && !phoneOk(p.phone)) return E('Enter a valid 10-digit contact number.');""",
     """      var b = d.businesses[bizId]; if (!b) return E('Business not found.');
      if (p.name != null && String(p.name).trim().length < 2) return E('Enter the business name.'); if (p.phone != null && !phoneOk(p.phone)) return E('Enter a valid 10-digit contact number.');
      if (p.phone != null && Object.values(d.businesses).some(function (x) { return x.id !== bizId && x.phone === normPhone(p.phone); })) return E('This contact number is already registered to another business.');"""),
    # commission: the rate in force when a booking or order is placed stays with it
    ("function settle(d, t, at) { t.commissionPct = d.settings.commissionPct;",
     "function settle(d, t, at) { t.commissionPct = t.commissionPct != null ? t.commissionPct : d.settings.commissionPct;"),
    ("hist: { pending: Date.now() }, payStatus: 'unpaid', payMethod: null, paymentId: null, commissionPct: null,",
     "hist: { pending: Date.now() }, payStatus: 'unpaid', payMethod: null, paymentId: null, commissionPct: d.settings.commissionPct,"),
    ("payStatus: 'unpaid', payMethod: method, paymentId: null, commissionPct: null,",
     "payStatus: 'unpaid', payMethod: method, paymentId: null, commissionPct: d.settings.commissionPct,"),
    ("(applies to transactions completed from now)'", "(applies to bookings and orders placed from now)'"),
    # launch commission 5%
    ("settings: { commissionPct: 10,", "settings: { commissionPct: 5,"),
    # readable unique IDs: CUS-1001, CUS-1002 ... and BIZ-1001 ... (never reused, checked against existing ones)
    ("var id = 'cu' + d.seq.cust++;", "var id; do { id = 'CUS-' + (1000 + d.seq.cust++); } while (d.customers[id]);"),
    ("var id = 'b' + Date.now().toString(36) + d.seq.biz++;", "var id; do { id = 'BIZ-' + (1000 + d.seq.biz++); } while (d.businesses[id]);"),
]


def rules_store(path):
    js = open(path, encoding='utf-8').read()
    for a, b in RULE_FIXES:
        assert js.count(a) == 1, (a[:70], js.count(a))
        js = js.replace(a, b)
    open(path, 'w', encoding='utf-8').write(js)


PAGE_FIXES['admin'].append(('>Applied to each booking or order when it is marked completed. Changing it does not alter past transactions.<',
                            '>Applied to bookings and orders placed after you save. Bookings and orders already placed keep the rate they were placed at.<'))


# ---------- each device keeps its own sign-in ----------
# The shared data used to carry "who is signed in", so every phone connected to the server signed in as the same
# customer and business. Now the sign-in (and chosen locality) stays on the device; the shared copy never holds one.
SESSION_OLD = "  var state = load(); if (!state) { state = seed(); persist(state); }"
SESSION_NEW = """  var SKEY = KEY + '-session-device';
  function deviceSession(s) { var x = null; try { x = JSON.parse(localStorage.getItem(SKEY) || 'null'); } catch (e) { x = null; }
    return x && x.epoch === s.epoch && x.session ? x.session : { cust: null, biz: null, loc: 'iim' }; }
  var loadShared = load, persistShared = persist;
  load = function () { var s = loadShared(); if (s) s.session = deviceSession(s); return s; };
  persist = function (s) {
    try { localStorage.setItem(SKEY, JSON.stringify({ epoch: s.epoch, session: s.session })); } catch (e) {}
    return persistShared(Object.assign({}, s, { session: { cust: null, biz: null, loc: 'iim' } }));
  };
  var state = load(); if (!state) { state = seed(); persist(state); }"""


def session_store(path):
    js = open(path, encoding='utf-8').read()
    assert js.count(SESSION_OLD) == 1
    open(path, 'w', encoding='utf-8').write(js.replace(SESSION_OLD, SESSION_NEW))


# ---------- red * on required fields ----------
STAR = '<span style="color:#ff6b6b;margin-left:3px;font-weight:700" aria-hidden="true">*</span>'
REQUIRED_LABELED = {
    'business': ['r-name', 'r-owner', 'r-type', 'r-cat', 'r-address', 'r-loc', 'r-phone', 'r-email', 'r-open',
                 'r-close', 'r-desc', 's-{{ f.k }}', 'i-name', 'i-price', 'i-dur', 'i-stock'],
    'customer': ['p-name'],
}
PLACEHOLDER_STARS = {
    'customer': ['placeholder="House or room number, building, street"', 'placeholder="Delivery address"',
                 'placeholder="Label (Home, Hostel)"', 'placeholder="Full address"', 'placeholder="Your name"',
                 'placeholder="10-digit mobile number"'],
    'business': ['placeholder="Reason"', 'placeholder="Why should this review be checked?"'],
}


def required_marks(name, html):
    import re as _re
    for key in REQUIRED_LABELED.get(name, []):
        pat = _re.compile(r'(<label[^>]*>)([^<]+)(<(?:input|select|textarea) data-qa="' + _re.escape(key) + '")')
        html, n = pat.subn(lambda m: m.group(1) + '<span>' + m.group(2) + STAR + '</span>' + m.group(3), html)
        assert n == 1, (name, key, n)
    if name == 'customer':
        a = '4. Describe the problem</label>'
        assert html.count(a) == 1; html = html.replace(a, '4. Describe the problem' + STAR + '</label>')
        html, n = _re.subn(r'(<span[^>]*>)3\. Where</span>', lambda m: m.group(1) + '3. Where' + STAR + '</span>', html)
        assert n == 1, n
        # complaint: "What went wrong?" is required
        a = '<option value="">What went wrong?</option>'
        assert html.count(a) == 1; html = html.replace(a, '<option value="">What went wrong? *</option>')
    for ph in PLACEHOLDER_STARS.get(name, []):
        assert html.count(ph) >= 1, (name, ph)
        html = html.replace(ph, ph[:-1] + ' *"')
    return html
