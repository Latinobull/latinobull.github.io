import { FONT, canvasTex, spacedText, fitText } from './textures.js';
import { chapters, profile } from '../content/profile.js';

// Title cards for the big screen at the back of the stage. One card per About chapter.

export const SLIDE_W = 2048;
export const SLIDE_H = 846;

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

function background(g, w, h, index) {
  g.fillStyle = '#07060a';
  g.fillRect(0, 0, w, h);
  const cx = w * (0.3 + 0.08 * index);
  const grd = g.createRadialGradient(cx, h * 0.45, 40, cx, h * 0.45, w * 0.75);
  grd.addColorStop(0, 'rgba(122,26,40,0.55)');
  grd.addColorStop(0.45, 'rgba(48,14,30,0.4)');
  grd.addColorStop(1, 'rgba(7,6,10,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
  // faint staff lines, like manuscript paper
  g.strokeStyle = 'rgba(227,194,122,0.11)';
  g.lineWidth = 2;
  for (let s = 0; s < 2; s++) {
    const y0 = h * (0.2 + s * 0.52);
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      g.moveTo(0, y0 + i * 22);
      g.lineTo(w, y0 + i * 22);
      g.stroke();
    }
  }
  // frame
  g.strokeStyle = 'rgba(227,194,122,0.55)';
  g.lineWidth = 3;
  g.strokeRect(36, 36, w - 72, h - 72);
  g.lineWidth = 1;
  g.strokeRect(50, 50, w - 100, h - 100);
}

export function drawSlide(g, w, h, index) {
  const ch = chapters[index];
  background(g, w, h, index);
  const left = 150;

  // kicker
  g.fillStyle = '#e3c27a';
  g.font = `500 38px ${FONT.mono}`;
  g.textBaseline = 'alphabetic';
  spacedText(g, ch.kicker.toUpperCase(), left, 170, 12);

  // title lines
  const lines = ch.screenLines;
  const maxW = w - left * 2;
  let size = lines.length > 1 ? 232 : 250;
  for (const l of lines) {
    const s = fitText(g, l, maxW, size, (px) => `600 ${px}px ${FONT.display}`);
    size = Math.min(size, s);
  }
  g.fillStyle = '#f6ecd8';
  g.font = `600 ${size}px ${FONT.display}`;
  const lineH = size * 0.98;
  const blockH = lineH * lines.length;
  let y = 210 + (h - 210 - 210 - blockH) / 2 + size * 0.82;
  for (const l of lines) {
    g.fillText(l, left - size * 0.03, y);
    y += lineH;
  }

  // sub line
  g.fillStyle = '#e9dcc3';
  fitText(g, ch.screenSub, maxW, 46, (px) => `500 ${px}px ${FONT.sans}`);
  g.fillText(ch.screenSub, left, h - 150);

  // footer
  g.fillStyle = 'rgba(227,194,122,0.85)';
  g.fillRect(left, h - 122, maxW, 2);
  g.font = `500 28px ${FONT.mono}`;
  g.fillStyle = 'rgba(233,220,195,0.8)';
  spacedText(g, profile.name.toUpperCase(), left, h - 78, 8);
  g.textAlign = 'right';
  spacedText(g, `${ROMAN[index + 1]} / ${ROMAN[chapters.length]}`, w - left, h - 78, 8, 'right');
  g.textAlign = 'left';
}

export function slideTexture(index) {
  return canvasTex(SLIDE_W, SLIDE_H, (g, w, h) => drawSlide(g, w, h, index), { aniso: 8 });
}
