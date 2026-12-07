import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: false, ignoreDefaultArgs: ['--enable-automation'], args: ['--use-angle=gl'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto('http://localhost:5173');
await page.getByRole('button', { name: 'Launch the raft' }).click();
await page.evaluate(() => window.addEventListener('keydown', (e) => console.log('KEY', e.code, e.key), true));
page.on('console', (m) => m.text().startsWith('KEY') && console.log(m.text()));
const seats = () => page.evaluate(() => window.__splash.engine.seats.map(Boolean).join(','));
await page.waitForFunction(() => window.__splash.sim.race.phase === 'racing', null, { timeout: 60000 });
for (const k of ['w', 'a']) { await page.keyboard.down(k); await page.waitForTimeout(300); console.log(k, await seats()); }
await browser.close();
