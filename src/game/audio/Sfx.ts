/**
 * Procedural Web Audio sound: crew toots, per-critter fart blasts, squad
 * fanfares, bumps and chimes.
 * No audio files. The context is created lazily from a user gesture
 * (browsers block audio until then) and every call is a safe no-op without it.
 */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private motor: { osc: OscillatorNode; sub: OscillatorNode; lfo: OscillatorNode; filter: BiquadFilterNode; gain: GainNode } | null = null;
  private muted = false;

  /** Call from a user gesture (click / key press). */
  unlock(): void {
    try {
      if (!this.ctx) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.55;
        this.master.connect(this.ctx.destination);
        this.noise = this.makeNoise();
        this.startMotor();
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
    } catch {
      this.ctx = null;
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(muted ? 0 : 0.55, this.ctx.currentTime, 0.05);
  }

  /** Suspend while paused / hidden so nothing drones in the background. */
  setSuspended(suspended: boolean): void {
    if (!this.ctx) return;
    if (suspended && this.ctx.state === 'running') void this.ctx.suspend();
    if (!suspended && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  /** Continuous low putter for the crew's toots; `amount` 0..1 is how hard everyone is pushing. */
  setToots(amount: number, active: boolean): void {
    const m = this.motor;
    const ctx = this.ctx;
    if (!m || !ctx) return;
    const t = ctx.currentTime;
    const load = active ? Math.min(1, amount) : 0;
    m.gain.gain.setTargetAtTime(load > 0.02 ? 0.04 + load * 0.1 : 0, t, 0.06);
    m.osc.frequency.setTargetAtTime(62 + load * 30, t, 0.1);
    m.sub.frequency.setTargetAtTime(31 + load * 15, t, 0.1);
    m.lfo.frequency.setTargetAtTime(14 + load * 10, t, 0.1);
    m.filter.frequency.setTargetAtTime(260 + load * 380, t, 0.1);
  }

  /**
   * One crew member's fart blast. A buzzy, pitch-wobbling reed (each critter
   * has its own `voice` pitch), plus breathy noise. Bigger blasts last longer.
   */
  fart(power: number, voice: number, sync: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime;
    const dur = 0.22 + power * 0.45;
    const base = 95 * voice * (1.15 - power * 0.3);
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(base * 1.15, t);
    osc.frequency.exponentialRampToValueAtTime(base * 0.72, t + dur);
    // Flutter: a fast square LFO on the pitch gives the rubbery "brrrt".
    const flutter = ctx.createOscillator();
    flutter.type = 'square';
    flutter.frequency.setValueAtTime(22 + Math.random() * 10, t);
    flutter.frequency.linearRampToValueAtTime(12 + Math.random() * 6, t + dur);
    const flutterDepth = ctx.createGain();
    flutterDepth.gain.value = base * 0.28;
    flutter.connect(flutterDepth).connect(osc.frequency);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(700 + power * 900, t);
    filter.frequency.exponentialRampToValueAtTime(260, t + dur);
    filter.Q.value = 6;
    const vol = (0.22 + power * 0.2) * (sync > 1 ? 0.85 : 1);
    osc.connect(filter).connect(this.env(t, vol, 0.012, dur)).connect(this.master);
    osc.start(t);
    flutter.start(t);
    osc.stop(t + dur + 0.05);
    flutter.stop(t + dur + 0.05);

    const src = this.noiseSource();
    const nf = ctx.createBiquadFilter();
    nf.type = 'bandpass';
    nf.Q.value = 0.9;
    nf.frequency.setValueAtTime(500 * voice, t);
    nf.frequency.exponentialRampToValueAtTime(1600 * voice, t + dur * 0.8);
    src?.connect(nf).connect(this.env(t + dur * 0.3, 0.08 + power * 0.1, 0.02, dur * 0.9)).connect(this.master);
    src?.start(t);
    src?.stop(t + dur * 1.3);
  }

  /** Squad blast: a whooshing swell and a rising fanfare that grows with the crew count. */
  squad(count: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime;
    const src = this.noiseSource();
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.2;
    f.frequency.setValueAtTime(300, t);
    f.frequency.exponentialRampToValueAtTime(2400, t + 0.4);
    src?.connect(f).connect(this.env(t, 0.18 + count * 0.05, 0.02, 0.6)).connect(this.master);
    src?.start(t);
    src?.stop(t + 0.7);
    const notes = [392, 494, 587, 784].slice(0, Math.max(2, count));
    notes.forEach((n, i) => this.tone('triangle', n, n * 1.02, t + 0.05 + i * 0.06, 0.28, 0.09));
  }

  /** A butt overheats: a steamy hiss and a sagging whistle. */
  overheat(): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime;
    const src = this.noiseSource();
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.setValueAtTime(2500, t);
    f.frequency.exponentialRampToValueAtTime(5000, t + 0.6);
    src?.connect(f).connect(this.env(t, 0.12, 0.02, 0.7)).connect(this.master);
    src?.start(t);
    src?.stop(t + 0.75);
    this.tone('sine', 1300, 520, t + 0.05, 0.5, 0.06);
  }

  impact(strength: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime;
    const v = Math.min(1, 0.25 + strength);
    this.tone('sine', 130 * (1.2 - strength * 0.4), 50, t, 0.22, 0.35 * v);
    const src = this.noiseSource();
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900 + strength * 1200;
    const g = this.env(t, 0.18 * v, 0.005, 0.25);
    src?.connect(f).connect(g).connect(this.master);
    src?.start(t);
    src?.stop(t + 0.3);
  }

  countdown(final: boolean): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone('square', final ? 880 : 520, final ? 880 : 520, t, final ? 0.5 : 0.16, 0.08);
  }

  /** Spiky urchin: a rubbery boing that squeaks up into a yelp. */
  sting(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone('square', 180, 90, t, 0.18, 0.12);
    this.tone('triangle', 700, 1500, t + 0.05, 0.16, 0.12);
    this.tone('triangle', 1500, 900, t + 0.2, 0.12, 0.08);
  }

  /** A lock is about to rise: two quick bell dings. `near` 0..1 scales loudness by distance. */
  lockWarn(near: number): void {
    if (!this.ctx || near <= 0) return;
    const t = this.ctx.currentTime;
    for (const k of [0, 0.22]) {
      this.tone('sine', 1320, 1320, t + k, 0.35, 0.12 * near);
      this.tone('sine', 2640, 2640, t + k, 0.2, 0.04 * near);
    }
  }

  /** A lock bursts up out of the water. */
  lockRise(near: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || near <= 0) return;
    const t = ctx.currentTime;
    const src = this.noiseSource();
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(400, t);
    f.frequency.exponentialRampToValueAtTime(2200, t + 0.3);
    src?.connect(f).connect(this.env(t, 0.22 * near, 0.03, 0.5)).connect(this.master);
    src?.start(t);
    src?.stop(t + 0.6);
    this.tone('sawtooth', 70, 140, t, 0.35, 0.08 * near);
  }

  /** Caught by moving water: a whoosh (current) or a swirling wobble (whirlpool). */
  water(kind: 'current' | 'whirlpool'): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime;
    const src = this.noiseSource();
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = kind === 'whirlpool' ? 6 : 2;
    if (kind === 'whirlpool') {
      f.frequency.setValueAtTime(300, t);
      for (let i = 1; i <= 6; i++) f.frequency.linearRampToValueAtTime(i % 2 ? 900 : 300, t + i * 0.15);
    } else {
      f.frequency.setValueAtTime(500, t);
      f.frequency.exponentialRampToValueAtTime(1800, t + 0.5);
    }
    src?.connect(f).connect(this.env(t, 0.16, 0.08, kind === 'whirlpool' ? 1 : 0.6)).connect(this.master);
    src?.start(t);
    src?.stop(t + 1.1);
  }

  checkpoint(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [660, 830, 990].forEach((f, i) => this.tone('triangle', f, f, t + i * 0.07, 0.22, 0.16));
  }

  finish(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [523, 659, 784, 1046, 784, 1046].forEach((f, i) => this.tone('triangle', f, f, t + i * 0.11, i === 5 ? 0.7 : 0.18, 0.17));
  }

  respawn(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone('sine', 900, 300, t, 0.25, 0.12);
  }

  dispose(): void {
    try {
      this.motor?.osc.stop();
      this.motor?.sub.stop();
      this.motor?.lfo.stop();
    } catch {
      /* already stopped */
    }
    void this.ctx?.close();
    this.ctx = null;
    this.motor = null;
  }

  private startMotor(): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    const sub = ctx.createOscillator();
    sub.type = 'square';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 400;
    filter.Q.value = 4;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    // "Putt-putt" amplitude wobble.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 8;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.5;
    const wobble = ctx.createGain();
    wobble.gain.value = 0.6;
    lfo.connect(lfoGain).connect(wobble.gain);
    osc.connect(filter);
    sub.connect(filter);
    filter.connect(wobble).connect(gain).connect(this.master);
    osc.start();
    sub.start();
    lfo.start();
    this.motor = { osc, sub, lfo, filter, gain };
  }

  private tone(type: OscillatorType, from: number, to: number, t: number, dur: number, vol: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    if (to !== from) o.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
    o.connect(this.env(t, vol, 0.008, dur)).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private env(t: number, peak: number, attack: number, dur: number): GainNode {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    return g;
  }

  private noiseSource(): AudioBufferSourceNode | null {
    if (!this.ctx || !this.noise) return null;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    return s;
  }

  private makeNoise(): AudioBuffer {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }
}
