// End-to-end: laptop server + Admin website (served by it) + Customer and Business apps (separate "phones").
// The apps get a stand-in for the Java bridge's server mode that talks HTTP to the real server.
// Usage: node server_e2e.js <server port> <apps static port> <server folder> <out.json>
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const [sport, aport, sdir, outFile] = process.argv.slice(2);
const SERVER = `http://127.0.0.1:${sport}`;
const APPS = `http://127.0.0.1:${aport}`;
const KEY = 'onestop-local-v3';
const ADDR = 'Room 214, Hostel B, IIM Ranchi Campus';

// Same contract as NativeBridge.java in server mode: settings in the app's own storage, HTTP to the server.
const JAVA_SERVER_MODE = `(() => {
  const P = 'mock-java-server';
  const pref = () => { try { return localStorage.getItem(P) || ''; } catch (e) { return ''; } };
  let online = true;
  function x(m, u, b) { const r = new XMLHttpRequest(); r.open(m, u, false); r.send(b == null ? null : b); if (r.status !== 200) throw new Error('HTTP ' + r.status); return r.responseText; }
  const srv = () => /^https?:/.test(pref());
  const call = (fn, bad) => { try { const v = fn(); online = true; return v; } catch (e) { online = false; return bad; } };
  window.OneStopNative = {
    getServer: () => pref(),
    setServer: (v) => { localStorage.setItem(P, v); return 'yes'; },
    checkServer: (u) => { try { return x('GET', u.replace(/\\/+$/, '') + '/api/hello') === 'onestop-local' ? 'yes' : 'no'; } catch (e) { return 'no'; } },
    serverLabel: () => srv() ? pref().replace(/^https?:\\/\\//, '') : '',
    status: () => !srv() ? 'local' : (online ? 'online' : 'offline'),
    available: () => srv() ? 'yes' : 'no',
    version: () => srv() ? call(() => x('GET', pref() + '/api/version?' + Math.random()).trim(), '') : '',
    getVersioned: () => srv() ? call(() => x('GET', pref() + '/api/state?' + Math.random()), '') : '',
    get: () => { const v = window.OneStopNative.getVersioned(); const i = v.indexOf('\\n'); return i < 0 ? '' : v.slice(i + 1); },
    setIf: (v, e) => srv() ? call(() => x('POST', pref() + '/api/state?expect=' + encodeURIComponent(e || ''), String(v)), 'no') : 'no',
    set: (v) => window.OneStopNative.setIf(v, ''),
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

async function phone(kind) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
  await ctx.addInitScript(JAVA_SERVER_MODE);
  const page = await ctx.newPage();
  page.on('pageerror', e => jsErrors.push(`${kind}: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_CONNECTION_REFUSED/.test(m.text())) jsErrors.push(`${kind} console: ${m.text()}`); });
  await page.goto(`${APPS}/${kind}/index.html`);
  return { ctx, page, kind };
}
async function ready(p, v) { await p.waitForFunction(v => window[v] && window[v].state && window[v].state.ready, v, { timeout: 15000 }); }

(async () => {
  for (const f of ['onestop-data.txt', 'onestop-data.txt.old']) { try { fs.unlinkSync(path.join(sdir, f)); } catch (e) {} }
  await startServer();
  browser = await chromium.launch();
  const connect = async (kind) => { const a = await phone(kind); await q(a.page, 'server-panel').waitFor({ timeout: 8000 }); await fill(a.page, 'server-input', `127.0.0.1:${sport}`); await click(a.page, 'server-connect'); await ready(a.page, kind === 'customer' ? '__oslCustomer' : '__oslBusiness'); return a; };
  const sess = p => p.evaluate(() => window.OneStopStore.get().session);
  let bizA, bizB, custA, custB, idA;
  await scenario('1. Phone A registers a business and is signed in to it', async () => {
    bizA = await connect('business');
    const r = await bizA.page.evaluate(() => window.OneStopStore.api.register({ name: 'Rawat Mobile Care', owner: 'Mayank', type: 'service', cat: 'mobile', address: 'Main Road', loc: 'iim', phone: '9123450001', email: 'a@ex.com', desc: 'Screen and battery replacement for all phones.', open: 9, close: 21 }));
    expect(r.ok, JSON.stringify(r)); idA = (await sess(bizA.page)).biz; expect(idA, 'not signed in');
  });
  await scenario('2. Phone B opens the Business app: NOT signed in, sees the sign-in list', async () => {
    bizB = await connect('business'); await bizB.page.waitForTimeout(1500);
    expect(!(await sess(bizB.page)).biz, 'phone B was signed in as ' + (await sess(bizB.page)).biz);
    await q(bizB.page, 'login-' + idA).waitFor({ timeout: 5000 });
  });
  await scenario('3. Phone B registers its own business; phone A stays on Rawat Mobile Care', async () => {
    await bizB.page.evaluate(() => window.OneStopStore.api.register({ name: 'Campus Daily Needs', owner: 'Anjali', type: 'retail', cat: 'grocery', address: 'Near Hostel C', loc: 'iim', phone: '9123450003', email: 'b@ex.com', desc: 'Groceries and snacks near the campus.', open: 9, close: 21 }));
    await bizA.page.waitForTimeout(2000);
    const a = (await sess(bizA.page)).biz, b = (await sess(bizB.page)).biz;
    expect(a === idA && b && b !== idA, `A=${a} B=${b}`);
  });
  await scenario('4. Customer on phone A signs in; customer app on phone B is still signed out', async () => {
    custA = await connect('customer');
    const r = await custA.page.evaluate(() => window.OneStopStore.api.signIn({ name: 'Priya Sharma', phone: '9876500011' })); expect(r.ok, JSON.stringify(r));
    custB = await connect('customer'); await custB.page.waitForTimeout(1500);
    expect(!(await sess(custB.page)).cust, 'phone B customer signed in as ' + (await sess(custB.page)).cust);
    await custA.page.waitForTimeout(1500); expect((await sess(custA.page)).cust, 'phone A was signed out');
  });
  await scenario('5. Closing and reopening the app keeps that phone signed in', async () => {
    const p2 = await custA.ctx.newPage(); await custA.page.close(); custA.page = p2;
    await p2.goto(`${APPS}/customer/index.html`); await ready(p2, '__oslCustomer');
    expect((await sess(p2)).cust, 'signed out after reopening');
    const b2 = await bizA.ctx.newPage(); await bizA.page.close(); await b2.goto(`${APPS}/business/index.html`); await ready(b2, '__oslBusiness');
    expect((await sess(b2)).biz === idA, 'business signed out after reopening');
  });
  await scenario('6. The server copy holds nobody\'s sign-in', async () => {
    const t = await (await fetch(`${SERVER}/api/state`)).text(); const d = JSON.parse(t.slice(t.indexOf('\n') + 1));
    expect(!d.session.cust && !d.session.biz, JSON.stringify(d.session));
  });
  await scenario('7. No JavaScript errors', async () => { expect(jsErrors.length === 0, jsErrors.slice(0, 3).join(' | ')); });
  await browser.close(); await stopServer();
  fs.writeFileSync(outFile, JSON.stringify({ results, jsErrors }, null, 1));
  console.log(`\n${results.filter(r => r.status === 'pass').length}/${results.length} multi-device scenarios passed`);
})().catch(e => { console.error(e); try { server.kill(); } catch (x) {} process.exit(1); });
