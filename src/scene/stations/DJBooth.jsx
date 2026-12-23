import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Boxes, Rod } from '../Boxes.jsx';
import { mats, matte } from '../materials.js';
import { STATIONS } from '../layout.js';
import { show } from '../show.js';
import { input, onStationKey } from '../input.js';
import { audio } from '../../audio/engine.js';
import { dj } from '../../audio/decks.js';
import { useStore, getState } from '../../state/store.js';
import { clamp, damp, mulberry32 } from '../../utils/math.js';
import { projects } from '../../content/projects.js';
import { woodTexture } from '../textures.js';
import { goTo } from '../../ui/actions.js';
import { coverTexture, recordLabelTexture } from './coverArt.js';
import { mixerFaceTexture, deckFaceTexture, recordTexture, sheenTexture, neonTexture, padTexture } from './djTextures.js';
import { TABLE, DECK, DECK_TOP, PLATTER_TOP, RECORD_TOP, MIXER, MIXER_TOP, CAP_TOP, PADS, SLEEVE, knobAngle, armAngle, pick, rayAt } from './djLayout.js';

// Two turntables and a mixer that really work. Every project is a record: the sleeve stands
// behind its deck, the liner notes are in the panel beside the booth. Drag a record to scratch
// it, slide the crossfader, turn the knobs, or press NEXT and let the booth mix for you.

const FLAT = [-Math.PI / 2, 0, 0];
// the tube of the tonearm, in the arm's own frame: from the counterweight to the headshell
const ARM_A = [-0.062, 0.002, 0];
const ARM_B = [DECK.arm - 0.022, -0.006, 0];
const STAND_A = [0, SLEEVE.base + 0.2, -0.2 * Math.tan(SLEEVE.lean) - 0.007];
const STAND_B = [0, TABLE.top, -0.135];
const LED_COUNT = MIXER.vu.count * 2 + 4;
const SHELF = 0.455; // top of the shelf inside the case
const PLINTH = 0.06;
const CURSOR = { platter: 'grab', knob: 'ns-resize', fader: 'ns-resize', pitch: 'ns-resize', cross: 'ew-resize', play: 'pointer', pad: 'pointer', sleeve: 'pointer' };

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _c = new THREE.Color();
const _c2 = new THREE.Color();
const _pt = { x: 0, z: 0 };

const GREEN = new THREE.Color(0.25, 2.4, 0.5);
const AMBER = new THREE.Color(2.6, 1.5, 0.15);
const RED = new THREE.Color(3, 0.3, 0.2);

function Knob({ position, accent, assets, refFn }) {
  return (
    <group position={position} ref={refFn}>
      <mesh position={[0, 0.003, 0]} material={assets.knobSkirt}>
        <cylinderGeometry args={[MIXER.knobR * 1.2, MIXER.knobR * 1.24, 0.006, 28]} />
      </mesh>
      <mesh position={[0, 0.018, 0]} material={accent ? assets.knobAccent : assets.knob} castShadow>
        <cylinderGeometry args={[MIXER.knobR * 0.9, MIXER.knobR, 0.026, 28]} />
      </mesh>
      {/* the pointer */}
      <mesh position={[0, 0.0318, -MIXER.knobR * 0.5]} material={assets.white}>
        <boxGeometry args={[0.0036, 0.0016, MIXER.knobR * 0.86]} />
      </mesh>
    </group>
  );
}

