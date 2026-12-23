import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { useStore, getState } from '../state/store.js';
import { EYE, START, STAGE, STATIONS, floorY, stationToWorld, walkable } from './layout.js';
import { clamp, damp, easeInOutCubic, smoothstep } from '../utils/math.js';
import { chapterIndexForZ } from '../content/profile.js';
import { input, emitStationKey, isTyping } from './input.js';
import { rig } from './show.js';
import { focusFit } from './focus.js';
import { audio } from '../audio/engine.js';

// The visitor. First-person camera with four states:
//   gate   - waiting behind the ticket screen, gently swaying
//   walk   - free movement (keys, scroll wheel, drag to look; on phones swipe to walk, or the joystick)
//   travel - gliding along a path to a station, or stepping back from one
//   focus  - standing at the DJ booth or the marimba

const WALK_FOV = 64;
const UP = new THREE.Vector3(0, 1, 0);
const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');

function lookQuat(from, to, out) {
  _m.lookAt(from, to, UP);
  return out.setFromRotationMatrix(_m);
}

function focusPose(key, W, H, coarse) {
  const f = STATIONS[key].focus;
  const eye = new THREE.Vector3().fromArray(stationToWorld(key, f.eye, []));
  const target = new THREE.Vector3().fromArray(stationToWorld(key, f.target, []));
  // Step back until the whole instrument fits in the part of the screen the panel leaves free.
  const fit = focusFit(key, W, H, coarse);
  eye.sub(target).multiplyScalar(fit.k).add(target);
  const quat = lookQuat(eye, target, new THREE.Quaternion());
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(quat);
  return { pos: eye, quat, fov: f.fov, target, right, pan: fit.pan, offX: fit.offX, offY: fit.offY };
}

