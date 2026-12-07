// Real-browser playtest: drives Splash Squad through the keyboard like players do.
// Usage: node e2e/playtest.mjs [url] [outDir]
// The dev server must be running (the test reads state through the dev-only window.__splash hook).
// PLAYTEST_GPU=1 runs a visible, GPU-accelerated Chrome window (recommended: headless
// software WebGL renders at a few fps, which also slows game time).
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const url = process.argv[2] ?? 'http://localhost:5173';
const out = process.argv[3] ?? 'e2e/screenshots/after';
mkdirSync(out, { recursive: true });

function findChromium() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const cache = join(homedir(), '.cache/ms-playwright');
  if (existsSync(cache)) {
    for (const d of readdirSync(cache).filter((n) => n.startsWith('chromium-')).sort().reverse()) {
      const p = join(cache, d, 'chrome-linux64/chrome');
      if (existsSync(p)) return p;
    }
  }
  return '/usr/bin/google-chrome';
}

const gpu = process.env.PLAYTEST_GPU === '1';
const browser = await chromium.launch(
  gpu
    ? {
        executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
        headless: false,
        ignoreDefaultArgs: ['--enable-automation'],
        args: ['--use-angle=gl', '--autoplay-policy=no-user-gesture-required'],
      }
    : {
        executablePath: findChromium(),
        args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
      },
);
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const problems = [];
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') problems.push(`[${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => problems.push(`[pageerror] ${e.message}`));

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};
const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) });
const wait = (ms) => page.waitForTimeout(ms);

const state = () =>
  page.evaluate(() => {
    const { sim, engine } = window.__splash;
    const st = sim.raft.state;
    const q = st.rotation;
    return {
      phase: sim.race.phase,
      x: st.position.x,
      y: st.position.y,
      z: st.position.z,
      yaw: Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y)),
      yawRate: st.angvel.y,
      up: sim.raft.uprightness,
      speed: sim.raft.horizontalSpeed,
      nextGate: sim.race.nextGate,
      time: sim.time,
      roles: sim.crew.seats.map((s) => s.role),
      players: engine.store.getSnapshot().playerCount,
      paused: engine.paused,
    };
  });
/** Every simulation event since the last call (the page records them as they are drained). */
const takeEvents = () => page.evaluate(() => window.__events.splice(0));
const angle = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const hold = async (keys, ms) => {
  for (const k of keys) await page.keyboard.down(k);
  await wait(ms);
  for (const k of keys) await page.keyboard.up(k);
};
const waitRacing = () => page.waitForFunction(() => window.__splash.sim.race.phase === 'racing', null, { timeout: 60000 });

