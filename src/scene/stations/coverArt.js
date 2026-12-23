import * as THREE from 'three';
import { projects } from '../../content/projects.js';
import { styleName } from '../../audio/styleNames.js';
import { FONT, spacedText, wrapLines } from '../textures.js';
import { mulberry32, hashString } from '../../utils/math.js';

// Record sleeves, drawn in code. Every project gets a cover in its own three colours, with a
// motif that goes with the groove on the record. The same drawing is used for the sleeves standing
// in the booth, for the label in the middle of the record, and for the pictures in the liner notes.

const SIZE = 512;
const TAU = Math.PI * 2;

// ---- one motif per groove ------------------------------------------------------------------------
// Each paints the top part of the sleeve (w x h) in the project's colours: a = main, b = second.

const MOTIFS = {
  // broken rings
  breaks(g, w, h, a, b, rand) {
    const cx = w * 0.5;
    const cy = h * 0.56;
    for (let i = 0; i < 9; i++) {
      const r = 26 + i * 27;
      g.lineWidth = 15;
      g.strokeStyle = i % 2 ? b : a;
      let at = rand() * TAU;
      const pieces = 2 + ((rand() * 3) | 0);
      for (let k = 0; k < pieces; k++) {
        const len = (TAU / pieces) * (0.35 + rand() * 0.45);
        g.beginPath();
        g.arc(cx, cy, r, at, at + len);
        g.stroke();
        at += TAU / pieces;
      }
    }
  },
  // a sun, and four on the floor
  house(g, w, h, a, b) {
    const cx = w * 0.5;
    const cy = h * 0.47;
    g.strokeStyle = b;
    g.lineWidth = 5;
    for (let i = 0; i < 28; i++) {
      const t = (i / 28) * TAU;
      g.beginPath();
      g.moveTo(cx + Math.cos(t) * 104, cy + Math.sin(t) * 104);
      g.lineTo(cx + Math.cos(t) * (i % 2 ? 150 : 190), cy + Math.sin(t) * (i % 2 ? 150 : 190));
      g.stroke();
    }
    g.fillStyle = a;
    g.beginPath();
    g.arc(cx, cy, 90, 0, TAU);
    g.fill();
    g.fillStyle = b;
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.arc(w * (0.2 + i * 0.2), h * 0.9, 17, 0, TAU);
      g.fill();
    }
  },
  // a strict grid
  techno(g, w, h, a, b) {
    const n = 9;
    const cell = w / (n + 1);
    for (let j = 0; j < 6; j++)
      for (let i = 0; i < n; i++) {
        const k = 0.5 + 0.5 * Math.cos((i - j * 1.4) * 0.75);
        const s = cell * (0.16 + 0.62 * k);
        g.fillStyle = j === 3 ? a : b;
        g.globalAlpha = j === 3 ? 1 : 0.3 + 0.7 * k;
        g.fillRect(cell * (i + 1) - s / 2, h * 0.16 + cell * j - s / 2, s, s);
      }
    g.globalAlpha = 1;
  },
  // wavy stripes
  funk(g, w, h, a, b) {
    for (let i = 0; i < 8; i++) {
      g.strokeStyle = i % 2 ? b : a;
      g.lineWidth = 24;
      g.beginPath();
      for (let x = -20; x <= w + 20; x += 12) {
        const y = h * 0.1 + i * 43 + Math.sin(x * 0.018 + i * 0.9) * 26;
        if (x === -20) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }
  },
  // the sun going down over a grid
  synthwave(g, w, h, a, b) {
    const cx = w * 0.5;
    const horizon = h * 0.66;
    const sun = g.createLinearGradient(0, horizon - 180, 0, horizon);
    sun.addColorStop(0, b);
    sun.addColorStop(1, a);
    g.save();
    g.beginPath();
    g.rect(0, 0, w, horizon);
    g.clip();
    g.fillStyle = sun;
    g.beginPath();
    g.arc(cx, horizon - 46, 132, 0, TAU);
    g.fill();
    g.restore();
    // slits in the lower half of the sun
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 5; i++) g.fillRect(0, horizon - 20 - i * 23, w, 4 + (4 - i) * 2);
    g.globalCompositeOperation = 'source-over';
    g.strokeStyle = a;
    g.lineWidth = 2.5;
    for (let i = -8; i <= 8; i++) {
      g.beginPath();
      g.moveTo(cx + i * 16, horizon);
      g.lineTo(cx + i * 96, h);
      g.stroke();
    }
    for (let i = 0; i < 6; i++) {
      const y = horizon + (h - horizon) * (i / 6) ** 1.8;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y);
      g.stroke();
    }
  },
  // a quiet night
  lofi(g, w, h, a, b, rand) {
    for (let i = 0; i < 7; i++) {
      g.fillStyle = i % 2 ? b : a;
      g.globalAlpha = 0.2 + rand() * 0.2;
      g.beginPath();
      g.arc(w * (0.12 + rand() * 0.76), h * (0.25 + rand() * 0.6), 50 + rand() * 80, 0, TAU);
      g.fill();
    }
    g.globalAlpha = 1;
    g.fillStyle = b;
    g.beginPath();
    g.arc(w * 0.7, h * 0.36, 58, 0, TAU);
    g.fill();
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    g.arc(w * 0.7 + 26, h * 0.36 - 16, 52, 0, TAU);
    g.fill();
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = b;
    for (let i = 0; i < 26; i++) {
      g.globalAlpha = 0.3 + rand() * 0.6;
      g.fillRect(rand() * w, rand() * h * 0.8, 3, 3);
    }
    g.globalAlpha = 1;
  },
  // three peaks
  trap(g, w, h, a, b) {
    const tri = (cx, base, half, top, fill) => {
      g.fillStyle = fill;
      g.beginPath();
      g.moveTo(cx - half, base);
      g.lineTo(cx, top);
      g.lineTo(cx + half, base);
      g.closePath();
      g.fill();
    };
    tri(w * 0.5, h, 210, h * 0.12, a);
    tri(w * 0.22, h, 130, h * 0.46, b);
    tri(w * 0.8, h, 120, h * 0.52, b);
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 6; i++) g.fillRect(0, h * 0.3 + i * 38, w, 5);
    g.globalCompositeOperation = 'source-over';
  },
  // two-step: bars in pairs
  garage(g, w, h, a, b) {
    g.save();
    g.translate(w / 2, h / 2);
    g.rotate(-0.42);
    for (let i = -7; i < 8; i++) {
      const pair = Math.floor((i + 8) / 2);
      g.fillStyle = pair % 2 ? b : a;
      const len = 150 + (((pair * 53) % 5) - 2) * 44;
      g.fillRect(i * 46 + ((i + 8) % 2 ? -7 : 7), -len / 2 + (pair % 2 ? 26 : -26), 25, len);
    }
    g.restore();
  },
  // the speaker
  boombap(g, w, h, a, b) {
    const cx = w * 0.36;
    const cy = h * 0.54;
    g.fillStyle = b;
    g.fillRect(w * 0.6, h * 0.12, w * 0.28, h * 0.8);
    [150, 118, 86, 50].forEach((r, i) => {
      g.fillStyle = i % 2 ? b : a;
      g.beginPath();
      g.arc(cx, cy, r, 0, TAU);
      g.fill();
    });
    g.fillStyle = a;
    for (let i = 0; i < 4; i++) g.fillRect(w * 0.64, h * (0.2 + i * 0.18), w * 0.2, 14);
  },
  // woven bands
  afro(g, w, h, a, b) {
    const rows = 5;
    const rh = (h * 0.92) / rows;
    for (let j = 0; j < rows; j++) {
      const n = 8;
      const cw = w / n;
      for (let i = 0; i < n; i++) {
        const up = (i + j) % 2 === 0;
        g.fillStyle = up ? a : b;
        g.beginPath();
        g.moveTo(i * cw, h * 0.06 + j * rh + (up ? rh - 5 : 5));
        g.lineTo(i * cw + cw / 2, h * 0.06 + j * rh + (up ? 5 : rh - 5));
        g.lineTo((i + 1) * cw, h * 0.06 + j * rh + (up ? rh - 5 : 5));
        g.closePath();
        g.fill();
      }
    }
  },
};

