import { canvasTex, FONT, spacedText, fitText, wrapLines } from '../textures.js';
import { CLEF_PATH, CLEF_DOT, staffY, stemDown } from '../../utils/notation.js';
import { visibleContact, encore } from '../../content/contact.js';
import { profile } from '../../content/profile.js';
import { mulberry32 } from '../../utils/math.js';

// The open score on the marimba's music stand: the left page is a short encore to play, the
// right page is the contact information, set like a page of sheet music.

const INK = '#1e1511';
const MUTED = '#77634f';
const VELVET = '#7c1322';
const RULE = 'rgba(40, 25, 10, 0.34)';

function paper(g, w, h) {
  const grd = g.createLinearGradient(0, 0, w, h);
  grd.addColorStop(0, '#f8eedb');
  grd.addColorStop(1, '#eadcbe');
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
  const rand = mulberry32(31);
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = rand() > 0.5 ? 'rgba(90, 60, 25, 0.045)' : 'rgba(255, 255, 255, 0.16)';
    g.fillRect(rand() * w, rand() * h, 2, 2);
  }
  // the fold down the middle
  const fold = g.createLinearGradient(w / 2 - 70, 0, w / 2 + 70, 0);
  fold.addColorStop(0, 'rgba(60, 35, 10, 0)');
  fold.addColorStop(0.46, 'rgba(60, 35, 10, 0.2)');
  fold.addColorStop(0.5, 'rgba(40, 22, 6, 0.42)');
  fold.addColorStop(0.54, 'rgba(60, 35, 10, 0.2)');
  fold.addColorStop(1, 'rgba(60, 35, 10, 0)');
  g.fillStyle = fold;
  g.fillRect(w / 2 - 70, 0, 140, h);
}

function staffLines(g, x0, x1, yTop, sp) {
  g.strokeStyle = INK;
  g.lineWidth = Math.max(1.4, sp * 0.07);
  for (let i = 0; i < 5; i++) {
    g.beginPath();
    g.moveTo(x0, yTop + i * sp);
    g.lineTo(x1, yTop + i * sp);
    g.stroke();
  }
}

