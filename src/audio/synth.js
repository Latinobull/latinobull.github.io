import { STYLES } from './styles.js';
import { STEP, loopLength } from './tempo.js';
import { mulberry32, hashString } from '../utils/math.js';

// A small software studio. It turns one of the grooves in styles.js into four bars of stereo
// audio, entirely with arithmetic: no audio files and no Web Audio, so it can run in a worker
// (see loopWorker.js) without ever stalling the 3D scene.
//
// Signal path:
//   instruments -> tracks (each with its own filters, level, position and effect sends)
//     -> echo and room -> the music is ducked under the kick -> compressor -> soft clip -> "lid"
//
// A little more than four bars is rendered, and whatever is still ringing after the end is folded
// back onto the beginning. That makes the loop seamless.

const TAIL = 3; // seconds of ring-out past the end of the loop
const FLOOR = 0.0001;
const TAU = Math.PI * 2;
const TINY = 1e-25; // keeps filter memories away from denormal numbers, which are slow
const VELOCITY = { x: 1, o: 0.7, '-': 0.36 };
const WAVES = { sine: 0, sawtooth: 1, square: 2, triangle: 3 };

export const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

// Second-order filter coefficients (the "Audio EQ Cookbook" formulas).
function coeffs(type, freq, q, sr, gainDb = 0) {
  const f = Math.min(Math.max(freq, 10), sr * 0.45);
  const w = (TAU * f) / sr;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  let b0;
  let b1;
  let b2;
  let a0 = 1 + alpha;
  const a1 = -2 * cos;
  let a2 = 1 - alpha;
  if (type === 'lowshelf' || type === 'highshelf') {
    const A = 10 ** (gainDb / 40);
    const s = type === 'lowshelf' ? 1 : -1;
    const k = 2 * Math.sqrt(A) * Math.sin(w) * Math.SQRT1_2;
    b0 = A * (A + 1 - s * (A - 1) * cos + k);
    b1 = s * 2 * A * (A - 1 - s * (A + 1) * cos);
    b2 = A * (A + 1 - s * (A - 1) * cos - k);
    a0 = A + 1 + s * (A - 1) * cos + k;
    a2 = A + 1 + s * (A - 1) * cos - k;
    return [b0 / a0, b1 / a0, b2 / a0, (-s * 2 * (A - 1 + s * (A + 1) * cos)) / a0, a2 / a0];
  }
  if (type === 'lowpass') {
    b1 = 1 - cos;
    b0 = b1 / 2;
    b2 = b0;
  } else if (type === 'highpass') {
    b1 = -(1 + cos);
    b0 = (1 + cos) / 2;
    b2 = b0;
  } else if (type === 'bandpass') {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
  } else {
    // peaking
    const A = 10 ** (gainDb / 40);
    b0 = 1 + alpha * A;
    b1 = -2 * cos;
    b2 = 1 - alpha * A;
    a0 = 1 + alpha / A;
    a2 = 1 - alpha / A;
  }
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}

function filterInPlace(buf, c) {
  const b0 = c[0];
  const b1 = c[1];
  const b2 = c[2];
  const a1 = c[3];
  const a2 = c[4];
  let z1 = 0;
  let z2 = 0;
  for (let i = 0; i < buf.length; i++) {
    const x = buf[i] + TINY;
    const y = b0 * x + z1;
    z1 = b1 * x - a1 * y + z2;
    z2 = b2 * x - a2 * y;
    buf[i] = y;
  }
}

// The same, for audio that repeats: the filter is run in once over the loop before the pass that
// is kept, so the start of the loop is filtered as if the end of it had just been played.
function filterLoop(buf, c) {
  const b0 = c[0];
  const b1 = c[1];
  const b2 = c[2];
  const a1 = c[3];
  const a2 = c[4];
  let z1 = 0;
  let z2 = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < buf.length; i++) {
      const x = buf[i] + TINY;
      const y = b0 * x + z1;
      z1 = b1 * x - a1 * y + z2;
      z2 = b2 * x - a2 * y;
      if (pass) buf[i] = y;
    }
  }
}

// How the energy of a mix is shared between the bass, the middle and the top.
function bandEnergies(left, right, sr) {
  const n = left.length;
  const low = new Float32Array(n);
  const high = new Float32Array(n);
  let total = 0;
  for (let i = 0; i < n; i++) {
    const m = (left[i] + right[i]) * 0.5;
    low[i] = m;
    high[i] = m;
    total += m * m;
  }
  // three passes each, for steep sides: the bass is what lies below about 180 Hz, the top above 2.5 kHz
  const lp = coeffs('lowpass', 205, Math.SQRT1_2, sr);
  const hp = coeffs('highpass', 2200, Math.SQRT1_2, sr);
  for (let pass = 0; pass < 3; pass++) {
    filterInPlace(low, lp);
    filterInPlace(high, hp);
  }
  let eLow = 0;
  let eHigh = 0;
  for (let i = 0; i < n; i++) {
    eLow += low[i] * low[i];
    eHigh += high[i] * high[i];
  }
  return [Math.max(eLow, 1e-12), Math.max(total - eLow - eHigh, 1e-12), Math.max(eHigh, 1e-12)];
}

