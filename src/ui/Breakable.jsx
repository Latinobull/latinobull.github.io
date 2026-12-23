import { Fragment } from 'react';

// An address that is too long for its line should wrap after a slash or the @, never in the middle
// of a name. This marks those places as the only good ones to break at.
export function Breakable({ text }) {
  const pieces = [];
  let piece = '';
  for (const ch of text) {
    piece += ch;
    if (ch === '/' || ch === '@') {
      pieces.push(piece);
      piece = '';
    }
  }
  if (piece) pieces.push(piece);
  return pieces.map((part, i) => (
    <Fragment key={i}>
      {i > 0 && <wbr />}
      {part}
    </Fragment>
  ));
}
