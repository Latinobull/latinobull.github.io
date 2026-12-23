import workletSource from './deckProcessor.worklet.js?raw';
import { audio } from './engine.js';
import { getLoop, loopLength, BPM, LOOP_BEATS, LOOP_SECONDS } from './loopComposer.js';
import { projects } from '../content/projects.js';
import { show } from '../scene/show.js';
import { getState } from '../state/store.js';
import { clamp, damp, lerp, smoothstep } from '../utils/math.js';

// The DJ booth's engine: two turntables and a mixer.
//
// The sound is made on the audio thread (deckProcessor.worklet.js). This file is the booth's
// brain on the main thread: which record is on which deck, the mixer settings, the automatic
// mixing when the visitor asks for another project, and the beat that drives the light show.
//
// It also keeps its own small model of both platters, so the records spin and the lights pulse
// even when there is no sound at all (muted, or the browser has not allowed audio yet).

// Platter behaviour. Keep in step with deckProcessor.worklet.js.
const SPIN_UP = 0.07;
const BRAKE = 0.12;
const GRAB = 0.004;
const FOLLOW = 0.026;
const MAX_RATE = 8;

export const RPS = 100 / 3 / 60; // 33 1/3 revolutions per minute
export const PITCH_RANGE = 0.08; // the pitch fader covers plus or minus 8 percent
const MIX_SECONDS = (60 / BPM) * 4; // an automatic mix takes one bar
const BOOTH_LEVEL = 0.6;

const wrap01 = (v) => v - Math.floor(v);
const faderGain = (v) => Math.pow(clamp(v, 0, 1), 1.6);
const eqDb = (v) => (v >= 0.5 ? (v - 0.5) * 12 : (v - 0.5) * 52); // +6 dB at the top, -26 dB at the bottom

function hueOf(hex) {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d < 1e-6) return 0;
  let h;
  if (max === r) h = ((g - b) / d + 6) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return h / 6;
}

const makeDeck = (index) => ({
  index,
  project: -1, // the record on the platter
  loaded: -1, // the record the audio thread is holding
  ready: false,
  motor: false,
  cued: false, // stopped by the booth itself, so the booth may start it again
  held: false, // a hand is on the record
  pitch: 0, // pitch fader, -1..1
  speed: 1,
  volume: 0.8, // channel fader, 0..1
  eq: { high: 0.5, mid: 0.5, low: 0.5 }, // knobs, 0..1 with 0.5 flat
  filter: 0.5, // 0 = low-pass closed, 0.5 = off, 1 = high-pass closed
  pos: 0, // place in the loop, 0..1
  ghost: 0, // where it would be if nobody had touched the record
  turns: 0, // seconds of groove that have passed the needle: this is what the platter shows
  hand: 0,
  rate: 0,
  angle: 0, // platter rotation in radians, clockwise
  vu: 0,
  peaks: null,
  token: 0,
  report: null,
  following: false,
  offset: 0,
  buffer: null,
  source: null,
});

class Booth {
  constructor() {
    this.decks = [makeDeck(0), makeDeck(1)];
    this.crossfade = 0; // 0 = left deck only, 1 = right deck only
    this.live = 0; // the deck the liner notes follow
    this.want = 0; // the record the visitor asked for
    this.mix = null; // an automatic fade in progress
    this.busy = false;
    this.started = false;
    this.present = false; // the visitor is standing at the booth
    this.resume = null;
    this.level = 0;
    this.graph = null;
    this.node = null;
    this.building = false;
    this.sampleRate = 48000;
    this.length = loopLength(48000);
    this.lastReport = -1e9;
    this.lastBeat = -1;
    this.beatPhase = 0;
    this.scope = new Float32Array(512);
    audio.onReady((ctx) => this.build(ctx));
  }

  // ---- the audio graph ---------------------------------------------------------------------------

