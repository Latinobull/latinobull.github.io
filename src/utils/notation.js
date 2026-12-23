// Bits of music engraving shared by the sheet on the 3D music stand and the HTML contact panel.
// Coordinates are "staff units": the five lines sit at y = 0, 10, 20, 30, 40, top to bottom.

// A treble clef, drawn as one stroked line (plus a dot at the tail, see CLEF_DOT).
export const CLEF_PATH =
  'M9.5 53 C9 58.5 17.2 59.5 17.5 51 L14.2 -8 C13.6 -16.5 21.5 -17 22.2 -9 C23 0 14 8 9 16 C3 23 2 33 8 38 C14 43 25.5 40 25.5 31 C25.5 24 17 21 13 25.2 C9 29.5 11.5 35.5 16.5 34';
export const CLEF_DOT = { x: 9.6, y: 52.4, r: 2.7 };

const LETTER = { 0: 0, 2: 1, 4: 2, 5: 3, 7: 4, 9: 5, 11: 6 };

// Vertical position of a natural note on a treble staff (E4 sits on the bottom line).
export function staffY(midi) {
  const step = (Math.floor(midi / 12) - 1) * 7 + LETTER[midi % 12];
  return 40 - (step - 30) * 5;
}

// Notes on or above the middle line get their stems drawn downward.
export const stemDown = (midi) => staffY(midi) <= 20;
