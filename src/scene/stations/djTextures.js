import { canvasTex, spacedText, FONT } from '../textures.js';
import { mulberry32 } from '../../utils/math.js';
import { DECK, MIXER } from './djLayout.js';

// Printed faceplates and signs for the DJ booth. Everything is drawn at 2000 pixels per metre in
// the same coordinates as djLayout.js, so the printing lines up with the knobs and sliders.

const PX = 2000;
const GOLD = '#e9c877';
const INK = '#d7d9de';
const PRINT = 'rgba(215,217,222,0.82)';
const TAU = Math.PI * 2;

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function brushed(g, w, h, seed, light, dark, alpha) {
  const rand = mulberry32(seed);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = rand() > 0.5 ? `rgba(${light},${alpha * (0.4 + rand())})` : `rgba(${dark},${alpha * (0.4 + rand())})`;
    g.fillRect(rand() * w - 100, rand() * h, 80 + rand() * 320, 1);
  }
}

function screws(g, w, h, inset, color) {
  for (const [x, y] of [[inset, inset], [w - inset, inset], [inset, h - inset], [w - inset, h - inset]]) {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, 9, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.6)';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(x - 6, y - 3);
    g.lineTo(x + 6, y + 3);
    g.stroke();
  }
}

export function mixerFaceTexture() {
  const W = Math.round(MIXER.w * PX);
  const H = Math.round(MIXER.d * PX);
  const X = (x) => (x + MIXER.w / 2) * PX;
  const Z = (z) => (z + MIXER.d / 2) * PX;
  return canvasTex(W, H, (g) => {
    g.fillStyle = '#131418';
    g.fillRect(0, 0, W, H);
    brushed(g, W, H, 21, '255,255,255', '0,0,0', 0.035);
    g.strokeStyle = 'rgba(255,255,255,0.14)';
    g.lineWidth = 2;
    roundRect(g, 12, 12, W - 24, H - 24, 14);
    g.stroke();
    screws(g, W, H, 34, '#3a3c42');

    g.textBaseline = 'middle';
    MIXER.channelX.forEach((cx, i) => {
      const out = i === 0 ? -1 : 1; // which way is the outside edge of the mixer
      // knobs: a scale around each, and its name on the outside
      MIXER.knobs.forEach((k) => {
        const px = X(cx);
        const pz = Z(k.z);
        const filter = k.band === 'filter';
        for (let t = 0; t <= 10; t++) {
          const a = ((t - 5) / 5) * Math.PI * 0.75;
          const r0 = 60;
          const r1 = t === 5 ? 78 : t % 5 === 0 ? 74 : 68;
          g.strokeStyle = t === 5 ? GOLD : 'rgba(215,217,222,0.75)';
          g.lineWidth = t === 5 ? 4 : 2.5;
          g.beginPath();
          g.moveTo(px + Math.sin(a) * r0, pz - Math.cos(a) * r0);
          g.lineTo(px + Math.sin(a) * r1, pz - Math.cos(a) * r1);
          g.stroke();
        }
        g.fillStyle = filter ? GOLD : INK;
        g.font = `500 21px ${FONT.mono}`;
        g.textAlign = out < 0 ? 'right' : 'left';
        g.fillText(k.label, px + out * 90, pz);
      });

      // channel fader
      const fx = X(cx);
      const fz = Z(MIXER.fader.z);
      const half = (MIXER.fader.travel / 2) * PX;
      g.fillStyle = '#040405';
      roundRect(g, fx - 11, fz - half - 22, 22, half * 2 + 44, 10);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.16)';
      g.lineWidth = 2;
      g.stroke();
      for (let t = 0; t <= 10; t++) {
        const y = fz - half + (t / 10) * half * 2;
        const long = t % 5 === 0;
        g.strokeStyle = long ? INK : 'rgba(215,217,222,0.5)';
        g.lineWidth = long ? 3 : 2;
        for (const side of [-1, 1]) {
          g.beginPath();
          g.moveTo(fx + side * 24, y);
          g.lineTo(fx + side * (long ? 44 : 36), y);
          g.stroke();
        }
      }
      g.fillStyle = 'rgba(215,217,222,0.7)';
      g.font = `400 15px ${FONT.mono}`;
      g.textAlign = out < 0 ? 'right' : 'left';
      g.fillText('10', fx + out * 54, fz - half);
      g.fillText('0', fx + out * 54, fz + half);
      g.fillStyle = INK;
      g.font = `500 19px ${FONT.mono}`;
      g.fillText('LEVEL', fx + out * 54, fz);

      // channel letter over the meter
      const vx = X(MIXER.vu.x[i]);
      g.fillStyle = GOLD;
      g.font = `600 26px ${FONT.sans}`;
      g.textAlign = 'center';
      g.fillText(i === 0 ? 'A' : 'B', vx, Z(MIXER.vu.z0 - (MIXER.vu.count - 1) * MIXER.vu.pitch) - 34);
      // meter window
      const top = Z(MIXER.vu.z0 - (MIXER.vu.count - 1) * MIXER.vu.pitch) - 16;
      const bottom = Z(MIXER.vu.z0) + 16;
      g.fillStyle = '#040405';
      roundRect(g, vx - 32, top, 64, bottom - top, 8);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.14)';
      g.stroke();
    });

    // beat lamps
    for (let j = 0; j < 4; j++) {
      g.strokeStyle = 'rgba(255,255,255,0.2)';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(X((j - 1.5) * MIXER.beat.pitch), Z(MIXER.beat.z), 13, 0, TAU);
      g.stroke();
    }

    // badge between the faders
    g.textAlign = 'center';
    g.fillStyle = GOLD;
    g.font = `italic 600 62px ${FONT.display}`;
    g.fillText('DG', X(0), Z(0.062));
    g.fillStyle = INK;
    g.font = `500 17px ${FONT.mono}`;
    spacedText(g, 'TWO CHANNEL', X(0), Z(0.098), 3, 'center');
    spacedText(g, '112 BPM', X(0), Z(0.118), 3, 'center');

    // crossfader
    const cz = Z(MIXER.cross.z);
    const ch = (MIXER.cross.travel / 2) * PX;
    g.fillStyle = '#040405';
    roundRect(g, X(0) - ch - 22, cz - 11, ch * 2 + 44, 22, 10);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.16)';
    g.lineWidth = 2;
    g.stroke();
    for (let t = 0; t <= 10; t++) {
      const x = X(0) - ch + (t / 10) * ch * 2;
      const long = t % 5 === 0;
      g.strokeStyle = long ? INK : 'rgba(215,217,222,0.5)';
      g.lineWidth = long ? 3 : 2;
      g.beginPath();
      g.moveTo(x, cz - 22);
      g.lineTo(x, cz - (long ? 40 : 33));
      g.stroke();
    }
    g.fillStyle = GOLD;
    g.font = `600 28px ${FONT.sans}`;
    g.fillText('A', X(0) - ch - 50, cz);
    g.fillText('B', X(0) + ch + 50, cz);
  });
}

