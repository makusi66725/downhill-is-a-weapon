// Run state and the turn loop: movement, pickups, gate refusals, the storm
// that changes the pass on the walk home, win and death. Pure logic (no
// DOM) so Node tests can drive whole runs headlessly.

import { PLAYER_MAX_HP, PLAYER_START_FOOTING, MAX_FOOTING, GEAR, GATES, FOE_TYPES } from './config.js';
import { generateWorld, tileAt, refusalText } from './world.js';
import { adjacentFoe, computeOptions, resolveOption, bumpAttack, foesAct, foeAt, logEvent } from './combat.js';

export function createState(seed) {
  const world = generateWorld(seed);
  const state = {
    seed,
    world,
    region: world.start.region,
    player: { x: world.start.x, y: world.start.y, hp: PLAYER_MAX_HP, footing: PLAYER_START_FOOTING },
    gear: { crampons: false, rope: false, lantern: false },
    turn: 0,
    phase: 'play', // 'play' | 'won' | 'dead'
    storm: false,
    returnPanel: false,
    stormChanges: [],
    shield: false,
    nextBonus: 0,
    refusal: null,
    message: null,
    lastCause: null,
    visited: new Set([1]),
    log: [],
  };
  logEvent(state, `Quest: ${world.quest.label}.`);
  logEvent(state, world.clue);
  logEvent(state, 'Arrows/WASD move. Bump a foe for 3 dmg, or use options 1/2/3 when adjacent.');
  return state;
}

export function stateSummary(state) {
  return {
    seed: state.seed,
    phase: state.phase,
    region: state.region,
    hp: state.player.hp,
    footing: state.player.footing,
    turn: state.turn,
    questType: state.world.quest.type,
    questRegion: state.world.quest.region,
    questDone: state.world.quest.done,
    storm: state.storm,
    gear: { ...state.gear },
    cause: state.lastCause,
  };
}

export function currentEncounter(state) {
  if (state.phase !== 'play') return null;
  const foe = adjacentFoe(state);
  if (!foe) return null;
  return { foe, options: computeOptions(state, foe) };
}

function checkDeath(state) {
  if (state.phase === 'play' && state.player.hp <= 0) {
    state.player.hp = 0;
    state.phase = 'dead';
    logEvent(state, `You fall in region ${state.region}/9 — ${state.lastCause || 'the mountain'}. Press R for a new seed.`);
    return true;
  }
  return false;
}

// The storm: at least two map changes, all telegraphed on the way up.
export function applyStorm(state) {
  const changes = [];
  let frozen = 0;
  for (let id = 1; id <= 9; id++) {
    for (const line of state.world.regions[id].tiles) {
      for (const t of line) {
        if (t.terrain === 'scree') { t.terrain = 'ice'; frozen++; }
      }
    }
  }
  changes.push(`Scree freezes to ice (${frozen} tiles; crampons negate the slip).`);

  const bridge = state.world.bridge;
  const bt = state.world.regions[bridge.region].tiles[bridge.y][bridge.x];
  bt.terrain = 'gate';
  bt.gate = 'chasm';
  bt.passTo = null;
  changes.push('The region-5 bridge collapses to chasm — rope crosses, or take the 5→8 route.');

  // Snowdrift chokes a region-2 shortcut, never a carved corridor.
  const r2 = state.world.regions[2];
  const driftSpots = [];
  for (let y = 1; y < 14 && driftSpots.length < 3; y++) {
    for (let x = 13; x < 23 && driftSpots.length < 3; x++) {
      const t = r2.tiles[y][x];
      if (t.terrain !== 'floor' || t.protected) continue;
      if (r2.foes.some((f) => f.x === x && f.y === y)) continue;
      if (r2.items.some((i) => !i.taken && i.x === x && i.y === y)) continue;
      driftSpots.push({ x, y });
    }
  }
  for (const s of driftSpots) r2.tiles[s.y][s.x].terrain = 'drift';
  if (driftSpots.length) changes.push('Snowdrift blocks the region-2 shortcut.');

  // A wolf takes up residence in region 5 for the walk home.
  const r5 = state.world.regions[5];
  outer: for (let r = 0; r < 8; r++) {
    for (let y = 7 - r; y <= 7 + r; y++) {
      for (let x = 12 - r; x <= 12 + r; x++) {
        const t = tileAt(r5, x, y);
        if (!t || t.terrain !== 'floor') continue;
        if (foeAt(state, 5, x, y)) continue;
        if (state.region === 5 && state.player.x === x && state.player.y === y) continue;
        const spec = FOE_TYPES.wolf;
        r5.foes.push({
          id: 'storm-wolf', kind: 'wolf', glyph: spec.glyph, label: spec.label,
          region: 5, x, y, hp: spec.hp, maxHp: spec.hp, dmg: spec.dmg,
          missNext: false, isBeast: false,
        });
        break outer;
      }
    }
  }
  changes.push('A wolf prowls region 5 again.');
  state.stormChanges = changes;
  return changes;
}