function scaleTo(left, right, target) {
  let sum = 0;
  for (let i = 0; i < left.length; i++) sum += left[i] * left[i] + right[i] * right[i];
  const k = target / (Math.sqrt(sum / (left.length * 2)) || 1e-6);
  for (let i = 0; i < left.length; i++) {
    left[i] *= k;
    right[i] *= k;
  }
}

// Smooths the corner a naive sawtooth or square wave would have, so high notes do not alias.
function blep(ph, dt) {
  if (ph < dt) {
    const x = ph / dt;
    return x + x - x * x - 1;
  }
  if (ph > 1 - dt) {
    const x = (ph - 1) / dt;
    return x * x + x + x + 1;
  }
  return 0;
}

export class Kit {
  constructor(
    sampleRate,
    {
      swing = 0, // how late the off-beat sixteenths are, as a fraction of a sixteenth
      seed = 1,
      lid = 18000, // the top of the frequency range: lower it for a dusty, old-record sound
      tone = 2.6, // opens (or closes) the filter of every synth voice
      bass = 0.5, // how much energy the bass should carry against the middle, in dB
      bright = -9, // and the top against the middle
      pump = 0, // how far the kick pushes the music down
      pumpRelease = 0.22,
      echoSteps = 3,
      echoFeedback = 0.36,
      room = 0.95, // length of the reverb, in seconds
    } = {}
  ) {
    this.sr = sampleRate;
    this.tone = tone;
    this.bass = bass;
    this.bright = bright;
    this.length = loopLength(sampleRate);
    this.total = this.length + Math.round(TAIL * sampleRate);
    this.swing = swing;
    this.seed = seed;
    this.rand = mulberry32(seed + 3);
    this.lid = lid;
    this.pump = pump;
    this.pumpRelease = pumpRelease;
    this.echoSteps = echoSteps;
    this.echoFeedback = echoFeedback;
    this.room = room;
    this.kicks = [];
    this.tracks = [];

    this.drums = this.track({ out: 'drums' });
    this.music = this.track();
    this.low = this.track();
    this.echoIn = { buf: new Float32Array(this.total) };
    this.roomIn = { buf: new Float32Array(this.total) };

    // noise, and the shared filters that colour it into hats, shakers, claps and snares
    const f = (type, freq, q, db) => coeffs(type, freq, q, sampleRate, db);
    this.hatBus = this.track({ out: 'drums', gain: 1.15, width: 0.3, filters: [f('highpass', 6500, 0.7), f('peaking', 8800, 1.1, 4), f('lowpass', 13000, 0.7)] });
    this.shakerBus = this.track({ out: 'drums', gain: 1.5, width: 0.4, filters: [f('bandpass', 6200, 1.3)] });
    this.clapBus = this.track({ out: 'drums', gain: 1.25, width: 0.4, room: 0.35, filters: [f('bandpass', 1250, 0.85)] });
    this.snareBus = this.track({ out: 'drums', gain: 1, width: 0.2, room: 0.14, filters: [f('highpass', 1300, 0.7), f('lowpass', 9000, 0.6)] });
    this.clickBus = this.track({ out: 'drums', filters: [f('highpass', 1900, 0.7), f('lowpass', 8000, 0.6)] });

    const noise = new Float32Array(sampleRate * 2);
    const nr = mulberry32(seed + 77);
    for (let i = 0; i < noise.length; i++) noise[i] = nr() * 2 - 1;
    this.noise = noise;
    this.scratch = new Float32Array(Math.round(sampleRate * 6));
  }

  track({ gain = 1, pan = 0, width = 0, echo = 0, room = 0, out = 'duck', filters = [] } = {}) {
    const t = { buf: new Float32Array(this.total), gain, pan, width, echo, room, out, filters };
    this.tracks.push(t);
    return t;
  }

  // ---- time ----------------------------------------------------------------------------------------
  // `step` counts sixteenths from the start of the loop (0 to 63). Off-beat sixteenths are delayed
  // by the swing amount.
  at(step) {
    const late = Math.floor(step) % 2 === 1 ? this.swing * STEP : 0;
    return step * STEP + late;
  }

  // Run a rhythm written as text: 16 characters per bar, "x" accent, "o" normal, "-" ghost.
  pattern(text, fn) {
    const p = text.replace(/\s/g, '');
    for (let i = 0; i < 64; i++) {
      const c = p[i % p.length];
      if (c !== '.') fn(this.at(i), VELOCITY[c] ?? 0.7, i);
    }
  }

