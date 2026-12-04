// Screenshots the run at several distances to eyeball each sky palette and the new obstacles. Usage: node scripts/palettes.mjs <dir-with-playwright> <url>
import { createRequire } from 'node:module';
import path from 'node:path';
const { chromium } = createRequire(path.resolve(process.argv[2] || '.', 'package.json'))('playwright');
const url = process.argv[3] || 'http://127.0.0.1:5422/';
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 900, height: 420 } });
const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto(url); await p.waitForTimeout(500); await p.click('#play-btn');
await p.evaluate(() => { window.__dd.hooks.invincible = true; window.__dd.autoplay(true); });
const seen = new Set();
for (const d of [9000, 20000, 36000, 52000, 68000]) {
  await p.evaluate(x => { window.__dd.world.dist = x; }, d);
  for (let i = 0; i < 25; i++) { await p.waitForTimeout(250); (await p.evaluate(() => window.__dd.world.obs.map(o => o.type))).forEach(t => seen.add(t)); }
  await p.screenshot({ path: `test-shots/pal-${d}.png` });
}
console.log('obstacle types seen:', [...seen].join(','), '| errors:', errs.length ? errs.join('; ') : 'none');
await b.close();
