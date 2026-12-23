import { BPM, BARS, LOOP_BEATS, LOOP_SECONDS, loopLength } from './tempo.js';

// Every record in the DJ booth is a four-bar loop written in code (styles.js) and turned into
// sound by a small software studio (synth.js). No audio files are downloaded.
//
// All loops share one tempo and one key (C major / A minor) and follow the same shape of chord
// changes, so any two records can be mixed into each other and stay in tune and in time.
//
// The studio runs in a background worker, so pressing a record never makes the hall stutter.
// If the browser cannot start the worker, the record is pressed on the main thread instead.

export { BPM, BARS, LOOP_BEATS, LOOP_SECONDS, loopLength };

const KEEP = 6; // records kept in memory (each is about 3 MB)

let worker = null;
let workerFailed = false;
let nextId = 1;
const waiting = new Map();
const cache = new Map();

async function pressHere(style, sampleRate) {
  const { renderStyle } = await import('./synth.js');
  return renderStyle(style, sampleRate);
}

function startWorker() {
  if (worker || workerFailed) return worker;
  try {
    const w = new Worker(new URL('./loopWorker.js', import.meta.url), { type: 'module' });
    w.onmessage = (e) => {
      const { id, error, ...loop } = e.data;
      const job = waiting.get(id);
      if (!job) return;
      waiting.delete(id);
      if (error) job.reject(new Error(error));
      else job.resolve(loop);
    };
    w.onerror = () => {
      // the worker could not load: do the outstanding work, and everything after it, right here
      workerFailed = true;
      worker = null;
      w.terminate();
      const jobs = [...waiting.values()];
      waiting.clear();
      jobs.forEach((job) => pressHere(job.style, job.sampleRate).then(job.resolve, job.reject));
    };
    worker = w;
  } catch {
    workerFailed = true;
    worker = null;
  }
  return worker;
}

function press(style, sampleRate) {
  const w = startWorker();
  if (!w) return pressHere(style, sampleRate);
  return new Promise((resolve, reject) => {
    const id = nextId++;
    waiting.set(id, { resolve, reject, style, sampleRate });
    w.postMessage({ id, style, sampleRate });
  });
}

// Resolves to { left, right, peaks, length }: the two channels, and an outline of the waveform.
export function getLoop(style, sampleRate) {
  const key = `${style}@${sampleRate}`;
  let loop = cache.get(key);
  if (loop) {
    // move it to the back of the queue: it was just used
    cache.delete(key);
    cache.set(key, loop);
    return loop;
  }
  loop = press(style, sampleRate);
  loop.catch(() => cache.delete(key));
  cache.set(key, loop);
  if (cache.size > KEEP) cache.delete(cache.keys().next().value);
  return loop;
}
