// What stands proud of Central's shop fronts. The fronts are drawn by the cladding shader on a 5.4 m bay
// grid in world space; this walks the built facade geometry, finds every ground-floor shop bay near the
// play area and adds the parts a flat wall cannot have: the shutter box and guides, a window ledge, a
// threshold and pull handles (not where the shutter is down: the bay's state is the shader's own hash,
// src/hk_shopfront.js), the tray and brackets of the fascia sign or the trough lamp over a painted board,
// a projecting lit sign, a condenser on brackets with its hose and the stain under it, a sagging striped
// awning under open sky, the worn patch at the door. Near dressing (src/hk_near.js), all above head
// height or flush: no colliders.
import * as THREE from 'three';
import { boxGeo, place } from './geo.js';
import { nearBuilder } from './hk_near.js';
import { HK_BOUNDS as B, USE } from './hk_config.js';
import { noiseCell, shopState, shopTrade, SHOP } from './hk_shopfront.js';
import { addSpill, addWear, addContactEdge, spillTexture } from './hk_spill.js';

const ARCADE = USE.arcade, W = SHOP.bay, GALV = [0.5, 0.52, 0.53], BOX = [0.13, 0.135, 0.14], UNIT = [0.7, 0.7, 0.67];
const STRIPES = [[0.5, 0.09, 0.07], [0.08, 0.24, 0.2], [0.1, 0.13, 0.25], [0.62, 0.48, 0.12], [0.1, 0.1, 0.1]];
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const _c = new THREE.Color();
const AMBER = [1, 0.76, 0.47], WARM = [1, 0.93, 0.8], COOL = [0.92, 0.97, 1];
const lampOf = (t) => (t === 1 || t === 4 || t === 6 || t === 7 ? AMBER : t === 0 || t === 5 || t === 8 ? WARM : COOL); // the shader's lamp colour by trade