function grain(g, w, h, seed) {
  const rand = mulberry32(seed);
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.07)';
    g.fillRect(rand() * w, rand() * h, 2, 2);
  }
}

// ---- the sleeve ------------------------------------------------------------------------------------

const sleeves = new Map();

export function coverCanvas(index) {
  if (sleeves.has(index)) return sleeves.get(index);
  const p = projects[index];
  const [a, b, dark] = p.palette;
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const g = c.getContext('2d');
  const artH = 330;

  g.fillStyle = dark;
  g.fillRect(0, 0, SIZE, SIZE);
  g.save();
  g.beginPath();
  g.rect(0, 0, SIZE, artH);
  g.clip();
  (MOTIFS[p.track] || MOTIFS.house)(g, SIZE, artH, a, b, mulberry32(hashString(p.id)));
  g.restore();
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';

  // title block
  g.fillStyle = dark;
  g.fillRect(0, artH, SIZE, SIZE - artH);
  g.fillStyle = a;
  g.fillRect(0, artH, SIZE, 7);

  g.textBaseline = 'alphabetic';
  g.fillStyle = b;
  g.font = `500 19px ${FONT.mono}`;
  spacedText(g, p.catalog, 30, artH + 44, 4);
  spacedText(g, styleName(p.track).toUpperCase(), SIZE - 30, artH + 44, 4, 'right');

  let size = 50;
  let lines;
  do {
    g.font = `600 ${size}px ${FONT.display}`;
    lines = wrapLines(g, p.title, SIZE - 60);
    size -= 3;
  } while ((lines.length > 2 || lines.some((l) => g.measureText(l).width > SIZE - 60)) && size > 24);
  g.fillStyle = '#fbf3e4';
  const lead = (size + 3) * 1.08;
  // a one-line title with a second name under it sits higher, to leave that name its line
  const aka = lines.length === 1 ? p.subtitle : null;
  const first = artH + 70 + (aka ? lead * 0.74 : lines.length === 1 ? lead * 0.95 : lead * 0.78);
  lines.forEach((line, i) => g.fillText(line, 28, first + i * lead));
  if (aka) {
    // mono, like the catalog line: the display face draws a hyphen too thin to read at this size
    g.fillStyle = b;
    g.font = `500 20px ${FONT.mono}`;
    spacedText(g, aka.toUpperCase(), 30, first + 36, 4);
  }

  // paper: grain, the ring a record wears into its sleeve, and a thin printed border
  grain(g, SIZE, SIZE, hashString(p.id) + 5);
  g.strokeStyle = 'rgba(255,255,255,0.05)';
  g.lineWidth = 7;
  g.beginPath();
  g.arc(SIZE / 2, SIZE / 2, SIZE * 0.455, 0, TAU);
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.16)';
  g.lineWidth = 2;
  g.strokeRect(11, 11, SIZE - 22, SIZE - 22);

  sleeves.set(index, c);
  return c;
}