  // A mixer channel with its own level, position, stereo width, filters and effect sends.
  channel({ gain = 1, pan = 0, width = 0, echo = 0, room = 0, dest = this.music, lowpass = 0, highpass = 0 } = {}) {
    const filters = [];
    if (highpass) filters.push(coeffs('highpass', highpass, 0.7, this.sr));
    if (lowpass) filters.push(coeffs('lowpass', lowpass, 0.7, this.sr));
    return this.track({ gain, pan, width, echo, room, out: dest === this.drums ? 'drums' : 'duck', filters });
  }

  // First sample and sample count of a sound that starts at `t` and lasts `seconds`.
  span(t, seconds) {
    const i0 = Math.max(0, Math.round(t * this.sr));
    const n = Math.max(0, Math.min(Math.round(seconds * this.sr), this.total - i0, this.scratch.length));
    return [i0, n];
  }

  // ---- drums ---------------------------------------------------------------------------------------
  burst(t, dest, { gain = 0.3, attack = 0.001, decay = 0.04 } = {}) {
    const [i0, n] = this.span(t, attack + decay);
    const buf = dest.buf;
    const noise = this.noise;
    const len = noise.length;
    let k = Math.floor(this.rand() * len);
    const na = Math.max(1, Math.round(attack * this.sr));
    const mul = (FLOOR / Math.max(gain, FLOOR)) ** (1 / Math.max(1, decay * this.sr));
    let env = gain;
    for (let i = 0; i < n; i++) {
      let e;
      if (i < na) e = (gain * i) / na;
      else {
        e = env;
        env *= mul;
      }
      buf[i0 + i] += noise[k] * e;
      if (++k === len) k = 0;
    }
  }

  kick(t, { gain = 0.95, from = 150, to = 47, sweep = 0.075, decay = 0.3, click = 0.3, drive = 0 } = {}) {
    const sr = this.sr;
    const [i0, n] = this.span(t, decay + 0.03);
    const buf = this.drums.buf;
    const na = Math.round(0.002 * sr);
    const mul = (FLOOR / gain) ** (1 / ((decay - 0.002) * sr));
    const ns = Math.round(sweep * sr);
    const fmul = (to / from) ** (1 / ns);
    const k = 1 + drive * 5;
    const norm = Math.tanh(k);
    let f = from;
    let phase = 0;
    let env = gain;
    for (let i = 0; i < n; i++) {
      let e;
      if (i < na) e = (gain * i) / na;
      else {
        e = env;
        env *= mul;
      }
      let s = Math.sin(phase) * e;
      if (drive) s = Math.tanh(s * k) / norm;
      buf[i0 + i] += s;
      phase += (TAU * f) / sr;
      if (i < ns) f *= fmul;
    }
    if (click) this.burst(t, this.clickBus, { gain: click * gain, decay: 0.012 });
    this.kicks.push(t);
  }

  // A sine or triangle "thump" with a falling pitch: snare bodies, rim shots, congas, toms.
  thump(t, dest, { gain, tone, from = tone, fall = 0.03, attack = 0.001, decay, triangle = false }) {
    const sr = this.sr;
    const [i0, n] = this.span(t, attack + decay);
    const buf = dest.buf;
    const na = Math.max(1, Math.round(attack * sr));
    const mul = (FLOOR / Math.max(gain, FLOOR)) ** (1 / Math.max(1, decay * sr));
    const ns = Math.max(1, Math.round(fall * sr));
    const fmul = (tone / from) ** (1 / ns);
    let f = from;
    let ph = triangle ? 0.25 : 0;
    let env = gain;
    for (let i = 0; i < n; i++) {
      let e;
      if (i < na) e = (gain * i) / na;
      else {
        e = env;
        env *= mul;
      }
      buf[i0 + i] += (triangle ? 4 * Math.abs(ph - 0.5) - 1 : Math.sin(TAU * ph)) * e;
      ph += f / sr;
      if (ph >= 1) ph -= 1;
      if (i < ns) f *= fmul;
    }
  }

  snare(t, { gain = 0.6, tone = 190, decay = 0.16, body = 0.55 } = {}) {
    this.thump(t, this.drums, { gain: gain * body, tone, from: tone * 1.7, fall: 0.035, decay: 0.1, triangle: true });
    this.burst(t, this.snareBus, { gain: gain * 0.9, decay });
  }

