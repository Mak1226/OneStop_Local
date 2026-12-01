#!/usr/bin/env python3
"""Security scenarios for onestop_server.py: admin passcode, app key, lockout, forged requests, bad input.

Usage: python3 tests/security_test.py [--slow]     (--slow adds the 65 s slow-client test)
Starts its own servers on ports 9301-9310 with throwaway data files. Needs only Python 3.
"""
import base64, http.client, json, os, socket, subprocess, sys, tempfile, time

HERE = os.path.dirname(os.path.abspath(__file__))
SERVER = os.path.join(HERE, '..', 'server', 'onestop-server', 'onestop_server.py')
PASS = 'Correct-Horse-42'
KEY = 'k7Qm2Zp9Xv4Rt8Lw3Nc6Yb1Hs5Jd0Fg'
results = []


def check(ok, name, detail=''):
    results.append(ok)
    print(('PASS  ' if ok else 'FAIL  ') + name + ('' if ok else '  -- ' + str(detail)))


def start(port, env, data=None):
    data = data or os.path.join(tempfile.mkdtemp(), 'data.txt')
    e = dict(os.environ, PORT=str(port), ONESTOP_DATA=data, NO_COLOR='1', **env)
    for k in ('ONESTOP_ADMIN_PASSCODE', 'ONESTOP_APP_KEY', 'ONESTOP_BEHIND_PROXY'):
        if k not in env:
            e.pop(k, None)
    p = subprocess.Popen([sys.executable, SERVER], env=e, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    for _ in range(50):
        try:
            socket.create_connection(('127.0.0.1', port), 0.2).close()
            return p, data
        except OSError:
            if p.poll() is not None:
                return p, data
            time.sleep(0.1)
    return p, data


def req(port, method, path, body=None, headers=None, raw_len=None):
    c = http.client.HTTPConnection('127.0.0.1', port, timeout=20)
    h = dict(headers or {})
    if body is not None and not isinstance(body, bytes):
        body = body.encode('utf-8')
    if raw_len is not None:
        c.putrequest(method, path)
        for k, v in h.items():
            c.putheader(k, v)
        c.putheader('Content-Length', raw_len)
        c.endheaders()
        if body:
            c.send(body)
    else:
        c.request(method, path, body=body, headers=h)
    r = c.getresponse()
    out = (r.status, dict((k.lower(), v) for k, v in r.getheaders()), r.read().decode('utf-8', 'replace'))
    c.close()
    return out


def basic(pw, user='mak'):
    return {'Authorization': 'Basic ' + base64.b64encode(('%s:%s' % (user, pw)).encode()).decode()}


def appkey(k=KEY):
    return {'X-OneStop-Key': k}


def refuses(env, name, word):
    p = subprocess.run([sys.executable, SERVER], env=dict(os.environ, PORT='9399', **env),
                       capture_output=True, text=True, timeout=10)
    check(p.returncode != 0 and word in (p.stdout + p.stderr), name, (p.returncode, (p.stdout + p.stderr)[-200:]))


print('--- 1. Unsafe settings are refused at start-up')
refuses({'ONESTOP_APP_KEY': KEY}, '1a. App key without admin passcode: refuses to start', 'ADMIN_PASSCODE is not')
refuses({'ONESTOP_ADMIN_PASSCODE': 'short'}, '1b. Passcode under 10 characters: refuses to start', 'at least 10')
refuses({'ONESTOP_ADMIN_PASSCODE': PASS, 'ONESTOP_APP_KEY': 'tooshort'}, '1c. App key under 24 characters: refuses to start', 'at least 24')
refuses({'ONESTOP_ADMIN_PASSCODE': KEY, 'ONESTOP_APP_KEY': KEY}, '1d. App key same as passcode: refuses to start', 'different')

srv, data = start(9301, {'ONESTOP_ADMIN_PASSCODE': PASS, 'ONESTOP_APP_KEY': KEY, 'ONESTOP_BEHIND_PROXY': '1'})
P = 9301
try:
    print('--- 2. Admin website needs the passcode')
    s, h, b = req(P, 'GET', '/')
    check(s == 401 and 'basic' in h.get('www-authenticate', '').lower(), '2a. No passcode: 401 and the browser asks for it', s)
    check('react' not in b.lower() and '<html' not in b.lower(), '2b. ...and no page content is sent', b[:80])
    s, h, b = req(P, 'GET', '/', headers=basic('wrong-passcode'))
    check(s == 401, '2c. Wrong passcode: refused', s)
    s, h, b = req(P, 'GET', '/', headers=basic(PASS))
    check(s == 200 and '<html' in b.lower(), '2d. Right passcode: Admin website loads', s)
    s, _, _ = req(P, 'GET', '/', headers=basic(PASS, user=''))
    check(s == 200, '2e. Any user name works, even empty', s)
    s, _, _ = req(P, 'GET', '/admin-logic.js')
    check(s == 401, '2f. Admin scripts are locked too', s)
    s, _, _ = req(P, 'HEAD', '/')
    check(s == 401, '2g. HEAD requests are locked too', s)
    s, _, _ = req(P, 'GET', '/', headers={'Authorization': 'Basic %%%not-base64'})
    check(s == 401, '2h. Garbage passcode header: refused, server keeps running', s)
    s, _, b = req(P, 'GET', '/vendor/', headers=basic(PASS))
    check(s == 404 and 'Phosphor' not in b, '2i. Folder listings are switched off', s)

    print('--- 3. Server files cannot be reached by path tricks')
    for path in ('/../onestop_server.py', '/%2e%2e/onestop_server.py', '/..%2fonestop_server.py',
                 '/vendor/../../onestop_server.py', '/../onestop-data.txt', '//etc/passwd'):
        s, _, b = req(P, 'GET', path, headers=basic(PASS))
        check(s == 404 and 'def main' not in b and 'root:' not in b, '3. %s gives nothing' % path, (s, b[:60]))

    print('--- 4. Data (API) needs the app key or the passcode')
    s, _, b = req(P, 'GET', '/api/hello')
    check(s == 200 and b == 'onestop-local', '4a. /api/hello stays open (apps use it to test the address)', s)
    s, _, b = req(P, 'GET', '/api/state')
    check(s == 401 and '{' not in b, '4b. No key: data refused, nothing leaked', (s, b[:60]))
    s, _, _ = req(P, 'GET', '/api/version')
    check(s == 401, '4c. No key: even the version number is refused', s)
    s, _, _ = req(P, 'GET', '/api/state', headers=appkey('wrong-key-wrong-key-wrong-key'))
    check(s == 401, '4d. Wrong key: refused', s)
    s, _, b = req(P, 'GET', '/api/state', headers=appkey())
    check(s == 200 and b.startswith('0\n'), '4e. Right key: data readable', (s, b[:20]))
    s, _, b = req(P, 'POST', '/api/state?expect=0', '{"customers":{}}', appkey())
    check(s == 200 and b == 'yes:1', '4f. Right key: save accepted', (s, b))
    s, _, b = req(P, 'POST', '/api/state?expect=1', '{"hacked":true}')
    check(s == 401, '4g. No key: save refused', s)
    s, _, b = req(P, 'GET', '/api/state', headers=appkey())
    check(b == '1\n{"customers":{}}', '4h. ...and the data is unchanged', b)
    s, _, b = req(P, 'GET', '/api/state', headers=basic(PASS))
    check(s == 200, '4i. Admin website (passcode) can read the data', s)
    s, _, b = req(P, 'POST', '/api/state?expect=1', '{"customers":{},"a":1}',
                  dict(basic(PASS), Origin='http://127.0.0.1:%d' % P, Host='127.0.0.1:%d' % P))
    check(s == 200 and b == 'yes:2', '4j. Admin website can save from its own page', (s, b))

    print('--- 5. Forged requests from other websites are blocked')
    s, _, _ = req(P, 'POST', '/api/state?expect=2', '{"evil":1}', dict(basic(PASS), Origin='https://evil.example'))
    check(s == 403, '5a. Save with passcode but Origin of another site: 403', s)
    s, _, _ = req(P, 'GET', '/api/state', headers=dict(basic(PASS), **{'Sec-Fetch-Site': 'cross-site'}))
    check(s == 403, '5b. Read marked cross-site by the browser: 403', s)
    s, _, b = req(P, 'GET', '/api/state', headers=appkey())
    check(b.startswith('2\n') and 'evil' not in b, '5c. ...data unchanged', b[:40])
    s, h, _ = req(P, 'OPTIONS', '/api/state')
    check(s == 204 and 'X-OneStop-Key' in h.get('access-control-allow-headers', ''), '5d. Pre-flight still answers (no data)', s)

    print('--- 6. Bad input is rejected and changes nothing')
    s, _, _ = req(P, 'POST', '/api/state', '{"broken": ', appkey())
    check(s == 400, '6a. Broken JSON: 400', s)
    s, _, _ = req(P, 'POST', '/api/state', '[1,2,3]}', appkey())
    check(s == 400, '6b. Not a JSON object: 400', s)
    s, _, _ = req(P, 'POST', '/api/state', b'{"x":"\xff\xfe"}', appkey())
    check(s == 400, '6c. Invalid UTF-8: 400', s)
    s, _, _ = req(P, 'POST', '/api/state', None, appkey(), raw_len='-5')
    check(s == 400, '6d. Negative length: 400 (no hang)', s)
    s, _, _ = req(P, 'POST', '/api/state', None, appkey(), raw_len='abc')
    check(s == 400, '6e. Non-number length: 400', s)
    s, _, _ = req(P, 'POST', '/api/state', None, appkey(), raw_len=str(30 * 1024 * 1024))
    check(s == 413, '6f. 30 MB upload: refused before reading it', s)
    s, _, _ = req(P, 'POST', '/index.html', '{}', basic(PASS))
    check(s == 404, '6g. Saving anywhere but /api/state: 404', s)
    s, _, b = req(P, 'POST', '/api/state?expect=2', '', appkey())
    check(s == 400, '6i. Empty save (would wipe everything): refused', (s, b))
    s, _, b = req(P, 'POST', '/api/state', '   ', basic(PASS))
    check(s == 400, '6j. Blank save from the Admin website: refused too', (s, b))
    s, _, b = req(P, 'GET', '/api/state', headers=appkey())
    check(b == '2\n{"customers":{},"a":1}', '6h. ...data still exactly as before', b)

    print('--- 7. Security headers')
    s, h, _ = req(P, 'GET', '/', headers=dict(basic(PASS), **{'X-Forwarded-Proto': 'https'}))
    check(h.get('x-content-type-options') == 'nosniff' and h.get('x-frame-options') == 'DENY'
          and h.get('referrer-policy') == 'no-referrer', '7a. nosniff, no framing, no referrer', h)
    check('max-age' in h.get('strict-transport-security', ''), '7b. HTTPS-only (HSTS) when served over https', h.get('strict-transport-security'))
    check(h.get('cache-control') == 'no-store', '7c. Admin pages are not cached', h.get('cache-control'))

    print('--- 8. Guessing is locked out')
    t0 = time.time()
    codes = [req(P, 'GET', '/', headers=dict(basic('guess-%d' % i), **{'X-Real-IP': '203.0.113.9'}))[0] for i in range(10)]
    took = time.time() - t0
    check(codes[:9] == [401] * 9 and codes[9] == 429, '8a. 10 wrong passcodes: the 10th locks the address', codes)
    check(took >= 9, '8b. Each wrong guess is slowed to 1 s (%.1f s for 10)' % took, took)
    s, _, _ = req(P, 'GET', '/', headers=dict(basic(PASS), **{'X-Real-IP': '203.0.113.9'}))
    check(s == 429, '8c. While locked, even the right passcode is refused', s)
    s, _, _ = req(P, 'GET', '/', headers=dict(basic(PASS), **{'X-Real-IP': '198.51.100.7'}))
    check(s == 200, '8d. Other people are not locked out', s)
    codes = [req(P, 'GET', '/api/state', headers=dict(appkey('bad-key-%02d-xxxxxxxxxxxxxxxx' % i), **{'X-Real-IP': '203.0.113.20'}))[0] for i in range(11)]
    check(codes[-1] == 429, '8e. 10 wrong app keys: address locked', codes)
    codes = [req(P, 'GET', '/api/state', headers={'X-Real-IP': '203.0.113.30'})[0] for _ in range(20)]
    s, _, _ = req(P, 'GET', '/api/state', headers=dict(appkey(), **{'X-Real-IP': '203.0.113.30'}))
    check(set(codes) == {401} and s == 200, '8f. An old app polling without a key does not lock its network out', (set(codes), s))

    if '--slow' in sys.argv:
        print('--- 9. Slow clients are dropped')
        sock = socket.create_connection(('127.0.0.1', P))
        sock.sendall(b'GET / HTTP/1.1\r\nHost: x\r\n')       # never finishes the request
        s, _, _ = req(P, 'GET', '/api/hello')
        check(s == 200, '9a. Others are served while a slow client hangs', s)
        sock.settimeout(70)
        t0 = time.time()
        try:
            closed = sock.recv(10) == b''
        except Exception:
            closed = False
        check(closed and time.time() - t0 < 70, '9b. Hanging connection closed after about 60 s (%.0f s)' % (time.time() - t0))
finally:
    srv.terminate()
    srv.wait()

folder = os.path.dirname(data)
backups = [f for f in os.listdir(folder) if '.backup-' in f]
check(len(backups) == 1 and open(os.path.join(folder, backups[0]), encoding='utf-8').read().startswith('1\n'),
      '9c. A daily backup of the data file is kept next to it', backups)

print('--- 10. Data survives a restart (Railway volume)')
srv, data = start(9302, {'ONESTOP_ADMIN_PASSCODE': PASS, 'ONESTOP_APP_KEY': KEY}, data)
try:
    s, _, b = req(9302, 'GET', '/api/state', headers=appkey())
    check(b == '2\n{"customers":{},"a":1}', '10a. Same data and version after restarting', b)
finally:
    srv.terminate()
    srv.wait()

print('--- 11. With no passcode or key (laptop on Tailscale) nothing changes')
srv, _ = start(9303, {})
try:
    s, _, _ = req(9303, 'GET', '/')
    check(s == 200, '11a. Admin website opens without a passcode', s)
    s, _, _ = req(9303, 'GET', '/api/state')
    check(s == 200, '11b. Apps without a key work', s)
    s, _, _ = req(9303, 'POST', '/api/state', '{"x":', None)
    check(s == 400, '11c. Bad input is still rejected', s)
finally:
    srv.terminate()
    srv.wait()

print('--- 12. Passcode only (first step: old apps keep working)')
srv, _ = start(9304, {'ONESTOP_ADMIN_PASSCODE': PASS})
try:
    s, _, _ = req(9304, 'GET', '/')
    check(s == 401, '12a. Admin website locked', s)
    s, _, _ = req(9304, 'GET', '/api/state')
    check(s == 200, '12b. Apps without a key still work', s)
finally:
    srv.terminate()
    srv.wait()

print('--- 13. Without ONESTOP_BEHIND_PROXY a faked X-Real-IP is ignored')
srv, _ = start(9305, {'ONESTOP_ADMIN_PASSCODE': PASS, 'ONESTOP_APP_KEY': KEY})
try:
    codes = [req(9305, 'GET', '/api/state', headers=dict(appkey('bad-key-%02d-xxxxxxxxxxxxxxxx' % i), **{'X-Real-IP': '10.9.8.%d' % i, 'X-Forwarded-For': '10.7.6.%d' % i}))[0] for i in range(11)]
    check(codes[-1] == 429, '13a. A new fake address on every guess does not escape the lockout', codes)
    s, _, _ = req(9305, 'GET', '/api/state', headers=dict(appkey(), **{'X-Real-IP': '198.51.100.99'}))
    check(s == 429, '13b. ...and a fake address cannot get round it afterwards', s)
finally:
    srv.terminate()
    srv.wait()

print('--- 14. Behind a proxy, faking someone else\'s address only locks the fake one')
srv, _ = start(9306, {'ONESTOP_ADMIN_PASSCODE': PASS, 'ONESTOP_APP_KEY': KEY, 'ONESTOP_BEHIND_PROXY': '1'})
try:
    for i in range(10):
        req(9306, 'GET', '/api/state', headers=dict(appkey('bad-key-%02d-xxxxxxxxxxxxxxxx' % i), **{'X-Real-IP': '203.0.113.50'}))
    s, _, _ = req(9306, 'GET', '/api/state', headers=dict(appkey(), **{'X-Real-IP': '203.0.113.51'}))
    check(s == 200, '14a. Another visitor still gets in', s)
finally:
    srv.terminate()
    srv.wait()

print('\n%d/%d security tests passed' % (sum(results), len(results)))
sys.exit(0 if all(results) else 1)
