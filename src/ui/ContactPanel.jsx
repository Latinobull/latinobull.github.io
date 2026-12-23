import { useState } from 'react';
import { Breakable } from './Breakable.jsx';
import { useStore } from '../state/store.js';
import { visibleContact, encore } from '../content/contact.js';
import { profile } from '../content/profile.js';
import { CLEF_PATH, CLEF_DOT, staffY, stemDown } from '../utils/notation.js';
import { audio } from '../audio/engine.js';

// The contact details, set as a page of sheet music. It mirrors the score on the 3D music stand,
// with real links, and keeps track of the encore.

const OCTAVE_NAMES = { '-2': 'C2', '-1': 'C3', 0: 'C4', 1: 'C5', 2: 'C6' };

function EncoreStaff({ step, done }) {
  const x0 = 4;
  const x1 = 316;
  const first = 78;
  const gap = (x1 - 14 - first) / (encore.length + 0.5);
  return (
    <svg className="score__staff" viewBox="0 -24 320 100" role="img" aria-label={`Encore phrase: ${encore.map((n) => n.name).join(' ')}`}>
      {[0, 10, 20, 30, 40].map((y) => (
        <line key={y} x1={x0} x2={x1} y1={y} y2={y} className="score__line" />
      ))}
      <line x1={x0} x2={x0} y1={0} y2={40} className="score__line" />
      <path d={CLEF_PATH} transform="translate(8 0)" className="score__clef" />
      <circle cx={CLEF_DOT.x + 8} cy={CLEF_DOT.y} r={CLEF_DOT.r} className="score__ink" />
      <text x={52} y={19} className="score__time">
        4
      </text>
      <text x={52} y={39} className="score__time">
        4
      </text>
      {encore.map((n, i) => {
        const x = first + gap * (i + (i >= 4 ? 0.75 : 0.25));
        const y = staffY(n.midi);
        const down = stemDown(n.midi);
        const state = done || i < step ? ' is-played' : i === step ? ' is-next' : '';
        return (
          <g key={i} className={`score__note${state}`}>
            <ellipse cx={x} cy={y} rx={6.4} ry={4.5} transform={`rotate(-20 ${x} ${y})`} />
            <line x1={down ? x - 5.6 : x + 5.6} x2={down ? x - 5.6 : x + 5.6} y1={down ? y + 1 : y - 1} y2={down ? y + 34 : y - 34} />
            <text x={x} y={70}>
              {n.name}
            </text>
          </g>
        );
      })}
      <line x1={first + gap * 4.5} x2={first + gap * 4.5} y1={0} y2={40} className="score__line" />
      <line x1={x1 - 5} x2={x1 - 5} y1={0} y2={40} className="score__line" />
      <rect x={x1 - 2.4} y={-0.4} width={2.4} height={40.8} className="score__ink" />
    </svg>
  );
}

function ContactRow({ item }) {
  const [copied, setCopied] = useState(false);
  const isMail = item.href.startsWith('mailto:');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(item.value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard unavailable: the link still works */
    }
  };
  return (
    <li className="score__row">
      <span className="score__label">{item.label}</span>
      {isMail && (
        <button type="button" className="score__copy" onClick={copy} aria-live="polite">
          {copied ? 'Copied' : 'Copy'}
        </button>
      )}
      <a className="score__value" href={item.href} target={isMail ? undefined : '_blank'} rel="noreferrer" download={item.download || undefined}>
        <Breakable text={item.value} />
      </a>
    </li>
  );
}

export function ContactPanel() {
  const step = useStore((s) => s.encoreStep);
  const ovation = useStore((s) => s.ovation);
  const octave = useStore((s) => s.marimbaOctave);
  const touch = useStore((s) => s.touch);
  const sound = useStore((s) => s.sound);
  const toggleSound = useStore((s) => s.toggleSound);
  const items = visibleContact();

  return (
    <aside className="panel score" aria-label="Contact">
      <div className="panel__scroll">
        <header className="score__head">
          <span className="panel__kicker">III · Contact</span>
          <span className="panel__kicker panel__kicker--muted">Encore</span>
        </header>
        <h2 className="score__title">Contact</h2>
        <p className="score__lede">
          Open to Strategic Project Lead, AI Product Manager and Technical Program Manager roles. Remote or {profile.location}.
        </p>

        <ul className="score__rows">
          {items.map((c) => (
            <ContactRow key={c.id} item={c} />
          ))}
        </ul>

        <section className={`score__encore${ovation ? ' is-ovation' : ''}`}>
          <h3>{ovation ? 'Bravo. Thank you for listening.' : 'Play this phrase for an encore'}</h3>
          <EncoreStaff step={step} done={ovation} />
        </section>

        <footer className="panel__how">
          {!sound && (
            <button
              type="button"
              className="panel__sound"
              onClick={() => {
                audio.init();
                toggleSound();
              }}
            >
              Sound is off. Turn it on
            </button>
          )}
          {touch ? (
            <p>Tap a bar, or slide a finger across them.</p>
          ) : (
            <>
              <p>
                <b>Click</b> a bar or <b>drag</b> across them. Bars sound fullest near the middle.
              </p>
              <p>
                Or type: <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> <kbd>F</kbd> <kbd>G</kbd> <kbd>H</kbd> <kbd>J</kbd> <kbd>K</kbd> are C to C, with <kbd>W</kbd> <kbd>E</kbd>{' '}
                <kbd>T</kbd> <kbd>Y</kbd> <kbd>U</kbd> for the sharps. <kbd>Z</kbd> <kbd>X</kbd> change octave (now {OCTAVE_NAMES[octave]}).
              </p>
            </>
          )}
        </footer>
      </div>
    </aside>
  );
}