  async build(ctx) {
    if (this.graph || this.building) return;
    this.building = true;
    this.sampleRate = ctx.sampleRate;
    this.length = loopLength(ctx.sampleRate);

    const sum = ctx.createGain();
    const master = ctx.createAnalyser();
    master.fftSize = 512;
    const level = ctx.createGain();
    level.gain.value = 0;
    sum.connect(master);
    sum.connect(level);
    level.connect(audio.deckBus);

    const filter = (type, freq, q = 0.7) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      return f;
    };
    const strips = [0, 1].map(() => {
      const trim = ctx.createGain();
      const low = filter('lowshelf', 180);
      const mid = filter('peaking', 1000, 0.7);
      const high = filter('highshelf', 4200);
      const hp = filter('highpass', 20);
      const lp = filter('lowpass', 20000);
      const fader = ctx.createGain();
      const meter = ctx.createAnalyser();
      meter.fftSize = 256;
      const cross = ctx.createGain();
      trim.connect(low).connect(mid).connect(high).connect(hp).connect(lp).connect(fader);
      fader.connect(meter);
      fader.connect(cross).connect(sum);
      return { trim, low, mid, high, hp, lp, fader, meter, cross };
    });

    let node = null;
    if (ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
      try {
        const url = URL.createObjectURL(new Blob([workletSource], { type: 'application/javascript' }));
        await ctx.audioWorklet.addModule(url);
        URL.revokeObjectURL(url);
        node = new AudioWorkletNode(ctx, 'deck-processor', { numberOfInputs: 0, numberOfOutputs: 2, outputChannelCount: [2, 2] });
        node.port.onmessage = (e) => this.onReport(e.data);
        node.connect(strips[0].trim, 0);
        node.connect(strips[1].trim, 1);
      } catch (err) {
        console.warn('The turntable engine could not start; falling back to plain playback.', err);
        node = null;
      }
    }

