// Dev helper: walks through one exercise step, the review and a situation trainer.
import { chromium } from 'playwright-core';
const out = process.argv[2];
const base = 'http://localhost:5173/';
const browser = await chromium.launch({ channel: 'chrome' });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGE ERROR:', e.message));
const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });
const w = (ms = 400) => page.waitForTimeout(ms);
await page.goto(base + '#/lesson/1/1/c-1-3'); await w(800);
const opts = page.locator('.n-opt');
for (const i of [0, 2, 5]) await opts.nth(i).click();
await page.getByText('Перевірити').click(); await w(); await shot('f1-checked');
await page.getByText('Відповіді').click(); await w(); await shot('f2-answers');
await page.goto(base + '#/lesson/1/3/c-3-2'); await page.reload(); await w(800); await shot('f3-c32');
const slot = page.locator('.n-slot:not(.example)').first();
if (await slot.count()) { await slot.click(); await w(); await shot('f4-picker'); const c = page.locator('.sheet .n-chip').first(); if (await c.count()) await c.click(); await w(); }
const inp = page.locator('.n-in input:not([readonly])').first();
if (await inp.count()) { await inp.click(); await inp.fill('jestem'); await w(); await shot('f5-input'); }
await page.goto(base + '#/review'); await page.reload(); await w(800); await shot('f6-review');
const next = page.getByText("Запам'ятав, далі");
for (let i = 0; i < 4 && await next.count(); i++) { await next.click(); await w(300); }
await shot('f7-review2');
const show = page.getByText('Показати відповідь'); if (await show.count()) { await show.click(); await w(); await shot('f8-review3'); }
await page.goto(base + '#/situation/sklep/train'); await page.reload(); await w(1000); await shot('f9-train');
for (let i = 0; i < 3; i++) {
  const ch = page.locator('.choice-opt').first(); const tile = page.locator('.builder-pool .tile:not(.used)');
  if (await ch.count()) await ch.click();
  else if (await tile.count()) { while (await tile.count()) await tile.first().click(); await page.getByText('Перевірити').click(); }
  else { const t = page.locator('.typer input'); if (await t.count()) { await t.fill('test'); await page.getByText('Перевірити').click(); } }
  await w(); await shot('f10-train-' + i);
  const d = page.getByText('Далі'); if (await d.count()) await d.click(); await w();
}
await page.goto(base + '#/lesson/2/1'); await page.reload(); await w(800);
await page.locator('.step-body .w').nth(3).click(); await w(900); await shot('f11-word');
await browser.close();
