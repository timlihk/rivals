// Iron Bridge planting for the desktop tiers (src/bridge_tier.js), drawn with the shared vegetation of
// src/namwai_flora.js (limbed trees, crowns of leaf cards that shade as one volume and move in the wind):
//   woods      the far banks' trees within FLORA.cards metres of the deck: a trunk and a crown of leaf sprays
//              (the other tiers, and the trees beyond, keep the rounded crowns of src/bridge_banks.js)
//   riverside  full limbed trees at the head of each bank's slope by the bridge, lighter ones further along
//   slopes     shrubs and grass tufts on the planted slopes, reeds along the west bank's waterline
// No colliders; placement is a fixed function of position, so host and guest see the same planting.
import * as THREE from 'three';
import { createFlora } from './namwai_flora.js';
import { NW_U } from './namwai_mats.js';
import { rng } from './namwai_geo.js';
import { bridgeFull } from './bridge_tier.js';
import { woodSites } from './bridge_banks.js';
import { BRIDGE_SUN_DIR } from './config_bridge_geo.js';

export const FLORA = Object.freeze({
  cards: 235, near: 135,           // m from the deck: leaf-card trees within `cards`, the fuller recipe within `near`
  crown: 1.45, tone: [0.56, 0.24],  // crown radius against the site's, leaf tone and its spread
  deckX: 32,                       // the deck's half length, for that distance
  riverside: { full: [26, 52], light: [78, 104, 132, 164, 198], x: [56.5, 58.5] }, // |z| of the trees at the head of the slope
  shrubs: { reach: 170, every: 2.6, keep: 0.5, x: [51.5, 59] },
  tufts: { reach: 150, every: 1.1, keep: 0.55 },
  reeds: { reach: 175, every: 0.55, keep: 0.62, x: [41.25, 42.7], h: [1.1, 2.0] },
});
const F0 = FLORA, SUN = new THREE.Vector3(...BRIDGE_SUN_DIR).normalize();
const hash = (x, z, k) => { const s = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };

export const deckDistance = (x, z) => Math.hypot(Math.max(0, Math.abs(x) - F0.deckX), z);
// A wood site [x, z, ...] the desktop tiers draw as a leaf-card tree.
export const cardTree = (s) => deckDistance(s[0], s[1]) < F0.cards;

// A tree of the woods: a trunk and a crown of sprays in lobes round a centre the shading radiates from.
// rich: the fuller recipe of the nearer trees.
export function woodTree(F, rnd, x, y, z, r, h, rich) {
  // further off a tree has no stem: its crown comes down to the ground like the hedgerow trees it stands among
  const stem = h * 0.5, ry = h * (rich ? 0.34 : 0.45), C = [x, y + (rich ? h * 0.62 : ry), z], tone = F0.tone[0] + F0.tone[1] * rnd();
  r *= F0.crown;
  if (rich) F.trunks(0.3).put(0, 1, stem + 1.2, 1, 0, x, y + (stem + 1.2) / 2 - 1.2, z);
  F.puff('broad', C[0], C[1], C[2], r * 0.8, ry, r * 0.8, rich ? 11 : 7, rnd, { centre: C, wind: 0.6, card: 0.62, tone: tone * 0.9 });
  for (let i = 0, n = rich ? 5 : 2; i < n; i++) {
    const a = i * 6.283 / n + rnd() * 1.2, k = 0.5 + 0.25 * rnd(), up = (rnd() - 0.35) * ry;
    F.puff('broad', x + Math.cos(a) * r * k, C[1] + up, z + Math.sin(a) * r * k, r * 0.52, ry * 0.6, r * 0.52, rich ? 5 : 3, rnd, { centre: C, wind: 0.8, card: 0.7, tone: tone * (0.9 + 0.25 * rnd()) });
  }
}

