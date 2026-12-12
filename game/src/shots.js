// Screenshot staging (?shot=1..4). Each shot sets real state fields —
// player position, HP, footing, gear, foes, quest, storm — and then the
// ordinary render path draws it. Nothing here paints pixels directly, so
// every panel number in a shot is the number the rules would produce.

import { FOE_TYPES } from './config.js';
import { tileAt, refusalText } from './world.js';
import { applyStorm } from './state.js';
import { logEvent } from './combat.js';

function prep(state) {
  state.phase = 'play';
  state.refusal = null;
  state.message = null;
  state.returnPanel = false;
  state.shield = false;
  state.nextBonus = 0;
  state.log = [];
}

function markGearTaken(state, keys) {
  for (const key of keys) {
    state.gear[key] = true;
    for (let id = 1; id <= 9; id++) {
      for (const item of state.world.regions[id].items) {
        if (item.key === key) item.taken = true;
      }
    }
  }
}

function clearRect(state, regionId, x0, y0, x1, y1) {
  const region = state.world.regions[regionId];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const t = tileAt(region, x, y);
      if (t && ['rock', 'scree', 'ice', 'drift'].includes(t.terrain)) t.terrain = 'floor';
    }
  }
}

function setTile(state, regionId, x, y, terrain, elev) {
  const t = tileAt(state.world.regions[regionId], x, y);
  if (t) {
    t.terrain = terrain;
    if (elev !== undefined) t.elev = elev;
  }
}

function makeFoe(kind, region, x, y, id) {
  const spec = FOE_TYPES[kind];
  return {
    id, kind, glyph: spec.glyph, label: spec.label, region, x, y,
    hp: spec.hp, maxHp: spec.hp, dmg: spec.dmg, missNext: false, isBeast: false,
  };
}

// Shot 1: the judging shot. Region 5, wolf downhill, scree behind it and
// scree to the north-east, HP 14, footing 1 — all three options live, and
// the downhill strike spends the last footing.
function shot1(state) {
  prep(state);
  markGearTaken(state, ['crampons']);
  state.region = 5;
  state.visited = new Set([1, 4, 5]);
  state.turn = 42;
  state.player = { x: 10, y: 7, hp: 14, footing: 1 };
  clearRect(state, 5, 7, 4, 15, 10);
  for (let y = 4; y <= 10; y++) {
    for (let x = 7; x <= 15; x++) {
      const t = tileAt(state.world.regions[5], x, y);
      if (t) t.elev = y <= 5 ? 1 : y >= 9 ? -1 : 0;
    }
  }
  setTile(state, 5, 10, 7, 'floor', 2); // the knoll you stand on
  setTile(state, 5, 11, 7, 'floor', 0); // wolf below you
  setTile(state, 5, 12, 7, 'scree', 0); // scree behind the wolf
  setTile(state, 5, 11, 6, 'scree', 1); // sidestep ground, north-east
  setTile(state, 5, 9, 8, 'ice', -1);
  // Keep the rope findable, just not inside the staged clearing.
  for (const item of state.world.regions[5].items) {
    if (!item.taken && item.x >= 7 && item.x <= 15 && item.y >= 4 && item.y <= 10) {
      item.x = 4; item.y = 4;
      setTile(state, 5, 4, 4, 'floor');
    }
  }
  state.world.regions[5].foes = [makeFoe('wolf', 5, 11, 7, 'shot-wolf')];
  logEvent(state, 'You cross into region 5/9.');
  logEvent(state, state.world.clue);
  logEvent(state, 'Wolf below you, scree behind it — but footing is precious.');
}

// Shot 2: quest, true clue, gear and minimap, crampons held, icefall ahead.
function shot2(state) {
  prep(state);
  markGearTaken(state, ['crampons']);
  state.region = 2;
  state.visited = new Set([1, 2]);
  state.turn = 18;
  state.player.hp = 18;
  state.player.footing = 2;
  const pass = state.world.regions[2].passes.find((p) => p.to === 5);
  clearRect(state, 2, pass.x - 2, 1, pass.x + 2, 5);
  state.player.x = pass.x;
  state.player.y = 3;
  setTile(state, 2, pass.x - 1, 2, 'scree');
  setTile(state, 2, pass.x + 1, 4, 'ice');
  const r2 = state.world.regions[2];
  r2.foes = r2.foes.filter((f) => Math.abs(f.x - pass.x) + Math.abs(f.y - 3) > 4);
  logEvent(state, 'Picked up crampons (c) — icefall gates open.');
  logEvent(state, state.world.clue);
  logEvent(state, 'The icefall (I) guards the pass north to region 5.');
}

// Shot 3: gear-gate refusal at the chasm, naming the gear and where it is.
function shot3(state) {
  prep(state);
  markGearTaken(state, ['crampons']);
  state.region = 5;
  state.visited = new Set([1, 4, 5]);
  state.turn = 31;
  state.player.hp = 16;
  state.player.footing = 2;
  const bridgeY = state.world.bridge.y;
  state.player.x = 22;
  state.player.y = bridgeY;
  const r5 = state.world.regions[5];
  r5.foes = r5.foes.filter((f) => f.x < 18 && Math.abs(f.x - 22) + Math.abs(f.y - bridgeY) > 5);
  state.refusal = refusalText('chasm');
  logEvent(state, 'You cross the bridge (H) over the chasm.');
  logEvent(state, 'The pass east to region 6 is a chasm (X).');
  logEvent(state, state.refusal);
}

// Shot 4: changed return — storm applied through the real transition,
// frozen scree, collapsed bridge, RETURN panel, region 5.
function shot4(state) {
  prep(state);
  markGearTaken(state, ['crampons', 'rope', 'lantern']);
  state.world.quest.done = true;
  state.storm = true;
  applyStorm(state);
  state.returnPanel = true;
  state.region = 5;
  state.visited = new Set([1, 2, 4, 5, 6, 8, 9]);
  state.turn = 64;
  const bridgeY = state.world.bridge.y;
  state.player = { x: 17, y: bridgeY, hp: 15, footing: 2 };
  clearRect(state, 5, 14, Math.max(1, bridgeY - 3), 19, Math.min(13, bridgeY + 3));
  // Frozen scree, plain to see around the player.
  setTile(state, 5, 15, Math.max(1, bridgeY - 2), 'ice');
  setTile(state, 5, 16, Math.min(13, bridgeY + 2), 'ice');
  setTile(state, 5, 18, Math.max(1, bridgeY - 1), 'ice');
  setTile(state, 5, 15, Math.min(13, bridgeY + 1), 'ice');
  const r5 = state.world.regions[5];
  r5.foes = r5.foes.filter((f) => Math.abs(f.x - 17) + Math.abs(f.y - bridgeY) > 2);
  logEvent(state, 'Quest complete — HP +4, footing +1.');
  logEvent(state, 'THE STORM HITS. Return to the region-1 exit (>).');
  for (const change of state.stormChanges) logEvent(state, change);
}

export function applyShot(state, shot) {
  if (shot === 1) shot1(state);
  else if (shot === 2) shot2(state);
  else if (shot === 3) shot3(state);
  else if (shot === 4) shot4(state);
  return state;
}
