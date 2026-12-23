import { clamp, lerp, midiToFreq, mulberry32 } from '../utils/math.js';

// All sound on the site is synthesised here with the Web Audio API. Nothing is downloaded.
// The engine starts on the visitor's first click (browsers require a gesture before audio).

function makeImpulse(ctx, seconds, rt60) {
  const sr = ctx.sampleRate;
  const len = Math.floor(seconds * sr);
  const buf = ctx.createBuffer(2, len, sr);
  const pre = Math.floor(0.018 * sr);
  for (let c = 0; c < 2; c++) {
    const rand = mulberry32(1234 + c * 77);
    const d = buf.getChannelData(c);
    let lp = 0;
    for (let i = pre; i < len; i++) {
      const t = (i - pre) / sr;
      const env = Math.exp((-6.91 * t) / rt60);
      // the tail gets darker as it decays, like a real room
      const a = 0.12 + 0.75 * Math.exp(-t * 2.4);
      lp += (rand() * 2 - 1 - lp) * a;
      d[i] = lp * env;
    }
    // a few early reflections
    for (let k = 0; k < 7; k++) {
      const at = pre + Math.floor((0.011 + rand() * 0.07) * sr);
      d[at] += (rand() > 0.5 ? 1 : -1) * (0.5 - k * 0.05);
    }
  }
  return buf;
}

function makeNoise(ctx, seconds) {
  const len = Math.floor(seconds * ctx.sampleRate);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  const rand = mulberry32(99);
  for (let i = 0; i < len; i++) d[i] = rand() * 2 - 1;
  return buf;
}

// A full house clapping, rendered once into a buffer: a few hundred people, each clapping at
// their own pace, every clap a short burst of band-limited noise.
function makeApplause(ctx) {
  const sr = ctx.sampleRate;
  const seconds = 8.5;
  const len = Math.floor(seconds * sr);
  const buf = ctx.createBuffer(2, len, sr);
  const L = buf.getChannelData(0);
  const R = buf.getChannelData(1);
  const rand = mulberry32(2026);
  const people = 150;
  for (let p = 0; p < people; p++) {
    const rate = 3.2 + rand() * 2.4; // claps per second
    const pan = rand();
    const tone = 900 + rand() * 1900;
    const q = 1.2 + rand() * 2.5;
    const start = rand() * 0.9;
    const stop = 5.2 + rand() * 3.0;
    const loud = 0.5 + rand() * 0.5;
    // two-pole resonator coefficients
    const w = (2 * Math.PI * tone) / sr;
    const r = Math.exp(-w / (2 * q));
    const a1 = 2 * r * Math.cos(w);
    const a2 = -r * r;
    let t = start;
    while (t < stop) {
      const i0 = Math.floor(t * sr);
      const n = Math.floor(0.03 * sr);
      const fade = Math.min(1, (t - start) / 0.5) * Math.min(1, (stop - t) / 2.2);
      let y1 = 0;
      let y2 = 0;
      for (let i = 0; i < n && i0 + i < len; i++) {
        const env = Math.exp(-i / (0.0055 * sr));
        const x = (rand() * 2 - 1) * env;
        const y = x + a1 * y1 + a2 * y2;
        y2 = y1;
        y1 = y;
        const s = y * loud * fade * 0.05;
        L[i0 + i] += s * (1 - pan * 0.8);
        R[i0 + i] += s * (0.2 + pan * 0.8);
      }
      t += (1 / rate) * (0.86 + rand() * 0.28);
    }
  }
  let peak = 0;
  for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const g = 0.7 / (peak || 1);
  for (let i = 0; i < len; i++) {
    L[i] *= g;
    R[i] *= g;
  }
  return buf;
}

