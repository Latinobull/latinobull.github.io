import { useEffect, useRef } from 'react';
import { useStore } from '../state/store.js';
import { projects, GROUPS } from '../content/projects.js';
import { styleName } from '../audio/styleNames.js';
import { BPM } from '../audio/tempo.js';
import { dj } from '../audio/decks.js';
import { audio } from '../audio/engine.js';
import { coverCanvas } from '../scene/stations/coverArt.js';

// The liner notes: what you would read on the back of the record that is playing. One project per
// record, with the whole crate underneath so any of them can be put on.

const two = (n) => String(n).padStart(2, '0');
const GROUP_ORDER = Object.keys(GROUPS);

// The sleeve art is drawn once per project (see coverArt.js) and copied here at the size needed.
function Cover({ index, size, delay = 0 }) {
  const ref = useRef(null);
  const art = useStore((s) => s.art); // the sleeves were painted again (see App.jsx)
  useEffect(() => {
    const paint = () => {
      const c = ref.current;
      if (!c) return;
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(coverCanvas(index), 0, 0, c.width, c.height);
    };
    if (!delay) {
      paint();
      return undefined;
    }
    const id = setTimeout(paint, delay);
    return () => clearTimeout(id);
  }, [index, delay, art]);
  return <canvas ref={ref} width={size} height={size} aria-hidden="true" />;
}

// The record peeking out of its sleeve turns with the real one on the deck.
function Disc() {
  const ref = useRef(null);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      if (ref.current) ref.current.style.transform = `rotate(${(dj.decks[dj.live].angle % (Math.PI * 2)).toFixed(3)}rad)`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="liner__disc" aria-hidden="true">
      <i ref={ref} />
    </div>
  );
}

const SkipIcon = ({ back }) => (
  <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" style={back ? { transform: 'scaleX(-1)' } : undefined}>
    <path d="M5 5.5v13l9.5-6.5zM16.5 5.5h2.5v13h-2.5z" fill="currentColor" />
  </svg>
);

