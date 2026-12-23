// Statue Square's furniture as Central draws it: what holds the tents down, slatted benches on cast frames,
// the tall stone block as a planter, ground channels under the tent eaves, grilles in the tree pits.
// Bodies are always drawn; bolts, straps and marks are near dressing (src/hk_near.js). Only the bench adds a
// collider, the same box the shared bench had.
import * as THREE from 'three';
import { boxGeo, cylGeo, place, rodGeo, beamGeo } from './geo.js';
import { nearBuilder } from './hk_near.js';
import { leafCards } from './hk_foliage.js';

const IRON = [0.07, 0.085, 0.08], GALV = [0.55, 0.57, 0.58], CONC = [0.5, 0.49, 0.46];
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

// Bench: five seat slats and three back slats bolted to three cast frames with arms at the ends.
export function centralBench(b, M, x, z, axis, y = 0) {
  const D = nearBuilder(b, M), ax = axis === 'x', L = 1.8, ry = ax ? 0 : Math.PI / 2;
  const W = (g) => place(g, x, y, z, ry), bx = (lx, ly, lz, w, h, d, c = 0.008) => W(boxGeo(w, h, d, c).translate(lx, ly, lz));
  for (let i = 0; i < 5; i++) b.add(M.wood, bx(0, 0.45 - (i === 4 ? 0.012 : 0), -0.17 + i * 0.095, L, 0.035, 0.085, 0.01));
  for (let i = 0; i < 3; i++) b.add(M.wood, W(boxGeo(L, 0.085, 0.03, 0.01).rotateX(-0.2).translate(0, 0.6 + i * 0.1, -0.245 - i * 0.02)));
  for (const fx of [-0.8, 0, 0.8]) {
    D.P(bx(fx, 0.215, 0.19, 0.045, 0.43, 0.05), ...IRON); D.P(bx(fx, 0.415, 0, 0.045, 0.04, 0.44), ...IRON);
    D.P(W(beamGeo(fx, 0, -0.2, fx, 0.9, -0.31, 0.045, 0.05)), ...IRON);
    for (const fz of [0.19, -0.2]) { D.p(bx(fx, 0.006, fz, 0.13, 0.012, 0.1), ...IRON); D.m(bx(fx + 0.045, 0.016, fz, 0.018, 0.012, 0.018), ...GALV); D.m(bx(fx - 0.045, 0.016, fz, 0.018, 0.012, 0.018), ...GALV); }
    for (let i = 0; i < 5; i++) D.m(bx(fx, 0.47, -0.17 + i * 0.095, 0.016, 0.006, 0.016, 0), ...GALV);                      // coach bolts through every slat
    for (let i = 0; i < 3; i++) D.m(bx(fx, 0.6 + i * 0.1, -0.226 - i * 0.02, 0.016, 0.016, 0.006, 0), ...GALV);
    if (fx) { D.P(bx(fx, 0.66, -0.02, 0.05, 0.03, 0.46, 0.012), ...IRON); D.P(bx(fx, 0.54, 0.19, 0.04, 0.22, 0.04), ...IRON); }
  }
  D.mark('shade', x, z, ax ? 2.3 : 1.1, ax ? 1.1 : 2.3, 0, y + 0.014);
  D.mark('gum', x + 0.3, z + (ax ? 0.7 : 0), 1.4, 1.4, x, y + 0.009); D.mark('butts', x - (ax ? 0.5 : 0.7), z + 0.6, 0.8, 0.8, z, y + 0.01);
  b.collider(x - (ax ? L / 2 : 0.3), y, z - (ax ? 0.3 : L / 2), x + (ax ? L / 2 : 0.3), y + 0.5, z + (ax ? 0.3 : L / 2), { surface: 'wood' });
}

// What keeps a tent on the ground: cast ballast plates round each post, a ratchet strap from the eave to an
// eye in the paving, and a channel drain under each long eave. posts: [x, z]; (cx, cz): the tent's middle.
export function tentFixings(b, M, posts, y0, ph, cx, cz, e) {
  const D = nearBuilder(b, M);
  posts.forEach(([px, pz], n) => {
    for (let k = 0; k < 2; k++) { // two plates, the upper one turned, a lifting eye on top
      D.P(place(boxGeo(0.46 - k * 0.05, 0.085, 0.46 - k * 0.05, 0.02), px, y0 + 0.045 + k * 0.088, pz, k * 0.3 + hash(n) * 0.2), CONC[0] - k * 0.06, CONC[1] - k * 0.06, CONC[2] - k * 0.05);
      D.p(place(boxGeo(0.47 - k * 0.05, 0.02, 0.06), px, y0 + 0.05 + k * 0.088, pz, k * 0.3 + hash(n) * 0.2), 0.75, 0.6, 0.08);
    }
    D.m(place(new THREE.TorusGeometry(0.03, 0.007, 5, 10), px + 0.15, y0 + 0.2, pz + 0.15), ...GALV);
    const dx = Math.sign(cx - px) || 1, dz = Math.sign(cz - pz) || 1, long = e.x1 - e.x0 >= e.z1 - e.z0, ex = px + (long ? dx * 0.75 : 0), ez = pz + (long ? 0 : dz * 0.75);
    D.p(beamGeo(px, y0 + ph - 0.25, pz, ex, y0 + 0.05, ez, 0.03, 0.004), 0.8, 0.45, 0.08);                                  // strap
    D.m(place(boxGeo(0.07, 0.05, 0.035, 0.01), (px * 2 + ex) / 3, y0 + (ph - 0.25) * 0.667 + 0.02, (pz * 2 + ez) / 3), ...GALV);  // ratchet
    D.m(place(boxGeo(0.12, 0.012, 0.12), ex, y0 + 0.008, ez), ...GALV); D.m(place(new THREE.TorusGeometry(0.022, 0.006, 5, 8), ex, y0 + 0.035, ez), ...GALV);
    D.mark('shade', px, pz, 1.0, 1.0, 0, y0 + 0.014);
  });
  const long = e.x1 - e.x0 >= e.z1 - e.z0, len = long ? e.x1 - e.x0 : e.z1 - e.z0;
  for (const s of [-1, 1]) D.mark('chan', long ? cx : (s < 0 ? e.x0 - 0.25 : e.x1 + 0.25), long ? (s < 0 ? e.z0 - 0.25 : e.z1 + 0.25) : cz, 1, 0.5, long ? 0 : Math.PI / 2, y0 + 0.013, Math.floor(len));
}

