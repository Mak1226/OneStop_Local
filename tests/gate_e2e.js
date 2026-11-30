// Phone apps with the built-in server address: connection screen, sign in / sign up, two phones.
// Usage: node gate_e2e.js <server port> <apps port> <server folder> <out.json>
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const [sport, aport, sdir, outFile] = process.argv.slice(2);
const SERVER = `http://127.0.0.1:${sport}`;
const APPS = `http://127.0.0.1:${aport}`;
// Same contract as NativeBridge.java: a built-in server address, offline after a failed request.
const JAVA = `(() => {
  const DEFAULT = '${SERVER}';
  let online = true;
  const pref = () => { try { return localStorage.getItem('mock-java-server') || DEFAULT; } catch (e) { return DEFAULT; } };
  let who = '';
  function x(m, u, b) { const r = new XMLHttpRequest(); r.open(m, u, false); if (who) r.setRequestHeader('X-OneStop-Who', who); r.send(b == null ? null : b); if (r.status !== 200) throw new Error('HTTP ' + r.status); return r.responseText; }
  const call = (fn, bad) => { try { const v = fn(); online = true; return v; } catch (e) { online = false; return bad; } };
  window.OneStopNative = {
    getServer: () => pref(), setServer: (v) => { localStorage.setItem('mock-java-server', v); return 'yes'; },
    checkServer: (u) => { try { return x('GET', u.replace(/\\/+$/, '') + '/api/hello') === 'onestop-local' ? 'yes' : 'no'; } catch (e) { return 'no'; } },
    serverLabel: () => pref().replace(/^https?:\\/\\//, ''), status: () => online ? 'online' : 'offline', available: () => 'yes',
    version: () => call(() => x('GET', pref() + '/api/version?' + Math.random()).trim(), ''),
    getVersioned: () => call(() => x('GET', pref() + '/api/state?' + Math.random()), ''),
    get: () => { const v = window.OneStopNative.getVersioned(); const i = v.indexOf('\\n'); return i < 0 ? '' : v.slice(i + 1); },
    setIf: (v, e) => call(() => x('POST', pref() + '/api/state?expect=' + encodeURIComponent(e || ''), String(v)), 'no'),
    set: (v) => window.OneStopNative.setIf(v, ''),
    setWho: (w) => { who = String(w || ''); return 'yes'; },
  };
})();`;
const results = [], jsErrors = [];
let browser, server;
function startServer(extra = []) {
  server = spawn('python3', [path.join(sdir, 'onestop_server.py'), '--port', sport, ...extra], { stdio: 'ignore' });
  return new Promise(r => setTimeout(r, 900));
}
function stopServer() { return new Promise(r => { server.once('exit', r); server.kill('SIGINT'); }); }
async function scenario(name, fn) {
  const t0 = Date.now();
  try { const d = await fn(); results.push({ name, status: 'pass', detail: d || '' }); }
  catch (e) { results.push({ name, status: 'fail', detail: String(e.message || e).split('\n')[0].slice(0, 300) }); }
  const r = results[results.length - 1];
  console.log(`${r.status === 'pass' ? 'PASS' : 'FAIL'}  ${name}${r.detail ? '  — ' + r.detail : ''}  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}
const expect = (c, m) => { if (!c) throw new Error(m); };
const q = (p, id) => p.locator(`[data-qa="${id}"] >> visible=true`).first();
async function click(p, id, timeout = 6000) { await q(p, id).click({ timeout }); await p.waitForTimeout(150); }
async function fill(p, id, v) { await q(p, id).fill(String(v)); await p.waitForTimeout(60); }
async function pick(p, id, v) { await q(p, id).selectOption(String(v)); await p.waitForTimeout(80); }
const st = p => p.evaluate(() => window.OneStopStore.get());
async function seeText(p, t, timeout = 6000) { await p.waitForFunction(t => document.body.innerText.indexOf(t) >= 0, t, { timeout }); }
async function seeQa(p, id, re, timeout = 6000) { await p.waitForFunction(([id, src]) => { const e = [...document.querySelectorAll(`[data-qa="${id}"]`)].find(x => x.getClientRects().length); return e && new RegExp(src).test(e.textContent.replace(/\s+/g, ' ').trim()); }, [id, re.source], { timeout }); }

async function phoneOld(kind) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
  await ctx.addInitScript(JAVA_SERVER_MODE);
  const page = await ctx.newPage();
  page.on('pageerror', e => jsErrors.push(`${kind}: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_CONNECTION_REFUSED/.test(m.text())) jsErrors.push(`${kind} console: ${m.text()}`); });
  await page.goto(`${APPS}/${kind}/index.html`);
  return { ctx, page, kind };
}
async function ready(p, v) { await p.waitForFunction(v => window[v] && window[v].state && window[v].state.ready, v, { timeout: 15000 }); }


