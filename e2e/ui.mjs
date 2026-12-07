// Multiplayer + UI playtest in the real build: a mocked standard-mapping gamepad
// (navigator.getGamepads) joins, moves seat, leaves, rejoins, starts the race,
// rumbles, disconnects (pauses) and resumes. Then: keyboard join, difficulty,
// coordinated vs conflicting pushes, the section banner, a checkpoint run to
// the finish and the results screen.
// Usage: HEADED=1 node e2e/ui.mjs [url] [outDir]   (dev server must be running)
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const url = process.argv[2] ?? 'http://localhost:5173';
const out = process.argv[3] ?? 'e2e/screenshots/after';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
  headless: process.env.HEADED !== '1',
  ...(process.env.HEADED === '1' ? { ignoreDefaultArgs: ['--enable-automation'] } : {}),
  args: ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
const checks = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const shot = (n) => page.screenshot({ path: join(out, `${n}.png`) });
const wait = (ms) => page.waitForTimeout(ms);
const check = (name, ok, detail = '') => {
  checks.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
};

// A fake pad the page polls every frame. window.__pad(i) drives it.
await page.addInitScript(() => {
  const mk = () => ({
    id: 'Mock Pad (STANDARD GAMEPAD)', mapping: 'standard', connected: false, index: 0, timestamp: 0,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    vibrationActuator: { playEffect: () => { window.__rumbles = (window.__rumbles ?? 0) + 1; return Promise.resolve('complete'); } },
  });
  window.__pads = [mk(), mk(), mk(), mk()];
  window.__pads.forEach((p, i) => (p.index = i));
  navigator.getGamepads = () => window.__pads.map((p) => (p.connected ? p : null));
});
const pad = {
  connect: (i, on = true) => page.evaluate(([i, on]) => (window.__pads[i].connected = on), [i, on]),
  press: async (i, b, ms = 300) => {
    await page.evaluate(([i, b]) => Object.assign(window.__pads[i].buttons[b], { pressed: true, value: 1 }), [i, b]);
    await wait(ms);
    await page.evaluate(([i, b]) => Object.assign(window.__pads[i].buttons[b], { pressed: false, value: 0 }), [i, b]);
    await wait(200);
  },
  hold: (i, b, on) => page.evaluate(([i, b, on]) => Object.assign(window.__pads[i].buttons[b], { pressed: on, value: on ? 1 : 0 }), [i, b, on]),
  stick: (i, x, y) => page.evaluate(([i, x, y]) => { window.__pads[i].axes[0] = x; window.__pads[i].axes[1] = y; }, [i, x, y]),
};
const A = 0, B = 1, START = 9;
const seats = () => page.evaluate(() => window.__splash.engine.lobby.seats.map((s) => s?.id ?? null));
const sim = (fn) => page.evaluate(fn);

await page.goto(url);
await page.getByRole('button', { name: 'Launch the raft' }).waitFor({ timeout: 30000 });
await wait(1000);
await shot('ui-01-menu-solo');

// Difficulty
await page.getByRole('radio', { name: /Chaos/ }).click();
await wait(200);
check('difficulty: chaos picked', (await sim(() => window.__splash.sim.difficulty)) === 'chaos');
await page.getByRole('radio', { name: /Standard/ }).click();

// Gamepad joins (takes over the untouched solo keyboard seat), flicks to the next seat.
await pad.connect(0);
await wait(100);
await pad.press(0, A);
let s = await seats();
check('pad joins, replacing untouched keyboard', s[0] === 'pad0' && !s.includes('kb0'), JSON.stringify(s));
const rumbleAfterJoin = await sim(() => window.__rumbles ?? 0);
check('pad rumbles on join', rumbleAfterJoin > 0);
await pad.stick(0, 0.95, 0);
await wait(120);
await pad.stick(0, 0, 0);
await wait(120);
s = await seats();
check('stick flick moves pad to the next critter', s[1] === 'pad0', JSON.stringify(s));

