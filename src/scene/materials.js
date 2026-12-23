import * as THREE from 'three';

// Shared materials, created once. Lamps and glows that dim with the house lights are kept in
// `glow` so the lighting controller can drive them every frame.
//
// There are two kinds. Anything that shines (metal, lacquer, polished wood) is physically based.
// Matte surfaces (plaster, velvet, carpet, paint) use the plain diffuse model instead: it costs
// about half as much on every pixel, which on a laptop's built-in graphics is the difference
// between a smooth walk and a slow one, and with no shine there is nothing for the difference to
// show in.
//
// What the matte ones would miss is the soft light the others take from the environment map. They
// get it as a faint glow instead: `fill` times their own colour (for what faces the ceiling) plus
// `veil`, a trace of neutral light that keeps deep reds from going flat. The values were matched
// by eye and by measurement against the physically based version, and the lighting controller dims
// them with the house lights (see dimMatte).

const VEIL = [0.004, 0.004, 0.003];
const matteList = [];

export function matte(options, { fill = 0, veil = VEIL, tint } = {}) {
  const m = new THREE.MeshLambertMaterial(options);
  const glowAtFull = new THREE.Color(tint || m.color).multiplyScalar(fill);
  glowAtFull.r += veil[0];
  glowAtFull.g += veil[1];
  glowAtFull.b += veil[2];
  m.userData.fill = glowAtFull;
  m.emissive.copy(glowAtFull);
  matteList.push(m);
  return m;
}

// level: 1 with the house lights up, less as they go down
export function dimMatte(level) {
  for (let i = 0; i < matteList.length; i++) matteList[i].emissive.copy(matteList[i].userData.fill).multiplyScalar(level);
}

export const FLOOR = { fill: 0.18, veil: [0.004, 0.006, 0.004] };
export const CLOTH = { fill: 0.25, veil: [0.004, 0.008, 0.005] };
const VELVET = { fill: 0.3, veil: [0.012, 0.022, 0.014] };

let cache = null;

export function mats() {
  if (cache) return cache;
  const std = (o) => new THREE.MeshStandardMaterial(o);
  cache = {
    plaster: matte({ color: '#cbbb9a' }),
    plasterDeep: matte({ color: '#a8946e' }),
    wallRed: matte({ color: '#571019' }),
    woodDark: std({ color: '#2a170d', roughness: 0.48 }),
    woodMid: std({ color: '#4d2c19', roughness: 0.5 }),
    gold: std({ color: '#c99c4a', metalness: 1, roughness: 0.33 }),
    goldSoft: std({ color: '#b48d45', metalness: 0.85, roughness: 0.52 }),
    velvet: matte({ color: '#7c1322' }, VELVET),
    velvetDeep: matte({ color: '#4f0b15' }, VELVET),
    curtain: matte({ color: '#6a0d1a', side: THREE.DoubleSide }, CLOTH),
    black: matte({ color: '#050405' }),
    blackSatin: std({ color: '#0c0c0e', roughness: 0.45, metalness: 0.3 }),
    floorDark: matte({ color: '#160d0f' }, FLOOR),
    ceiling: matte({ color: '#2a1f20' }),
    brass: std({ color: '#b98f3d', metalness: 1, roughness: 0.25 }),
    copper: std({ color: '#b5653a', metalness: 1, roughness: 0.22 }),
    chrome: std({ color: '#c9ccd2', metalness: 1, roughness: 0.16 }),
    steel: std({ color: '#5b5e66', metalness: 0.9, roughness: 0.42 }),
    rubber: matte({ color: '#101012' }),
    drumHead: matte({ color: '#e9e1cf' }),
  };
  if (import.meta.env.DEV) window.__mats = cache;
  return cache;
}

// Emissive bits. `base` is the colour at full house lights; the lighting controller scales it.
export const glow = {
  lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 2.1, 0.95), toneMapped: false }),
  lampBase: new THREE.Color(3.4, 2.1, 0.95),
  crystal: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.2, 0.85), toneMapped: false }),
  crystalBase: new THREE.Color(1.5, 1.2, 0.85),
  aisle: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.25, 0.5), toneMapped: false }),
  aisleBase: new THREE.Color(2.2, 1.25, 0.5),
  foot: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.6, 0.8), toneMapped: false }),
  pool: new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.0, 0.62, 0.3),
    transparent: true,
    opacity: 0.5,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  }),
  dome: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.5, 0.5), toneMapped: false }),
};
