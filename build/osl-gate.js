/* OneStop Local — phone app screens that sit in front of the app:
 *  1. Connection: if the OneStop server can't be reached, a full screen says so, with a Reconnect button.
 *     It also keeps checking by itself and continues as soon as the server is back.
 *  2. Sign in / sign up: until someone is signed in on this phone, the app opens on this screen.
 *     Customer app: sign in with a mobile number, or sign up with name + mobile number.
 *     Business app: sign in with the business's registered mobile number, or sign up (register).
 * Only active in the Android apps (window.OneStopNative with server settings); a browser shows the app as before. */
(function () {
  var N = window.OneStopNative;
  if (!N || !N.getServer) return;
  window.__oslGate = true;
  var KEY = 'onestop-local-v3';
  var C = { bg: '#161826', surface: '#232532', line: '#3f424d', text: '#e9e9ed', muted: '#b2b6ca', accent: '#9184d9', accentText: '#d2cefd', accentBg: '#2b2741', bad: '#f2aaa8', badBg: '#3a2329' };
  var FONT = 'Inter, system-ui, sans-serif';

  function el(tag, css, text) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; }
  function qa(e, id) { e.setAttribute('data-qa', id); return e; }
  function kind() { return window.__oslCustomer ? 'customer' : window.__oslBusiness ? 'business' : (/business/i.test(document.title) ? 'business' : 'customer'); }
  function serverLabel() { try { return String(N.getServer()).replace(/^https?:\/\//, ''); } catch (e) { return ''; } }
  function phone(p) { var x = String(p || '').replace(/\D/g, ''); if (x.length === 12 && x.indexOf('91') === 0) x = x.slice(2); else if (x.length === 11 && x[0] === '0') x = x.slice(1); return x; }
  function phoneOk(p) { return /^[6-9]\d{9}$/.test(p); }
  function fresh() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }   // latest copy from the server
  function screen(id) {
    var w = el('div', 'position:fixed;inset:0;z-index:2147482000;background:' + C.bg + ';color:' + C.text + ';font-family:' + FONT +
      ';display:none;flex-direction:column;align-items:center;overflow-y:auto;padding:calc(48px + env(safe-area-inset-top)) 20px calc(32px + env(safe-area-inset-bottom))');
    w.id = id; qa(w, id);
    var box = el('div', 'width:100%;max-width:440px;display:flex;flex-direction:column;gap:16px');
    w.appendChild(box); document.body.appendChild(w);
    return { wrap: w, box: box };
  }
  function brand(box, sub) {
    var row = el('div', 'display:flex;align-items:center;gap:12px;margin-bottom:8px');
    var mark = el('div', 'width:48px;height:48px;border-radius:14px;box-shadow:inset 0 0 0 1.5px ' + C.accent + ', 0 0 22px -4px ' + C.accent + ';display:flex;align-items:center;justify-content:center;color:' + C.accentText + ';font-size:24px');
    var i = el('i'); i.className = kind() === 'business' ? 'ph-fill ph-storefront' : 'ph-fill ph-map-pin'; mark.appendChild(i);
    var t = el('div', 'display:flex;flex-direction:column;line-height:1.2');
    t.appendChild(el('span', 'font-size:20px;font-weight:600;letter-spacing:-0.02em', 'OneStop Local'));
    t.appendChild(el('span', 'font-size:13px;color:' + C.muted, sub));
    row.appendChild(mark); row.appendChild(t); box.appendChild(row);
  }
  function button(text, primary, id) {
    var b = el('button', 'min-height:50px;border-radius:12px;font:600 16px ' + FONT + ';cursor:pointer;' + (primary
      ? 'background:' + C.accentBg + ';color:#f5f4ff;border:1.5px solid ' + C.accent
      : 'background:none;color:' + C.accentText + ';border:1px solid ' + C.line), text);
    return qa(b, id);
  }
  function field(label, id, type, ph) {
    var l = el('label', 'display:flex;flex-direction:column;gap:6px;font-size:14px;font-weight:500;color:#cfd3e5');
    var t = el('span', '', label), star = el('span', 'color:#ff6b6b;margin-left:3px;font-weight:700', '*');
    star.setAttribute('aria-hidden', 'true'); t.appendChild(star); l.appendChild(t);
    var i = el('input', 'min-height:50px;border:1px solid #595d6c;border-radius:12px;padding:0 14px;font:500 17px ' + FONT + ';background:' + C.surface + ';color:' + C.text);
    i.type = type || 'text'; if (type === 'tel') i.inputMode = 'numeric'; i.placeholder = ph || ''; i.autocomplete = 'off';
    l.appendChild(qa(i, id)); return { label: l, input: i };
  }
  function message(id) { var m = el('div', 'display:none;background:' + C.badBg + ';color:' + C.bad + ';border-radius:12px;padding:12px 14px;font-size:14.5px;font-weight:500;line-height:1.45'); m.setAttribute('role', 'alert'); return qa(m, id); }
  function show(m, text) { m.textContent = text; m.style.display = text ? 'block' : 'none'; }

  /* ---------- 1. connection screen ---------- */
  var conn = null, connMsg = null, startFailed = window.__oslStartOk === false;
  function buildConn() {
    if (conn) return;
    conn = screen('osl-connect');
    var b = conn.box;
    brand(b, kind() === 'business' ? 'for Business' : 'Find Local. Trust Local. Get It Done.');
    var icon = el('div', 'font-size:44px;color:' + C.bad); var ic = el('i'); ic.className = 'ph ph-wifi-slash'; icon.appendChild(ic); b.appendChild(icon);
    b.appendChild(el('h1', 'margin:0;font-size:26px;font-weight:600;letter-spacing:-0.02em', 'Can’t connect to OneStop'));
    b.appendChild(el('p', 'margin:0;font-size:15.5px;line-height:1.55;color:' + C.muted, 'The app couldn’t reach the OneStop server at ' + serverLabel() + '. Your data is safe on the server. Check that:'));
    var ul = el('ul', 'margin:0;padding-left:20px;font-size:15px;line-height:1.7;color:#cfd3e5');
    ['this phone has internet', 'Tailscale is on and connected on this phone', 'the OneStop server is running on the laptop'].forEach(function (t) { ul.appendChild(el('li', '', t)); });
    b.appendChild(ul);
    connMsg = el('div', 'min-height:20px;font-size:14px;color:' + C.muted); qa(connMsg, 'connect-status'); b.appendChild(connMsg);
    var again = button('Reconnect', true, 'reconnect');
    again.onclick = function () {
      again.disabled = true; connMsg.style.color = C.muted; connMsg.textContent = 'Connecting to ' + serverLabel() + '…';
      setTimeout(function () {
        var ok = false; try { ok = String(N.checkServer(String(N.getServer()))) === 'yes'; } catch (e) { ok = false; }
        again.disabled = false;
        if (ok) { connMsg.textContent = 'Connected. Loading…'; location.replace(location.pathname); return; }
        connMsg.style.color = C.bad; connMsg.textContent = 'Still can’t reach the server. Check the points above and try again.';
      }, 60);
    };
    b.appendChild(again);
    b.appendChild(el('p', 'margin:0;font-size:13px;color:#75798c', 'The app also keeps trying by itself and continues as soon as the server is back.'));
  }
  function status() { try { return String(N.status()); } catch (e) { return 'offline'; } }
  function online() { return status() !== 'offline'; }   // a request to the server has failed: offline
  function confirmedOnline() { var v = ''; try { v = String(N.version()); } catch (e) {} return v !== '' && status() === 'online'; }

  /* ---------- 2. sign in / sign up ---------- */
  var auth = null, mode = 'signin', authMsg = null, parts = {};
  function setMode(m) {
    mode = m; show(authMsg, '');
    parts.tabIn.style.cssText = tabCss(m === 'signin'); parts.tabUp.style.cssText = tabCss(m === 'signup');
    parts.inBox.style.display = m === 'signin' ? 'flex' : 'none'; parts.upBox.style.display = m === 'signup' ? 'flex' : 'none';
  }
  function tabCss(on) { return 'flex:1;min-height:44px;border:none;border-radius:10px;font:600 15px ' + FONT + ';cursor:pointer;' + (on ? 'background:' + C.accentBg + ';color:#f5f4ff' : 'background:none;color:' + C.muted); }
  function buildAuth() {
    if (auth) return;
    auth = screen('osl-auth');
    var b = auth.box, biz = kind() === 'business';
    brand(b, biz ? 'for Business' : 'Find Local. Trust Local. Get It Done.');
    b.appendChild(el('h1', 'margin:0;font-size:28px;font-weight:600;letter-spacing:-0.02em', biz ? 'Run your shop or service on OneStop Local' : 'Welcome to OneStop Local'));
    b.appendChild(el('p', 'margin:0 0 4px;font-size:15.5px;line-height:1.5;color:' + C.muted, biz ? 'Sign in with your business’s registered mobile number, or sign up to register.' : 'Book trusted local services and order from shops near you.'));
    var tabs = el('div', 'display:flex;gap:6px;background:' + C.surface + ';border-radius:12px;padding:5px');
    parts.tabIn = qa(el('button', '', 'Sign in'), 'tab-signin'); parts.tabUp = qa(el('button', '', 'Sign up'), 'tab-signup');
    parts.tabIn.onclick = function () { setMode('signin'); }; parts.tabUp.onclick = function () { setMode('signup'); };
    tabs.appendChild(parts.tabIn); tabs.appendChild(parts.tabUp); b.appendChild(tabs);
    authMsg = message('auth-error'); b.appendChild(authMsg);

    // sign in
    parts.inBox = el('div', 'display:flex;flex-direction:column;gap:14px');
    var inPhone = field(biz ? 'Registered mobile number' : 'Mobile number', 'auth-in-phone', 'tel', '10-digit mobile number');
    parts.inBox.appendChild(inPhone.label);
    var inGo = button('Sign in', true, 'auth-in-go');
    inGo.onclick = function () {
      var ph = phone(inPhone.input.value); if (!phoneOk(ph)) return show(authMsg, 'Enter a valid 10-digit mobile number.');
      var d = fresh(); if (!d) return show(authMsg, 'Couldn’t load your account. Check the connection and try again.');
      var A = window.OneStopStore.api, r;
      if (biz) {
        var bz = Object.values(d.businesses || {}).filter(function (x) { return x.phone === ph; })[0];
        if (!bz) return show(authMsg, 'No business is registered with this number. Check the number, or sign up to register your business.');
        r = A.bizSignIn(bz.id);
      } else {
        var c = Object.values(d.customers || {}).filter(function (x) { return x.phone === ph; })[0];
        if (!c) return show(authMsg, 'No account with this number yet. Tap Sign up to create one.');
        r = A.signIn({ name: c.name, phone: ph });
      }
      if (!r || !r.ok) return show(authMsg, (r && r.error) || 'Couldn’t sign in. Try again.');
      inPhone.input.value = ''; check();
    };
    parts.inBox.appendChild(inGo); b.appendChild(parts.inBox);

    // sign up
    parts.upBox = el('div', 'display:none;flex-direction:column;gap:14px');
    if (biz) {
      parts.upBox.appendChild(el('p', 'margin:0;font-size:15px;line-height:1.5;color:#cfd3e5', 'Register your shop or service: name, category, address, contact number and ID. OneStop Local reviews every application, and you can start setting up your storefront straight away.'));
      var reg = button('Register your business', true, 'auth-register');
      reg.onclick = function () { var a = window.__oslBusiness; if (!a) return; registering = true; a.setState({ mode: 'register', err: '' }); check(); };
      parts.upBox.appendChild(reg);
    } else {
      var upName = field('Your name', 'auth-up-name', 'text', 'Full name');
      var upPhone = field('Mobile number', 'auth-up-phone', 'tel', '10-digit mobile number');
      parts.upBox.appendChild(upName.label); parts.upBox.appendChild(upPhone.label);
      var upGo = button('Create account', true, 'auth-up-go');
      upGo.onclick = function () {
        var name = String(upName.input.value || '').trim(), ph = phone(upPhone.input.value);
        if (name.length < 2) return show(authMsg, 'Enter your name.');
        if (!phoneOk(ph)) return show(authMsg, 'Enter a valid 10-digit mobile number.');
        var d = fresh(); if (!d) return show(authMsg, 'Couldn’t reach the server. Check the connection and try again.');
        if (Object.values(d.customers || {}).some(function (x) { return x.phone === ph; })) return show(authMsg, 'This number already has an account. Tap Sign in instead.');
        var r = window.OneStopStore.api.signIn({ name: name, phone: ph });
        if (!r || !r.ok) return show(authMsg, (r && r.error) || 'Couldn’t create the account. Try again.');
        upName.input.value = ''; upPhone.input.value = ''; check();
      };
      parts.upBox.appendChild(upGo);
    }
    b.appendChild(parts.upBox);
    b.appendChild(el('p', 'margin:4px 0 0;font-size:13px;line-height:1.5;color:#75798c', 'No OTP in this version: your mobile number identifies your account. Payments are simulated.'));
    setMode('signin');
  }

  /* ---------- deciding what to show ---------- */
  var registering = false;
  function signedIn() {
    var S = window.OneStopStore; if (!S) return null;
    var st = S.get(); if (!st || !st.session) return null;
    return kind() === 'business' ? !!(st.session.biz && st.businesses[st.session.biz]) : !!(st.session.cust && st.customers[st.session.cust]);
  }
  function check() {
    if (!document.body) return;
    buildConn(); buildAuth();
    var up = startFailed ? false : online();
    if (startFailed && confirmedOnline()) { location.replace(location.pathname); return; }   // came back after a failed start: load fresh
    conn.wrap.style.display = up ? 'none' : 'flex';
    if (!up) { auth.wrap.style.display = 'none'; return; }
    var app = window.__oslCustomer || window.__oslBusiness;
    var s = signedIn();
    if (s === null || !app || !app.state || !app.state.ready) { auth.wrap.style.display = 'flex'; return; }
    if (kind() === 'business') {
      if (registering && app.state.mode !== 'register') registering = false;
      if (app.state.mode === 'register') { auth.wrap.style.display = 'none'; return; }
    }
    auth.wrap.style.display = s ? 'none' : 'flex';
  }
  window.__oslGateCheck = check;
  function start() { check(); setInterval(check, 400); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

  // Android back: on these screens, leave the app (or close the business registration form as before)
  var back0 = window.__oslBack;
  window.__oslBack = function () {
    if ((conn && conn.wrap.style.display !== 'none') || (auth && auth.wrap.style.display !== 'none')) {
      var panel = document.getElementById('osl-server-panel'); if (panel) { panel.remove(); return true; }
      if (mode === 'signup' && auth && auth.wrap.style.display !== 'none') { setMode('signin'); return true; }
      return false;
    }
    return back0 ? back0() : false;
  };
})();
