// What a subtropical woodland drops round the edges of The Peak's walks: fallen branches with
// side twigs in the undergrowth strip outside the railings, and the surface roots a banyan spreads over the
// paving round its pad. Drawn only; the roots rise at most 9 cm above the walk, branches lie outside play.
import { rodGeo } from './geo.js';
import { hash2 } from './peak_noise.js';
import { peakTrunkBark } from './peak_foliage.js';
import { peakHillY } from './peak_hill.js';
import { PEAK_GEO as G } from './config_peak_geo.js';

const lite = () => ['tablet', 'low'].includes(globalThis.__game?.qualityLevel);

// A fallen branch lying along the ground from (x, z) in direction a: a main limb and two or three twigs.
export function branchRods(x, z, a, len, r, seed, groundY) {
  const rods = [], dx = Math.cos(a), dz = Math.sin(a);
  const y0 = groundY(x, z) + r, x1 = x + dx * len, z1 = z + dz * len, y1 = groundY(x1, z1) + r * 0.6;
  rods.push([x, y0, z, x1, y1, z1, r]);
  const twigs = 2 + Math.floor(hash2(seed, 2) * 2);
  for (let i = 0; i < twigs; i++) {
    const t = 0.3 + 0.55 * (i / twigs), side = i % 2 ? 1 : -1, ta = a + side * (0.5 + 0.4 * hash2(seed, i));
    const sx = x + dx * len * t, sz = z + dz * len * t, tl = len * (0.25 + 0.2 * hash2(i, seed));
    const ex = sx + Math.cos(ta) * tl, ez = sz + Math.sin(ta) * tl;
    rods.push([sx, groundY(sx, sz) + r * 0.8, sz, ex, groundY(ex, ez) + 0.05 + 0.12 * hash2(seed, i + 5), ez, r * 0.45]);
  }
  return rods;
}

// Points in the undergrowth strip just outside the north railing and the two flanks (as src/peak_woods.js plantEdge).
export function branchSpots(count) {
  const out = [];
  for (let k = 0; out.length < count && k < count * 4; k++) {
    const h = hash2(k * 1.31, 7.7), side = k % 4;
    let x, z;
    if (side < 2) { x = -100 + h * 200; z = (Math.abs(x) < 18 ? -72 : -60) - 1.6 - 2.4 * hash2(k, 3); }
    else { const sx = side === 2 ? -1 : 1; x = sx * (105.6 + 2.2 * hash2(k, 5)); z = -58 + h * 80; }
    if (x > 46 && x < 64 && z < -54) continue; // not in the tram gorge
    out.push([x, z, hash2(k, 11) * Math.PI * 2, 1.1 + 1.6 * hash2(k, 13), 0.03 + 0.035 * hash2(k, 17), k]);
  }
  return out;
}

function fallenBranches(b, P) {
  const mat = peakTrunkBark(), ground = (x, z) => peakHillY(x, z) - 0.03;
  for (const [x, z, a, len, r, k] of branchSpots(lite() ? G.branchesLite : G.branches)) {
    for (const [x0, y0, z0, x1, y1, z1, rr] of branchRods(x, z, a, len, r, k, ground)) b.add(mat, rodGeo(x0, y0, z0, x1, y1, z1, rr, 5));
  }
}

// Surface roots of a banyan: half-buried ridges radiating from the pad over the paving, thinning outward.
// a0 / span: the arc they spread over (default: the walk side (-z) and along it, as on Lugard Walk where the
// uphill side is the toe wall).
// o.rise: height the roots leave the trunk at; o.len: length factor; o.n: number of roots.
export function banyanRoots(b, P, x, y, z, seed, a0 = Math.PI * 1.05, span = Math.PI * 0.9, o = {}) {
  const rise = o.rise ?? 0.2, lenK = o.len ?? 1, n = o.n ?? G.rootFlare;
  const mat = peakTrunkBark();
  for (let i = 0; i < n; i++) {
    const a = a0 + span * (i / Math.max(1, n - 1)) + (hash2(seed, i) - 0.5) * 0.3, c = Math.cos(a), s = Math.sin(a);
    const len = (0.7 + 0.9 * hash2(i, seed)) * lenK, r = 0.05 + 0.035 * hash2(seed, i + 3);
    const mx = x + c * (0.55 + len * 0.5), mz = z + s * (0.55 + len * 0.5) + (hash2(i, 4) - 0.5) * 0.2;
    // roots lie on the paving (lowest point about 1 cm below it), never into the walk deck below
    b.add(mat, rodGeo(x + c * 0.4, y + rise, z + s * 0.4, mx, y + r - 0.01, mz, r, 5));
    b.add(mat, rodGeo(mx, y + r - 0.01, mz, x + c * (0.55 + len), y + r * 0.6 - 0.01, z + s * (0.55 + len), r * 0.6, 5));
  }
}

export function dressLitter(b, P) {
  fallenBranches(b, P);
}
