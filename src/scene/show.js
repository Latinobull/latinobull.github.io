// The "lighting desk". One shared object that says what the room should look like right now.
// The lighting rig, the lamps, the screen and the beams all read from it every frame, and the
// audio engine writes the beat into it.

export const show = {
  house: 0.5, // house lights, 0 (dark) to 1 (full)
  screen: 1, // brightness of the upstage screen
  dj: 0, // 0..1, how much of the DJ light show is running
  marimba: 0, // 0..1, the visitor is at the marimba
  beat: 0, // pulse that jumps to 1 on every beat and decays
  bar: 0, // same, on every bar
  beatIndex: 0,
  energy: 0, // loudness of the decks, 0..1
  hue: 0.55, // colour of the light show
  note: 0, // pulse when a marimba bar is struck
  notePitch: 0.5,
  ovation: 0, // 0..1 while the audience is on its feet
  time: 0,
};

// Camera state shared with things that need to know where the visitor is.
export const rig = {
  x: 0,
  y: 0,
  z: 0,
  mode: 'gate', // 'gate' | 'walk' | 'travel' | 'focus'
  station: null,
  teleport: null, // { x, z, yaw }: a jump the interface asks for; the Player makes it and clears this
  resume: null, // where the visitor was when the hall had to be built again (Experience.jsx)
};