export function completeQuest(state, how) {
  const quest = state.world.quest;
  if (quest.done) return false;
  quest.done = true;
  state.storm = true;
  state.returnPanel = true;
  state.player.hp = Math.min(PLAYER_MAX_HP, state.player.hp + 4);
  state.player.footing = Math.min(MAX_FOOTING, state.player.footing + 1);
  logEvent(state, `${how} Quest complete — HP +4, footing +1.`);
  const changes = applyStorm(state);
  logEvent(state, 'THE STORM HITS. Return to the region-1 exit (>).');
  for (const c of changes) logEvent(state, c);
  return true;
}

function finishTurn(state, beastSlain) {
  state.turn++;
  state.returnPanel = state.returnPanel && beastSlain ? true : state.returnPanel;
  if (beastSlain) completeQuest(state, 'The beast is driven out.');
  if (checkDeath(state)) return;
  foesAct(state);
  checkDeath(state);
}

const DIR_NAME = { '1,0': 'east', '-1,0': 'west', '0,-1': 'north', '0,1': 'south' };

export function tryMove(state, dx, dy) {
  if (state.phase !== 'play') return false;
  state.refusal = null;
  state.message = null;
  const p = state.player;
  const region = state.world.regions[state.region];
  const here = tileAt(region, p.x, p.y);
  const nx = p.x + dx;
  const ny = p.y + dy;

  // Stepping off a pass edge crosses into the neighbouring region.
  if (nx < 0 || ny < 0 || nx >= 24 || ny >= 15) {
    if (here && here.passTo && here.passDir === DIR_NAME[`${dx},${dy}`]) {
      const dest = state.world.regions[here.passTo];
      const match = dest.passes.find((pass) => pass.to === state.region);
      state.region = here.passTo;
      p.x = match.x;
      p.y = match.y;
      state.visited.add(state.region);
      state.returnPanel = false;
      logEvent(state, `You cross into region ${state.region}/9.`);
      finishTurn(state, false);
      return true;
    }
    state.message = 'Rock blocks the way.';
    return false;
  }

  const foe = foeAt(state, state.region, nx, ny);
  if (foe) {
    state.returnPanel = false;
    const { foeDied } = bumpAttack(state, foe);
    finishTurn(state, foeDied && foe.isBeast);
    return true;
  }

  const tile = tileAt(region, nx, ny);
  if (tile.terrain === 'rock' || tile.terrain === 'drift') {
    state.message = tile.terrain === 'drift' ? 'Snowdrift blocks the way.' : 'Rock blocks the way.';
    return false;
  }
  if (tile.terrain === 'gate' && !state.gear[GATES[tile.gate].gear]) {
    state.refusal = refusalText(tile.gate);
    logEvent(state, state.refusal);
    return false;
  }

  p.x = nx;
  p.y = ny;
  state.returnPanel = false;

  const item = region.items.find((i) => !i.taken && i.x === nx && i.y === ny);
  if (item) {
    item.taken = true;
    state.gear[item.key] = true;
    logEvent(state, `Picked up ${GEAR[item.key].label.toLowerCase()} (${item.glyph}) — ${GEAR[item.key].gate} gates open.`);
  }

  const quest = state.world.quest;
  let questJustDone = false;
  if (!quest.done && quest.region === state.region && quest.x === nx && quest.y === ny
      && quest.type !== 'beast') {
    questJustDone = true;
  }

  if (tile.terrain === 'exit') {
    if (quest.done) {
      state.turn++;
      state.phase = 'won';
      logEvent(state, `You descend safely. Quest done in ${state.turn} turns, HP ${p.hp}, seed ${state.seed}. Press R for a new seed.`);
      return true;
    }
    state.message = 'The way down (>) — but the quest is unfinished.';
    logEvent(state, state.message);
  }

  state.turn++;
  if (questJustDone) {
    completeQuest(state, quest.type === 'relic' ? 'You take the sun relic.' : 'You break the curse at the shrine.');
  }
  if (checkDeath(state)) return true;
  foesAct(state);
  checkDeath(state);
  return true;
}

export function chooseOption(state, num) {
  if (state.phase !== 'play') return false;
  const encounter = currentEncounter(state);
  if (!encounter) return false;
  const option = encounter.options.find((o) => o.num === num);
  if (!option) return false;
  if (!option.available) {
    state.message = option.text;
    logEvent(state, option.text);
    return false;
  }
  state.refusal = null;
  state.message = null;
  state.returnPanel = false;
  const { foeDied } = resolveOption(state, encounter.foe, option);
  finishTurn(state, foeDied && encounter.foe.isBeast);
  return true;
}