async function phone(kind) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
  await ctx.addInitScript(JAVA);
  const page = await ctx.newPage();
  page.on('pageerror', e => jsErrors.push(`${kind}: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_CONNECTION_REFUSED/.test(m.text())) jsErrors.push(`${kind} console: ${m.text()}`); });
  await page.goto(`${APPS}/${kind}/index.html`);
  return { ctx, page, kind };
}
const vis = (p, id) => p.locator(`[data-qa="${id}"] >> visible=true`).first();
const shown = async (p, id) => (await p.locator(`[data-qa="${id}"]`).first().evaluate(e => getComputedStyle(e).display !== 'none').catch(() => false));
const sess = p => p.evaluate(() => window.OneStopStore.get().session);

(async () => {
  for (const f of ['onestop-data.txt', 'onestop-data.txt.old']) { try { fs.unlinkSync(path.join(sdir, f)); } catch (e) {} }
  browser = await chromium.launch();
  let c1, c2, b1, b2, bizId;

  await scenario('1. Server off: the app opens on a clear “Can’t connect” screen; Reconnect explains it is still down', async () => {
    c1 = await phone('customer');
    await vis(c1.page, 'osl-connect').waitFor({ timeout: 10000 });
    const t = await c1.page.evaluate(() => document.getElementById('osl-connect').innerText);
    expect(/Can’t connect to OneStop/.test(t) && t.includes('127.0.0.1:' + sport) && /Tailscale/.test(t), 'message: ' + t.slice(0, 160));
    await click(c1.page, 'reconnect');
    await c1.page.waitForFunction(() => /Still can’t reach/.test(document.querySelector('[data-qa="connect-status"]').textContent), null, { timeout: 8000 });
    expect(!(await shown(c1.page, 'osl-auth')), 'sign-in screen showing while offline');
  });

  await scenario('2. Server starts: Reconnect (or the automatic retry) loads the app and opens on Sign in / Sign up', async () => {
    await startServer();
    await vis(c1.page, 'reconnect').click({ timeout: 1500 }).catch(() => {});   // it may already have reconnected by itself
    await c1.page.waitForFunction(() => window.__oslCustomer && window.__oslCustomer.state.ready, null, { timeout: 15000 });
    await vis(c1.page, 'osl-auth').waitFor({ timeout: 8000 });
    expect(!(await shown(c1.page, 'osl-connect')), 'connection screen still showing');
  });

  await scenario('3. Customer signs up with name and mobile; the app opens', async () => {
    const p = c1.page;
    await click(p, 'tab-signup'); await fill(p, 'auth-up-name', 'Priya Sharma'); await fill(p, 'auth-up-phone', '98765 00011'); await click(p, 'auth-up-go');
    await p.waitForFunction(() => getComputedStyle(document.getElementById('osl-auth')).display === 'none', null, { timeout: 6000 });
    expect((await sess(p)).cust, 'not signed in');
  });

  await scenario('4. Second phone: unknown number is refused, the same number cannot sign up again, Sign in works', async () => {
    c2 = await phone('customer'); const p = c2.page;
    await vis(p, 'osl-auth').waitFor({ timeout: 10000 });
    await fill(p, 'auth-in-phone', '9000000009'); await click(p, 'auth-in-go');
    await seeQa(p, 'auth-error', /No account with this number/);
    await click(p, 'tab-signup'); await fill(p, 'auth-up-name', 'Someone Else'); await fill(p, 'auth-up-phone', '9876500011'); await click(p, 'auth-up-go');
    await seeQa(p, 'auth-error', /already has an account/);
    await click(p, 'tab-signin'); await fill(p, 'auth-in-phone', '+91 98765 00011'); await click(p, 'auth-in-go');
    await p.waitForFunction(() => getComputedStyle(document.getElementById('osl-auth')).display === 'none', null, { timeout: 6000 });
    const a = await sess(c1.page), b = await sess(p);
    expect(a.cust === b.cust, 'different accounts for one number');
  });

  await scenario('5. Signing out on one phone brings back the sign-in screen there only', async () => {
    await c2.page.evaluate(() => window.OneStopStore.api.signOut());
    await vis(c2.page, 'osl-auth').waitFor({ timeout: 5000 });
    await c1.page.waitForTimeout(1500);
    expect(!(await shown(c1.page, 'osl-auth')) && (await sess(c1.page)).cust, 'phone 1 was signed out too');
  });

  await scenario('6. Business app: unknown number refused; Sign up opens registration; Back returns to sign-in', async () => {
    b1 = await phone('business'); const p = b1.page;
    await vis(p, 'osl-auth').waitFor({ timeout: 10000 });
    await fill(p, 'auth-in-phone', '9123459999'); await click(p, 'auth-in-go');
    await seeQa(p, 'auth-error', /No business is registered with this number/);
    await click(p, 'tab-signup'); await click(p, 'auth-register');
    await vis(p, 'r-name').waitFor({ timeout: 5000 });
    expect(!(await shown(p, 'osl-auth')), 'sign-in screen covers the registration form');
    expect(await p.evaluate(() => window.__oslBack()) === true, 'back not handled on the form');
    await vis(p, 'osl-auth').waitFor({ timeout: 5000 });
  });

  await scenario('7. Business registers through Sign up and lands in its dashboard', async () => {
    const p = b1.page;
    await click(p, 'tab-signup'); await click(p, 'auth-register');
    await fill(p, 'r-name', 'Rawat Mobile Care'); await fill(p, 'r-owner', 'Mayank Rawat'); await pick(p, 'r-type', 'service'); await pick(p, 'r-cat', 'mobile');
    await fill(p, 'r-address', 'Shop 3, Main Gate Road'); await pick(p, 'r-loc', 'iim'); await fill(p, 'r-phone', '9123450001'); await fill(p, 'r-email', 'rawat@example.com');
    await fill(p, 'r-desc', 'Screen and battery replacement for all phones, same day.'); await fill(p, 'r-idnum', 'UDYAM-JH-20-1112223'); await click(p, 'r-submit');
    await seeQa(p, 'status-banner', /under review/);
    expect(!(await shown(p, 'osl-auth')), 'sign-in screen still showing');
    bizId = (await sess(p)).biz;
  });

  await scenario('8. Business on a second phone signs in with the registered number', async () => {
    b2 = await phone('business'); const p = b2.page;
    await vis(p, 'osl-auth').waitFor({ timeout: 10000 });
    await fill(p, 'auth-in-phone', '09123450001'); await click(p, 'auth-in-go');
    await p.waitForFunction(() => getComputedStyle(document.getElementById('osl-auth')).display === 'none', null, { timeout: 6000 });
    expect((await sess(p)).biz === bizId, 'signed in to the wrong business');
  });

  await scenario('9. Server stops mid-use: connection screen appears; server back: it goes away by itself, still signed in', async () => {
    await stopServer();
    await vis(c1.page, 'osl-connect').waitFor({ timeout: 8000 });
    await startServer();
    await c1.page.waitForFunction(() => getComputedStyle(document.getElementById('osl-connect')).display === 'none', null, { timeout: 10000 });
    expect((await sess(c1.page)).cust && !(await shown(c1.page, 'osl-auth')), 'signed out after reconnecting');
  });

  await scenario('10. No JavaScript errors', async () => { expect(jsErrors.length === 0, jsErrors.slice(0, 3).join(' | ')); });

  for (const a of [c1, c2, b1, b2]) if (a) await a.page.screenshot({ path: path.join(__dirname, 'shots', `gate-${a.kind}-${[c1, c2, b1, b2].indexOf(a)}.png`) }).catch(() => {});
  await browser.close(); try { await stopServer(); } catch (e) {}
  fs.writeFileSync(outFile, JSON.stringify({ results, jsErrors }, null, 1));
  console.log(`\n${results.filter(r => r.status === 'pass').length}/${results.length} sign-in and connection scenarios passed`);
})().catch(e => { console.error(e); try { server.kill(); } catch (x) {} process.exit(1); });
