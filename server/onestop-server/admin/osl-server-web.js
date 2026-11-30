/* OneStop Local — connects the Admin website to the OneStop server it is served from.
 * When this page comes from onestop_server.py, every read and save of the shared data goes to the
 * server (the same copy the phone apps use). Anywhere else (a static host, a file) it does nothing and
 * the page keeps its own browser copy as before. Loaded before osl-native.js, which does the rest. */
(function () {
  var who = '';
  function x(method, url, body) {
    var r = new XMLHttpRequest();
    r.open(method, url, false);
    if (who) r.setRequestHeader('X-OneStop-Who', who);
    if (body != null) r.setRequestHeader('Content-Type', 'text/plain;charset=UTF-8');
    r.send(body == null ? null : body);
    if (r.status !== 200) throw new Error('HTTP ' + r.status);
    return r.responseText;
  }
  var ok = false;
  try { ok = x('GET', '/api/hello') === 'onestop-local'; } catch (e) { ok = false; }
  if (!ok) return;
  var online = true;
  function safe(fn, fallback) { try { var v = fn(); online = true; return v; } catch (e) { online = false; return fallback; } }
  window.OneStopNative = {
    available: function () { return 'yes'; },
    status: function () { return online ? 'online' : 'offline'; },
    serverLabel: function () { return location.host; },
    version: function () { return safe(function () { return x('GET', '/api/version?' + Date.now()); }, ''); },
    getVersioned: function () { return safe(function () { return x('GET', '/api/state?' + Date.now()); }, ''); },
    get: function () { var v = this.getVersioned(); var i = v.indexOf('\n'); return i < 0 ? '' : v.slice(i + 1); },
    setIf: function (v, expect) { return safe(function () { return x('POST', '/api/state?expect=' + encodeURIComponent(expect || ''), String(v)); }, 'no'); },
    set: function (v) { return this.setIf(v, ''); },
    setWho: function (w) { who = String(w || ''); return 'yes'; }
  };
})();