  // Three quick slaps and then the full hand: that is what makes noise sound like a clap.
  clap(t, { gain = 0.5, decay = 0.17 } = {}) {
    const sr = this.sr;
    const [i0, n] = this.span(t, 0.034 + decay);
    const buf = this.clapBus.buf;
    const noise = this.noise;
    const len = noise.length;
    let k = Math.floor(this.rand() * len);
    const tailMul = (FLOOR / (gain * 0.85)) ** (1 / (decay * sr));
    let tail = gain * 0.85;
    for (let i = 0; i < n; i++) {
      const s = i / sr;
      let e;
      if (s < 0.033) {
        const local = s % 0.011;
        e = local < 0.001 ? gain * (0.12 + 0.88 * (local / 0.001)) : gain * 0.12 ** Math.min(1, (local - 0.001) / 0.008);
        if (s < 0.001) e = gain * (s / 0.001);
      } else if (s < 0.034) e = gain * (0.12 + 0.73 * ((s - 0.033) / 0.001));
      else {
        e = tail;
        tail *= tailMul;
      }
      buf[i0 + i] += noise[k] * e;
      if (++k === len) k = 0;
    }
  }

  hat(t, { gain = 0.2, decay = 0.035 } = {}) {
    this.burst(t, this.hatBus, { gain, decay, attack: 0.0006 });
  }

  shaker(t, { gain = 0.1, decay = 0.05 } = {}) {
    this.burst(t, this.shakerBus, { gain, decay, attack: 0.009 });
  }

  knock(t, { gain = 0.3, tone = 1650, decay = 0.03, drop = 1, click = 0.25, dest = this.drums } = {}) {
    this.thump(t, dest, { gain, tone, from: tone * drop, fall: Math.min(0.04, decay * 0.5), decay });
    if (click) this.burst(t, this.clickBus, { gain: gain * click, decay: 0.008 });
  }

  // ---- pitched instruments -------------------------------------------------------------------------
  // One note or a chord through a low-pass filter that can open at the start of the note.
  // `midi` may be an array.
  note(t, midi, steps, o = {}) {
    const {
      type = 'sawtooth',
      gain = 0.2,
      attack = 0.004,
      decay = 0.18,
      sustain = 0.6,
      release = 0.07,
      cutoff = 1400,
      sweep = 0, // how far above `cutoff` the filter starts
      sweepTime = 0.14,
      q = 1, // resonance
      detune = 0, // adds a second oscillator this many cents away
      octave = 0, // level of an extra oscillator one octave up
      sub = 0, // level of a sine one octave down
      vibrato = 0,
      drive = 0,
      dest = this.music,
    } = o;
    const sr = this.sr;
    const notes = Array.isArray(midi) ? midi : [midi];
    const dur = Math.max(steps * STEP, attack + 0.01);
    const [i0, n] = this.span(t, dur + release);
    if (!n) return;
    const s = this.scratch;
    s.fill(0, 0, n);

    // oscillators
    const wave = WAVES[type] ?? 1;
    const slow = attack >= 0.05;
    const voices = [];
    for (const m of notes) {
      const f = hz(m);
      if (detune) {
        voices.push([f * 2 ** (-detune / 2400), wave, 1]);
        voices.push([f * 2 ** (detune / 2400), wave, 0.85]);
      } else voices.push([f, wave, 1]);
      if (octave) voices.push([f * 2, wave, octave]);
      if (sub) voices.push([f / 2, 0, sub]);
    }
    const vibStep = (TAU * 5.4) / sr;
    for (const [f, w, level] of voices) {
      const dt0 = f / sr;
      if (dt0 >= 0.45) continue;
      // slow pads start each oscillator somewhere different, so the chord does not open with a thud
      let ph = slow ? this.rand() : w === 1 ? 0.5 : w === 3 ? 0.25 : 0;
      for (let i = 0; i < n; i++) {
        const dt = vibrato ? dt0 * (1 + vibrato * Math.sin(vibStep * i)) : dt0;
        let v;
        if (w === 0) v = Math.sin(TAU * ph);
        else if (w === 1) v = 2 * ph - 1 - blep(ph, dt);
        else if (w === 2) {
          const half = ph + 0.5;
          v = (ph < 0.5 ? 1 : -1) + blep(ph, dt) - blep(half >= 1 ? half - 1 : half, dt);
        } else v = 4 * Math.abs(ph - 0.5) - 1;
        s[i] += v * level;
        ph += dt;
        if (ph >= 1) ph -= 1;
      }
    }

    // filter, drive and loudness envelope
    const rest = cutoff * this.tone;
    const top = rest + sweep * this.tone;
    const ns = sweep ? Math.max(1, Math.ceil((sweepTime * sr) / 32)) * 32 : 0; // the filter is re-tuned every 32 samples
    const ratio = rest / top;
    let c = coeffs('lowpass', top, q, sr);
    let z1 = 0;
    let z2 = 0;
    const k = 1 + drive * 5;
    const norm = Math.tanh(k);

    const peak = gain / Math.sqrt(notes.length);
    const hold = Math.max(peak * sustain, FLOOR);
    const nA = Math.max(1, Math.round(attack * sr));
    const nD = Math.max(nA + 1, Math.round(Math.min(attack + decay, dur) * sr));
    const nH = Math.max(nD, Math.round(dur * sr));
    const mulD = (hold / peak) ** (1 / (nD - nA));
    const mulR = (FLOOR / hold) ** (1 / Math.max(1, n - nH));
    let env = peak;
    const buf = dest.buf;
    for (let i = 0; i < n; i++) {
      if (ns && i <= ns && (i & 31) === 0 && i) c = coeffs('lowpass', i >= ns ? rest : top * ratio ** (i / ns), q, sr);
      const x = s[i] + TINY;
      let y = c[0] * x + z1;
      z1 = c[1] * x - c[3] * y + z2;
      z2 = c[2] * x - c[4] * y;
      if (drive) y = Math.tanh(y * k) / norm;
      let e;
      if (i < nA) e = FLOOR + ((peak - FLOOR) * i) / nA;
      else if (i < nD) {
        e = env;
        env *= mulD;
      } else if (i < nH) {
        e = hold;
        env = hold;
      } else {
        e = env;
        env *= mulR;
      }
      buf[i0 + i] += y * e;
    }
  }

