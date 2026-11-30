// Render launcher icon art with the Phosphor glyph used in each app's header.
// Writes <out>/<app>-fg.png (432px adaptive foreground, transparent) and <app>-legacy.png (192px full icon).
const { chromium } = require('playwright');
const path = require('path');
const out = process.argv[2];
const web = process.argv[3];
const apps = { customer: { glyph: 'ph-map-pin', bg: '#161826' }, business: { glyph: 'ph-storefront', bg: '#2b2741' } };
const page = (glyph, size, withBg, bg) => `<!doctype html><html><head>
<link rel="stylesheet" href="vendor/phosphor/fill/style.css">
<style>html,body{margin:0;background:transparent}
.c{width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;${withBg ? `background:radial-gradient(70% 70% at 30% 20%, #2b2741, ${bg} 70%);border-radius:${size * 0.22}px;` : ''}}
.b{width:${size * 0.5}px;height:${size * 0.5}px;border-radius:${size * 0.13}px;box-shadow:inset 0 0 0 ${size * 0.02}px #9184d9, 0 0 ${size * 0.12}px -${size * 0.02}px #9184d9;display:flex;align-items:center;justify-content:center;background:#221f36}
i{font-size:${size * 0.29}px;color:#d2cefd}</style></head>
<body><div class="c"><div class="b"><i class="ph-fill ${glyph}"></i></div></div></body></html>`;
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  const fs = require('fs');
  const tmp = path.join(web, 'customer', '_icon.html');
  const show = async (html) => { fs.writeFileSync(tmp, html); await p.goto('file://' + tmp); };
  for (const [name, a] of Object.entries(apps)) {
    // adaptive foreground: 108dp canvas, art inside the 66dp safe zone (size*0.5 box ≈ 54dp)
    await p.setViewportSize({ width: 432, height: 432 });
    await show(page(a.glyph, 432, false, a.bg));
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(300);
    await p.screenshot({ path: path.join(out, `${name}-fg.png`), omitBackground: true, clip: { x: 0, y: 0, width: 432, height: 432 } });
    // legacy full icon with its own rounded background, art scaled up to fill
    await p.setViewportSize({ width: 192, height: 192 });
    await show(page(a.glyph, 192, true, a.bg).replace(/\.b\{width:96px;height:96px/, '.b{width:120px;height:120px').replace(/i\{font-size:[\d.]+px/, 'i{font-size:70px'));
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(300);
    await p.screenshot({ path: path.join(out, `${name}-legacy.png`), omitBackground: true, clip: { x: 0, y: 0, width: 192, height: 192 } });
    // store-size preview (for the user's reference)
    await p.setViewportSize({ width: 512, height: 512 });
    await show(page(a.glyph, 512, true, a.bg).replace(/\.b\{width:256px;height:256px/, '.b{width:320px;height:320px').replace(/i\{font-size:[\d.]+px/, 'i{font-size:186px'));
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(300);
    await p.screenshot({ path: path.join(out, `${name}-512.png`), omitBackground: true, clip: { x: 0, y: 0, width: 512, height: 512 } });
  }
  fs.unlinkSync(tmp);
  await browser.close();
})();
