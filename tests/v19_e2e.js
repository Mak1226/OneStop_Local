// v1.9: business side menu, no add-to-cart pop-up, saved-address picker, CUS-/BIZ- IDs, server activity log.
// Usage: node v19_e2e.js <server port> <apps port> <server folder>
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const [sport, aport, sdir] = process.argv.slice(2);
const SERVER = `http://127.0.0.1:${sport}`;
const APPS = `http://127.0.0.1:${aport}`;
const JAVA = `(() => {
  let online = true, who = '';
  function x(m, u, b) { const r = new XMLHttpRequest(); r.open(m, u, false); if (who) r.setRequestHeader('X-OneStop-Who', who); r.send(b == null ? null : b); if (r.status !== 200) throw new Error('HTTP ' + r.status); return r.responseText; }
  const call = (fn, bad) => { try { const v = fn(); online = true; return v; } catch (e) { online = false; return bad; } };
  const S = '${SERVER}';
  window.OneStopNative = {
    getServer: () => S, setServer: () => 'yes', checkServer: (u) => { try { return x('GET', u + '/api/hello') === 'onestop-local' ? 'yes' : 'no'; } catch (e) { return 'no'; } },
    serverLabel: () => S.replace(/^https?:\\/\\//, ''), status: () => online ? 'online' : 'offline', available: () => 'yes',
    version: () => call(() => x('GET', S + '/api/version?' + Math.random()).trim(), ''),
    getVersioned: () => call(() => x('GET', S + '/api/state?' + Math.random()), ''),
    get: () => { const v = window.OneStopNative.getVersioned(); const i = v.indexOf('\\n'); return i < 0 ? '' : v.slice(i + 1); },
    setIf: (v, e) => call(() => x('POST', S + '/api/state?expect=' + encodeURIComponent(e || ''), String(v)), 'no'),
    set: (v) => window.OneStopNative.setIf(v, ''),
    setWho: (w) => { who = String(w || ''); return 'yes'; },
  };
})();`;
const results = [], jsErrors = [];
let log = '';
async function scenario(name, fn) {
  const t0 = Date.now();
  try { const d = await fn(); results.push({ name, ok: true, d: d || '' }); }
  catch (e) { results.push({ name, ok: false, d: String(e.message || e).split('\n')[0].slice(0, 300) }); }
  const r = results[results.length - 1];
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${name}${r.d ? '  — ' + r.d : ''}  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}
const expect = (c, m) => { if (!c) throw new Error(m); };
const q = (p, id) => p.locator(`[data-qa="${id}"] >> visible=true`).first();
async function click(p, id, timeout = 6000) { await q(p, id).click({ timeout }); await p.waitForTimeout(200); }
async function fill(p, id, v) { await q(p, id).fill(String(v)); await p.waitForTimeout(60); }
async function pick(p, id, v) { await q(p, id).selectOption(String(v)); await p.waitForTimeout(80); }
const visible = (p, id) => p.locator(`[data-qa="${id}"] >> visible=true`).count();
const st = p => p.evaluate(() => window.OneStopStore.get());
const waitLog = async (re, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (re.test(log)) return; await new Promise(r => setTimeout(r, 100)); } throw new Error('log never showed ' + re); };