  // electric piano: a soft fundamental, a little second harmonic, and a bright "tine" that dies fast
  keys(t, midi, steps, { gain = 0.2, dest = this.music, bright = 1 } = {}) {
    const sr = this.sr;
    const notes = Array.isArray(midi) ? midi : [midi];
    const dur = steps * STEP;
    const [i0, n] = this.span(t, dur + 0.3);
    if (!n) return;
    const s = this.scratch;
    s.fill(0, 0, n);
    for (const m of notes) {
      const f = hz(m);
      const partials = [
        [1, 1, 0],
        [2, 0.2, 0],
        [3, 0.09 * bright, 0.6],
        [4, 0.16 * bright, 0.22],
        [7.02, 0.1 * bright, 0.07],
      ];
      for (const [ratio, level, life] of partials) {
        const step = (TAU * f * ratio) / sr;
        if (step > 2.8) continue;
        const mul = life ? (FLOOR / level) ** (1 / (life * sr)) : 1;
        let e = level;
        for (let i = 0; i < n; i++) {
          s[i] += Math.sin(step * i) * e;
          e *= mul;
          if (e < FLOOR) break;
        }
      }
    }
    const peak = gain / Math.sqrt(notes.length);
    const hold = peak * 0.45;
    const nA = Math.max(1, Math.round(0.006 * sr));
    const nD = Math.max(nA + 1, Math.round(Math.min(0.5, dur) * sr));
    const nH = Math.max(nD, Math.round(dur * sr));
    const mulD = (hold / peak) ** (1 / (nD - nA));
    const mulR = (FLOOR / hold) ** (1 / Math.max(1, n - nH));
    let env = peak;
    const buf = dest.buf;
    for (let i = 0; i < n; i++) {
      let e;
      if (i < nA) e = (peak * i) / nA;
      else if (i < nD) {
        e = env;
        env *= mulD;
      } else if (i < nH) {
        e = hold;
        env = hold;
      } else {
        e = env;
        env *= mulR;
      }
      buf[i0 + i] += s[i] * e;
    }
  }

  // bells, vibraphone and marimba bars: a few partials, each ringing for its own time
  struck(t, midi, { gain = 0.2, ring = 0.5, partials = [[1, 1, 1], [2.76, 0.4, 0.5], [5.4, 0.2, 0.25]], dest = this.music } = {}) {
    const f = hz(midi);
    for (const [ratio, level, life] of partials) {
      if (f * ratio > 15000) continue;
      this.thump(t, dest, { gain: gain * level, tone: f * ratio, attack: 0.002, decay: ring * life });
    }
  }

