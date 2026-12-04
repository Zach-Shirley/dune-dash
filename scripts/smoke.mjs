// Headless Playwright smoke test. Usage: node scripts/smoke.mjs <dir-with-playwright> <base-url>
import { createRequire } from 'node:module';
import path from 'node:path';
const req = createRequire(path.resolve(process.argv[2] || '.', 'package.json'));
const { chromium } = req('playwright');
const url = process.argv[3] || 'http://127.0.0.1:5422/';
const b = await chromium.launch(); const errors = [];
const fail = m => { console.log('FAIL', m); process.exitCode = 1; }, ok = m => console.log('ok  ', m);
async function run(name, vp, touch) {
  const ctx = await b.newContext({ viewport: vp, hasTouch: touch, isMobile: touch }); const p = await ctx.newPage();
  p.on('console', m => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); }); p.on('pageerror', e => errors.push(`${name}: ${e.message}`));
  await p.goto(url); await p.waitForTimeout(500);
  (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) ? fail(`${name} sideways scroll`) : ok(`${name} no sideways scroll`);
  await p.screenshot({ path: `test-shots/${name}-start.png` });
  await p.click('#play-btn'); await p.waitForTimeout(300);
  (await p.evaluate(() => window.__dd.phase)) === 'play' ? ok(`${name} run starts`) : fail(`${name} no run`);
  if (touch) { const cx = vp.width / 2; await p.touchscreen.tap(cx, vp.height * 0.4); } else await p.keyboard.press('Space');
  await p.waitForTimeout(250);
  (await p.evaluate(() => window.__dd.world.fox.y)) > 5 ? ok(`${name} jump`) : fail(`${name} jump`);
  // autoplay to reach speed
  await p.evaluate(() => { window.__dd.autoplay(true); });
  await p.waitForTimeout(14000);
  const sp = await p.evaluate(() => ({ s: window.__dd.world.speed, d: window.__dd.world.dist, dead: window.__dd.world.dead }));
  console.log(name, 'after autoplay', JSON.stringify(sp));
  sp.s > 340 && !sp.dead ? ok(`${name} speed ramps while surviving`) : fail(`${name} autoplay ${JSON.stringify(sp)}`);
  await p.screenshot({ path: `test-shots/${name}-run.png` });
  await p.evaluate(() => { window.__dd.autoplay(false); });
  await p.keyboard.press('Escape'); await p.waitForTimeout(150);
  (await p.isVisible('#pause')) ? ok(`${name} pause`) : fail(`${name} pause`);
  await p.click('#resume-btn');
  // die: stop acting
  await p.waitForTimeout(6000);
  (await p.isVisible('#over')) ? ok(`${name} game over screen`) : fail(`${name} no game over`);
  await p.screenshot({ path: `test-shots/${name}-over.png` });
  const best = await p.evaluate(() => localStorage.getItem('dunedash.best')); Number(best) > 0 ? ok(`${name} best saved (${best})`) : fail(`${name} best`);
  await p.waitForTimeout(600); await p.click('#again-btn'); await p.waitForTimeout(300);
  (await p.evaluate(() => window.__dd.phase)) === 'play' ? ok(`${name} restart`) : fail(`${name} restart`);
  await ctx.close();
}
await run('desktop', { width: 1280, height: 720 }, false);
await run('phone', { width: 375, height: 667 }, true);
await run('phone-land', { width: 812, height: 375 }, true);
{ const ctx = await b.newContext({ viewport: { width: 800, height: 450 } }); const p = await ctx.newPage();
  await p.goto(url); await p.waitForTimeout(1500); await p.evaluate(() => navigator.serviceWorker.ready);
  await ctx.setOffline(true); await p.reload(); await p.waitForTimeout(600);
  (await p.isVisible('#play-btn')) ? ok('offline reload works') : fail('offline reload failed'); await ctx.close(); }
console.log(errors.length ? 'console errors:\n' + errors.join('\n') : 'no console errors'); if (errors.length) process.exitCode = 1;
await b.close();
