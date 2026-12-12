// World generation: nine regions, passes, gear gates, one quest, one true
// clue. Pure logic only (no DOM) so Node tests can generate thirty worlds
// and prove connectivity, gear-before-gate and clue truth directly.
//
// Layout (north up):        Tiers (gear to enter):
//   7 8 9                     crampons  rope  lantern
//   4 5 6                     crampons  cramp. rope
//   1 2 3                     open      open   open
// An edge's gate comes from the higher tier of its two regions, so every
// route upward crosses the same check and no side path bypasses a gate.

import {
  REGION_W, REGION_H, REGION_TIER, TIER_GATE, GEAR, GATES, FOE_TYPES,
  QUEST_TYPES, foeKindForRegion, regionCol, regionRow, regionId,
} from './config.js';
import { makeRng } from './random.js';

const clampElev = (v) => Math.max(-2, Math.min(2, v));
export const key3 = (r, x, y) => `${r}:${x}:${y}`;

export function gateForEdge(a, b) {
  const tier = Math.max(REGION_TIER[a], REGION_TIER[b]);
  return tier === 0 ? null : TIER_GATE[tier];
}

export function refusalText(gate) {
  const g = GATES[gate];
  const gear = GEAR[g.gear];
  return `${g.label}. No ${gear.label.toLowerCase()} — ${gear.where}.`;
}

export function directionWord(fromRegion, toRegion) {
  const dx = regionCol(toRegion) - regionCol(fromRegion);
  const dy = regionRow(toRegion) - regionRow(fromRegion);
  const ns = dy > 0 ? 'north' : dy < 0 ? 'south' : '';
  const ew = dx > 0 ? 'east' : dx < 0 ? 'west' : '';
  return ns && ew ? `${ns}-${ew}` : ns || ew || 'here';
}

// The twelve shared edges, in a fixed order so RNG draws never shuffle.
function edgeList() {
  const edges = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 2; col++) {
      edges.push({ a: regionId(col, row), b: regionId(col + 1, row), axis: 'h' });
    }
  }
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      edges.push({ a: regionId(col, row), b: regionId(col, row + 1), axis: 'v' });
    }
  }
  return edges;
}

function blankTile(terrain, elev) {
  return { terrain, elev, gate: null, passTo: null, passDir: null, protected: false };
}

export function tileAt(region, x, y) {
  if (x < 0 || y < 0 || x >= REGION_W || y >= REGION_H) return null;
  return region.tiles[y][x];
}

function carveTile(region, x, y) {
  const t = tileAt(region, x, y);
  if (!t) return;
  // The region-5 chasm strip is only crossable at the bridge row; a carved
  // corridor must never punch a second hole through it.
  if (region.id === 5 && x === region.bridgeX && y !== region.bridgeY) return;
  if (t.terrain === 'rock' || t.terrain === 'scree' || t.terrain === 'ice') {
    t.terrain = 'floor';
  }
  t.protected = true;
}

// L-corridor between two interior points. In region 5 a corridor that has
// to cross the chasm strip is routed over the bridge instead.
function carveCorridor(region, from, to) {
  if (region.id === 5 && (from.x - region.bridgeX) * (to.x - region.bridgeX) < 0) {
    carveCorridor(region, from, { x: region.bridgeX + 2, y: region.bridgeY });
    carveCorridor(region, { x: region.bridgeX - 2, y: region.bridgeY }, to);
    carveTile(region, region.bridgeX - 1, region.bridgeY);
    carveTile(region, region.bridgeX + 1, region.bridgeY);
    return;
  }
  let { x, y } = from;
  carveTile(region, x, y);
  while (x !== to.x) { x += Math.sign(to.x - x); carveTile(region, x, y); }
  while (y !== to.y) { y += Math.sign(to.y - y); carveTile(region, x, y); }
}

