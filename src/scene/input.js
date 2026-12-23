// Raw input, written by DOM listeners and read by the camera every frame.

export const input = {
  keys: new Set(),
  joyX: 0, // touch joystick, -1..1
  joyY: 0,
  wheel: 0, // metres of walking still owed to the scroll wheel
  lookDX: 0, // pixels dragged since the last frame
  lookDY: 0,
  px: 0, // pointer position, -1..1
  py: 0,
  pan: 0, // sideways slide at a station on narrow screens, -1..1
  grab: false, // a hand is on a control (a record, a fader): hold the camera still
};

// Stations listen for key presses while the visitor is standing at them.
const keyListeners = new Set();
export const onStationKey = (fn) => {
  keyListeners.add(fn);
  return () => keyListeners.delete(fn);
};
export const emitStationKey = (type, e) => keyListeners.forEach((fn) => fn(type, e));

export const isTyping = (e) => {
  const t = e.target;
  return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
};
