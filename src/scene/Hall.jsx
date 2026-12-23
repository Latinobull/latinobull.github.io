import { useMemo } from 'react';
import * as THREE from 'three';
import { Boxes, Spheres, Planes, Octas, Quad } from './Boxes.jsx';
import { mats, matte, glow, FLOOR } from './materials.js';
import { carpetTexture, domeTexture, exitSignTexture, glowTexture, ornamentTexture } from './textures.js';
import { HALL, floorY } from './layout.js';

const W = HALL.halfW;
const BAY_Z = [0.1, 5.15, 10.2, 15.25, 20.3, 25.35, 30.4, 35.5];
const SLOPE = Math.atan(HALL.rake);

// The room itself: floor, walls, galleries, balcony, ceiling, chandelier, doors.
export function Hall() {
  const m = mats();

  const parts = useMemo(() => {
    const plaster = [];
    const plasterDeep = [];
    const wood = [];
    const woodMid = [];
    const gold = [];
    const red = [];
    const velvet = [];
    const floor = [];
    const ceiling = [];
    const lamps = [];
    const crystals = [];
    const pools = [];
    const black = [];

    // --- floor -------------------------------------------------------------------------
    floor.push({ p: [0, -0.06, 2.6], s: [W * 2, 0.12, 4.9] });
    const rakeLen = (HALL.backZ - HALL.rakeZ) / Math.cos(SLOPE);
    const midZ = (HALL.backZ + HALL.rakeZ) / 2;
    floor.push({ p: [0, floorY(0, midZ) - 0.06, midZ], s: [W * 2, 0.12, rakeLen], r: [-SLOPE, 0, 0] });

    // --- side walls ----------------------------------------------------------------------
    for (const side of [-1, 1]) {
      const x = side * W;
      plaster.push({ p: [x + side * 0.2, 7.5, 17], s: [0.4, 15.4, 37.4] });

      for (let b = 0; b < BAY_Z.length - 1; b++) {
        const z0 = BAY_Z[b];
        const z1 = BAY_Z[b + 1];
        const zc = (z0 + z1) / 2;
        const len = z1 - z0 - 0.8;
        const base = floorY(side * 12, zc);

        // wainscot with a gilded cap
        wood.push({ p: [x - side * 0.05, base + 1.15, zc], s: [0.1, 2.9, len] });
        wood.push({ p: [x - side * 0.09, base + 0.2, zc], s: [0.18, 0.5, len] });
        gold.push({ p: [x - side * 0.08, base + 2.62, zc], s: [0.16, 0.07, len] });

        // red damask panel under the gallery, framed in gold
        const pTop = HALL.galleryY - 0.75;
        const pBot = base + 2.95;
        if (pTop - pBot > 0.6) {
          const ph = pTop - pBot;
          const pc = (pTop + pBot) / 2;
          red.push({ p: [x - side * 0.03, pc, zc], s: [0.06, ph, len - 0.5] });
          gold.push({ p: [x - side * 0.05, pTop, zc], s: [0.1, 0.07, len - 0.4] });
          gold.push({ p: [x - side * 0.05, pBot, zc], s: [0.1, 0.07, len - 0.4] });
          gold.push({ p: [x - side * 0.05, pc, zc - (len - 0.4) / 2], s: [0.1, ph, 0.07] });
          gold.push({ p: [x - side * 0.05, pc, zc + (len - 0.4) / 2], s: [0.1, ph, 0.07] });
        }

        // tall panel above the gallery
        const uBot = HALL.galleryY + 1.7;
        const uTop = 13.0;
        const uc = (uBot + uTop) / 2;
        plasterDeep.push({ p: [x - side * 0.03, uc, zc], s: [0.06, uTop - uBot, len - 0.6] });
        gold.push({ p: [x - side * 0.05, uTop, zc], s: [0.1, 0.06, len - 0.5] });
        gold.push({ p: [x - side * 0.05, uBot, zc], s: [0.1, 0.06, len - 0.5] });
        gold.push({ p: [x - side * 0.05, uc, zc - (len - 0.5) / 2], s: [0.1, uTop - uBot, 0.06] });
        gold.push({ p: [x - side * 0.05, uc, zc + (len - 0.5) / 2], s: [0.1, uTop - uBot, 0.06] });
      }

      // pilasters with bases, capitals and sconces
      for (let b = 1; b < BAY_Z.length - 1; b++) {
        const z = BAY_Z[b];
        const base = floorY(side * 12, z);
        plaster.push({ p: [x - side * 0.17, 7.4, z], s: [0.34, 14.6, 0.72] });
        plaster.push({ p: [x - side * 0.27, 7.4, z], s: [0.14, 14.6, 0.46] });
        wood.push({ p: [x - side * 0.22, base + 0.6, z], s: [0.5, 1.8, 0.86] });
        gold.push({ p: [x - side * 0.22, 13.25, z], s: [0.52, 0.5, 0.92] });
        gold.push({ p: [x - side * 0.22, 12.9, z], s: [0.46, 0.12, 0.82] });

        // lower sconce (under the gallery) and upper sconce
        for (const y of [base + 4.05, 10.7]) {
          const lx = x - side * 0.62;
          gold.push({ p: [x - side * 0.42, y - 0.12, z], s: [0.3, 0.06, 0.08] });
          gold.push({ p: [lx, y - 0.2, z], s: [0.07, 0.22, 0.07] });
          lamps.push({ p: [lx, y + 0.06, z], s: [0.13, 0.17, 0.13] });
          pools.push({ p: [x - side * 0.36, y + 0.5, z], s: [3.6, 4.6, 1], r: [0, side * -Math.PI * 0.5, 0] });
        }
      }

      // cornice
      plaster.push({ p: [x - side * 0.3, 13.95, 17], s: [0.6, 0.7, 37.4] });
      gold.push({ p: [x - side * 0.45, 13.62, 17], s: [0.34, 0.12, 37.4] });
      gold.push({ p: [x - side * 0.55, 14.32, 17], s: [0.3, 0.1, 37.4] });

      // side gallery
      const gx = side * 12.15;
      const gz = 13.75;
      const gl = 24.5;
      plasterDeep.push({ p: [gx, HALL.galleryY - 0.2, gz], s: [1.7, 0.4, gl] });
      plaster.push({ p: [side * 11.3, HALL.galleryY + 0.42, gz], s: [0.24, 1.25, gl] });
      gold.push({ p: [side * 11.3, HALL.galleryY - 0.16, gz], s: [0.3, 0.1, gl] });
      gold.push({ p: [side * 11.3, HALL.galleryY + 1.0, gz], s: [0.3, 0.07, gl] });
      velvet.push({ p: [side * 11.3, HALL.galleryY + 1.1, gz], s: [0.36, 0.12, gl] });
      for (let k = 0; k < 9; k++) {
        const z = 2.6 + k * 2.75;
        lamps.push({ p: [side * 11.95, HALL.galleryY - 0.42, z], s: [0.09, 0.04, 0.09] });
      }
      // little lamps along the gallery front
      for (let k = 0; k < 6; k++) {
        const z = 3.4 + k * 4.2;
        gold.push({ p: [side * 11.12, HALL.galleryY + 0.25, z], s: [0.1, 0.05, 0.05] });
        lamps.push({ p: [side * 11.06, HALL.galleryY + 0.36, z], s: [0.075, 0.1, 0.075] });
      }
    }

    // --- rear balcony ----------------------------------------------------------------------
    const bz = HALL.balconyZ;
    plasterDeep.push({ p: [0, HALL.balconyY - 0.25, (bz + HALL.backZ) / 2], s: [W * 2, 0.5, HALL.backZ - bz] });
    for (let r = 0; r < 3; r++) {
      const z0 = bz + 1.05 + r * 1.15;
      plasterDeep.push({ p: [0, HALL.balconyY + (r * 0.42) / 2 + 0.02, (z0 + HALL.backZ) / 2], s: [W * 2, r * 0.42 + 0.05, HALL.backZ - z0] });
    }
    plaster.push({ p: [0, HALL.balconyY + 0.1, bz], s: [W * 2 - 3.2, 1.6, 0.3] });
    gold.push({ p: [0, HALL.balconyY - 0.66, bz - 0.02], s: [W * 2 - 3.2, 0.12, 0.38] });
    gold.push({ p: [0, HALL.balconyY + 0.86, bz - 0.02], s: [W * 2 - 3.2, 0.08, 0.38] });
    velvet.push({ p: [0, HALL.balconyY + 0.97, bz], s: [W * 2 - 3.2, 0.13, 0.42] });
    for (let i = -4; i <= 4; i++) {
      gold.push({ p: [i * 2.5, HALL.balconyY + 0.2, bz - 0.2], s: [0.05, 0.05, 0.12] });
      lamps.push({ p: [i * 2.5, HALL.balconyY + 0.32, bz - 0.27], s: [0.08, 0.11, 0.08] });
    }
    // downlights under the balcony
    for (let i = -3; i <= 3; i++)
      for (let k = 0; k < 3; k++) {
        lamps.push({ p: [i * 3.4, HALL.balconyY - 0.51, bz + 1.6 + k * 3.0], s: [0.12, 0.03, 0.12] });
      }

    // --- rear wall and doors ----------------------------------------------------------------
    plaster.push({ p: [0, 7.5, HALL.backZ + 0.2], s: [W * 2, 15.4, 0.4] });
    const by = floorY(0, HALL.backZ);
    wood.push({ p: [0, by + 1.3, HALL.backZ - 0.05], s: [W * 2 - 0.8, 2.8, 0.1] });
    gold.push({ p: [0, by + 2.72, HALL.backZ - 0.08], s: [W * 2 - 0.8, 0.07, 0.16] });
    for (const dx of [0, -8.6, 8.6]) {
      woodMid.push({ p: [dx - 0.52, by + 1.2, HALL.backZ - 0.14], s: [1.0, 2.4, 0.1] });
      woodMid.push({ p: [dx + 0.52, by + 1.2, HALL.backZ - 0.14], s: [1.0, 2.4, 0.1] });
      gold.push({ p: [dx, by + 2.48, HALL.backZ - 0.14], s: [2.3, 0.1, 0.16] });
      gold.push({ p: [dx - 1.1, by + 1.24, HALL.backZ - 0.14], s: [0.1, 2.5, 0.16] });
      gold.push({ p: [dx + 1.1, by + 1.24, HALL.backZ - 0.14], s: [0.1, 2.5, 0.16] });
      gold.push({ p: [dx - 0.1, by + 1.15, HALL.backZ - 0.22], s: [0.04, 0.5, 0.05] });
      gold.push({ p: [dx + 0.1, by + 1.15, HALL.backZ - 0.22], s: [0.04, 0.5, 0.05] });
    }

    // --- ceiling ------------------------------------------------------------------------------
    ceiling.push({ p: [0, HALL.ceilY + 0.15, 17], s: [W * 2, 0.3, 37.4] });
    for (let b = 1; b < BAY_Z.length - 1; b++) {
      plasterDeep.push({ p: [0, HALL.ceilY - 0.28, BAY_Z[b]], s: [W * 2, 0.56, 0.7] });
      gold.push({ p: [0, HALL.ceilY - 0.58, BAY_Z[b]], s: [W * 2, 0.06, 0.5] });
    }
    for (const bx of [-7.2, 7.2]) {
      plasterDeep.push({ p: [bx, HALL.ceilY - 0.26, 17.8], s: [0.7, 0.52, 35.4] });
      gold.push({ p: [bx, HALL.ceilY - 0.54, 17.8], s: [0.5, 0.06, 35.4] });
    }
    // small house downlights in the coffers
    for (let b = 0; b < BAY_Z.length - 1; b++) {
      const zc = (BAY_Z[b] + BAY_Z[b + 1]) / 2;
      for (const lx of [-10.2, 10.2]) lamps.push({ p: [lx, HALL.ceilY - 0.02, zc], s: [0.16, 0.03, 0.16] });
    }

    // --- chandelier -----------------------------------------------------------------------------
    const cz = 14;
    const rings = [
      { y: 12.5, r: 2.1, n: 26 },
      { y: 11.75, r: 1.45, n: 18 },
      { y: 11.1, r: 0.8, n: 10 },
    ];
    rings.forEach((ring) => {
      for (let i = 0; i < ring.n; i++) {
        const a = (i / ring.n) * Math.PI * 2;
        const lx = Math.cos(a) * ring.r;
        const lz = cz + Math.sin(a) * ring.r;
        lamps.push({ p: [lx, ring.y + 0.1, lz], s: [0.06, 0.09, 0.06] });
        crystals.push({ p: [lx, ring.y - 0.22, lz], s: [0.045, 0.11, 0.045] });
        if (i % 2 === 0) crystals.push({ p: [lx * 0.86, ring.y - 0.42, cz + Math.sin(a) * ring.r * 0.86], s: [0.035, 0.09, 0.035] });
      }
    });
    crystals.push({ p: [0, 10.55, cz], s: [0.16, 0.3, 0.16] });

    return { plaster, plasterDeep, wood, woodMid, gold, red, velvet, floor, ceiling, lamps, crystals, pools, black, rings, cz };
  }, []);

  const tex = useMemo(() => {
    const runner = matte({ map: carpetTexture(), color: '#ffffff' }, { fill: 0.25, tint: '#5a0e1a', veil: [0.008, 0.016, 0.01] });
    const cross = matte({ color: '#4a0b15' }, FLOOR);
    const dome = glow.dome;
    dome.map = domeTexture();
    dome.needsUpdate = true;
    glow.pool.map = glowTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0.22)');
    glow.pool.needsUpdate = true;
    const exit = new THREE.MeshBasicMaterial({ map: exitSignTexture(), toneMapped: false, color: new THREE.Color(1.6, 1.6, 1.6) });
    return { runner, cross, exit };
  }, []);

  const carpets = useMemo(() => {
    const A = HALL.aisleHalf;
    const y = (z) => floorY(0, z);
    const lift = 0.014;
    const strip = (x0, x1, z0, z1, l = lift) => [
      [x0, y(z1) + l, z1],
      [x1, y(z1) + l, z1],
      [x1, y(z0) + l, z0],
      [x0, y(z0) + l, z0],
    ];
    return {
      centre: [strip(-A, A, 2.35, HALL.rakeZ), strip(-A, A, HALL.rakeZ, HALL.backZ - 0.1)],
      cross: [
        strip(-W + 0.1, W - 0.1, 0.2, 4.95, 0.006),
        strip(-W + 0.1, W - 0.1, 32.35, HALL.backZ - 0.1, 0.006),
        strip(-W + 0.1, -11.35, 4.95, 32.35, 0.006),
        strip(11.35, W - 0.1, 4.95, 32.35, 0.006),
      ],
    };
  }, []);

  const by = floorY(0, HALL.backZ);

  return (
    <group>
      <Boxes items={parts.floor} material={m.floorDark} />
      <Boxes items={parts.plaster} material={m.plaster} />
      <Boxes items={parts.plasterDeep} material={m.plasterDeep} />
      <Boxes items={parts.wood} material={m.woodDark} />
      <Boxes items={parts.woodMid} material={m.woodMid} />
      <Boxes items={parts.gold} material={m.gold} />
      <Boxes items={parts.red} material={m.wallRed} />
      <Boxes items={parts.velvet} material={m.velvet} />
      <Boxes items={parts.ceiling} material={m.ceiling} />
      <Spheres items={parts.lamps} material={glow.lamp} />
      <Octas items={parts.crystals} material={glow.crystal} />
      <Planes items={parts.pools} material={glow.pool} />

      {carpets.centre.map((c, i) => (
        <Quad key={`c${i}`} corners={c} material={tex.runner} uvScale={[HALL.aisleHalf * 2, HALL.aisleHalf * 2]} renderOrder={2} />
      ))}
      {carpets.cross.map((c, i) => (
        <Quad key={`x${i}`} corners={c} material={tex.cross} renderOrder={1} />
      ))}

      {/* gilded ornament on the balcony and gallery fronts */}
      <mesh position={[0, HALL.balconyY + 0.1, HALL.balconyZ - 0.16]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[W * 2 - 3.2, 1.3]} />
        <OrnamentMaterial repeat={9} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 11.17, HALL.galleryY + 0.42, 13.75]} rotation={[0, side * -Math.PI * 0.5, 0]}>
          <planeGeometry args={[24.5, 1.05]} />
          <OrnamentMaterial repeat={11} />
        </mesh>
      ))}

      {/* ceiling dome and chandelier */}
      <mesh position={[0, HALL.ceilY - 0.02, parts.cz]} rotation={[Math.PI / 2, 0, 0]} material={glow.dome}>
        <circleGeometry args={[5.4, 64]} />
      </mesh>
      <mesh position={[0, HALL.ceilY - 0.12, parts.cz]} rotation={[Math.PI / 2, 0, 0]} material={m.gold}>
        <torusGeometry args={[5.4, 0.2, 10, 72]} />
      </mesh>
      {parts.rings.map((r, i) => (
        <mesh key={i} position={[0, r.y, parts.cz]} rotation={[Math.PI / 2, 0, 0]} material={m.gold}>
          <torusGeometry args={[r.r, 0.035, 8, 48]} />
        </mesh>
      ))}
      <mesh position={[0, 12.95, parts.cz]} material={m.gold}>
        <cylinderGeometry args={[0.04, 0.04, 4.0, 8]} />
      </mesh>
      <mesh position={[0, 12.05, parts.cz]} material={m.gold}>
        <cylinderGeometry args={[0.12, 0.3, 1.5, 12]} />
      </mesh>

      {/* exit signs over the rear doors */}
      {[0, -8.6, 8.6].map((dx) => (
        <mesh key={dx} position={[dx, by + 2.95, HALL.backZ - 0.18]} rotation={[0, Math.PI, 0]} material={tex.exit}>
          <planeGeometry args={[0.72, 0.34]} />
        </mesh>
      ))}
    </group>
  );
}

function OrnamentMaterial({ repeat }) {
  const material = useMemo(() => matte({ map: ornamentTexture({ repeat: [repeat, 1] }) }), [repeat]);
  return <primitive object={material} attach="material" />;
}
