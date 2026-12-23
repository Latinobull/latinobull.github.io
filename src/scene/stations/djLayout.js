// Measurements of the DJ booth, in metres, in the booth's own frame:
// +X is the DJ's right, +Z points at the DJ, the audience is toward -Z. The stage floor is y = 0.
//
// Both the 3D model and the pointer handling read from here, so what you see is what you can grab.

export const TABLE = { top: 0.92, halfW: 0.8, zFar: -0.47, zNear: 0.44 };

// ---- turntables --------------------------------------------------------------------------------
export const DECK = {
  x: [-0.5, 0.5], // deck A on the left, deck B on the right
  z: -0.03,
  w: 0.46,
  d: 0.4,
  h: 0.085,
  platter: { x: -0.045, z: 0, r: 0.172 }, // measured from the middle of the deck
  record: 0.15,
  label: 0.052,
  button: { x: -0.183, z: 0.164, w: 0.062, d: 0.04 }, // start / stop
  pitch: { x: 0.186, z: 0.078, travel: 0.13 }, // slides along z; toward the DJ is faster
  pivot: { x: 0.165, z: -0.155 }, // tonearm
  arm: 0.225, // pivot to stylus
  grooveOuter: 0.143,
  grooveInner: 0.07,
};
export const DECK_TOP = TABLE.top + DECK.h;
export const PLATTER_TOP = DECK_TOP + 0.02;
export const RECORD_TOP = PLATTER_TOP + 0.006;

// ---- mixer ---------------------------------------------------------------------------------------
export const MIXER = {
  z: -0.03,
  w: 0.44,
  d: 0.48,
  h: 0.095,
  channelX: [-0.125, 0.125],
  knobs: [
    // measured from the middle of the mixer
    { band: 'high', z: -0.185, label: 'HIGH' },
    { band: 'mid', z: -0.125, label: 'MID' },
    { band: 'low', z: -0.065, label: 'LOW' },
    { band: 'filter', z: 0.0, label: 'FILTER' },
  ],
  knobR: 0.022,
  fader: { z: 0.092, travel: 0.085 }, // channel volume; away from the DJ is louder
  cross: { z: 0.2, travel: 0.16 },
  vu: { x: [-0.034, 0.034], z0: -0.047, pitch: 0.0142, count: 12 }, // LEDs, the first one nearest the DJ
  beat: { z: -0.018, pitch: 0.02 },
};
export const MIXER_TOP = TABLE.top + MIXER.h;
export const KNOB_TOP = MIXER_TOP + 0.03;
export const CAP_TOP = MIXER_TOP + 0.02;

// ---- the two big buttons in front of the mixer ---------------------------------------------------
export const PADS = { z: 0.335, x: [-0.108, 0.108], w: 0.19, d: 0.085, top: TABLE.top + 0.03 };

// ---- the sleeves standing behind the decks ----------------------------------------------------------
export const SLEEVE = { size: 0.3, z: -0.325, lean: 0.42, base: TABLE.top + 0.012 };

export const knobAngle = (v) => (v - 0.5) * Math.PI * 1.5; // 270 degrees of travel

// Where the stylus sits, as an angle of the tonearm at its pivot (see DJBooth.jsx).
export function armAngle(progress) {
  const { pivot, platter, arm, grooveOuter, grooveInner } = DECK;
  const dx = platter.x - pivot.x;
  const dz = platter.z - pivot.z;
  const dist = Math.hypot(dx, dz);
  const r = grooveOuter + (grooveInner - grooveOuter) * progress;
  const inner = Math.acos(Math.min(1, Math.max(-1, (dist * dist + arm * arm - r * r) / (2 * dist * arm))));
  return Math.atan2(dz, dx) - inner; // direction of the arm, measured from +X toward +Z
}

// ---- what is under the pointer? ------------------------------------------------------------------
// `o` and `d` are the pointer's ray in the booth's frame. Controls sit at different heights, so
// each one is tested where the ray crosses its own height; the nearest hit wins.

