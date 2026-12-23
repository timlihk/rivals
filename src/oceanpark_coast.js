// Which side of the OSM coastline a backdrop point lies on (natural=coastline ways keep the land on their
// left), as a signed distance: > 0 out at sea, < 0 on land. Precomputed once on a raster.
import { pairs } from './oceanpark_ground.js';
import { OP_COAST as K, OP_BACKDROP as B } from './oceanpark_config.js';
import { OP_C } from '../assets/maps/hk_oceanpark/oceanpark_data.js';

// Signed distance from (x, z) to polyline segments segs [[ax, az, bx, bz], ...]: positive on the right.
export function signedCoastDist(segs, x, z) {
  let best = Infinity, side = 1;
  for (const [ax, az, bx, bz] of segs) {
    if (Math.max(Math.min(ax, bx) - x, x - Math.max(ax, bx), Math.min(az, bz) - z, z - Math.max(az, bz)) > best) continue;
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
    const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
    if (d < best) { best = d; side = dx * (z - az) - dz * (x - ax) >= 0 ? 1 : -1; } // +x east, +z south: >= 0 is the right
  }
  return best * side;
}

let field = null;
// Signed sea distance at (x, z), bilinear on the raster (0 when there is no coastline data).
export function seaDistance(x, z) {
  if (!field) {
    const segs = [];
    for (const c of OP_C) { const p = pairs(c, 0); for (let i = 0; i + 1 < p.length; i++) if (Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]) > 0.5) segs.push([p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]]); }
    const R = B.R + K.cell, n = Math.ceil((2 * R) / K.cell) + 1, v = new Float32Array(n * n);
    if (segs.length) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) v[j * n + i] = signedCoastDist(segs, -R + i * K.cell, -R + j * K.cell);
    field = { R, n, v };
  }
  const { R, n, v } = field, fx = Math.min(n - 1.001, Math.max(0, (x + R) / K.cell)), fz = Math.min(n - 1.001, Math.max(0, (z + R) / K.cell));
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, w = fz - j, a = (p, q) => v[q * n + p];
  return (a(i, j) * (1 - u) + a(i + 1, j) * u) * (1 - w) + (a(i, j + 1) * (1 - u) + a(i + 1, j + 1) * u) * w;
}

// Backdrop ground height y from the elevation model's y, pushed under the sea seaward of the coastline.
// On land within reach of the line the ground may rise at most `rise` m per metre from just above the sea,
// so no lone vertex of radar noise stands up as a spike beside the water.
export function coastHeight(y, x, z, seaY) {
  const d = seaDistance(x, z);
  if (d <= 0) return Math.min(y, seaY + K.lip - d * K.rise);
  return Math.min(y, seaY - K.drop - Math.min(K.maxDepth, d * K.slope));
}
