import { create } from 'zustand';

// App-level state that React components care about. Anything that changes every frame
// (camera position, platter angles, fader values while dragging) lives in plain objects instead.

const prefersReducedMotion =
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export const useStore = create((set, get) => ({
  phase: 'gate', // 'gate' (ticket screen) -> 'live'
  view: 'walk', // where the visitor is or is heading: 'walk' | 'dj' | 'marimba'
  arrived: true, // false while the camera is travelling between places
  chapter: 0,
  near: null, // 'dj' | 'marimba' when close enough to step up
  sound: true,
  quality: 'high', // 'high' | 'low'
  programOpen: false,
  moved: false,
  touch: false,
  reducedMotion: !!prefersReducedMotion,
  webglFailed: false,
  art: 0, // goes up when everything painted with text has to be painted again (fonts that arrived late)

  // DJ booth (mirrors of the audio engine, for the UI)
  decks: [
    { project: 0, playing: false, ready: false },
    { project: 1, playing: false, ready: false },
  ],
  activeDeck: 0,
  djProject: 0, // the record the liner notes are showing
  djMixing: false, // true while one record is being faded into the next

  // Marimba
  encoreStep: 0,
  ovation: false,
  marimbaOctave: 0,

  enter: (withSound) => set({ phase: 'live', sound: withSound }),
  setView: (view) => {
    if (get().view === view) return;
    set({ view, arrived: false, near: null });
  },
  setArrived: (arrived) => set({ arrived }),
  setChapter: (chapter) => get().chapter !== chapter && set({ chapter }),
  setNear: (near) => get().near !== near && set({ near }),
  setSound: (sound) => set({ sound }),
  toggleSound: () => set({ sound: !get().sound }),
  setQuality: (quality) => get().quality !== quality && set({ quality }),
  setProgramOpen: (programOpen) => set({ programOpen }),
  markMoved: () => !get().moved && set({ moved: true }),
  setTouch: (touch) => get().touch !== touch && set({ touch }),
  repaintArt: () => set({ art: get().art + 1 }),
  patchDeck: (i, patch) => {
    const decks = get().decks.slice();
    decks[i] = { ...decks[i], ...patch };
    set({ decks });
  },
  setActiveDeck: (activeDeck) => get().activeDeck !== activeDeck && set({ activeDeck }),
  setDjProject: (djProject) => get().djProject !== djProject && set({ djProject }),
  setDjMixing: (djMixing) => get().djMixing !== djMixing && set({ djMixing }),
  setEncore: (encoreStep, ovation) => set({ encoreStep, ovation }),
  setMarimbaOctave: (marimbaOctave) => get().marimbaOctave !== marimbaOctave && set({ marimbaOctave }),
}));

// Handy outside React (audio engine, pointer handlers).
export const getState = () => useStore.getState();
