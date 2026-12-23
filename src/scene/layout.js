// Shared measurements for the hall, in metres.
// Axes: +Y is up, the stage is toward -Z, the entrance doors are toward +Z.
// "Walking down the aisle" therefore means moving from z = 34 toward z = 0.

export const HALL = {
  halfW: 13, // side walls at x = ±13
  backZ: 35.5, // rear wall
  ceilY: 15,
  rake: 0.105, // floor rise per metre going back
  rakeZ: 5, // the floor is flat in front of this line
  aisleHalf: 1.25,
  seatX0: 1.5, // inner edge of each seat block
  seatPitch: 0.56,
  seatsPerSide: 17,
  rowZ0: 6.2,
  rowPitch: 1.0,
  rows: 26,
  rowCurveCenter: -80, // rows are arcs around a point far upstage
  balconyZ: 26,
  balconyY: 8.0,
  galleryY: 7.2,
};

export const STAGE = {
  y: 1.15,
  frontZ: 0.15,
  backZ: -11.5,
  openHalf: 9.5,
  openTop: 11.2,
  wallZ: -1.1, // centre of the proscenium wall
};

export const STAIR = { topZ: 0.15, botZ: 2.35, half: 1.7, steps: 6 };

export const EYE = 1.66;
export const START = { x: 0, z: 33.7 };

export function floorY(x, z) {
  if (z <= STAIR.topZ) return STAGE.y;
  if (z < STAIR.botZ && Math.abs(x) <= STAIR.half) {
    return (STAGE.y * (STAIR.botZ - z)) / (STAIR.botZ - STAIR.topZ);
  }
  if (z <= HALL.rakeZ) return 0;
  return (z - HALL.rakeZ) * HALL.rake;
}

// ---- Where the visitor can stand ------------------------------------------------------------

const RECTS = [
  { x0: -1.15, x1: 1.15, z0: 2.3, z1: 34.9 }, // centre aisle
  { x0: -12.25, x1: 12.25, z0: 32.6, z1: 34.9 }, // rear cross aisle
  { x0: -12.25, x1: 12.25, z0: 2.5, z1: 4.75 }, // front cross aisle
  { x0: -12.25, x1: -11.55, z0: 2.5, z1: 34.9 }, // side aisles
  { x0: 11.55, x1: 12.25, z0: 2.5, z1: 34.9 },
  { x0: -1.45, x1: 1.45, z0: -0.3, z1: 2.5 }, // stairs
  { x0: -7.1, x1: 7.1, z0: -9.7, z1: 0.0 }, // stage, between the curtains
  { x0: -8.7, x1: 8.7, z0: -9.7, z1: -2.7 }, // stage, behind the curtain line
];

// Things on stage you cannot walk through: [x, z, radius]
export const OBSTACLES = [
  [-4.9, -4.3, 1.75],
  [4.9, -4.1, 1.95],
  [6.9, -8.4, 1.6],
];

export function walkable(x, z) {
  let inside = false;
  for (let i = 0; i < RECTS.length; i++) {
    const r = RECTS[i];
    if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) {
      inside = true;
      break;
    }
  }
  if (!inside) return false;
  for (let i = 0; i < OBSTACLES.length; i++) {
    const o = OBSTACLES[i];
    const dx = x - o[0];
    const dz = z - o[1];
    if (dx * dx + dz * dz < o[2] * o[2]) return false;
  }
  return true;
}

// ---- The two stations on stage ---------------------------------------------------------------
// Each station is built in its own local frame: +X to the performer's right, +Z toward the
// performer, who stands on the upstage side looking out at the audience.

