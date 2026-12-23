import { Component, useCallback, useEffect, useMemo, useState } from 'react';
import { useStore, getState } from './state/store.js';
import { Experience } from './scene/Experience.jsx';
import { Marimba } from './scene/stations/Marimba.jsx';
import { DJBooth } from './scene/stations/DJBooth.jsx';
import { Gate } from './ui/Gate.jsx';
import { Hud } from './ui/Hud.jsx';
import { ProgramSheet } from './ui/ProgramSheet.jsx';
import { audio } from './audio/engine.js';
import { goTo } from './ui/actions.js';
import { gpuName, isModestGpu } from './scene/quality.js';
import { forgetCoverArt } from './scene/stations/coverArt.js';

// Is there WebGL at all, and which graphics chip is behind it? Asked of a throwaway context, so
// the quality level is settled before the hall is built.
function probeGraphics() {
  try {
    const c = document.createElement('canvas');
    const options = { powerPreference: 'high-performance' };
    const gl = c.getContext('webgl2', options) || c.getContext('webgl', options);
    if (!gl) return { ok: false, name: '' };
    const name = gpuName(gl);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { ok: true, name };
  } catch {
    return { ok: false, name: '' };
  }
}

// Text painted into the 3D scene uses these fonts, so wait for them before building it, but not
// for ever: on a slow connection the hall opens after a few seconds with stand-in fonts. `soon`
// says whether the real ones made it in time, and `all` settles once they have all arrived.
const FACES = [
  '600 64px "Bodoni Moda Variable"',
  'italic 500 64px "Bodoni Moda Variable"',
  '500 24px "DM Sans Variable"',
  '700 24px "DM Sans Variable"',
  '400 24px "DM Mono"',
  '500 24px "DM Mono"',
];
function loadFonts() {
  const all = Promise.all(FACES.map((f) => document.fonts.load(f).catch(() => null))).then(() => true);
  const timeout = new Promise((resolve) => setTimeout(() => resolve(false), 3000));
  return { soon: Promise.race([all, timeout]), all };
}

class Boundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error) {
    console.error('The 3D hall failed to start:', error);
    this.props.onFail?.();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function SceneReady({ onReady }) {
  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(onReady));
    return () => cancelAnimationFrame(id);
  }, [onReady]);
  return null;
}

export default function App() {
  const [fontsReady, setFontsReady] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const graphics = useMemo(probeGraphics, []);
  const webgl = graphics.ok;
  const sound = useStore((s) => s.sound);
  const phase = useStore((s) => s.phase);
  const canRun = webgl && !failed;
  // The hall stopped (an error, or the graphics driver took the picture away for good): the printed
  // program takes over, and with nothing left on screen to stop the music, the sound goes off too.
  const fail = useCallback(() => {
    setFailed(true);
    getState().setSound(false);
  }, []);

  useEffect(() => {
    const fonts = loadFonts();
    fonts.soon.then((inTime) => {
      setFontsReady(true);
      if (inTime) return;
      // The hall was painted with stand-in fonts. When the real ones are in, paint it again.
      fonts.all.then(() => {
        if (!FACES.some((f) => document.fonts.check(f))) return;
        forgetCoverArt();
        getState().repaintArt();
      });
    });
    const s = getState();
    const coarse = window.matchMedia('(pointer: coarse)');
    s.setTouch(coarse.matches);
    const onTouch = () => getState().setTouch(true);
    window.addEventListener('touchstart', onTouch, { once: true, passive: true });
    // phones, small laptops and built-in graphics start on the light version of the hall
    const phone = coarse.matches && Math.min(window.innerWidth, window.innerHeight) < 720;
    if (phone || (navigator.hardwareConcurrency || 8) <= 4 || isModestGpu(graphics.name, coarse.matches)) s.setQuality('low');
    if (window.location.hash === '#program') s.setProgramOpen(true);
    return () => window.removeEventListener('touchstart', onTouch);
  }, [graphics]);

  useEffect(() => {
    audio.setMuted(!sound);
  }, [sound]);

  // Development shortcut: /?skipgate walks straight in (without sound) so pages can be checked fast.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    window.__store = useStore;
    window.__audio = audio;
    if (sceneReady && new URLSearchParams(window.location.search).has('skipgate')) getState().enter(false);
  }, [sceneReady]);

  // Deep links: /#projects and /#contact walk you straight there once you are inside.
  useEffect(() => {
    if (phase !== 'live') return undefined;
    const hash = window.location.hash;
    const target = hash === '#projects' ? 'dj' : hash === '#contact' ? 'marimba' : null;
    if (!target) return undefined;
    const id = setTimeout(() => goTo(target), 900);
    return () => clearTimeout(id);
  }, [phase]);

  return (
    <div className="app">
      {canRun && fontsReady && (
        <Boundary onFail={fail}>
          <Experience onGone={fail}>
            <DJBooth />
            <Marimba />
            <SceneReady onReady={() => setSceneReady(true)} />
          </Experience>
        </Boundary>
      )}
      {canRun && <Hud />}
      {canRun && <Gate sceneReady={sceneReady} />}
      <ProgramSheet standalone={!canRun} />
      <div id="fade" className="fade" aria-hidden="true" />
    </div>
  );
}