const HIT = { knob: 0.031, slider: 0.034, sliderEnd: 0.03 };

export function pick(o, d, out = {}) {
  out.type = null;
  if (d.y > -0.02) return out;
  let best = Infinity;
  const at = (y) => {
    const t = (y - o.y) / d.y;
    pick.x = o.x + d.x * t;
    pick.z = o.z + d.z * t;
    return t;
  };
  const take = (t, type, deck, extra) => {
    if (t > 0 && t < best) {
      best = t;
      out.type = type;
      out.deck = deck;
      out.band = extra;
      out.x = pick.x;
      out.z = pick.z;
    }
  };

  for (let i = 0; i < 2; i++) {
    const dx = DECK.x[i];
    // the record
    let t = at(RECORD_TOP);
    if (Math.hypot(pick.x - dx - DECK.platter.x, pick.z - DECK.z - DECK.platter.z) < DECK.platter.r) take(t, 'platter', i);
    // start / stop
    t = at(DECK_TOP + 0.012);
    if (Math.abs(pick.x - dx - DECK.button.x) < DECK.button.w / 2 + 0.008 && Math.abs(pick.z - DECK.z - DECK.button.z) < DECK.button.d / 2 + 0.008) take(t, 'play', i);
    // pitch
    t = at(DECK_TOP + 0.02);
    if (Math.abs(pick.x - dx - DECK.pitch.x) < HIT.slider && Math.abs(pick.z - DECK.z - DECK.pitch.z) < DECK.pitch.travel / 2 + HIT.sliderEnd) take(t, 'pitch', i);

    // mixer channel
    const cx = MIXER.channelX[i];
    t = at(KNOB_TOP);
    for (const k of MIXER.knobs) {
      if (Math.hypot(pick.x - cx, pick.z - MIXER.z - k.z) < HIT.knob) take(t, 'knob', i, k.band);
    }
    t = at(CAP_TOP);
    if (Math.abs(pick.x - cx) < HIT.slider && Math.abs(pick.z - MIXER.z - MIXER.fader.z) < MIXER.fader.travel / 2 + HIT.sliderEnd) take(t, 'fader', i);

    // previous / next
    t = at(PADS.top);
    if (Math.abs(pick.x - PADS.x[i]) < PADS.w / 2 && Math.abs(pick.z - PADS.z) < PADS.d / 2) take(t, 'pad', i);

    // the sleeve behind the deck: a leaning plane
    const ny = Math.sin(SLEEVE.lean);
    const nz = Math.cos(SLEEVE.lean); // the sleeve faces the DJ and a little upward
    const denom = d.y * ny + d.z * nz;
    if (denom < -1e-4) {
      const ts = ((SLEEVE.base - o.y) * ny + (SLEEVE.z - o.z) * nz) / denom;
      const hx = o.x + d.x * ts;
      const hy = o.y + d.y * ts;
      const hz = o.z + d.z * ts;
      const up = (hy - SLEEVE.base) * nz - (hz - SLEEVE.z) * ny; // distance up the sleeve from its lower edge
      if (Math.abs(hx - dx) < SLEEVE.size / 2 && up > 0 && up < SLEEVE.size) {
        pick.x = hx;
        pick.z = hz;
        take(ts, 'sleeve', i);
      }
    }
  }

  const t = at(CAP_TOP);
  if (Math.abs(pick.x) < MIXER.cross.travel / 2 + HIT.sliderEnd && Math.abs(pick.z - MIXER.z - MIXER.cross.z) < HIT.slider) take(t, 'cross', -1);
  return out;
}

// Where the pointer's ray crosses a given height (for dragging sliders and records).
export function rayAt(o, d, y, out) {
  const t = d.y < -1e-4 ? (y - o.y) / d.y : 0;
  out.x = o.x + d.x * t;
  out.z = o.z + d.z * t;
  return out;
}