class Engine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.muted = false;
    this.listeners = new Set();
  }

  // Must be called from a click / key press.
  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    const ctx = new AC({ latencyHint: 'interactive' });
    this.ctx = ctx;

    this.master = ctx.createGain();
    this.master.gain.value = 0.75; // headroom: a fistful of marimba bars struck in the same instant gets past the limiter for a moment
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -5;
    this.limiter.knee.value = 5;
    this.limiter.ratio.value = 14;
    this.limiter.attack.value = 0.002;
    this.limiter.release.value = 0.18;
    this.out = ctx.createGain();
    this.out.gain.value = this.muted ? 0 : 1;
    this.master.connect(this.limiter).connect(this.out).connect(ctx.destination);

    // the hall itself: one shared reverb
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = makeImpulse(ctx, 3.0, 2.3);
    this.reverbIn = ctx.createGain();
    this.reverbOut = ctx.createGain();
    this.reverbOut.gain.value = 0.85;
    this.reverbIn.connect(this.reverb).connect(this.reverbOut).connect(this.master);

    const bus = (gain, send) => {
      const g = ctx.createGain();
      g.gain.value = gain;
      g.connect(this.master);
      const s = ctx.createGain();
      s.gain.value = send;
      g.connect(s).connect(this.reverbIn);
      return g;
    };
    this.marimbaBus = bus(0.85, 0.34);
    this.stepBus = bus(0.5, 0.22);
    this.deckBus = bus(0.8, 0.06);
    this.crowdBus = bus(0.7, 0.35);

    this.noise = makeNoise(ctx, 2);

    // Phones stop a page's sound when it goes to the background or a call comes in, and do not
    // always start it again by themselves. Pick it up on the way back, and on the next touch or key.
    const wake = () => {
      if (!this.muted && ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {});
    };
    document.addEventListener('visibilitychange', () => !document.hidden && wake());
    window.addEventListener('pointerdown', wake, true);
    window.addEventListener('keydown', wake, true);

    this.ready = true;
    this.listeners.forEach((fn) => fn(ctx));
    return ctx;
  }

  onReady(fn) {
    if (this.ready) fn(this.ctx);
    else this.listeners.add(fn);
  }

  setMuted(muted) {
    this.muted = muted;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setTargetAtTime(muted ? 0 : 1, t, 0.04);
    if (!muted && this.ctx.state === 'suspended') this.ctx.resume();
  }

  noiseBurst(t, { dest, type = 'lowpass', freq = 800, q = 0.8, attack = 0.002, decay = 0.06, gain = 0.2 }) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    src.connect(f).connect(g).connect(dest);
    src.start(t, Math.random() * 1.5);
    src.stop(t + attack + decay + 0.05);
  }

  footstep(surface = 'carpet', level = 1) {
    if (!this.ready || this.muted) return;
    const t = this.ctx.currentTime;
    if (surface === 'wood') {
      this.noiseBurst(t, { dest: this.stepBus, type: 'bandpass', freq: 1100 + Math.random() * 300, q: 1.1, decay: 0.035, gain: 0.16 * level });
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.frequency.setValueAtTime(120 + Math.random() * 20, t);
      o.frequency.exponentialRampToValueAtTime(70, t + 0.08);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.22 * level, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      o.connect(g).connect(this.stepBus);
      o.start(t);
      o.stop(t + 0.14);
    } else {
      this.noiseBurst(t, { dest: this.stepBus, freq: 300 + Math.random() * 120, q: 0.6, decay: 0.09, gain: 0.2 * level });
    }
  }

  // One marimba note. `pos` is where along the bar the mallet lands: 0 = centre, 1 = the tip.
  // A real bar barely speaks when struck at its node (about 0.55 here), and so does this one.
  strike(midi, velocity = 0.8, pos = 0) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.001;
    const f = midiToFreq(midi);
    const k = clamp((midi - 36) / 60, 0, 1); // 0 = bottom of the instrument, 1 = top
    const ring = lerp(2.7, 0.42, Math.pow(k, 0.75));
    const node = 0.552;
    const fundamental = pos < node ? clamp(1 - Math.pow(pos / node, 2) * 0.86, 0.14, 1) : clamp(0.14 + ((pos - node) / (1 - node)) * 0.55, 0.14, 0.7);

    const voice = ctx.createGain();
    voice.gain.value = velocity * 0.62;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) {
      pan.pan.value = lerp(-0.55, 0.55, k);
      voice.connect(pan).connect(this.marimbaBus);
    } else voice.connect(this.marimbaBus);

    // Marimba bars are tuned so the second partial is two octaves up and the third is about
    // three octaves and a third up. The resonator tube reinforces the fundamental.
    const partials = [
      { ratio: 1, gain: 1.0 * fundamental, decay: ring },
      { ratio: 3.98, gain: 0.3 * (1 - 0.45 * k) * (0.7 + pos * 0.5), decay: ring * 0.26 },
      { ratio: 10.1, gain: 0.1 * (1 - 0.7 * k) * (0.7 + pos * 0.6), decay: ring * 0.09 },
    ];
    for (const p of partials) {
      const pf = f * p.ratio;
      if (pf > 14000) continue;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = pf;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(p.gain, t + 0.0025);
      g.gain.exponentialRampToValueAtTime(0.0001, t + p.decay);
      o.connect(g).connect(voice);
      o.start(t);
      o.stop(t + p.decay + 0.05);
    }
    // the mallet itself: a soft yarn thump
    this.noiseBurst(t, {
      dest: voice,
      type: 'bandpass',
      freq: clamp(f * 2.6, 300, 3200),
      q: 0.9,
      attack: 0.001,
      decay: 0.02 + (1 - k) * 0.02,
      gain: 0.5 * (1 - 0.4 * k),
    });
  }

  applause() {
    if (!this.ready) return;
    if (!this.applauseBuffer) this.applauseBuffer = makeApplause(this.ctx);
    const src = this.ctx.createBufferSource();
    src.buffer = this.applauseBuffer;
    src.connect(this.crowdBus);
    src.start();
  }
}

export const audio = new Engine();