  // the long, sliding bass drum of trap records, and the "log drum" of amapiano
  boom(t, midi, steps, { gain = 0.7, drive = 0.5, slideFrom = 0, slideTime = 0.05, decayShape = 1, dest = this.low, tone = 0 } = {}) {
    const sr = this.sr;
    const dur = steps * STEP;
    const [i0, n] = this.span(t, dur + 0.05);
    if (!n) return;
    const freq = hz(midi);
    const f0 = slideFrom ? hz(slideFrom) : freq * 1.9;
    const ns = Math.max(1, Math.round((slideFrom ? slideTime : 0.028) * sr));
    const fmul = (freq / f0) ** (1 / ns);
    const k = 1 + drive * 5;
    const norm = Math.tanh(k);
    const mid = Math.max(gain * 0.5 * decayShape, FLOOR);
    const nA = Math.max(1, Math.round(0.004 * sr));
    const nM = Math.max(nA + 1, Math.round(dur * 0.6 * sr));
    const mul1 = (mid / gain) ** (1 / (nM - nA));
    const mul2 = (FLOOR / mid) ** (1 / Math.max(1, n - nM));
    let env = gain;
    let f = f0;
    let phase = 0;
    const buf = dest.buf;
    for (let i = 0; i < n; i++) {
      let e;
      if (i < nA) e = (gain * i) / nA;
      else {
        e = env;
        env *= i < nM ? mul1 : mul2;
      }
      buf[i0 + i] += (Math.tanh(Math.sin(phase) * k) / norm) * e;
      phase += (TAU * f) / sr;
      if (i < ns) f *= fmul;
    }
    // a higher partial, so the note still reads on small speakers
    if (tone) this.thump(t, dest, { gain: gain * tone, tone: freq * 2, attack: 0.003, decay: Math.min(dur, 0.3), triangle: true });
  }

  // vinyl crackle, exactly one loop long
  crackle({ gain = 0.2, clicks = 150, hiss = 0.012 } = {}) {
    const track = this.track({ out: 'master', gain, filters: [coeffs('bandpass', 2600, 0.5, this.sr)] });
    const d = track.buf;
    const len = this.length;
    const rand = mulberry32(this.seed + 900);
    for (let i = 0; i < len; i++) d[i] = (rand() * 2 - 1) * hiss;
    for (let c = 0; c < clicks; c++) {
      const at = Math.floor(rand() * (len - 40));
      const a = (0.08 + rand() * 0.5) * (rand() > 0.5 ? 1 : -1);
      const w = 2 + Math.floor(rand() * 5);
      for (let i = 0; i < w * 4; i++) d[at + i] += a * Math.exp(-i / w);
    }
  }

  // ---- effects -------------------------------------------------------------------------------------
  // Echo that bounces from one side to the other.
  echo(input, L, R) {
    const sr = this.sr;
    const D = Math.max(1, Math.round(this.echoSteps * STEP * sr));
    const fb = this.echoFeedback;
    const lineL = new Float32Array(D);
    const lineR = new Float32Array(D);
    const c = coeffs('bandpass', 1500, 0.45, sr);
    let l1 = 0;
    let l2 = 0;
    let r1 = 0;
    let r2 = 0;
    let idx = 0;
    for (let i = 0; i < input.length; i++) {
      const xl = lineL[idx] + TINY;
      const el = c[0] * xl + l1;
      l1 = c[1] * xl - c[3] * el + l2;
      l2 = c[2] * xl - c[4] * el;
      const xr = lineR[idx] + TINY;
      const er = c[0] * xr + r1;
      r1 = c[1] * xr - c[3] * er + r2;
      r2 = c[2] * xr - c[4] * er;
      lineL[idx] = input[i] + fb * er;
      lineR[idx] = fb * el;
      if (++idx === D) idx = 0;
      L[i] += 0.55 * (el + 0.3 * er);
      R[i] += 0.55 * (er + 0.3 * el);
    }
  }

  // A compact room reverb (the classic eight combs and four all-pass filters per side).
  // `out` is added to, scaled by `level`.
  reverbChannel(input, out, side, level) {
    const sr = this.sr;
    const scale = sr / 44100;
    const damp = 0.28;
    const wet = new Float32Array(input.length);
    for (const len of [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617]) {
      const D = Math.round((len + side * 23) * scale);
      const g = 10 ** ((-3 * D) / (this.room * sr));
      const line = new Float32Array(D);
      let store = 0;
      let idx = 0;
      for (let i = 0; i < input.length; i++) {
        const y = line[idx];
        store = y * (1 - damp) + store * damp + TINY;
        line[idx] = input[i] + store * g;
        wet[i] += y;
        if (++idx === D) idx = 0;
      }
    }
    for (const len of [556, 441, 341, 225]) {
      const D = Math.round((len + side * 23) * scale);
      const line = new Float32Array(D);
      let idx = 0;
      for (let i = 0; i < wet.length; i++) {
        const b = line[idx];
        const x = wet[i];
        line[idx] = x + b * 0.5;
        wet[i] = b - x;
        if (++idx === D) idx = 0;
      }
    }
    if (out) for (let i = 0; i < wet.length; i++) out[i] += wet[i] * level;
    return wet;
  }

  reverb(input, L, R) {
    // measure the reverb once, so its return is as loud as what was sent whatever its length
    const probe = new Float32Array(Math.round(this.room * 1.6 * this.sr));
    probe[0] = 1;
    const response = this.reverbChannel(probe, null, 0, 0);
    let energy = 0;
    for (let i = 0; i < response.length; i++) energy += response[i] * response[i];
    const level = 0.6 / Math.sqrt(energy || 1);
    this.reverbChannel(input, L, 0, level);
    this.reverbChannel(input, R, 1, level);
  }

