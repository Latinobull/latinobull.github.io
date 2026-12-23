// How hard the hall works the graphics chip.
//
// Two levels. `high` is for real graphics cards: shadows, a polished floor that reflects, and
// multisampled edges. `low` is for the built-in graphics of most laptops and for phones: none of
// those, with a cheap smoothing pass over the finished picture instead.
//
// Within a level the picture's resolution (as a multiple of CSS pixels) moves to hold the frame
// rate. It starts with as many pixels as `budget` allows, which is about what the slowest chip of
// that level draws smoothly, and the Governor in Experience.jsx takes it from there: up to the
// screen's own resolution on a faster chip, down as far as `floor` pixels on a slower one.

const TIERS = {
  high: { budget: 4.6e6, touchBudget: 2.4e6, floor: Infinity, most: 1.75 },
  low: { budget: 1.15e6, touchBudget: 1.0e6, floor: 0.55e6, most: 2 },
};

export const SLOW_FPS = 48; // below this the picture gets coarser
export const FAST_SHARE = 0.92; // of the screen's refresh rate: at or above this there is room for a finer one

// Energy savers, phones in low power mode and some screens hold every page at this frame rate.
// That is not a slow graphics chip, and no amount of coarsening would make it faster.
export const HELD_FPS = 30;

const device = () => (typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1);

// What the Governor (Experience.jsx) starts from. `dpr`, `min` and `max` are filled in from
// dprRange() whenever the window, the screen or the level changes.
export function governorState() {
  return {
    dpr: 1,
    min: 1,
    max: 1,
    ceiling: Infinity, // a finer picture than this was tried and was too much...
    until: 0, // ...so leave it alone until the clock reaches this
    clock: 0, // seconds of measuring so far
    probe: 0, // the resolution to go back to while a finer one is on trial
    good: 0, // fast windows in a row
    refresh: 60, // the best frame rate seen: the screen's own, near enough
    held: 0, // the frame rate the browser is holding the page at, once that has been found out
    test: null, // a quarter-size picture is on screen to find that out: { from, fps }
    testedAt: -Infinity,
    crawl: 0, // very long frames lately (see governorCrawl)
  };
}

// A frame longer than this is not counted towards a frame rate.
export const LONG_FRAME = 0.25;

// Called for every frame, with how long it took. One very long frame is a tab coming back from
// the background or a stall while something loads, and says nothing about the machine. A run of
// them, a second or more of the hall moving in jerks, is a machine that cannot keep up at all,
// and waiting for a steady second to measure would mean waiting for ever: give up the extras now,
// or on the light level go straight to the coarsest picture. Four good frames forgive a long one.
export function governorCrawl(g, dt, quality) {
  if (dt <= LONG_FRAME) {
    g.crawl = Math.max(0, g.crawl - 0.25);
    return null;
  }
  g.crawl += 1;
  if (g.crawl < 6) return null;
  g.crawl = 0;
  if (quality === 'high') return { quality: 'low' };
  if (g.dpr <= g.min + 0.01) return null;
  g.ceiling = g.dpr;
  g.until = g.clock + 60;
  g.dpr = g.min;
  g.good = 0;
  g.probe = 0;
  g.test = null;
  return { dpr: g.min, settle: 1.5 };
}

// One step of the Governor: `fps` is what the last second or so measured, and `busy` the share of
// that time the page itself spent working on its frames (0 to 1). Changes `g`, and says
// what to do about it: { dpr, settle } for a new resolution (then wait `settle` seconds before
// measuring again), { quality: 'low' } to give up the extras, or null to leave things alone.
//
// Slow frames normally mean the chip is drawing too many pixels, so the picture gets coarser, and
// when it cannot get any coarser the extras go. The exception is a page held at 30 frames a
// second by the browser. Such a page sits idle for most of every frame, which one that is short
// of processor does not. So before acting on a frame rate that sits right there, on a page that
// is idle more than half the time, the picture is shown at a quarter of its pixels for a moment:
// a graphics chip that was struggling speeds up, and a page that is being held does not. A held
// page keeps its resolution and its level.
export function governorStep(g, fps, quality, busy = 0) {
  if (g.held && fps > g.held * 1.25) g.held = 0; // whatever held it has let go
  g.refresh = Math.max(g.refresh, Math.min(fps, 144));
  const fast = fps >= (g.held || Math.min(g.refresh, 75)) * FAST_SHARE;
  const slow = fps < (g.held ? g.held * 0.8 : SLOW_FPS);
  const to = (next, settle) => {
    g.dpr = next;
    g.good = 0;
    return { dpr: next, settle };
  };

  if (g.test) {
    const { from, fps: before } = g.test;
    g.test = null;
    g.testedAt = g.clock;
    if (fps < before * 1.08) g.held = fps;
    return to(from, 1.5);
  }
  if (g.probe) {
    // just tried a finer picture: keep it only if it runs as well as the one before
    if (fast) {
      g.probe = 0;
      return null;
    }
    g.ceiling = g.dpr;
    g.until = g.clock + 60;
    const back = g.probe;
    g.probe = 0;
    return to(back, 1.5);
  }
  if (slow) {
    const next = Math.max(g.min, g.dpr * (fps < 26 ? 0.74 : 0.87));
    const coarser = next < g.dpr - 0.01;
    if (!coarser && quality !== 'high') return null; // nothing left to give up
    if (Math.abs(fps - HELD_FPS) <= 2.5 && busy < 0.5 && g.clock - g.testedAt > 45) {
      g.test = { from: g.dpr, fps };
      return to(Math.max(0.3, g.dpr * 0.5), 0.8);
    }
    if (coarser) {
      g.ceiling = g.dpr;
      g.until = g.clock + 20;
      return to(next, 1);
    }
    return { quality: 'low' };
  }
  if (!fast) {
    g.good = 0;
    return null;
  }
  g.good += 1;
  if (g.good < 3) return null;
  const next = Math.min(g.max, g.dpr * 1.13);
  if (next > g.dpr + 0.01 && (next < g.ceiling - 0.01 || g.clock > g.until)) {
    g.probe = g.dpr;
    return to(next, 1);
  }
  g.good = 0;
  return null;
}

// The range the resolution may move in for a canvas of this size, and where it starts.
export function dprRange(quality, width, height, touch) {
  const tier = TIERS[quality] || TIERS.low;
  const area = Math.max(1, width * height);
  // never finer than the screen
  const max = Math.max(1, Math.min(device(), tier.most));
  // never coarser than CSS pixels, except on a large canvas, and then not below `floor` pixels
  const min = Math.min(max, Math.max(0.6, Math.min(1, Math.sqrt(tier.floor / area))));
  const start = Math.max(min, Math.min(max, Math.sqrt((touch ? tier.touchBudget : tier.budget) / area)));
  return { min, max, start };
}

// The name the graphics driver gives itself, or '' when the browser will not say.
export function gpuName(gl) {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
  } catch {
    return '';
  }
}

// Software renderers, the graphics built into Intel and AMD processors, and phone chips start on
// the light level. Anything else gets the full one, and is moved down if it cannot keep up.
export function isModestGpu(name, touch) {
  if (!name) return touch;
  if (/swiftshader|llvmpipe|software|basic render/i.test(name)) return true;
  if (/intel/i.test(name) && !/\barc\b/i.test(name)) return true;
  if (/radeon(\(tm\))?( vega \d+| r\d)? graphics/i.test(name)) return true;
  if (/mali|adreno|powervr|videocore|tegra/i.test(name)) return true;
  if (/apple/i.test(name) && touch) return true;
  return false;
}
