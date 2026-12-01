// Renders each board to a PNG. Usage: node render.cjs [scale] [board numbers...]
const { chromium } = require('playwright');
const path = require('path');

const NAMES = { 1: 'add-ons-page', 2: 'side-menu', 3: 'designs', 4: 'new-design', 5: 'templates', 6: 'editor', 7: 'download-or-use', 8: 'phone' };

(async () => {
  const scale = Number(process.argv[2] || 2);
  const which = process.argv.slice(3).length ? process.argv.slice(3) : Object.keys(NAMES);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1700, height: 1200 }, deviceScaleFactor: scale });
  for (const n of which) {
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() !== 'log') console.log(`[board ${n}] ${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e) => console.log(`[board ${n}] error: ${e.message}`));
    await page.goto(`file://${path.join(__dirname, 'board.html')}#${n}`);
    await page.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 15000 });
    const missing = await page.evaluate(() => [...document.querySelectorAll('i[data-lucide]')].map((i) => i.dataset.lucide));
    if (missing.length) console.log(`[board ${n}] icons not found: ${[...new Set(missing)].join(', ')}`);
    const out = path.join(__dirname, 'out', `${n}-${NAMES[n]}${scale === 1 ? '@1x' : ''}.png`);
    await page.locator('.board').screenshot({ path: out });
    console.log('wrote', out);
    await page.close();
  }
  await browser.close();
})();
