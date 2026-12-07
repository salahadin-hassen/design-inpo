import { ACESFilmicToneMapping, PCFShadowMap, SRGBColorSpace, Timer, WebGLRenderer } from 'three';
import { Sfx } from './audio/Sfx';
import { GamepadInput, PAD } from './input/GamepadInput';
import { KeyboardInput, keyInfo, PLAYER_LAYOUTS } from './input/KeyboardInput';
import { Lobby } from './input/Lobby';
import { CREW_TUNING } from './physics/raftTuning';
import { seatInFrame } from './physics/crew';
import { CREW } from './crewRoster';
import { SECTIONS } from './course';
import { medalFor, type Difficulty } from './difficulty';
import { giveAwards } from './systems/stats';
import { crew, type CrewCommand } from './input/types';
import { FixedStepper } from './physics/FixedStepper';
import { GameScene } from './scene/GameScene';
import { FIXED_STEP, Simulation, type SimEvent } from './Simulation';
import { HudStore, bestKey, prefs, type SeatHud, type Toast } from './store';

const HUD_INTERVAL = 1 / 20;

/**
 * Owns the renderer, the requestAnimationFrame loop, input, audio and the
 * simulation. Runs entirely outside React; React only reads HudStore and calls
 * the public commands below.
 */
export class Engine {
  readonly store: HudStore;
  private readonly container: HTMLElement;
  private readonly renderer: WebGLRenderer;
  private readonly sim: Simulation;
  private readonly view: GameScene;
  /** Who sits where: one input source per seat (each seat is a critter). */
  private readonly lobby = new Lobby();
  /** The four same-keyboard layouts, and up to four gamepads. */
  private readonly keyboards: KeyboardInput[];
  private readonly pads: GamepadInput[];
  /** Has anyone used the first keyboard layout yet? A gamepad may take over an untouched one. */
  private keyboardTouched = false;
  private readonly stepper = new FixedStepper(FIXED_STEP);
  private readonly timer = new Timer();
  private readonly sfx = new Sfx();
  private readonly resizeObserver: ResizeObserver;
  private squadId = 0;
  private squadShown = 0;
  private squadTimer = 0;
  private raf = 0;
  private paused = false;
  private disposed = false;
  private hudClock = 0;
  private visualTime = 0;
  private toastId = 0;
  private toastTimer = 0;
  private bestTime: number | null = null;
  private sectionIndex = -1;
  private sectionId = 0;

  static async create(container: HTMLElement, store: HudStore): Promise<Engine> {
    const sim = await Simulation.create();
    return new Engine(container, store, sim);
  }

  private constructor(container: HTMLElement, store: HudStore, sim: Simulation) {
    this.container = container;
    this.store = store;
    this.sim = sim;

    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.domElement.className = 'game-canvas';
    container.appendChild(this.renderer.domElement);

    this.view = new GameScene(sim, 1);
    this.keyboards = PLAYER_LAYOUTS.map((layout) => new KeyboardInput(window, layout));
    this.pads = [0, 1, 2, 3].map((i) => new GamepadInput(i));
    this.lobby.join(this.keyboards[0], 0);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();

    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('keydown', this.onKey);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);

