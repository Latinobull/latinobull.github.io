import { getState } from '../state/store.js';
import { rig } from '../scene/show.js';
import { START } from '../scene/layout.js';

// Things the buttons do. Kept out of the components so the 3D scene can call them too.

export function goTo(view) {
  getState().setView(view);
}

export function stepBack() {
  getState().setView('walk');
}

// Back to the top of the aisle, with a quick fade so the jump does not feel like a glitch.
export function goToAisle() {
  const fade = document.getElementById('fade');
  fade?.classList.add('fade--on');
  setTimeout(() => {
    rig.teleport = { x: START.x, z: START.z - 2.6, yaw: 0 };
    getState().setView('walk');
    getState().setArrived(true);
    setTimeout(() => fade?.classList.remove('fade--on'), 120);
  }, 360);
}
