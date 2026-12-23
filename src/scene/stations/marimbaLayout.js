import { clamp, lerp, midiToFreq } from '../../utils/math.js';

// The keyboard of a five-octave concert marimba, C2 to C7, measured in metres in the instrument's
// own frame: +X runs from the low notes to the high notes, +Z points at the player.
// Naturals are the row nearest the player; accidentals sit behind them, raised, as on the real
// instrument.

export const LOW = 36; // C2
export const HIGH = 96; // C7
export const NAT_TOP = 0.9; // height of the playing surface above the stage floor
export const ACC_TOP = 0.932;
export const BAR_THICK = 0.022;
export const NODE = 0.224; // the cord runs through each bar this far in from either end

const GAP = 0.011;
const NAT_Z0 = 0.006; // far end of the naturals
const ACC_Z1 = 0.02; // near end of the accidentals (they overlap the naturals slightly)
const ACCIDENTALS = new Set([1, 3, 6, 8, 10]);

export const isAccidental = (midi) => ACCIDENTALS.has(midi % 12);

function build() {
  const naturals = [];
  for (let m = LOW; m <= HIGH; m++) if (!isAccidental(m)) naturals.push(m);
  const n = naturals.length;
  const widths = naturals.map((_, i) => lerp(0.071, 0.041, i / (n - 1)));
  const width = widths.reduce((a, b) => a + b, 0) + GAP * (n - 1);
  const lengthAt = (x) => lerp(0.54, 0.2, (x + width / 2) / width);

  const slot = {};
  let cursor = -width / 2;
  naturals.forEach((m, i) => {
    slot[m] = { x: cursor + widths[i] / 2, w: widths[i] };
    cursor += widths[i] + GAP;
  });

  const bars = [];
  for (let m = LOW; m <= HIGH; m++) {
    const k = (m - LOW) / (HIGH - LOW);
    let bar;
    if (!isAccidental(m)) {
      const { x, w } = slot[m];
      const len = lengthAt(x);
      bar = { midi: m, acc: false, x, w, len, z0: NAT_Z0, z1: NAT_Z0 + len, top: NAT_TOP };
    } else {
      const a = slot[m - 1];
      const b = slot[m + 1];
      const x = (a.x + a.w / 2 + b.x - b.w / 2) / 2;
      const len = lengthAt(x) * 0.97;
      bar = { midi: m, acc: true, x, w: Math.min(a.w, b.w) * 0.96, len, z0: ACC_Z1 - len, z1: ACC_Z1, top: ACC_TOP };
    }
    bar.index = m - LOW;
    bar.k = k;
    bar.zc = (bar.z0 + bar.z1) / 2;
    // Resonator tube under the bar. A quarter wavelength of the note, within reason; the row the
    // audience sees is finished as an arch, long at both ends, the way the real ones are built.
    const t = (bar.x + width / 2) / width;
    const acoustic = clamp(85.75 / midiToFreq(m), 0.05, 0.7);
    const arch = 0.1 + 0.5 * Math.pow(clamp((t - 0.4) / 0.6, 0, 1), 1.7);
    bar.tube = { r: Math.min(bar.w * 0.47, 0.031), len: bar.acc ? Math.max(acoustic, arch) : acoustic };
    bars.push(bar);
  }

  // Lines the cords (and the rails under them) follow: [xLow, zLow, xHigh, zHigh].
  const lowX = -width / 2;
  const highX = width / 2;
  const natLine = (q) => [lowX, NAT_Z0 + q * lengthAt(lowX), highX, NAT_Z0 + q * lengthAt(highX)];
  const accLine = (q) => [lowX, ACC_Z1 - q * lengthAt(lowX) * 0.97, highX, ACC_Z1 - q * lengthAt(highX) * 0.97];
  const cords = [
    { line: natLine(NODE), y: NAT_TOP },
    { line: natLine(1 - NODE), y: NAT_TOP },
    { line: accLine(NODE), y: ACC_TOP },
    { line: accLine(1 - NODE), y: ACC_TOP },
  ];

  return {
    bars,
    width,
    lengthAt,
    cords,
    nearLow: NAT_Z0 + lengthAt(lowX),
    nearHigh: NAT_Z0 + lengthAt(highX),
    farLow: ACC_Z1 - lengthAt(lowX) * 0.97,
    farHigh: ACC_Z1 - lengthAt(highX) * 0.97,
  };
}

export const KEYBOARD = build();
export const barFor = (midi) => KEYBOARD.bars[midi - LOW] || null;

// Which bar does a ray land on? `o` and `d` are the ray's origin and direction in the
// instrument's frame. The raised accidentals are tested first because they are nearer the eye.
export function pickBar(o, d) {
  if (d.y > -1e-4) return null;
  for (let pass = 0; pass < 2; pass++) {
    const acc = pass === 0;
    const t = ((acc ? ACC_TOP : NAT_TOP) - o.y) / d.y;
    if (t <= 0) continue;
    const x = o.x + d.x * t;
    const z = o.z + d.z * t;
    let best = null;
    let bestGap = 0.007; // how far outside a bar's edge still counts
    for (let i = 0; i < KEYBOARD.bars.length; i++) {
      const b = KEYBOARD.bars[i];
      if (b.acc !== acc || z < b.z0 - 0.008 || z > b.z1 + 0.008) continue;
      const gap = Math.abs(x - b.x) - b.w / 2;
      if (gap < bestGap) {
        bestGap = gap;
        best = b;
      }
    }
    if (best) return { bar: best, x, z, pos: clamp(Math.abs(z - best.zc) / (best.len / 2), 0, 1) };
  }
  return null;
}

// Where a ray crosses the plane of the natural bars (used to float the mallets under the pointer).
export function planePoint(o, d, out) {
  if (d.y > -1e-4) return null;
  const t = (NAT_TOP - o.y) / d.y;
  out.x = o.x + d.x * t;
  out.z = o.z + d.z * t;
  return out;
}
