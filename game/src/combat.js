// Combat: the three encounter options are computed once here, as plain
// objects carrying their exact numbers and their display text together.
// render.js prints option.text; state.js resolves the same object. That
// single source is what keeps the promise on screen equal to the outcome.
//
// Pure logic, no DOM. Mutates the run state it is handed, nothing else.

import { MAX_FOOTING } from './config.js';
import { tileAt } from './world.js';

const DIRS8 = [
  [0, -1, 'N'], [1, -1, 'NE'], [1, 0, 'E'], [1, 1, 'SE'],
  [0, 1, 'S'], [-1, 1, 'SW'], [-1, 0, 'W'], [-1, -1, 'NW'],
];

export function logEvent(state, text) {
  state.log.push(text);
  if (state.log.length > 40) state.log.splice(0, state.log.length - 40);
}

export function foeAt(state, regionId, x, y) {
  return state.world.regions[regionId].foes.find((f) => f.x === x && f.y === y) || null;
}

export function adjacentFoe(state) {
  const p = state.player;
  const foes = state.world.regions[state.region].foes;
  return foes.find((f) => Math.abs(f.x - p.x) + Math.abs(f.y - p.y) === 1) || null;
}

function specialTile(state, regionId, x, y) {
  const region = state.world.regions[regionId];
  if (region.items.some((i) => !i.taken && i.x === x && i.y === y)) return true;
  const q = state.world.quest;
  return q.region === regionId && q.x === x && q.y === y && !q.done;
}

export function hurtPlayer(state, amount, cause) {
  if (amount <= 0) return;
  state.player.hp -= amount;
  state.lastCause = cause;
}

export function damageFoe(state, foe, amount, source) {
  foe.hp -= amount;
  if (foe.hp > 0) return false;
  const region = state.world.regions[foe.region];
  region.foes = region.foes.filter((f) => f !== foe);
  logEvent(state, `${source}: ${foe.label} slain (${amount} dmg).`);
  return true;
}

function sidestepTarget(state, foe) {
  const p = state.player;
  const region = state.world.regions[state.region];
  const candidates = [];
  for (const [dx, dy, name] of DIRS8) {
    const x = p.x + dx;
    const y = p.y + dy;
    const t = tileAt(region, x, y);
    if (!t) continue;
    if (!['floor', 'scree', 'ice'].includes(t.terrain)) continue;
    if (foeAt(state, state.region, x, y)) continue;
    if (specialTile(state, state.region, x, y)) continue;
    // Prefer scree, then safe ice, then slippery ice, then plain floor.
    let rank = 3;
    if (t.terrain === 'scree') rank = 0;
    else if (t.terrain === 'ice') rank = state.gear.crampons ? 1 : 2;
    candidates.push({ x, y, name, terrain: t.terrain, rank });
  }
  candidates.sort((a, b) => a.rank - b.rank);
  return candidates[0] || null;
}

