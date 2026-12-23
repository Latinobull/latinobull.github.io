import { renderStyle } from './synth.js';

// Presses records off the main thread, so the hall never stutters while a beat is being made.

self.onmessage = (e) => {
  const { id, style, sampleRate } = e.data;
  try {
    const loop = renderStyle(style, sampleRate);
    self.postMessage({ id, ...loop }, [loop.left.buffer, loop.right.buffer, loop.peaks.buffer]);
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message ? err.message : err) });
  }
};