// The sleeves and labels are kept once painted. When the fonts they were painted with turn out to
// have been stand-ins (the real ones arrived late), this throws them away so they are painted again.
export function forgetCoverArt() {
  for (const t of sleeveTextures.values()) t.dispose();
  for (const t of labelTextures.values()) t.dispose();
  sleeves.clear();
  sleeveTextures.clear();
  labelTextures.clear();
}

const sleeveTextures = new Map();
export function coverTexture(index) {
  if (!sleeveTextures.has(index)) {
    const t = new THREE.CanvasTexture(coverCanvas(index));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    sleeveTextures.set(index, t);
  }
  return sleeveTextures.get(index);
}

// ---- the label in the middle of the record ----------------------------------------------------------

const labelTextures = new Map();
export function recordLabelTexture(index) {
  if (labelTextures.has(index)) return labelTextures.get(index);
  const p = projects[index];
  const [a, b, dark] = p.palette;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const r = S / 2;
  g.fillStyle = a;
  g.beginPath();
  g.arc(r, r, r, 0, TAU);
  g.fill();
  // an off-centre wedge and a pale half, so the spin is easy to see
  g.fillStyle = dark;
  g.beginPath();
  g.moveTo(r, r);
  g.arc(r, r, r, -0.55, 0.55);
  g.closePath();
  g.fill();
  g.fillStyle = b;
  g.beginPath();
  g.arc(r, r, r, Math.PI * 0.62, Math.PI * 1.38);
  g.arc(r, r, r * 0.42, Math.PI * 1.38, Math.PI * 0.62, true);
  g.closePath();
  g.fill();
  g.strokeStyle = dark;
  g.lineWidth = 3;
  g.beginPath();
  g.arc(r, r, r - 7, 0, TAU);
  g.stroke();
  g.fillStyle = dark;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `500 22px ${FONT.mono}`;
  g.save();
  g.translate(r - 70, r);
  g.rotate(-Math.PI / 2);
  g.fillText(p.catalog, 0, 0);
  g.restore();
  g.fillStyle = '#fbf3e4';
  g.font = `500 15px ${FONT.mono}`;
  g.fillText('33', r + 86, r - 9);
  g.fillText('RPM', r + 86, r + 9);
  // spindle hole
  g.fillStyle = '#b9bcc2';
  g.beginPath();
  g.arc(r, r, 7, 0, TAU);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  labelTextures.set(index, t);
  return t;
}