const P = [
  { push: 'w', back: 's', left: 'a', right: 'd', blast: 'Space', reset: 'r' },
  { push: 'ArrowUp', back: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', blast: 'Numpad0', reset: 'NumpadDecimal' },
  { push: 'i', back: 'k', left: 'j', right: 'l', blast: 'u', reset: 'o' },
  { push: 't', back: 'g', left: 'f', right: 'h', blast: 'y', reset: 'b' },
];

// ---------- menu ----------
await page.goto(url);
await page.getByRole('button', { name: 'Launch the raft' }).waitFor({ timeout: 30000 });
await page.evaluate(() => {
  window.__events = [];
  const sim = window.__splash.sim;
  const drain = sim.drainEvents.bind(sim);
  sim.drainEvents = () => {
    const ev = drain();
    window.__events.push(...ev);
    return ev;
  };
});
await wait(1500);
await shot('01-menu');
check('canvas mounted', (await page.locator('canvas.game-canvas').count()) === 1);
let s = await state();
check('solo crew: one player plus three AI helpers', s.players === 1 && s.roles.join() === 'player,helper,helper,helper', s.roles.join());

// ---------- solo run ----------
await page.getByRole('button', { name: 'Launch the raft' }).click();
await wait(1200);
await shot('02-countdown');
s = await state();
check('countdown after start', s.phase === 'countdown', s.phase);
await waitRacing();
await wait(300);
let ev = await takeEvents();
check('quiet start: no launch blast at Go', !ev.some((e) => e.type === 'blast' || e.type === 'squadBlast'), ev.map((e) => e.type).join());
await page.keyboard.down('Space');
await wait(900);
await page.keyboard.up('Space');
await wait(700); // the slowest helper reacts 0.26 s after you release
ev = await takeEvents();
const squadSolo = Math.max(0, ...ev.filter((e) => e.type === 'squadBlast').map((e) => e.count));
await shot('03-solo-squad-blast');
check('solo blast: helpers join for a squad blast', squadSolo >= 3, `squad x${squadSolo}`);

let before = await state();
await hold(['w'], 1400);
s = await state();
await shot('04-solo-push-straight');
check('solo push: helpers keep the raft straight', dist(s, before) > 6 && Math.abs(angle(s.yaw, before.yaw)) < 0.35, `moved ${dist(s, before).toFixed(1)} m, turned ${angle(s.yaw, before.yaw).toFixed(2)} rad`);
check('solo stays solo while playing (no stray seats joined)', s.players === 1 && s.roles[1] === 'helper', s.roles.join());

before = await state();
const f0 = await page.evaluate(() => window.__splash.sim.frameYaw);
await page.keyboard.down('a');
await wait(900);
await shot('05-solo-push-left');
await page.keyboard.up('a');
s = await state();
const leftMove = (s.x - before.x) * Math.cos(f0) - (s.z - before.z) * Math.sin(f0);
check('solo A pushes the ring left (screen direction)', leftMove > 0.8, `moved ${leftMove.toFixed(1)} m left`);

// Solo autopilot to the finish via real key presses: W + A/D, back off when pinned, reset if lost.
const keysDown = new Set();
const setKeys = async (want) => {
  for (const k of ['w', 's', 'a', 'd']) {
    if (want.has(k) && !keysDown.has(k)) { await page.keyboard.down(k); keysDown.add(k); }
    if (!want.has(k) && keysDown.has(k)) { await page.keyboard.up(k); keysDown.delete(k); }
  }
};
// The same lane-choosing, lock-aware test pilot as the headless full-course runs (loaded through Vite).
await page.evaluate(async () => {
  const { TestPilot } = await import('/src/game/testing/autopilot.ts');
  window.__pilot = new TestPilot();
  window.__pilotAt = performance.now();
});
const navigate = () =>
  page.evaluate(() => {
    const { sim } = window.__splash;
    const now = performance.now();
    const dt = Math.min(0.25, (now - window.__pilotAt) / 1000);
    window.__pilotAt = now;
    const p = window.__pilot.step(sim, dt);
    return { a: Math.atan2(-p.side, p.push), mag: Math.hypot(p.push, p.side), reset: p.reset, phase: sim.race.phase, gate: sim.race.nextGate, speed: sim.raft.horizontalSpeed, hot: sim.crew.seats.some((s) => s.role !== 'passenger' && s.overheated) };
  });
let wall = Date.now();
let lastGate = -1;
let lastProgress = Date.now();
let checkpointShot = false;
let obstacleShot = false;
let overheatShot = false;
let overheats = 0;
while (Date.now() - wall < 300000) { // wall clock: a throttled window runs the sim slower
  const n = await navigate();
  if (n.phase === 'finished') break;
  if (n.gate !== lastGate) { lastGate = n.gate; lastProgress = Date.now(); }
  if (n.gate >= 1 && !checkpointShot) {
    checkpointShot = true;
    await shot('06-checkpoint');
  }
  if (!obstacleShot && (await page.evaluate(() => { const s = window.__splash.sim; const p = s.raft.state.position; return s.course.obstacles.some((o) => o.kind === 'sweeper' && Math.hypot(o.position.x - p.x, o.position.z - p.z) < 9); }))) {
    obstacleShot = true;
    await shot('07-obstacle-sweeper');
  }
  if (Date.now() - lastProgress > 40000) {
    await setKeys(new Set());
    await page.keyboard.press('r');
    lastProgress = Date.now();
    continue;
  }
  // Overheated butts: let go and rest until they cool, like a real crew would.
  if (n.hot) {
    if (!overheatShot) {
      overheatShot = true;
      await shot('07b-overheated-butt');
      check('overheating shows on the HUD', (await page.locator('.seat-card--overheated').count()) > 0);
    }
    overheats++;
    await setKeys(new Set());
    await wait(120);
    continue;
  }
  if (n.reset) { await setKeys(new Set()); await page.keyboard.press('r'); continue; }
  // Keys are screen directions: press the ones pointing where the pilot wants to push.
  const want = new Set();
  if (n.mag > 0.2) {
    if (Math.cos(n.a) > 0.38) want.add('w');
    if (Math.cos(n.a) < -0.38) want.add('s');
    if (Math.sin(n.a) > 0.38) want.add('a');
    if (Math.sin(n.a) < -0.38) want.add('d');
  }
  await setKeys(want);
  await wait(40);
}
await setKeys(new Set());
s = await state();
check('solo player with AI helpers finishes the course (keyboard)', s.phase === 'finished', `phase=${s.phase} gate=${s.nextGate} in ${((Date.now() - wall) / 1000).toFixed(0)} s`);
await wait(1600);
await shot('08-finish');
const finishVisible = await page.getByRole('button', { name: 'Race again' }).count();
check('finish screen shown', finishVisible === 1);
if (!finishVisible) {
  console.log(problems.join('\n'));
  await browser.close();
  process.exit(1);
}

// ---------- four players ----------
await page.getByRole('button', { name: 'Race again' }).click();
await wait(300);
for (const k of ['ArrowUp', 'i', 't']) await page.keyboard.press(k);
await wait(200);
s = await state();
check('players 2-4 join from the countdown; helpers step aside', s.players === 4 && s.roles.every((r) => r === 'player'), `${s.players} players: ${s.roles.join()}`);
await waitRacing();
await wait(400);

before = await state();
await hold([P[0].push], 1200);
s = await state();
await shot('09-four-individual-push');
check('a lone push from the front-left spot spins the ring clockwise', angle(s.yaw, before.yaw) < -0.4, `turned ${angle(s.yaw, before.yaw).toFixed(2)} rad`);
await wait(1200);

// Test setup: square the ring up to the course. Seats turn with the ring while pushes stay
// course-aligned, so how hard a conflict spins depends on where the pushers sit right now.
await page.evaluate(() => {
  const { sim } = window.__splash;
  const near = sim.course.nearest(sim.raft.state.position);
  const f = sim.course.samples[near.index];
  sim.raft.place({ position: sim.raft.state.position.clone(), yaw: Math.atan2(f.tangent.x, f.tangent.z) });
});
await wait(300);
before = await state();
let maxRate = 0;
await page.keyboard.down(P[0].push);
await page.keyboard.down(P[1].back);
// Time it in sim seconds: a throttled browser window runs the sim slower than the wall clock.
const simT0 = await page.evaluate(() => window.__splash.sim.time);
while ((await page.evaluate(() => window.__splash.sim.time)) - simT0 < 1.6) {
  await wait(60);
  maxRate = Math.max(maxRate, Math.abs((await state()).yawRate));
}
await shot('10-four-conflict-spin');
await page.keyboard.up(P[0].push);
await page.keyboard.up(P[1].back);
s = await state();
const conflictMoved = dist(s, before);
check('conflicting pushes spin the ring in place', maxRate > 1.2 && conflictMoved < 4, `max yaw rate ${maxRate.toFixed(2)} rad/s, moved ${conflictMoved.toFixed(1)} m`);

// Settle the spin, line up with the course using the right kind of teamwork.
await page.keyboard.press(P[3].reset);
await wait(600);
await takeEvents();
before = await state();
await hold(P.map((p) => p.push), 1500);
s = await state();
await shot('11-four-coordinated-push');
check('coordinated push goes fast and straight', dist(s, before) > 8 && Math.abs(angle(s.yaw, before.yaw)) < 0.12, `moved ${dist(s, before).toFixed(1)} m, turned ${angle(s.yaw, before.yaw).toFixed(2)} rad`);

for (const p of P) await page.keyboard.down(p.blast);
await wait(650);
await takeEvents();
before = await state();
await Promise.all(P.map((p) => page.keyboard.up(p.blast)));
await wait(140);
await shot('12-four-squad-blast');
ev = await takeEvents();
s = await state();
const squad4 = Math.max(0, ...ev.filter((e) => e.type === 'squadBlast').map((e) => e.count));
check('released together: a x4 squad blast', squad4 === 4, `squad x${squad4}, blasts ${ev.filter((e) => e.type === 'blast').length}`);
check('squad blast is a big straight shove', s.speed - before.speed > 4 && Math.abs(angle(s.yaw, before.yaw)) < 0.12, `+${(s.speed - before.speed).toFixed(1)} m/s`);

// Collision: everyone shoves the ring hard right, into the wall.
await takeEvents();
const crashKeys = P.flatMap((p) => [p.push, p.right]);
for (const k of crashKeys) await page.keyboard.down(k);
let impact = null;
const crashStart = Date.now();
while (!impact && Date.now() - crashStart < 6000) {
  await wait(60);
  impact = (await takeEvents()).find((e) => e.type === 'impact' && e.strength > 0.2) ?? null;
}
await wait(80);
await shot('13-collision');
for (const k of crashKeys) await page.keyboard.up(k);
s = await state();
check('wall collision registers and the raft stays afloat', !!impact && s.up > 0.6 && s.y > -1 && s.y < 1.5, impact ? `impact ${impact.strength.toFixed(2)}, up=${s.up.toFixed(2)}` : 'no impact');

// Capsize: tip the ring over (as a big hit would) and watch the automatic recovery.
await page.evaluate(() => window.__splash.sim.raft.body.setRotation({ x: 0.92, y: 0, z: 0.39, w: 0.0 }, true));
await wait(500);
await shot('14-capsized');
await page.waitForFunction(() => window.__events.some((e) => e.type === 'respawn' && e.reason === 'flipped'), null, { timeout: 15000 }).catch(() => {});
ev = await takeEvents();
await wait(250);
await shot('15-capsize-recovered');
s = await state();
check('capsized raft auto-recovers upright on course', ev.some((e) => e.type === 'respawn' && e.reason === 'flipped') && s.up > 0.95, `up=${s.up.toFixed(2)}`);

await page.keyboard.press(P[2].reset);
await wait(300);
ev = await takeEvents();
check('any player (P3) can reset', ev.some((e) => e.type === 'respawn' && e.reason === 'manual'));

// ---------- pause, resize, menu ----------
if ((await state()).paused) await page.getByRole('button', { name: 'Resume' }).click();
await page.keyboard.press('Escape');
await wait(400);
const t0 = (await state()).time;
await wait(800);
const t1 = (await state()).time;
await shot('16-paused');
check('Esc pauses (sim time frozen)', t1 === t0 && (await page.getByRole('dialog').count()) === 1);
await page.getByRole('button', { name: 'Resume' }).click();
await wait(500);
check('Resume continues', (await state()).time > t1);

await page.setViewportSize({ width: 900, height: 600 });
await wait(600);
const dims = await page.evaluate(() => { const c = document.querySelector('canvas.game-canvas'); return [c.clientWidth, c.clientHeight]; });
await shot('17-resized');
check('canvas follows resize', dims[0] === 900 && dims[1] === 600, dims.join('x'));
await page.setViewportSize({ width: 1440, height: 900 });
await wait(300);

await page.keyboard.press('Escape');
await page.getByRole('button', { name: 'Main menu' }).click();
await wait(400);
check('Main menu returns to the start screen', (await page.getByRole('button', { name: 'Launch the raft' }).count()) === 1);

// Label overflow: no HUD/menu text may be clipped.
const clipped = await page.evaluate(() =>
  [...document.querySelectorAll('.seat__name, .seat__bio, .btn, .key, .crew-board h2')]
    .filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).textOverflow !== 'ellipsis')
    .map((el) => el.textContent),
);
check('no clipped menu labels', clipped.length === 0, clipped.join(' | '));

await page.reload();
await page.getByRole('button', { name: 'Launch the raft' }).waitFor({ timeout: 30000 });
check('reload clean', true);

const relevant = problems.filter((p) => !/GPU stall due to ReadPixels|swiftshader|Automatic fallback to software WebGL|WebGL.*performance/i.test(p));
check('no console errors/warnings', relevant.length === 0, relevant.slice(0, 5).join(' | '));
await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
