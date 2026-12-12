// Seeded randomness. One mulberry32 stream per world, drawn in a fixed
// order by world.js, is what makes "same seed, same mountain" true.
// This module is pure: it never touches the DOM, so Node tests import it.

export function hashSeed(seed) {
  // Accept numbers and strings; fold everything into a uint32.
  let h = 2166136261 >>> 0;
  const text = String(seed);
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function makeRng(seed) {
  let a = hashSeed(seed) || 1;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    // Inclusive integer in [lo, hi].
    int(lo, hi) { return lo + Math.floor(next() * (hi - lo + 1)); },
    pick(list) { return list[Math.floor(next() * list.length)]; },
    chance(p) { return next() < p; },
  };
}

// Read ?seed= out of a query string ("?seed=7&shot=1" or "seed=7").
// Returns a positive integer, or null when absent/unparseable so the
// caller can fall back to a fresh random seed.
export function parseSeed(search) {
  if (!search) return null;
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const raw = params.get('seed');
  if (raw === null || raw.trim() === '') return null;
  const n = Number(raw);
  if (Number.isFinite(n)) return Math.abs(Math.floor(n)) % 1000000000 || 1;
  return hashSeed(raw) % 1000000000 || 1;
}

export function parseShot(search) {
  if (!search) return null;
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const n = Number(params.get('shot'));
  return Number.isInteger(n) && n >= 1 && n <= 4 ? n : null;
}

export function randomSeed() {
  return Math.floor(Math.random() * 900000) + 1000;
}