  // ---- mixdown -------------------------------------------------------------------------------------
  finish() {
    const { total, length: N, sr } = this;
    const dL = new Float32Array(total); // drums
    const dR = new Float32Array(total);
    const mL = new Float32Array(total); // everything the kick pushes down
    const mR = new Float32Array(total);
    const xL = new Float32Array(N); // added after the tone controls (crackle)
    const xR = new Float32Array(N);
    const echoIn = this.echoIn.buf;
    const roomIn = this.roomIn.buf;
    let anyEcho = false;

    this.tracks.forEach((tr, index) => {
      const buf = tr.buf;
      for (const c of tr.filters) filterInPlace(buf, c);
      const angle = ((tr.pan + 1) * Math.PI) / 4;
      const gl = tr.gain * Math.SQRT2 * Math.cos(angle);
      const gr = tr.gain * Math.SQRT2 * Math.sin(angle);
      const e = tr.echo * tr.gain;
      const r = tr.room * tr.gain;
      if (e) anyEcho = true;
      if (tr.out === 'master') {
        for (let i = 0; i < N; i++) {
          xL[i] += buf[i] * gl;
          xR[i] += buf[i] * gr;
        }
        return;
      }
      const L = tr.out === 'drums' ? dL : mL;
      const R = tr.out === 'drums' ? dR : mR;
      for (let i = 0; i < total; i++) {
        const s = buf[i];
        if (s === 0) continue;
        L[i] += s * gl;
        R[i] += s * gr;
        if (e) echoIn[i] += s * e;
        if (r) roomIn[i] += s * r;
      }
      if (tr.width) {
        // Stereo width: a slightly late, thinned copy is added on one side and taken away on the
        // other. It spreads the sound out on headphones and cancels itself completely in mono.
        const late = Math.round((0.011 + 0.004 * (index % 3)) * sr);
        const c = coeffs('highpass', 350, Math.SQRT1_2, sr);
        const w = tr.width * tr.gain;
        let z1 = 0;
        let z2 = 0;
        for (let i = late; i < total; i++) {
          const x = buf[i - late] + TINY;
          const y = c[0] * x + z1;
          z1 = c[1] * x - c[3] * y + z2;
          z2 = c[2] * x - c[4] * y;
          L[i] += y * w;
          R[i] -= y * w;
        }
      }
    });
    if (anyEcho) this.echo(echoIn, mL, mR);
    this.reverb(roomIn, mL, mR);

    // fold whatever is still ringing after the last bar back onto the first
    const tail = total - N;
    const fade = Math.round(0.08 * sr);
    for (const b of [dL, dR, mL, mR]) {
      for (let i = 0; i < tail; i++) {
        const left = tail - i;
        b[i] += b[N + i] * (left < fade ? left / fade : 1);
      }
    }

    // the kick pushes the music down for a moment (the "pump" of dance records)
    const duck = new Float32Array(N).fill(1);
    if (this.pump) {
      const mask = new Uint8Array(N);
      for (const t of this.kicks) {
        const from = Math.round((t - 0.004) * sr);
        const to = Math.round((t + 0.035) * sr);
        for (let i = from; i < to; i++) mask[((i % N) + N) % N] = 1;
      }
      const down = 1 - Math.exp(-1 / (0.004 * sr));
      const up = 1 - Math.exp(-1 / ((this.pumpRelease / 3) * sr));
      const floor = 1 - this.pump;
      let v = 1;
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < N; i++) {
          v += mask[i] ? (floor - v) * down : (1 - v) * up;
          duck[i] = v;
        }
      }
    }

    // the mix as it stands, before mastering
    const outL = new Float32Array(N);
    const outR = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      outL[i] = dL[i] + mL[i] * duck[i];
      outR[i] = dR[i] + mR[i] * duck[i];
    }
    const shape = (c) => {
      filterLoop(outL, c);
      filterLoop(outR, c);
    };
    shape(coeffs('highpass', 28, Math.SQRT1_2, sr)); // nothing useful lives down there
    shape(coeffs('lowpass', this.lid, 0.5, sr)); // the top of the range: low for the dusty sound of an old record

    // Tone controls, set by measuring rather than by ear: the bass and the top are turned up or
    // down until they carry the share of the energy that finished records usually have. Every
    // record comes out equally full and equally bright, which also helps two of them blend.
    let lowDb = 0;
    let highDb = 0;
    for (let round = 0; round < 2; round++) {
      const [low, mid, high] = bandEnergies(outL, outR, sr);
      const lowStep = Math.min(5, Math.max(-9, lowDb + this.bass - 10 * Math.log10(low / mid))) - lowDb;
      const highStep = Math.min(4.5, Math.max(-5, highDb + this.bright - 10 * Math.log10(high / mid))) - highDb;
      if (Math.abs(lowStep) > 0.25) {
        shape(coeffs('lowshelf', 190, 1, sr, lowStep));
        lowDb += lowStep;
      }
      if (Math.abs(highStep) > 0.25) {
        shape(coeffs('highshelf', 2100, 1, sr, highStep));
        highDb += highStep;
      }
    }

    // every record meets the compressor at the same level, so they all get the same treatment
    scaleTo(outL, outR, 0.125);
    for (let i = 0; i < N; i++) {
      outL[i] += xL[i];
      outR[i] += xR[i];
    }

    // glue compressor (it looks 5 ms ahead) and a soft clip that rounds the loudest drum hits
    const inL = outL.slice();
    const inR = outR.slice();
    const ahead = Math.round(0.005 * sr);
    const attack = Math.exp(-8 / (0.008 * sr)); // the detector runs once every 8 samples
    const releaseK = Math.exp(-8 / (0.16 * sr));
    const threshold = -12;
    const knee = 8;
    const slope = 1 / 2 - 1;
    const makeup = 3;
    const drive = 1.2;
    const norm = Math.tanh(drive);
    let reduction = 0;
    let deepest = 0;
    let g = 1;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < N; i++) {
        if ((i & 7) === 0) {
          let peak = 0;
          for (let j = 0; j < 8; j++) {
            const at = (i + ahead + j) % N;
            const a = Math.abs(inL[at]);
            const b = Math.abs(inR[at]);
            if (a > peak) peak = a;
            if (b > peak) peak = b;
          }
          const over = (peak > 1e-6 ? 20 * Math.log10(peak) : -120) - threshold;
          let want = 0;
          if (over > knee / 2) want = slope * over;
          else if (over > -knee / 2) want = (slope * (over + knee / 2) ** 2) / (2 * knee);
          reduction = want < reduction ? attack * reduction + (1 - attack) * want : releaseK * reduction + (1 - releaseK) * want;
          if (reduction < deepest) deepest = reduction;
          g = 10 ** ((reduction + makeup) / 20);
        }
        if (pass) {
          outL[i] = Math.tanh(inL[i] * g * drive) / norm;
          outR[i] = Math.tanh(inR[i] * g * drive) / norm;
        }
      }
    }
    return normalize(outL, outR, sr, { lowDb, highDb, squeeze: deepest });
  }
}