// Keyboard rows join: arrows (P2 layout) and IJKL.
await page.keyboard.press('ArrowUp');
await page.keyboard.press('KeyI');
await wait(150);
s = await seats();
check('keyboard rows join', s.includes('kb1') && s.includes('kb2'), JSON.stringify(s));
// Second pad joins the last free seat.
await pad.connect(1);
await wait(100);
await pad.press(1, A);
s = await seats();
check('second pad fills the crew to four', s.every(Boolean), JSON.stringify(s));
await wait(300);
await shot('ui-02-lobby-4p');
// B leaves, A rejoins.
await pad.press(1, B);
s = await seats();
check('pad B leaves the crew', !s.includes('pad1'), JSON.stringify(s));
await pad.press(1, A);
check('pad A rejoins', (await seats()).includes('pad1'));

// Start from the pad.
await pad.press(0, START);
await page.waitForFunction(() => window.__splash.sim.race.phase === 'racing', null, { timeout: 30000 });
await wait(300);
await shot('ui-03-race-start-4p-hud');

// Section banner as the raft enters section 2.
const len = await sim(() => window.__splash.sim.course.length);
const goTo = (u, lateral = 0, speed = 0) =>
  page.evaluate(([u, lateral, speed]) => {
    const { sim, engine } = window.__splash;
    const f = sim.course.frameAt(u);
    const position = f.position.clone().addScaledVector(f.right, lateral);
    const yaw = Math.atan2(f.tangent.x, f.tangent.z);
    sim.raft.place({ position, yaw });
    sim.raft.body.setLinvel({ x: f.tangent.x * speed, y: 0, z: f.tangent.z * speed }, true);
    sim.frameYaw = yaw;
    sim.prevRaftPos?.copy?.(sim.raft.state.position);
    const t = sim.tracked[0];
    t.position.copy(sim.raft.state.position); t.prevPosition.copy(t.position);
    t.rotation.copy(sim.raft.state.rotation); t.prevRotation.copy(t.rotation);
    engine.view.resetView(sim);
  }, [u, lateral, speed]);

// Coordinated vs conflicting pushes (all four inputs live: 2 pads + 2 keyboard rows).
await goTo(0.02, 0);
await wait(300);
const allUp = async (on) => {
  await pad.stick(0, 0, on ? -1 : 0); await pad.stick(1, 0, on ? -1 : 0);
  if (on) { await page.keyboard.down('ArrowUp'); await page.keyboard.down('KeyI'); } else { await page.keyboard.up('ArrowUp'); await page.keyboard.up('KeyI'); }
};
const simWait = async (sec) => { const t0 = await sim(() => window.__splash.sim.time); while ((await sim(() => window.__splash.sim.time)) - t0 < sec) await wait(50); };
await allUp(true);
await simWait(1.5);
const coord = await sim(() => ({ v: window.__splash.sim.raft.horizontalSpeed, w: Math.abs(window.__splash.sim.raft.state.angvel.y) }));
await shot('ui-04-coordinated-push');
await allUp(false);
await goTo(0.02, 0);
await wait(300);
// Conflict: the two port-side critters push up, the starboard ones push down: a spin.
const order = await seats();
const portUp = async (on) => {
  for (const [i, id] of order.entries()) {
    const dir = i === 0 || i === 2 ? -1 : 1; // seats 0/2 one side, 1/3 the other
    const y = on ? dir : 0;
    if (id === 'pad0') await pad.stick(0, 0, y);
    else if (id === 'pad1') await pad.stick(1, 0, y);
    else if (id === 'kb1' || id === 'kb2') {
      const [upKey, downKey] = id === 'kb1' ? ['ArrowUp', 'ArrowDown'] : ['KeyI', 'KeyK'];
      if (on) await page.keyboard.down(y < 0 ? upKey : downKey);
      else { await page.keyboard.up(upKey); await page.keyboard.up(downKey); }
    }
  }
};
await portUp(true);
await simWait(1.5);
const conflict = await sim(() => ({ v: window.__splash.sim.raft.horizontalSpeed, w: Math.abs(window.__splash.sim.raft.state.angvel.y) }));
await shot('ui-05-conflicting-push');
await portUp(false);
check('coordinated push is fast and straight; conflicting push spins and stalls',
  coord.v > conflict.v * 2 && conflict.w > coord.w + 0.3,
  `coordinated ${coord.v.toFixed(1)} m/s spin ${coord.w.toFixed(2)}; conflicting ${conflict.v.toFixed(1)} m/s spin ${conflict.w.toFixed(2)}`);

