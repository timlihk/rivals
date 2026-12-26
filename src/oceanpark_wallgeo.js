// Built pieces of the Headland Park building walls. The fronts themselves are one shader (src/oceanpark_facade.js:
// windows ray-cast into the wall); here is what stands off them as geometry: the plinth, drawn in the same
// coursed masonry as the terrace walls it grows out of, and a stone sill and drip hood at every window the shader
// draws (the same bay layout, computed here), so openings catch light and read as built. Pure geometry.
import * as THREE from 'three';
import { STYLE, USE } from './hk_config.js';
import { FACE } from './oceanpark_detail.js';

export const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

// The shader's window bays by façade style (src/oceanpark_facade.js opWin): bay width (m) and the opening as
// fractions [x0, x1, y0, y1] of the bay and the storey. The shop band is the ground floor of a building in use.
export const OP_BAYS = Object.freeze({
  [STYLE.glass]: [1.5, [0.03, 0.97, 0.02, 0.98]],
  [STYLE.ribbon]: [1.8, [0.03, 0.97, 0.36, 0.90]],
  [STYLE.punched]: [3.1, [0.2, 0.78, 0.3, 0.82]],
  [STYLE.stone]: [3.6, [0.3, 0.7, 0.22, 0.78]],
});
export const OP_SHOP_BAND = 4.2;
export const OP_SILL = Object.freeze({ sill: [0.07, 0.1, 0.08], hood: [0.045, 0.07, 0.05] }); // [height, projection, overrun each side]

// Vertical wall quads round a clockwise footprint from y0 to y1, facing out: position, normal, uv (metres).
export function wallRing(pts, y0, y1) {
  const pos = [], nor = [], uv = [], idx = [];
  let run = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-3) continue;
    const nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L, base = pos.length / 3;
    pos.push(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y1, a[1]);
    for (let k = 0; k < 4; k++) nor.push(nx, 0, nz);
    uv.push(run, y0, run + L, y0, run + L, y1, run, y1);
    idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    run += L;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// The whole windows the shader draws on the wall a -> b (clockwise footprint) between yLow and yTop: each
// { u (m from a to the opening's centre), w, y0, y1 }. s: the wall's hk attribute [style + 8 use, seed, storey, base].
export function wallWindows(a, b, s, yLow, yTop) {
  const use = Math.floor(s[0] / 8 + 0.001), style = s[0] - use * 8, bay = OP_BAYS[style];
  if (!bay) return [];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
  const [col, r] = bay, fl = Math.max(s[2], 2.5), q0 = a[0] * dx + a[1] * dz, base = s[3];
  const shop = style < STYLE.roof && use >= USE.shop && use <= USE.hotel;
  const out = [];
  for (let c = Math.floor(q0 / col); c * col < q0 + L; c++) {
    const u0 = c * col + r[0] * col - q0, u1 = c * col + r[1] * col - q0;
    if (u0 < 0.15 || u1 > L - 0.15) continue;
    for (let f = Math.max(0, Math.floor((yLow - base) / fl)); ; f++) {
      const y0 = base + (f + r[2]) * fl, y1 = base + (f + r[3]) * fl;
      if (y1 > yTop - 0.1) break;
      if (y0 < yLow + 0.05 || (shop && y0 - base < OP_SHOP_BAND)) continue;
      out.push({ u: (u0 + u1) / 2, w: u1 - u0, y0, y1 });
    }
  }
  return out;
}

// A sill under and a drip hood over each window of the wall, written to the trim writer D in material `mat`.
export function dressWindows(D, mat, a, b, s, yLow, yTop) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (L < 1) return 0;
  const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, nx = dz, nz = -dx, ry = Math.atan2(-dz, dx);
  const [sh, sp, so] = OP_SILL.sill, [hh, hp, ho] = OP_SILL.hood, list = wallWindows(a, b, s, yLow, yTop);
  const seen = FACE.all & ~FACE.pz;
  for (const w of list) {
    const x = a[0] + dx * w.u, z = a[1] + dz * w.u;
    D.box(mat, x + nx * sp / 2, w.y0 - sh / 2, z + nz * sp / 2, w.w + 2 * so, sh, sp, ry, seen);
    D.box(mat, x + nx * hp / 2, w.y1 + hh / 2, z + nz * hp / 2, w.w + 2 * ho, hh, hp, ry, seen);
  }
  return list.length;
}