    const muted = prefs.loadMuted();
    this.sfx.setMuted(muted);
    const difficulty = prefs.loadDifficulty();
    sim.setDifficulty(difficulty);
    this.store.set({
      phase: 'menu',
      checkpointCount: sim.race.checkpointCount,
      muted,
      playerCount: 1,
      difficulty,
    });
    this.refreshBest();
    this.timer.connect(document);
    this.raf = requestAnimationFrame(this.frame);
    // Dev-only hook for automated browser tests (stripped from production builds).
    if (import.meta.env.DEV) (window as unknown as { __splash?: unknown }).__splash = { sim, engine: this };
  }

  // ----- commands (called from React) -----

  start(): void {
    if (this.disposed) return;
    this.sfx.unlock();
    this.keyboards.forEach((input) => input.clear());
    if (this.lobby.count === 0) this.lobby.join(this.keyboards[0], 0);
    this.sim.startRace();
    this.view.resetView(this.sim);
    this.stepper.reset();
    this.setPaused(false);
    this.store.set({ newBest: false, finishTime: null, toast: null, stuck: false, squad: null, results: null, section: null });
    this.sectionIndex = -1;
    this.refreshBest();
    this.handleEvents(this.sim.drainEvents());
    this.publishHud(true);
    (document.activeElement as HTMLElement | null)?.blur?.();
  }

  toMenu(): void {
    this.sim.toMenu();
    this.view.resetView(this.sim);
    this.setPaused(false);
    this.keyboards.forEach((input) => input.clear());
    this.store.set({ toast: null, newBest: false, finishTime: null });
    this.publishHud(true);
  }

  setPaused(paused: boolean): void {
    const phase = this.sim.race.phase;
    const pausable = phase === 'countdown' || phase === 'racing';
    const next = paused && pausable;
    if (next === this.paused) return;
    this.paused = next;
    this.keyboards.forEach((input) => input.clear());
    this.sfx.setSuspended(next);
    this.store.set({ paused: next });
  }

  togglePaused(): void {
    this.setPaused(!this.paused);
  }

  setDifficulty(d: Difficulty): void {
    if (this.sim.race.phase !== 'menu' && this.sim.race.phase !== 'finished') return;
    this.sim.setDifficulty(d);
    prefs.saveDifficulty(d);
    this.store.set({ difficulty: d });
    this.refreshBest();
  }

  /** The best time shown is for this difficulty and this kind of crew (solo or squad). */
  private refreshBest(): void {
    this.bestTime = prefs.loadBest(bestKey(this.sim.difficulty, this.lobby.count));
    this.store.set({ bestTime: this.bestTime });
  }

  setMuted(muted: boolean): void {
    this.sfx.unlock();
    this.sfx.setMuted(muted);
    prefs.saveMuted(muted);
    this.store.set({ muted });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('keydown', this.onKey);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.timer.dispose();
    for (const s of this.keyboards) s.dispose();
    this.sfx.dispose();
    this.view.dispose();
    this.sim.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // release the GPU context now, not at GC time
    this.renderer.domElement.remove();
    if (import.meta.env.DEV) {
      const w = window as unknown as { __splash?: { engine: Engine } };
      if (w.__splash?.engine === this) delete w.__splash;
    }
  }

  // ----- loop -----

  private readonly frame = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    this.timer.update(now);
    // Clamp so a long hitch (or a resumed tab) never fast-forwards the game.
    const dt = Math.min(this.timer.getDelta(), 0.1);

    this.pollPads();
    if (this.paused) return;

    const alpha = this.stepper.advance(dt, (step) => {
      this.sim.step(step, this.crewCommand());
      this.handleEvents(this.sim.drainEvents());
    });
    const playerCount = this.lobby.count;
    if (playerCount !== this.store.getSnapshot().playerCount) this.store.set({ playerCount });

    this.visualTime += dt;
    this.view.sync(this.sim, alpha, dt, this.visualTime);
    let toot = 0;
    for (const s of this.sim.crew.seats) toot += Math.hypot(s.pushX, s.pushZ);
    this.sfx.setToots(toot / 4, this.sim.race.controlsEnabled);
    if (this.squadTimer > 0) {
      this.squadTimer -= dt;
      if (this.squadTimer <= 0) this.squadShown = 0;
    }
    this.renderer.render(this.view.scene, this.view.rig.camera);

    this.hudClock += dt;
    if (this.hudClock >= HUD_INTERVAL) this.publishHud(false);
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.store.set({ toast: null });
    }
  };

  private handleEvents(events: SimEvent[]): void {
    if (events.length === 0) return;
    this.view.handleEvents(events, this.sim);
    for (const e of events) {
      switch (e.type) {
        case 'countdown':
          this.sfx.countdown(false);
          break;
        case 'go':
          this.sfx.countdown(true);
          break;
        case 'blast':
          this.sfx.fart(e.power, CREW[e.seat].voice, e.sync);
          this.rumble(e.seat, 0.3 + e.power * 0.5, 140);
          break;
        case 'squadBlast':
          if (e.count > this.squadShown) {
            this.squadShown = e.count;
            this.sfx.squad(e.count);
            this.store.set({ squad: { id: ++this.squadId, count: e.count } });
          }
          this.squadTimer = 1.2;
          break;
        case 'impact':
          this.sfx.impact(e.strength);
          if (e.strength > 0.2) this.rumble(null, e.strength, 180);
          break;
        case 'sting':
          this.sfx.sting();
          this.rumble(null, 0.9, 260);
          this.toast('Ouch! Urchin!', 'warn');
          break;
        case 'lock': {
          const d = this.sim.course.obstacles[e.id].position.distanceTo(this.sim.raft.state.position);
          const near = Math.max(0, 1 - d / 45);
          if (e.signal === 'warn') this.sfx.lockWarn(near);
          else if (e.signal === 'closed') this.sfx.lockRise(near);
          break;
        }
        case 'water':
          this.sfx.water(e.kind);
          if (e.kind === 'whirlpool') this.toast('Whirlpool! Push together to break free', 'warn');
          break;
        case 'overheat':
          this.sfx.overheat();
          this.rumble(e.seat, 0.35, 600);
          if (this.sim.crew.seats[e.seat].role === 'player') this.toast(`${CREW[e.seat].name} overheated! Let go to cool off`, 'warn');
          break;
        case 'checkpoint':
          this.sfx.checkpoint();
          this.toast(`Checkpoint ${e.index + 1} of ${this.sim.race.checkpointCount}`, 'good');
          break;
        case 'respawn':
          this.sfx.respawn();
          if (e.reason === 'flipped') this.toast('Capsized! Back on the water', 'warn');
          else if (e.reason === 'outOfBounds') this.toast('Overboard! Back on course', 'warn');
          break;
        case 'finish': {
          this.sfx.finish();
          const newBest = this.bestTime === null || e.time < this.bestTime;
          if (newBest) {
            this.bestTime = e.time;
            prefs.saveBest(bestKey(this.sim.difficulty, this.lobby.count), e.time);
          }
          const stats = this.sim.stats;
          this.store.set({
            newBest,
            bestTime: this.bestTime,
            finishTime: e.time,
            toast: null,
            results: {
              awards: giveAwards(stats, e.time),
              team: { ...stats.team },
              seats: stats.seats.map((x) => ({ ...x })),
              medal: medalFor(this.sim.difficulty, e.time),
              difficulty: this.sim.difficulty,
              players: this.lobby.count,
            },
          });
          break;
        }
      }
    }
    this.publishHud(true);
  }

  private toast(text: string, tone: Toast['tone']): void {
    this.store.set({ toast: { id: ++this.toastId, text, tone } });
    this.toastTimer = 1.8;
  }

  private publishHud(force: boolean): void {
    if (!force && this.hudClock < HUD_INTERVAL) return;
    this.hudClock = 0;
    const { race, raft } = this.sim;
    this.store.set({
      phase: race.phase,
      playerCount: this.lobby.count,
      countdown: Math.ceil(race.countdown),
      elapsed: Math.floor(race.elapsed * 100) / 100,
      checkpointsPassed: Math.min(race.nextGate, race.checkpointCount),
      splits: race.splits.length === this.store.getSnapshot().splits.length ? this.store.getSnapshot().splits : [...race.splits],
      seats: this.seatHud(),
      section: this.sectionFlash(),
      speed: Math.round(raft.horizontalSpeed),
      stuck: this.sim.stuck,
    });
  }

  /** The course section the raft is in; a new id each time a new one is entered. */
  private sectionFlash() {
    const { race } = this.sim;
    if (race.phase !== 'racing' && race.phase !== 'countdown') return this.store.getSnapshot().section;
    const u = this.sim.course.samples[this.sim.course.nearest(this.sim.raft.state.position).index].u;
    let index = 0;
    for (let i = 0; i < SECTIONS.length; i++) if (u >= SECTIONS[i].u) index = i;
    if (index !== this.sectionIndex) {
      this.sectionIndex = index;
      return { id: ++this.sectionId, index: index + 1, name: SECTIONS[index].name };
    }
    return this.store.getSnapshot().section;
  }

  /** Solo players get AI helpers in the empty seats; a group plays alone. */
  private crewCommand(): CrewCommand {
    const inputs = this.lobby.seats.map((s) => (s ? s.read() : null));
    const humans = inputs.filter(Boolean).length;
    return crew(inputs, humans === 1);
  }

  private seatHud(): SeatHud[] {
    const t = this.sim.time;
    const r = (v: number) => Math.round(v * 20) / 20;
    const rel = this.sim.raft.yaw - this.sim.frameYaw;
    return this.sim.crew.seats.map((s, i) => {
      const [sx, sz] = seatInFrame(i, rel);
      const len = Math.hypot(sx, sz) || 1;
      return {
      role: s.role,
      pushX: r(s.pushX),
      pushZ: r(s.pushZ),
      seatX: r(sx / len),
      seatZ: r(sz / len),
      charge: r(s.charge),
      cooldown: r(s.cooldown / CREW_TUNING.blast.cooldown),
      blasting: t - s.lastBlastAt < 0.35,
      distracted: s.distracted,
      heat: r(s.heat),
      overheated: s.overheated,
      device: this.lobby.seats[i]?.device ?? null,
      keys: this.lobby.seats[i]?.keys ?? null,
      };
    });
  }

  private resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h, false);
    this.view.rig.resize(w / h);
    this.view.setViewportHeight(h);
  }

  private readonly onVisibility = () => {
    if (document.hidden) this.setPaused(true);
  };

  private readonly onBlur = () => this.setPaused(true);

  private readonly onKey = (e: KeyboardEvent) => {
    if (e.repeat) return;
    const phase = this.sim.race.phase;
    const info = keyInfo(e.code);
    if (info && !this.paused && (phase === 'menu' || phase === 'countdown' || phase === 'racing')) {
      const kb = this.keyboards[info.layout];
      if (info.layout === 0) this.keyboardTouched = true;
      if (this.lobby.seatOf(kb) < 0) {
        // Any key in your row joins, in that row's seat if it is free.
        if (this.lobby.join(kb, info.layout) !== null) {
          kb.join(e.code);
          this.seatsChanged();
        }
      } else if (phase === 'menu') {
        // In the lobby: left/right picks your critter, your reset key leaves.
        if (info.action === 'left' || info.action === 'right') {
          this.lobby.move(kb, info.action === 'left' ? -1 : 1);
          this.seatsChanged();
        } else if (info.action === 'reset' && this.lobby.count > 1) {
          this.lobby.leave(kb);
          this.seatsChanged();
        }
      }
    }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (phase === 'racing' || phase === 'countdown') {
        e.preventDefault();
        this.togglePaused();
      }
    } else if (e.code === 'Enter' && !this.paused && (phase === 'menu' || phase === 'finished')) {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'BUTTON') return; // the focused button handles Enter itself
      e.preventDefault();
      this.start();
    }
  };

  /** Gamepads: Ⓐ joins, Start starts or pauses; in the lobby ←/→ picks a critter and Ⓑ leaves. */
  private pollPads(): void {
    const phase = this.sim.race.phase;
    for (const pad of this.pads) {
      pad.poll();
      if (!pad.connected) {
        if (this.lobby.seatOf(pad) >= 0) {
          this.lobby.leave(pad);
          if (this.lobby.count === 0) this.lobby.join(this.keyboards[0], 0);
          this.seatsChanged();
          if (phase === 'racing' || phase === 'countdown') this.setPaused(true);
        }
        continue;
      }
      if (pad.pressed(PAD.start)) {
        if (phase === 'menu' || phase === 'finished') this.start();
        else this.togglePaused();
        continue;
      }
      if (this.paused) {
        if (pad.pressed(PAD.a)) this.setPaused(false);
        continue;
      }
      const seated = this.lobby.seatOf(pad) >= 0;
      const lobbyOpen = phase === 'menu' || phase === 'countdown' || phase === 'racing';
      if (!seated && lobbyOpen && pad.pressed(PAD.a)) {
        const kb0 = this.keyboards[0];
        // A lone, untouched keyboard seat is just the default: the pad takes it over.
        const seat = this.lobby.count === 1 && this.lobby.seatOf(kb0) >= 0 && !this.keyboardTouched
          ? this.lobby.replace(kb0, pad)
          : this.lobby.join(pad, this.lobby.seats.findIndex((x) => !x));
        if (seat !== null) {
          pad.rumble(0.6, 160);
          this.toast(`Gamepad ${pad.index + 1} is ${CREW[seat].name} the ${CREW[seat].species}`, 'good');
          this.seatsChanged();
        }
      } else if (seated && phase === 'menu') {
        const dir = pad.flick();
        if (dir !== 0) {
          this.lobby.move(pad, dir);
          pad.rumble(0.25, 60);
          this.seatsChanged();
        } else if (pad.pressed(PAD.b) && this.lobby.count > 1) {
          this.lobby.leave(pad);
          this.seatsChanged();
        } else if (pad.pressed(PAD.a)) {
          this.start();
        }
      }
    }
  }

  private seatsChanged(): void {
    this.store.set({ playerCount: this.lobby.count });
    this.refreshBest();
    this.publishHud(true);
  }

  /** Buzz the gamepad in `seat`, or every seated gamepad when `seat` is null. */
  private rumble(seat: number | null, strength: number, ms: number): void {
    const list = seat === null ? this.lobby.seats : [this.lobby.seats[seat]];
    for (const s of list) s?.rumble?.(strength, ms);
  }

  private readonly onContextLost = (e: Event) => {
    e.preventDefault();
    this.setPaused(true);
    this.store.set({ phase: 'error', error: 'The graphics context was lost. Reload the page to keep playing.' });
  };
}
