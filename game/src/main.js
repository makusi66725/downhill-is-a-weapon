// Boot: seed from ?seed= (or a fresh random one), optional ?shot=1..4
// staging, first render, then input drives the turn loop.

import { parseSeed, parseShot, randomSeed } from './random.js';
import { createState } from './state.js';
import { applyShot } from './shots.js';
import { renderGame } from './render.js';
import { attachInput } from './input.js';

const els = {
  map: document.getElementById('map'),
  panel: document.getElementById('panel'),
  overlay: document.getElementById('overlay'),
};

let state = createState(parseSeed(window.location.search) ?? randomSeed());
const shot = parseShot(window.location.search);
if (shot) applyShot(state, shot);

function draw() {
  renderGame(state, els);
  window.__gameState = state; // handy for headless checks; not used by play
}

attachInput({
  getState: () => state,
  onChange: draw,
  panel: els.panel,
  onRestart: () => {
    state = createState(randomSeed());
    const url = new URL(window.location.href);
    url.searchParams.set('seed', String(state.seed));
    url.searchParams.delete('shot');
    window.history.replaceState(null, '', url);
    draw();
  },
});

draw();
