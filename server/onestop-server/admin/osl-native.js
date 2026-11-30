/* OneStop Local — Android app bridge.
 * Loaded before the app. In the Android apps, window.OneStopNative is provided by the app shell:
 *  - the shared data (key onestop-local-v3) is read and written through it, so the Customer and
 *    Business apps on the same phone see the same bookings, orders and reviews;
 *  - every read notes the data's version; a save from the data layer is accepted only if nobody saved
 *    since that read, otherwise the data layer reads again and redoes the change (no lost updates);
 *  - changes made in the other app are picked up every second and announced as a storage event,
 *    which the data layer already listens for.
 * In a normal browser OneStopNative is absent and nothing here changes how the page works,
 * apart from the Android back-button helper, which is unused there. */
(function () {
  var KEY = 'onestop-local-v3';
  var N = window.OneStopNative;
  var shared = false;
  try { shared = !!(N && N.available && N.available() === 'yes'); } catch (e) { shared = false; }
  // Phone apps: check the OneStop server before the app loads its data, so a missing connection is reported
  // up front (osl-gate.js shows the message and the Reconnect button) instead of showing empty screens.
  var phoneApp = !!(N && N.getServer);
  window.__oslStartOk = true;
  if (phoneApp && shared) {
    var srv0 = ''; try { srv0 = String(N.getServer()); } catch (e) { srv0 = ''; }
    if (/^https?:/.test(srv0)) { try { window.__oslStartOk = String(N.checkServer(srv0)) === 'yes'; } catch (e) { window.__oslStartOk = false; } }
  }

  /* ---------- who is using this app (for the server's activity log) ---------- */
  var DEV_KEY = 'onestop-device-id', lastWho = null;
  function deviceId() {
    try { var d = localStorage.getItem(DEV_KEY); if (!d) { d = Math.random().toString(36).slice(2, 6).toUpperCase(); localStorage.setItem(DEV_KEY, d); } return d; } catch (e) { return ''; }
  }
  function appKind() {
    if (window.__oslAdmin || /admin/i.test(document.title)) return 'admin';
    if (window.__oslBusiness || /business/i.test(document.title)) return 'business';
    return 'customer';
  }
  function whoNow() {
    var app = appKind(), id = '', name = '';
    try {
      var st = window.OneStopStore && window.OneStopStore.get ? window.OneStopStore.get() : null, s = st && st.session;
      if (app === 'customer' && s && s.cust && st.customers[s.cust]) { id = s.cust; name = st.customers[s.cust].name; }
      if (app === 'business' && s && s.biz && st.businesses[s.biz]) { id = s.biz; name = st.businesses[s.biz].name; }
    } catch (e) {}
    if (app === 'admin') { id = 'ADMIN'; name = 'Admin'; }
    return [app, deviceId(), id, name].map(function (x) { return encodeURIComponent(String(x || '')); }).join('|');
  }
  function tellWho() {
    if (!N || !N.setWho) return;
    var w = whoNow();
    if (w !== lastWho) { lastWho = w; try { N.setWho(w); } catch (e) {} }
  }
  window.__oslTellWho = tellWho;
  tellWho();
  setInterval(tellWho, 1000);

  if (shared) {
    window.__oslShared = true;
    var proto = window.Storage && Storage.prototype;
    var ls = null;
    try { ls = window.localStorage; } catch (e) { ls = null; }
    if (proto && ls) {
      var get0 = proto.getItem, set0 = proto.setItem, rm0 = proto.removeItem;
      var lastVer = '';   // newest version this app has loaded or written (for change polling)
      var readVer = '';   // version of the copy the data layer read last ('x' after a failed read)
      try { lastVer = String(N.version()); } catch (e) {}
      var fail = function (name, msg) { var err = new Error(msg); err.name = name; return err; };

      proto.getItem = function (k) {
        if (this === ls && k === KEY) {
          var raw = '';
          try { raw = String(N.getVersioned ? N.getVersioned() : (N.version() + '\n' + N.get())); } catch (e) { raw = ''; }
          var nl = raw.indexOf('\n');
          var v = nl >= 0 ? raw.slice(nl + 1) : '';
          if (nl < 0) { readVer = 'x'; lastVer = ''; return null; }          // the read failed
          readVer = raw.slice(0, nl);
          if (!v) return null;                                                // nothing saved yet
          // A complete copy is one JSON object. Anything else is a damaged read: report nothing for now,
          // make the next save re-read first, and make the next poll load the data again.
          if (v.charAt(v.length - 1) !== '}') { readVer = 'x'; lastVer = ''; return null; }
          return v;
        }
        return get0.call(this, k);
      };
      proto.setItem = function (k, v) {
        if (this === ls && k === KEY) {
          // Saves from the data layer must be based on the copy read; other saves are unconditional,
          // except right after a failed read (e.g. server unreachable), so sample data never replaces real data.
          tellWho();
          var expect = window.__oslExpect ? readVer : (readVer === 'x' ? 'x' : '');
          var ok = 'no';
          try { ok = String(N.setIf ? N.setIf(String(v), expect) : N.set(String(v))); } catch (e) { ok = 'no'; }
          if (ok === 'conflict') throw fail('OneStopConflict', 'The data changed since it was read');
          if (ok.indexOf('yes') !== 0) throw fail('OneStopSaveFailed', 'Shared storage write failed');
          var nv = ok.length > 4 ? ok.slice(4) : '';
          if (!nv) { try { nv = String(N.version()); } catch (e) {} }
          // Remember the version of OUR write. If the other app wrote just after us, the next poll still sees it.
          lastVer = nv; readVer = nv;
          return;
        }
        return set0.call(this, k, v);
      };
      proto.removeItem = function (k) {
        if (this === ls && k === KEY) {
          try { var r = String(N.setIf ? N.setIf('', '') : N.set('')); if (r.indexOf('yes:') === 0 && r.length > 4) lastVer = readVer = r.slice(4); } catch (e) {}
          return;
        }
        return rm0.call(this, k);
      };
      var poll = function () {
        showStatus();
        var v = '';
        try { v = String(N.version()); } catch (e) { return; }
        if (v && v !== lastVer) {
          lastVer = v;
          var ev;
          try { ev = new StorageEvent('storage', { key: KEY }); } catch (e) { ev = document.createEvent('Event'); ev.initEvent('storage', false, false); ev.key = KEY; }
          window.dispatchEvent(ev);
        }
      };
      window.__oslPoll = poll;
      setInterval(poll, 1000);
    }
  }

  /* ---------- OneStop server: connection banner and address screen ---------- */
  var BAR_ID = 'osl-offline-bar', PANEL_ID = 'osl-server-panel';
  function el(tag, css, text) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; }
  function label() { try { return N && N.serverLabel ? String(N.serverLabel()) : ''; } catch (e) { return ''; } }
  function showStatus() {
    if (window.__oslGate) return;   // the phone apps' full connection screen (osl-gate.js) handles this
    if (!N || !N.status || !document.body) return;
    var st = ''; try { st = String(N.status()); } catch (e) { st = ''; }
    var bar = document.getElementById(BAR_ID);
    if (st !== 'offline') { if (bar) bar.remove(); return; }
    if (bar) return;
    bar = el('div', 'position:fixed;left:0;right:0;top:0;z-index:2147483000;display:flex;align-items:center;gap:10px;padding:10px 14px;' +
      'background:#5a2a2a;color:#ffe9e7;font:500 13.5px/1.35 Inter,system-ui,sans-serif;box-shadow:0 2px 12px rgba(0,0,0,.4)');
    bar.id = BAR_ID;
    bar.setAttribute('role', 'status');
    bar.setAttribute('data-qa', 'server-offline');
    bar.appendChild(el('span', 'flex:1', 'Can’t reach the OneStop server' + (label() ? ' at ' + label() : '') + '. Changes won’t save until it’s back.'));
    if (N.setServer) {
      var b = el('button', 'background:none;border:1px solid #ffbdb6;color:#ffe9e7;border-radius:8px;padding:6px 10px;font:inherit', 'Change');
      b.onclick = function () { window.__oslServerPanel(); };
      bar.appendChild(b);
    }
    document.body.appendChild(bar);
  }
  // "100.1.2.3" or "192.168.1.20:9000" -> http://...:8787 (laptop on Tailscale or Wi-Fi);
  // "something.trycloudflare.com" or any https:// link -> https://..., no port (public tunnel).
  function normalize(t) {
    t = String(t || '').trim().replace(/\s+/g, '').replace(/\/+$/, '');
    if (!t) return '';
    var m = /^(https?):\/\/(.*)$/i.exec(t);
    var scheme = m ? m[1].toLowerCase() : '', rest = m ? m[2] : t;
    rest = rest.replace(/\/.*$/, '');
    var host = rest.replace(/:\d+$/, ''), hasPort = /:\d+$/.test(rest);
    var local = /^(\d{1,3}(\.\d{1,3}){3}|localhost|\[[0-9a-f:]+\])$/i.test(host) || host.indexOf('.') < 0 || /\.ts\.net$/i.test(host);
    if (!scheme) scheme = local ? 'http' : 'https';
    if (!hasPort && scheme === 'http' && local) rest += ':8787';
    return scheme + '://' + rest;
  }
  window.__oslNormalize = normalize;
  window.__oslServerPanel = function () {
    if (!N || !N.setServer || !document.body) return;
    var old = document.getElementById(PANEL_ID); if (old) old.remove();
    var cur = ''; try { cur = String(N.getServer()); } catch (e) {}
    var wrap = el('div', 'position:fixed;inset:0;z-index:2147483001;background:rgba(10,11,20,.78);display:flex;align-items:flex-end;justify-content:center;font-family:Inter,system-ui,sans-serif');
    wrap.id = PANEL_ID; wrap.setAttribute('data-qa', 'server-panel');
    var box = el('div', 'width:100%;max-width:520px;background:#232532;color:#e9e9ed;border-radius:18px 18px 0 0;padding:20px 18px calc(20px + env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:12px;box-shadow:0 -10px 40px rgba(0,0,0,.5)');
    box.appendChild(el('div', 'font-size:19px;font-weight:500;letter-spacing:-0.01em', 'Connect to your OneStop server'));
    box.appendChild(el('div', 'font-size:13.5px;color:#b2b6ca;line-height:1.5',
      'Start the OneStop server on your laptop and enter the address it shows: a Tailscale or Wi-Fi address (for example 100.101.102.103:8787) or a public link (for example https://name.trycloudflare.com). Bookings, orders and registrations then reach the Admin website and the other app.'));
    var input = el('input', 'min-height:46px;border:1px solid #595d6c;border-radius:10px;padding:0 12px;font:500 16px Inter,system-ui,sans-serif;background:#161826;color:#e9e9ed');
    input.id = 'osl-server-input'; input.setAttribute('data-qa', 'server-input'); input.type = 'url'; input.autocapitalize = 'off'; input.spellcheck = false;
    input.placeholder = '100.x.y.z:8787 or https://\u2026';
    input.value = /^https?:/.test(cur) ? cur.replace(/^http:\/\//, '') : '';
    box.appendChild(input);
    var msg = el('div', 'font-size:13px;color:#f2aaa8;min-height:18px;line-height:1.4', '');
    msg.setAttribute('data-qa', 'server-msg');
    box.appendChild(msg);
    var go = el('button', 'min-height:46px;border-radius:10px;border:1px solid #9184d9;background:#2b2741;color:#e7e5fe;font:500 15px Inter,system-ui,sans-serif', 'Connect');
    go.setAttribute('data-qa', 'server-connect');
    go.onclick = function () {
      var url = normalize(input.value);
      if (!url) { msg.textContent = 'Enter the address the server shows on your laptop.'; return; }
      msg.style.color = '#b2b6ca'; msg.textContent = 'Checking ' + url.replace(/^http:\/\//, '') + '…';
      setTimeout(function () {
        var r = 'no'; try { r = String(N.checkServer(url)); } catch (e) { r = 'no'; }
        if (r !== 'yes') {
          msg.style.color = '#f2aaa8';
          msg.textContent = 'No OneStop server answered at ' + url.replace(/^http:\/\//, '') + '. Check that the server is running on the laptop, and that Tailscale is on in both devices or the public link is still open.';
          return;
        }
        N.setServer(url);
        location.replace(location.pathname);
      }, 30);
    };
    box.appendChild(go);
    var local = el('button', 'min-height:42px;border-radius:10px;border:1px solid rgba(233,233,237,.16);background:none;color:#cfd3e5;font:500 14px Inter,system-ui,sans-serif', 'Use on this phone only');
    local.setAttribute('data-qa', 'server-local');
    local.onclick = function () { N.setServer('local'); location.replace(location.pathname); };
    box.appendChild(local);
    if (cur) {
      var cancel = el('button', 'min-height:40px;border:none;background:none;color:#b5abfc;font:500 14px Inter,system-ui,sans-serif', 'Cancel');
      cancel.onclick = function () { wrap.remove(); };
      box.appendChild(cancel);
    }
    wrap.appendChild(box);
    document.body.appendChild(wrap);
  };
  function boot() {
    var cur = null; try { cur = N && N.getServer ? String(N.getServer()) : null; } catch (e) { cur = null; }
    if (cur === '' || (cur !== null && location.hash === '#server')) window.__oslServerPanel();
    showStatus();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  window.addEventListener('hashchange', function () { if (location.hash === '#server') window.__oslServerPanel(); });

  /* Android back button: close the open sheet or dialog, else go back a screen.
   * Returns true when handled, false to let Android leave the app. */
  window.__oslBack = function () {
    try {
      var panel = document.getElementById(PANEL_ID);
      if (panel) { var cur = ''; try { cur = String(N.getServer()); } catch (e) {} if (cur) { panel.remove(); return true; } return false; }
      var c = window.__oslCustomer || window.__oslBusiness;
      if (!c || !c.state || !c.state.ready) return false;
      var s = c.state;
      if (s.pay) {
        if (s.pay.stage === 'processing') return true;
        if (s.pay.stage === 'success' && typeof c.payFinish === 'function') { c.payFinish(); return true; }
        c.setState({ sheet: null, pay: null, err: '' });
        return true;
      }
      if (s.confirm) { c.setState({ confirm: null }); return true; }
      if (s.menuOpen) { c.setState({ menuOpen: false }); return true; }
      if (s.sheet) { c.setState({ sheet: null, err: '' }); return true; }
      if (c === window.__oslCustomer) {
        if (s.screen && s.screen !== 'home') { c.back(); return true; }
        return false;
      }
      var st = window.OneStopStore && window.OneStopStore.get ? window.OneStopStore.get() : null;
      var signedIn = !!(st && st.session && st.session.biz && st.businesses && st.businesses[st.session.biz]);
      if (!signedIn) {
        if (s.mode === 'register') { c.setState({ mode: 'signin', err: '' }); return true; }
        return false;
      }
      if (s.screen && s.screen !== 'dash') { c.back(); return true; }
      return false;
    } catch (e) {
      return false;
    }
  };
})();
