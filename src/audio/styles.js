// The ten grooves: one per record in the DJ booth (see `track` in src/content/projects.js).
//
// Three rules keep any two records mixable:
//   - same tempo (112 BPM) and same length (four bars)
//   - white notes only: C major / A minor
//   - the harmony moves the same way in every loop
//       bar 1  A minor or C        bar 2  F or D minor
//       bar 3  C, A minor or E minor        bar 4  G or E minor
//
// Rhythms are written as text, sixteen steps to the bar: x accent, o normal, - ghost, . rest.
// Notes are written by name ("A2"), chords as names with spaces ("A3 C4 E4").
// The instruments (kick, note, keys, struck ...) live in synth.js.

const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const n = (name) => 12 * (Number(name.slice(-1)) + 1) + SEMI[name[0]];
const pitch = (x) => (typeof x === 'number' ? x : x.includes(' ') ? x.split(' ').map(n) : n(x));

export const patternErrors = [];

// Join bars of rhythm, noting any bar that is not sixteen steps long.
function bars(...list) {
  list.forEach((b) => {
    if (b.replace(/\s/g, '').length !== 16) patternErrors.push(b);
  });
  return list.join(' ');
}

// A part written out bar by bar. Each event is [step, note or chord, length in steps, extra].
function part(k, list, fn) {
  list.forEach((events, bar) => {
    for (const [step, what, len = 1, extra] of events) fn(k.at(bar * 16 + step), pitch(what), len, bar, step, extra);
  });
}

// The same figure in every bar, played on that bar's own notes. `shape` is a list of
// [step, which note, length in steps, extra].
function riff(k, shape, notesPerBar, fn) {
  notesPerBar.forEach((notes, bar) => {
    for (const [step, index, len = 1, extra] of shape) fn(k.at(bar * 16 + step), pitch(notes[index]), len, bar, step, extra);
  });
}

// One chord per bar, struck on the given steps. `hits` is a list of [step, length, loudness].
function comp(k, hits, chords, fn) {
  chords.forEach((chord, bar) => {
    const notes = pitch(chord);
    for (const [step, len = 1, vel = 1] of hits) fn(k.at(bar * 16 + step), notes, len, vel, bar);
  });
}

const BELL = [
  [1, 1, 1],
  [2, 0.45, 0.7],
  [2.76, 0.3, 0.5],
  [5.4, 0.16, 0.3],
];
const VIBES = [
  [1, 1, 1],
  [4, 0.28, 0.4],
  [10, 0.07, 0.15],
];
const WOOD = [
  [1, 1, 1],
  [3.98, 0.3, 0.3],
  [10.1, 0.1, 0.1],
];

