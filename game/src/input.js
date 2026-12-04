// Keyboard and pointer input. Held keys give the hull its thrust and turn axes and hold its scan
// down; one-shot presses (launch, an answer, a pause) are queued as bit flags so a press between
// two frames is never lost and never counted twice. A click on a dilemma card answers it: the
// pointer's window position is handed to main.js as logical coordinates for the card hit test.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_ANSWER_1 = 4;
export const ACTION_ANSWER_2 = 8;

const THRUST_FORE = new Set(['KeyW', 'ArrowUp']);
const THRUST_AFT = new Set(['KeyS', 'ArrowDown']);
const TURN_LEFT = new Set(['KeyA', 'ArrowLeft']);
const TURN_RIGHT = new Set(['KeyD', 'ArrowRight']);
const SCAN = new Set(['Space']);
const CONFIRM = new Set(['Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const ANSWER_1 = new Set(['Digit1', 'Numpad1']);
const ANSWER_2 = new Set(['Digit2', 'Numpad2']);

export function createInput(target, toLogical) {
  const held = { fore: false, aft: false, left: false, right: false, scan: false };
  let actions = 0;

  function releaseAll() {
    held.fore = false;
    held.aft = false;
    held.left = false;
    held.right = false;
    held.scan = false;
  }

  window.addEventListener('keydown', (event) => {
    if (THRUST_FORE.has(event.code)) held.fore = true;
    else if (THRUST_AFT.has(event.code)) held.aft = true;
    else if (TURN_LEFT.has(event.code)) held.left = true;
    else if (TURN_RIGHT.has(event.code)) held.right = true;
    else if (SCAN.has(event.code)) held.scan = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (ANSWER_1.has(event.code)) {
      if (!event.repeat) actions |= ACTION_ANSWER_1;
    } else if (ANSWER_2.has(event.code)) {
      if (!event.repeat) actions |= ACTION_ANSWER_2;
    } else return;
    event.preventDefault();
  });

  window.addEventListener('keyup', (event) => {
    if (THRUST_FORE.has(event.code)) held.fore = false;
    else if (THRUST_AFT.has(event.code)) held.aft = false;
    else if (TURN_LEFT.has(event.code)) held.left = false;
    else if (TURN_RIGHT.has(event.code)) held.right = false;
    else if (SCAN.has(event.code)) held.scan = false;
  });

  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', releaseAll);

  target.addEventListener('pointerdown', (event) => {
    actions |= ACTION_CONFIRM;
    const point = toLogical(event.clientX, event.clientY);
    pointer = point;
  });

  let pointer = null;

  return {
    /** The plate the controls read: throw = -1..1, turn = -1..1 (the ship's heading is turned). */
    axes() {
      const thrust = (held.fore ? 1 : 0) - (held.aft ? 1 : 0);
      const turn = (held.right ? 1 : 0) - (held.left ? 1 : 0);
      return { thrust, turn, scan: held.scan };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** Where the last pointer press landed, in logical 1280x720 coordinates, or null. */
    takePointer() {
      const point = pointer;
      pointer = null;
      return point;
    },
    release: releaseAll,
  };
}
