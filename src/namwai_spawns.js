// Duel and teams of 1–2 a side start inside map.duelZone when those points also sit in the
// main team lists (a start has to be a main point; see test/cov_mode_tdm.test.mjs). 3v3 and
// 4v4 drop the zone points and keep the wide lists. spawnsA/B stay >= 90 m. The swap lasts
// only for the spawn call. A zone whose points are not in the main lists is left alone.
//
// mode_tdm_spawn.js imports maps.js, which imports this file, so TdmSpawnPart is patched
// from a microtask. A static import here throws "before initialization".

const zoneOf = (map) => {
  const z = map && map.duelZone;
  if (!z || !z.spawnsA || !z.spawnsB || !map.spawnsA || !map.spawnsB) return null;
  if (z.spawnsA.length !== map.spawnsA.length || z.spawnsB.length !== map.spawnsB.length) return null;
  return z;
};

const xz = (p, q) => p[0] === q[0] && p[2] === q[2];
const hasAll = (list, pts) => pts.every((p) => (list || []).some((q) => xz(p, q)));
const drop = (list, pts) => (list || []).filter((p) => !pts.some((q) => xz(p, q)));

// Both sides present and neither above two. Otherwise the wide lists.
const small = (list) => {
  let a = 0, b = 0;
  for (const r of list || []) {
    if (!r || typeof r.team !== 'number') continue;
    if (r.team === 1) b++;
    else if (r.team === 0) a++;
  }
  return a > 0 && b > 0 && a <= 2 && b <= 2;
};

// null: do not touch this map. Otherwise the teamSpawns to use for this call.
const swapped = (map, useZone) => {
  const z = zoneOf(map);
  const t = map && map.teamSpawns;
  if (!z || !t || !hasAll(t.A, z.spawnsA) || !hasAll(t.B, z.spawnsB)) return null;
  if (useZone) return { A: z.spawnsA, B: z.spawnsB, flexA: [], flexB: [] };
  return { A: drop(t.A, z.spawnsA), B: drop(t.B, z.spawnsB), flexA: t.flexA, flexB: t.flexB };
};

const withTeams = (game, next, fn) => {
  const saved = game.map.teamSpawns;
  game.map.teamSpawns = next;
  try { return fn(); } finally { game.map.teamSpawns = saved; }
};

function installDuel(DuelPart) {
  if (!DuelPart || DuelPart.prototype._nwZone) return;
  const begin = DuelPart.prototype._beginRound;
  DuelPart.prototype._beginRound = function (flip, ia, ib) {
    const z = zoneOf(this.map);
    if (!z) return begin.call(this, flip, ia, ib);
    const savedA = this.map.spawnsA, savedB = this.map.spawnsB;
    this.map.spawnsA = z.spawnsA;
    this.map.spawnsB = z.spawnsB;
    try { return begin.call(this, flip, ia, ib); }
    finally { this.map.spawnsA = savedA; this.map.spawnsB = savedB; }
  };
  DuelPart.prototype._nwZone = true;
}

function installTdm(TdmSpawnPart) {
  if (!TdmSpawnPart || TdmSpawnPart.prototype._nwZone) return;
  const start = TdmSpawnPart.prototype._tdmStartSpawns;
  TdmSpawnPart.prototype._tdmStartSpawns = function (list, seed, late) {
    const next = swapped(this.map, small(list));
    if (!next) return start.call(this, list, seed, late);
    return withTeams(this, next, () => start.call(this, list, seed, late));
  };
  const pick = TdmSpawnPart.prototype._tdmPickSpawn;
  TdmSpawnPart.prototype._tdmPickSpawn = function (c) {
    const next = swapped(this.map, small(this.roster && this.roster.list));
    if (!next) return pick.call(this, c);
    return withTeams(this, next, () => pick.call(this, c));
  };
  TdmSpawnPart.prototype._nwZone = true;
}

import { DuelPart } from './mode_duel.js';

installDuel(DuelPart);
queueMicrotask(() => {
  import('./mode_tdm_spawn.js').then((m) => installTdm(m.TdmSpawnPart)).catch(() => {});
});