// Pad blast rumbles.
const r0 = await sim(() => window.__rumbles ?? 0);
await pad.hold(0, A, true); await wait(700); await pad.hold(0, A, false); await wait(200);
check('pad blast rumbles', (await sim(() => window.__rumbles ?? 0)) > r0);

// Unplugging a seated pad mid-race pauses; plug back in + A resumes.
await pad.connect(1, false);
await wait(200);
check('pad disconnect pauses the race', await sim(() => window.__splash.engine.paused));
await shot('ui-06-pad-disconnected-paused');
await pad.connect(1, true);
await wait(100);
await pad.press(1, A);
check('pad A resumes', !(await sim(() => window.__splash.engine.paused)));
await pad.press(1, A); // and rejoins
check('reconnected pad rejoins', (await seats()).includes('pad1'));

// Section banner: cross into section 2.
const sec2 = await sim(() => window.__splash.sim.course.gates[0].u);
await goTo(sec2 - 3 / len, 0, 7);
await page.locator('.section-banner', { hasText: 'First Lock' }).waitFor({ timeout: 4000 }).catch(() => {});
await wait(700);
await shot('ui-07-section-banner');
check('section banner names section 2', (await page.locator('.section-banner', { hasText: 'First Lock' }).count()) > 0);

// Checkpoint run to the finish: drop just short of each gate, moving, and let it cross.
const gates = await sim(() => window.__splash.sim.course.gates.length);
for (let i = 0; i < gates; i++) {
  const g = await sim(() => window.__splash.sim.race.nextGate);
  if (g >= gates) break;
  const u = await sim(() => { const { sim } = window.__splash; return sim.course.gates[sim.race.nextGate].u; });
  await goTo(u - 2 / len, 0, 7);
  await page.waitForFunction((g) => window.__splash.sim.race.nextGate > g || window.__splash.sim.race.phase === 'finished', g, { timeout: 4000 }).catch(() => {});
  if (i === 3) await shot('ui-08-checkpoint-banner');
}
await page.getByRole('dialog').waitFor({ timeout: 8000 });
await wait(900);
await shot('ui-09-results');
const results = await page.evaluate(() => ({
  awards: [...document.querySelectorAll('.award')].map((a) => a.textContent),
  medal: document.querySelector('.medal')?.getAttribute('aria-label') ?? null,
  stats: document.querySelectorAll('.team-stats dd').length,
}));
check('results show 4 awards and team stats', results.awards.length === 4 && results.stats === 6, JSON.stringify(results));
await page.locator('.splits-box summary').click();
await wait(200);
await shot('ui-10-results-splits');
await page.getByRole('radio', { name: 'Relaxed' }).click();
check('results difficulty chip switches mode', (await sim(() => window.__splash.sim.difficulty)) === 'relaxed');
await page.getByRole('button', { name: 'Crew & menu' }).click();
await page.getByRole('button', { name: 'Launch the raft' }).waitFor();
await wait(500);
await shot('ui-11-back-to-menu');

// Narrow viewport check of the menu.
await page.setViewportSize({ width: 820, height: 900 });
await wait(400);
await shot('ui-12-menu-narrow');

console.log(errors.length ? `ERRORS:\n${errors.join('\n')}` : 'no page errors');
console.log(`${checks.filter((c) => c.ok).length}/${checks.length} checks passed`);
await browser.close();
process.exit(checks.every((c) => c.ok) && !errors.length ? 0 : 1);
