import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import { EffectComposer, Bloom, Vignette, ToneMapping } from '@react-three/postprocessing';
import { EffectPass, FXAAEffect, ToneMappingMode } from 'postprocessing';
import { useStore, getState } from '../state/store.js';
import { Hall } from './Hall.jsx';
import { Seats } from './Seats.jsx';
import { Stage } from './Stage.jsx';
import { Lights } from './Lights.jsx';
import { Player } from './Player.jsx';
import { EYE, START, floorY } from './layout.js';
import { rig } from './show.js';
import { gpuName, isModestGpu, dprRange, governorState, governorStep, governorCrawl, LONG_FRAME } from './quality.js';

const devComposer = (composer) => {
  window.__composer = composer;
};

function onCreated(state) {
  const { gl, scene } = state;
  scene.background = new THREE.Color('#040304');
  scene.fog = new THREE.FogExp2('#0a0507', 0.0105);
  // Normally the level was chosen before the scene was built (see App.jsx). This catches the
  // browsers that only name their graphics chip once the real context exists.
  const s = getState();
  if (s.quality === 'high' && isModestGpu(gpuName(gl.getContext()), s.touch)) s.setQuality('low');
  if (import.meta.env.DEV) {
    window.__three = state;
    window.__gl = gl;
  }
}

// Holds the frame rate by moving the picture's resolution, the one thing that can change without
// anyone noticing much. A second or so of slow frames makes it coarser. A few seconds at full speed
// let it try a finer one; if that turns out to be too much it goes back, and leaves that resolution
// alone for a while (some views cost more than others, so not for good). On the full level, when
// the coarsest picture is still slow, it gives up the extras instead. The decisions themselves are
// in governorStep (quality.js); this measures, and carries them out.
//
// The resolution itself lives in Experience and reaches the renderer as the Canvas's `dpr`, because
// the Canvas puts back whatever it was given every time it renders.
function Governor({ onDpr }) {
  const width = useThree((s) => s.size.width);
  const height = useThree((s) => s.size.height);
  const quality = useStore((s) => s.quality);
  const touch = useStore((s) => s.touch);
  const scene = useThree((s) => s.scene);
  const G = useRef({ ...governorState(), device: 0, time: 0, frames: 0, busy: 0, t0: 0, t1: 0, settle: 3, hold: false });

  // a new window size, screen or level: start again from what the pixel budget allows
  const reset = useCallback(() => {
    const g = G.current;
    const range = dprRange(quality, width, height, touch);
    g.device = window.devicePixelRatio || 1;
    g.min = range.min;
    g.max = range.max;
    g.dpr = range.start;
    g.ceiling = Infinity;
    g.probe = 0;
    g.test = null;
    g.crawl = 0;
    g.time = 0;
    g.frames = 0;
    g.busy = 0;
    g.good = 0;
    g.settle = 2.5;
    onDpr(g.dpr);
  }, [quality, width, height, touch, onDpr]);

  useEffect(() => {
    reset();
    if (import.meta.env.DEV) {
      // for testing by hand: __governor.hold = true stops it, __governor.set(1.2) forces a resolution
      window.__governor = G.current;
      G.current.set = (value) => {
        G.current.dpr = value;
        onDpr(value);
      };
    }
  }, [reset, onDpr]);

  // How long the page itself works on each frame: from the frame's first callback to the end of
  // the last drawing of the hall. A page the browser holds at a low frame rate sits idle for most
  // of every frame; one that is short of processor does not. governorStep tells them apart by it.
  useFrame(() => {
    const g = G.current;
    if (g.t0 && g.t1 > g.t0) g.busy += g.t1 - g.t0;
    g.t0 = performance.now();
    g.t1 = 0;
  }, -1000);
  useEffect(() => {
    const before = scene.onAfterRender;
    scene.onAfterRender = function onAfterRender(...args) {
      G.current.t1 = performance.now();
      return before.apply(this, args);
    };
    return () => {
      scene.onAfterRender = before;
    };
  }, [scene]);

  useFrame((_, dt) => {
    const g = G.current;
    if (g.hold) return;
    // browser zoom, or the window moved to another screen
    if ((window.devicePixelRatio || 1) !== g.device) {
      reset();
      return;
    }
    const act = (step) => {
      if (import.meta.env.DEV) (g.log ||= []).push(step) > 300 && g.log.shift();
      if (step.dpr) {
        g.settle = step.settle;
        onDpr(step.dpr);
      }
      if (step.quality) getState().setQuality(step.quality);
    };
    // A long gap is a hidden tab coming back, or one stall while something loads: not a slow chip.
    // A run of them is (governorCrawl).
    const crawl = governorCrawl(g, dt, quality);
    if (dt > LONG_FRAME) {
      g.time = 0;
      g.frames = 0;
      g.busy = 0;
      g.settle = Math.max(g.settle, 0.6);
      if (crawl) act({ ...crawl, crawl: true });
      return;
    }
    if (g.settle > 0) {
      g.settle -= dt;
      g.busy = 0;
      return;
    }
    g.clock += dt;
    g.time += dt;
    g.frames += 1;
    if (g.time < 1.2) return;
    const fps = g.frames / g.time;
    const busy = Math.min(1, g.busy / (g.time * 1000));
    g.time = 0;
    g.frames = 0;
    g.busy = 0;
    const step = governorStep(g, fps, quality, busy);
    if (step) act({ ...step, fps: +fps.toFixed(1), busy: +busy.toFixed(2) });
  });
  return null;
}

