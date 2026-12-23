import { useEffect, useRef, useState } from 'react';
import { input } from '../scene/input.js';
import { clamp } from '../utils/math.js';
import { barFor } from '../scene/stations/marimbaLayout.js';
import { encore } from '../content/contact.js';

// On screens too small to show a whole instrument at a size you can play, the camera stays close
// and this slides it along: a little map of the instrument with a window over the part in view.
// Drag the window, or tap where you want to go.

const MAPS = {
  dj: { label: 'Slide along the booth', snap: true, names: ['Deck A', 'Mixer', 'Deck B'] },
  marimba: { label: 'Slide along the keyboard', snap: false, names: ['Low notes', 'Middle', 'High notes'] },
};

// the marimba from above: long bars at the low end, short ones at the top
const BARS = Array.from({ length: 21 }, (_, i) => 100 - i * 2.9);

// Where the view starts. The booth starts on the mixer, in the middle. The marimba starts over the
// bars the encore is played on, so that the whole phrase is in reach without sliding.
function startAt(view, fit) {
  if (view !== 'marimba' || !fit.pan) return 0;
  const xs = encore.map((n) => barFor(n.midi)?.x ?? 0);
  return clamp((Math.min(...xs) + Math.max(...xs)) / 2 / fit.pan, -1, 1);
}

export function SlideBar({ view, fit }) {
  const map = MAPS[view];
  const [pan, setPan] = useState(() => startAt(view, fit)); // -1 (far left) to 1 (far right)
  const [held, setHeld] = useState(false);
  const track = useRef(null);
  // the share of the instrument that is in view
  const part = clamp(fit.shown / (fit.shown + 2 * fit.pan), 0.22, 0.9);

  useEffect(() => {
    input.pan = pan;
  }, [pan]);
  useEffect(() => () => (input.pan = 0), []);

  const at = (clientX) => {
    const r = track.current.getBoundingClientRect();
    return clamp(((clientX - r.left - (r.width * part) / 2) / (r.width * (1 - part))) * 2 - 1, -1, 1);
  };
  const settle = (v) => (map.snap ? Math.round(v) : v);

  const onDown = (e) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setHeld(true);
    setPan(at(e.clientX));
  };
  const onMove = (e) => held && setPan(at(e.clientX));
  const onUp = () => {
    if (!held) return;
    setHeld(false);
    setPan(settle);
  };
  const onKey = (e) => {
    const dir = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (!dir) return;
    // keep the arrows from also changing the record
    e.preventDefault();
    e.stopPropagation();
    setPan((v) => clamp(settle(v) + dir * (map.snap ? 1 : 0.5), -1, 1));
  };

  const name = map.names[pan < -0.34 ? 0 : pan > 0.34 ? 2 : 1];
  return (
    <div
      ref={track}
      className={`slide slide--${view}${held ? ' is-held' : ''}`}
      role="slider"
      tabIndex={0}
      aria-label={map.label}
      aria-orientation="horizontal"
      aria-valuemin={-1}
      aria-valuemax={1}
      aria-valuenow={Number(pan.toFixed(2))}
      aria-valuetext={name}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onKeyDown={onKey}
    >
      <div className="slide__map" aria-hidden="true">
        {view === 'dj' ? (
          <>
            <span>A</span>
            <span>Mix</span>
            <span>B</span>
          </>
        ) : (
          BARS.map((h, i) => <i key={i} style={{ height: `${h}%` }} />)
        )}
      </div>
      <div className="slide__window" aria-hidden="true" style={{ width: `${part * 100}%`, left: `${((pan + 1) / 2) * (1 - part) * 100}%` }} />
    </div>
  );
}
