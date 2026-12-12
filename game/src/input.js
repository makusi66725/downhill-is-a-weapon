// Keyboard and mouse input. Arrows/WASD move one tile, 1/2/3 choose an
// encounter option, R restarts with a new seed, and option buttons are
// clickable. All rules live in state.js; this only translates events.

import { tryMove, chooseOption } from './state.js';

const MOVES = {
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
};

export function attachInput({ getState, onChange, onRestart, panel }) {
  window.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const state = getState();
    if (event.code === 'KeyR') {
      event.preventDefault();
      onRestart();
      return;
    }
    if (['Digit1', 'Digit2', 'Digit3'].includes(event.code)) {
      event.preventDefault();
      chooseOption(state, Number(event.code.slice(-1)));
      onChange();
      return;
    }
    const move = MOVES[event.code];
    if (move) {
      event.preventDefault();
      tryMove(state, move[0], move[1]);
      onChange();
    }
  });

  panel.addEventListener('click', (event) => {
    const button = event.target.closest('[data-option]');
    if (!button || button.disabled) return;
    chooseOption(getState(), Number(button.dataset.option));
    onChange();
  });
}
