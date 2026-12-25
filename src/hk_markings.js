// Road markings of the Hong Kong Central map: white lane lines and stop lines, double yellow kerb lines,
// the yellow box junction where Ice House Street meets Des Voeux Road Central, the mapped zebra crossing
// over Des Voeux Road at Statue Square and the painted LOOK RIGHT at its kerbs (left-hand traffic: the
// near lane always comes from the pedestrian's right). The crossing position is from the data; the lane
// lines follow the mapped lane counts and kerb lines.
import { HK_BOUNDS as B, HK_STREET as S, HK_MARK } from './hk_config.js';
import { StripBatch, flatPaint, groundLayer } from './hk_geo.js';
import { roadText } from './hk_signs.js';
import { GAUGE } from './hk_tram.js';

const Y = 0.011;

function dashed(batch, ax, az, bx, bz, w, dash, gap) {
  const L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L;
  for (let t = 0; t + dash <= L; t += dash + gap) batch.strip(ax + dx * t, az + dz * t, ax + dx * (t + dash), az + dz * (t + dash), w, Y);
}
const solid = (batch, ax, az, bx, bz, w) => batch.strip(ax, az, bx, bz, w, Y);

// Yellow box: border plus both families of diagonals, clipped to the box and stopped short of the tram rails
// (no paint is laid on a rail head). `rails`: the z of every rail head the box runs over.
function yellowBox(batch, x0, z0, x1, z1, step, rails) {
  const W = x1 - x0, H = z1 - z0, GAP = 0.075; // half the width of the gap left at a rail head, m
  const run = (ax, az, bx, bz, w) => {
    const dz = bz - az;
    if (Math.abs(dz) < 1e-6) { solid(batch, ax, az, bx, bz, w); return; }
    const at = (z) => { const t = (z - az) / dz; return [ax + (bx - ax) * t, z]; };
    const lo = Math.min(az, bz), hi = Math.max(az, bz);
    const zs = [az, bz, ...rails.flatMap((r) => [r - GAP, r + GAP]).filter((z) => z > lo && z < hi)].sort((p, q) => p - q);
    for (let i = 0; i + 1 < zs.length; i++) {
      if (rails.some((r) => Math.abs((zs[i] + zs[i + 1]) / 2 - r) < GAP)) continue;
      const [px, pz] = at(zs[i]), [qx, qz] = at(zs[i + 1]);
      solid(batch, px, pz, qx, qz, w);
    }
  };
  for (const [ax, az, bx, bz] of [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]]) run(ax, az, bx, bz, 0.15);
  for (let c = -H; c <= W; c += step) { const xa = Math.max(0, c), xb = Math.min(W, c + H); if (xb - xa > 0.3) run(x0 + xa, z0 + xa - c, x0 + xb, z0 + xb - c, 0.1); }
  for (let c = 0; c <= W + H; c += step) { const xa = Math.max(0, c - H), xb = Math.min(W, c); if (xb - xa > 0.3) run(x0 + xa, z0 + c - xa, x0 + xb, z0 + c - xb, 0.1); }
}

// Zebra over a road that runs along x: stripes run along the road, from z0 to z1, between x0 and x1.
function zebra(batch, x0, x1, z0, z1) {
  for (let z = z0 + 0.25; z + 0.5 <= z1; z += 1.0) solid(batch, x0, z + 0.25, x1, z + 0.25, 0.5);
}

export function buildMarkings(b, M) {
  const d = S.dvrc, ih = S.iceHouse, K = HK_MARK, paint = M.roadPaint || ((r, g, b) => flatPaint(M, r, g, b, 0.6)), white = paint(0.86, 0.86, 0.83), yellow = paint(0.88, 0.68, 0.08);
  const wB = new StripBatch(), yB = new StripBatch(), boxB = new StripBatch();
  const boxPaint = M.roadBoxPaint ? M.roadBoxPaint(0.80, 0.65, 0.14) : yellow; // dulled by traffic; the worn family (src/hk_surface.js)
  for (const m of [white, yellow, boxPaint]) groundLayer(m, 3);
  const [zx0, zx1] = K.zebraX, box = K.boxX;
  // Des Voeux Road Central: lane lines either side of the tram tracks, double yellow at the kerbs
  for (const [x0, x1] of [[box[1] + 1, zx0 - 0.8], [zx1 + 0.8, B.maxX + 14]]) {
    dashed(wB, x0, K.laneN, x1, K.laneN, 0.12, 2, 4);
    dashed(wB, x0, K.laneS, x1, K.laneS, 0.12, 2, 4);
    for (const z of [d.northKerb + 0.35, d.northKerb + 0.6]) solid(yB, x0, z, x1, z, 0.1);
    for (const z of [d.southKerb - 0.35, d.southKerb - 0.6]) solid(yB, x0, z, x1, z, 0.1);
  }
  solid(wB, box[1], d.northKerb + 0.3, box[1], K.laneN - 0.6, 0.3);        // stop line before the box
  zebra(wB, zx0, zx1, d.northKerb + 0.9, d.southKerb - 0.9);
  roadText(b, M, 'lookRight', (zx0 + zx1) / 2, d.northKerb + 1.9, 3.0, 0.9, Math.PI);
  roadText(b, M, 'lookRight', (zx0 + zx1) / 2, d.southKerb - 1.9, 3.0, 0.9, 0);
  yellowBox(boxB, box[0], d.northKerb + 0.3, box[1], d.southKerb - 0.3, K.boxStep, d.tramZ.flatMap((z) => [z - GAUGE / 2, z + GAUGE / 2]));
  // Ice House Street: centre line, double yellow at the kerbs, stop line at the junction
  dashed(wB, (ih.westKerb + ih.eastKerb) / 2, B.minZ - 14, (ih.westKerb + ih.eastKerb) / 2, d.northKerb - 1.4, 0.12, 2, 4);
  for (const x of [ih.westKerb + 0.35, ih.westKerb + 0.6, ih.eastKerb - 0.35, ih.eastKerb - 0.6]) solid(yB, x, B.minZ - 14, x, d.northKerb - 0.3, 0.1);
  solid(wB, ih.westKerb + 0.3, d.northKerb - 1.2, ih.eastKerb - 0.3, d.northKerb - 1.2, 0.3);
  if (!wB.empty) b.add(white, wB.build());
  if (!yB.empty) b.add(yellow, yB.build());
  if (!boxB.empty) b.add(boxPaint, boxB.build());
}