// Even out the loudness between records, catch the peaks, and trace the waveform.
function normalize(left, right, sr, notes) {
  const length = left.length;
  scaleTo(left, right, 0.2);

  // Limiter: it looks a few milliseconds ahead and turns the level down just before a peak that
  // would otherwise go over the top, then lets it come back up.
  const ceiling = 0.93;
  const ahead = Math.round(0.004 * sr);
  const gain = new Float32Array(length).fill(1);
  let over = 0;
  for (let i = 0; i < length; i++) {
    const p = Math.max(Math.abs(left[i]), Math.abs(right[i]));
    if (p <= ceiling) continue;
    over++;
    const need = ceiling / p;
    for (let j = 0; j <= ahead; j++) {
      const at = (i - j + length) % length;
      if (need < gain[at]) gain[at] = need;
    }
  }
  if (over) {
    const release = 1 - Math.exp(-1 / (0.06 * sr));
    const held = new Float32Array(length);
    let g = 1;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < length; i++) {
        g = gain[i] < g ? gain[i] : g + (gain[i] - g) * release;
        held[i] = g;
      }
    }
    // averaging over the look-ahead window turns each sudden drop into a short ramp
    let sum = 0;
    for (let i = length - ahead; i < length; i++) sum += held[i];
    for (let i = 0; i < length; i++) {
      sum += held[i] - held[(i - ahead + length) % length];
      const k = sum / ahead;
      left[i] *= k;
      right[i] *= k;
    }
  }

  // outline of the waveform, for the booth's meters when there is no sound to measure
  const bins = 512;
  const peaks = new Float32Array(bins);
  const per = length / bins;
  for (let b = 0; b < bins; b++) {
    let m = 0;
    const from = Math.floor(b * per);
    const to = Math.floor((b + 1) * per);
    for (let i = from; i < to; i += 8) {
      const a = Math.abs(left[i] + right[i]) * 0.5;
      if (a > m) m = a;
    }
    peaks[b] = m;
  }
  return { left, right, peaks, length, notes: { ...notes, limited: over / length } };
}

export function renderStyle(name, sampleRate) {
  const write = STYLES[name] || STYLES.house;
  const kit = new Kit(sampleRate, { seed: hashString(name), ...write.kit });
  write.play(kit);
  return kit.finish();
}