// A striped awning as one sheet: n stripes across, sagging between its two arms, dirtier towards the drip
// edge, a valance hanging from it. Local frame: x along the wall (centred), y up, z out; both faces drawn.
export function awningGeo(width, c0, c1, seed) {
  const n = 12, rows = 4, out = 1.05, drop = 0.46, pos = [], col = [], idx = [];
  const lin = (c) => _c.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace).toArray();
  const A = lin(c0), Bc = lin(c1);
  for (let q = 0; q < n; q++) for (let r = 0; r <= rows + 1; r++) for (const e of [0, 1]) {
    const u = (q + e) / n, v = Math.min(r, rows) / rows, val = r > rows;
    const sag = 0.075 * Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, v * 1.15)) + 0.012 * Math.sin(u * 37 + seed * 9);
    pos.push((u - 0.5) * width, -v * drop - sag - (val ? 0.2 + 0.02 * Math.sin(u * n * Math.PI) : 0), 0.04 + v * out);
    const dirt = (1 - 0.38 * v * v - 0.12 * hash(q + seed, r)) * (val ? 0.82 : 1), c = q & 1 ? A : Bc;
    col.push(c[0] * dirt, c[1] * dirt, c[2] * dirt);
  }
  const per = (rows + 2) * 2;
  for (let q = 0; q < n; q++) for (let r = 0; r <= rows; r++) {
    const a = q * per + r * 2, b = a + 1, c = a + 2, d = a + 3;
    idx.push(a, c, b, b, c, d, a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function shopDress(b, M, geo) {
  const D = nearBuilder(b, M), P = geo.attributes.position, N = geo.attributes.normal, H = geo.attributes.hk, I = geo.index.array, cols = b.colliders;
  for (let t = 0; t + 5 < I.length; t += 3) {
    const i = I[t], k = I[t + 1], j = I[t + 2], l = I[t + 4];
    if (I[t + 3] !== i || I[t + 5] !== k || Math.abs(N.getY(i)) > 0.01 || P.getY(i) > 0.01 || P.getY(l) < 4.6 || H.getW(i) !== 0) continue; // the two triangles of a wall standing on the ground
    addContactEdge(P.getX(i), P.getZ(i), P.getX(j), P.getZ(j), 0.9, 0.48);
    const style = H.getX(i) % 8, use = Math.floor(H.getX(i) / 8), seed = H.getY(i);
    if (style >= 3 || (use >= 4.5 && use !== ARCADE)) continue;
    const nx = N.getX(i), nz = N.getZ(i), tx = nz, tz = -nx, ua = P.getX(i) * tx + P.getZ(i) * tz, ub = P.getX(j) * tx + P.getZ(j) * tz, dn = P.getX(i) * nx + P.getZ(i) * nz, ry = Math.atan2(nx, nz);
    for (let bay = Math.ceil(Math.min(ua, ub) / W - 0.02); (bay + 1) * W <= Math.max(ua, ub) + 0.1; bay++) {
      const at = (cu, out) => [tx * (bay * W + cu) + nx * (dn + out), tz * (bay * W + cu) + nz * (dn + out)];
      const [mx, mz] = at(W / 2, 0.6), h = hash(bay, dn), h2 = hash(bay + 3.3, dn * 1.7), h3 = hash(bay + 7.7, dn * 2.3);
      if (mx < B.minX - 4 || mx > B.maxX + 4 || mz < B.minZ - 4 || mz > B.maxZ + 4) continue;
      const put = (f, g, cu, cy, out, c) => { const [x, z] = at(cu, out); f(place(g, x, cy, z, ry), ...c); };
      const state = shopState(bay, seed), fv = noiseCell(Math.fround(bay * 4.1), seed + 7);
      if (state === 0) { const [wx, wz] = at(2.7, 0); addSpill(wx, wz, nx, nz, 2.4, lampOf(shopTrade(bay, seed))); }  // its light on the pavement
      put(D.p, boxGeo(W - 0.16, 0.17, 0.13), W / 2, 3.41, 0.065, BOX);                                      // shutter box
      for (const cu of [0.14, W - 0.14]) put(D.p, boxGeo(0.06, 3.0, 0.05), cu, 1.84, 0.025, BOX);           // its guides
      if (state !== 2) {
        put(D.p, boxGeo(3.5, 0.035, 0.08), 1.85, 0.35, 0.04, [0.3, 0.29, 0.27]);                            // window ledge
        put(D.m, boxGeo(1.72, 0.016, 0.34), 4.5, 0.008, 0.12, GALV);                                        // threshold
        for (const s of [-1, 1]) put(D.m, boxGeo(0.026, 0.52, 0.026), 4.5 + s * 0.075, 1.15, 0.06, GALV);   // pull handles
        const [dx, dz] = at(4.5, 0); addWear(dx, dz, nx, nz);                                               // the worn patch at the door
      } else put(D.m, boxGeo(W - 0.3, 0.05, 0.04), W / 2, 0.05, 0.03, [0.3, 0.31, 0.32]);                   // the shutter's bottom rail
      // the fascia: a tray round a lit box or a panel of tube letters, on brackets; a trough lamp over a painted board
      if (fv < 0.4 || fv >= 0.7) {
        for (const cy of [3.545, 4.095]) put(D.p, boxGeo(W - 0.64, 0.03, 0.1), W / 2, cy, 0.05, BOX);
      } else {
        put(D.p, boxGeo(W - 1.0, 0.05, 0.16), W / 2, 4.13, 0.19, BOX);
        for (const cu of [0.9, W - 0.9]) put(D.m, boxGeo(0.025, 0.025, 0.14), cu, 4.15, 0.07, GALV);
      }
      const open = !cols.some((c) => c.maxY > 3.2 && c.minY < 9 && mx > c.minX && mx < c.maxX && mz > c.minZ && mz < c.maxZ);
      if (h < 0.42) { // projecting sign: a bracket and a box lit on both faces
        const [x, z] = at(0.12, 0.5), pic = 'pic' + Math.floor(h2 * 8);
        put(D.p, boxGeo(0.09, 0.66, 0.74), 0.12, 3.02, 0.5, BOX); put(D.m, boxGeo(0.03, 0.03, 0.2), 0.12, 3.28, 0.08, GALV); put(D.m, boxGeo(0.03, 0.03, 0.2), 0.12, 2.78, 0.08, GALV);
        D.lit(pic, x + tx * 0.047, 3.02, z + tz * 0.047, 0.6, 0.56, ry + Math.PI / 2); D.lit(pic, x - tx * 0.047, 3.02, z - tz * 0.047, 0.6, 0.56, ry - Math.PI / 2);
      } else if (h > 0.62 && open) { // awning: striped cloth on two arms, sagging, a valance at its edge
        const [x, z] = at(W / 2, 0);
        b.add(D.K.paint, place(awningGeo(W - 0.5, STRIPES[Math.floor(h2 * 5)], [0.78, 0.75, 0.68], h2), x, 3.46, z, ry));
        for (const cu of [0.3, W - 0.3]) { const [ax, az] = at(cu, 0.56); D.p(place(boxGeo(0.03, 0.03, 1.13).rotateX(0.42), ax, 3.2, az, ry), ...GALV); }
      }
      if (h3 < 0.34) { // a condenser over the door on two angle brackets, its drain hose, the stain it leaves
        const cu = 4.3 + 0.4 * h2;
        put(D.P, boxGeo(0.8, 0.52, 0.34), cu, 4.4, 0.2, UNIT);
        put(D.p, boxGeo(0.44, 0.42, 0.012), cu - 0.14, 4.4, 0.376, [0.1, 0.1, 0.105]); put(D.p, boxGeo(0.2, 0.36, 0.012), cu + 0.24, 4.4, 0.376, [0.42, 0.42, 0.4]); // fan guard, louvres
        for (const s of [-1, 1]) put(D.m, boxGeo(0.03, 0.03, 0.4), cu + s * 0.3, 4.125, 0.2, GALV);
        put(D.p, boxGeo(0.022, 4.1, 0.022), W - 0.06, 2.15, 0.015, [0.62, 0.62, 0.58]);
      }
    }
  }
  spillTexture();
}
