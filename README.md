# design-inpo

A collection of design projects: landing pages, hero sections, footers and one browser game. Each folder is a separate project with its own files. They share nothing except this repository.

## Projects

### React + Vite apps

Each of these has its own `package.json`. To run one:

```bash
cd <folder>
npm install
npm run dev
```

| Folder | What it is | Stack |
| --- | --- | --- |
| [`alwayzz/`](alwayzz) | Alwayzz: landing page for an on-demand creative service | React, Vite, Lucide |
| [`aurai/`](aurai) | Aurai: video hero for a wellness companion app | React, TypeScript, Tailwind |
| [`cinematic/`](cinematic) | Cinematic: full-screen streaming hero with a video background ([README](cinematic/README.md)) | React, Tailwind v4 |
| [`equilibrium/`](equilibrium) | Equilibrium: landing page | React, TypeScript, Tailwind |
| [`mainframe/`](mainframe) | Mainframe®: hero with a real-time 3D needle-felted character that follows the cursor, and a typewriter headline | React, TypeScript, Tailwind, Three.js |
| [`mainframe-inspo/`](mainframe-inspo) | Mainframe® (original): the inspiration, a hero with a scroll-scrubbed video | React, TypeScript, Tailwind |
| [`wanderful/`](wanderful) | Wanderful: travel landing page | React, TypeScript, Tailwind, GSAP |

### Static pages

These have no build step. Serve the folder with any static server so that relative fonts, assets and scripts load:

```bash
npx serve <folder>        # or: python3 -m http.server -d <folder>
```

| Folder | What it is |
| --- | --- |
| [`evolve/`](evolve) | "Intelligence Designed To Evolve": AI platform landing page |
| [`grass-footer/`](grass-footer) | A footer with grass that moves when the pointer runs through it |
| [`meadowbell/`](meadowbell) | Meadowbell: page for an animated farming series |
| [`offline/`](offline) | offline: footer design |
| [`planet-jumping/`](planet-jumping) | Planet Jumping: canvas planet explorer |
| [`sora-ya/`](sora-ya) | Sora-ya Tea: bilingual (English and Japanese) tea shop (`src.html` is the source version) |
| [`vantage/`](vantage) | Vantage: "Stop Digging Through Dashboards" analytics landing page |
| [`vesper/`](vesper) | Vesper.ai: landing page for AI agent infrastructure |

`junglemind/` is ignored here because it has its own repository: [salahadin-hassen/Jungle-mind](https://github.com/salahadin-hassen/Jungle-mind).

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
