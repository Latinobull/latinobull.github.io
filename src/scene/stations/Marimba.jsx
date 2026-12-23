import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Boxes, Rod, Spheres } from '../Boxes.jsx';
import { mats } from '../materials.js';
import { woodTexture, labelTexture, FONT } from '../textures.js';
import { scoreTexture } from './scoreArt.js';
import { KEYBOARD, LOW, HIGH, NAT_TOP, BAR_THICK, barFor, pickBar } from './marimbaLayout.js';
import { STATIONS } from '../layout.js';
import { show } from '../show.js';
import { onStationKey } from '../input.js';
import { audio } from '../../audio/engine.js';
import { getState } from '../../state/store.js';
import { encore } from '../../content/contact.js';
import { clamp, damp, lerp, mulberry32 } from '../../utils/math.js';
import { goTo } from '../../ui/actions.js';

// A five-octave concert marimba you can actually play: click or drag across the bars, or use the
// computer keyboard like a piano. The music stand behind it carries the contact details.

const BARS = KEYBOARD.bars;
const COUNT = BARS.length;
const HEAD_R = 0.025;
const HOVER = 0.085; // how high the mallets float above the bars
const Z_AXIS = new THREE.Vector3(0, 0, 1);

// Computer keys laid out like one and a bit octaves of a piano, starting on C.
const KEYMAP = {
  KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11,
  KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15, Semicolon: 16,
};

const _grip = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

function MusicStand({ score, plaque }) {
  const m = mats();
  return (
    <group position={[0, 0, -0.92]}>
      <Rod a={[0, 0.03, 0]} b={[0, 1.22, 0]} radius={0.013} material={m.blackSatin} />
      <Rod a={[0, 0.6, 0]} b={[0, 0.66, 0]} radius={0.02} material={m.chrome} />
      {[0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
        return <Rod key={i} a={[0, 0.36, 0]} b={[Math.cos(a) * 0.33, 0.015, Math.sin(a) * 0.33]} radius={0.01} material={m.blackSatin} />;
      })}
      <group position={[0, 1.4, 0.03]} rotation={[-0.3, 0, 0]}>
        <mesh material={m.blackSatin} castShadow>
          <boxGeometry args={[1.06, 0.57, 0.014]} />
        </mesh>
        <mesh position={[0, -0.28, 0.035]} material={m.blackSatin}>
          <boxGeometry args={[1.06, 0.02, 0.075]} />
        </mesh>
        {/* the open score */}
        <mesh position={[0, 0.008, 0.009]}>
          <planeGeometry args={[1.0, 0.5]} />
          <meshStandardMaterial map={score} emissiveMap={score} emissive="#ffffff" emissiveIntensity={0.3} roughness={0.92} />
        </mesh>
        {/* stand light */}
        <Rod a={[0, 0.27, -0.005]} b={[0, 0.325, 0.085]} radius={0.006} material={m.blackSatin} />
        <mesh position={[0, 0.325, 0.085]} material={m.blackSatin}>
          <boxGeometry args={[0.52, 0.024, 0.045]} />
        </mesh>
        <mesh position={[0, 0.311, 0.085]}>
          <boxGeometry args={[0.48, 0.006, 0.032]} />
          <meshBasicMaterial color={[2.8, 2.1, 1.3]} toneMapped={false} />
        </mesh>
        {/* plaque on the back, facing the house */}
        <mesh position={[0, 0, -0.0085]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[0.96, 0.48]} />
          <meshStandardMaterial map={plaque} emissiveMap={plaque} emissive="#ffffff" emissiveIntensity={0.55} metalness={0.3} roughness={0.5} transparent />
        </mesh>
      </group>
    </group>
  );
}