const WALKABLE = new Set(['floor', 'scree', 'ice', 'pass', 'bridge', 'exit']);
export function tileWalkable(tile, gear) {
  if (!tile) return false;
  if (tile.terrain === 'gate') return Boolean(gear && gear[GATES[tile.gate].gear]);
  return WALKABLE.has(tile.terrain);
}

// Global BFS over all nine regions. Stepping off a pass tile's edge lands
// on the neighbour's matching pass tile, exactly as movement does.
export function findReachable(world, gear, from) {
  const seen = new Set([key3(from.region, from.x, from.y)]);
  const queue = [{ ...from }];
  while (queue.length) {
    const cur = queue.shift();
    const region = world.regions[cur.region];
    const here = tileAt(region, cur.x, cur.y);
    const push = (r, x, y) => {
      const k = key3(r, x, y);
      if (!seen.has(k)) { seen.add(k); queue.push({ region: r, x, y }); }
    };
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= REGION_W || ny >= REGION_H) {
        // Off the edge: only from a pass tile, to the matching pass tile.
        if (here && here.passTo) {
          const dest = world.regions[here.passTo];
          const match = dest.passes.find((p) => p.to === cur.region);
          if (match) push(here.passTo, match.x, match.y);
        }
        continue;
      }
      if (tileWalkable(tileAt(region, nx, ny), gear)) push(cur.region, nx, ny);
    }
  }
  return seen;
}

function regionReachable(region) {
  // Flood fill inside one region from its centre, ignoring gates on the
  // border (placement only needs interior reachability).
  const seen = new Set();
  const queue = [{ x: 12, y: 7 }];
  seen.add('12:7');
  while (queue.length) {
    const cur = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      const t = tileAt(region, nx, ny);
      if (!t || seen.has(`${nx}:${ny}`)) continue;
      if (!WALKABLE.has(t.terrain) && t.terrain !== 'gate') continue;
      if (t.terrain === 'gate' && !t.passTo) continue; // chasm strip: not placement ground
      seen.add(`${nx}:${ny}`);
      queue.push({ x: nx, y: ny });
    }
  }
  return seen;
}

