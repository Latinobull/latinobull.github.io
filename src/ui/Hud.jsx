import { useEffect, useRef, useState } from 'react';
import { useStore } from '../state/store.js';
import { chapters, profile } from '../content/profile.js';
import { audio } from '../audio/engine.js';
import { goTo, goToAisle, stepBack } from './actions.js';
import { input } from '../scene/input.js';
import { focusFit } from '../scene/focus.js';
import { ContactPanel } from './ContactPanel.jsx';
import { ProjectPanel } from './ProjectPanel.jsx';
import { SlideBar } from './SlideBar.jsx';
import { useViewport } from './useViewport.js';
import portrait from '../assets/portrait.jpg';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

function SoundIcon({ on }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path d="M4 9.5h3.2L12 5.6v12.8l-4.8-3.9H4z" fill="currentColor" />
      {on ? (
        <>
          <path d="M15 9.2a4 4 0 0 1 0 5.6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          <path d="M17.4 6.8a7.4 7.4 0 0 1 0 10.4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        </>
      ) : (
        <path d="M15.5 9.5l5 5m0-5l-5 5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      )}
    </svg>
  );
}

function TopBar() {
  const view = useStore((s) => s.view);
  const sound = useStore((s) => s.sound);
  const toggleSound = useStore((s) => s.toggleSound);
  const setProgramOpen = useStore((s) => s.setProgramOpen);

  const onSound = () => {
    audio.init();
    toggleSound();
  };

  return (
    <header className="topbar">
      <button type="button" className="wordmark" onClick={goToAisle} title="Back to the top of the aisle">
        <span className="wordmark__name">{profile.name}</span>
        <span className="wordmark__role">
          {profile.role} · {profile.focus}
        </span>
      </button>
      <nav className="nav" aria-label="Sections">
        <button type="button" className={`nav__item${view === 'walk' ? ' is-active' : ''}`} onClick={goToAisle}>
          <b>I</b>
          <span>About</span>
        </button>
        <button type="button" className={`nav__item${view === 'dj' ? ' is-active' : ''}`} onClick={() => goTo('dj')}>
          <b>II</b>
          <span>Projects</span>
        </button>
        <button type="button" className={`nav__item${view === 'marimba' ? ' is-active' : ''}`} onClick={() => goTo('marimba')}>
          <b>III</b>
          <span>Contact</span>
        </button>
        <span className="nav__sep" aria-hidden="true" />
        <button type="button" className="nav__item nav__item--plain" onClick={() => setProgramOpen(true)}>
          <span>Program</span>
        </button>
        <button type="button" className="iconbtn" onClick={onSound} aria-pressed={sound} aria-label={sound ? 'Mute sound' : 'Turn sound on'}>
          <SoundIcon on={sound} />
        </button>
      </nav>
    </header>
  );
}

function ChapterCard() {
  const chapter = useStore((s) => s.chapter);
  const ch = chapters[chapter];
  const last = chapter === chapters.length - 1;
  return (
    <aside className="notes" aria-live="polite">
      <div className="notes__inner" key={ch.id}>
        <div className="notes__head">
          <span className="notes__kicker">{ch.kicker}</span>
          <span className="notes__page">
            {ROMAN[chapter]} / {ROMAN[chapters.length - 1]}
          </span>
        </div>
        <div className="notes__titleRow">
          {chapter === 1 && <img className="notes__portrait" src={portrait} alt="Portrait of Donnahue George" />}
          <h2 className="notes__title">{ch.title}</h2>
        </div>
        <p className="notes__body">{ch.body}</p>
        {ch.facts.length > 0 && (
          <ul className="notes__facts">
            {ch.facts.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        )}
        {last && (
          <div className="notes__actions">
            <button type="button" className="btn btn--primary btn--sm" onClick={() => goTo('dj')}>
              Projects at the DJ booth
            </button>
            <button type="button" className="btn btn--ink btn--sm" onClick={() => goTo('marimba')}>
              Contact at the marimba
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}

function Rail() {
  const chapter = useStore((s) => s.chapter);
  return (
    <ol className="rail" aria-hidden="true">
      {chapters.map((c, i) => (
        <li key={c.id} className={i === chapter ? 'is-current' : i < chapter ? 'is-past' : ''}>
          <span>{c.kicker}</span>
        </li>
      ))}
    </ol>
  );
}

function Hints() {
  const moved = useStore((s) => s.moved);
  const near = useStore((s) => s.near);
  const touch = useStore((s) => s.touch);
  // once the visitor has moved, or while a 'step up' prompt is showing, the hint steps aside
  if (moved || near) return null;
  return (
    <div className="hint" role="status">
      {touch ? (
        <>
          <kbd>Swipe up</kbd> walk <i /> <kbd>Swipe sideways</kbd> look
        </>
      ) : (
        <>
          <kbd>Scroll</kbd> or <kbd>W</kbd> walk <i /> <kbd>Drag</kbd> look around <i /> <kbd>Shift</kbd> hurry
        </>
      )}
    </div>
  );
}

function Prompt() {
  const near = useStore((s) => s.near);
  const touch = useStore((s) => s.touch);
  if (!near) return null;
  return (
    <button type="button" className="prompt" onClick={() => goTo(near)}>
      <span>{near === 'dj' ? 'Step up to the decks' : 'Step up to the marimba'}</span>
      {!touch && <kbd>E</kbd>}
    </button>
  );
}

// Touch joystick, shown only on touch screens while walking.
function Joystick() {
  const ref = useRef(null);
  const [knob, setKnob] = useState({ x: 0, y: 0, on: false });
  const markMoved = useStore((s) => s.markMoved);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    let id = null;
    const R = 46;
    const set = (e) => {
      const r = el.getBoundingClientRect();
      let dx = e.clientX - (r.left + r.width / 2);
      let dy = e.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy);
      if (d > R) {
        dx = (dx / d) * R;
        dy = (dy / d) * R;
      }
      input.joyX = dx / R;
      input.joyY = dy / R;
      setKnob({ x: dx, y: dy, on: true });
    };
    const down = (e) => {
      id = e.pointerId;
      el.setPointerCapture(id);
      markMoved();
      set(e);
    };
    const move = (e) => e.pointerId === id && set(e);
    const up = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      input.joyX = 0;
      input.joyY = 0;
      setKnob({ x: 0, y: 0, on: false });
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      input.joyX = 0;
      input.joyY = 0;
    };
  }, [markMoved]);

  return (
    <div className={`joystick${knob.on ? ' is-on' : ''}`} ref={ref} aria-label="Walk">
      <div className="joystick__knob" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
    </div>
  );
}

export function Hud({ children }) {
  const phase = useStore((s) => s.phase);
  const view = useStore((s) => s.view);
  const arrived = useStore((s) => s.arrived);
  const touch = useStore((s) => s.touch);
  const { w, h } = useViewport();
  useEffect(() => {
    document.body.dataset.view = phase === 'live' ? view : 'gate';
  }, [phase, view]);
  if (phase !== 'live') return null;
  const walking = view === 'walk' && arrived;
  // the same numbers the camera uses to make room for the panel
  const station = view === 'dj' || view === 'marimba';
  const fit = station ? focusFit(view, w, h, touch) : null;
  const frame = fit ? fit.frame : { side: null, panel: 0 };
  return (
    <div className={`hud hud--${view}${frame.side ? ` hud--${frame.side}` : ''}${touch ? ' is-touch' : ''}`} style={{ '--panel': `${frame.panel}px` }}>
      <TopBar />
      {view === 'walk' && (
        <>
          <ChapterCard />
          <Rail />
          {walking && <Hints />}
          {walking && <Prompt />}
          {touch && <Joystick />}
        </>
      )}
      {view !== 'walk' && (
        <button type="button" className="backbtn" onClick={stepBack}>
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <path d="M14.5 5.5L8 12l6.5 6.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>Step back</span>
          {!touch && <kbd>Esc</kbd>}
        </button>
      )}
      {fit && !fit.fits && arrived && <SlideBar key={view} view={view} fit={fit} />}
      {view === 'dj' && <ProjectPanel />}
      {view === 'marimba' && <ContactPanel />}
      {children}
    </div>
  );
}
