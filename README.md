<div align="center">

# lab.sahelyon.com

**Landing pages, interactive heroes, real-time 3D and a physics party game: built, shipped and live.**

[**Open the live lab →**](https://lab.sahelyon.com) &nbsp;·&nbsp; [Play Splash Squad](https://lab.sahelyon.com/splash-squad/) &nbsp;·&nbsp; [Mainframe® 3D hero](https://lab.sahelyon.com/mainframe/)

![React](https://img.shields.io/badge/React_19-111?style=flat-square&logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-111?style=flat-square&logo=typescript)
![Three.js](https://img.shields.io/badge/Three.js-111?style=flat-square&logo=threedotjs)
![Tailwind](https://img.shields.io/badge/Tailwind-111?style=flat-square&logo=tailwindcss)
![GSAP](https://img.shields.io/badge/GSAP-111?style=flat-square&logo=greensock)
![Vite](https://img.shields.io/badge/Vite-111?style=flat-square&logo=vite)

<a href="https://lab.sahelyon.com/splash-squad/"><img src="deploy/shots/splash-squad.jpg" alt="Splash Squad: four critters on a swim ring racing down a water course" width="100%"></a>

<sub><b>Splash Squad</b>: a 3D physics party game for 1–4 players. Three.js + Rapier, procedural art and sound, 105 tests. <a href="#splash-squad-repository-root">Read how it works ↓</a></sub>

</div>

---

## The work

Every image is a real capture of the live page. Click one to open it.

<table>
<tr>
<td width="50%"><a href="https://lab.sahelyon.com/mainframe/"><img src="deploy/shots/mainframe.jpg" alt="Mainframe"></a><br><b>Mainframe®</b>: real-time 3D needle-felted character that follows the cursor<br><sub>React · TypeScript · Three.js</sub></td>
<td width="50%"><a href="https://lab.sahelyon.com/aurai/"><img src="deploy/shots/aurai.jpg" alt="Aurai"></a><br><b>Aurai</b>: video hero for a wellness companion app<br><sub>React · TypeScript · Tailwind</sub></td>
</tr>
<tr>
<td><a href="https://lab.sahelyon.com/cinematic/"><img src="deploy/shots/cinematic.jpg" alt="Cinematic"></a><br><b>Cinematic</b>: full-screen streaming hero<br><sub>React · Tailwind v4</sub></td>
<td><a href="https://lab.sahelyon.com/meadowbell/"><img src="deploy/shots/meadowbell.jpg" alt="Meadowbell"></a><br><b>Meadowbell</b>: page for an animated farming series<br><sub>HTML · CSS · JS</sub></td>
</tr>
<tr>
<td><a href="https://lab.sahelyon.com/wanderful/"><img src="deploy/shots/wanderful.jpg" alt="Wanderful"></a><br><b>Wanderful</b>: travel landing page<br><sub>React · TypeScript · Tailwind · GSAP</sub></td>
<td><a href="https://lab.sahelyon.com/vantage/"><img src="deploy/shots/vantage.jpg" alt="Vantage"></a><br><b>Vantage</b>: analytics landing page<br><sub>HTML · CSS · JS</sub></td>
</tr>
<tr>
<td><a href="https://lab.sahelyon.com/equilibrium/"><img src="deploy/shots/equilibrium.jpg" alt="Equilibrium"></a><br><b>Equilibrium</b>: wellness landing page<br><sub>React · TypeScript · Tailwind</sub></td>
<td><a href="https://lab.sahelyon.com/evolve/"><img src="deploy/shots/evolve.jpg" alt="Evolve"></a><br><b>Evolve</b>: AI platform landing page<br><sub>HTML · CSS · JS</sub></td>
</tr>
<tr>
<td><a href="https://lab.sahelyon.com/vesper/"><img src="deploy/shots/vesper.jpg" alt="Vesper.ai"></a><br><b>Vesper.ai</b>: AI agent infrastructure<br><sub>HTML · CSS · JS</sub></td>
<td><a href="https://lab.sahelyon.com/sora-ya/"><img src="deploy/shots/sora-ya.jpg" alt="Sora-ya Tea"></a><br><b>Sora-ya Tea</b>: bilingual tea shop, English and Japanese<br><sub>HTML · CSS · JS</sub></td>
</tr>
<tr>
<td><a href="https://lab.sahelyon.com/grass-footer/"><img src="deploy/shots/grass-footer.jpg" alt="Grass footer"></a><br><b>Grass footer</b>: grass that moves when the pointer runs through it<br><sub>Canvas</sub></td>
<td><a href="https://lab.sahelyon.com/planet-jumping/"><img src="deploy/shots/planet-jumping.jpg" alt="Planet Jumping"></a><br><b>Planet Jumping</b>: canvas planet explorer<br><sub>Canvas</sub></td>
</tr>
<tr>
<td><a href="https://lab.sahelyon.com/alwayzz/"><img src="deploy/shots/alwayzz.jpg" alt="Alwayzz"></a><br><b>Alwayzz</b>: on-demand creative service<br><sub>React · Vite · Lucide</sub></td>
<td><a href="https://lab.sahelyon.com/offline/"><img src="deploy/shots/offline.jpg" alt="offline"></a><br><b>offline</b>: footer with a video scene<br><sub>HTML · CSS · JS</sub></td>
</tr>
<tr>
<td><a href="https://lab.sahelyon.com/myna/"><img src="deploy/shots/myna.jpg" alt="Myna UI"></a><br><b>Myna UI</b>: student community hero with a 3D crowd<br><sub>HTML · CSS</sub></td>
<td><a href="https://lab.sahelyon.com/flowdesk/"><img src="deploy/shots/flowdesk.jpg" alt="Flowdesk"></a><br><b>Flowdesk</b>: workflow automation landing page<br><sub>HTML · CSS</sub></td>
</tr>
</table>

Also here: [Mainframe® original](https://lab.sahelyon.com/mainframe-inspo/), the scroll-scrubbed video hero that inspired the 3D version. `junglemind/` lives in its own repository: [salahadin-hassen/Jungle-mind](https://github.com/salahadin-hassen/Jungle-mind).

## Run any project locally

Each folder is a separate project. They share nothing except this repository.

**React + Vite apps** (`alwayzz`, `aurai`, `cinematic`, `equilibrium`, `mainframe`, `mainframe-inspo`, `wanderful`):

```bash
cd <folder> && npm install && npm run dev
```

**Static pages** (`evolve`, `flowdesk`, `grass-footer`, `meadowbell`, `myna`, `offline`, `planet-jumping`, `sora-ya`, `vantage`, `vesper`) have no build step. Serve the folder so relative assets load:

```bash
npx serve <folder>        # or: python3 -m http.server -d <folder>
```

`sora-ya/src.html` is the source version of the tea shop page. [`cinematic/`](cinematic) has its own [README](cinematic/README.md).

## Deploy

Every project is deployed together to **https://lab.sahelyon.com**, each in its own folder (for example `lab.sahelyon.com/aurai/`). `deploy/build.sh` builds the whole site into `site/`, and `.github/workflows/pages.yml` publishes it to GitHub Pages on every push to `main`. To split a project out later, remove it from `deploy/build.sh` and from the landing page `deploy/index.html`.

## Splash Squad (repository root)

The game lives at the root of the repository, in `src/`, `e2e/`, `public/` and the root `package.json`.

A browser-based 3D physics party game. Four critters (Pebble the Otter, Timber the Beaver, Bandit the Raccoon and Pip the Frog) hang onto one swim ring and steer it by farting. Each critter pushes from its own spot on the ring, so pushing together drives the ring straight and fast, while pushing apart spins it. Play solo with three AI helpers, or play with up to four people on keyboards and gamepads.

Stack: Vite 8, React 19, TypeScript 7, Three.js r187 and Rapier 0.21 (`@dimforge/rapier3d-compat`). There is no backend. All art and sound are procedural.

### Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build into dist/
npm run preview    # serve the production build
```

### How it plays

- **Push** with a stick or keys. Up means up the course. Your push acts at your seat, so an off-centre push spins the ring.
- **Blast:** hold to build pressure, then release to fart. When two or more critters release within the sync window, they fire a *Squad Blast* that is stronger the more of them join in.
- **Butt heat:** pushing or blasting for a long stretch makes a critter's butt glow red and then **overheat**. An overheated critter pushes at 35% power and blasts at 50% until it cools down by resting. The HUD shows each critter's heat bar.
- **Recovery:** capsizing or leaving the course respawns the crew at the last checkpoint. Any player can call a reset.

#### The course: 7 sections, 6 checkpoints

| Section | What it tests | Obstacles |
| --- | --- | --- |
| 1 Warm-up Lagoon | basics | buoy slalom, a pillar, a bumper, a tailwind lane |
| 2 First Lock | timing | a slow pop-up lock with amber-blink warning lights |
| 3 Whirl Bend | coordination | a whirlpool one pusher can't escape but the crew can, urchins guarding its safe side, a crosscurrent that pushes you into more urchins, and a slider |
| 4 Spin Cycle | timing under chaos | a sweeper arm, a bumper pair and a turnstile |
| 5 The Fork | choice | an island splits the channel: fast rapids lined with urchins on the right, or a calm lane with a gentle counter-current and drifting logs on the left |
| 6 Lock Run | rhythm | two locks timed as a "green wave" at cruising speed (a rising lock can launch a raft sitting on it), then a slider and an urchin pair |
| 7 Finale | everything | urchins and a pillar, a bigger counter-rotating whirlpool, a cross-current, bumpers, a fast lock and a final turnstile |

The obstacles follow fixed rules:
- Locks run on a fixed cycle with a lit warning.
- Urchins always sting, knock the raft back and spin it.
- Whirlpools pull and spin you, and you break out by pushing together.
- Currents are marked by flowing chevrons.

Each obstacle also has its own sound and visual feedback, and gamepads rumble on impacts, stings, blasts and overheating.

#### Difficulty

| | Relaxed | Standard | Chaos |
| --- | --- | --- | --- |
| Obstacle speed | 0.75× | 1× | 1.25× |
| Water strength | 0.7× | 1× | 1.25× |
| Time to overheat | 1.5× | 1× | 0.85× |
| Lock open time | longer | as designed | shorter, timings reshuffled every run |

Best times are stored per difficulty and per crew type (solo or squad). Medal thresholds are per difficulty.

#### Results

At the finish the game shows the time, a medal, your record and what the next medal needs. It also shows one award per critter (Sync Star, Hot Pants, Rogue Tooter, Gas Giant, Blast Master, Cool Cucumber, Along for the Ride), team stats (best Squad Blast, top speed, capsizes, stings, whirlpools, bumps) and checkpoint splits. You can change the difficulty for the next run from this screen.

### Local multiplayer (1–4)

Each seat is a critter, so choosing a seat chooses your character.

| Device | Join | Push | Blast | Reset | Change critter (menu) | Leave (menu) |
| --- | --- | --- | --- | --- | --- | --- |
| Keyboard row 1 | any key | W A S D | Space | R | A / D | R |
| Keyboard row 2 | any key | Arrow keys | Numpad 0 | Numpad . | ← / → | Numpad . |
| Keyboard row 3 | any key | I J K L | U | O | J / L | O |
| Keyboard row 4 | any key | T F G H | Y | B | F / H | B |
| Gamepad (standard mapping) | Ⓐ | left stick / D-pad | Ⓐ, RB or RT | Ⓨ | flick stick / D-pad | Ⓑ |

- Keyboard row 1 starts seated. The first gamepad to press Ⓐ takes over that seat if nobody has touched the keyboard yet.
- Players can join from the menu, during the countdown or mid-race.
- With one human aboard, the empty seats are AI helpers that follow your lead. With two or more humans, empty seats are passive passengers.
- Enter or Start launches the race. Esc, P or Start pauses, and Ⓐ resumes.
- Unplugging a seated gamepad pauses the race and frees its seat. Plug it back in and press Ⓐ to resume and rejoin.

### Checks

```bash
npm run typecheck  # tsc -b
npm run lint       # oxlint (game code only: src/ and e2e/)
npm test           # vitest: pure logic + headless Rapier simulations
```

The test suite has 105 tests. Highlights:
- **Physics rules:** a whirlpool traps a lone pusher while the full crew escapes; a raised lock blocks the raft and a rising lock launches it; urchins sting and spin; the rapids lane is faster than the calm lane; logs drift and reset; chaos mode reshuffles timings.
- **Crew heat:** overheating weakens pushes and blasts, and the crew recovers after resting.
- **Lobby and gamepad:** seat rules, deadzone, press edges, flicks, disconnects and rumble, tested with a fake gamepad.
- **Awards**, plus full-course bot runs (solo and four-player) that pass all 6 checkpoints and finish.

#### Browser playtests

These need the dev server running. The scripts read state through the dev-only `window.__splash` hook, which production builds strip out. Headless Chrome renders WebGL in software at about 1 fps here, so the race clock barely advances. Use `HEADED=1` to run system Chrome in a visible, GPU-accelerated window, and don't type into that window while it runs.

```bash
HEADED=1 node e2e/ui.mjs     # multiplayer + UI: mocked gamepad join/move/leave/rejoin, Start, rumble,
                             # unplug-pauses, keyboard joins, difficulty, coordinated vs conflicting
                             # 4-player pushes, section banner, checkpoints, results screen (16 checks)
HEADED=1 node e2e/tour.mjs   # visits every obstacle type and saves screenshots
HEADED=1 node e2e/snap.mjs   # quick gameplay frames (quiet start, squad blast, overheat)
npm run playtest -- <url>    # older keyboard playtest (PLAYTEST_GPU=1 for a GPU window)
```

Screenshots are saved to `e2e/screenshots/after/` (`ui.mjs`, `playtest.mjs`) and `e2e/screenshots/wip/` (`tour.mjs`, `snap.mjs`). Pass a different folder as the second argument.

### Architecture

```
src/
  game/
    Engine.ts            renderer, rAF loop, fixed-step driver, lobby/input, rumble, audio, pause, results
    Simulation.ts        authoritative sim: physics world + raft + crew + obstacles + water + race + stats
    course.ts            course data: centreline, widths, sections, gates, obstacles, currents, whirlpools, island
    difficulty.ts        Relaxed / Standard / Chaos presets and medal times
    store.ts             HUD store (useSyncExternalStore) + guarded localStorage prefs
    physics/             fixed stepper, ring force model (pure), crew (pushes, blasts, heat), RaftBody
    entities/            obstacle bodies (kinematic locks, turnstiles, sweepers; dynamic logs), meshes
    input/               InputSource, KeyboardInput, GamepadInput, Lobby (seat bookkeeping)
    systems/             RaceManager, gate crossing, water zones (pure), run stats and awards
    scene/               GameScene, camera rig, water + current/whirlpool FX, particles (toxic gas)
    audio/               procedural Web Audio effects
    testing/autopilot.ts lane-choosing test pilot used by the headless full-course runs
  components/            React HUD, start/lobby, pause, results screens
```

Key decisions:

- **The simulation is pure, and the engine is the shell around it.** `Simulation.step(dt, command)` is the only way the world advances, at a fixed 60 Hz with render interpolation. Rendering, audio, rumble and the HUD react to its events (`blast`, `squadBlast`, `overheat`, `impact`, `sting`, `lock`, `water`, `checkpoint`, `respawn`, `finish`).
- **Obstacles have their own clock.** Moving obstacles are kinematic bodies driven by an obstacle clock. Difficulty scales the clock, so lock timing is repeatable on every run (except in Chaos).
- **Water is a velocity field.** Currents and whirlpools move the water, and the ring is dragged toward the water's velocity. So you feel nothing when you ride with the flow. A whirlpool's grip is strong enough to hold one pusher but not four.
- **The ring is round and has no keel.** Pushes act at each seat in a frame aligned with the course. This makes conflicting pushes spin the ring, which is the core mechanic.
- **Inputs don't depend on the device.** Keyboard rows and gamepads all implement `InputSource`. `Lobby` decides who sits where and is unit-tested without the DOM.

### Known limitations

- **Medal times are placeholders.** I set them from bot runs (bot crews finish in about 100–140 s and earn silver or bronze), not from human playtests.
- **Gamepads were only tested with a mocked `navigator.getGamepads`** (standard mapping). Pads with a non-standard mapping are untested, and rumble needs a browser that supports `vibrationActuator`.
- **No online play, touch controls or split screen.** All players share one camera.
- **Physics:** waves are visual only, and the physics water is flat. Simulation determinism across machines is unverified.
- **One course,** with best times kept per browser in `localStorage`.
- **Bundle size:** the Rapier compat build embeds its WASM, so the `rapier` chunk is about 1.7 MB gzipped.
