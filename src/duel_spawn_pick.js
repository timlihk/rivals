// Which spawn of each end a duel round uses. The ends used to be drawn independently, and on the small maps
// (Pier, Bridge) some pairs look straight at each other along the length of the map: the top bot noticed the
// player a quarter of a second into the round and the round was over 3 s later. A round now starts from a pair
// that cannot see each other whenever the map has one; a map whose every pair is in view keeps the old draw.
// The host draws for an online duel and sends the indices, as before (the guest mirrors them).
const EYE = 1.6, CHEST = 1.15;

// do two soldiers standing on spawn points a and b ([x, y, z]) see each other?
export function spawnsInView(physics, a, b) {
  if (!physics || typeof physics.los !== 'function') return false;
  return physics.los(a[0], a[1] + EYE, a[2], b[0], b[1] + EYE, b[2]) ||
    physics.los(a[0], a[1] + EYE, a[2], b[0], b[1] + CHEST, b[2]) ||
    physics.los(b[0], b[1] + EYE, b[2], a[0], a[1] + CHEST, a[2]);
}

// The two lists a duel round on this map spawns from: the compact zone where the map has one (the swap of
// src/namwai_spawns.js, which is in place only inside _beginRound), else the map's own.
export function duelSpawnLists(map) {
  const z = map && map.duelZone;
  const zone = z && z.spawnsA && z.spawnsB && map.spawnsA && map.spawnsB && z.spawnsA.length === map.spawnsA.length && z.spawnsB.length === map.spawnsB.length;
  return zone ? [z.spawnsA, z.spawnsB] : [map.spawnsA, map.spawnsB];
}

// [ia, ib]: one index into each list, hidden from each other when that can be had
export function pickDuelSpawns(physics, A, B, rnd = Math.random) {
  const hidden = [], all = [];
  for (let i = 0; i < A.length; i++) for (let j = 0; j < B.length; j++) {
    all.push([i, j]);
    if (!spawnsInView(physics, A[i], B[j])) hidden.push([i, j]);
  }
  const pool = hidden.length ? hidden : all;
  return pool[Math.min(pool.length - 1, Math.floor(rnd() * pool.length))];
}