(async () => {
  for (const f of ['onestop-data.txt', 'onestop-data.txt.old']) { try { fs.unlinkSync(path.join(sdir, f)); } catch (e) {} }
  const server = spawn('python3', ['-u', path.join(sdir, 'onestop_server.py'), '--port', sport], { stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.on('data', d => { log += d; }); server.stderr.on('data', d => { log += d; });
  await new Promise(r => setTimeout(r, 900));
  fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
  const browser = await chromium.launch();
  async function phone(kind) {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
    await ctx.addInitScript(JAVA);
    const page = await ctx.newPage();
    page.on('pageerror', e => jsErrors.push(`${kind}: ${e.message}`));
    await page.goto(`${APPS}/${kind}/index.html`);
    return page;
  }
  let biz, cust, admin, bizId, custId, pid;

  await scenario('1. Business registers and gets a BIZ- ID; server log names it', async () => {
    biz = await phone('business');
    await q(biz, 'osl-auth').waitFor({ timeout: 10000 });
    await click(biz, 'tab-signup'); await click(biz, 'auth-register');
    await fill(biz, 'r-name', 'Rawat Kirana'); await fill(biz, 'r-owner', 'Mayank Rawat'); await pick(biz, 'r-type', 'retail'); await pick(biz, 'r-cat', 'grocery');
    await fill(biz, 'r-address', 'Shop 3, Main Gate Road'); await pick(biz, 'r-loc', 'iim'); await fill(biz, 'r-phone', '9123450001'); await fill(biz, 'r-email', 'rawat@example.com');
    await fill(biz, 'r-desc', 'Daily groceries, milk and snacks delivered on campus.'); await click(biz, 'r-submit');
    await biz.waitForFunction(() => window.OneStopStore.get().session.biz, null, { timeout: 6000 });
    bizId = (await st(biz)).session.biz;
    expect(/^BIZ-1\d{3}$/.test(bizId), 'id ' + bizId);
    await waitLog(new RegExp(bizId + ' \\(Rawat Kirana\\) registered'));
    await waitLog(new RegExp('SIGNED IN.*' + bizId + ' \\(Rawat Kirana\\)'));
    return bizId;
  });

  await scenario('2. Business app: no tab row; the menu button opens a side menu, a tap navigates and closes it', async () => {
    expect(await visible(biz, 'nav-dash') === 0, 'navigation still visible without opening the menu');
    expect((await q(biz, 'side-menu').count()) === 0, 'side menu visible before opening');
    await click(biz, 'nav-menu');
    await q(biz, 'side-menu').waitFor({ timeout: 3000 });
    const idText = await q(biz, 'biz-id').textContent();
    expect(idText.indexOf(bizId) >= 0, 'menu shows ' + idText);
    const items = await biz.locator('[data-qa="side-menu"] [data-qa^="nav-"]').allTextContents();
    await click(biz, 'nav-settings');
    await biz.waitForTimeout(400);
    expect((await visible(biz, 'side-menu')) === 0, 'menu still open after navigating');
    expect((await biz.evaluate(() => window.__oslBusiness.state.screen)) === 'settings', 'not on settings');
    await click(biz, 'nav-menu'); await q(biz, 'side-menu').waitFor({ timeout: 3000 });
    expect(await biz.evaluate(() => window.__oslBack()) === true, 'back not handled');
    await biz.waitForTimeout(400);
    expect((await visible(biz, 'side-menu')) === 0, 'Android back did not close the menu');
    await click(biz, 'nav-menu'); await biz.mouse.click(400, 450); await biz.waitForTimeout(400);
    expect((await visible(biz, 'side-menu')) === 0, 'tapping outside did not close the menu');
    await biz.screenshot({ path: path.join(__dirname, 'shots', 'v19-biz-closed.png') });
    await click(biz, 'nav-menu'); await biz.waitForTimeout(350);
    await biz.screenshot({ path: path.join(__dirname, 'shots', 'v19-biz-menu.png') });
    await biz.evaluate(() => window.__oslBack());
    return items.map(s => s.trim()).join(', ');
  });

  await scenario('3. Admin approves; log says Admin approved BIZ-… and settings/product edits are described', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    admin = await ctx.newPage();
    await admin.goto(SERVER + '/');
    await admin.waitForFunction(() => window.__oslAdmin && window.__oslAdmin.state.ready, null, { timeout: 15000 });
    await waitLog(/CONNECTED.*Admin/);
    const r = await admin.evaluate(id => window.OneStopStore.api.approve(id), bizId);
    expect(r.ok, JSON.stringify(r));
    await waitLog(new RegExp('Approved ' + bizId + ' \\(Rawat Kirana\\)'));
    const r2 = await biz.evaluate(id => { const A = window.OneStopStore.api; A.updateBiz(id, { delivery: { on: true, fee: 20, freeOver: 0 } }); return A.saveItem(id, 'product', { name: 'Amul Milk 500ml', price: 30, stock: 20, group: 'Dairy', mrp: 30 }); }, bizId);
    expect(r2.ok, JSON.stringify(r2));
    await waitLog(/turned delivery on/);
    await waitLog(/added product "Amul Milk 500ml"/);
    pid = (await st(biz)).businesses[bizId].products[0].id;
  });

  await scenario('4. Customer signs up with a CUS- ID shown on the profile; log says who signed in', async () => {
    cust = await phone('customer');
    await q(cust, 'osl-auth').waitFor({ timeout: 10000 });
    await click(cust, 'tab-signup'); await fill(cust, 'auth-up-name', 'Aditi Verma'); await fill(cust, 'auth-up-phone', '9876500011'); await click(cust, 'auth-up-go');
    await cust.waitForFunction(() => window.OneStopStore.get().session.cust, null, { timeout: 6000 });
    custId = (await st(cust)).session.cust;
    expect(/^CUS-1\d{3}$/.test(custId), 'id ' + custId);
    await waitLog(new RegExp('SIGNED IN.*' + custId + ' \\(Aditi Verma\\)'));
    await cust.evaluate(() => window.__oslCustomer.go('profile', {}));
    expect((await q(cust, 'cust-id').textContent()).indexOf(custId) >= 0, 'profile has no ID');
    return custId;
  });

  await scenario('5. Adding to cart shows no pop-up over the cart', async () => {
    await cust.evaluate(id => window.__oslCustomer.openBiz(id), bizId);
    await click(cust, 'add-' + pid);
    for (let i = 0; i < 8; i++) { expect((await visible(cust, 'toast')) === 0, 'a pop-up appeared'); await cust.waitForTimeout(120); }
    await q(cust, 'view-cart').waitFor({ timeout: 3000 });
    await cust.screenshot({ path: path.join(__dirname, 'shots', 'v19-cust-added.png') });
  });

  await scenario('6. First delivery: type an address (save to profile is on), place order; address lands in the profile', async () => {
    await click(cust, 'view-cart');
    await q(cust, 'co-address').waitFor({ timeout: 3000 });
    expect((await q(cust, 'coA-addr-save').getAttribute('aria-checked')) === 'true', 'save is not on by default');
    await fill(cust, 'co-address', 'Room 214, Hostel B, IIM Ranchi Campus');
    await click(cust, 'pay-cod'); await click(cust, 'place-order');
    await cust.waitForFunction(() => window.__oslCustomer.state.screen === 'tx', null, { timeout: 6000 });
    await cust.waitForFunction(() => { const s = window.OneStopStore.get(); return s.customers[s.session.cust].addresses.length === 1; }, null, { timeout: 6000 });
    const a = (await st(cust)).customers[custId].addresses[0];
    expect(a.label === 'Home' && /Hostel B/.test(a.text), JSON.stringify(a));
    await waitLog(new RegExp(custId + ' \\(Aditi Verma\\) placed order OD-\\d+ at ' + bizId + ' \\(Rawat Kirana\\)'));
    await waitLog(new RegExp(custId + ' \\(Aditi Verma\\) saved address "Home"'));
  });

  await scenario('7. Next delivery: the saved address is already picked as a card; "Add a new address" opens the form', async () => {
    await cust.evaluate(id => window.__oslCustomer.openBiz(id), bizId);
    await click(cust, 'add-' + pid); await click(cust, 'view-cart');
    await q(cust, 'co-addr-0').waitFor({ timeout: 3000 });
    expect((await visible(cust, 'co-address')) === 0, 'address box shown although a saved address is picked');
    expect((await cust.evaluate(() => window.__oslCustomer.state.co.address)) === 'Room 214, Hostel B, IIM Ranchi Campus', 'saved address not selected');
    await cust.screenshot({ path: path.join(__dirname, 'shots', 'v19-cust-cart.png'), fullPage: true });
    await click(cust, 'coA-addr-new');
    await q(cust, 'co-address').waitFor({ timeout: 3000 });
    expect((await cust.evaluate(() => window.__oslCustomer.state.co.address)) === '', 'new address not empty');
    await fill(cust, 'co-address', 'Faculty Block C, IIM Ranchi');
    await cust.screenshot({ path: path.join(__dirname, 'shots', 'v19-cust-new.png'), fullPage: true });
    await click(cust, 'co-addr-0');
    expect((await cust.evaluate(() => window.__oslCustomer.state.co.address)) === 'Room 214, Hostel B, IIM Ranchi Campus', 'card did not select');
    expect((await visible(cust, 'co-address')) === 0, 'form still open');
  });

  await scenario('8. Business accepts the order: log shows the status change by the business', async () => {
    const t = (await st(biz)).orders[0];
    const r = await biz.evaluate(id => window.OneStopStore.api.respond ? null : null, t.id);
    const names = await biz.evaluate(() => Object.keys(window.OneStopStore.api).filter(k => /accept|respond|decide/i.test(k)));
    const fn = names[0];
    const rr = await biz.evaluate(([fn, id]) => window.OneStopStore.api[fn](id, true), [fn, t.id]);
    expect(rr.ok, fn + ' ' + JSON.stringify(rr));
    await waitLog(new RegExp('Rawat Kirana\\) accepted ' + t.id));
    return fn;
  });

  await scenario('8b. Home-visit booking uses the same picker: saved address preselected, booking carries it', async () => {
    const id2 = await biz.evaluate(() => { const A = window.OneStopStore.api; const r = A.register({ name: 'Volt Electricals', owner: 'Ravi Kumar', type: 'service', cat: 'electrician', address: 'Main Road, Ranchi', loc: 'iim', phone: '9123450002', email: 'volt@example.com', desc: 'Electrical work for homes and hostels.', open: 0, close: 24 }); return r.id; });
    await admin.evaluate(id => window.OneStopStore.api.approve(id), id2);
    await biz.evaluate(id => window.OneStopStore.api.saveItem(id, 'service', { name: 'Fan repair', price: 149, dur: 30 }), id2);
    await cust.waitForTimeout(1500);
    const svcId = (await st(cust)).businesses[id2].services[0].id;
    await cust.evaluate(id => window.__oslCustomer.openBiz(id), id2); await cust.waitForTimeout(300);
    await click(cust, 'book-' + svcId);
    await cust.locator('[data-qa^="slot-"]:not([disabled]) >> visible=true').first().click(); await cust.waitForTimeout(150);
    await click(cust, 'mode-home');
    await q(cust, 'bk-addr-0').waitFor({ timeout: 3000 });
    expect((await visible(cust, 'address')) === 0, 'address box open although a saved address is picked');
    await cust.screenshot({ path: path.join(__dirname, 'shots', 'v19-cust-book.png'), fullPage: true });
    await fill(cust, 'problem', 'Ceiling fan makes noise and runs slowly.');
    await click(cust, 'confirm-booking');
    await cust.waitForFunction(() => window.__oslCustomer.state.screen === 'tx', null, { timeout: 6000 });
    const bk = (await st(cust)).bookings[0];
    expect(/Hostel B/.test(bk.address), 'booking address ' + bk.address);
    await waitLog(new RegExp('requested Fan repair from BIZ-\\d+ \\(Volt Electricals\\) \\(' + bk.id + '\\)'));
  });

  await scenario('9. Closing the customer app is logged as disconnected', async () => {
    await cust.context().close();
    await waitLog(new RegExp('DISCONNECTED.*' + custId + ' \\(Aditi Verma\\)'), 25000);
  });

  await scenario('10. No JavaScript errors', async () => { expect(!jsErrors.length, jsErrors.join(' | ')); });

  await browser.close();
  server.kill('SIGINT');
  fs.writeFileSync(path.join(__dirname, 'v19-server-log.txt'), log);
  const ok = results.filter(r => r.ok).length;
  console.log(`\n${ok}/${results.length} v1.9 scenarios passed`);
  process.exit(ok === results.length ? 0 : 1);
})();
