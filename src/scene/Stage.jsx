import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { MeshReflectorMaterial } from '@react-three/drei';
import { Boxes, Rod } from './Boxes.jsx';
import { mats, glow } from './materials.js';
import { labelTexture, woodTexture, FONT } from './textures.js';
import { slideTexture } from './screenArt.js';
import { STAGE, STAIR, HALL } from './layout.js';
import { useStore } from '../state/store.js';
import { chapters } from '../content/profile.js';
import { show } from './show.js';

const OH = STAGE.openHalf;
const SY = STAGE.y;

// --- velvet ---------------------------------------------------------------------------------

function drapeGeometry(side) {
  const cols = 96;
  const rows = 44;
  const height = STAGE.openTop - SY - 0.3;
  const tie = 0.37;
  const pos = [];
  const uv = [];
  const idx = [];
  for (let j = 0; j <= rows; j++) {
    const v = j / rows;
    const width =
      v > tie
        ? 0.8 + (3.1 - 0.8) * Math.pow((v - tie) / (1 - tie), 1.45)
        : 0.8 + (1.3 - 0.8) * Math.pow(1 - v / tie, 1.2);
    const amp = 0.1 + 0.07 * Math.min(1, width / 2.2);
    for (let i = 0; i <= cols; i++) {
      const u = i / cols;
      const x = side * (OH + 0.3 - u * width);
      const z = Math.sin(u * 12 * Math.PI * 2 + v * 1.7) * amp + Math.sin(u * 31 + v * 4.0) * 0.02;
      pos.push(x, SY + v * height, z);
      uv.push(u, v);
    }
  }
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i;
      const b = a + 1;
      const c = a + cols + 1;
      const d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function valanceGeometries() {
  const cols = 260;
  const rows = 12;
  const x0 = -OH - 0.3;
  const x1 = OH + 0.3;
  const top = STAGE.openTop + 0.15;
  const drop = (u) => 1.25 + 0.85 * Math.abs(Math.sin(u * 5 * Math.PI));
  const build = (yAt, zOff) => {
    const pos = [];
    const idx = [];
    const r = yAt.rows;
    for (let j = 0; j <= r; j++) {
      const v = j / r;
      for (let i = 0; i <= cols; i++) {
        const u = i / cols;
        const x = x0 + (x1 - x0) * u;
        const z = Math.sin(u * 64 * Math.PI) * 0.06 * (0.35 + v) + zOff;
        pos.push(x, yAt.fn(u, v), z);
      }
    }
    for (let j = 0; j < r; j++)
      for (let i = 0; i < cols; i++) {
        const a = j * (cols + 1) + i;
        idx.push(a, a + cols + 1, a + cols + 2, a, a + cols + 2, a + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  const cloth = build({ rows, fn: (u, v) => top - v * drop(u) }, 0);
  const fringe = build({ rows: 1, fn: (u, v) => top - drop(u) - v * 0.16 + 0.02 }, 0.03);
  return { cloth, fringe };
}

// --- big screen ------------------------------------------------------------------------------

function Screen() {
  const chapter = useStore((s) => s.chapter);
  const slides = useMemo(() => chapters.map((_, i) => slideTexture(i)), []);
  const front = useRef();
  const back = useRef();
  const state = useRef({ shown: 0, from: 0, t: 1 });

  useEffect(() => {
    const st = state.current;
    if (chapter === st.shown) return;
    st.from = st.shown;
    st.shown = chapter;
    st.t = 0;
    back.current.map = slides[st.from];
    front.current.map = slides[st.shown];
    back.current.needsUpdate = true;
    front.current.needsUpdate = true;
  }, [chapter, slides]);

  useFrame((_, dt) => {
    const st = state.current;
    if (st.t < 1) st.t = Math.min(1, st.t + dt / 0.9);
    const k = st.t * st.t * (3 - 2 * st.t);
    const lum = 0.42 + 0.9 * show.screen;
    front.current.opacity = k;
    front.current.color.setScalar(lum);
    back.current.color.setScalar(lum * (1 - k * 0.6));
  });

  const w = 15;
  const h = 6.2;
  const y = SY + 1.7 + h / 2;
  const z = STAGE.backZ + 0.75;
  return (
    <group position={[0, y, z]}>
      <mesh position={[0, 0, -0.12]} material={mats().black}>
        <boxGeometry args={[w + 0.5, h + 0.5, 0.2]} />
      </mesh>
      <mesh>
        <planeGeometry args={[w, h]} />
        <meshBasicMaterial ref={back} map={slides[0]} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0, 0.01]}>
        <planeGeometry args={[w, h]} />
        <meshBasicMaterial ref={front} map={slides[0]} toneMapped={false} transparent />
      </mesh>
      {/* legs */}
      {[-6.8, -2.3, 2.3, 6.8].map((x) => (
        <mesh key={x} position={[x, -h / 2 - 0.85, -0.12]} material={mats().black}>
          <boxGeometry args={[0.18, 1.7, 0.18]} />
        </mesh>
      ))}
    </group>
  );
}

// --- kettle drums in the upstage corner (a nod to the percussion section) -----------------------

function Timpano({ position, radius = 0.4 }) {
  const m = mats();
  return (
    <group position={position}>
      <mesh position={[0, 0.82, 0]} material={m.copper} castShadow>
        <sphereGeometry args={[radius, 28, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
      </mesh>
      <mesh position={[0, 0.83, 0]} material={m.drumHead}>
        <cylinderGeometry args={[radius * 1.0, radius * 1.0, 0.02, 32]} />
      </mesh>
      <mesh position={[0, 0.83, 0]} rotation={[Math.PI / 2, 0, 0]} material={m.chrome}>
        <torusGeometry args={[radius * 1.01, 0.016, 8, 40]} />
      </mesh>
      {[0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2 + 0.4;
        return (
          <Rod
            key={i}
            a={[Math.cos(a) * radius * 0.85, 0.72, Math.sin(a) * radius * 0.85]}
            b={[Math.cos(a) * radius * 1.15, 0, Math.sin(a) * radius * 1.15]}
            radius={0.018}
            material={m.chrome}
          />
        );
      })}
    </group>
  );
}

export function Stage({ reflect = true }) {
  const m = mats();

  const parts = useMemo(() => {
    const wood = [];
    const woodMid = [];
    const plaster = [];
    const plasterDeep = [];
    const gold = [];
    const black = [];
    const velvet = [];
    const rubber = [];
    const foot = [];

    const depth = STAGE.frontZ - STAGE.backZ;
    const cz = (STAGE.frontZ + STAGE.backZ) / 2;
    // stage block and its front face
    black.push({ p: [0, SY / 2 - 0.02, cz], s: [HALL.halfW * 2, SY - 0.04, depth] });
    wood.push({ p: [0, SY / 2, STAGE.frontZ + 0.03], s: [HALL.halfW * 2, SY, 0.08] });
    gold.push({ p: [0, SY - 0.04, STAGE.frontZ + 0.06], s: [HALL.halfW * 2, 0.08, 0.12] });
    gold.push({ p: [0, 0.16, STAGE.frontZ + 0.06], s: [HALL.halfW * 2, 0.05, 0.1] });
    for (let i = -12; i <= 12; i++) {
      if (Math.abs(i) < 2) continue;
      woodMid.push({ p: [i * 1.0, SY / 2 + 0.02, STAGE.frontZ + 0.075], s: [0.78, SY - 0.5, 0.03] });
    }

    // stairs
    const run = (STAIR.botZ - STAIR.topZ) / STAIR.steps;
    for (let k = 1; k < STAIR.steps; k++) {
      const top = (SY * (STAIR.steps - k)) / STAIR.steps;
      const z = STAIR.topZ + (k - 0.5) * run;
      woodMid.push({ p: [0, top / 2, z], s: [STAIR.half * 2, top, run] });
      velvet.push({ p: [0, top + 0.008, z], s: [2.5, 0.016, run + 0.01] });
      gold.push({ p: [0, top - 0.015, z + run / 2], s: [STAIR.half * 2 + 0.04, 0.03, 0.03] });
    }

    // proscenium wall
    const wz = STAGE.wallZ;
    plaster.push({ p: [-(OH + HALL.halfW) / 2 - 0.2, 7.5, wz], s: [HALL.halfW - OH + 0.4, 15.4, 0.9] });
    plaster.push({ p: [(OH + HALL.halfW) / 2 + 0.2, 7.5, wz], s: [HALL.halfW - OH + 0.4, 15.4, 0.9] });
    plaster.push({ p: [0, (STAGE.openTop + 15.2) / 2, wz], s: [OH * 2 + 0.2, 15.2 - STAGE.openTop, 0.9] });
    // gilded frame around the opening
    const fh = STAGE.openTop - SY;
    for (const s of [-1, 1]) {
      gold.push({ p: [s * (OH + 0.02), SY + fh / 2, wz + 0.1], s: [0.42, fh + 0.4, 1.2] });
      gold.push({ p: [s * (OH + 0.62), SY + fh / 2, wz + 0.42], s: [0.16, fh + 1.2, 0.3] });
      // fluted pilasters on the piers
      for (const dx of [1.3, 1.62, 1.94, 2.26]) {
        plasterDeep.push({ p: [s * (OH + dx), 7.0, wz + 0.5], s: [0.18, 11.0, 0.12] });
      }
      gold.push({ p: [s * (OH + 1.78), 12.75, wz + 0.5], s: [1.5, 0.55, 0.3] });
      gold.push({ p: [s * (OH + 1.78), 1.75, wz + 0.5], s: [1.5, 0.3, 0.3] });
      wood.push({ p: [s * (OH + 1.78), 0.8, wz + 0.5], s: [1.7, 1.6, 0.34] });
    }
    gold.push({ p: [0, STAGE.openTop + 0.02, wz + 0.1], s: [OH * 2 + 0.84, 0.42, 1.2] });
    gold.push({ p: [0, STAGE.openTop + 0.72, wz + 0.42], s: [OH * 2 + 1.6, 0.16, 0.3] });
    gold.push({ p: [0, 14.3, wz + 0.42], s: [HALL.halfW * 2, 0.14, 0.26] });
    gold.push({ p: [0, 13.6, wz + 0.42], s: [HALL.halfW * 2, 0.1, 0.22] });

    // black masking: backdrop, legs, border
    black.push({ p: [0, 7.5, STAGE.backZ - 0.1], s: [HALL.halfW * 2, 15, 0.2] });
    black.push({ p: [-OH - 0.4, 7.5, cz - 1.2], s: [0.2, 15, depth - 2] });
    black.push({ p: [OH + 0.4, 7.5, cz - 1.2], s: [0.2, 15, depth - 2] });
    black.push({ p: [0, STAGE.openTop + 1.0, cz - 1], s: [HALL.halfW * 2, 0.2, depth - 1.5] });

    // PA stacks just inside the curtain line
    for (const s of [-1, 1]) {
      rubber.push({ p: [s * 8.0, SY + 1.25, -2.9], s: [0.95, 2.5, 0.85] });
      black.push({ p: [s * 8.0, SY + 1.25, -2.46], s: [0.8, 2.3, 0.02] });
      rubber.push({ p: [s * 8.0, SY + 2.95, -2.9], s: [0.8, 0.8, 0.7] });
    }

    // footlights along the lip of the stage
    for (let i = -8; i <= 8; i++) {
      if (Math.abs(i) < 2) continue;
      rubber.push({ p: [i * 1.05, SY + 0.05, STAGE.frontZ - 0.18], s: [0.34, 0.1, 0.16] });
      foot.push({ p: [i * 1.05, SY + 0.07, STAGE.frontZ - 0.265], s: [0.3, 0.06, 0.01] });
    }
    return { wood, woodMid, plaster, plasterDeep, gold, black, velvet, rubber, foot };
  }, []);

  const drapes = useMemo(() => ({ left: drapeGeometry(-1), right: drapeGeometry(1), valance: valanceGeometries() }), []);

  const floorTex = useMemo(
    () => woodTexture({ seed: 21, planks: 10, base: [104, 62, 34], vary: 0.16, repeat: [13, 4] }),
    []
  );

  const crest = useMemo(
    () =>
      labelTexture({
        w: 512,
        h: 512,
        lines: [{ text: 'DG', size: 250, weight: 600, font: FONT.display }],
        color: '#2a1506',
      }),
    []
  );

  const floorW = OH * 2 + 0.6;
  const floorD = STAGE.frontZ - STAGE.backZ;

  return (
    <group>
      <Boxes items={parts.wood} material={m.woodDark} />
      <Boxes items={parts.woodMid} material={m.woodMid} />
      <Boxes items={parts.plaster} material={m.plaster} />
      <Boxes items={parts.plasterDeep} material={m.plasterDeep} />
      <Boxes items={parts.gold} material={m.gold} />
      <Boxes items={parts.black} material={m.black} />
      <Boxes items={parts.velvet} material={m.velvet} />
      <Boxes items={parts.rubber} material={m.rubber} />
      <Boxes items={parts.foot} material={glow.foot} />

      {/* stage floor */}
      <mesh position={[0, SY + 0.002, (STAGE.frontZ + STAGE.backZ) / 2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[floorW, floorD]} />
        {reflect ? (
          <MeshReflectorMaterial
            map={floorTex}
            resolution={1024}
            blur={[320, 90]}
            mixBlur={0.9}
            mixStrength={2.2}
            mirror={0.55}
            roughness={0.72}
            metalness={0.1}
            depthScale={0.6}
            minDepthThreshold={0.4}
            maxDepthThreshold={1.3}
            color="#b89a80"
          />
        ) : (
          <meshStandardMaterial map={floorTex} roughness={0.42} metalness={0.05} color="#b89a80" />
        )}
      </mesh>

      {/* handrails for the stairs */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <Rod a={[s * (STAIR.half + 0.06), SY + 0.92, STAIR.topZ + 0.05]} b={[s * (STAIR.half + 0.06), 0.92, STAIR.botZ]} radius={0.028} material={m.brass} />
          <Rod a={[s * (STAIR.half + 0.06), SY, STAIR.topZ + 0.05]} b={[s * (STAIR.half + 0.06), SY + 0.92, STAIR.topZ + 0.05]} radius={0.024} material={m.brass} />
          <Rod a={[s * (STAIR.half + 0.06), 0, STAIR.botZ]} b={[s * (STAIR.half + 0.06), 0.92, STAIR.botZ]} radius={0.024} material={m.brass} />
          <Rod a={[s * (STAIR.half + 0.06), SY / 2, (STAIR.topZ + STAIR.botZ) / 2]} b={[s * (STAIR.half + 0.06), SY / 2 + 0.92, (STAIR.topZ + STAIR.botZ) / 2]} radius={0.02} material={m.brass} />
        </group>
      ))}

      {/* house curtain, drawn open */}
      <group position={[0, 0, STAGE.wallZ - 0.75]}>
        <mesh geometry={drapes.left} material={m.curtain} />
        <mesh geometry={drapes.right} material={m.curtain} />
        <mesh geometry={drapes.valance.cloth} material={m.curtain} position={[0, 0, 0.12]} />
        <mesh geometry={drapes.valance.fringe} position={[0, 0, 0.12]}>
          <meshStandardMaterial color="#c79a48" metalness={0.8} roughness={0.5} side={THREE.DoubleSide} />
        </mesh>
        {[-1, 1].map((s) => (
          <group key={s} position={[s * (OH - 0.22), SY + (STAGE.openTop - SY - 0.3) * 0.37, 0.06]}>
            <mesh rotation={[Math.PI / 2, 0, 0]} material={m.gold}>
              <torusGeometry args={[0.46, 0.05, 8, 24]} />
            </mesh>
            <mesh position={[s * -0.42, -0.42, 0.12]} material={m.gold}>
              <coneGeometry args={[0.11, 0.62, 12]} />
            </mesh>
          </group>
        ))}
      </group>

      {/* crest over the proscenium */}
      <group position={[0, STAGE.openTop + 1.75, STAGE.wallZ + 0.52]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={m.gold}>
          <cylinderGeometry args={[1.05, 1.05, 0.16, 48]} />
        </mesh>
        <mesh position={[0, 0, 0.09]}>
          <circleGeometry args={[0.9, 48]} />
          <meshStandardMaterial map={crest} transparent metalness={0.6} roughness={0.5} />
        </mesh>
        <mesh rotation={[0, 0, 0]} material={m.gold}>
          <torusGeometry args={[1.05, 0.08, 10, 48]} />
        </mesh>
      </group>

      <Screen />

      <Timpano position={[6.55, SY, -8.75]} radius={0.42} />
      <Timpano position={[7.45, SY, -8.05]} radius={0.36} />
    </group>
  );
}
