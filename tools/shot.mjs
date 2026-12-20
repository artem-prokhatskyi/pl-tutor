// Dev helper: screenshots of app routes at iPhone size.
// node tools/shot.mjs <outDir> <route[@action,...]>...   e.g.  node tools/shot.mjs /tmp/s '' course lesson/1/1
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const [outDir, ...routes] = process.argv.slice(2);
const base = process.env.APP_URL || 'http://localhost:5173/';
fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, colorScheme: process.env.DARK ? 'dark' : 'light' });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGE ERROR:', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('console error:', m.text()); });
await page.goto(base);
if (process.env.STATE) await page.evaluate((s) => localStorage.setItem('pl-tutor:v1', s), fs.readFileSync(process.env.STATE, 'utf8'));
let i = 0;
for (const spec of routes) {
  const [route, ...actions] = spec.split('@');
  await page.goto(base + '#/' + route);
  await page.reload();
  await page.waitForTimeout(700);
  for (const a of actions) {
    if (a.startsWith('click:')) await page.getByText(a.slice(6), { exact: false }).first().click().catch((e) => console.log('click failed', a, e.message.split('\n')[0]));
    else if (a.startsWith('css:')) await page.locator(a.slice(4)).first().click().catch((e) => console.log('click failed', a, e.message.split('\n')[0]));
    else if (a === 'full') continue;
    await page.waitForTimeout(400);
  }
  const name = `${String(i++).padStart(2, '0')}-${(route || 'home').replace(/\//g, '_')}${actions.length ? '-' + actions.length : ''}.png`;
  await page.screenshot({ path: `${outDir}/${name}`, fullPage: actions.includes('full') });
  console.log(name);
}
await browser.close();
