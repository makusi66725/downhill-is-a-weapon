// Shared constants for Downhill Is a Weapon. No DOM, no state: every other
// module reads its sizes, tables and colours from here so the numbers the
// panel prints and the numbers the rules use can never drift apart.

export const REGION_W = 24;
export const REGION_H = 15;
export const PLAYER_MAX_HP = 20;
export const PLAYER_START_FOOTING = 2;
export const MAX_FOOTING = 3;

// Regions are numbered like a phone keypad flipped north-up:
//   7 8 9
//   4 5 6
//   1 2 3
// col runs west->east, row runs south->north, both 0-based.
export function regionCol(id) { return (id - 1) % 3; }
export function regionRow(id) { return Math.floor((id - 1) / 3); }
export function regionId(col, row) { return row * 3 + col + 1; }

// Tier = gear needed to enter. Low regions are open, the middle band wants
// crampons, the upper-east wants rope, the summit corner wants the lantern.
export const REGION_TIER = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 1, 7: 1, 6: 2, 8: 2, 9: 3 };

export const GEAR = {
  crampons: { key: 'crampons', glyph: 'c', label: 'Crampons', gate: 'icefall', where: 'search low regions (2/4)' },
  rope: { key: 'rope', glyph: 'r', label: 'Rope', gate: 'chasm', where: 'search region 5' },
  lantern: { key: 'lantern', glyph: 'L', label: 'Storm lantern', gate: 'whiteout', where: 'search region 6' },
};

export const GATES = {
  icefall: { glyph: 'I', label: 'Icefall', gear: 'crampons' },
  // 'X', not 'O': in the shipped mono font O renders as the digit 0, and a
  // whole chasm strip of red zeros reads as a rendering bug in screenshots.
  chasm: { glyph: 'X', label: 'Chasm', gear: 'rope' },
  whiteout: { glyph: '%', label: 'Whiteout', gear: 'lantern' },
};

// Which gate guards an edge is decided by the higher tier of its two ends,
// so there is no side path around a gate: every route up crosses the same
// gear check. Tier 1 = icefall, tier 2 = chasm, tier 3 = whiteout.
export const TIER_GATE = { 1: 'icefall', 2: 'chasm', 3: 'whiteout' };

export const FOE_TYPES = {
  goat: { kind: 'goat', glyph: 'g', label: 'mountain goat', hp: 6, dmg: 3 },
  wolf: { kind: 'wolf', glyph: 'w', label: 'wolf', hp: 8, dmg: 4 },
  warden: { kind: 'warden', glyph: 'W', label: 'pass warden', hp: 12, dmg: 5 },
  beast: { kind: 'beast', glyph: 'B', label: 'the beast', hp: 14, dmg: 5 },
};

export function foeKindForRegion(id) {
  if (id >= 8) return 'warden';
  if (id >= 5) return 'wolf';
  return 'goat';
}

export const QUEST_TYPES = {
  relic: { key: 'relic', label: 'Recover the sun relic', noun: 'the relic', verb: 'glints' },
  curse: { key: 'curse', label: 'Break the pass curse', noun: 'the cursed shrine', verb: 'broods' },
  beast: { key: 'beast', label: 'Drive out the beast', noun: 'the beast', verb: 'dens' },
};

// Elevation -2..+2 drawn low->high. The legend in the panel uses this table.
export const ELEV_GLYPHS = { '-2': '_', '-1': '.', '0': ':', '1': '~', '2': '^' };
export const ELEV_COLOURS = {
  '-2': '#3d5a80', '-1': '#5b7fa6', '0': '#8fa3b8', '1': '#c9b458', '2': '#f2e3a1',
};

export const COLOURS = {
  rock: '#6b7280',
  scree: '#e08a3c',
  ice: '#7fd4e8',
  pass: '#7ee787',
  gate: '#ff7b72',
  bridge: '#d2a679',
  drift: '#e6edf3',
  exit: '#7ee787',
  gear: '#ffd700',
  quest: '#ff9ff3',
  player: '#ffe45e',
  foe: '#ff6b6b',
  beast: '#ff3860',
};