export function ProjectPanel() {
  const index = useStore((s) => s.djProject);
  const decks = useStore((s) => s.decks);
  const live = useStore((s) => s.activeDeck);
  const mixing = useStore((s) => s.djMixing);
  const sound = useStore((s) => s.sound);
  const touch = useStore((s) => s.touch);
  const toggleSound = useStore((s) => s.toggleSound);
  const scroll = useRef(null);

  const p = projects[index];
  const playing = decks[live].playing;
  const status = mixing ? 'Mixing in' : playing ? 'Now playing' : 'Paused';

  // a new record starts its notes from the top
  useEffect(() => {
    scroll.current?.scrollTo({ top: 0 });
  }, [index]);

  const wake = () => audio.init();
  const onPlay = () => {
    wake();
    dj.toggle(dj.live);
  };
  const onSkip = (dir) => () => {
    wake();
    if (dir > 0) dj.next();
    else dj.prev();
  };
  const onPick = (i) => () => {
    wake();
    if (i !== index) dj.mixTo(i);
  };

  return (
    <aside className="panel liner" aria-label="Projects" style={{ '--a': p.palette[0], '--b': p.palette[1], '--c': p.palette[2] }}>
      <div className="liner__spine" aria-hidden="true">
        <span>
          {p.catalog} · {p.title}
          {p.subtitle ? ` · ${p.subtitle}` : ''}
        </span>
        <span>Stereo · 33⅓</span>
      </div>
      <div className="panel__scroll" ref={scroll}>
        <header className="liner__head">
          <span className="panel__kicker">II · Projects</span>
          <span className="panel__kicker panel__kicker--muted">
            {two(index + 1)} / {two(projects.length)}
          </span>
        </header>

        <div className="liner__hero" key={p.id} aria-live="polite">
          <div className="liner__top">
            <div className="liner__sleeve">
              <Disc />
              <Cover index={index} size={240} />
            </div>
            <dl className="liner__facts">
              <div>
                <dt>Catalog</dt>
                <dd>{p.catalog}</dd>
              </div>
              <div>
                <dt>Series</dt>
                <dd>{GROUPS[p.group]}</dd>
              </div>
              <div>
                <dt>Groove</dt>
                <dd>
                  {styleName(p.track)}, {BPM} BPM
                </dd>
              </div>
            </dl>
          </div>
          <h2 className="liner__title">{p.title}</h2>
          {p.subtitle && <p className="liner__aka">{p.subtitle}</p>}
          <p className="liner__role">{p.role}</p>
        </div>

        <div className="liner__transport">
          <button type="button" className="liner__skip" onClick={onSkip(-1)} aria-label="Previous record" title="Previous record">
            <SkipIcon back />
          </button>
          <button type="button" className="liner__play" onClick={onPlay} aria-pressed={playing}>
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              {playing ? <path d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z" fill="currentColor" /> : <path d="M8 4.8v14.4L19.5 12z" fill="currentColor" />}
            </svg>
            <span>{playing ? 'Pause' : 'Play'}</span>
          </button>
          <button type="button" className="liner__skip" onClick={onSkip(1)} aria-label="Next record" title="Next record">
            <SkipIcon />
          </button>
        </div>
        <p className={`liner__status${playing ? ' is-playing' : ''}`}>
          <i aria-hidden="true" />
          <span>
            {status} · Deck {live ? 'B' : 'A'}
          </span>
        </p>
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

        <div className="liner__body" key={`${p.id}-body`}>
          <p className="liner__summary">{p.summary}</p>
          <ol className="liner__notes">
            {p.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ol>
          <ul className="liner__tags" aria-label="Skills and tools">
            {p.tags.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          {p.links.length > 0 ? (
            <div className="liner__links">
              {p.links.map((l) => (
                <a key={l.href} className="btn btn--ink btn--sm" href={l.href} target="_blank" rel="noreferrer">
                  {l.label}
                  <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
                    <path d="M8 16L16.5 7.5M9.5 7h7.5v7.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </a>
              ))}
            </div>
          ) : (
            <p className="liner__private">No public link for this one. Ask me and I will walk you through it.</p>
          )}
        </div>

        <section className="liner__crate" aria-label="All records">
          <h3 className="panel__kicker panel__kicker--muted">The crate · {projects.length} records</h3>
          {GROUP_ORDER.map((group) => (
            <div className="liner__row" key={group}>
              <span className="liner__group">{GROUPS[group]}</span>
              <ul className="liner__covers">
                {projects.map((q, i) =>
                  q.group !== group ? null : (
                    <li key={q.id}>
                      <button
                        type="button"
                        className={i === index ? 'is-current' : ''}
                        aria-current={i === index ? 'true' : undefined}
                        aria-label={`${q.catalog}: ${q.title}${q.subtitle ? `, ${q.subtitle}` : ''}`}
                        title={q.subtitle ? `${q.title} · ${q.subtitle}` : q.title}
                        style={{ background: q.palette[2] }}
                        onClick={onPick(i)}
                      >
                        <Cover index={i} size={96} delay={220 + i * 40} />
                      </button>
                    </li>
                  )
                )}
              </ul>
            </div>
          ))}
        </section>

        <footer className="panel__how">
          {touch ? (
            <p>
              <b>Drag</b> a record to scratch it. <b>Slide</b> the crossfader between A and B. <b>Drag</b> a knob up or down to turn it.
            </p>
          ) : (
            <>
              <p>
                <b>Drag</b> a record to scratch it. <b>Slide</b> the crossfader between A and B. <b>Drag</b> a knob up or down to turn it; double-click to reset.
              </p>
              <p>
                <kbd>←</kbd> <kbd>→</kbd> change the record, <kbd>Space</kbd> starts and stops it.
              </p>
            </>
          )}
        </footer>
      </div>
    </aside>
  );
}