export function DJBooth() {
  const m = mats();
  const gl = useThree((s) => s.gl);
  const view = useStore((s) => s.view);
  const group = useRef();
  const leds = useRef();
  const spines = useRef();

  // things that move
  const R = useRef({
    spin: [],
    label: [],
    arm: [],
    play: [],
    pitch: [],
    knob: [{}, {}],
    fader: [],
    cross: null,
    pad: [],
    sleeve: [],
    tag: [],
  }).current;

  const S = useRef({
    inv: new THREE.Matrix4(),
    o: new THREE.Vector3(),
    d: new THREE.Vector3(0, -1, 0),
    hit: {},
    drag: null,
    hover: null,
    lastDown: { id: '', t: 0 },
    pop: [0, 0],
    press: [0, 0],
    padHit: [0, 0],
    arm: [armAngle(0), armAngle(0)],
  }).current;

  const assets = useMemo(() => {
    const std = (o) => new THREE.MeshStandardMaterial(o);
    const basic = (o) => new THREE.MeshBasicMaterial({ toneMapped: false, ...o });
    const mixerFace = mixerFaceTexture();
    const record = recordTexture();
    const lit = { emissive: new THREE.Color('#ffffff') };
    // boards running the length of the table
    const walnut = woodTexture({ seed: 23, size: 1024, planks: 5, base: [74, 43, 24], vary: 0.13, joints: false, repeat: [1, 1] });
    walnut.center.set(0.5, 0.5);
    walnut.rotation = Math.PI / 2;
    return {
      shown: [-1, -1], // which record each deck's label and sleeve are showing
      top: std({ map: walnut, roughness: 0.62, metalness: 0.05, envMapIntensity: 0.5 }),
      spine: matte({ color: '#ffffff' }, { fill: 0.06 }),
      mixerFace: std({ map: mixerFace, emissiveMap: mixerFace, ...lit, emissiveIntensity: 0.5, roughness: 0.55, metalness: 0.35 }),
      deckFace: ['A', 'B'].map((letter) => {
        const t = deckFaceTexture(letter);
        return std({ map: t, emissiveMap: t, ...lit, emissiveIntensity: 0.42, roughness: 0.5, metalness: 0.4 });
      }),
      platter: std({ color: '#74777e', metalness: 0.9, roughness: 0.42, envMapIntensity: 0.7 }),
      vinyl: std({ map: record, roughness: 0.82, metalness: 0, envMapIntensity: 0.2 }),
      sheen: basic({ map: sheenTexture(), transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false }),
      // until someone steps up, the first two records wait on the decks
      label: [0, 1].map((i) => std({ map: recordLabelTexture(i), emissiveMap: recordLabelTexture(i), ...lit, emissiveIntensity: 0.32, roughness: 0.8 })),
      sleeve: [0, 1].map((i) => std({ map: coverTexture(i), emissiveMap: coverTexture(i), ...lit, emissiveIntensity: 0.3, roughness: 0.86 })),
      card: matte({ color: '#161112' }),
      knob: std({ color: '#17181b', roughness: 0.55, metalness: 0.2 }),
      knobAccent: std({ color: '#c99c4a', roughness: 0.34, metalness: 0.9 }),
      knobSkirt: std({ color: '#5d6068', roughness: 0.35, metalness: 0.9 }),
      cap: std({ color: '#b4b7bf', roughness: 0.5, metalness: 0.5, envMapIntensity: 0.6 }),
      white: basic({ color: new THREE.Color(1, 1, 1) }),
      redLine: basic({ color: new THREE.Color(1.7, 0.22, 0.16) }),
      play: [0, 1].map(() => std({ color: '#26272c', roughness: 0.5, emissive: new THREE.Color('#38ff7a'), emissiveIntensity: 0.05 })),
      strobe: [0, 1].map(() => basic({ color: new THREE.Color(0.25, 0.02, 0.02) })),
      padBody: std({ color: '#0d0d10', roughness: 0.6, metalness: 0.2 }),
      padGlow: [padTexture('prev'), padTexture('next')].map((map) => basic({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })),
      tag: [0, 1].map(() => basic({ color: new THREE.Color(0.1, 0.1, 0.1) })),
      neonGlow: basic({ map: neonTexture('glow'), transparent: true, depthWrite: false, side: THREE.DoubleSide }),
      neonCore: basic({ map: neonTexture('core'), transparent: true, depthWrite: false, side: THREE.DoubleSide }),
      strip: basic({ color: new THREE.Color(1, 1, 1) }),
      led: basic({ color: new THREE.Color(1, 1, 1) }),
      ledGeo: new THREE.BoxGeometry(1, 1, 1),
      deckBody: new RoundedBoxGeometry(DECK.w, DECK.h, DECK.d, 3, 0.012),
      mixerBody: new RoundedBoxGeometry(MIXER.w, MIXER.h, MIXER.d, 3, 0.012),
      padGeo: new RoundedBoxGeometry(PADS.w, 0.026, PADS.d, 3, 0.01),
    };
  }, []);

  const table = useMemo(() => {
    const W = TABLE.halfW * 2;
    const depth = TABLE.zNear - TABLE.zFar;
    const zc = (TABLE.zNear + TABLE.zFar) / 2;
    const bodyH = TABLE.top - 0.05;
    return {
      black: [
        { p: [0, bodyH / 2, TABLE.zFar + 0.02], s: [W - 0.02, bodyH, 0.04] }, // the front, toward the audience
        { p: [-TABLE.halfW + 0.03, bodyH / 2, zc], s: [0.04, bodyH, depth - 0.08] },
        { p: [TABLE.halfW - 0.03, bodyH / 2, zc], s: [0.04, bodyH, depth - 0.08] },
        { p: [0, SHELF - 0.015, zc - 0.02], s: [W - 0.1, 0.03, depth - 0.1] }, // shelf
        { p: [0, 0.03, zc], s: [W - 0.06, 0.06, depth - 0.1] },
      ],
      gold: [
        { p: [0, TABLE.top - 0.058, TABLE.zFar - 0.003], s: [W + 0.004, 0.016, 0.014] },
        { p: [0, 0.07, TABLE.zFar - 0.003], s: [W + 0.004, 0.016, 0.014] },
        { p: [-TABLE.halfW, bodyH / 2, TABLE.zFar - 0.003], s: [0.016, bodyH, 0.014] },
        { p: [TABLE.halfW, bodyH / 2, TABLE.zFar - 0.003], s: [0.016, bodyH, 0.014] },
      ],
      strips: [
        { p: [0, TABLE.top + 0.005, TABLE.zFar + 0.014], s: [W - 0.06, 0.008, 0.012] }, // along the far edge of the table top
        { p: [0, TABLE.top - 0.085, TABLE.zFar - 0.006], s: [W - 0.08, 0.012, 0.008] }, // under the lip, facing the house
        { p: [0, 0.1, TABLE.zFar - 0.006], s: [W - 0.08, 0.012, 0.008] },
      ],
      W,
      depth,
      zc,
    };
  }, []);

  // ---- the crate: more records standing in the case, spines toward the DJ ---------------------------
  const crate = useMemo(() => {
    const rand = mulberry32(404);
    const inks = projects.flatMap((p) => [p.palette[0], p.palette[1]]).concat(['#e9dfc9', '#1c1a1d', '#7c1322', '#c9a45c']);
    const items = [];
    const z = TABLE.zNear - 0.075 - 0.155;
    const end = TABLE.halfW - 0.075;
    for (const floor of [PLINTH, SHELF]) {
      let x = -end;
      while (x < end - 0.03) {
        const run = 7 + ((rand() * 16) | 0);
        const lean = rand() < 0.35 ? (rand() - 0.5) * 0.2 : 0;
        for (let i = 0; i < run && x < end - 0.012; i++) {
          const t = 0.005 + rand() * 0.007;
          items.push({ x: x + t / 2, y: floor, t, h: 0.3 + rand() * 0.014, z: z + (rand() - 0.5) * 0.012, lean, color: inks[(rand() * inks.length) | 0], shade: 0.3 + rand() * 0.3 });
          x += t + 0.0012;
        }
        x += 0.035 + rand() * 0.05;
      }
    }
    return items;
  }, []);

  // ---- the lamps on the mixer ------------------------------------------------------------------------
  useLayoutEffect(() => {
    group.current.updateWorldMatrix(true, false);
    S.inv.copy(group.current.matrixWorld).invert();
    const sp = spines.current;
    crate.forEach((r, i) => {
      _e.set(0, 0, r.lean);
      _m.compose(_p.set(r.x - Math.sin(r.lean) * r.h * 0.5, r.y + Math.cos(r.lean) * r.h * 0.5, r.z), _q.setFromEuler(_e), _s.set(r.t, r.h, 0.31));
      sp.setMatrixAt(i, _m);
      sp.setColorAt(i, _c.set(r.color).multiplyScalar(r.shade));
    });
    sp.instanceMatrix.needsUpdate = true;
    sp.instanceColor.needsUpdate = true;
    const mesh = leds.current;
    let n = 0;
    for (let ch = 0; ch < 2; ch++) {
      for (let j = 0; j < MIXER.vu.count; j++) {
        _m.compose(_p.set(MIXER.vu.x[ch], MIXER_TOP + 0.003, MIXER.z + MIXER.vu.z0 - j * MIXER.vu.pitch), _q.identity(), _s.set(0.026, 0.005, 0.0096));
        mesh.setMatrixAt(n, _m);
        mesh.setColorAt(n++, _c.setRGB(0.02, 0.02, 0.02));
      }
    }
    for (let j = 0; j < 4; j++) {
      _m.compose(_p.set((j - 1.5) * MIXER.beat.pitch, MIXER_TOP + 0.003, MIXER.z + MIXER.beat.z), _q.identity(), _s.set(0.011, 0.005, 0.011));
      mesh.setMatrixAt(n, _m);
      mesh.setColorAt(n++, _c.setRGB(0.02, 0.02, 0.02));
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
  }, [S, crate]);

  // ---- stepping up and walking away ------------------------------------------------------------------
  useEffect(() => {
    if (view === 'dj') dj.arrive();
    else dj.leave();
  }, [view]);

  // ---- hands on the controls ------------------------------------------------------------------------
  const api = useMemo(() => {
    const active = () => {
      const st = getState();
      return st.phase === 'live' && st.view === 'dj';
    };
    const aim = (e) => {
      S.o.copy(e.ray.origin).applyMatrix4(S.inv);
      S.d.copy(e.ray.direction).transformDirection(S.inv);
    };
    const setCursor = (c) => {
      gl.domElement.style.cursor = c || '';
    };
    const release = (e) => {
      const drag = S.drag;
      if (!drag) return;
      if (drag.type === 'platter') dj.scratchEnd(drag.deck);
      S.drag = null;
      input.grab = false;
      e?.target?.releasePointerCapture?.(drag.id);
    };

    return {
      release,
      down(e) {
        if (!active()) return;
        e.stopPropagation();
        audio.init();
        if (S.drag) return;
        aim(e);
        const hit = pick(S.o, S.d, S.hit);
        if (!hit.type) return;
        const i = hit.deck;
        const id = `${hit.type}:${i}:${hit.band || ''}`;
        const now = performance.now();
        const twice = S.lastDown.id === id && now - S.lastDown.t < 340;
        S.lastDown = { id, t: twice ? 0 : now };
        const drag = { id: e.pointerId, type: hit.type, deck: i, band: hit.band, key: id };

        if (hit.type === 'play') {
          dj.toggle(i);
          S.press[i] = 1;
          return;
        }
        if (hit.type === 'pad') {
          if (i === 0) dj.prev();
          else dj.next();
          S.padHit[i] = 1;
          return;
        }
        if (hit.type === 'sleeve') {
          const record = dj.decks[i].project;
          if (record >= 0 && record !== getState().djProject) dj.mixTo(record);
          S.pop[i] = 1;
          return;
        }

        if (hit.type === 'platter') {
          drag.cx = DECK.x[i] + DECK.platter.x;
          drag.cz = DECK.z + DECK.platter.z;
          drag.angle = Math.atan2(hit.z - drag.cz, hit.x - drag.cx);
          dj.scratchStart(i);
        } else if (hit.type === 'knob') {
          const d = dj.decks[i];
          if (twice) {
            if (hit.band === 'filter') dj.setFilter(i, 0.5);
            else dj.setEq(i, hit.band, 0.5);
            return;
          }
          drag.y = e.clientY;
          drag.v = hit.band === 'filter' ? d.filter : d.eq[hit.band];
        } else if (hit.type === 'fader') {
          if (twice) {
            dj.setVolume(i, 0.8);
            return;
          }
          const capZ = MIXER.z + MIXER.fader.z - (dj.decks[i].volume - 0.5) * MIXER.fader.travel;
          drag.off = Math.abs(hit.z - capZ) < 0.024 ? capZ - hit.z : 0;
        } else if (hit.type === 'pitch') {
          if (twice) {
            dj.setPitch(i, 0);
            return;
          }
          const capZ = DECK.z + DECK.pitch.z + dj.decks[i].pitch * (DECK.pitch.travel / 2);
          drag.off = Math.abs(hit.z - capZ) < 0.022 ? capZ - hit.z : 0;
        } else if (hit.type === 'cross') {
          const capX = (dj.crossfade - 0.5) * MIXER.cross.travel;
          drag.off = Math.abs(hit.x - capX) < 0.026 ? capX - hit.x : 0;
        }
        S.drag = drag;
        input.grab = true;
        e.target.setPointerCapture?.(e.pointerId);
        setCursor(hit.type === 'platter' ? 'grabbing' : CURSOR[hit.type]);
        this.move(e);
      },
      move(e) {
        if (!active()) return;
        aim(e);
        const drag = S.drag;
        if (!drag) {
          const hit = pick(S.o, S.d, S.hit);
          S.hover = hit.type ? `${hit.type}:${hit.deck}:${hit.band || ''}` : null;
          if (e.pointerType === 'mouse') setCursor(CURSOR[hit.type]);
          return;
        }
        if (drag.id !== e.pointerId) return;
        const i = drag.deck;
        if (drag.type === 'platter') {
          rayAt(S.o, S.d, RECORD_TOP, _pt);
          const dx = _pt.x - drag.cx;
          const dz = _pt.z - drag.cz;
          if (dx * dx + dz * dz < 0.0005) return; // too close to the spindle to tell which way the hand went
          const a = Math.atan2(dz, dx);
          let turn = a - drag.angle;
          if (turn > Math.PI) turn -= Math.PI * 2;
          else if (turn < -Math.PI) turn += Math.PI * 2;
          drag.angle = a;
          dj.scratchMove(i, turn);
        } else if (drag.type === 'knob') {
          let v = clamp(drag.v + (drag.y - e.clientY) / 170, 0, 1);
          if (Math.abs(v - 0.5) < 0.035) v = 0.5; // a soft notch at the middle
          if (drag.band === 'filter') dj.setFilter(i, v);
          else dj.setEq(i, drag.band, v);
        } else if (drag.type === 'fader') {
          rayAt(S.o, S.d, CAP_TOP, _pt);
          dj.setVolume(i, 0.5 - (_pt.z + drag.off - MIXER.z - MIXER.fader.z) / MIXER.fader.travel);
        } else if (drag.type === 'pitch') {
          rayAt(S.o, S.d, DECK_TOP + 0.02, _pt);
          let v = clamp((_pt.z + drag.off - DECK.z - DECK.pitch.z) / (DECK.pitch.travel / 2), -1, 1);
          if (Math.abs(v) < 0.05) v = 0;
          dj.setPitch(i, v);
        } else if (drag.type === 'cross') {
          rayAt(S.o, S.d, CAP_TOP, _pt);
          dj.setCrossfade(0.5 + (_pt.x + drag.off) / MIXER.cross.travel, true);
        }
      },
      up(e) {
        if (!S.drag || S.drag.id !== e.pointerId) return;
        const wasRecord = S.drag.type === 'platter';
        release(e);
        if (e.pointerType === 'mouse') setCursor(wasRecord ? 'grab' : '');
      },
      out() {
        if (S.drag) return;
        S.hover = null;
        setCursor('');
      },
    };
  }, [S, gl]);

  // keyboard: arrows change the record, space starts and stops it
  useEffect(
    () =>
      onStationKey((type, e) => {
        if (getState().view !== 'dj' || type !== 'down') return;
        const onButton = e.target && (e.target.tagName === 'BUTTON' || e.target.tagName === 'A');
        if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') {
          e.preventDefault();
          if (e.repeat) return;
          if (e.code === 'ArrowRight') dj.next();
          else dj.prev();
          S.padHit[e.code === 'ArrowRight' ? 1 : 0] = 1;
        } else if (e.code === 'Space' && !onButton) {
          e.preventDefault();
          if (!e.repeat) dj.toggle(dj.live);
        }
      }),
    [S]
  );

  useEffect(
    () => () => {
      gl.domElement.style.cursor = '';
      input.grab = false;
    },
    [gl]
  );

  // ---- every frame ----------------------------------------------------------------------------------
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    // the music keeps real time even when the picture stutters
    dj.update(Math.min(dtRaw, 0.5));
    const st = getState();
    const active = st.phase === 'live' && st.view === 'dj';
    if (!active && (S.drag || S.hover)) {
      api.release();
      S.hover = null;
      gl.domElement.style.cursor = '';
    }

    const on = show.dj;
    _c.setHSL(show.hue, 0.92, 0.56); // the colour of the record that is up
    const mesh = leds.current;
    let n = 0;

    for (let i = 0; i < 2; i++) {
      const d = dj.decks[i];
      // a different record went on: change the label and the sleeve
      if (d.project !== assets.shown[i] && d.project >= 0) {
        if (assets.shown[i] >= 0) S.pop[i] = 1;
        assets.shown[i] = d.project;
        const cover = coverTexture(d.project);
        const label = recordLabelTexture(d.project);
        assets.sleeve[i].map = assets.sleeve[i].emissiveMap = cover;
        assets.label[i].map = assets.label[i].emissiveMap = label;
      }

      if (R.spin[i]) R.spin[i].rotation.y = -d.angle;
      if (R.arm[i]) {
        S.arm[i] = damp(S.arm[i], armAngle(d.pos), 9, dt);
        R.arm[i].rotation.y = -S.arm[i];
      }
      S.press[i] = Math.max(0, S.press[i] - dt * 6);
      if (R.play[i]) R.play[i].position.y = DECK_TOP + 0.006 - S.press[i] * 0.004;
      assets.play[i].emissiveIntensity = d.motor ? 1.5 + show.beat * 0.9 : 0.06;
      assets.strobe[i].color.setRGB(d.motor ? 3 : 0.22, d.motor ? 0.3 : 0.02, 0.02);
      if (R.pitch[i]) R.pitch[i].position.z = DECK.pitch.z + d.pitch * (DECK.pitch.travel / 2);
      if (R.fader[i]) R.fader[i].position.z = MIXER.fader.z - (d.volume - 0.5) * MIXER.fader.travel;
      for (const k of MIXER.knobs) {
        const knob = R.knob[i][k.band];
        if (!knob) continue;
        knob.rotation.y = -knobAngle(k.band === 'filter' ? d.filter : d.eq[k.band]);
        const key = `knob:${i}:${k.band}`;
        knob.scale.setScalar(damp(knob.scale.x, S.hover === key || (S.drag && S.drag.key === key) ? 1.13 : 1, 18, dt));
      }

      // the sleeve hops when its record changes, and the one that is playing gets a lit edge
      S.pop[i] = Math.max(0, S.pop[i] - dt * 3.2);
      const live = dj.live === i;
      if (R.sleeve[i]) {
        const hop = Math.sin(S.pop[i] * Math.PI);
        R.sleeve[i].position.y = SLEEVE.base + hop * 0.03;
        R.sleeve[i].scale.setScalar(1 + hop * 0.05 + (S.hover === `sleeve:${i}:` ? 0.025 : 0));
      }
      assets.sleeve[i].emissiveIntensity = damp(assets.sleeve[i].emissiveIntensity, live ? 0.5 : 0.2, 6, dt);
      assets.tag[i].color.copy(_c).multiplyScalar(live ? 1.4 + show.beat * 1.2 : 0.06);

      // level meter: twelve lamps a side
      const level = d.vu * MIXER.vu.count;
      for (let j = 0; j < MIXER.vu.count; j++) {
        const lamp = j >= 10 ? RED : j >= 8 ? AMBER : GREEN;
        const k = clamp(level - j, 0, 1);
        mesh.setColorAt(n++, _c2.copy(lamp).multiplyScalar(0.035 + k * 0.97));
      }

      // previous / next
      S.padHit[i] = Math.max(0, S.padHit[i] - dt * 3.5);
      const padHover = S.hover === `pad:${i}:` ? 1 : 0;
      assets.padGlow[i].color.copy(_c).multiplyScalar(0.75 + padHover * 0.7 + S.padHit[i] * 2.6 + show.beat * 0.3 * on);
      if (R.pad[i]) R.pad[i].position.y = TABLE.top + 0.019 - S.padHit[i] * 0.005;
    }

    if (R.cross) R.cross.position.x = (dj.crossfade - 0.5) * MIXER.cross.travel;

    // four lamps that count the beats of the bar
    const beat = show.beatIndex % 4;
    for (let j = 0; j < 4; j++) {
      const k = j === beat ? show.beat : 0;
      mesh.setColorAt(n++, _c2.copy(j === 0 ? RED : AMBER).multiplyScalar(0.04 + k));
    }
    mesh.instanceColor.needsUpdate = true;

    // the sign and the light strips breathe on their own, and pulse with the music when it plays
    const breathe = 0.82 + 0.18 * Math.sin(show.time * 1.3);
    const pulse = on * show.beat;
    assets.neonGlow.color.copy(_c).multiplyScalar((1.15 + pulse * 1.5) * breathe);
    assets.neonCore.color.setRGB(1, 1, 1).lerp(_c, 0.35).multiplyScalar((1.9 + pulse * 2.2) * breathe);
    assets.strip.color.copy(_c).multiplyScalar(0.9 + pulse * 2.4 + on * show.energy * 0.8);
  });

  const station = STATIONS.dj;
  const onHotspot = (e) => {
    const st = getState();
    if (st.phase !== 'live' || st.view !== 'walk') return;
    e.stopPropagation();
    goTo('dj');
  };
  const hotspotCursor = (hover) => () => {
    const st = getState();
    if (st.view === 'walk') gl.domElement.style.cursor = hover && st.phase === 'live' ? 'pointer' : '';
  };

  return (
    <group ref={group} position={station.pos} rotation={[0, station.rotY, 0]}>
      {/* ---- the table: a road case with a walnut top ---- */}
      <mesh position={[0, TABLE.top - 0.025, table.zc]} material={assets.top} castShadow receiveShadow>
        <boxGeometry args={[table.W, 0.05, table.depth]} />
      </mesh>
      <Boxes items={table.black} material={m.blackSatin} castShadow />
      <Boxes items={table.gold} material={m.goldSoft} />
      <Boxes items={table.strips} material={assets.strip} />
      <instancedMesh ref={spines} args={[assets.ledGeo, assets.spine, crate.length]} frustumCulled={false} />

      {/* the sign, facing the house */}
      <group position={[0, 0.47, TABLE.zFar - 0.012]} rotation={[0, Math.PI, 0]}>
        <mesh material={assets.neonGlow}>
          <planeGeometry args={[1.5, 0.47]} />
        </mesh>
        <mesh position={[0, 0, 0.003]} material={assets.neonCore}>
          <planeGeometry args={[1.5, 0.47]} />
        </mesh>
      </group>

      {/* ---- two turntables ---- */}
      {[0, 1].map((i) => (
        <group key={i} position={[DECK.x[i], 0, DECK.z]}>
          <mesh position={[0, TABLE.top + DECK.h / 2, 0]} geometry={assets.deckBody} material={m.blackSatin} castShadow />
          <mesh position={[0, DECK_TOP + 0.0008, 0]} rotation={FLAT} material={assets.deckFace[i]} receiveShadow>
            <planeGeometry args={[DECK.w - 0.014, DECK.d - 0.014]} />
          </mesh>
          {/* platter and mat */}
          <mesh position={[DECK.platter.x, DECK_TOP + 0.01, DECK.platter.z]} material={assets.platter} castShadow>
            <cylinderGeometry args={[DECK.platter.r, DECK.platter.r, 0.02, 72]} />
          </mesh>
          <mesh position={[DECK.platter.x, PLATTER_TOP + 0.001, DECK.platter.z]} rotation={FLAT} material={m.rubber}>
            <circleGeometry args={[DECK.platter.r - 0.006, 72]} />
          </mesh>
          {/* the record */}
          <group ref={(el) => (R.spin[i] = el)} position={[DECK.platter.x, RECORD_TOP, DECK.platter.z]}>
            <mesh rotation={FLAT} material={assets.vinyl}>
              <circleGeometry args={[DECK.record, 96]} />
            </mesh>
            <mesh position={[0, 0.0008, 0]} rotation={FLAT} material={assets.label[i]}>
              <circleGeometry args={[DECK.label, 48]} />
            </mesh>
          </group>
          <mesh position={[DECK.platter.x, RECORD_TOP + 0.0016, DECK.platter.z]} rotation={FLAT} material={assets.sheen}>
            <circleGeometry args={[DECK.record, 64]} />
          </mesh>
          <mesh position={[DECK.platter.x, RECORD_TOP + 0.006, DECK.platter.z]} material={m.chrome}>
            <cylinderGeometry args={[0.0036, 0.0036, 0.014, 12]} />
          </mesh>

          {/* tonearm */}
          <group position={[DECK.pivot.x, DECK_TOP, DECK.pivot.z]}>
            <mesh position={[0, 0.019, 0]} material={m.blackSatin} castShadow>
              <cylinderGeometry args={[0.026, 0.031, 0.038, 24]} />
            </mesh>
            <group ref={(el) => (R.arm[i] = el)} position={[0, 0.046, 0]}>
              <Rod a={ARM_A} b={ARM_B} radius={0.0042} material={m.chrome} castShadow />
              <mesh position={[-0.052, 0.002, 0]} rotation={[0, 0, Math.PI / 2]} material={m.steel}>
                <cylinderGeometry args={[0.015, 0.015, 0.034, 20]} />
              </mesh>
              <mesh position={[DECK.arm - 0.012, -0.0095, 0]} material={m.blackSatin}>
                <boxGeometry args={[0.036, 0.007, 0.017]} />
              </mesh>
              <mesh position={[DECK.arm, -0.016, 0]} material={assets.cap}>
                <boxGeometry args={[0.012, 0.008, 0.012]} />
              </mesh>
              <mesh position={[0, 0.006, 0]} material={m.chrome}>
                <cylinderGeometry args={[0.012, 0.012, 0.02, 16]} />
              </mesh>
            </group>
          </group>

          {/* start / stop, and the little red lamp beside the platter */}
          <mesh ref={(el) => (R.play[i] = el)} position={[DECK.button.x, DECK_TOP + 0.006, DECK.button.z]} material={assets.play[i]}>
            <boxGeometry args={[DECK.button.w, 0.012, DECK.button.d]} />
          </mesh>
          <mesh position={[-0.205, DECK_TOP + 0.008, 0.108]} material={assets.strobe[i]}>
            <cylinderGeometry args={[0.008, 0.01, 0.016, 14]} />
          </mesh>

          {/* pitch */}
          <group ref={(el) => (R.pitch[i] = el)} position={[DECK.pitch.x, DECK_TOP + 0.01, DECK.pitch.z]}>
            <mesh material={assets.cap} castShadow>
              <boxGeometry args={[0.04, 0.018, 0.02]} />
            </mesh>
            <mesh position={[0, 0.0096, 0]} material={assets.redLine}>
              <boxGeometry args={[0.04, 0.0012, 0.003]} />
            </mesh>
          </group>
        </group>
      ))}

      {/* ---- the mixer ---- */}
      <group position={[0, 0, MIXER.z]}>
        <mesh position={[0, TABLE.top + MIXER.h / 2, 0]} geometry={assets.mixerBody} material={m.blackSatin} castShadow />
        <mesh position={[0, MIXER_TOP + 0.0008, 0]} rotation={FLAT} material={assets.mixerFace} receiveShadow>
          <planeGeometry args={[MIXER.w - 0.012, MIXER.d - 0.012]} />
        </mesh>
        {[0, 1].map((i) => (
          <group key={i}>
            {MIXER.knobs.map((k) => (
              <Knob key={k.band} position={[MIXER.channelX[i], MIXER_TOP, k.z]} accent={k.band === 'filter'} assets={assets} refFn={(el) => (R.knob[i][k.band] = el)} />
            ))}
            <group ref={(el) => (R.fader[i] = el)} position={[MIXER.channelX[i], MIXER_TOP + 0.01, MIXER.fader.z]}>
              <mesh material={assets.cap} castShadow>
                <boxGeometry args={[0.038, 0.02, 0.02]} />
              </mesh>
              <mesh position={[0, 0.0106, 0]} material={assets.white}>
                <boxGeometry args={[0.038, 0.0012, 0.003]} />
              </mesh>
            </group>
          </group>
        ))}
        <group ref={(el) => (R.cross = el)} position={[0, MIXER_TOP + 0.01, MIXER.cross.z]}>
          <mesh material={assets.cap} castShadow>
            <boxGeometry args={[0.022, 0.022, 0.042]} />
          </mesh>
          <mesh position={[0, 0.0116, 0]} material={assets.redLine}>
            <boxGeometry args={[0.003, 0.0012, 0.042]} />
          </mesh>
        </group>
      </group>
      <instancedMesh ref={leds} args={[assets.ledGeo, assets.led, LED_COUNT]} frustumCulled={false} />

      {/* ---- previous / next ---- */}
      {[0, 1].map((i) => (
        <group key={i} ref={(el) => (R.pad[i] = el)} position={[PADS.x[i], TABLE.top + 0.019, PADS.z]}>
          <mesh geometry={assets.padGeo} material={assets.padBody} castShadow />
          <mesh position={[0, 0.0138, 0]} rotation={FLAT} material={assets.padGlow[i]}>
            <planeGeometry args={[PADS.w - 0.02, PADS.d - 0.012]} />
          </mesh>
        </group>
      ))}

      {/* ---- the sleeves of the two records that are on ---- */}
      {[0, 1].map((i) => (
        <group key={i} position={[DECK.x[i], 0, SLEEVE.z]}>
          <group ref={(el) => (R.sleeve[i] = el)} position={[0, SLEEVE.base, 0]} rotation={[-SLEEVE.lean, 0, 0]}>
            <mesh position={[0, SLEEVE.size / 2, 0]} material={assets.sleeve[i]}>
              <planeGeometry args={[SLEEVE.size, SLEEVE.size]} />
            </mesh>
            <mesh position={[0, SLEEVE.size / 2, -0.004]} material={assets.card} castShadow>
              <boxGeometry args={[SLEEVE.size + 0.008, SLEEVE.size + 0.008, 0.006]} />
            </mesh>
            {/* the same art on the back, for the house */}
            <mesh position={[0, SLEEVE.size / 2, -0.0075]} rotation={[0, Math.PI, 0]} material={assets.sleeve[i]}>
              <planeGeometry args={[SLEEVE.size, SLEEVE.size]} />
            </mesh>
          </group>
          {/* the little rail it leans on, with a lamp for the record that is playing */}
          <mesh position={[0, TABLE.top + 0.008, 0.012]} material={m.blackSatin}>
            <boxGeometry args={[SLEEVE.size + 0.03, 0.016, 0.03]} />
          </mesh>
          <mesh position={[0, TABLE.top + 0.012, 0.028]} material={assets.tag[i]}>
            <boxGeometry args={[SLEEVE.size - 0.02, 0.006, 0.004]} />
          </mesh>
          <Rod a={STAND_A} b={STAND_B} radius={0.005} material={m.blackSatin} />
        </group>
      ))}

      {/* everything you can put a hand on */}
      <mesh
        position={[0, TABLE.top + 0.17, table.zc]}
        visible={false}
        onPointerDown={(e) => api.down(e)}
        onPointerMove={(e) => api.move(e)}
        onPointerUp={(e) => api.up(e)}
        onPointerCancel={(e) => api.up(e)}
        onPointerOut={() => api.out()}
      >
        <boxGeometry args={[table.W + 0.06, 0.38, table.depth + 0.04]} />
      </mesh>

      {/* while walking: click the booth to step up to it */}
      <mesh position={[0, 0.72, table.zc]} visible={false} onClick={onHotspot} onPointerOver={hotspotCursor(true)} onPointerOut={hotspotCursor(false)}>
        <boxGeometry args={[table.W + 0.3, 1.5, table.depth + 0.5]} />
      </mesh>
    </group>
  );
}
