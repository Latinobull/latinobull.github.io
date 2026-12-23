import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

// Most of the architecture is boxes. Drawing each list of boxes as one instanced mesh keeps
// the whole hall to a few dozen draw calls.
//   items: [{ p: [x, y, z], s: [w, h, d], r?: [rx, ry, rz] }]

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

function fill(mesh, items) {
  items.forEach((it, i) => {
    _p.fromArray(it.p);
    _s.fromArray(it.s);
    if (it.r) _e.set(it.r[0], it.r[1], it.r[2]);
    else _e.set(0, 0, 0);
    _q.setFromEuler(_e);
    _m.compose(_p, _q, _s);
    mesh.setMatrixAt(i, _m);
  });
  mesh.instanceMatrix.needsUpdate = true;
}

function Instanced({ items, material, geometry, castShadow = false, receiveShadow = false }) {
  const ref = useRef();
  useLayoutEffect(() => {
    if (ref.current) fill(ref.current, items);
  }, [items]);
  if (!items.length) return null;
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, items.length]}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
      frustumCulled={false}
    />
  );
}

const unitBox = new THREE.BoxGeometry(1, 1, 1);
const unitSphere = new THREE.SphereGeometry(1, 14, 10);
const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 20);
const unitPlane = new THREE.PlaneGeometry(1, 1);
const unitOcta = new THREE.OctahedronGeometry(1, 0);

export const Boxes = (props) => <Instanced geometry={unitBox} {...props} />;
export const Spheres = (props) => <Instanced geometry={unitSphere} {...props} />;
export const Cylinders = (props) => <Instanced geometry={unitCyl} {...props} />;
export const Planes = (props) => <Instanced geometry={unitPlane} {...props} />;
export const Octas = (props) => <Instanced geometry={unitOcta} {...props} />;

// A cylinder running from point a to point b.
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
export function Rod({ a, b, radius = 0.02, material, segments = 10, castShadow = false }) {
  const { position, quaternion, length } = useMemo(() => {
    _a.fromArray(a);
    _b.fromArray(b);
    const dir = _b.clone().sub(_a);
    const len = dir.length();
    return {
      position: _a.clone().add(_b).multiplyScalar(0.5),
      quaternion: new THREE.Quaternion().setFromUnitVectors(_up, dir.normalize()),
      length: len,
    };
  }, [a, b]);
  return (
    <mesh position={position} quaternion={quaternion} material={material} castShadow={castShadow}>
      <cylinderGeometry args={[radius, radius, length, segments]} />
    </mesh>
  );
}

// A flat four-cornered surface with UVs in metres (so textures keep their real-world scale).
export function Quad({ corners, material, uvScale = [1, 1], receiveShadow = false, renderOrder = 0 }) {
  const geometry = useMemo(() => {
    const [a, b, c, d] = corners; // a,b = near edge left/right; c,d = far edge right/left
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array([...a, ...b, ...c, ...d]);
    const w = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const l = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    const u = w / uvScale[0];
    const v = l / uvScale[1];
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, u, 0, u, v, 0, v]), 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.computeVertexNormals();
    return g;
  }, [corners, uvScale]);
  return <mesh geometry={geometry} material={material} receiveShadow={receiveShadow} renderOrder={renderOrder} />;
}
