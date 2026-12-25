// Scanned granite boulders on The Peak (round 7; Poly Haven CC0, pack-only prop group 'f7peak'). Two uses:
// the fallen blocks at the rock toes (src/peak_terrain.js asks toeBoulder() before building its own), and
// boulders lying in the woodland strip just outside the railings and flanks, half sunk in the slope.
// Drawn only: nothing here adds a collider, and every strip boulder lies outside the play area.
import { hasProp, placeProp } from './assets_props.js';
import { peakHillY } from './peak_hill.js';
import { hash2 } from './peak_noise.js';
import { PEAK_GEO as G } from './config_peak_geo.js';

const KEYS = ['f7_boulder_a', 'f7_boulder_b'];
// (The scans are a warm desert granite: tools/f7-boulder-grey.py pulled their colour picture to a cool grey.)
export const bouldersLoaded = (has = hasProp) => KEYS.every((k) => has(k));

// A fallen block of radius r at (x, y, z): true when the scanned boulder took its place.
export function toeBoulder(b, x, y, z, r, k) {
  if (!bouldersLoaded()) return false;
  const h = hash2(k * 3.1, x);
  placeProp(b, KEYS[k % 2], x, y - r * 0.45, z, { fit: [r * (2.1 + 0.6 * h), r * (1.5 + 0.5 * hash2(z, k)), r * 2.0], ry: h * 6.283 });
  return true;
}

// Where the strip boulders lie: [x, z, size, turn], outside the north walks and both flanks, clear of the
// lookout deck and the tram gorge. lite: every other one.
export function boulderSpots(lite = false) {
  const out = [];
  const put = (x, z, k) => { if (!lite || k % 2 === 0) out.push([x, z, G.boulderSize[0] + G.boulderSize[1] * hash2(k, 5) ** 2, hash2(k, 9) * 6.283]); };
  let k = 0;
  for (let x = -100; x <= 100; x += G.boulderStep * (0.7 + 0.6 * hash2(x, 3)), k++) {
    if (Math.abs(x) < 20 || Math.abs(x - 55) < 12) continue;
    put(x, -60 - 2.4 - 5 * hash2(x, 7), k);
  }
  for (const sx of [-1, 1]) for (let z = -52; z < 20; z += G.boulderStep * (0.8 + 0.7 * hash2(z, sx)), k++) put(sx * (104 + 2.4 + 5 * hash2(z, 11)), z, k);
  return out;
}

export function placeBoulders(b) {
  if (!bouldersLoaded()) return 0;
  const spots = boulderSpots(['tablet', 'low'].includes(globalThis.__game?.qualityLevel));
  spots.forEach(([x, z, s, ry], k) => placeProp(b, KEYS[k % 2], x, peakHillY(x, z) - s * 0.3, z, { fit: [s * 1.5, s, s * 1.3], ry }));
  return spots.length;
}