// When the hall is built again (see the key on the Canvas below), the visitor comes back where
// they were, not at the door. This notes the place as the old hall is taken down; the new Player
// picks it up.
function KeepPlace() {
  const camera = useThree((s) => s.camera);
  useEffect(
    () => () => {
      const s = getState();
      if (s.phase !== 'live') return;
      if (s.view === 'walk' && rig.mode === 'walk') {
        const heading = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
        rig.resume = { x: rig.x, z: rig.z, yaw: heading.y };
      } else rig.resume = {}; // at an instrument, or on the way to one: go straight back to it
    },
    [camera],
  );
  return null;
}

// A graphics driver can take the picture away: a driver update, a laptop switching chips, a phone
// short of memory. The browser usually hands a fresh context back. What was drawn into off-screen
// buffers (the reflections, the glow) does not come back with it, so the hall is then built again
// from scratch. If no context comes back at all, the printed program takes over.
function ContextGuard({ onRestored, onGone }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const el = gl.domElement;
    let timer = 0;
    let over = false;
    // This canvas is about to be taken down. What the clearing up would delete was made before
    // the loss and is gone already, so the context is let go first, once, which keeps the
    // browser from logging a warning for every piece.
    const retire = (lose) => {
      over = true;
      clearTimeout(timer);
      if (lose) gl.forceContextLoss();
      gl.forceContextLoss = () => {};
    };
    const lost = (e) => {
      e.preventDefault(); // without this the browser never offers a new context
      if (over) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        retire(false);
        onGone();
      }, 6000);
    };
    const restored = () => {
      if (over) return;
      retire(true);
      onRestored();
    };
    el.addEventListener('webglcontextlost', lost);
    el.addEventListener('webglcontextrestored', restored);
    return () => {
      clearTimeout(timer);
      el.removeEventListener('webglcontextlost', lost);
      el.removeEventListener('webglcontextrestored', restored);
    };
  }, [gl, onRestored, onGone]);
  return null;
}

// On the light level the glow is worked out at half size. A blur loses little by that, and it is
// a tenth of the frame on built-in graphics.
const halved = new WeakSet();
function halveBloom(bloom) {
  if (!bloom || halved.has(bloom)) return;
  halved.add(bloom);
  const setSize = bloom.setSize.bind(bloom);
  bloom.setSize = (width, height) => setSize(Math.ceil(width / 2), Math.ceil(height / 2));
  const sized = bloom.luminancePass.renderTarget;
  if (sized.width > 1) bloom.setSize(sized.width, sized.height);
}