export function Player() {
  const { camera, gl, size } = useThree();
  const view = useStore((s) => s.view);
  const phase = useStore((s) => s.phase);
  const touch = useStore((s) => s.touch);

  // Set when the hall has just been built again under a visitor who was already inside
  // (Experience.jsx): where they stood, or an empty note if they were at an instrument.
  const [back] = useState(() => {
    const b = rig.resume || null;
    rig.resume = null;
    return b;
  });
  const cut = useRef(!!back); // go back to the instrument at once, without the walk up to it
  const S = useRef({
    mode: 'gate',
    x: back?.x ?? START.x,
    z: back?.z ?? START.z,
    yaw: back?.yaw ?? 0,
    pitch: -0.05,
    eyeY: floorY(back?.x ?? START.x, back?.z ?? START.z) + EYE,
    bob: 0,
    stepIndex: 0,
    speed: 0,
    station: null,
    travel: null,
    focus: null,
    px: 0,
    py: 0,
    pan: 0,
    offX: 0, // how far the picture is slid to make room for a side panel, in pixels
    offY: 0,
    t: 0,
    looked: -10, // when the visitor last turned the view by hand
  });
  // the window's size as it is now, for code that runs long after it was set up
  const frame = useRef(size);
  frame.current = size;

  // ---- input listeners ------------------------------------------------------------------------
  useEffect(() => {
    const el = gl.domElement;
    let dragId = null;
    let lastX = 0;
    let lastY = 0;
    let swipe = null; // a finger on the screen: { x, y, axis }, where axis becomes 'walk' or 'look'

    const down = (e) => {
      if (S.current.mode !== 'walk') return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      dragId = e.pointerId;
      lastX = e.clientX;
      lastY = e.clientY;
      swipe = e.pointerType === 'touch' ? { x: e.clientX, y: e.clientY, axis: null } : null;
    };
    const move = (e) => {
      input.px = (e.clientX / window.innerWidth) * 2 - 1;
      input.py = -((e.clientY / window.innerHeight) * 2 - 1);
      if (dragId !== e.pointerId) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      if (swipe) {
        // With a finger, the first few pixels decide: up or down the screen is a scroll, which
        // walks (swipe up to go forward, as on any page); sideways looks around.
        if (!swipe.axis) {
          const ax = Math.abs(e.clientX - swipe.x);
          const ay = Math.abs(e.clientY - swipe.y);
          if (Math.max(ax, ay) < 8) return;
          swipe.axis = ay > ax ? 'walk' : 'look';
        }
        if (swipe.axis === 'walk') {
          input.wheel = clamp(input.wheel - dy * 0.017, -9, 9);
          getState().markMoved();
          return;
        }
      }
      input.lookDX += dx;
      input.lookDY += dy;
    };
    const up = (e) => {
      if (dragId === e.pointerId) dragId = null;
    };
    // Scrolling walks, wherever the pointer is: over the hall, or over the name, the menu and the
    // program notes that lie on top of it. Only something that scrolls by itself (the liner notes,
    // the printed program) keeps the wheel, and so does the browser's own zoom.
    const scrollsItself = (el) => {
      for (let n = el; n instanceof Element && n !== document.body; n = n.parentElement) {
        const o = getComputedStyle(n).overflowY;
        if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight + 1) return true;
      }
      return false;
    };
    const wheel = (e) => {
      if (getState().phase !== 'live' || getState().programOpen) return;
      if (e.ctrlKey || e.metaKey || scrollsItself(e.target)) return;
      e.preventDefault();
      if (S.current.mode !== 'walk') return;
      const unit = e.deltaMode === 1 ? 32 : 1;
      input.wheel = clamp(input.wheel + e.deltaY * unit * 0.0105, -9, 9);
      getState().markMoved();
    };
    const keydown = (e) => {
      if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      const s = getState();
      if (s.phase !== 'live' || s.programOpen) return;
      const mode = S.current.mode;
      if (mode === 'focus' || (mode === 'travel' && s.view !== 'walk')) {
        if (e.code === 'Escape') {
          s.setView('walk');
          return;
        }
        emitStationKey('down', e);
        return;
      }
      // Space and Enter belong to the button or link that has the focus, when one does
      const onControl = e.target instanceof Element && e.target.closest('button, a[href], [role="slider"], summary');
      if (onControl && (e.code === 'Space' || e.code === 'Enter')) return;
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      input.keys.add(e.code);
      if ((e.code === 'KeyE' || e.code === 'Enter') && s.near) s.setView(s.near);
      if (/^(Key[WASD]|Arrow)/.test(e.code)) s.markMoved();
    };
    const keyup = (e) => {
      input.keys.delete(e.code);
      if (S.current.mode === 'focus') emitStationKey('up', e);
    };
    const blur = () => input.keys.clear();

    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    window.addEventListener('blur', blur);
    return () => {
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
      window.removeEventListener('blur', blur);
    };
  }, [gl]);

  // ---- leaving the ticket screen ----------------------------------------------------------------
  useEffect(() => {
    if (phase === 'live' && S.current.mode === 'gate') {
      S.current.mode = 'walk';
      input.wheel = back ? 0 : 3.4; // a few unprompted steps forward, out from under the balcony
    }
  }, [phase, back]);

  // ---- travelling to and from the stations -------------------------------------------------------
  useEffect(() => {
    const st = S.current;
    if (st.mode === 'gate') return;
    const from = { pos: camera.position.clone(), quat: camera.quaternion.clone(), fov: camera.fov, offX: st.offX, offY: st.offY };
    const instant = getState().reducedMotion || cut.current;
    cut.current = false;

    if (view === 'walk') {
      if (st.mode === 'walk') return;
      // step back from the instrument
      const key = st.station || 'dj';
      const exit = stationToWorld(key, STATIONS[key].exit, []);
      const centre = STATIONS[key].pos;
      const yaw = Math.atan2(-(centre[0] - exit[0]), -(centre[2] - exit[2]));
      const pos = new THREE.Vector3(exit[0], STAGE.y + EYE, exit[2]);
      _e.set(-0.2, yaw, 0);
      const quat = new THREE.Quaternion().setFromEuler(_e);
      st.travel = {
        curve: new THREE.LineCurve3(from.pos, pos),
        from,
        to: { pos, quat, fov: WALK_FOV, offX: 0, offY: 0 },
        T: instant ? 0.01 : clamp(from.pos.distanceTo(pos) / 7, 1.2, 3.6),
        t: 0,
        direct: true,
        home: true, // on the way back to the floor, not to an instrument
        then: () => {
          st.x = exit[0];
          st.z = exit[2];
          st.yaw = yaw;
          st.pitch = -0.2;
          st.eyeY = STAGE.y + EYE;
          st.mode = 'walk';
          st.station = null;
        },
      };
      st.mode = 'travel';
      return;
    }

    // heading to a station
    if (getState().arrived) getState().setArrived(false); // (a hall built again starts on its way there)
    const to = focusPose(view, frame.current.width, frame.current.height, getState().touch);
    const pts = [from.pos.clone()];
    const eyeAt = (x, z) => new THREE.Vector3(x, floorY(x, z) + EYE, z);
    const wasFocus = st.mode === 'focus' || (st.mode === 'travel' && st.station);
    if (wasFocus) {
      pts.push(new THREE.Vector3(0, STAGE.y + EYE + 0.25, -6.6));
    } else {
      if (st.z > 0.6) {
        // in the house: down the centre aisle and up the steps
        if (Math.abs(st.x) > 1.3 && st.z > 3) pts.push(eyeAt(0, Math.max(st.z - 2.5, 3.4)));
        if (st.z > 4.5) pts.push(eyeAt(0, 3.2));
        pts.push(eyeAt(0, -0.5));
      }
      const sp = STATIONS[view];
      const centreX = sp.pos[0];
      const px = st.z > 0.6 ? 0 : st.x;
      const pz = st.z > 0.6 ? -0.5 : st.z;
      if (pz > sp.pos[2] - 0.9) {
        // approaching from the audience side: go around the instrument, on the side we are on
        const inner = sp.via[0];
        const outer = centreX - (inner - centreX);
        const useInner = Math.abs(px - inner) <= Math.abs(px - outer);
        pts.push(new THREE.Vector3(useInner ? inner : outer, STAGE.y + EYE, sp.via[1]));
      }
    }
    pts.push(to.pos.clone());
    const curve = pts.length > 2 ? new THREE.CatmullRomCurve3(pts, false, 'centripetal') : new THREE.LineCurve3(pts[0], pts[1]);
    const length = curve.getLength();
    st.travel = {
      curve,
      from,
      to,
      T: instant ? 0.01 : clamp(length / 8.5, 1.5, 4.6),
      t: 0,
      direct: pts.length <= 2 || wasFocus,
      then: () => {
        st.mode = 'focus';
        st.focus = to;
        st.px = 0;
        st.py = 0;
      },
    };
    st.station = view;
    st.mode = 'travel';
    input.keys.clear();
    input.wheel = 0;
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps

  // Re-frame the instrument when the window changes shape.
  useEffect(() => {
    const st = S.current;
    if (st.mode === 'focus' && st.station) st.focus = focusPose(st.station, size.width, size.height, touch);
    else if (st.mode === 'travel' && st.station && st.travel && !st.travel.home) {
      // still on the way there: aim for where the instrument sits in the new shape of window
      const tr = st.travel;
      const next = focusPose(st.station, size.width, size.height, touch);
      const end = tr.curve.points ? tr.curve.points[tr.curve.points.length - 1] : tr.curve.v2;
      end.copy(next.pos);
      tr.curve.needsUpdate = true;
      Object.assign(tr.to, next);
    }
  }, [size.width, size.height, touch]);

  // ---- every frame ---------------------------------------------------------------------------------
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const st = S.current;
    const store = getState();
    st.t += dt;
    const aspect = size.width / size.height;
    let fov = camera.fov;

    // A jump requested by the interface (for example "back to the top of the aisle").
    if (rig.teleport && st.mode !== 'gate') {
      const tp = rig.teleport;
      rig.teleport = null;
      st.x = tp.x;
      st.z = tp.z;
      st.yaw = tp.yaw;
      st.pitch = -0.04;
      st.eyeY = floorY(tp.x, tp.z) + EYE;
      st.mode = 'walk';
      st.travel = null;
      st.station = null;
      st.offX = 0;
      st.offY = 0;
      input.wheel = 0;
    }

    if (st.mode === 'gate') {
      // idle sway behind the ticket
      camera.position.set(st.x + Math.sin(st.t * 0.22) * 0.25, st.eyeY + Math.sin(st.t * 0.31) * 0.05, st.z);
      _e.set(-0.03 + Math.sin(st.t * 0.27) * 0.012, Math.sin(st.t * 0.19) * 0.04, 0);
      camera.quaternion.setFromEuler(_e);
      fov = aspect < 1 ? 78 : WALK_FOV;
    } else if (st.mode === 'walk') {
      const k = input.keys;
      // look
      if (input.lookDX || input.lookDY) st.looked = st.t;
      st.yaw += input.lookDX * 0.0034;
      st.pitch = clamp(st.pitch + input.lookDY * 0.0028, -1.05, 0.9);
      input.lookDX = 0;
      input.lookDY = 0;
      const turn = (k.has('ArrowLeft') ? 1 : 0) - (k.has('ArrowRight') ? 1 : 0);
      st.yaw += turn * 1.9 * dt;

      // move
      const f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - input.joyY;
      const r = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) + input.joyX;
      const speed = k.has('ShiftLeft') || k.has('ShiftRight') ? 6.4 : 3.5;
      const wheelMove = input.wheel * (1 - Math.exp(-dt * 6));
      input.wheel -= wheelMove;
      if (Math.abs(input.wheel) < 0.002) input.wheel = 0;

      // Scrolling alone should carry a visitor straight down the aisle to the stage. Not while they
      // are looking around, though: the view they just turned to is theirs for a moment.
      if (Math.abs(wheelMove) > 0.0005 && f === 0 && r === 0 && st.z > 2.6 && Math.abs(st.x) < 1.3 && st.t - st.looked > 1.2) {
        st.yaw = Math.atan2(Math.sin(st.yaw), Math.cos(st.yaw));
        st.yaw = damp(st.yaw, 0, 2.2, dt);
        st.x = damp(st.x, 0, 2.2, dt);
      }

      const sin = Math.sin(st.yaw);
      const cos = Math.cos(st.yaw);
      const dx = (-sin * f + cos * r) * speed * dt - sin * wheelMove;
      const dz = (-cos * f - sin * r) * speed * dt - cos * wheelMove;
      let nx = st.x;
      let nz = st.z;
      if (walkable(st.x + dx, st.z + dz)) {
        nx = st.x + dx;
        nz = st.z + dz;
      } else if (walkable(st.x + dx, st.z)) nx = st.x + dx;
      else if (walkable(st.x, st.z + dz)) nz = st.z + dz;
      const moved = Math.hypot(nx - st.x, nz - st.z);
      st.x = nx;
      st.z = nz;
      st.speed = damp(st.speed, moved / Math.max(dt, 1e-4), 10, dt);

      // head bob and footsteps
      st.bob += moved * (Math.PI / 0.74);
      const stepIndex = Math.floor(st.bob / Math.PI);
      if (stepIndex !== st.stepIndex) {
        st.stepIndex = stepIndex;
        if (st.speed > 0.6) audio.footstep(st.z < 2.3 ? 'wood' : 'carpet', clamp(st.speed / 4, 0.4, 1.2));
      }
      const bobAmt = store.reducedMotion ? 0 : clamp(st.speed / 3.5, 0, 1) * 0.03;
      st.eyeY = damp(st.eyeY, floorY(st.x, st.z) + EYE, 12, dt);

      camera.position.set(st.x, st.eyeY + Math.abs(Math.sin(st.bob)) * bobAmt, st.z);
      _e.set(st.pitch, st.yaw, 0);
      camera.quaternion.setFromEuler(_e);
      fov = damp(camera.fov, aspect < 1 ? 78 : WALK_FOV, 6, dt);

      // what is the visitor near?
      store.setChapter(chapterIndexForZ(st.z));
      let near = null;
      if (st.z < 0.6) {
        let best = 4.6;
        for (const key of ['dj', 'marimba']) {
          const p = STATIONS[key].pos;
          const d = Math.hypot(st.x - p[0], st.z - p[2]);
          if (d < best) {
            best = d;
            near = key;
          }
        }
      }
      store.setNear(near);
    } else if (st.mode === 'travel') {
      const tr = st.travel;
      tr.t = Math.min(1, tr.t + dt / tr.T);
      const u = easeInOutCubic(tr.t);
      tr.curve.getPointAt(u, _v);
      camera.position.copy(_v);
      if (tr.direct) {
        camera.quaternion.slerpQuaternions(tr.from.quat, tr.to.quat, u);
      } else {
        tr.curve.getPointAt(Math.min(1, u + 0.07), _v2);
        if (_v2.distanceToSquared(_v) > 1e-6) {
          _v2.y = THREE.MathUtils.lerp(_v2.y, _v.y, 0.6);
          lookQuat(_v, _v2, _q);
        } else _q.copy(tr.to.quat);
        _q2.slerpQuaternions(tr.from.quat, _q, smoothstep(0, 0.2, u));
        camera.quaternion.slerpQuaternions(_q2, tr.to.quat, smoothstep(0.6, 1, u));
      }
      fov = THREE.MathUtils.lerp(tr.from.fov, tr.to.fov, smoothstep(0.35, 1, u));
      st.offX = THREE.MathUtils.lerp(tr.from.offX, tr.to.offX, u);
      st.offY = THREE.MathUtils.lerp(tr.from.offY, tr.to.offY, u);
      if (tr.t >= 1) {
        const then = tr.then;
        st.travel = null;
        then();
        store.setArrived(true);
      }
    } else if (st.mode === 'focus') {
      const fp = st.focus;
      // A little parallax, and tilt up toward the house when the pointer is near the top.
      // While a hand is on a record or a fader the view holds still, so the control stays under it.
      // Stations with small controls ask for less of it, so the controls do not slide away from the hand.
      if (!input.grab) {
        const sway = store.touch ? 0 : STATIONS[st.station].focus.sway ?? 1;
        st.px = damp(st.px, input.px * sway, 4, dt);
        st.py = damp(st.py, input.py * sway, 4, dt);
      }
      // on screens that cannot show the whole instrument, the slide control moves the view along it
      st.pan = damp(st.pan, input.pan * fp.pan, 5, dt);
      camera.position.copy(fp.pos).addScaledVector(fp.right, st.px * 0.07 + st.pan);
      camera.position.y += st.py * 0.03;
      _e.set(Math.max(0, st.py) * 0.2 + st.py * 0.035, -st.px * 0.06, 0);
      _q.setFromEuler(_e);
      camera.quaternion.copy(fp.quat).multiply(_q);
      fov = damp(camera.fov, fp.fov, 6, dt);
      st.offX = damp(st.offX, fp.offX, 8, dt);
      st.offY = damp(st.offY, fp.offY, 8, dt);
    }

    // Slide the picture sideways (or up, on phones) so the instrument sits beside its panel.
    const fovChanged = Math.abs(camera.fov - fov) > 0.01;
    if (fovChanged) camera.fov = fov;
    const ox = Math.round(st.offX);
    const oy = Math.round(st.offY);
    if (ox !== 0 || oy !== 0) camera.setViewOffset(size.width, size.height, ox, oy, size.width, size.height);
    else if (camera.view && camera.view.enabled) camera.clearViewOffset();
    else if (fovChanged) camera.updateProjectionMatrix();
    rig.x = camera.position.x;
    rig.y = camera.position.y;
    rig.z = camera.position.z;
    rig.mode = st.mode;
    rig.station = st.station;
  });

  return null;
}