export function computeOptions(state, foe) {
  const p = state.player;
  const region = state.world.regions[state.region];
  const pTile = tileAt(region, p.x, p.y);
  const fTile = tileAt(region, foe.x, foe.y);
  const bonus = state.nextBonus || 0;
  const bonusText = bonus ? ` +${bonus} sidestep` : '';

  // 1. Downhill strike.
  const kx = foe.x + Math.sign(foe.x - p.x);
  const ky = foe.y + Math.sign(foe.y - p.y);
  const landing = tileAt(region, kx, ky);
  const landingOpen = landing
    && ['floor', 'scree', 'ice'].includes(landing.terrain)
    && !foeAt(state, state.region, kx, ky)
    && !specialTile(state, state.region, kx, ky);
  const hazardBonus = landingOpen && (landing.terrain === 'scree' || landing.terrain === 'ice') ? 2 : 0;
  const crushBonus = landingOpen ? 0 : 2;
  const downhillDamage = 5 + hazardBonus + crushBonus + bonus;
  let downhill;
  if (pTile.elev <= fTile.elev) {
    downhill = {
      id: 'downhill', num: 1, name: 'Downhill strike', available: false,
      reason: 'need higher ground', damage: 0, footingDelta: 0,
      text: `Downhill strike — unavailable: need higher ground`,
    };
  } else if (p.footing < 1) {
    downhill = {
      id: 'downhill', num: 1, name: 'Downhill strike', available: false,
      reason: 'footing 0 — Brace to recover', damage: 0, footingDelta: 0,
      text: `Downhill strike — unavailable: footing 0, Brace to recover`,
    };
  } else {
    const parts = ['5'];
    if (hazardBonus) parts.push(`+2 ${landing.terrain}`);
    if (crushBonus) parts.push('+2 crush');
    if (bonus) parts.push(bonusText.trim());
    const detail = parts.length > 1 ? ` (${parts.join(' ')})` : '';
    const knock = landingOpen ? 'knockback' : 'knockback blocked';
    downhill = {
      id: 'downhill', num: 1, name: 'Downhill strike', available: true,
      damage: downhillDamage, footingDelta: -1, bonus,
      knockback: landingOpen ? { x: kx, y: ky } : null,
      hazardBonus, crushBonus,
      text: `Downhill strike — ${downhillDamage} dmg${detail}, ${knock}, −1 footing`,
    };
  }

  // 2. Brace uphill: always available, the footing-0 recovery.
  const braceFooting = Math.min(1, MAX_FOOTING - p.footing);
  const halved = Math.max(1, Math.floor(foe.dmg / 2));
  const braceDamage = 2 + bonus;
  const brace = {
    id: 'brace', num: 2, name: 'Brace uphill', available: true,
    damage: braceDamage, footingDelta: braceFooting, bonus, halved,
    text: `Brace uphill — ${braceDamage} dmg${bonus ? ` (2${bonusText})` : ''}, `
      + `${braceFooting ? '+1 footing' : 'footing full (3)'}, ${foe.label} hit ${foe.dmg}→${halved}`,
  };

  // 3. Sidestep onto scree/ice, or a plain free tile if there is none.
  const target = sidestepTarget(state, foe);
  let sidestep;
  if (!target) {
    sidestep = {
      id: 'sidestep', num: 3, name: 'Sidestep', available: false,
      reason: 'nowhere to step', damage: 0, footingDelta: 0,
      text: 'Sidestep — unavailable: nowhere to step',
    };
  } else {
    const onHazard = target.terrain === 'scree' || target.terrain === 'ice';
    const slip = target.terrain === 'ice' && !state.gear.crampons ? 1 : 0;
    const gain = onHazard ? 2 : 0;
    const where = onHazard ? ` ${target.name} onto ${target.terrain}` : ` ${target.name}`;
    const slipText = slip ? ', −1 HP slip (no crampons)' : '';
    // A plain sidestep keeps an existing sidestep bonus; say so, or the
    // retained +2 is a silent term the option text never promised.
    const gainText = gain ? ', +2 next attack'
      : bonus ? ` (no scree/ice adjacent; keeps +${bonus} next attack)`
        : ' (no scree/ice adjacent)';
    sidestep = {
      id: 'sidestep', num: 3, name: 'Sidestep', available: true,
      damage: 0, footingDelta: 0, target, slip, bonusGain: gain,
      text: `Sidestep${where} — 0 dmg${slipText}, ${foe.label} misses next${gainText}`,
    };
  }

  return [downhill, brace, sidestep];
}

