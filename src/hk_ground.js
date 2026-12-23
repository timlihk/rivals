// What lies on Central's ground, as near dressing (src/hk_near.js): lettered utility covers and chamber
// lids, kerb gullies, leaves and cigarette ends in the gutters and round the bins, gum where people wait,
// oil where vehicles stand, rubber before the stop lines. Flat marks only: nothing to walk into.
import { nearBuilder } from './hk_near.js';
import { HK_BOUNDS as B, HK_STREET as S, HK_FURNITURE as F, HK_MARK as K } from './hk_config.js';

const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const LIDS = ['cvw', 'cve', 'cvt', 'cvg', 'cvd', 'cvf', 'rc'];

export function buildGround(b, M) {
  const D = nearBuilder(b, M), d = S.dvrc, ih = S.iceHouse, cols = b.colliders;
  const clear = (x, z, r) => !cols.some((c) => c.maxY > 0.3 && c.minY < 0.2 && x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ);
  // covers: a hashed scatter over pavements, the square and the carriageways, kept clear of anything standing
  for (let i = 0; i < 90; i++) {
    const x = B.minX + 2 + hash(i * 3.7) * (B.maxX - B.minX - 4), z = B.minZ + 2 + hash(i * 9.1 + 4) * (B.maxZ - B.minZ - 4);
    const road = (z > d.northKerb + 0.8 && z < d.southKerb - 0.8) || (x > ih.westKerb + 0.8 && x < ih.eastKerb - 0.8 && z < d.northKerb);
    const k = road ? (i % 3 ? 'cvd' : 'cvw') : LIDS[i % 7], w = k === 'rc' ? 1.3 : k === 'cvf' ? 0.46 : 0.64;
    if (!clear(x, z, 0.7) || Math.abs(z - d.northKerb) < 0.9 || Math.abs(z - d.southKerb) < 0.9) continue;
    D.mark(k, x, z, w, k === 'rc' ? w / 2 : w, Math.floor(hash(i * 5.3) * 4) * Math.PI / 2 + (road ? 0 : (hash(i) - 0.5) * 0.1), road ? 0.014 : 0.008);
  }
  // gutters: gullies on Ice House Street, leaves and ends washed against every kerb
  for (let z = B.minZ + 6; z < d.northKerb - 6; z += 14) for (const [x, ry] of [[ih.westKerb + 0.26, 0], [ih.eastKerb - 0.26, Math.PI]]) D.mark('gully', x, z, 0.46, 0.5, ry, 0.014);
  for (let a = B.minX + 1; a < B.maxX; a += 2.3) for (const [z, s] of [[d.northKerb + 0.3, 1], [d.southKerb - 0.3, -1]]) {
    const h = hash(a * 1.3 + z);
    if (h > 0.45 && !(a > ih.westKerb - 1 && a < ih.eastKerb + 1 && s > 0)) D.mark(h > 0.82 ? 'butts' : 'leaf' + (h > 0.62 ? 1 : 0), a, z + s * h * 0.25, 0.9, 0.55, h * 6, 0.016);
  }
  for (let a = B.minZ + 1; a < d.northKerb - 1; a += 2.3) for (const [x, s] of [[ih.westKerb + 0.3, 1], [ih.eastKerb - 0.3, -1]]) {
    const h = hash(a * 1.7 + x);
    if (h > 0.45) D.mark(h > 0.82 ? 'butts' : 'leaf' + (h > 0.62 ? 1 : 0), x + s * h * 0.25, a, 0.55, 0.9, h * 6, 0.016);
  }
  // round the bins: ends, gum, a dropped ticket; under them a contact shade
  F.bins.forEach(([x, z], i) => {
    D.mark('butts', x + 0.5, z + 0.35, 0.8, 0.8, i, 0.009); D.mark('gum', x - 0.3, z + 0.6, 1.3, 1.3, i * 2, 0.009); D.mark('shade', x, z, 1.1, 1.1, 0, 0.01);
    if (i % 2) D.mark('paper', x - 0.6, z - 0.4, 0.22, 0.22, i * 1.3, 0.011);
  });
  // where vehicles stand and stop: oil under the rank and at the stops, rubber before the lines
  for (const [x, z] of F.taxis) { D.mark('oil', x + 0.8, z, 1.6, 1.3, x, 0.015); D.mark('oil', x - 1.4, z + 0.1, 0.9, 0.8, z, 0.015); }
  for (const x of [22, 31, 40, 56]) D.mark('oil', x, d.northKerb + 1.7, 1.8, 1.2, x, 0.015);
  const [zx0, zx1] = K.zebraX;
  for (const [x, z, ry, k] of [[K.boxX[1] + 5, K.laneN - 2.2, 0, 0], [K.boxX[1] + 7, K.laneN + 1.4, 0, 1], [zx1 + 5, K.laneS - 2.0, 0, 0], [zx1 + 6.5, K.laneS + 1.5, 0, 1], [zx0 - 5.5, K.laneN - 2.4, 0, 1], [zx0 - 6, 28.1, 0, 0],
    [(ih.westKerb + ih.eastKerb) / 2 + 1.8, d.northKerb - 6, Math.PI / 2, 0], [(ih.westKerb + ih.eastKerb) / 2 - 1.8, d.northKerb - 22, Math.PI / 2, 1], [30, K.laneN - 2.3, 0, 1], [-30, K.laneS + 1.4, 0, 0]]) for (const dy of [0.0125, 0.0132]) D.mark('tyre' + k, x, z, 7.5, 1.75, ry, dy); // twice: one layer is lost on the dark wet road
}
