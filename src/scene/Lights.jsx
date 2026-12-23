import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Sparkles } from '@react-three/drei';
import { getState } from '../state/store.js';
import { damp } from '../utils/math.js';
import { glow, dimMatte } from './materials.js';
import { show } from './show.js';
import { STAGE, STATIONS } from './layout.js';

// The lighting rig. Reads the "lighting desk" in show.js every frame and drives the real lights,
// the glowing lamps, and the visible beams.
//
// Every real light is paid for on every pixel, whether it is bright or switched off, and on a
// laptop's built-in graphics that is most of the cost of a frame. So the rig is small and nothing
// in it is ever idle: one lamp for the house, a key light on each instrument, and two washes over
// the stage that swing out over the seats and become the colour of the DJ's light show.

const beamVertex = /* glsl */ `
  varying vec3 vN;
  varying vec3 vV;
  varying float vH;
  void main() {
    vH = uv.y;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;
const beamFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uIntensity;
  varying vec3 vN;
  varying vec3 vV;
  varying float vH;
  void main() {
    float edge = pow(clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 2.2);
    float fall = pow(clamp(vH, 0.0, 1.0), 1.7);
    gl_FragColor = vec4(max(uColor * uIntensity * edge * fall, vec3(0.0)), 1.0);
  }
`;