export function deckFaceTexture(letter) {
  const W = Math.round(DECK.w * PX);
  const H = Math.round(DECK.d * PX);
  const X = (x) => (x + DECK.w / 2) * PX;
  const Z = (z) => (z + DECK.d / 2) * PX;
  return canvasTex(W, H, (g) => {
    const metal = g.createLinearGradient(0, 0, W, H);
    metal.addColorStop(0, '#30323a');
    metal.addColorStop(0.5, '#25272d');
    metal.addColorStop(1, '#2c2e35');
    g.fillStyle = metal;
    g.fillRect(0, 0, W, H);
    brushed(g, W, H, 31 + letter.charCodeAt(0), '255,255,255', '0,0,0', 0.05);
    g.strokeStyle = 'rgba(255,255,255,0.16)';
    g.lineWidth = 2;
    roundRect(g, 9, 9, W - 18, H - 18, 16);
    g.stroke();

    // the well the platter sits in
    g.fillStyle = '#0a0a0c';
    g.beginPath();
    g.arc(X(DECK.platter.x), Z(DECK.platter.z), (DECK.platter.r + 0.007) * PX, 0, TAU);
    g.fill();

    // tonearm base
    g.fillStyle = '#1b1c20';
    g.beginPath();
    g.arc(X(DECK.pivot.x), Z(DECK.pivot.z), 0.043 * PX, 0, TAU);
    g.fill();

    // pitch slider
    const px = X(DECK.pitch.x);
    const pz = Z(DECK.pitch.z);
    const half = (DECK.pitch.travel / 2) * PX;
    g.fillStyle = '#0a0a0c';
    roundRect(g, px - 12, pz - half - 24, 24, half * 2 + 48, 11);
    g.fill();
    g.textBaseline = 'middle';
    g.textAlign = 'right';
    for (let t = -8; t <= 8; t += 2) {
      const y = pz + (t / 8) * half;
      g.strokeStyle = t === 0 ? '#ff5a4d' : PRINT;
      g.lineWidth = t === 0 ? 5 : 3;
      g.beginPath();
      g.moveTo(px - 20, y);
      g.lineTo(px - (t % 4 === 0 ? 44 : 34), y);
      g.stroke();
      if (t % 4 === 0) {
        g.fillStyle = PRINT;
        g.font = `500 17px ${FONT.mono}`;
        g.fillText(t === 0 ? '0' : `${t > 0 ? '+' : '-'}${Math.abs(t)}`, px - 52, y);
      }
    }
    g.textAlign = 'center';
    g.fillStyle = PRINT;
    g.font = `500 17px ${FONT.mono}`;
    spacedText(g, 'PITCH', px - 30, pz - half - 46, 3, 'center');

    // start / stop
    const bx = X(DECK.button.x);
    const bz = Z(DECK.button.z);
    g.fillStyle = '#0a0a0c';
    roundRect(g, bx - (DECK.button.w / 2) * PX - 6, bz - (DECK.button.d / 2) * PX - 6, DECK.button.w * PX + 12, DECK.button.d * PX + 12, 8);
    g.fill();
    g.fillStyle = PRINT;
    g.font = `500 15px ${FONT.mono}`;
    g.textAlign = 'left';
    spacedText(g, 'START', bx + (DECK.button.w / 2) * PX + 14, bz - 10, 2);
    spacedText(g, 'STOP', bx + (DECK.button.w / 2) * PX + 14, bz + 10, 2);

    // name plate
    g.textAlign = 'right';
    g.fillStyle = GOLD;
    g.font = `italic 600 44px ${FONT.display}`;
    g.fillText(letter, W - 40, H - 46);
    g.font = `500 15px ${FONT.mono}`;
    g.fillStyle = PRINT;
    spacedText(g, 'DECK', W - 84, H - 40, 3, 'right');
    screws(g, W, H, 30, '#4a4c54');
  });
}