// Edge smoothing for the light level, run over the finished picture as a pass of its own: it has
// to see the tone-mapped colours, bloom included, which it would not as one more effect in the
// pass before it.
function Smoothing() {
  const camera = useThree((s) => s.camera);
  const pass = useMemo(() => {
    const fxaa = new FXAAEffect();
    fxaa.minEdgeThreshold = 0.008;
    fxaa.maxEdgeThreshold = 0.11;
    fxaa.subpixelQuality = 0.75;
    fxaa.samples = 8;
    return new EffectPass(camera, fxaa);
  }, [camera]);
  useEffect(() => () => pass.dispose(), [pass]);
  return <primitive object={pass} dispose={null} />;
}

export function Experience({ children, onGone }) {
  const quality = useStore((s) => s.quality);
  const art = useStore((s) => s.art);
  const high = quality === 'high';
  // goes up each time the hall has to be built again on a fresh WebGL context
  const [build, setBuild] = useState(0);
  const rebuild = useCallback(() => setBuild((n) => n + 1), []);
  const [dpr, setDpr] = useState(() => dprRange(getState().quality, window.innerWidth, window.innerHeight, getState().touch).start);

  // Built once per level, so a change of resolution re-renders the Canvas and nothing inside it.
  const scene = useMemo(
    () => (
      <Suspense fallback={null}>
        {/* A tiny studio of warm panels, so brass, gold and chrome have something to reflect. */}
        <Environment resolution={256} frames={1} background={false} environmentIntensity={0.55}>
          <color attach="background" args={['#0a0607']} />
          <Lightformer form="rect" intensity={3.2} color="#ffd7a3" position={[0, 6, -8]} scale={[14, 6, 1]} />
          <Lightformer form="rect" intensity={1.6} color="#ff9b6b" position={[-9, 3, 2]} rotation-y={Math.PI / 2} scale={[10, 5, 1]} />
          <Lightformer form="rect" intensity={1.6} color="#9fc4ff" position={[9, 3, 2]} rotation-y={-Math.PI / 2} scale={[10, 5, 1]} />
          <Lightformer form="ring" intensity={5} color="#fff1d6" position={[0, 10, 4]} rotation-x={Math.PI / 2} scale={4} />
          <Lightformer form="rect" intensity={0.7} color="#7a1c2a" position={[0, 2, 12]} rotation-y={Math.PI} scale={[20, 8, 1]} />
        </Environment>

        <Hall />
        <Seats />
        <Stage reflect={high} />
        <Lights quality={quality} />
        {children}
        <Player />
        <Governor onDpr={setDpr} />
        <ContextGuard onRestored={rebuild} onGone={onGone} />
        <KeepPlace />

        {/* Edges: multisampled on the full level; on the light one, smoothed over the finished picture. */}
        <EffectComposer multisampling={high ? 4 : 0} ref={import.meta.env.DEV ? devComposer : undefined}>
          {high ? (
            <Bloom key="full" mipmapBlur luminanceThreshold={1.0} luminanceSmoothing={0.25} intensity={0.75} radius={0.72} />
          ) : (
            <Bloom key="half" ref={halveBloom} mipmapBlur levels={7} luminanceThreshold={1.0} luminanceSmoothing={0.25} intensity={0.6} radius={0.72} />
          )}
          <Vignette offset={0.22} darkness={0.72} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          {!high && <Smoothing />}
        </EffectComposer>
      </Suspense>
    ),
    [quality, high, children, rebuild, onGone],
  );

  return (
    <Canvas
      // a new key is a new canvas with everything in it built and painted again: after the picture
      // was lost, or when the fonts the signs were painted with arrived late
      key={`${build}:${art}`}
      className="stage-canvas"
      role="img"
      aria-label="A concert hall in 3D: an aisle down to a stage with a DJ booth and a marimba. Everything in it can also be reached from the menu and read in the printed program."
      shadows={high ? 'percentage' : false}
      dpr={dpr}
      gl={{ antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: import.meta.env.DEV }}
      camera={{ fov: 64, near: 0.08, far: 150, position: [START.x, floorY(START.x, START.z) + EYE, START.z] }}
      onCreated={onCreated}
    >
      {scene}
    </Canvas>
  );
}
