import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mats, glow } from './materials.js';
import { seatTransforms } from './layout.js';

// About a thousand theatre seats, drawn as three instanced meshes (velvet, wood frame, aisle
// lights). A seat faces -Z, toward the stage.
//
// Seats are drawn in the order they are listed, and a pixel that is already covered by something
// nearer costs next to nothing. So the rows nearest the viewer are listed first: from the doors
// when you look toward the stage, from the stage when you look back at the house. Seen down the
// aisle, where a row hides most of the one in front of it, that takes a third off the frame time
// on a laptop's built-in graphics.

function box(w, h, d, x, y, z, rx = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  g.translate(x, y, z);
  return g;
}

function buildGeometries() {
  const tilt = -0.14;
  const velvet = mergeGeometries([
    box(0.46, 0.6, 0.075, 0, 0.76, 0.17, tilt), // back cushion
    box(0.46, 0.1, 0.44, 0, 0.45, -0.06), // seat cushion
  ]);
  const wood = mergeGeometries([
    box(0.5, 0.6, 0.045, 0, 0.74, 0.225, tilt), // back shell
    box(0.47, 0.035, 0.45, 0, 0.385, -0.06), // seat pan
    box(0.05, 0.6, 0.44, -0.28, 0.3, 0.02), // left standard
    box(0.075, 0.045, 0.42, -0.28, 0.625, -0.01), // left armrest
  ]);
  const endStandard = mergeGeometries([
    box(0.05, 0.6, 0.44, 0, 0.3, 0.02),
    box(0.075, 0.045, 0.42, 0, 0.625, -0.01),
  ]);
  return { velvet, wood, endStandard };
}

const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);

// Instance data for a list of { x, y, z, yaw, wear? } in both drawing orders.
function pack(items, tinted) {
  const mat = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const build = (list) => {
    const matrices = new Float32Array(list.length * 16);
    const colors = tinted ? new Float32Array(list.length * 3) : null;
    list.forEach((it, i) => {
      q.setFromAxisAngle(UP, it.yaw);
      p.set(it.x, it.y, it.z);
      mat.compose(p, q, ONE);
      mat.toArray(matrices, i * 16);
      if (colors) colors.fill(it.wear, i * 3, i * 3 + 3);
    });
    return { matrices, colors };
  };
  const fromDoors = [...items].sort((a, b) => b.z - a.z);
  return { stage: build(fromDoors), doors: build(fromDoors.reverse()) };
}

function fill(mesh, data) {
  mesh.instanceMatrix.array.set(data.matrices);
  mesh.instanceMatrix.needsUpdate = true;
  if (data.colors) {
    mesh.instanceColor.array.set(data.colors);
    mesh.instanceColor.needsUpdate = true;
  }
}

export function Seats() {
  const m = mats();
  const geo = useMemo(buildGeometries, []);
  const seats = useMemo(seatTransforms, []);
  const velvetRef = useRef();
  const woodRef = useRef();
  const endRef = useRef();
  const lightRef = useRef();
  const facing = useRef('stage');

  // Row ends that need one extra standard, and the centre-aisle ends that carry a floor light.
  const ends = useMemo(() => {
    const extra = [];
    const lights = [];
    for (const s of seats) {
      const c = Math.cos(s.yaw);
      const sn = Math.sin(s.yaw);
      const at = (lx, lz) => [s.x + lx * c + lz * sn, s.y, s.z - lx * sn + lz * c];
      // A seat always carries its own left standard (-X side). Add the missing right one.
      const needsRight = s.side < 0 ? s.first : s.last;
      if (needsRight) extra.push({ p: at(0.28, 0), yaw: s.yaw });
      if (s.first && !s.balcony) {
        const lx = s.side < 0 ? 0.31 : -0.31;
        lights.push({ p: at(lx, 0.02), yaw: s.yaw });
      }
    }
    return { extra, lights };
  }, [seats]);

  const packs = useMemo(
    () => ({
      // slight wear: every seat a touch different
      seats: pack(seats.map((s, i) => ({ x: s.x, y: s.y, z: s.z, yaw: s.yaw, wear: 0.86 + ((Math.sin(i * 12.9898) * 43758.5453) % 1) * 0.14 })), true),
      ends: pack(ends.extra.map((e) => ({ x: e.p[0], y: e.p[1], z: e.p[2], yaw: e.yaw })), false),
    }),
    [seats, ends],
  );

  // From behind, a seat shows its wooden shell; from the stage, its cushions. Whichever faces the
  // viewer is drawn first, and all of them before the floor and walls they stand in front of.
  const order = (toward) => {
    fill(velvetRef.current, packs.seats[toward]);
    fill(woodRef.current, { matrices: packs.seats[toward].matrices });
    fill(endRef.current, packs.ends[toward]);
    woodRef.current.renderOrder = toward === 'stage' ? -3 : -2;
    endRef.current.renderOrder = woodRef.current.renderOrder;
    velvetRef.current.renderOrder = toward === 'stage' ? -2 : -3;
    facing.current = toward;
  };

  useLayoutEffect(() => {
    velvetRef.current.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(seats.length * 3), 3);
    order(facing.current);

    const mat = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const ls = new THREE.Vector3(0.016, 0.07, 0.2);
    ends.lights.forEach((e, i) => {
      q.setFromAxisAngle(UP, e.yaw);
      p.set(e.p[0], e.p[1] + 0.2, e.p[2]);
      mat.compose(p, q, ls);
      lightRef.current.setMatrixAt(i, mat);
    });
    lightRef.current.instanceMatrix.needsUpdate = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seats, ends, packs]);

  const look = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    camera.getWorldDirection(look);
    // well past sideways before the order turns round, so it does not flutter
    if (facing.current === 'stage' ? look.z > 0.3 : look.z < -0.3) order(facing.current === 'stage' ? 'doors' : 'stage');
  });

  return (
    <group>
      <instancedMesh ref={velvetRef} args={[geo.velvet, m.velvet, seats.length]} frustumCulled={false} />
      <instancedMesh ref={woodRef} args={[geo.wood, m.woodDark, seats.length]} frustumCulled={false} />
      <instancedMesh ref={endRef} args={[geo.endStandard, m.woodDark, ends.extra.length]} frustumCulled={false} />
      <instancedMesh ref={lightRef} args={[undefined, glow.aisle, ends.lights.length]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
      </instancedMesh>
    </group>
  );
}