function riverside(F, rnd, o) {
  const R = F0.riverside;
  for (const side of [-1, 1]) for (const sz of [-1, 1]) {
    R.full.forEach((az, i) => {
      const ax = R.x[i % 2] + rnd() * 0.8, z = sz * (az + rnd() * 5), y = o.shoreHeight(side, ax, z);
      F.tree('broad', side * ax, y - 0.15, z, 11 + i + (side + 1) * 7 + (sz + 1) * 3, 3.2 + 1.6 * rnd(), 4.4 + 1.4 * rnd(), 0.26);
    });
    R.light.forEach((az, i) => {
      const ax = R.x[(i + 1) % 2] + rnd(), z = sz * (az + rnd() * 9), y = o.shoreHeight(side, ax, z);
      woodTree(F, rnd, side * ax, y, z, 3.6 + 1.6 * rnd(), 8.5 + 3 * rnd(), true);
    });
  }
}

function slopes(F, rnd, o) {
  const S = o.shore, Sh = F0.shrubs, T = F0.tufts, R = F0.reeds;
  for (const side of [-1, 1]) for (const sz of [-1, 1]) {
    for (let az = S.wing + 1.5; az < Sh.reach; az += Sh.every) {
      if (o.clump(az * 0.7 + side * 31, sz * 17) * hash(az, side, sz) < 1 - Sh.keep) continue;
      const ax = Sh.x[0] + rnd() * (Sh.x[1] - Sh.x[0]), z = sz * (az + rnd() * Sh.every), r = 0.7 + 0.9 * rnd();
      // the trees' own leaf set, so the shrubs are not a draw call of their own
      F.puff('broad', side * ax, o.shoreHeight(side, ax, z) - 0.1 + r * 0.5, z, r, r * 0.7, r, Math.max(5, Math.round(r * 8)), rnd, { wind: 0.5, tone: 0.5 + 0.22 * rnd(), card: 0.6 });
    }
    for (let az = S.wing + 0.6; az < T.reach; az += T.every) {
      if (hash(az, side * 3, sz * 5) > T.keep) continue;
      const ax = S.wall + 0.7 + rnd() * (S.top - S.wall - 1), z = sz * (az + rnd()), sp = rnd() < 0.6 ? 1 : rnd() < 0.5 ? 2 : 3;
      F.grass(side * ax, o.shoreHeight(side, ax, z), z, 0.5 + 0.5 * rnd(), 0.9 + 0.5 * rnd(), rnd, 0.9, sp);
    }
  }
  // reeds: stands along the west bank's waterline with gaps between them
  for (const sz of [-1, 1]) for (let az = S.wing + 1; az < R.reach; az += R.every) {
    if (o.clump(az * 1.3 + 9, sz * 53) * (0.6 + 0.8 * hash(az, 7, sz)) < 1 - R.keep) continue;
    const ax = R.x[0] + rnd() * (R.x[1] - R.x[0]), z = sz * (az + rnd() * R.every), h = R.h[0] + rnd() * (R.h[1] - R.h[0]);
    F.grass(-ax, S.waterY - 0.1, z, h, 0.8 + 0.5 * rnd(), rnd, 0.8 + 0.25 * rnd(), rnd() < 0.7 ? 2 : 1, 2);
  }
}

// o: { clump, groundAt(x, z), shoreHeight(side, ax, z), shore } -> counts { woods, pieces }
export function bankFlora(b, o) {
  NW_U.nwSun.value = SUN; // the shared leaf program lights and glints by this map's sun
  const F = createFlora({ fine: true }), rnd = rng(4177);
  let woods = 0;
  for (const side of [-1, 1]) for (const s of woodSites(side, o.clump)) {
    if (!cardTree(s)) continue;
    woodTree(F, rnd, s[0], o.groundAt(s[0], s[1]) - 0.2, s[1], s[2], s[3], deckDistance(s[0], s[1]) < F0.near);
    woods++;
  }
  riverside(F, rnd, o);
  slopes(F, rnd, o);
  let pieces = 0;
  F.flush({ add: (mat, geo) => { pieces++; b.add(bridgeFull(mat, false), geo); } }); // desktop tiers only, no shadow pass (beyond the sun's shadow box)
  return { woods, pieces };
}
