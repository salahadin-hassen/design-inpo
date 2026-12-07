// Obstacle tour: drop the raft in front of each course feature and capture it.
// Usage: HEADED=1 node e2e/tour.mjs [url] [outDir]   (dev server must be running)
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const url = process.argv[2] ?? 'http://localhost:5173';
const out = process.argv[3] ?? 'e2e/screenshots/wip/tour';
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
const wait = (ms) => page.waitForTimeout(ms);
await page.goto(url);
await page.getByRole('button', { name: 'Launch the raft' }).waitFor({ timeout: 30000 });
await page.getByRole('button', { name: 'Launch the raft' }).click();
await page.waitForFunction(() => window.__splash.sim.race.phase === 'racing', null, { timeout: 30000 });

/** Teleport the raft to u, lateral metres, facing up the course, and snap the camera. */
const goTo = (u, lateral = 0) =>
  page.evaluate(([u, lateral]) => {
    const { sim, engine } = window.__splash;
    const f = sim.course.frameAt(u);
    const position = f.position.clone().addScaledVector(f.right, lateral);
    const yaw = Math.atan2(f.tangent.x, f.tangent.z);
    sim.raft.place({ position, yaw });
    sim.frameYaw = yaw;
    const t = sim.tracked[0];
    t.position.copy(sim.raft.state.position); t.prevPosition.copy(t.position);
    t.rotation.copy(sim.raft.state.rotation); t.prevRotation.copy(t.rotation);
    engine.view.resetView(sim);
  }, [u, lateral]);
const gateSignal = (id) => page.evaluate((id) => window.__splash.sim.obstacles.gates.find((g) => g.placement.id === id)?.signal, id);
const obstacles = await page.evaluate(() => window.__splash.sim.course.obstacles.map((o) => ({ id: o.id, kind: o.kind, u: o.u })));
const len = await page.evaluate(() => window.__splash.sim.course.length);
const before = (u, m) => u - m / len;

// 1 Warm-up: slalom and the tailwind lane.
await goTo(before(0.09, 10), -5.5);
await wait(1500);
await shot('01-warmup-tailwind');

// 2 First lock: warning lights, then rising.
const lock = obstacles.find((o) => o.kind === 'popGate');
await goTo(before(lock.u, 13), 0);
for (let i = 0; i < 80 && (await gateSignal(lock.id)) !== 'warn'; i++) await wait(100);
await shot('02-lock-warning');
for (let i = 0; i < 40 && (await gateSignal(lock.id)) !== 'closed'; i++) await wait(100);
await wait(500);
await shot('03-lock-raised');

// 3 Whirl Bend
await goTo(before(0.258, 14), -2);
await wait(1200);
await shot('04-whirlpool');
await page.keyboard.down('w');
await wait(1600);
await shot('05-whirlpool-caught');
await page.keyboard.up('w');
await goTo(before(0.29, 6), -1);
await wait(1400);
await shot('06-crosscurrent-urchins');

// 4 Spin Cycle
const turn = obstacles.find((o) => o.kind === 'turnstile');
await goTo(before(turn.u, 14), 0);
await wait(1600);
await shot('07-turnstile');

// 5 The Fork
await goTo(0.512, 0);
await wait(1200);
await shot('08-fork-choice');
await goTo(0.53, 9.5);
await page.keyboard.down('w');
await wait(1300);
await shot('09-rapids');
await page.keyboard.up('w');
await goTo(0.54, -7);
await wait(1800);
await shot('10-calm-lane-logs');

// 6 Lock Run
const locks = obstacles.filter((o) => o.kind === 'popGate');
await goTo(before(locks[1].u, 14), 0);
await wait(1500);
await shot('11-lock-run');

// 7 Finale
await goTo(before(0.864, 16), 0);
await wait(1500);
await shot('12-finale-whirlpool');
await goTo(before(0.937, 14), 0);
await wait(1500);
await shot('13-finale-turnstile');

console.log(errors.length ? errors.join('\n') : 'no errors');
await browser.close();
