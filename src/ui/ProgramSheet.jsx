import { useEffect, useRef } from 'react';
import { Breakable } from './Breakable.jsx';
import { useStore } from '../state/store.js';
import { chapters, profile } from '../content/profile.js';
import { projects, GROUPS } from '../content/projects.js';
import { visibleContact } from '../content/contact.js';
import portrait from '../assets/portrait.jpg';

// The whole site as one printed page: for visitors in a hurry, screen readers, and browsers
// that cannot run the 3D hall.
export function ProgramSheet({ standalone = false }) {
  const open = useStore((s) => s.programOpen);
  const setOpen = useStore((s) => s.setProgramOpen);
  const sheet = useRef(null);
  const visible = open || standalone;

  useEffect(() => {
    if (!visible) return undefined;
    const opener = document.activeElement; // gets the focus back when the program closes
    sheet.current?.focus();
    if (standalone) return undefined;
    // While the program is open, the hall and its menus behind it are out of reach of the keyboard
    // and of screen readers, and Tab goes round inside the program.
    const root = sheet.current?.parentElement;
    const behind = root?.parentElement ? [...root.parentElement.children].filter((el) => el !== root) : [];
    const was = behind.map((el) => el.inert);
    behind.forEach((el) => (el.inert = true));
    const onKey = (e) => {
      if (e.code === 'Escape') {
        setOpen(false);
        return;
      }
      if (e.code !== 'Tab' || !root) return;
      const stops = [...root.querySelectorAll('button, a[href]')];
      if (!stops.length) return;
      const first = stops[0];
      const last = stops[stops.length - 1];
      const at = document.activeElement;
      if (e.shiftKey && (at === first || !root.contains(at) || at === sheet.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (at === last || !root.contains(at))) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      behind.forEach((el, i) => (el.inert = was[i]));
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [visible, standalone, setOpen]);

  if (!visible) return null;
  const story = chapters.slice(1);
  const links = visibleContact();

  return (
    <div className={`program${standalone ? ' program--standalone' : ''}`} role="dialog" aria-modal={!standalone} aria-labelledby="program-title">
      {!standalone && <div className="program__backdrop" onClick={() => setOpen(false)} />}
      <div className="program__sheet" ref={sheet} tabIndex={-1}>
        {!standalone && (
          <button type="button" className="program__close" onClick={() => setOpen(false)}>
            Close <kbd>Esc</kbd>
          </button>
        )}
        <header className="program__head">
          <p className="program__kicker">{standalone ? 'The 3D hall could not start in this browser, so here is the printed program' : 'Printed program'}</p>
          <h1 id="program-title">
            {profile.firstName} <em>{profile.lastName}</em>
          </h1>
          <p className="program__role">{profile.tagline}</p>
        </header>

        <section className="program__section">
          <h2>
            <b>I</b> About
          </h2>
          <div className="program__about">
            <img src={portrait} alt="Portrait of Donnahue George" />
            <div>
              {story.map((c) => (
                <article key={c.id} className="program__chapter">
                  <h3>
                    <span>{c.kicker}</span> {c.title}
                  </h3>
                  <p>{c.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="program__section">
          <h2>
            <b>II</b> Projects
          </h2>
          {Object.entries(GROUPS).map(([key, label]) => (
            <div key={key} className="program__group">
              <h3 className="program__groupTitle">{label}</h3>
              <ul className="program__projects">
                {projects
                  .filter((p) => p.group === key)
                  .map((p) => (
                    <li key={p.id}>
                      <div className="program__projectHead">
                        <strong>
                          {p.title}
                          {p.subtitle ? ` (${p.subtitle})` : ''}
                        </strong>
                        <span>{p.role}</span>
                      </div>
                      <p>{p.summary}</p>
                      <ul className="program__notes">
                        {p.notes.map((n) => (
                          <li key={n}>{n}</li>
                        ))}
                      </ul>
                      <div className="program__meta">
                        <span>{p.tags.join(' · ')}</span>
                        {p.links.map((l) => (
                          <a key={l.href} href={l.href} target="_blank" rel="noreferrer">
                            {l.label}
                          </a>
                        ))}
                      </div>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </section>

        <section className="program__section">
          <h2>
            <b>III</b> Contact
          </h2>
          <ul className="program__contact">
            {links.map((c) => (
              <li key={c.id}>
                <span>{c.label}</span>
                <a href={c.href} target={c.href.startsWith('mailto:') ? undefined : '_blank'} rel="noreferrer" download={c.download || undefined}>
                  <Breakable text={c.value} />
                </a>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