// The tall block of the square as a planter: soil behind the cap, shrubs and trailing plants over the edge,
// weep pipes through the stone and the stains they and the cap's drips leave down each face.
export function blockPlanter(b, M, e, H) {
  const D = nearBuilder(b, M), card = M.cardMat(0.09, 0.17, 0.07, false), w = e.x1 - e.x0, d = e.z1 - e.z0, cx = (e.x0 + e.x1) / 2, cz = (e.z0 + e.z1) / 2;
  D.P(place(boxGeo(w - 0.5, 0.1, d - 0.5), cx, H + 0.02, cz), 0.07, 0.05, 0.035);                                              // soil
  for (let i = 0; i < 9; i++) {
    const x = e.x0 + 0.6 + hash(i * 3.1) * (w - 1.2), z = e.z0 + 0.6 + hash(i * 7.7 + 2) * (d - 1.2), r = 0.5 + 0.45 * hash(i + 9);
    b.add(card, leafCards(x, H + r * 0.55, z, r, r * 0.8, r, Math.round(260 * r), i * 2.9 + 1, 0.22, { shell: 0.55 })); // leaf cards only, dense enough to close
  }
  for (const [ax, az, bx2, bz, nx, nz] of [[e.x0, e.z0, e.x1, e.z0, 0, -1], [e.x1, e.z0, e.x1, e.z1, 1, 0], [e.x1, e.z1, e.x0, e.z1, 0, 1], [e.x0, e.z1, e.x0, e.z0, -1, 0]]) {
    const len = Math.hypot(bx2 - ax, bz - az), ry = Math.atan2(nx, nz);
    for (let t = 0.4; t < len; t += 0.5) { // trailing growth over the cap, longer in places
      const x = ax + (bx2 - ax) * t / len, z = az + (bz - az) * t / len, k = hash(t * 9 + ax + nz);
      if (k > 0.2) b.add(card, leafCards(x + nx * 0.1, H - 0.05 - k * 0.35, z + nz * 0.1, nx ? 0.14 : 0.45, 0.3 + k * 0.55, nx ? 0.45 : 0.14, 34, t * 3 + ax, 0.2, { droop: 1.4, shell: 0.2 }));
    }
    for (let t = 0.9; t < len - 0.4; t += 1.6) { // weep pipes and their stains; the cap's drip line between them
      const x = ax + (bx2 - ax) * t / len + nx * 0.03, z = az + (bz - az) * t / len + nz * 0.03;
      D.m(place(cylGeo(0.022, 0.022, 0.1, 7).rotateX(Math.PI / 2), x, H - 0.75, z, ry), ...GALV);
      D.mark('drip', x + nx * 0.012, z + nz * 0.012, 0.34, 0, ry, H - 0.75 - 0.72, 1, 1.4);
    }
    D.mark('drip', (ax + bx2) / 2 + nx * 0.045, (az + bz) / 2 + nz * 0.045, 1.0, 0, ry, H - 0.2 - 0.55, Math.floor(len), 1.1);
    D.mark('shade', (ax + bx2) / 2 + nx * 0.1, (az + bz) / 2 + nz * 0.1, nx ? 1.1 : len + 0.8, nx ? len + 0.8 : 1.1, 0, 0.014);
  }
}

// Tree pit: a cast grille over the soil round the stem, bolted at its corners, leaf litter against the kerb.
export function treePit(b, M, x, z, y, s) {
  const D = nearBuilder(b, M);
  D.mark('grille', x, z, s, s, 0, y + 0.014);
  for (const [ox, oz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) D.m(place(cylGeo(0.014, 0.014, 0.012, 6), x + ox * (s / 2 - 0.07), y + 0.02, z + oz * (s / 2 - 0.07)), ...GALV);
  D.mark('leaf1', x + 0.2, z - 0.15, s * 0.8, s * 0.8, 1.1, y + 0.018);
  for (let i = 0; i < 3; i++) D.mark('leaf' + (i & 1), x + (hash(x + i) - 0.5) * 3.4, z + (hash(z + i * 3) - 0.5) * 3.4, 1.0, 1.0, i * 2.1, y - 0.42 + 0.015);
}