    this.node = node;
    this.graph = { sum, master, level, strips };
    this.building = false;
    this.decks.forEach((d, i) => this.applyStrip(i));
    this.applyCrossfade();
    // records that are already on the platters go to the audio thread
    this.decks.forEach((d, i) => {
      if (d.project >= 0) this.load(i, d.project, true);
    });
    // press the first two records ahead of time, once the entrance has settled
    setTimeout(() => this.warm(this.want, this.want + 1), 2600);
  }

  post(message) {
    if (this.node) this.node.port.postMessage(message);
  }

  onReport(r) {
    this.lastReport = performance.now();
    const a = this.decks[0];
    const b = this.decks[1];
    a.report = { time: r[0], pos: r[1], turns: r[2], rate: r[3] };
    b.report = { time: r[0], pos: r[4], turns: r[5], rate: r[6] };
  }

  warm(...indexes) {
    if (!this.graph) return;
    indexes.forEach((i) => {
      const p = projects[((i % projects.length) + projects.length) % projects.length];
      getLoop(p.track, this.sampleRate).catch(() => {});
    });
  }

  applyStrip(i) {
    if (!this.graph) return;
    const d = this.decks[i];
    const s = this.graph.strips[i];
    const t = audio.ctx.currentTime;
    s.fader.gain.setTargetAtTime(faderGain(d.volume), t, 0.012);
    s.low.gain.setTargetAtTime(eqDb(d.eq.low), t, 0.015);
    s.mid.gain.setTargetAtTime(eqDb(d.eq.mid), t, 0.015);
    s.high.gain.setTargetAtTime(eqDb(d.eq.high), t, 0.015);
    // one knob, two filters: left of centre closes a low-pass, right of centre opens a high-pass
    const f = d.filter;
    const lowAmount = clamp((0.47 - f) / 0.47, 0, 1);
    const highAmount = clamp((f - 0.53) / 0.47, 0, 1);
    s.lp.frequency.setTargetAtTime(20000 * Math.pow(180 / 20000, lowAmount), t, 0.02);
    s.lp.Q.setTargetAtTime(0.7 + 2.6 * Math.min(1, lowAmount * 3), t, 0.02);
    s.hp.frequency.setTargetAtTime(20 * Math.pow(4000 / 20, highAmount), t, 0.02);
    s.hp.Q.setTargetAtTime(0.7 + 2.6 * Math.min(1, highAmount * 3), t, 0.02);
  }

  applyCrossfade() {
    if (!this.graph) return;
    const t = audio.ctx.currentTime;
    const x = this.crossfade;
    this.graph.strips[0].cross.gain.setTargetAtTime(Math.cos((x * Math.PI) / 2), t, 0.01);
    this.graph.strips[1].cross.gain.setTargetAtTime(Math.sin((x * Math.PI) / 2), t, 0.01);
  }

  // ---- records ------------------------------------------------------------------------------------

  async load(i, project, force = false) {
    const d = this.decks[i];
    if (!force && d.project === project && (d.loaded === project || !this.graph)) return true;
    const token = ++d.token;
    d.project = project;
    d.ready = !this.graph;
    this.publish();
    if (!this.graph) return true;

    let loop;
    try {
      loop = await getLoop(projects[project].track, this.sampleRate);
    } catch (err) {
      console.warn('This record could not be pressed.', err);
      return false;
    }
    if (token !== d.token) return false; // another record was put on in the meantime
    d.peaks = loop.peaks;
    if (this.node) {
      const left = loop.left.slice();
      const right = loop.right.slice();
      this.node.port.postMessage({ type: 'load', deck: i, left, right, at: d.pos }, [left.buffer, right.buffer]);
      this.post({ type: 'pitch', deck: i, value: d.speed });
      this.post({ type: 'motor', deck: i, on: d.motor });
    } else {
      const buffer = audio.ctx.createBuffer(2, loop.length, this.sampleRate);
      buffer.copyToChannel(loop.left, 0);
      buffer.copyToChannel(loop.right, 1);
      this.stopSource(d);
      d.buffer = buffer;
      this.simple(d);
    }
    d.loaded = project;
    d.ready = true;
    this.publish();
    return true;
  }

  publish() {
    const st = getState();
    this.decks.forEach((d, i) => {
      const cur = st.decks[i];
      if (cur.project !== d.project || cur.playing !== d.motor || cur.ready !== d.ready) {
        st.patchDeck(i, { project: d.project, playing: d.motor, ready: d.ready });
      }
    });
    st.setActiveDeck(this.live);
  }

  // Browsers without AudioWorklet get a plain looping player: everything works except that you
  // cannot hear the scratching.
  simple(d) {
    if (!this.graph || this.node) return;
    const should = d.motor && !d.held && d.buffer;
    if (should && !d.source) {
      const src = audio.ctx.createBufferSource();
      src.buffer = d.buffer;
      src.loop = true;
      src.playbackRate.value = d.speed;
      src.connect(this.graph.strips[d.index].trim);
      src.start(0, d.pos * d.buffer.duration);
      d.source = src;
    } else if (!should && d.source) this.stopSource(d);
    else if (d.source) d.source.playbackRate.value = d.speed;
  }

  stopSource(d) {
    if (!d.source) return;
    try {
      d.source.stop();
    } catch {
      /* already stopped */
    }
    d.source.disconnect();
    d.source = null;
  }

  // ---- transport ------------------------------------------------------------------------------------

  play(i, on, auto = false) {
    const d = this.decks[i];
    const o = this.decks[1 - i];
    if (on === d.motor) {
      if (!on) d.cued = auto;
      return;
    }
    if (on && o.motor && o.project >= 0) {
      // fall into step with the record that is already playing
      this.startSynced(i, 'spin', false);
      return;
    }
    d.motor = on;
    d.cued = auto && !on;
    this.post({ type: 'motor', deck: i, on });
    this.simple(d);
    this.publish();
  }

  toggle(i) {
    this.play(i, !this.decks[i].motor);
  }

  startSynced(i, run = 'instant', matchPitch = true) {
    const d = this.decks[i];
    const o = this.decks[1 - i];
    if (matchPitch) {
      d.pitch = o.pitch;
      d.speed = o.speed;
    }
    d.motor = true;
    d.cued = false;
    const ref = o.held ? o.ghost : o.pos;
    if (run === 'instant') {
      d.pos = ref;
      d.rate = d.speed;
    } else d.pos = wrap01(ref + ((d.speed - d.rate) * SPIN_UP) / LOOP_SECONDS);
    d.ghost = d.pos;
    this.post({ type: 'sync', deck: i, run, pitch: d.speed });
    if (d.source) this.stopSource(d);
    this.simple(d);
    this.publish();
  }

  setPitch(i, v) {
    const d = this.decks[i];
    d.pitch = clamp(v, -1, 1);
    d.speed = 1 + d.pitch * PITCH_RANGE;
    this.post({ type: 'pitch', deck: i, value: d.speed });
    this.simple(d);
  }

  setVolume(i, v) {
    this.decks[i].volume = clamp(v, 0, 1);
    this.applyStrip(i);
  }

  setEq(i, band, v) {
    this.decks[i].eq[band] = clamp(v, 0, 1);
    this.applyStrip(i);
  }

  setFilter(i, v) {
    this.decks[i].filter = clamp(v, 0, 1);
    this.applyStrip(i);
  }

  // ---- hands on the record ------------------------------------------------------------------------

  scratchStart(i) {
    const d = this.decks[i];
    if (d.held) return;
    d.held = true;
    d.hand = d.turns;
    d.ghost = d.pos;
    this.post({ type: 'hold', deck: i, on: true });
    this.simple(d);
  }

  // `radians` is how far the hand has turned the record since the last call, clockwise positive.
  scratchMove(i, radians) {
    const d = this.decks[i];
    if (!d.held) return;
    const seconds = radians / (Math.PI * 2) / RPS;
    d.hand += seconds;
    this.post({ type: 'hand', deck: i, delta: seconds * this.sampleRate });
  }

  scratchEnd(i) {
    const d = this.decks[i];
    if (!d.held) return;
    d.held = false;
    // slip mode: the record lands where it would have been
    if (d.motor && !d.following) d.pos = wrap01(d.ghost + ((d.speed - d.rate) * SPIN_UP) / LOOP_SECONDS);
    this.post({ type: 'hold', deck: i, on: false });
    this.simple(d);
  }

  // ---- crossfader and mixing --------------------------------------------------------------------

  setCrossfade(x, manual = false) {
    const prev = this.crossfade;
    const next = clamp(x, 0, 1);
    if (manual && this.mix) this.endMix(false);
    this.crossfade = next;
    this.applyCrossfade();
    if (manual && next !== prev) {
      // sliding toward a record the booth has cued up starts it, in time with the one playing
      const toward = next > prev ? 1 : 0;
      const d = this.decks[toward];
      const o = this.decks[1 - toward];
      if (d.cued && !d.motor && d.project >= 0 && o.motor) this.startSynced(toward, 'instant', true);
    }
    this.followLive();
  }

  followLive() {
    const was = this.live;
    if (this.crossfade > 0.56) this.live = 1;
    else if (this.crossfade < 0.44) this.live = 0;
    if (this.live === was) return;
    const st = getState();
    st.setActiveDeck(this.live);
    if (!this.mix && !this.busy) {
      // the visitor moved the crossfader: the liner notes follow what can be heard
      const p = this.decks[this.live].project;
      if (p >= 0) {
        this.want = p;
        st.setDjProject(p);
      }
    }
  }

  fade(to, seconds) {
    return new Promise((resolve) => {
      this.mix = { from: this.crossfade, to, t: 0, T: seconds, resolve };
      getState().setDjMixing(true);
    });
  }

  endMix(done) {
    const m = this.mix;
    if (!m) return;
    this.mix = null;
    getState().setDjMixing(false);
    m.resolve(done);
  }

  // Ask for a project. The booth puts its record on the free deck, starts it in time with the one
  // playing, and fades across.
  mixTo(index) {
    const count = projects.length;
    this.want = ((index % count) + count) % count;
    getState().setDjProject(this.want);
    // asked again while a mix is under way: wrap the current one up quickly
    if (this.mix && this.mix.T - this.mix.t > 0.4) {
      this.mix.from = this.crossfade;
      this.mix.t = 0;
      this.mix.T = 0.4;
    }
    this.pump();
  }

  next() {
    this.mixTo(this.want + 1);
  }

  prev() {
    this.mixTo(this.want - 1);
  }

  async pump() {
    if (this.busy) return;
    this.busy = true;
    try {
      for (let guard = 0; guard < 60; guard++) {
        const from = this.live;
        const to = 1 - from;
        const want = this.want;
        const a = this.decks[from];
        const b = this.decks[to];
        if (a.project === want) break;
        if (b.project !== want || !b.ready) {
          const ok = await this.load(to, want);
          if (!ok || this.want !== want || this.live !== from) continue;
        }
        if (a.motor) {
          this.startSynced(to, 'instant', true);
          const finished = await this.fade(to, MIX_SECONDS);
          if (!finished) break; // the visitor took hold of the crossfader
          this.play(from, false, true);
        } else {
          // nothing is playing: just change which record is up, and leave it stopped
          b.cued = false;
          this.crossfade = to;
          this.applyCrossfade();
          this.followLive();
        }
      }
      this.preload();
    } finally {
      this.busy = false;
    }
  }

  // Put the following record on the idle deck so it is ready to go.
  preload() {
    const idle = this.decks[1 - this.live];
    const next = (this.want + 1) % projects.length;
    if (!idle.motor && idle.project !== next) {
      idle.cued = true;
      this.load(idle.index, next);
    } else if (!idle.motor) idle.cued = true;
    this.warm(this.want - 1, this.want + 2);
  }

  // ---- stepping up and walking away -----------------------------------------------------------------

  arrive() {
    this.present = true;
    if (!this.started) {
      this.started = true;
      this.want = getState().djProject || 0;
      this.live = 0;
      this.crossfade = 0;
      this.applyCrossfade();
      this.load(0, this.want).then(() => this.preload());
      this.play(0, true);
      return;
    }
    if (this.resume) {
      const [a, b] = this.resume;
      this.resume = null;
      if (a) this.play(0, true);
      if (b) this.play(1, true);
    }
  }

  leave() {
    this.present = false;
  }

  // ---- every frame ----------------------------------------------------------------------------------

  follow(d, ctx) {
    const r = d.report;
    const ahead = clamp(ctx.currentTime - r.time, 0, 0.1);
    const turns = r.turns / this.sampleRate + r.rate * ahead;
    if (!d.following) {
      d.following = true;
      d.offset = d.turns - turns;
    }
    d.turns = turns + d.offset;
    d.rate = r.rate;
    d.pos = wrap01(r.pos / this.length + (r.rate * ahead) / LOOP_SECONDS);
  }

  simulate(d, dt) {
    d.following = false;
    const steps = Math.max(1, Math.ceil(dt / 0.004));
    const h = dt / steps;
    let moved = 0;
    for (let s = 0; s < steps; s++) {
      let target;
      let tc;
      if (d.held) {
        target = clamp((d.hand - d.turns) / FOLLOW, -MAX_RATE, MAX_RATE);
        tc = GRAB;
      } else if (d.motor) {
        target = d.speed;
        tc = SPIN_UP;
      } else {
        target = 0;
        tc = BRAKE;
      }
      d.rate += (target - d.rate) * (1 - Math.exp(-h / tc));
      d.turns += d.rate * h;
      moved += d.rate * h;
    }
    if (!d.motor && !d.held && Math.abs(d.rate) < 1e-4) d.rate = 0;
    d.pos = wrap01(d.pos + moved / LOOP_SECONDS);
    if (d.held) {
      if (d.motor) d.ghost = wrap01(d.ghost + (d.speed * dt) / LOOP_SECONDS);
    } else d.ghost = d.pos;
  }

  rms(analyser) {
    const buf = this.scope.length === analyser.fftSize ? this.scope : (this.scope = new Float32Array(analyser.fftSize));
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    return Math.sqrt(sum / buf.length);
  }

  update(dt) {
    const ctx = audio.ctx;
    const sounding = !!(this.graph && ctx && ctx.state === 'running');
    const reporting = sounding && this.node && performance.now() - this.lastReport < 250;

    // automatic mix
    if (this.mix) {
      const m = this.mix;
      m.t += dt;
      const u = clamp(m.t / m.T, 0, 1);
      this.crossfade = lerp(m.from, m.to, smoothstep(0, 1, u));
      this.applyCrossfade();
      this.followLive();
      if (u >= 1) this.endMix(true);
    }

    // the booth fades out when the visitor walks away, and the records stop
    this.level = damp(this.level, this.present ? 1 : 0, this.present ? 3.2 : 1.7, dt);
    if (this.graph) this.graph.level.gain.setTargetAtTime(this.level * BOOTH_LEVEL, ctx.currentTime, 0.03);
    // A change of record that was under way is left to finish first, unheard: stopping half way
    // through one would leave the wrong deck running when the visitor comes back.
    if (!this.present && this.started && !this.resume && this.level < 0.03 && !this.busy && !this.mix) {
      this.resume = [this.decks[0].motor, this.decks[1].motor];
      this.play(0, false);
      this.play(1, false);
    }

    const x = this.crossfade;
    const gains = [Math.cos((x * Math.PI) / 2), Math.sin((x * Math.PI) / 2)];
    let energy = 0;
    this.decks.forEach((d, i) => {
      if (reporting && d.loaded >= 0 && d.report) this.follow(d, ctx);
      else this.simulate(d, dt);
      d.angle = (d.held ? d.hand : d.turns) * RPS * Math.PI * 2;

      // level meter
      let v;
      // scaled so a record at the usual fader setting peaks in the amber, and only a full fader hits red
      if (sounding) v = clamp(this.rms(this.graph.strips[i].meter) * 3.1, 0, 1);
      else {
        const peak = d.peaks ? d.peaks[Math.min(511, Math.floor(d.pos * 512))] : 0.55 + 0.45 * Math.pow(1 - ((d.pos * LOOP_BEATS) % 1), 3);
        v = clamp(peak * faderGain(d.volume) * Math.min(1, Math.abs(d.rate)) * 1.1, 0, 1);
      }
      d.vu = v > d.vu ? v : Math.max(v, d.vu - dt * 1.9);
      energy += v * gains[i];
    });
    if (sounding) energy = clamp(this.rms(this.graph.master) * 4.2, 0, 1);
    show.energy = damp(show.energy, clamp(energy, 0, 1), energy > show.energy ? 28 : 7, dt);

    // the beat, taken from whichever record you can mostly hear
    const a = this.decks[0];
    const b = this.decks[1];
    const wa = gains[0] * faderGain(a.volume) * (a.motor && !a.held ? 1 : 0);
    const wb = gains[1] * faderGain(b.volume) * (b.motor && !b.held ? 1 : 0);
    const lead = wa === 0 && wb === 0 ? null : wa >= wb ? a : b;
    if (lead && lead.rate > 0.5) {
      // what the needle reads now reaches the ears a moment later
      const latency = sounding ? clamp((ctx.baseLatency || 0) + (ctx.outputLatency || 0), 0, 0.2) : 0;
      const p = wrap01(lead.pos - (lead.rate * latency) / LOOP_SECONDS) * LOOP_BEATS;
      const beat = Math.floor(p);
      this.beatPhase = p - beat;
      if (beat !== this.lastBeat) {
        this.lastBeat = beat;
        show.beat = 1;
        show.beatIndex = beat;
        if (beat % 4 === 0) show.bar = 1;
      }
    }

    // the light show takes its colour from the record that is up
    const shown = projects[this.decks[this.live].project] || projects[this.want];
    if (shown) {
      const target = hueOf(shown.palette[0]);
      let diff = target - show.hue;
      diff -= Math.round(diff); // the short way round the colour wheel
      show.hue = wrap01(show.hue + diff * (1 - Math.exp(-dt * 2.5)));
    }
  }
}

export const dj = new Booth();

if (import.meta.env.DEV && typeof window !== 'undefined') window.__dj = dj;