export function Marimba() {
  const m = mats();
  const gl = useThree((s) => s.gl);
  const group = useRef();
  const barMesh = useRef();
  const tubeMesh = useRef();
  const malletRefs = useRef([]);
  const marker = useRef();

  const S = useRef({
    glow: new Float32Array(COUNT),
    dip: new Float32Array(COUNT),
    live: true,
    hover: false,
    hoverTop: NAT_TOP,
    o: new THREE.Vector3(),
    d: new THREE.Vector3(0, -1, 0),
    inv: new THREE.Matrix4(),
    drag: null,
    lift: 0,
    nextHand: 0,
    ovationLeft: 0,
    hands: [
      { x: -0.3, z: 0.12, top: NAT_TOP, hit: 0, hold: 0, sx: 0, sz: 0 },
      { x: 0.3, z: 0.12, top: NAT_TOP, hit: 0, hold: 0, sx: 0, sz: 0 },
    ],
  }).current;

  const assets = useMemo(() => {
    const rand = mulberry32(404);
    const grain = woodTexture({ seed: 9, planks: 1, base: [122, 56, 34], vary: 0.07, joints: false, repeat: [1, 1] });
    const barMat = new THREE.MeshStandardMaterial({ map: grain, roughness: 0.3, metalness: 0 });
    // every bar shows a different strip of the same piece of rosewood
    barMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aGrain;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\n  vMapUv = vMapUv * vec2(0.2, 1.0) + aGrain;\n#endif');
    };
    const barGeo = new RoundedBoxGeometry(1, 1, 1, 2, 0.07);
    const offsets = new Float32Array(COUNT * 2);
    const base = [];
    for (let i = 0; i < COUNT; i++) {
      offsets[i * 2] = rand();
      offsets[i * 2 + 1] = rand();
      const v = 0.86 + rand() * 0.3;
      base.push(new THREE.Color(v, v * (0.94 + rand() * 0.08), v * (0.9 + rand() * 0.12)));
    }
    barGeo.setAttribute('aGrain', new THREE.InstancedBufferAttribute(offsets, 2));

    const tubeGeo = new THREE.CylinderGeometry(1, 1, 1, 20, 1, false);
    tubeGeo.translate(0, -0.5, 0);
    const tubeMat = new THREE.MeshStandardMaterial({ color: '#c7a258', metalness: 1, roughness: 0.3, envMapIntensity: 1.9 });

    const score = scoreTexture();
    const plaque = labelTexture({
      w: 1024,
      h: 512,
      bg: '#120b0c',
      border: true,
      color: '#e9c877',
      lines: [
        { text: 'III', size: 96, italic: true, weight: 500 },
        { text: 'CONTACT', size: 104, weight: 600, spacing: 16, font: FONT.display },
        { text: 'step up and play', size: 44, italic: true, weight: 500 },
      ],
    });
    const yarn = new THREE.MeshStandardMaterial({ color: '#2c6f8a', roughness: 0.95 });
    const birch = new THREE.MeshStandardMaterial({ color: '#d9bd8e', roughness: 0.55 });
    const spark = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.2, 0.8), toneMapped: false, transparent: true });
    return { barMat, barGeo, base, tubeGeo, tubeMat, score, plaque, yarn, birch, spark };
  }, []);

  const frame = useMemo(() => {
    const W = KEYBOARD.width;
    const black = [];
    const gold = [];
    const wood = [];
    const casters = [];
    const ends = [
      { x: -W / 2 - 0.09, z0: KEYBOARD.farLow - 0.05, z1: KEYBOARD.nearLow + 0.05 },
      { x: W / 2 + 0.09, z0: KEYBOARD.farHigh - 0.05, z1: KEYBOARD.nearHigh + 0.05 },
    ];
    ends.forEach((e) => {
      const zc = (e.z0 + e.z1) / 2;
      const depth = e.z1 - e.z0;
      wood.push({ p: [e.x, 0.665, zc], s: [0.05, 0.5, depth] });
      gold.push({ p: [e.x, 0.921, zc], s: [0.064, 0.012, depth + 0.014] });
      gold.push({ p: [e.x, 0.41, zc], s: [0.058, 0.012, depth + 0.008] });
      for (const side of [-1, 1]) {
        const z = zc + side * (depth / 2 - 0.05);
        black.push({ p: [e.x, 0.24, z], s: [0.045, 0.34, 0.05] });
        casters.push({ p: [e.x, 0.036, z], s: [0.036, 0.036, 0.036] });
      }
      black.push({ p: [e.x, 0.08, zc], s: [0.05, 0.04, depth] });
    });
    // rails the bars rest on, one under each cord
    KEYBOARD.cords.forEach(({ line, y }) => {
      const [x0, z0, x1, z1] = line;
      const dx = x1 - x0;
      const dz = z1 - z0;
      black.push({
        p: [(x0 + x1) / 2, y - BAR_THICK - 0.031, (z0 + z1) / 2],
        s: [Math.hypot(dx, dz) + 0.15, 0.05, 0.024],
        r: [0, Math.atan2(-dz, dx), 0],
      });
    });
    return { black, gold, wood, casters, ends };
  }, []);

  // ---- build the instanced bars and resonators --------------------------------------------------
  useLayoutEffect(() => {
    group.current.updateWorldMatrix(true, false);
    S.inv.copy(group.current.matrixWorld).invert();
    const bars = barMesh.current;
    const tubes = tubeMesh.current;
    BARS.forEach((b, i) => {
      _m.compose(_p.set(b.x, b.top - BAR_THICK / 2, b.zc), _q.identity(), _s.set(b.w, BAR_THICK, b.len));
      bars.setMatrixAt(i, _m);
      bars.setColorAt(i, assets.base[i]);
      _m.compose(_p.set(b.x, b.top - BAR_THICK - 0.058, b.zc), _q.identity(), _s.set(b.tube.r, b.tube.len, b.tube.r));
      tubes.setMatrixAt(i, _m);
    });
    bars.instanceMatrix.needsUpdate = true;
    bars.instanceColor.needsUpdate = true;
    tubes.instanceMatrix.needsUpdate = true;
  }, [S, assets]);

  // ---- playing ------------------------------------------------------------------------------------
  const api = useMemo(() => {
    const advanceEncore = (midi) => {
      const st = getState();
      if (st.ovation) return;
      const pitch = midi % 12;
      let step = st.encoreStep;
      if (pitch === encore[step].midi % 12) step += 1;
      else step = pitch === encore[0].midi % 12 ? 1 : 0;
      if (step >= encore.length) {
        st.setEncore(0, true);
        audio.applause();
        show.ovation = 1;
        S.ovationLeft = 8.5;
      } else if (step !== st.encoreStep) st.setEncore(step, false);
    };

    const strike = (bar, velocity, pos, hand, z, hold) => {
      audio.strike(bar.midi, velocity, pos);
      S.glow[bar.index] = Math.min(1.5, S.glow[bar.index] * 0.4 + 0.7 + velocity * 0.6);
      S.dip[bar.index] = 1;
      S.live = true;
      show.note = Math.min(1.3, show.note * 0.6 + 0.45 + velocity * 0.5);
      show.notePitch = bar.k;
      const h = S.hands[hand];
      h.x = h.sx = bar.x;
      h.z = h.sz = z;
      h.top = bar.top;
      h.hit = 1;
      h.hold = hold;
      advanceEncore(bar.midi);
    };

    const toLocal = (e) => {
      S.o.copy(e.ray.origin).applyMatrix4(S.inv);
      S.d.copy(e.ray.direction).transformDirection(S.inv);
      return pickBar(S.o, S.d);
    };

    const playing = () => {
      const st = getState();
      return st.phase === 'live' && st.view === 'marimba';
    };

    return {
      strike,
      down(e) {
        if (!playing()) return;
        e.stopPropagation();
        audio.init();
        const hit = toLocal(e);
        S.hover = e.pointerType === 'mouse';
        S.drag = { id: e.pointerId, last: hit ? hit.bar.midi : -1 };
        e.target.setPointerCapture?.(e.pointerId);
        if (!hit) return;
        S.hoverTop = hit.bar.top;
        const touch = e.pointerType !== 'mouse';
        const hand = touch ? (S.nextHand ^= 1) : 1;
        strike(hit.bar, 0.74 + Math.random() * 0.14, hit.pos, hand, hit.z, touch ? 0.45 : 0.1);
      },
      move(e) {
        if (!playing()) return;
        const hit = toLocal(e);
        S.hover = e.pointerType === 'mouse';
        if (hit) S.hoverTop = hit.bar.top;
        if (S.hover) gl.domElement.style.cursor = 'none';
        if (!S.drag || S.drag.id !== e.pointerId || !hit || hit.bar.midi === S.drag.last) return;
        // dragging across the bars: a glissando
        S.drag.last = hit.bar.midi;
        const touch = e.pointerType !== 'mouse';
        const hand = touch ? (S.nextHand ^= 1) : 1;
        strike(hit.bar, 0.52 + Math.random() * 0.12, hit.pos, hand, hit.z, touch ? 0.3 : 0.06);
      },
      up(e) {
        if (S.drag && S.drag.id === e.pointerId) {
          S.drag = null;
          e.target.releasePointerCapture?.(e.pointerId);
        }
      },
      out() {
        if (S.drag) return;
        S.hover = false;
        gl.domElement.style.cursor = '';
      },
    };
  }, [S, gl]);

  // computer keyboard
  useEffect(
    () =>
      onStationKey((type, e) => {
        const st = getState();
        if (st.view !== 'marimba' || type !== 'down' || e.repeat) return;
        if (e.code === 'KeyZ' || e.code === 'KeyX') {
          st.setMarimbaOctave(clamp(st.marimbaOctave + (e.code === 'KeyX' ? 1 : -1), -2, 2));
          return;
        }
        const semis = KEYMAP[e.code];
        if (semis === undefined) return;
        const midi = 60 + st.marimbaOctave * 12 + semis;
        if (midi < LOW || midi > HIGH) return;
        const bar = barFor(midi);
        S.nextHand ^= 1;
        api.strike(bar, 0.8, 0.1, S.nextHand, bar.zc + (bar.acc ? 0.02 : -0.02), 0.5);
      }),
    [S, api]
  );

  useEffect(() => () => (gl.domElement.style.cursor = ''), [gl]);

  // ---- every frame ----------------------------------------------------------------------------------
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const st = getState();
    const active = st.phase === 'live' && st.view === 'marimba';
    if (!active && S.hover) {
      S.hover = false;
      S.drag = null;
      gl.domElement.style.cursor = '';
    }
    if (S.ovationLeft > 0) {
      S.ovationLeft -= dt;
      if (S.ovationLeft <= 0) st.setEncore(0, false);
    }

    // bars: glow and dip when struck, and a soft pulse on the next note of the encore
    const target = active && !st.ovation ? barFor(encore[st.encoreStep].midi) : null;
    if (S.live || target) {
      const bars = barMesh.current;
      let any = false;
      const pulse = 0.5 + 0.5 * Math.sin(show.time * 4.2);
      for (let i = 0; i < COUNT; i++) {
        const b = BARS[i];
        const g = S.glow[i];
        const d = S.dip[i];
        if (g > 0.002 || d > 0.002) any = true;
        const ring = lerp(1.1, 0.28, b.k);
        S.glow[i] = g * Math.exp(-dt / ring);
        S.dip[i] = d * Math.exp(-dt * 16);
        _m.compose(_p.set(b.x, b.top - BAR_THICK / 2 - d * 0.004, b.zc), _q.identity(), _s.set(b.w, BAR_THICK, b.len));
        bars.setMatrixAt(i, _m);
        _c.copy(assets.base[i]).multiplyScalar(1 + g * 2.6);
        if (target && target.index === i) {
          const k = 0.55 + 0.75 * pulse;
          _c.r += 0.95 * k;
          _c.g += 0.62 * k;
          _c.b += 0.2 * k;
        }
        bars.setColorAt(i, _c);
      }
      bars.instanceMatrix.needsUpdate = true;
      bars.instanceColor.needsUpdate = true;
      S.live = any || !!target;
    }

    if (marker.current) {
      marker.current.visible = !!target;
      if (target) {
        marker.current.position.set(target.x, target.top + 0.05 + Math.sin(show.time * 3.4) * 0.008, target.zc);
        const sc = 0.8 + 0.25 * Math.sin(show.time * 4.2);
        marker.current.scale.setScalar(sc);
      }
    }

    // mallets
    S.lift = damp(S.lift, active ? 1 : 0, 5, dt);
    let rayX = 0;
    let rayZ = 0.25;
    const following = active && S.hover && S.d.y < -0.05;
    if (following) {
      // put the head on the pointer's line of sight, floating above the row it is over
      const t = (S.hoverTop + HOVER - S.o.y) / S.d.y;
      rayX = S.o.x + S.d.x * t;
      rayZ = S.o.z + S.d.z * t;
    }
    const half = KEYBOARD.width / 2;
    S.hands.forEach((h, i) => {
      h.hold = Math.max(0, h.hold - dt);
      h.hit = Math.max(0, h.hit - dt / 0.26);
      let tx;
      let tz;
      let top = NAT_TOP;
      if (h.hold > 0) {
        tx = h.sx;
        tz = h.sz;
        top = h.top;
      } else if (following) {
        tx = clamp(rayX + (i === 0 ? -0.17 : 0), -half, half);
        tz = rayZ + (i === 0 ? 0.04 : 0);
        top = S.hoverTop;
      } else {
        tx = i === 0 ? -0.33 : 0.33;
        tz = lerp(0.12, 0.24, S.lift);
      }
      const rate = h.hold > 0 ? 45 : i === 1 ? 26 : 9;
      h.x = damp(h.x, tx, rate, dt);
      h.z = damp(h.z, tz, rate, dt);
      h.top = damp(h.top, top, 18, dt);
      const contact = h.top + HEAD_R * 0.92;
      const hover = h.top + lerp(HEAD_R, HOVER + Math.sin(show.time * 1.7 + i * 2.1) * 0.004, S.lift);
      const k = h.hit * h.hit;
      const y = lerp(hover, contact, k);
      const mallet = malletRefs.current[i];
      if (!mallet) return;
      mallet.position.set(h.x, y, h.z);
      // the other end stays in the player's hand (or lies on the bars when nobody is playing)
      const side = i === 0 ? -1 : 1;
      _grip.set(h.x * 0.82 + side * 0.1, lerp(NAT_TOP + 0.014, y + 0.12 + k * 0.03, S.lift), h.z + lerp(0.42, 0.4, S.lift));
      _dir.copy(_grip).sub(mallet.position).normalize();
      mallet.quaternion.setFromUnitVectors(Z_AXIS, _dir);
    });
  });

  const station = STATIONS.marimba;
  const W = KEYBOARD.width;
  const onHotspot = (e) => {
    const st = getState();
    if (st.phase !== 'live' || st.view !== 'walk') return;
    e.stopPropagation();
    goTo('marimba');
  };
  const hotspotCursor = (on) => () => {
    const st = getState();
    if (st.view === 'walk') gl.domElement.style.cursor = on && st.phase === 'live' ? 'pointer' : '';
  };

  return (
    <group ref={group} position={station.pos} rotation={[0, station.rotY, 0]}>
      <Boxes items={frame.black} material={m.blackSatin} castShadow />
      <Boxes items={frame.gold} material={m.goldSoft} />
      <Boxes items={frame.wood} material={m.woodDark} castShadow />
      <Spheres items={frame.casters} material={m.rubber} />
      <Rod a={[frame.ends[0].x, 0.43, 0.01]} b={[frame.ends[1].x, 0.43, 0.01]} radius={0.014} material={m.brass} />
      <Rod a={[frame.ends[0].x, 0.12, 0.3]} b={[frame.ends[1].x, 0.43, 0.01]} radius={0.01} material={m.blackSatin} />
      {KEYBOARD.cords.map(({ line, y }, i) => (
        <Rod key={i} a={[line[0] - 0.06, y - BAR_THICK / 2, line[1]]} b={[line[2] + 0.06, y - BAR_THICK / 2, line[3]]} radius={0.0035} material={m.rubber} segments={6} />
      ))}

      <instancedMesh ref={barMesh} args={[assets.barGeo, assets.barMat, COUNT]} castShadow receiveShadow frustumCulled={false} />
      <instancedMesh ref={tubeMesh} args={[assets.tubeGeo, assets.tubeMat, COUNT]} castShadow frustumCulled={false} />

      {/* the two mallets */}
      {[0, 1].map((i) => (
        <group key={i} ref={(el) => (malletRefs.current[i] = el)}>
          <mesh material={assets.yarn} scale={[1, 0.92, 1.12]} castShadow>
            <sphereGeometry args={[HEAD_R, 18, 14]} />
          </mesh>
          <mesh position={[0, 0, 0.215]} rotation={[Math.PI / 2, 0, 0]} material={assets.birch} castShadow>
            <cylinderGeometry args={[0.0046, 0.0054, 0.43, 8]} />
          </mesh>
        </group>
      ))}

      {/* a small light that floats over the next note of the encore */}
      <mesh ref={marker} material={assets.spark} visible={false}>
        <octahedronGeometry args={[0.012, 0]} />
      </mesh>

      <MusicStand score={assets.score} plaque={assets.plaque} />

      {/* everything you can strike */}
      <mesh
        position={[0, 0.93, 0.01]}
        visible={false}
        onPointerDown={api.down}
        onPointerMove={api.move}
        onPointerUp={api.up}
        onPointerCancel={api.up}
        onPointerOut={api.out}
      >
        <boxGeometry args={[W + 0.16, 0.12, KEYBOARD.nearLow - KEYBOARD.farLow + 0.08]} />
      </mesh>

      {/* while walking: click the instrument to step up to it */}
      <mesh position={[0, 0.8, -0.2]} visible={false} onClick={onHotspot} onPointerOver={hotspotCursor(true)} onPointerOut={hotspotCursor(false)}>
        <boxGeometry args={[W + 0.5, 1.6, 2.1]} />
      </mesh>
    </group>
  );
}