function makeBeam(length, radius) {
  const geo = new THREE.CylinderGeometry(0.06, radius, length, 28, 1, true);
  geo.translate(0, -length / 2, 0);
  const mat = new THREE.ShaderMaterial({
    vertexShader: beamVertex,
    fragmentShader: beamFragment,
    uniforms: { uColor: { value: new THREE.Color(1, 1, 1) }, uIntensity: { value: 0 } },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

const DOWN = new THREE.Vector3(0, -1, 0);
const _dir = new THREE.Vector3();
function aim(mesh, from, to) {
  mesh.position.copy(from);
  _dir.copy(to).sub(from).normalize();
  mesh.quaternion.setFromUnitVectors(DOWN, _dir);
}

function useSpot() {
  return useMemo(() => new THREE.SpotLight(), []);
}

const SY = STAGE.y;
const DJ = STATIONS.dj.pos;
const MA = STATIONS.marimba.pos;

export function Lights({ quality }) {
  const high = quality === 'high';
  const ambient = useRef();
  const hemi = useRef();
  const chandelier = useRef();
  const under = useRef();
  const back = useRef();
  const washA = useSpot();
  const washB = useSpot();
  const djSpot = useSpot();
  const maSpot = useSpot();

  const rigData = useMemo(() => {
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const fixed = [
      // the washes: `show` is where each one swings to when the DJ's light show takes it over
      { light: washA, from: V(-5.5, 12.9, 6.5), to: V(-2.6, SY, -4.6), color: '#ffe7c8', angle: 0.56, pen: 0.75, beam: 0.0, level: 900, show: { from: V(-6.5, 11.2, -1.9), to: V(-6, 2.5, 17), angle: 0.62, pen: 0.9 } },
      { light: washB, from: V(5.5, 12.9, 6.5), to: V(2.6, SY, -4.6), color: '#ffdcb4', angle: 0.56, pen: 0.75, beam: 0.0, level: 820, show: { from: V(6.5, 11.2, -1.9), to: V(6, 2.5, 17), angle: 0.62, pen: 0.9 } },
      { light: djSpot, from: V(DJ[0] + 0.6, 11.6, -0.9), to: V(DJ[0], SY + 0.9, DJ[2]), color: '#b9d6ff', angle: 0.3, pen: 0.55, beam: 1.0, len: 11.4, rad: 2.3 },
      { light: maSpot, from: V(MA[0] - 0.6, 11.6, -0.9), to: V(MA[0], SY + 0.9, MA[2]), color: '#ffc47e', angle: 0.33, pen: 0.55, beam: 1.0, len: 11.4, rad: 2.6 },
    ];
    fixed.forEach((f) => {
      f.light.position.copy(f.from);
      f.light.target.position.copy(f.to);
      f.light.target.updateMatrixWorld();
      f.light.color.set(f.color);
      f.base = new THREE.Color(f.color);
      f.light.angle = f.angle;
      f.light.penumbra = f.pen;
      f.light.decay = 2;
      f.light.distance = 0;
      if (f.beam) {
        f.mesh = makeBeam(f.len, f.rad);
        aim(f.mesh, f.from, f.to);
        f.mesh.material.uniforms.uColor.value.set(f.color);
      }
    });
    // moving beams for the DJ light show, hung over the front of the stage
    const movers = [];
    for (let i = 0; i < 6; i++) {
      const x = -7.5 + i * 3;
      movers.push({ from: V(x, 11.0, -2.0), mesh: makeBeam(34, 1.9), phase: i * 1.05, x });
    }
    return { fixed, movers };
  }, [washA, washB, djSpot, maSpot]);

  // Shadows come from the two key lights only: they are the ones the eye follows, and the washes
  // are free to move.
  useLayoutEffect(() => {
    djSpot.castShadow = high;
    djSpot.shadow.mapSize.set(1024, 1024);
    djSpot.shadow.bias = -0.0004;
    djSpot.shadow.camera.near = 4;
    djSpot.shadow.camera.far = 16;
    maSpot.castShadow = high;
    maSpot.shadow.mapSize.set(1024, 1024);
    maSpot.shadow.bias = -0.0004;
    maSpot.shadow.camera.near = 4;
    maSpot.shadow.camera.far = 16;
  }, [high, djSpot, maSpot]);

  const tmp = useMemo(() => ({ to: new THREE.Vector3(), c: new THREE.Color(), c2: new THREE.Color() }), []);

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const s = getState();
    show.time += dt;

    // what the desk is asking for
    let house = 0.52;
    if (s.phase === 'gate') house = 0.5;
    else if (s.view === 'dj') house = 0.1;
    else if (s.view === 'marimba') house = 0.2;
    house = house + (1 - house) * show.ovation;
    show.house = damp(show.house, house, 1.5, dt);
    show.dj = damp(show.dj, s.view === 'dj' ? 1 : 0, 1.8, dt);
    show.marimba = damp(show.marimba, s.view === 'marimba' ? 1 : 0, 1.8, dt);
    show.screen = damp(show.screen, s.view === 'walk' ? 1 : 0.55, 2, dt);
    show.beat *= Math.exp(-dt * 6.5);
    show.bar *= Math.exp(-dt * 2.2);
    show.note *= Math.exp(-dt * 3.2);
    show.ovation = Math.max(0, show.ovation - dt / 9);

    const h = show.house;
    const pulse = show.note * 0.45;

    // glowing lamps and fake light pools
    glow.lamp.color.copy(glow.lampBase).multiplyScalar(0.1 + h * 0.95 + pulse);
    glow.crystal.color.copy(glow.crystalBase).multiplyScalar(0.12 + h * 0.9 + pulse * 1.4);
    glow.aisle.color.copy(glow.aisleBase).multiplyScalar(0.55 + h * 0.5);
    glow.pool.opacity = 0.05 + h * 0.5 + pulse * 0.25;
    glow.dome.color.setScalar(0.08 + h * 0.62 + pulse * 0.3);
    dimMatte(Math.min(1.4, 0.25 + 1.45 * h));

    // real lights
    ambient.current.intensity = 0.07 + h * 0.5;
    hemi.current.intensity = 0.12 + h * 0.75;
    chandelier.current.intensity = 40 + h * 520 + pulse * 260;
    if (under.current) under.current.intensity = 6 + h * 95;
    if (back.current) back.current.intensity = 60 + show.dj * show.beat * 90;

    // the key lights; the DJ's own does more of the work once the washes have left the stage
    djSpot.intensity = 520 + show.dj * 520;
    maSpot.intensity = 520 + show.marimba * 320 + show.note * 380;

    // DJ light show: colour washes over the seats and moving beams, locked to the beat
    const on = show.dj * (0.25 + 0.75 * Math.min(1, show.energy * 1.6));
    const hue = show.hue;
    tmp.c.setHSL(hue, 0.95, 0.55);
    tmp.c2.setHSL((hue + 0.42) % 1, 0.95, 0.55);
    const flash = 0.25 + 0.75 * show.beat;

    // The washes light the stage until someone steps up to the decks. Then they swing out over
    // the seats and take the colours of the show.
    const away = show.dj * show.dj * (3 - 2 * show.dj);
    rigData.fixed.forEach((f, i) => {
      if (!f.show) return;
      const l = f.light;
      l.position.lerpVectors(f.from, f.show.from, away);
      l.target.position.lerpVectors(f.to, f.show.to, away);
      l.target.updateMatrixWorld();
      l.angle = f.angle + (f.show.angle - f.angle) * away;
      l.penumbra = f.pen + (f.show.pen - f.pen) * away;
      l.color.copy(f.base).lerp(i ? tmp.c2 : tmp.c, away);
      l.intensity = f.level * (1 - away) + on * flash * 2600 * away;
    });

    rigData.fixed.forEach((f) => {
      if (!f.mesh) return;
      const base = f.light === djSpot ? 0.34 + show.dj * 0.25 : 0.34 + show.marimba * 0.2 + show.note * 0.3;
      f.mesh.material.uniforms.uIntensity.value = base;
    });
    rigData.movers.forEach((mv, i) => {
      const t = show.time * 0.55 + mv.phase;
      const sweep = Math.sin(t) * 7 + Math.sin(t * 0.37 + i) * 3;
      const reach = 16 + Math.sin(t * 0.8 + i * 2.1) * 9;
      const lift = 4.5 + Math.sin(t * 1.3 + i) * 3.5 + show.bar * 2.5;
      tmp.to.set(mv.x * 1.2 + sweep, lift, reach);
      aim(mv.mesh, mv.from, tmp.to);
      const u = mv.mesh.material.uniforms;
      u.uColor.value.copy(i % 2 ? tmp.c2 : tmp.c);
      u.uIntensity.value = on * (0.22 + 0.5 * show.beat) * (i === show.beatIndex % 6 ? 1.6 : 0.8);
      mv.mesh.visible = on > 0.01;
    });
  });

  return (
    <group>
      <ambientLight ref={ambient} color="#ffd8ae" intensity={0.3} />
      <hemisphereLight ref={hemi} args={['#ffe3c0', '#3a0d14', 0.5]} />
      <pointLight ref={chandelier} position={[0, 11.4, 14]} color="#ffc98c" intensity={300} decay={2} />
      {high && <pointLight ref={under} position={[0, 6.4, 31]} color="#ffbf82" intensity={60} decay={2} />}
      {high && <pointLight ref={back} position={[0, 6.6, -9.4]} color="#ff5068" intensity={60} decay={2} />}

      {rigData.fixed.map((f, i) => (
        <group key={i}>
          <primitive object={f.light} />
          <primitive object={f.light.target} />
          {f.mesh && <primitive object={f.mesh} />}
        </group>
      ))}
      {rigData.movers.map((mv, i) => (
        <primitive key={i} object={mv.mesh} />
      ))}

      {/* dust in the light */}
      <Sparkles count={high ? 140 : 60} scale={[17, 8, 9]} position={[0, 6, -4]} size={2.2} speed={0.18} opacity={0.4} color="#ffe6c2" />
      <Sparkles count={high ? 110 : 40} scale={[20, 7, 22]} position={[0, 8.5, 16]} size={1.8} speed={0.12} opacity={0.25} color="#ffd9a8" />
    </group>
  );
}