function clef(g, x, yTop, sp) {
  const s = sp / 10;
  g.save();
  g.translate(x, yTop);
  g.scale(s, s);
  g.strokeStyle = INK;
  g.fillStyle = INK;
  g.lineWidth = 2.5;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.stroke(new Path2D(CLEF_PATH));
  g.beginPath();
  g.arc(CLEF_DOT.x, CLEF_DOT.y, CLEF_DOT.r, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function quarterNote(g, x, yTop, sp, midi, color = INK) {
  const s = sp / 10;
  const y = yTop + staffY(midi) * s;
  g.fillStyle = color;
  g.strokeStyle = color;
  g.save();
  g.translate(x, y);
  g.rotate(-0.36);
  g.beginPath();
  g.ellipse(0, 0, 6.5 * s, 4.6 * s, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
  g.lineWidth = 1.5 * s;
  g.beginPath();
  if (stemDown(midi)) {
    g.moveTo(x - 5.7 * s, y + 1.2 * s);
    g.lineTo(x - 5.7 * s, y + 35 * s);
  } else {
    g.moveTo(x + 5.7 * s, y - 1.2 * s);
    g.lineTo(x + 5.7 * s, y - 35 * s);
  }
  g.stroke();
}

function leftPage(g, x0, x1) {
  const cx = (x0 + x1) / 2;
  g.textBaseline = 'alphabetic';

  g.fillStyle = VELVET;
  g.font = `500 26px ${FONT.mono}`;
  spacedText(g, 'III  ·  CONTACT', x0, 128, 7);
  g.fillStyle = MUTED;
  g.font = `400 24px ${FONT.mono}`;
  spacedText(g, 'ENCORE', x1, 128, 7, 'right');

  g.fillStyle = INK;
  g.textAlign = 'center';
  g.font = `600 150px ${FONT.display}`;
  g.fillText('Contact', cx, 282);
  g.font = `italic 500 40px ${FONT.display}`;
  g.fillStyle = VELVET;
  g.fillText('for solo marimba', cx, 344);

  // tempo on the left, composer on the right, the way a score is laid out
  g.textAlign = 'left';
  g.fillStyle = INK;
  g.font = `700 30px ${FONT.display}`;
  g.fillText('Allegro', x0, 428);
  const tempoX = x0 + g.measureText('Allegro').width + 26;
  g.save();
  g.translate(tempoX, 421);
  g.rotate(-0.36);
  g.beginPath();
  g.ellipse(0, 0, 8.5, 6, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
  g.lineWidth = 2;
  g.strokeStyle = INK;
  g.beginPath();
  g.moveTo(tempoX + 7.4, 420);
  g.lineTo(tempoX + 7.4, 384);
  g.stroke();
  g.font = `500 28px ${FONT.display}`;
  g.fillText('= 112', tempoX + 22, 428);
  g.textAlign = 'right';
  g.font = `italic 500 30px ${FONT.display}`;
  g.fillText(profile.name, x1, 428);

  // the phrase
  const sp = 26;
  const yTop = 500;
  staffLines(g, x0, x1, yTop, sp);
  clef(g, x0 + 14, yTop, sp);
  g.fillStyle = INK;
  g.textAlign = 'center';
  g.font = `700 62px ${FONT.display}`;
  g.fillText('4', x0 + 128, yTop + sp * 2 - 3);
  g.fillText('4', x0 + 128, yTop + sp * 4 - 3);

  const first = x0 + 206;
  const step = (x1 - 40 - first) / (encore.length + 0.5);
  encore.forEach((n, i) => {
    const x = first + step * (i + (i >= 4 ? 0.75 : 0.25));
    quarterNote(g, x, yTop, sp, n.midi);
    g.fillStyle = VELVET;
    g.font = `500 34px ${FONT.mono}`;
    g.fillText(n.name, x, yTop + sp * 4 + 96);
  });
  g.strokeStyle = INK;
  g.lineWidth = 2;
  const barX = first + step * 4.5;
  g.beginPath();
  g.moveTo(barX, yTop);
  g.lineTo(barX, yTop + sp * 4);
  g.stroke();
  g.beginPath();
  g.moveTo(x1 - 12, yTop);
  g.lineTo(x1 - 12, yTop + sp * 4);
  g.stroke();
  g.fillStyle = INK;
  g.fillRect(x1 - 6, yTop - 1, 6, sp * 4 + 2);
  g.beginPath();
  g.moveTo(x0, yTop);
  g.lineTo(x0, yTop + sp * 4);
  g.stroke();

  g.fillStyle = INK;
  g.font = `italic 500 40px ${FONT.display}`;
  g.fillText('Play these eight notes for an encore.', cx, 828);

  g.fillStyle = MUTED;
  g.font = `400 22px ${FONT.mono}`;
  g.fillText('3', cx, 958);
}

function rightPage(g, x0, x1) {
  const cx = (x0 + x1) / 2;
  const width = x1 - x0;
  const items = visibleContact();

  g.textAlign = 'left';
  g.fillStyle = VELVET;
  g.font = `500 26px ${FONT.mono}`;
  spacedText(g, 'WHERE TO REACH ME', x0, 128, 7);

  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(x0, 162);
  g.lineTo(x1, 162);
  g.stroke();

  // Up to three rows get the full height. With more, the rows shrink in proportion so the note under
  // them keeps its place above the page number.
  const rowH = Math.min(196, 588 / Math.max(items.length, 1));
  const k = rowH / 196;
  let y = 162;
  items.forEach((c) => {
    g.fillStyle = MUTED;
    g.font = `500 25px ${FONT.mono}`;
    spacedText(g, c.label.toUpperCase(), x0, y + 54 * k, 7);
    g.fillStyle = INK;
    const size = fitText(g, c.value, width, 82 * k, (px) => `600 ${px}px ${FONT.display}`);
    g.font = `600 ${size}px ${FONT.display}`;
    g.fillText(c.value, x0, y + rowH - 46 * k);
    g.strokeStyle = RULE;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x0, y + rowH);
    g.lineTo(x1, y + rowH);
    g.stroke();
    y += rowH;
  });

  g.fillStyle = INK;
  g.font = `italic 500 36px ${FONT.display}`;
  const note = `Open to Strategic Project Lead, AI Product Manager and Technical Program Manager roles. Remote or ${profile.location}.`;
  const lines = wrapLines(g, note, width);
  let ty = Math.min(y + 84, 900 - (lines.length - 1) * 48);
  lines.forEach((line) => {
    g.fillText(line, x0, ty);
    ty += 48;
  });

  g.textAlign = 'center';
  g.fillStyle = MUTED;
  g.font = `400 22px ${FONT.mono}`;
  g.fillText('4', cx, 958);
}

export function scoreTexture() {
  return canvasTex(
    2048,
    1024,
    (g, w, h) => {
      paper(g, w, h);
      leftPage(g, 86, w / 2 - 78);
      rightPage(g, w / 2 + 78, w - 86);
    },
    { aniso: 16 }
  );
}