export const STYLES = {
  // ---------------------------------------------------------------------------------- breakbeat
  breaks: {
    label: 'Breakbeat',
    kit: { swing: 0.1, pump: 0.2 },
    play(k) {
      k.pattern(bars('x.o. .... ..xo ....', 'x.o. .... ..o. ....', 'x.o. .... ..xo ....', 'x.o. ..o. ..o. ....'), (t, v) =>
        k.kick(t, { gain: 0.95 * v, decay: 0.26, click: 0.4 })
      );
      k.pattern(bars('.... x..- .-.. x...', '.... x..- .-.. x..-', '.... x..- .-.. x...', '.... x..- .-.. x.oo'), (t, v) =>
        k.snare(t, { gain: 0.64 * v, tone: 205, decay: 0.15 })
      );
      k.pattern('x.o. x.o. x.o. x.o.', (t, v) => k.hat(t, { gain: 0.17 * v }));
      k.pattern('.-.- .-.- .-.- .-.-', (t, v) => k.shaker(t, { gain: 0.2 * v }));
      k.hat(k.at(30), { gain: 0.2, decay: 0.16 });

      const bass = k.channel({ dest: k.low });
      riff(
        k,
        [[0, 0, 2.5], [3, 0, 1], [6, 1, 1.5], [10, 0, 2], [13, 2, 1], [14, 3, 1.5]],
        [['A1', 'A2', 'E2', 'G2'], ['F2', 'F3', 'C2', 'E2'], ['C2', 'C3', 'G2', 'E2'], ['G2', 'G3', 'D2', 'B1']],
        (t, m, len) => k.note(t, m, len, { detune: 18, gain: 0.44, cutoff: 360, sweep: 800, sweepTime: 0.12, q: 2.5, octave: 0.18, sustain: 0.7, dest: bass })
      );

      const stab = k.channel({ pan: -0.25, width: 0.45, echo: 0.3, room: 0.2, highpass: 250 });
      comp(k, [[6, 1.5], [11, 1, 0.8]], ['A3 C4 E4', 'A3 C4 F4', 'G3 C4 E4', 'G3 B3 D4'], (t, notes, len, v) =>
        k.note(t, notes, len, { detune: 22, gain: 0.3 * v, cutoff: 1500, sweep: 2600, sweepTime: 0.1, q: 1.5, decay: 0.12, sustain: 0.4, release: 0.09, dest: stab })
      );

      const lead = k.channel({ pan: 0.2, width: 0.25, echo: 0.34, room: 0.15 });
      part(
        k,
        [
          [[0, 'E5', 2], [3, 'G5', 1], [4, 'A5', 3], [8, 'E5', 2], [11, 'D5', 1], [12, 'C5', 2], [14, 'A4', 2]],
          [[0, 'C5', 3], [4, 'A4', 2], [6, 'C5', 2], [8, 'F5', 3], [12, 'E5', 2], [14, 'C5', 2]],
          [[0, 'E5', 2], [3, 'G5', 1], [4, 'C6', 3], [8, 'G5', 2], [11, 'E5', 1], [12, 'D5', 2], [14, 'C5', 2]],
          [[0, 'D5', 3], [4, 'B4', 2], [6, 'D5', 2], [8, 'G5', 3], [12, 'D5', 1], [13, 'E5', 1], [14, 'G5', 2]],
        ],
        (t, m, len) => k.note(t, m, len, { type: 'square', gain: 0.11, cutoff: 2400, sweep: 1200, q: 1.2, decay: 0.14, sustain: 0.55, release: 0.08, dest: lead })
      );
    },
  },

  // -------------------------------------------------------------------------------------- house
  house: {
    label: 'House',
    kit: { pump: 0.5, pumpRelease: 0.24, echoFeedback: 0.3 },
    play(k) {
      k.pattern('x... x... x... x...', (t) => k.kick(t, { gain: 0.95, from: 160, to: 48, decay: 0.3, click: 0.3 }));
      k.pattern('.... x... .... x...', (t) => k.clap(t, { gain: 0.5 }));
      k.pattern('..x. ..x. ..x. ..x.', (t) => k.hat(t, { gain: 0.32, decay: 0.085 }));
      k.pattern('x-o- x-o- x-o- x-o-', (t, v) => k.shaker(t, { gain: 0.15 * v }));
      k.pattern(bars('.... .... .... ....', '.... .... .... ....', '.... .... .... ....', '.... .... .... ..-o'), (t, v) =>
        k.snare(t, { gain: 0.42 * v, tone: 230, decay: 0.09 })
      );

      const bass = k.channel({ dest: k.low });
      riff(
        k,
        [[2, 0, 1.5], [6, 0, 1], [7, 1, 1], [10, 0, 1.5], [13, 2, 1], [14, 0, 1.5]],
        [['C2', 'C3', 'G2'], ['F2', 'F3', 'C3'], ['A1', 'A2', 'E2'], ['G2', 'G3', 'D2']],
        (t, m, len) => k.note(t, m, len, { gain: 0.56, cutoff: 300, sweep: 600, sweepTime: 0.09, q: 1.5, octave: 0.15, sustain: 0.8, dest: bass })
      );

      const piano = k.channel({ pan: -0.12, width: 0.4, room: 0.25, echo: 0.12, highpass: 180 });
      comp(k, [[0, 2], [3, 2, 0.8], [6, 3], [10, 2, 0.85], [13, 2, 0.9]], ['C4 E4 G4 B4', 'C4 F4 A4', 'C4 E4 A4', 'B3 D4 G4'], (t, notes, len, v) =>
        k.note(t, notes, len, { gain: 0.34 * v, cutoff: 1300, sweep: 3000, sweepTime: 0.08, octave: 0.25, decay: 0.2, sustain: 0.3, release: 0.12, dest: piano })
      );

      const pad = k.channel({ pan: 0.15, width: 0.8, room: 0.3 });
      comp(k, [[0, 15.5]], ['E4 G4 B4', 'F4 A4 C5', 'E4 G4 C5', 'D4 G4 B4'], (t, notes, len) =>
        k.note(t, notes, len, { detune: 18, gain: 0.12, attack: 0.25, decay: 1, sustain: 0.8, cutoff: 1100, release: 0.3, dest: pad })
      );

      const pluck = k.channel({ pan: 0.3, width: 0.3, echo: 0.4, room: 0.2 });
      part(
        k,
        [
          [[2, 'G5'], [5, 'E5'], [8, 'G5'], [11, 'B5'], [14, 'G5']],
          [[2, 'A5'], [5, 'F5'], [8, 'A5'], [11, 'C6'], [14, 'A5']],
          [[2, 'G5'], [5, 'E5'], [8, 'A5'], [11, 'C6'], [14, 'E5']],
          [[2, 'G5'], [5, 'D5'], [8, 'G5'], [11, 'B5'], [14, 'D5']],
        ],
        (t, m) => k.struck(t, m, { gain: 0.13, ring: 0.32, dest: pluck })
      );
    },
  },

  // ------------------------------------------------------------------------------------- techno
  techno: {
    label: 'Techno',
    kit: { pump: 0.5, pumpRelease: 0.2, echoFeedback: 0.5, room: 1.2 },
    play(k) {
      k.pattern('x... x... x... x...', (t) => k.kick(t, { gain: 1, from: 170, to: 45, sweep: 0.06, decay: 0.34, click: 0.35, drive: 0.25 }));
      k.pattern('.-x- .-x- .-x- .-x-', (t, v) => k.hat(t, { gain: 0.24 * v, decay: v === 1 ? 0.06 : 0.022 }));
      k.pattern('.... x... .... x...', (t) => k.clap(t, { gain: 0.3, decay: 0.14 }));
      const perc = k.channel({ dest: k.drums, pan: 0.35, width: 0.3, echo: 0.25 });
      k.pattern('...o ..o. ..o. .o..', (t, v) => k.knock(t, { gain: 0.2 * v, tone: 880, decay: 0.045, click: 0.4, dest: perc }));

      // rolling bass, in the gaps the kick leaves
      const bass = k.channel({ dest: k.low });
      const roots = ['A1', 'D2', 'A1', 'E2'].map(n);
      k.pattern('.ooo .ooo .ooo .ooo', (t, v, i) =>
        k.note(t, roots[i >> 4], 0.8, { gain: 0.5, cutoff: 170, sweep: 260, sweepTime: 0.06, q: 1.2, octave: 0.12, decay: 0.08, sustain: 0.6, release: 0.03, dest: bass })
      );

      // acid line: its filter opens and closes once over the four bars
      const acid = k.channel({ pan: -0.2, width: 0.2, echo: 0.3 });
      part(
        k,
        [
          [[0, 'A2'], [2, 'A2'], [3, 'C3'], [5, 'A2'], [7, 'E3'], [8, 'A2'], [10, 'G2'], [11, 'A2'], [13, 'C3'], [14, 'A2']],
          [[0, 'D3'], [2, 'D3'], [3, 'F3'], [5, 'D3'], [7, 'A3'], [8, 'D3'], [10, 'C3'], [11, 'D3'], [13, 'F3'], [14, 'D3']],
          [[0, 'A2'], [2, 'A3'], [3, 'C3'], [5, 'A2'], [7, 'E3'], [8, 'A3'], [10, 'G2'], [11, 'A2'], [13, 'C3'], [14, 'E3']],
          [[0, 'E3'], [2, 'E3'], [3, 'G3'], [5, 'E3'], [7, 'B3'], [8, 'E3'], [10, 'D3'], [11, 'E3'], [13, 'G3'], [14, 'E3']],
        ],
        (t, m, len, bar, step) => {
          const open = 0.5 - 0.5 * Math.cos(((bar * 16 + step) / 64) * Math.PI * 2);
          const cutoff = 320 + 1500 * open;
          k.note(t, m, 0.75, { gain: 0.2, cutoff, sweep: cutoff * 1.6, sweepTime: 0.07, q: 9, decay: 0.09, sustain: 0.5, release: 0.04, drive: 0.25, dest: acid });
        }
      );

      const dub = k.channel({ pan: 0.25, width: 0.5, echo: 0.55, room: 0.4, highpass: 300 });
      part(
        k,
        [[[10, 'A3 C4 E4', 1.2]], [[3, 'A3 D4 F4', 1.2]], [[10, 'A3 C4 E4', 1.2]], [[3, 'G3 B3 E4', 1.2], [11, 'G3 B3 E4', 1]]],
        (t, notes, len) => k.note(t, notes, len, { detune: 20, gain: 0.26, cutoff: 900, sweep: 1500, sweepTime: 0.15, q: 2, decay: 0.15, sustain: 0.3, release: 0.15, dest: dub })
      );
    },
  },

  // --------------------------------------------------------------------------------------- funk
  funk: {
    label: 'Funk',
    kit: { swing: 0.14, pump: 0.08, echoFeedback: 0.25, room: 0.7 },
    play(k) {
      k.pattern(bars('x... ..o. ..x. ....', 'x... ..o. ..x. ..o.', 'x... ..o. ..x. ....', 'x... ..o. ..xo ....'), (t, v) =>
        k.kick(t, { gain: 0.92 * v, from: 140, to: 52, decay: 0.22, click: 0.35 })
      );
      k.pattern(bars('.... x..- .-.. x...', '.... x..- .-.. x..-', '.... x..- .-.. x...', '.... x..- .-.. x.-o'), (t, v) =>
        k.snare(t, { gain: 0.6 * v, tone: 215, decay: 0.13 })
      );
      k.pattern('x-o- x-o- x-o- x-o-', (t, v) => k.hat(t, { gain: 0.15 * v, decay: 0.028 }));
      k.hat(k.at(30), { gain: 0.17, decay: 0.14 });
      k.hat(k.at(62), { gain: 0.17, decay: 0.14 });
      k.pattern('.... o... .... o...', (t) => k.shaker(t, { gain: 0.12, decay: 0.08 }));

      const bass = k.channel({ dest: k.low });
      riff(
        k,
        [[0, 0, 1.5], [3, 0, 0.7], [4, 1, 0.7], [6, 2, 0.7], [7, 1, 1.2], [10, 3, 0.8], [11, 4, 0.8], [12, 5, 1.5], [14, 6, 0.8], [15, 7, 0.8]],
        [
          ['A1', 'A2', 'G2', 'C2', 'D2', 'E2', 'G2', 'A2'],
          ['D2', 'D3', 'C3', 'F2', 'G2', 'A2', 'C3', 'D3'],
          ['C2', 'C3', 'A2', 'E2', 'F2', 'G2', 'A2', 'B2'],
          ['G2', 'G3', 'F3', 'B2', 'C3', 'D3', 'B2', 'A2'],
        ],
        (t, m, len) => k.note(t, m, len, { gain: 0.56, cutoff: 420, sweep: 1700, sweepTime: 0.07, q: 2.2, octave: 0.15, sub: 0.3, decay: 0.1, sustain: 0.55, release: 0.04, dest: bass })
      );

      // the "chank" of a rhythm guitar
      const clav = k.channel({ pan: 0.32, width: 0.3, highpass: 400, room: 0.12 });
      comp(k, [[2, 0.6], [3, 0.5, 0.6], [6, 0.6], [9, 0.5, 0.6], [10, 0.6], [14, 0.6], [15, 0.5, 0.6]], ['C4 E4 G4', 'C4 F4 A4', 'C4 E4 G4', 'B3 D4 G4'], (t, notes, len, v) =>
        k.note(t, notes, len, { type: 'square', gain: 0.2 * v, cutoff: 1600, sweep: 2600, sweepTime: 0.04, q: 3, decay: 0.05, sustain: 0.3, release: 0.03, dest: clav })
      );

      const horns = k.channel({ pan: -0.28, width: 0.4, room: 0.3, echo: 0.1, highpass: 200 });
      part(
        k,
        [
          [[0, 'E4 A4 C5', 1.5]],
          [[0, 'F4 A4 D5', 1.5], [13, 'F4 A4 D5', 0.7], [14, 'F4 A4 D5', 1.6]],
          [[0, 'E4 G4 C5', 1.5]],
          [[0, 'D4 G4 B4', 1.5], [10, 'D4 G4 B4', 0.7], [11, 'D4 G4 B4', 0.7], [13, 'D4 G4 B4', 2]],
        ],
        (t, notes, len) => k.note(t, notes, len, { detune: 14, gain: 0.26, attack: 0.012, cutoff: 1500, sweep: 1800, sweepTime: 0.12, q: 1.2, decay: 0.2, sustain: 0.7, release: 0.06, dest: horns })
      );
    },
  },

  // ---------------------------------------------------------------------------------- synthwave
  synthwave: {
    label: 'Synthwave',
    kit: { pump: 0.32, pumpRelease: 0.26, echoFeedback: 0.42, room: 1.5 },
    play(k) {
      k.pattern(bars('x... .... x... ....', 'x... .... x.o. ....', 'x... .... x... ....', 'x... .... x.o. ....'), (t, v) =>
        k.kick(t, { gain: 0.95 * v, from: 150, to: 50, decay: 0.3, click: 0.25 })
      );
      // the big gated snare
      k.pattern('.... x... .... x...', (t) => {
        k.snare(t, { gain: 0.66, tone: 185, decay: 0.24, body: 0.6 });
        k.burst(t, k.roomIn, { gain: 0.3, decay: 0.2 });
      });
      k.pattern(bars('x.o. x.o. x.o. x.o.', 'x.o. x.o. x.o. x.o.', 'x.o. x.o. x.o. x.o.', 'x.o. x.o. x-o- x-o-'), (t, v) => k.hat(t, { gain: 0.13 * v }));
      // tom fill into the turnaround
      [[60, 185], [61, 150], [62, 122], [63, 98]].forEach(([step, tone]) => k.knock(k.at(step), { gain: 0.5, tone, drop: 1.7, decay: 0.2, click: 0.2 }));

      const bass = k.channel({ dest: k.low });
      const roots = ['A1', 'F2', 'C2', 'G2'].map(n);
      k.pattern('o.o. o.x. o.o. o.x.', (t, v, i) =>
        k.note(t, roots[i >> 4] + (v === 1 ? 12 : 0), 1.6, { gain: 0.58, cutoff: 480, sweep: 900, sweepTime: 0.1, q: 1.8, octave: 0.2, sub: 0.35, sustain: 0.7, dest: bass })
      );

      const pad = k.channel({ width: 0.8, room: 0.4 });
      comp(k, [[0, 15.6]], ['A3 C4 E4 A4', 'F3 A3 C4 F4', 'G3 C4 E4 G4', 'G3 B3 D4 G4'], (t, notes, len) =>
        k.note(t, notes, len, { detune: 20, gain: 0.17, attack: 0.3, decay: 1.2, sustain: 0.85, cutoff: 1500, release: 0.35, dest: pad })
      );

      const arp = k.channel({ pan: 0.3, width: 0.4, echo: 0.36, highpass: 300 });
      const tones = ['A4 C5 E5 A5', 'F4 A4 C5 F5', 'G4 C5 E5 G5', 'G4 B4 D5 G5'].map(pitch);
      const order = [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1, 0, 1, 2, 3];
      k.pattern('oooo oooo oooo oooo', (t, v, i) =>
        k.note(t, tones[i >> 4][order[i & 15]], 0.8, { type: 'square', gain: 0.085, cutoff: 2200, sweep: 1500, sweepTime: 0.05, decay: 0.07, sustain: 0.4, release: 0.05, dest: arp })
      );

      const lead = k.channel({ pan: -0.15, width: 0.25, echo: 0.3, room: 0.35 });
      part(
        k,
        [
          [[0, 'E5', 6], [6, 'D5', 2], [8, 'C5', 4], [12, 'E5', 4]],
          [[0, 'F5', 6], [6, 'E5', 2], [8, 'C5', 6], [14, 'A4', 2]],
          [[0, 'G5', 6], [6, 'E5', 2], [8, 'G5', 4], [12, 'C6', 4]],
          [[0, 'B5', 6], [6, 'A5', 2], [8, 'G5', 4], [12, 'D5', 4]],
        ],
        (t, m, len) => k.note(t, m, len - 0.3, { detune: 12, gain: 0.15, attack: 0.02, cutoff: 2600, q: 1.2, decay: 0.3, sustain: 0.75, release: 0.12, vibrato: 0.006, dest: lead })
      );
    },
  },

  // -------------------------------------------------------------------------------------- lo-fi
  lofi: {
    label: 'Lo-fi',
    kit: { swing: 0.24, lid: 8000, bright: -13, tone: 1.9, pump: 0.22, pumpRelease: 0.3, echoFeedback: 0.3, room: 0.8 },
    play(k) {
      k.crackle({ gain: 0.3 });
      k.pattern(bars('x... ...o ..x. ....', 'x... .... .ox. ....', 'x... ...o ..x. ....', 'x... ...o ..x. ..o.'), (t, v) =>
        k.kick(t, { gain: 0.9 * v, from: 115, to: 48, sweep: 0.09, decay: 0.28, click: 0.1 })
      );
      // the snare sits a little behind the beat
      k.pattern('.... x... .... x...', (t) => k.snare(t + 0.012, { gain: 0.42, tone: 168, decay: 0.11, body: 0.8 }));
      k.pattern('o.-- o.-. o.-- o.-.', (t, v) => k.hat(t, { gain: 0.3 * v, decay: 0.03 }));

      const bass = k.channel({ dest: k.low });
      part(
        k,
        [
          [[0, 'C2', 5], [10, 'C2', 2], [13, 'G2', 2]],
          [[0, 'F2', 5], [10, 'F2', 2], [14, 'E2', 2]],
          [[0, 'A1', 5], [10, 'A1', 2], [13, 'E2', 2]],
          [[0, 'E2', 5], [10, 'E2', 2], [14, 'G2', 2]],
        ],
        (t, m, len) => k.note(t, m, len, { type: 'triangle', gain: 0.5, cutoff: 320, sweep: 200, octave: 0.25, drive: 0.2, attack: 0.01, decay: 0.3, sustain: 0.7, release: 0.1, dest: bass })
      );

      const keys = k.channel({ pan: -0.1, width: 0.45, room: 0.3, echo: 0.1 });
      comp(k, [[0, 7], [10, 4, 0.75]], ['G3 B3 C4 E4', 'F3 A3 C4 E4', 'E3 G3 C4 E4', 'D3 G3 B3 D4'], (t, notes, len, v) =>
        k.keys(t, notes, len, { gain: 0.32 * v, bright: 1.8, dest: keys })
      );

      const top = k.channel({ pan: 0.25, width: 0.3, echo: 0.38, room: 0.3 });
      part(
        k,
        [
          [[2, 'E5'], [6, 'G5'], [11, 'B4']],
          [[2, 'A4'], [6, 'C5'], [10, 'E5'], [13, 'D5']],
          [[2, 'C5'], [6, 'E5'], [11, 'G5']],
          [[2, 'B4'], [6, 'D5'], [10, 'G4'], [14, 'B4']],
        ],
        (t, m) => k.keys(t, m, 2.5, { gain: 0.17, bright: 1.4, dest: top })
      );
    },
  },

  // --------------------------------------------------------------------------------------- trap
  trap: {
    label: 'Trap',
    kit: { echoFeedback: 0.4, room: 1.3 },
    play(k) {
      // the long sliding bass drum, with a short kick on top of every note that does not slide
      const sub = k.channel({ dest: k.low });
      part(
        k,
        [
          [[0, 'A1', 6], [7, 'A1', 2.5], [10, 'A1', 5]],
          [[0, 'F2', 5.5], [6, 'F2', 2], [10, 'F2', 3.5], [14, 'E2', 2]],
          [[0, 'A1', 6], [7, 'A1', 2.5], [10, 'A2', 5, 'A1']],
          [[0, 'E2', 6], [7, 'E2', 2.5], [10, 'E2', 2], [12, 'G2', 2], [14, 'B1', 2]],
        ],
        (t, m, len, bar, step, from) => {
          k.boom(t, m, len, { gain: 0.6, drive: 0.5, tone: 0.28, slideFrom: from ? n(from) : 0, slideTime: 0.09, dest: sub });
          if (!from) k.kick(t, { gain: 0.8, from: 170, to: 60, sweep: 0.04, decay: 0.14, click: 0.5 });
        }
      );
      // half-time backbeat
      k.pattern('.... .... x... ....', (t) => {
        k.clap(t, { gain: 0.55, decay: 0.2 });
        k.snare(t, { gain: 0.4, tone: 200, decay: 0.16 });
      });
      k.pattern(bars('.... .... .... ....', '.... .... .... ...-', '.... .... .... ....', '.... .... .... ..-o'), (t, v) =>
        k.snare(t, { gain: 0.5 * v, tone: 220, decay: 0.08 })
      );
      // steady hats, with the rolls the style is known for
      k.pattern('x.o. x.o. x.o. x.o.', (t, v) => k.hat(t, { gain: 0.3 * v, decay: 0.03 }));
      [13, 15, 22.5, 23, 23.5, 37, 39, 45, 47, 58.5, 59, 59.5, 61, 63].forEach((step, j) => k.hat(k.at(step), { gain: 0.15 + 0.035 * (j % 3), decay: 0.018 }));
      k.hat(k.at(2), { gain: 0.14, decay: 0.16 });
      k.hat(k.at(34), { gain: 0.14, decay: 0.16 });

      const bell = k.channel({ pan: 0.15, width: 0.4, echo: 0.36, room: 0.45 });
      part(
        k,
        [
          [[0, 'E5'], [3, 'C5'], [6, 'A4'], [8, 'E5'], [11, 'C5'], [14, 'B4']],
          [[0, 'C5'], [3, 'A4'], [6, 'F4'], [8, 'C5'], [11, 'A4'], [14, 'G4']],
          [[0, 'E5'], [3, 'C5'], [6, 'A4'], [8, 'A5'], [11, 'G5'], [14, 'E5']],
          [[0, 'B4'], [3, 'G4'], [6, 'E4'], [8, 'B4'], [11, 'D5'], [14, 'B4']],
        ],
        (t, m) => k.struck(t, m, { gain: 0.26, ring: 1.1, partials: BELL, dest: bell })
      );

      const pad = k.channel({ pan: -0.2, width: 0.8, room: 0.5 });
      comp(k, [[0, 15.5]], ['A3 C4 E4', 'A3 C4 F4', 'A3 C4 E4', 'G3 B3 E4'], (t, notes, len) =>
        k.note(t, notes, len, { detune: 16, gain: 0.12, attack: 0.4, decay: 1, sustain: 0.8, cutoff: 1100, release: 0.3, dest: pad })
      );
    },
  },

  // ---------------------------------------------------------------------------------- UK garage
  garage: {
    label: 'UK garage',
    kit: { swing: 0.3, pump: 0.3, pumpRelease: 0.2, echoFeedback: 0.34 },
    play(k) {
      // two-step: the kick skips beats two and four
      k.pattern(bars('x... .... ..x. ....', 'x... ...o ..x. ....', 'x... .... ..x. ....', 'x... .... ..x. .o..'), (t, v) =>
        k.kick(t, { gain: 0.95 * v, from: 155, to: 52, decay: 0.22, click: 0.35 })
      );
      k.pattern('.... x... .... x...', (t) => {
        k.snare(t, { gain: 0.5, tone: 245, decay: 0.1, body: 0.7 });
        k.clap(t, { gain: 0.3, decay: 0.1 });
      });
      k.pattern(bars('.... .... .... ....', '.... .... .... ...-', '.... ...- .... ....', '.... .... .-.. ...-'), (t, v) =>
        k.knock(t, { gain: 0.5 * v, tone: 1750, decay: 0.025 })
      );
      k.pattern('.-x- .-x- .-x- .-x-', (t, v) => k.hat(t, { gain: 0.19 * v, decay: v === 1 ? 0.05 : 0.02 }));
      k.pattern('o... o... o... o...', (t) => k.shaker(t, { gain: 0.07 }));

      const bass = k.channel({ dest: k.low });
      riff(
        k,
        [[0, 0, 2], [3, 0, 1], [6, 1, 1.5], [11, 2, 1.5], [14, 3, 1.5]],
        [['A2', 'E3', 'G2', 'A2'], ['F2', 'C3', 'E2', 'F2'], ['E2', 'B2', 'G2', 'E2'], ['G2', 'D3', 'B2', 'A2']],
        (t, m, len) => k.note(t, m, len, { type: 'triangle', gain: 0.6, cutoff: 700, sweep: 500, sweepTime: 0.05, octave: 0.3, attack: 0.004, decay: 0.12, sustain: 0.6, release: 0.05, dest: bass })
      );

      const stab = k.channel({ pan: -0.2, width: 0.45, echo: 0.3, room: 0.25, highpass: 220 });
      comp(k, [[2, 1.5], [5, 1, 0.8], [8, 2.5], [13, 1.5, 0.85]], ['A3 C4 E4 G4', 'F3 A3 C4 E4', 'G3 B3 D4 E4', 'G3 B3 D4 G4'], (t, notes, len, v) =>
        k.note(t, notes, len, { type: 'square', gain: 0.24 * v, cutoff: 900, sweep: 1500, sweepTime: 0.09, q: 1.2, octave: 0.3, decay: 0.16, sustain: 0.5, release: 0.07, dest: stab })
      );

      const pluck = k.channel({ pan: 0.3, width: 0.3, echo: 0.4, room: 0.2 });
      part(
        k,
        [
          [[2, 'A5'], [5, 'E5'], [8, 'G5'], [11, 'E5'], [13, 'C5']],
          [[2, 'A5'], [5, 'F5'], [8, 'E5'], [11, 'C5'], [13, 'A4']],
          [[2, 'G5'], [5, 'E5'], [8, 'B4'], [11, 'D5'], [13, 'E5']],
          [[2, 'G5'], [5, 'D5'], [8, 'B4'], [11, 'D5'], [13, 'G5']],
        ],
        (t, m) => k.note(t, m, 1.5, { gain: 0.13, cutoff: 900, sweep: 2400, sweepTime: 0.1, q: 1.6, decay: 0.1, sustain: 0.25, release: 0.1, dest: pluck })
      );
    },
  },

  // ----------------------------------------------------------------------------------- boom bap
  boombap: {
    label: 'Boom bap',
    kit: { swing: 0.28, lid: 9000, bright: -11.5, tone: 2.1, pump: 0.15, pumpRelease: 0.25, echoFeedback: 0.28, room: 0.8 },
    play(k) {
      k.crackle({ gain: 0.16, clicks: 110 });
      k.pattern(bars('x... ...- ..x. ....', 'x..o .... ..x. ....', 'x... ...- ..x. ....', 'x..o .... .ox. ....'), (t, v) =>
        k.kick(t, { gain: 0.95 * v, from: 130, to: 52, sweep: 0.08, decay: 0.25, click: 0.2, drive: 0.2 })
      );
      k.pattern(bars('.... x... .... x...', '.... x... .... x..-', '.... x... .... x...', '.... x... .... x.-.'), (t, v) =>
        k.snare(t, { gain: 0.64 * v, tone: 178, decay: 0.2, body: 0.75 })
      );
      k.pattern('x.o- x.o- x.o- x.o-', (t, v) => k.hat(t, { gain: 0.16 * v, decay: 0.04 }));

      const bass = k.channel({ dest: k.low });
      riff(
        k,
        [[0, 0, 2.5], [3, 0, 1], [7, 1, 1], [10, 2, 2.5], [14, 3, 1.5]],
        [['C2', 'E2', 'G2', 'E2'], ['D2', 'F2', 'A2', 'F2'], ['E2', 'G2', 'B2', 'G2'], ['G2', 'D2', 'G2', 'B1']],
        (t, m, len) => k.note(t, m, len, { type: 'triangle', gain: 0.6, cutoff: 420, sweep: 500, sweepTime: 0.06, octave: 0.25, attack: 0.006, decay: 0.18, sustain: 0.5, release: 0.06, dest: bass })
      );

      const piano = k.channel({ pan: -0.15, width: 0.35, room: 0.3, lowpass: 4200 });
      comp(k, [[0, 3], [6, 2, 0.8], [11, 1.5, 0.7]], ['G3 B3 C4 E4', 'A3 C4 D4 F4', 'G3 B3 D4 E4', 'B3 D4 E4 G4'], (t, notes, len, v) =>
        k.keys(t, notes, len, { gain: 0.3 * v, bright: 0.9, dest: piano })
      );

      // vibraphone, climbing a step with every bar
      const vibes = k.channel({ pan: 0.22, width: 0.45, echo: 0.26, room: 0.4 });
      part(
        k,
        [
          [[0, 'G5'], [3, 'E5'], [6, 'C5'], [10, 'E5'], [12, 'G5']],
          [[0, 'A5'], [3, 'F5'], [6, 'D5'], [10, 'F5'], [12, 'A5']],
          [[0, 'B5'], [3, 'G5'], [6, 'E5'], [10, 'G5'], [12, 'B5']],
          [[0, 'D6'], [3, 'B5'], [6, 'G5'], [10, 'E5'], [12, 'D5'], [14, 'B4']],
        ],
        (t, m) => k.struck(t, m, { gain: 0.17, ring: 0.95, partials: VIBES, dest: vibes })
      );
    },
  },

  // ----------------------------------------------------------------------------------- amapiano
  afro: {
    label: 'Amapiano',
    kit: { swing: 0.08, pump: 0.2, pumpRelease: 0.2, echoFeedback: 0.32, room: 0.9 },
    play(k) {
      k.pattern('x... x... x... x...', (t) => k.kick(t, { gain: 0.8, from: 120, to: 50, sweep: 0.07, decay: 0.22, click: 0.15 }));
      k.pattern('x-o- x-o- x-o- x-o-', (t, v) => k.shaker(t, { gain: 0.17 * v }));
      k.pattern('x..x ..x. ..x. x...', (t) => k.knock(t, { gain: 0.26, tone: 1700, decay: 0.03 }));
      k.pattern('.... x... .... x...', (t) => k.clap(t, { gain: 0.26, decay: 0.12 }));
      const conga = k.channel({ dest: k.drums, pan: -0.35, width: 0.2, room: 0.2 });
      k.pattern('..o. .x.. o..x ..o.', (t, v) => k.knock(t, { gain: 0.3, tone: v === 1 ? 300 : 215, drop: 1.35, decay: 0.12, click: 0.15, dest: conga }));

      // the log drum: a pitched, punchy bass that carries the rhythm
      const log = k.channel({ dest: k.low });
      riff(
        k,
        [[0, 0, 2.2, 0.6], [3, 0, 2], [6, 0, 1.5], [10, 1, 1.2], [11, 0, 2], [14, 2, 1.5]],
        [['C2', 'G2', 'E2'], ['F2', 'C3', 'E2'], ['A2', 'E3', 'G2'], ['G2', 'D3', 'B2']],
        (t, m, len, bar, step, vel = 1) => k.boom(t, m, len, { gain: 0.6 * vel, drive: 0.65, tone: 0.4, slideFrom: m + 9, slideTime: 0.035, decayShape: 0.7, dest: log })
      );

      const keys = k.channel({ pan: 0.12, width: 0.4, room: 0.35, echo: 0.12 });
      comp(k, [[0, 5], [6, 3, 0.8], [11, 4, 0.8]], ['B3 D4 E4 G4', 'A3 C4 E4 F4', 'G3 C4 E4 G4', 'G3 B3 D4 G4'], (t, notes, len, v) =>
        k.keys(t, notes, len, { gain: 0.32 * v, bright: 2.6, dest: keys })
      );

      const pad = k.channel({ pan: 0.25, width: 0.8, room: 0.35, highpass: 300 });
      comp(k, [[0, 15.5]], ['E4 G4 B4', 'F4 A4 C5', 'E4 A4 C5', 'D4 G4 B4'], (t, notes, len) =>
        k.note(t, notes, len, { detune: 16, gain: 0.085, attack: 0.3, decay: 1, sustain: 0.8, cutoff: 1000, release: 0.3, dest: pad })
      );

      // and a marimba, because of course
      const marimba = k.channel({ pan: -0.22, width: 0.3, echo: 0.3, room: 0.3 });
      part(
        k,
        [
          [[0, 'E5'], [2, 'G5'], [3, 'A5'], [6, 'G5'], [8, 'E5'], [10, 'D5'], [11, 'C5'], [14, 'D5']],
          [[0, 'C5'], [2, 'F5'], [3, 'A5'], [6, 'F5'], [8, 'C5'], [10, 'A4'], [11, 'C5'], [14, 'F5']],
          [[0, 'E5'], [2, 'A5'], [3, 'C6'], [6, 'A5'], [8, 'E5'], [10, 'C5'], [11, 'E5'], [14, 'A5']],
          [[0, 'D5'], [2, 'G5'], [3, 'B5'], [6, 'G5'], [8, 'D5'], [10, 'B4'], [11, 'D5'], [14, 'G5']],
        ],
        (t, m) => k.struck(t, m, { gain: 0.28, ring: 0.5, partials: WOOD, dest: marimba })
      );
    },
  },
};

export const styleLabel = (track) => (STYLES[track] || STYLES.house).label;
