import * as THREE from 'three';
import { mulberry32 } from '../utils/math.js';

// Every surface in the hall is painted in code, so the site ships no image files for the 3D
// scene and loads fast.

export const FONT = {
  display: '"Bodoni Moda Variable", "Bodoni MT", Didot, Georgia, serif',
  sans: '"DM Sans Variable", "Helvetica Neue", Arial, sans-serif',
  mono: '"DM Mono", ui-monospace, Menlo, Consolas, monospace',
};

export function canvasTex(w, h, draw, { repeat, srgb = true, aniso = 8, mip = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (!mip) {
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
  }
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

// Draw text with manual letter spacing (canvas letterSpacing is not available everywhere).
export function spacedText(g, text, x, y, spacing, align = 'left') {
  const chars = [...text];
  let total = 0;
  const widths = chars.map((ch) => {
    const w = g.measureText(ch).width;
    total += w + spacing;
    return w;
  });
  total -= spacing;
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  const prev = g.textAlign;
  g.textAlign = 'left';
  chars.forEach((ch, i) => {
    g.fillText(ch, cx, y);
    cx += widths[i] + spacing;
  });
  g.textAlign = prev;
  return total;
}

// Shrink a font until the text fits the given width. Returns the size used.
export function fitText(g, text, maxWidth, startPx, fontFor) {
  let size = startPx;
  g.font = fontFor(size);
  while (g.measureText(text).width > maxWidth && size > 10) {
    size -= 2;
    g.font = fontFor(size);
  }
  return size;
}

export function wrapLines(g, text, maxWidth) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (g.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

export function woodTexture({ seed = 1, size = 1024, planks = 8, base = [96, 58, 32], vary = 0.2, repeat, joints = true } = {}) {
  const rand = mulberry32(seed);
  return canvasTex(
    size,
    size,
    (g, w, h) => {
      const pw = w / planks;
      for (let i = 0; i < planks; i++) {
        const k = 1 + (rand() - 0.5) * 2 * vary;
        g.fillStyle = `rgb(${(base[0] * k) | 0},${(base[1] * k) | 0},${(base[2] * k) | 0})`;
        g.fillRect(i * pw, 0, pw + 1, h);
        for (let j = 0; j < 30; j++) {
          const x0 = i * pw + rand() * pw;
          const amp = 1.5 + rand() * 5;
          const n = 1 + ((rand() * 3) | 0);
          const ph = rand() * 6.28;
          g.strokeStyle = rand() > 0.45 ? `rgba(18,8,3,${0.05 + rand() * 0.14})` : `rgba(255,205,150,${0.03 + rand() * 0.06})`;
          g.lineWidth = 0.6 + rand() * 1.8;
          g.beginPath();
          for (let y = 0; y <= h; y += 16) {
            const x = x0 + Math.sin((y / h) * Math.PI * 2 * n + ph) * amp;
            if (y === 0) g.moveTo(x, y);
            else g.lineTo(x, y);
          }
          g.stroke();
        }
        if (joints) {
          const count = 1 + ((rand() * 2) | 0);
          for (let j = 0; j < count; j++) {
            g.fillStyle = 'rgba(8,4,2,0.6)';
            g.fillRect(i * pw, rand() * h, pw, 2);
          }
        }
        g.fillStyle = 'rgba(6,3,1,0.65)';
        g.fillRect(i * pw, 0, 1.6, h);
      }
    },
    { repeat }
  );
}

export function carpetTexture({ repeat } = {}) {
  return canvasTex(
    512,
    512,
    (g, w, h) => {
      g.fillStyle = '#5a0e1a';
      g.fillRect(0, 0, w, h);
      const rand = mulberry32(7);
      // pile noise
      for (let i = 0; i < 9000; i++) {
        g.fillStyle = rand() > 0.5 ? 'rgba(255,120,130,0.035)' : 'rgba(0,0,0,0.06)';
        g.fillRect(rand() * w, rand() * h, 2, 2);
      }
      // diamond lattice
      const n = 4;
      const step = w / n;
      g.strokeStyle = 'rgba(214,160,90,0.34)';
      g.lineWidth = 2.2;
      for (let i = -n; i <= n * 2; i++) {
        g.beginPath();
        g.moveTo(i * step, 0);
        g.lineTo(i * step + h, h);
        g.stroke();
        g.beginPath();
        g.moveTo(i * step, 0);
        g.lineTo(i * step - h, h);
        g.stroke();
      }
      g.fillStyle = 'rgba(230,185,110,0.75)';
      for (let i = 0; i <= n; i++)
        for (let j = 0; j <= n * 2; j++) {
          const x = i * step + (j % 2 ? step / 2 : 0);
          const y = (j * step) / 2;
          g.beginPath();
          g.arc(x, y, 4.2, 0, Math.PI * 2);
          g.fill();
        }
      // borders
      g.fillStyle = '#3d0811';
      g.fillRect(0, 0, 34, h);
      g.fillRect(w - 34, 0, 34, h);
      g.fillStyle = 'rgba(220,170,95,0.85)';
      g.fillRect(34, 0, 4, h);
      g.fillRect(w - 38, 0, 4, h);
      g.fillRect(14, 0, 2, h);
      g.fillRect(w - 16, 0, 2, h);
    },
    { repeat }
  );
}

export function glowTexture(inner = 'rgba(255,255,255,1)', mid = 'rgba(255,255,255,0.25)') {
  return canvasTex(
    256,
    256,
    (g, w, h) => {
      const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      grd.addColorStop(0, inner);
      grd.addColorStop(0.35, mid);
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
    },
    { mip: false }
  );
}

export function exitSignTexture() {
  return canvasTex(
    256,
    128,
    (g, w, h) => {
      g.fillStyle = '#1a0303';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#ff3b2f';
      g.font = `700 84px ${FONT.sans}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      spacedText(g, 'EXIT', w / 2, h / 2 + 4, 10, 'center');
    },
    { mip: false }
  );
}

// Painted ceiling dome: a warm sky with gilded ribs.
export function domeTexture() {
  return canvasTex(1024, 1024, (g, w, h) => {
    const c = w / 2;
    const grd = g.createRadialGradient(c, c, 20, c, c, c);
    grd.addColorStop(0, '#f3d9a4');
    grd.addColorStop(0.35, '#b98a5a');
    grd.addColorStop(0.72, '#4b2f3f');
    grd.addColorStop(1, '#1b1220');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(236,200,120,0.55)';
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      g.lineWidth = i % 2 ? 2 : 5;
      g.beginPath();
      g.moveTo(c + Math.cos(a) * 70, c + Math.sin(a) * 70);
      g.lineTo(c + Math.cos(a) * c, c + Math.sin(a) * c);
      g.stroke();
    }
    [120, 250, 380, 500].forEach((r, i) => {
      g.lineWidth = i === 3 ? 14 : 4;
      g.strokeStyle = `rgba(236,200,120,${i === 3 ? 0.9 : 0.5})`;
      g.beginPath();
      g.arc(c, c, r, 0, Math.PI * 2);
      g.stroke();
    });
    const rand = mulberry32(11);
    for (let i = 0; i < 220; i++) {
      const a = rand() * Math.PI * 2;
      const r = 130 + rand() * 340;
      g.fillStyle = `rgba(255,236,190,${0.15 + rand() * 0.5})`;
      g.beginPath();
      g.arc(c + Math.cos(a) * r, c + Math.sin(a) * r, 0.8 + rand() * 1.8, 0, Math.PI * 2);
      g.fill();
    }
  });
}

// Repeating gilded ornament band used on the balcony and gallery fronts.
export function ornamentTexture({ repeat } = {}) {
  return canvasTex(
    512,
    256,
    (g, w, h) => {
      g.fillStyle = '#d8c8a6';
      g.fillRect(0, 0, w, h);
      const shade = g.createLinearGradient(0, 0, 0, h);
      shade.addColorStop(0, 'rgba(255,255,255,0.18)');
      shade.addColorStop(1, 'rgba(60,30,10,0.28)');
      g.fillStyle = shade;
      g.fillRect(0, 0, w, h);
      const gold = '#b88a3a';
      const goldHi = '#f1d48a';
      g.fillStyle = gold;
      g.fillRect(0, 14, w, 12);
      g.fillRect(0, h - 26, w, 12);
      g.fillStyle = goldHi;
      g.fillRect(0, 14, w, 3);
      g.fillRect(0, h - 26, w, 3);
      // swag garland, tileable across the width
      for (let k = 0; k < 2; k++) {
        const x0 = (k * w) / 2;
        g.strokeStyle = gold;
        g.lineWidth = 10;
        g.beginPath();
        g.moveTo(x0, 70);
        g.quadraticCurveTo(x0 + w / 4, 200, x0 + w / 2, 70);
        g.stroke();
        g.strokeStyle = goldHi;
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(x0, 66);
        g.quadraticCurveTo(x0 + w / 4, 194, x0 + w / 2, 66);
        g.stroke();
        // medallion at the join
        g.fillStyle = gold;
        g.beginPath();
        g.arc(x0, 74, 24, 0, Math.PI * 2);
        g.fill();
        g.beginPath();
        g.arc(x0 + w / 2, 74, 24, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = goldHi;
        g.beginPath();
        g.arc(x0 - 5, 68, 9, 0, Math.PI * 2);
        g.fill();
        g.beginPath();
        g.arc(x0 + w / 2 - 5, 68, 9, 0, Math.PI * 2);
        g.fill();
      }
    },
    { repeat }
  );
}

// A small sign plate with centred text (used for the floor markers and station signs).
export function labelTexture({ w = 1024, h = 256, lines = [], bg = null, color = '#f1d48a', font = FONT.display, weight = 600, spacing = 0, border = false } = {}) {
  return canvasTex(
    w,
    h,
    (g) => {
      g.clearRect(0, 0, w, h);
      if (bg) {
        g.fillStyle = bg;
        g.fillRect(0, 0, w, h);
      }
      if (border) {
        g.strokeStyle = color;
        g.lineWidth = 4;
        g.strokeRect(14, 14, w - 28, h - 28);
        g.lineWidth = 1.5;
        g.strokeRect(24, 24, w - 48, h - 48);
      }
      g.fillStyle = color;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const total = lines.reduce((s, l) => s + l.size * 1.2, 0);
      let y = h / 2 - total / 2;
      for (const l of lines) {
        g.font = `${l.italic ? 'italic ' : ''}${l.weight || weight} ${l.size}px ${l.font || font}`;
        g.fillStyle = l.color || color;
        y += l.size * 0.6;
        if (l.spacing || spacing) spacedText(g, l.text, w / 2, y, l.spacing || spacing, 'center');
        else g.fillText(l.text, w / 2, y);
        y += l.size * 0.6;
      }
    },
    { mip: true }
  );
}
