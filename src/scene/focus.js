import { STATIONS } from './layout.js';
import { clamp } from '../utils/math.js';

// When the visitor stands at an instrument, a printed panel (liner notes or sheet music) takes
// part of the screen. These helpers say which part is left for the instrument, so the camera can
// centre it there and step back until it fits. The panel's CSS reads the same numbers.

const STEP_BACK_MAX = 2.6;
const MARGIN = 0.94; // keep the instrument this far inside the edges of the free area
const TOP_BAR = 60; // the name and the menu along the top
const TOP_ROW = 44; // on small screens, the row under it: 'Step back' and the slide control
const TOUCH_NEAR = 0.62; // on touch screens the camera may come this much closer than designed
const TOUCH_SLACK = 1.3; // ...but only when fitting everything would shrink the controls by more than this

export function focusFrame(view, W, H) {
  if (view !== 'dj' && view !== 'marimba') return { w: W, h: H, side: null, panel: 0, top: 0 };
  // tall or very small windows get a sheet along the bottom; everything else a panel on the right
  const narrow = W / H < 1.08 || W < 620;
  if (narrow) {
    const panel = Math.round(H * 0.38);
    const top = TOP_BAR + TOP_ROW;
    return { w: W, h: H - panel - top, side: 'bottom', panel, top };
  }
  const panel = Math.round(clamp(W * (view === 'dj' ? 0.34 : 0.3), 350, 480));
  return { w: W - panel, h: H - TOP_BAR, side: 'right', panel, top: TOP_BAR };
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

// How the camera frames a station in a window of W by H pixels:
//   k      how far it stands back, as a multiple of the designed distance
//   fits   whether the whole instrument is in view
//   pan    when it is not, how far (in metres) the view may slide to either side
//   shown  how many metres of the instrument are across the free area
//   offX, offY  how far to slide the picture so the instrument sits in the middle of the free area
//
// Normally the camera steps back until every point in `focus.points` is in view. `coarse` is true
// on touch screens. There the controls have to stay big enough for a finger (`focus.touchScale`,
// in pixels per metre), so the camera stays close, keeps the part you put your hands on
// (`focus.touchPoints`) in view from top to bottom, and the visitor slides the view sideways.
export function focusFit(key, W, H, coarse = false) {
  const f = STATIONS[key].focus;
  const frame = focusFrame(key, W, H);
  const tanV = Math.tan((f.fov * Math.PI) / 360);
  const limitX = tanV * (frame.w / H) * MARGIN;
  const limitY = tanV * (frame.h / H) * MARGIN;
  const forward = unit(sub(f.target, f.eye));
  const right = unit(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const back = sub(f.eye, f.target);
  const distance = Math.hypot(back[0], back[1], back[2]);

  // Where a set of points lands with the camera at k times the designed distance: how far the
  // widest one is past the side margin (in metres; negative when inside), and the lowest and highest.
  const measure = (k, points) => {
    const eye = [f.target[0] + back[0] * k, f.target[1] + back[1] * k, f.target[2] + back[2] * k];
    let over = -Infinity;
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of points) {
      const v = sub(p, eye);
      const depth = dot(v, forward);
      if (depth <= 0.05) return null;
      over = Math.max(over, Math.abs(dot(v, right)) - limitX * depth);
      const y = dot(v, up) / depth;
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
    return { over, lo, hi };
  };
  const tall = (k, points) => {
    const m = measure(k, points);
    return !!m && m.hi - m.lo <= 2 * limitY;
  };
  const inside = (k) => {
    const m = measure(k, f.points);
    return !!m && m.over <= 0 && m.hi - m.lo <= 2 * limitY;
  };
  // the smallest k between a and b that passes; b is known to pass (or is the limit)
  const least = (a, b, pass) => {
    if (pass(a)) return a;
    let lo = a;
    let hi = b;
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2;
      if (pass(mid)) hi = mid;
      else lo = mid;
    }
    return hi;
  };

  let k = least(1, STEP_BACK_MAX, inside);
  let centreOn = f.points;
  if (coarse && f.touchScale) {
    const near = Math.max(TOUCH_NEAR, H / (2 * tanV * distance * f.touchScale));
    if (k > near * TOUCH_SLACK) {
      centreOn = f.touchPoints || f.points;
      k = least(near, k, (q) => tall(q, centreOn));
    }
  }

  const all = measure(k, f.points);
  const need = all ? all.over : 0;
  const fits = need <= 0.04;
  // where the instrument has stops of its own (a deck, the mixer) and they are close, use them,
  // so that each lands in the middle of the screen
  const pan = fits ? 0 : f.panSnap && need > f.panHalf * 0.8 ? f.panHalf : Math.min(need, f.panHalf);
  const shown = (2 * tanV * distance * k * frame.w) / H;

  // centre what has to be in view between the top bar and the panel
  const m = measure(k, centreOn);
  const middle = m ? clamp((m.lo + m.hi) / 2, -tanV, tanV) : 0;
  const offX = (W - frame.w) / 2;
  const below = frame.side === 'bottom' ? frame.panel : 0; // what the panel covers at the bottom
  const offY = (below - frame.top) / 2 - (middle * H) / (2 * tanV);
  return { k, fits, pan, shown, frame, offX, offY };
}
