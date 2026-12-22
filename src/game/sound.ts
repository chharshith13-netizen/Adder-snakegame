/** Semitones above the root. Each fruit in a level climbs one step. */
const SCALE = [0, 2, 4, 7, 9];
const ROOT = 293.66;

const note = (step: number) =>
  ROOT * 2 ** ((SCALE[step % SCALE.length] + 12 * Math.floor(step / SCALE.length)) / 12);

/** Every sound is synthesised, so there is nothing to download. */
export class Sound {
  muted = false;
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private hiss: AudioBuffer | null = null;

  /** Browsers only allow audio after a tap or key press. Call from one. */
  unlock() {
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      try {
        this.ctx = new Ctor();
      } catch {
        return;
      }
      this.out = this.ctx.createGain();
      this.out.gain.value = 0.5;
      this.out.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => {});
  }

  dispose() {
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }

  private tone(
    freq: number,
    { at = 0, length = 0.16, gain = 0.2, type = "triangle" as OscillatorType, to = freq } = {},
  ) {
    if (this.muted || !this.ctx || !this.out) return;
    const t = this.ctx.currentTime + at;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to !== freq) osc.frequency.exponentialRampToValueAtTime(to, t + length);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(env).connect(this.out);
    osc.start(t);
    osc.stop(t + length + 0.02);
  }

  private noise({ at = 0, length = 0.3, gain = 0.25, from = 1800, to = 200 } = {}) {
    if (this.muted || !this.ctx || !this.out) return;
    if (!this.hiss) {
      this.hiss = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const data = this.hiss.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const t = this.ctx.currentTime + at;
    const src = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();
    src.buffer = this.hiss;
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + length);
    env.gain.setValueAtTime(gain, t);
    env.gain.exponentialRampToValueAtTime(0.0001, t + length);
    src.connect(filter).connect(env).connect(this.out);
    src.start(t);
    src.stop(t + length);
  }

  turn() {
    this.tone(1240, { length: 0.03, gain: 0.025, type: "sine" });
  }

  eat(step: number) {
    this.tone(note(step), { length: 0.12, gain: 0.2 });
    this.tone(note(step) * 2, { at: 0.05, length: 0.2, gain: 0.13 });
  }

  gem() {
    [5, 7, 9, 12].forEach((s, i) => this.tone(note(s), { at: i * 0.045, length: 0.22, gain: 0.12, type: "sine" }));
  }

  clear() {
    [0, 2, 3, 5, 7].forEach((s, i) => this.tone(note(s), { at: i * 0.08, length: 0.42, gain: 0.15 }));
  }

  crash() {
    this.noise({ length: 0.35, gain: 0.35, from: 2400, to: 120 });
    this.tone(180, { length: 0.45, gain: 0.28, to: 48 });
  }

  slip() {
    this.tone(560, { length: 0.5, gain: 0.14, to: 130 });
  }

  splash() {
    this.noise({ length: 0.6, gain: 0.3, from: 3200, to: 260 });
  }

  tick() {
    this.tone(660, { length: 0.05, gain: 0.06, type: "sine" });
  }
}
