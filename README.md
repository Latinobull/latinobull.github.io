# The Auditorium

Donnahue George's portfolio, built as a concert hall you walk through.

- **The aisle** is the About page. Walking toward the stage turns the pages of the program.
- **The DJ booth** holds the projects. Each project is a record with its own cover and its own
  beat. The decks, mixer, crossfader, pitch faders and filters all work, and you can scratch.
- **The marimba** is the contact page. Every bar plays, and the music stand carries the contact
  details. Play the phrase printed on the stand for an encore.

Apart from one portrait photo, nothing is downloaded but code and fonts: the hall, the instruments,
the textures and all of the sound are generated in the browser.

## Getting around

| | Desktop | Phone or tablet |
| --- | --- | --- |
| Walk | Scroll, or `W` `A` `S` `D` / arrow keys (`Shift` to hurry) | Swipe up or down, or the joystick |
| Look around | Drag | Swipe sideways |
| Step up to an instrument | Click it, press `E` when close, or use the menu | Tap it, or use the menu |
| Step back | `Esc` | The Step back button |

At the booth: click a deck's start button or press `Space`, `←` `→` change the record, drag the
platter to scratch, double-click a knob to reset it. At the marimba: click or drag across the bars,
or play the home row of the keyboard (`A` to `K`, with `W` `E` `T` `Y` `U` for the sharps).

**Program** in the menu opens everything as a plain page, for anyone short on time, on a screen
reader, or without WebGL. `/#program`, `/#projects` and `/#contact` link straight to each part.

## Changing what it says

All the words live in `src/content`:

| File | What it holds |
| --- | --- |
| `profile.js` | Name, role, and the chapters shown along the aisle |
| `projects.js` | The records: title, an optional second name (`subtitle`), role, story, links, cover colours and which beat plays |
| `contact.js` | Email and links. An entry without an `href` stays hidden until it is filled in |

The résumé is `public/resume.pdf`. To update it, replace that file and keep the name.

## Running it

Needs Node 20 or newer.

```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # production build in ./build
npm run preview   # serve that build locally
npm run deploy    # build, then publish ./build with gh-pages
```

While developing, `/?skipgate` skips the ticket at the door (without sound).

## How it is put together

| Folder | |
| --- | --- |
| `src/scene` | The hall, stage, seats, lighting, camera and the two instruments (React Three Fiber) |
| `src/audio` | The sound: a small synthesizer, ten written-out grooves rendered in a worker, two decks with a mixer in an audio worklet, and the marimba |
| `src/ui` | Everything drawn over the scene: the ticket, the menu, the record and contact panels, the program |
| `src/state` | One small store shared by the scene and the interface |
| `src/content` | The words |

Built with Vite, React, three.js, React Three Fiber, drei, postprocessing and zustand. Type is
Bodoni Moda, DM Sans and DM Mono.

### Speed

The hall has two levels of detail and picks one from the graphics chip it finds. Real graphics
cards get shadows, a reflecting stage floor and multisampled edges. Laptops with built-in graphics
and phones get a lighter version. On either, the resolution of the picture moves up and down to
hold the frame rate (`src/scene/quality.js` and the `Governor` in `src/scene/Experience.jsx`).
