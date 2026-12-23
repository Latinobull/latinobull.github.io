import { useEffect, useState } from 'react';
import { useStore } from '../state/store.js';
import { audio } from '../audio/engine.js';
import { profile } from '../content/profile.js';

// The ticket you are handed at the door. Clicking it is also the gesture browsers need
// before any sound is allowed to play.
export function Gate({ sceneReady }) {
  const phase = useStore((s) => s.phase);
  const enter = useStore((s) => s.enter);
  const setProgramOpen = useStore((s) => s.setProgramOpen);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    if (phase !== 'live') return undefined;
    const id = setTimeout(() => setGone(true), 1100);
    return () => clearTimeout(id);
  }, [phase]);

  if (gone) return null;
  const leaving = phase === 'live';

  const go = (withSound) => {
    audio.init();
    audio.setMuted(!withSound);
    enter(withSound);
  };

  // inert, not aria-hidden, while the ticket fades out: the button just pressed still holds focus,
  // and inert takes the focus off it as well as hiding the ticket from screen readers.
  return (
    <div className={`gate${leaving ? ' gate--leaving' : ''}`} inert={leaving}>
      <div className="gate__shade" />
      <article className="ticket" role="dialog" aria-modal="true" aria-labelledby="ticket-title">
        <div className="ticket__main">
          <header className="ticket__top">
            <span>The Auditorium</span>
            <span>{profile.location}</span>
          </header>
          <p className="ticket__kicker">An evening with</p>
          <h1 id="ticket-title" className="ticket__name">
            {profile.firstName} <em>{profile.lastName}</em>
          </h1>
          <p className="ticket__role">{profile.tagline}</p>

          <ol className="ticket__program">
            <li>
              <b>I</b>
              <span>The aisle</span>
              <i>About</i>
            </li>
            <li>
              <b>II</b>
              <span>The DJ booth</span>
              <i>Projects</i>
            </li>
            <li>
              <b>III</b>
              <span>The marimba</span>
              <i>Contact</i>
            </li>
          </ol>

          <div className="ticket__actions">
            <button type="button" className="btn btn--primary" onClick={() => go(true)} disabled={!sceneReady} autoFocus>
              {sceneReady ? 'Enter the hall' : 'Tuning up…'}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => go(false)} disabled={!sceneReady}>
              Enter without sound
            </button>
          </div>
          <button type="button" className="ticket__alt" onClick={() => setProgramOpen(true)}>
            Short on time? Read the printed program instead
          </button>
        </div>

        <aside className="ticket__stub" aria-hidden="true">
          <span className="stub__admit">Admit One</span>
          <dl className="stub__seat">
            <div>
              <dt>Row</dt>
              <dd>A</dd>
            </div>
            <div>
              <dt>Seat</dt>
              <dd>1</dd>
            </div>
            <div>
              <dt>Doors</dt>
              <dd>Now</dd>
            </div>
          </dl>
          <div className="stub__bars" />
          <span className="stub__no">No. DG-2026</span>
        </aside>
      </article>
      <p className="gate__foot">Best with sound on. Mouse, keyboard or touch.</p>
    </div>
  );
}
