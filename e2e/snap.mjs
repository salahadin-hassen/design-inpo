// Quick visual iteration: capture a handful of gameplay frames.
// Usage: node e2e/snap.mjs [url] [outDir]   (dev server must be running; uses system Chrome with GPU)
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const url = process.argv[2] ?? 'http://localhost:5173';
const out = process.argv[3] ?? 'e2e/screenshots/wip';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
  headless: process.env.HEADED !== '1',
  ...(process.env.HEADED === '1' ? { ignoreDefaultArgs: ['--enable-automation'] } : {}),
  args: ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const shot = (n) => page.screenshot({ path: join(out, `${n}.png`) });
await page.goto(url);
await page.getByRole('button', { name: 'Launch the raft' }).waitFor({ timeout: 30000 });
await page.waitForTimeout(1200);
await shot('a-menu');
const fps = await page.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(f); else r(n); }; requestAnimationFrame(f); }));
console.log('fps', fps);
await page.getByRole('button', { name: 'Launch the raft' }).click();
await page.waitForTimeout(1500);
await shot('b-countdown');
await page.waitForFunction(() => window.__splash.sim.race.phase === 'racing', null, { timeout: 60000 });
await page.waitForTimeout(400);
await shot('c-quiet-start');
await page.keyboard.down('Space');
await page.waitForTimeout(800);
await page.keyboard.up('Space');
await page.waitForTimeout(150);
await shot('c-squad-blast');
await page.keyboard.down('w');
await page.waitForTimeout(1200);
await shot('d-push');
await page.keyboard.down('a');
await page.waitForTimeout(600);
await shot('e-turn');
await page.keyboard.up('a');
await page.keyboard.up('w');
await page.waitForTimeout(800);
await shot('f-idle');
// Keep pushing until the butts overheat.
await page.keyboard.down('w');
await page.waitForFunction(() => window.__splash.sim.crew.seats.some((x) => x.overheated), null, { timeout: 20000 });
await page.waitForTimeout(500);
await shot('g-overheated');
console.log('speed while overheated', await page.evaluate(() => window.__splash.sim.raft.horizontalSpeed.toFixed(1)));
await page.keyboard.up('w');
console.log(errors.length ? errors.join('\n') : 'no errors');
await browser.close();