// `focus` is where the camera stands when the visitor steps up: `points` are the corners of
// everything that has to stay in view, and `panHalf` is how far the view may slide sideways on
// screens too narrow to show the whole instrument. On touch screens the controls are kept at
// `touchScale` pixels per metre, big enough for a finger, with `touchPoints` (the part you put
// your hands on) in view from top to bottom. See focus.js.
export const STATIONS = {
  dj: {
    pos: [-4.9, STAGE.y, -4.3],
    rotY: Math.PI + 0.22,
    focus: {
      eye: [0, 2.07, 0.76],
      target: [0, 0.97, -0.1],
      fov: 60,
      panHalf: 0.5,
      panSnap: true, // slide from deck to mixer to deck
      sway: 0.22, // how much the view follows the pointer (1 = the full amount)
      touchScale: 600,
      touchPoints: [
        [-0.3, 0.95, 0.4],
        [0.3, 0.95, 0.4],
        [-0.3, 1.02, -0.29],
        [0.3, 1.02, -0.29],
      ],
      points: [
        [-0.76, 0.93, 0.42],
        [0.76, 0.93, 0.42],
        [-0.76, 0.93, -0.47],
        [0.76, 0.93, -0.47],
        [-0.66, 1.21, -0.45],
        [0.66, 1.21, -0.45],
      ],
    },
    exit: [0, 0, 2.25], // where you end up when you step back (local)
    via: [-2.3, -5.9], // world waypoint used when walking in from the stairs
  },
  marimba: {
    pos: [4.9, STAGE.y, -4.1],
    rotY: Math.PI - 0.22,
    focus: {
      eye: [0, 1.8, 1.52],
      target: [0, 0.9, -0.22],
      fov: 58,
      panHalf: 1.1,
      touchScale: 380,
      touchPoints: [
        [-1.36, 0.9, 0.62],
        [1.36, 0.9, 0.3],
        [-1.36, 0.94, -0.58],
        [1.36, 0.94, -0.24],
      ],
      points: [
        [-1.36, 0.9, 0.62],
        [1.36, 0.9, 0.3],
        [-1.36, 0.94, -0.58],
        [1.36, 0.94, -0.24],
        [-0.56, 1.74, -1.02],
        [0.56, 1.74, -1.02],
      ],
    },
    exit: [0, 0, 2.45],
    via: [2.3, -5.9],
  },
};

export function stationToWorld(key, local, out) {
  const s = STATIONS[key];
  const c = Math.cos(s.rotY);
  const sn = Math.sin(s.rotY);
  const x = local[0] * c + local[2] * sn;
  const z = -local[0] * sn + local[2] * c;
  out[0] = s.pos[0] + x;
  out[1] = s.pos[1] + local[1];
  out[2] = s.pos[2] + z;
  return out;
}

// Seat positions for the main floor and the balcony, shared by the seat meshes.
export function seatTransforms() {
  const out = []; // { x, y, z, yaw, aisleEnd: -1|0|1 }
  for (let r = 0; r < HALL.rows; r++) {
    const rowZ = HALL.rowZ0 + r * HALL.rowPitch;
    const R = rowZ - HALL.rowCurveCenter;
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < HALL.seatsPerSide; i++) {
        const x = side * (HALL.seatX0 + HALL.seatPitch * (i + 0.5));
        const z = rowZ - (x * x) / (2 * R);
        out.push({ x, y: floorY(x, z), z, yaw: Math.atan(x / R), row: r, first: i === 0, last: i === HALL.seatsPerSide - 1, side });
      }
    }
  }
  // balcony: three stepped rows
  for (let r = 0; r < 3; r++) {
    const rowZ = HALL.balconyZ + 1.6 + r * 1.15;
    const y = HALL.balconyY + 0.05 + r * 0.42;
    for (let i = -19; i <= 19; i++) {
      if (i === 0) continue;
      const x = i * HALL.seatPitch - Math.sign(i) * 0.28 + Math.sign(i) * 0.6;
      out.push({ x, y, z: rowZ, yaw: 0, row: 100 + r, first: Math.abs(i) === 1, last: Math.abs(i) === 19, side: Math.sign(i), balcony: true });
    }
  }
  return out;
}