// The playing surface: grooves, the gaps between tracks, and a strip of tape DJs use as a marker.
export function recordTexture() {
  const S = 1024;
  return canvasTex(S, S, (g) => {
    const c = S / 2;
    g.clearRect(0, 0, S, S);
    g.fillStyle = '#08080a';
    g.beginPath();
    g.arc(c, c, c - 1, 0, TAU);
    g.fill();
    const rand = mulberry32(88);
    const inner = (DECK.label / DECK.record) * c + 26;
    for (let r = inner; r < c - 10; r += 2.4) {
      g.strokeStyle = `rgba(255,255,255,${0.025 + rand() * 0.06})`;
      g.lineWidth = 1;
      g.beginPath();
      g.arc(c, c, r, 0, TAU);
      g.stroke();
    }
    // quiet bands between "tracks"
    [0.46, 0.63, 0.81].forEach((k) => {
      g.strokeStyle = 'rgba(0,0,0,0.85)';
      g.lineWidth = 5;
      g.beginPath();
      g.arc(c, c, c * k, 0, TAU);
      g.stroke();
    });
    g.strokeStyle = 'rgba(255,255,255,0.12)';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(c, c, c - 5, 0, TAU);
    g.stroke();
    // marker tape
    g.fillStyle = '#f4efe2';
    g.fillRect(c - 5, c - (c - 16), 10, c * 0.5);
  });
}

// A soft glint that stays still while the record turns under it.
export function sheenTexture() {
  const S = 512;
  return canvasTex(
    S,
    S,
    (g) => {
      const c = S / 2;
      g.clearRect(0, 0, S, S);
      const cone = g.createConicGradient(-0.5, c, c);
      const stops = [
        [0, 0],
        [0.07, 0.5],
        [0.14, 0],
        [0.5, 0],
        [0.57, 0.32],
        [0.64, 0],
        [1, 0],
      ];
      stops.forEach(([at, a]) => cone.addColorStop(at, `rgba(255,255,255,${a})`));
      g.fillStyle = cone;
      g.beginPath();
      g.arc(c, c, c - 2, 0, TAU);
      g.fill();
      g.globalCompositeOperation = 'destination-out';
      g.beginPath();
      g.arc(c, c, (DECK.label / DECK.record) * c + 8, 0, TAU);
      g.fill();
    },
    { mip: false }
  );
}

// The sign on the front of the booth. Drawn twice: once as soft light, once as the bright tubes.
export function neonTexture(layer) {
  const W = 2048;
  const H = 640;
  return canvasTex(
    W,
    H,
    (g) => {
      g.clearRect(0, 0, W, H);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
      const draw = () => {
        g.font = `600 280px ${FONT.display}`;
        spacedText(g, 'PROJECTS', W / 2, 250, 26, 'center');
        // a diamond either side, as on a theatre marquee
        for (const x of [118, W - 118]) {
          g.beginPath();
          g.moveTo(x, 250 - 52);
          g.lineTo(x + 36, 250);
          g.lineTo(x, 250 + 52);
          g.lineTo(x - 36, 250);
          g.closePath();
          g.fill();
        }
        g.font = `italic 500 104px ${FONT.display}`;
        g.fillText('step up and mix', W / 2, 520);
        g.fillRect(360, 500, 330, 7);
        g.fillRect(W - 690, 500, 330, 7);
      };
      g.fillStyle = '#fff';
      if (layer === 'glow') {
        g.shadowColor = '#fff';
        g.shadowBlur = 46;
        g.globalAlpha = 0.6;
        draw();
        g.shadowBlur = 18;
        draw();
      } else draw();
    },
    { mip: true }
  );
}

export function padTexture(which) {
  const W = 512;
  const H = 228;
  return canvasTex(W, H, (g) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#fff';
    g.textBaseline = 'middle';
    g.font = `600 70px ${FONT.sans}`;
    const next = which === 'next';
    g.textAlign = 'center';
    spacedText(g, next ? 'NEXT' : 'PREV', next ? W / 2 - 44 : W / 2 + 44, H / 2 + 4, 8, 'center');
    const tip = next ? W - 58 : 58;
    const dir = next ? -1 : 1;
    g.beginPath();
    g.moveTo(tip, H / 2);
    g.lineTo(tip + dir * 62, H / 2 - 44);
    g.lineTo(tip + dir * 62, H / 2 + 44);
    g.closePath();
    g.fill();
  });
}