// Resolve one computed option. Returns { foeDied } — turn advance and the
// foes' reply are state.js's job, so tests can check the option in isolation.
export function resolveOption(state, foe, option) {
  const p = state.player;
  if (!option.available) return { foeDied: false, refused: true };
  if (option.id === 'downhill') {
    p.footing += option.footingDelta;
    state.nextBonus = 0;
    const died = damageFoe(state, foe, option.damage, 'Downhill strike');
    if (!died && option.knockback) {
      foe.x = option.knockback.x;
      foe.y = option.knockback.y;
      logEvent(state, `Downhill strike: ${option.damage} dmg, ${foe.label} knocked back, footing ${p.footing}.`);
    } else if (!died) {
      logEvent(state, `Downhill strike: ${option.damage} dmg (crush), footing ${p.footing}.`);
    }
    return { foeDied: died };
  }
  if (option.id === 'brace') {
    p.footing += option.footingDelta;
    state.nextBonus = 0;
    state.shield = true;
    const died = damageFoe(state, foe, option.damage, 'Brace uphill');
    if (!died) logEvent(state, `Brace uphill: ${option.damage} dmg, footing ${p.footing}, next hit halved.`);
    return { foeDied: died };
  }
  // Sidestep.
  p.x = option.target.x;
  p.y = option.target.y;
  foe.missNext = true;
  state.nextBonus = Math.max(state.nextBonus || 0, option.bonusGain);
  if (option.slip) hurtPlayer(state, option.slip, 'slipping on ice');
  logEvent(state, `Sidestep ${option.target.name} onto ${option.target.terrain}: ${foe.label} will miss${option.slip ? ', slipped −1 HP' : ''}.`);
  return { foeDied: false };
}

// Bump attack: walking into a foe. 3 dmg, no footing change — faster than
// Brace, but no sustain. The sidestep bonus applies, as the panel hints.
export function bumpAttack(state, foe) {
  const bonus = state.nextBonus || 0;
  const damage = 3 + bonus;
  state.nextBonus = 0;
  const died = damageFoe(state, foe, damage, 'Bump attack');
  if (!died) logEvent(state, `Bump attack: ${damage} dmg to ${foe.label} (${foe.hp} HP left).`);
  return { foeDied: died, damage };
}

// Every living foe in the player's region acts: attack if adjacent, else
// one greedy step closer, never onto gate/hazard/gear/quest tiles.
export function foesAct(state) {
  const p = state.player;
  const region = state.world.regions[state.region];
  for (const foe of [...region.foes]) {
    if (p.hp <= 0) break;
    const dist = Math.abs(foe.x - p.x) + Math.abs(foe.y - p.y);
    if (dist === 1) {
      if (foe.missNext) {
        foe.missNext = false;
        logEvent(state, `${foe.label} lunges and misses.`);
        continue;
      }
      let dmg = foe.dmg;
      if (state.shield) {
        // Brace is a stance for this whole foe phase, not a one-hit token:
        // with two adjacent foes the panel's "hit 4→2" must hold for the
        // named foe even if another foe acts first. Cleared below.
        dmg = Math.max(1, Math.floor(dmg / 2));
        logEvent(state, `${foe.label} hits for ${dmg} (braced, halved from ${foe.dmg}).`);
      } else {
        logEvent(state, `${foe.label} hits for ${dmg}.`);
      }
      hurtPlayer(state, dmg, foe.label);
      continue;
    }
    let best = null;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = foe.x + dx;
      const y = foe.y + dy;
      const t = tileAt(region, x, y);
      // Never onto a pass tile: a foe camped on the far landing would share
      // the tile with a crossing player (no encounter, no attack, overlap).
      if (!t || !['floor', 'bridge'].includes(t.terrain)) continue;
      if (x === p.x && y === p.y) continue;
      if (foeAt(state, state.region, x, y)) continue;
      if (specialTile(state, state.region, x, y)) continue;
      const d = Math.abs(x - p.x) + Math.abs(y - p.y);
      if (d < dist && (!best || d < best.d)) best = { x, y, d };
    }
    if (best) { foe.x = best.x; foe.y = best.y; }
  }
  // The brace stance ends with this foe phase, hit or miss or lethal brace,
  // so it can never silently halve some later foe's first hit.
  state.shield = false;
}