export function generateWorld(seed) {
  const rng = makeRng(seed);
  const questType = rng.pick(Object.keys(QUEST_TYPES));
  const objectiveRegion = rng.pick([8, 9]);
  const cramponRegion = rng.pick([2, 4]);

  // Pass offsets first, in fixed edge order.
  const edges = edgeList().map((e) => ({
    ...e,
    offset: e.axis === 'h' ? rng.int(3, 11) : rng.int(4, 19),
    gate: gateForEdge(e.a, e.b),
  }));
  const bridgeEdge = edges.find((e) => e.a === 5 && e.b === 6);

  const regions = {};
  for (let id = 1; id <= 9; id++) {
    const row = regionRow(id);
    const base = row - 1; // south low, north high
    const tiles = [];
    for (let y = 0; y < REGION_H; y++) {
      const line = [];
      for (let x = 0; x < REGION_W; x++) {
        const local = y <= 4 ? 1 : y >= 10 ? -1 : 0;
        let elev = clampElev(base + local);
        if (rng.chance(0.1)) elev = clampElev(elev + (rng.chance(0.5) ? 1 : -1));
        let terrain = 'floor';
        const border = x === 0 || y === 0 || x === REGION_W - 1 || y === REGION_H - 1;
        if (border) terrain = 'rock';
        else {
          const roll = rng.next();
          const rockP = 0.09 + REGION_TIER[id] * 0.015;
          const iceP = 0.025 + REGION_TIER[id] * 0.02;
          if (roll < rockP) terrain = 'rock';
          else if (roll < rockP + 0.07) terrain = 'scree';
          else if (roll < rockP + 0.07 + iceP) terrain = 'ice';
        }
        line.push(blankTile(terrain, elev));
      }
      tiles.push(line);
    }
    regions[id] = {
      id, tiles, foes: [], items: [], passes: [],
      bridgeX: 20, bridgeY: id === 5 ? bridgeEdge.offset : -1,
    };
  }

  // Stamp passes onto shared edges (both sides, same offset).
  for (const e of edges) {
    const stamp = (regionIdValue, x, y, to, dir) => {
      const region = regions[regionIdValue];
      const t = region.tiles[y][x];
      t.terrain = e.gate ? 'gate' : 'pass';
      t.gate = e.gate;
      t.passTo = to;
      t.passDir = dir;
      t.protected = true;
      region.passes.push({ x, y, to, dir, gate: e.gate });
    };
    if (e.axis === 'h') {
      stamp(e.a, REGION_W - 1, e.offset, e.b, 'east');
      stamp(e.b, 0, e.offset, e.a, 'west');
    } else {
      // a is south of b: a's north edge is y=0, b's south edge is the bottom.
      stamp(e.a, e.offset, 0, e.b, 'north');
      stamp(e.b, e.offset, REGION_H - 1, e.a, 'south');
    }
  }

  // Region 5 chasm strip + bridge, telegraphed long before the storm.
  const r5 = regions[5];
  for (let y = 1; y < REGION_H - 1; y++) {
    const t = r5.tiles[y][r5.bridgeX];
    t.terrain = 'gate';
    t.gate = 'chasm';
    t.protected = true;
  }
  const bridgeTile = r5.tiles[r5.bridgeY][r5.bridgeX];
  bridgeTile.terrain = 'bridge';
  bridgeTile.gate = null;
  // A ledge down the east side so north/south landings east of the strip
  // can always walk to the bridge.
  for (let y = 1; y < REGION_H - 1; y++) carveTile(r5, REGION_W - 2, y);

  // Start and exit in region 1, cleared and carved to the centre.
  const start = { region: 1, x: 3, y: 11 };
  const exit = { region: 1, x: 2, y: 12 };
  for (let y = 10; y <= 13; y++) {
    for (let x = 1; x <= 5; x++) carveTile(regions[1], x, y);
  }
  regions[1].tiles[exit.y][exit.x].terrain = 'exit';

  // Carve every pass entry to its region centre: connectivity by design.
  for (let id = 1; id <= 9; id++) {
    const region = regions[id];
    carveTile(region, 12, 7);
    for (const p of region.passes) {
      const entry = {
        x: p.x === 0 ? 1 : p.x === REGION_W - 1 ? REGION_W - 2 : p.x,
        y: p.y === 0 ? 1 : p.y === REGION_H - 1 ? REGION_H - 2 : p.y,
      };
      carveCorridor(region, entry, { x: 12, y: 7 });
    }
  }
  carveCorridor(regions[1], { x: start.x, y: start.y }, { x: 12, y: 7 });
  carveCorridor(regions[1], { x: exit.x, y: exit.y }, { x: 12, y: 7 });
  regions[1].tiles[exit.y][exit.x].terrain = 'exit';

  const taken = new Set([key3(1, start.x, start.y), key3(1, exit.x, exit.y)]);
  const farFromPasses = (region, x, y, dist) =>
    region.passes.every((p) => Math.abs(p.x - x) + Math.abs(p.y - y) >= dist);

  function placeSpot(regionIdValue, opts = {}) {
    const region = regions[regionIdValue];
    const reach = regionReachable(region);
    for (let attempt = 0; attempt < 300; attempt++) {
      const x = rng.int(2, opts.maxX ?? REGION_W - 3);
      const y = rng.int(2, REGION_H - 3);
      const t = region.tiles[y][x];
      if (!reach.has(`${x}:${y}`)) continue;
      if (taken.has(key3(regionIdValue, x, y))) continue;
      if (!farFromPasses(region, x, y, opts.passDist ?? 4)) continue;
      if (opts.minCentreDist && Math.abs(x - 12) + Math.abs(y - 7) < opts.minCentreDist) continue;
      t.terrain = 'floor';
      t.protected = true;
      taken.add(key3(regionIdValue, x, y));
      carveCorridor(region, { x, y }, { x: 12, y: 7 });
      return { region: regionIdValue, x, y };
    }
    // Deterministic fallback near the centre; carved corridors make it safe.
    const spot = { region: regionIdValue, x: 10, y: 6 };
    region.tiles[spot.y][spot.x].terrain = 'floor';
    taken.add(key3(regionIdValue, spot.x, spot.y));
    carveCorridor(region, spot, { x: 12, y: 7 });
    return spot;
  }

  // Gear precedes its gate, by construction.
  const gearPlacement = {
    crampons: placeSpot(cramponRegion),
    rope: placeSpot(5, { maxX: 18 }),
    lantern: placeSpot(6),
  };
  for (const [key, spot] of Object.entries(gearPlacement)) {
    regions[spot.region].items.push({
      key, glyph: GEAR[key].glyph, label: GEAR[key].label,
      x: spot.x, y: spot.y, taken: false,
    });
  }

  const questSpot = placeSpot(objectiveRegion, { minCentreDist: 3 });
  const quest = {
    type: questType,
    label: QUEST_TYPES[questType].label,
    region: objectiveRegion,
    x: questSpot.x,
    y: questSpot.y,
    done: false,
  };
  const dir = directionWord(1, objectiveRegion);
  const clue = `Clue: ${QUEST_TYPES[questType].noun} ${QUEST_TYPES[questType].verb} ${dir}, region ${objectiveRegion}/9.`;

  // Foes: max 3 per region, never near a pass landing, gear or quest.
  let foeSeq = 0;
  const addFoe = (regionIdValue, kind, x, y, isBeast = false) => {
    const spec = FOE_TYPES[kind];
    const foe = {
      id: `f${++foeSeq}`, kind, glyph: spec.glyph, label: spec.label,
      region: regionIdValue, x, y, hp: spec.hp, maxHp: spec.hp,
      dmg: spec.dmg, missNext: false, isBeast,
    };
    regions[regionIdValue].foes.push(foe);
    return foe;
  };

  for (let id = 1; id <= 9; id++) {
    const region = regions[id];
    const reach = regionReachable(region);
    let count = id === 1 ? 1 : rng.int(1, 3);
    if (questType === 'beast' && id === objectiveRegion) count = Math.max(0, count - 1);
    for (let n = 0; n < count; n++) {
      for (let attempt = 0; attempt < 200; attempt++) {
        const x = rng.int(2, REGION_W - 3);
        const y = rng.int(2, REGION_H - 3);
        const t = region.tiles[y][x];
        if (!reach.has(`${x}:${y}`)) continue;
        if (taken.has(key3(id, x, y))) continue;
        if (!farFromPasses(region, x, y, 4)) continue;
        if (id === 1 && Math.abs(x - start.x) + Math.abs(y - start.y) < 6) continue;
        if (id === 5 && x > region.bridgeX) continue;
        if (region.foes.some((f) => f.x === x && f.y === y)) continue;
        taken.add(key3(id, x, y));
        addFoe(id, foeKindForRegion(id), x, y);
        break;
      }
    }
  }
  if (questType === 'beast') addFoe(objectiveRegion, 'beast', quest.x, quest.y, true);

  // Scree/ice denser near foes, so the sidestep option is usually live.
  for (let id = 1; id <= 9; id++) {
    const region = regions[id];
    for (const foe of region.foes) {
      let placed = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        if (placed >= 2) break;
        const t = tileAt(region, foe.x + dx, foe.y + dy);
        if (!t || t.terrain !== 'floor') continue;
        if (taken.has(key3(id, foe.x + dx, foe.y + dy))) continue;
        t.terrain = placed === 0 ? 'scree' : (REGION_TIER[id] >= 2 ? 'ice' : 'scree');
        placed++;
      }
    }
  }

  return {
    seed,
    regions,
    quest,
    clue,
    gearPlacement,
    start,
    exit,
    bridge: { region: 5, x: r5.bridgeX, y: r5.bridgeY },
  };
}
