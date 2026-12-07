// Keyboard + mouse, nothing else. WASD or arrows move, Space passes,
// X (or Shift) shoots, C cycles the controlled teammate, Enter starts the
// match, R restarts after full time, M mutes, and a click on a teammate
// switches control to them. Keys are read as a held set each frame, and
// one-shot actions are drained with takeActions().

export const ACTION_PASS = 1;
export const ACTION_SHOOT = 2;
export const ACTION_CONFIRM = 4;
export const ACTION_RESTART = 8;
export const ACTION_SWITCH = 16;
export const ACTION_MUTE = 32;
export const ACTION_PAUSE = 64;

const MOVE_KEYS = {
  KeyW: [0, -1], ArrowUp: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};

export function createInput(canvas) {
  const held = new Set();
  let queued = 0;
  let clickPoint = null;

  function onKeyDown(e) {
    if (e.code === 'Space') e.preventDefault();
    if (MOVE_KEYS[e.code]) held.add(e.code);
    if (e.repeat) return;
    if (e.code === 'Space') queued |= ACTION_PASS;
    if (e.code === 'KeyX' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') queued |= ACTION_SHOOT;
    if (e.code === 'Enter') queued |= ACTION_CONFIRM;
    if (e.code === 'KeyR') queued |= ACTION_RESTART;
    if (e.code === 'KeyC') queued |= ACTION_SWITCH;
    if (e.code === 'KeyM') queued |= ACTION_MUTE;
    if (e.code === 'KeyP' || e.code === 'Escape') queued |= ACTION_PAUSE;
  }
  function onKeyUp(e) { held.delete(e.code); }

  function onPointer(e) {
    const rect = canvas.getBoundingClientRect();
    clickPoint = {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height),
    };
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onPointer);

  return {
    // Normalised movement vector from whatever keys are held.
    direction() {
      let x = 0, y = 0;
      for (const code of held) {
        const v = MOVE_KEYS[code];
        if (v) { x += v[0]; y += v[1]; }
      }
      const len = Math.hypot(x, y);
      return len > 0 ? { x: x / len, y: y / len } : { x: 0, y: 0 };
    },
    takeActions() {
      const a = queued;
      queued = 0;
      return a;
    },
    takeClick() {
      const c = clickPoint;
      clickPoint = null;
      return c;
    },
  };
}
