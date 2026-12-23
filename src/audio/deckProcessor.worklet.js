// Runs on the audio thread. Two turntables in one processor, so they share a clock and can be
// locked to each other sample-accurately.
//
// Each deck plays a loop at a variable, signed speed. The speed follows the platter:
//   - motor on  -> spins up to the pitch-fader speed, the way a direct-drive deck does
//   - motor off -> brakes to a stop
//   - held      -> a hand is on the record; the audio follows the hand, forwards or backwards
//
// While a record is held, a "ghost" needle keeps travelling where the record would have been.
// Letting go drops the real needle back onto it, so a scratch never knocks the two decks (or the
// light show) out of time. DJs call this slip mode.
//
// This file is loaded as text and handed to the browser as a Blob (see decks.js), so it must
// stay self-contained: no imports.

const SPIN_UP = 0.07; // time constants, in seconds
const BRAKE = 0.12;
const GRAB = 0.004;
const FOLLOW = 0.026; // how quickly the audio catches up with the hand
const MAX_RATE = 8;
const REPORT_EVERY = 1024; // samples between position reports to the main thread
const DECLICK = 192; // samples over which a jump in position is smoothed

class DeckProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.decks = [this.blank(), this.blank()];
    this.sinceReport = 0;
    this.port.onmessage = (e) => this.handle(e.data);
  }

  blank() {
    return {
      L: null,
      R: null,
      len: 0,
      pos: 0, // where the needle is, in samples
      ghost: 0, // where it would be if nobody had touched the record
      turns: 0, // total travel, never wrapped: this is what the platter shows
      rate: 0,
      pitch: 1,
      motor: false,
      held: false,
      hand: 0,
      lastL: 0,
      lastR: 0,
      fromL: 0,
      fromR: 0,
      blend: 0,
    };
  }

  // Move the needle without a click: the old signal is faded into the new one.
  jump(d, pos) {
    if (!d.len) return;
    d.pos = ((pos % d.len) + d.len) % d.len;
    d.fromL = d.lastL;
    d.fromR = d.lastR;
    d.blend = DECLICK;
  }

  handle(m) {
    const d = this.decks[m.deck];
    if (!d) return;
    switch (m.type) {
      case 'load': {
        d.L = m.left;
        d.R = m.right;
        d.len = m.left.length;
        // keep the place in the bar when one record replaces another
        this.jump(d, (typeof m.at === 'number' ? m.at : 0) * d.len);
        d.ghost = d.pos;
        break;
      }
      case 'motor':
        d.motor = !!m.on;
        break;
      case 'pitch':
        d.pitch = m.value;
        break;
      case 'hold':
        if (m.on) {
          d.held = true;
          d.hand = d.turns;
          d.ghost = d.pos;
        } else if (d.held) {
          d.held = false;
          // land a little ahead, by exactly what is lost while the platter gets back up to speed
          if (d.motor) this.jump(d, d.ghost + (d.pitch - d.rate) * SPIN_UP * sampleRate);
        }
        break;
      case 'hand':
        d.hand += m.delta;
        break;
      case 'seek':
        this.jump(d, m.at * d.len);
        d.ghost = d.pos;
        break;
      case 'sync': {
        // drop onto the other deck's place in the loop, optionally starting the motor
        const o = this.decks[1 - m.deck];
        if (typeof m.pitch === 'number') d.pitch = m.pitch;
        let at = d.pos;
        if (o.len && d.len) at = ((o.held ? o.ghost : o.pos) / o.len) * d.len;
        if (m.run === 'instant') {
          d.motor = true;
          d.rate = d.pitch;
        } else if (m.run === 'spin') {
          d.motor = true;
          at += (d.pitch - d.rate) * SPIN_UP * sampleRate;
        }
        this.jump(d, at);
        d.ghost = d.pos;
        break;
      }
      default:
        break;
    }
  }

  process(inputs, outputs) {
    for (let k = 0; k < 2; k++) {
      const d = this.decks[k];
      const out = outputs[k];
      if (!out || !out[0] || !d.len) continue;
      const oL = out[0];
      const oR = out[1] || out[0];
      const n = oL.length;
      const L = d.L;
      const R = d.R;
      const len = d.len;

      let target;
      let tc;
      if (d.held) {
        target = (d.hand - d.turns) / (FOLLOW * sampleRate);
        if (target > MAX_RATE) target = MAX_RATE;
        else if (target < -MAX_RATE) target = -MAX_RATE;
        tc = GRAB;
      } else if (d.motor) {
        target = d.pitch;
        tc = SPIN_UP;
      } else {
        target = 0;
        tc = BRAKE;
      }
      const a = 1 - Math.exp(-1 / (tc * sampleRate));

      let rate = d.rate;
      let pos = d.pos;
      let turns = d.turns;
      let blend = d.blend;
      let sL = 0;
      let sR = 0;

      if (rate === 0 && target === 0 && blend === 0) {
        // stopped: leave the output silent
      } else {
        for (let i = 0; i < n; i++) {
          rate += (target - rate) * a;
          // four-point Hermite interpolation, wrapping around the loop
          const i1 = pos | 0;
          const f = pos - i1;
          const i0 = i1 === 0 ? len - 1 : i1 - 1;
          const i2 = i1 + 1 >= len ? i1 + 1 - len : i1 + 1;
          const i3 = i2 + 1 >= len ? i2 + 1 - len : i2 + 1;
          let y0 = L[i0];
          let y1 = L[i1];
          let y2 = L[i2];
          let y3 = L[i3];
          let c1 = 0.5 * (y2 - y0);
          let c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3;
          let c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
          sL = ((c3 * f + c2) * f + c1) * f + y1;
          y0 = R[i0];
          y1 = R[i1];
          y2 = R[i2];
          y3 = R[i3];
          c1 = 0.5 * (y2 - y0);
          c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3;
          c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
          sR = ((c3 * f + c2) * f + c1) * f + y1;

          // a stylus reads velocity: a record that is barely moving is silent
          const speed = rate < 0 ? -rate : rate;
          if (speed < 0.0625) {
            sL *= speed * 16;
            sR *= speed * 16;
          }
          if (blend > 0) {
            const w = blend / DECLICK;
            sL += (d.fromL - sL) * w;
            sR += (d.fromR - sR) * w;
            blend--;
          }
          oL[i] = sL;
          oR[i] = sR;

          pos += rate;
          turns += rate;
          if (pos >= len) pos -= len;
          else if (pos < 0) pos += len;
        }
        if (target === 0 && rate < 1e-4 && rate > -1e-4) rate = 0;
      }
      // guard against a runaway position (should never happen, but never loop forever)
      if (!(pos >= 0 && pos < len)) pos = 0;
      d.rate = rate;
      d.pos = pos;
      d.turns = turns;
      d.blend = blend;
      d.lastL = sL;
      d.lastR = sR;
      if (d.held) {
        if (d.motor) {
          d.ghost += d.pitch * n;
          if (d.ghost >= len) d.ghost -= len;
        }
      } else d.ghost = pos;
    }

    this.sinceReport += 128;
    if (this.sinceReport >= REPORT_EVERY) {
      this.sinceReport = 0;
      const a = this.decks[0];
      const b = this.decks[1];
      this.port.postMessage([currentTime, a.pos, a.turns, a.rate, b.pos, b.turns, b.rate]);
    }
    return true;
  }
}

registerProcessor('deck-processor', DeckProcessor);
