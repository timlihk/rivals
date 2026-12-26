// Iron Bridge, the river banks. Each bank is built in steps down to the water, as a town river is:
//   west   rock armour at the waterline, a paved towpath, a masonry retaining wall with buttresses, a planted slope
//   east   a quay: a vertical wall standing in the water, a working apron with bollards and stores, boats alongside
// Wing walls carry the approach embankments to the abutments. Beyond the top of the slope the rolling ground runs
// to the horizon as before (bankHeight). The waterline stays at |x| = SHORE.edge, where the water draws its foam
// collar (SURFACE.shoreline.bridgeBankX); rocks, reeds and hulls break the line, not the ground.
// Visual only: nothing here has a collider (the play area ends at the bridge), and placement is a fixed function
// of position, so host and guest see the same banks.
import * as THREE from 'three';
import { boxGeo, cylGeo, place } from './geo.js';
import { Noise2D } from './textures.js';
import { tint } from './material_tint.js';
import { bankWoods } from './bridge_banks.js';
import { bridgeFull, bridgeLite } from './bridge_tier.js';
import { bankFlora, cardTree } from './bridge_flora.js';
import { quayBoats } from './bridge_boats.js';

export const SHORE = Object.freeze({
  waterY: -14, edge: 41.2, bed: 39, top: 60, wing: 14.8, run: 260,     // m; `wing`: |z| of the embankment's wing walls
  toe: 46, pathY: -11.8, quayY: -11.6, wall: 50, wallT: 0.6, wallTop: -7.2, buttress: 9,
  rocks: { reach: 160, every: 0.8, from: 40.3, to: 45.6, size: [0.28, 0.85] },
  lamps: { every: 40, from: 34, to: 200, h: 5.5, x: 49 }, bollards: { every: 11, x: 42.4 },
});
const S = SHORE, sm = THREE.MathUtils.smoothstep, lerp = THREE.MathUtils.lerp;
const hash = (x, z, k) => { const s = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };

const noise = new Noise2D(77);
// ax: distance from the river centre line. The far ground: low rolling land and a flat embankment carrying the
// approach road. (Nearer than SHORE.top the stepped banks below take over.)
export function bankHeight(ax, z) {
  const slope = sm(ax, 41, 60);
  const roll = Math.max(0, noise.fbm(ax / 70, z / 70, 32, 4) - 0.42) * 14 * sm(ax, 70, 110);
  const rough = (noise.get(ax / 3.1, z / 3.1, 255) - 0.5) * 0.5 * slope * (1 - sm(ax, 54, 59));
  const bank = -15 + 15.2 * slope + roll + rough;
  const road = (1 - sm(Math.abs(z), 14, 24)) * sm(ax, 40, 41.5);
  return lerp(bank, -0.4, road);
}
// The far ground's height in world coordinates (the west bank is the east one turned half round).
export const farGround = (x, z) => bankHeight(Math.abs(x), x < 0 ? -z : z);

// The stepped bank: height at ax (m from the centre line) and world z on one side (-1 west, 1 east).
export function shoreHeight(side, ax, z) {
  if (ax >= S.wall) { // the planted slope from the retaining wall's top to the land
    const t = Math.min(1, (ax - S.wall) / (S.top - S.wall)), top = farGround(side * S.top, z);
    return lerp(S.wallTop, top, t * t * (3 - 2 * t)) + (noise.get(ax / 2.3, z / 2.3 + side * 40, 255) - 0.5) * 0.7 * Math.sin(Math.PI * t);
  }
  if (side > 0) return ax < S.edge ? -15.6 : S.quayY;
  if (ax >= S.toe) return S.pathY + (noise.get(ax / 5, z / 5, 255) - 0.5) * 0.05;
  if (ax < S.edge) return S.waterY - 0.15 - (S.edge - ax) * 0.65;
  const t = (ax - S.edge) / (S.toe - S.edge); // rock armour
  return lerp(S.waterY - 0.15, S.pathY, t * t * (3 - 2 * t)) + (noise.get(ax / 1.7, z / 1.7, 255) - 0.5) * 0.5 * Math.sin(Math.PI * t);
}

function farTerrain(x0, x1, z0, z1, sx, sz, side) {
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, Math.round((x1 - x0) / sx), Math.round((z1 - z0) / sz));
  g.rotateX(-Math.PI / 2);
  g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    p.setY(i, bankHeight(x, z));
    uv.setXY(i, x, -z);
  }
  if (side < 0) g.rotateY(Math.PI);
  g.computeVertexNormals();
  return g;
}
// A strip of the stepped bank between ax = x0..x1 and world z = z0..z1, in world coordinates.
export function strip(side, x0, x1, z0, z1, nx, nz) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const ax = x0 + (x1 - x0) * i / nx, z = z0 + (z1 - z0) * j / nz;
    pos.push(side * ax, shoreHeight(side, ax, z), z); uv.push(side * ax, -z);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, c = a + nx + 1;
    if (side > 0) idx.push(a, c, a + 1, a + 1, c, c + 1); else idx.push(a, a + 1, c, a + 1, c + 1, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Rock armour: angular blocks tipped along the west waterline, flat shaded, in one geometry.
const ICO = new THREE.IcosahedronGeometry(1, 0).attributes.position.array; // 20 faces, not indexed
export function rockArmour(zs) {
  const R = S.rocks, pos = [], nor = [], uv = [];
  for (const [z0, z1] of zs) for (let z = z0; z < z1; z += R.every) {
    const n = Math.round(z * 10), ax = lerp(R.from, R.to, hash(n, 1, 1)), r = lerp(R.size[0], R.size[1], hash(n, 2, 1) ** 2), y = shoreHeight(-1, ax, z) + r * 0.15;
    const a = hash(n, 3, 1) * 6.283, ca = Math.cos(a), sa = Math.sin(a), sq = 0.45 + 0.4 * hash(n, 4, 1), P = [];
    for (let i = 0; i < ICO.length; i += 3) {
      const k = 0.72 + 0.5 * hash(Math.round(ICO[i] * 9) + n, Math.round(ICO[i + 1] * 9), Math.round(ICO[i + 2] * 9));
      const x = ICO[i] * k * r, yy = ICO[i + 1] * k * r * sq, zz = ICO[i + 2] * k * r * (0.7 + 0.5 * hash(n, 5, 1));
      P.push(-ax + x * ca - zz * sa, y + yy, z + x * sa + zz * ca);
    }
    for (let t = 0; t < P.length; t += 9) {
      const e1 = [P[t + 3] - P[t], P[t + 4] - P[t + 1], P[t + 5] - P[t + 2]], e2 = [P[t + 6] - P[t], P[t + 7] - P[t + 1], P[t + 8] - P[t + 2]];
      const nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0], l = Math.hypot(nx, ny, nz) || 1;
      for (let v = 0; v < 9; v += 3) { pos.push(P[t + v], P[t + v + 1], P[t + v + 2]); nor.push(nx / l, ny / l, nz / l); uv.push(P[t + v] + P[t + v + 1], P[t + v + 2] + P[t + v + 1] * 0.5); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

// A lamp column of the towpath and the quay: a tapered pole with a short arm over the path.
function pathLamp(b, M, x, z, y, toRiver) {
  const pole = M.paint(0.52, 0.54, 0.55), h = S.lamps.h;
  b.add(pole, place(cylGeo(0.05, 0.09, h, 8), x, y + h / 2, z));
  b.add(pole, place(boxGeo(0.9, 0.06, 0.08), x + toRiver * 0.4, y + h, z));
  b.add(pole, place(boxGeo(0.5, 0.1, 0.2, 0.03), x + toRiver * 0.85, y + h - 0.03, z));
}

// Walls, paving and furniture of one bank along one run of the river (z0..z1, both of one sign).
function steppedBank(b, M, mats, side, z0, z1) {
  const len = z1 - z0, zc = (z0 + z1) / 2, nz = Math.round(len / 2.5), wallH = S.wallTop - S.pathY + 0.6;
  b.add(mats.grass, strip(side, S.wall + S.wallT / 2, S.top, z0, z1, 8, nz));
  if (side < 0) {
    b.add(mats.rock, strip(side, S.bed, S.toe, z0, z1, 9, nz));
    b.add(M.wall, strip(side, S.toe, S.wall, z0, z1, 2, Math.round(len / 5)));
  } else {
    b.add(M.wall, strip(side, S.edge + 0.3, S.wall, z0, z1, 3, Math.round(len / 5)));
    b.add(M.wall, place(boxGeo(0.8, S.quayY + 16.2, len, 0.04), side * (S.edge + 0.4), (S.quayY - 16.2) / 2 + 0.1, zc));   // quay wall, standing in the water
    b.add(mats.kerb, place(boxGeo(1.0, 0.22, len, 0.03), side * (S.edge + 0.45), S.quayY + 0.11, zc));                  // its coping
    for (let z = z0 + 3; z < z1 && Math.abs(z) < S.lamps.to; z += S.bollards.every) b.add(M.steel, place(cylGeo(0.2, 0.15, 0.5, 10), side * S.bollards.x, S.quayY + 0.25, z));
  }
  // the retaining wall under the slope: a battered face with a coping and a buttress every few metres
  b.add(M.wall, place(boxGeo(S.wallT, wallH, len, 0.03), side * S.wall, S.wallTop - wallH / 2, zc));
  b.add(mats.kerb, place(boxGeo(S.wallT + 0.25, 0.2, len, 0.03), side * S.wall, S.wallTop + 0.1, zc));
  for (let z = z0 + 2; z < z1 - 1; z += S.buttress) b.add(M.wall, place(boxGeo(0.55, wallH - 0.5, 0.8, 0.05), side * (S.wall - S.wallT / 2 - 0.2), S.wallTop - 0.5 - (wallH - 0.5) / 2, z));
  const s = Math.sign(zc), y = side < 0 ? S.pathY : S.quayY;
  for (let z = S.lamps.from; z < S.lamps.to; z += S.lamps.every) pathLamp(b, M, side * S.lamps.x, s * z, y, -side);
}

// Stores on the quay apron: timber baulks, crates and a stack of pallets (plain boxes in materials already drawn).
function quayStores(b, M) {
  const y = S.quayY, put = (mat, x, z, w, h, d, up = 0, c = 0.02) => b.add(mat, place(boxGeo(w, h, d, c), x, y + up + h / 2, z));
  for (const [z, n] of [[28, 3], [-52, 2], [86, 3]]) for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) put(M.wood, 46.6 + j * 0.3 + i * 0.15, z, 0.3, 0.3, 6.5, i * 0.3);
  for (const [x, z, k] of [[45.2, 40, 1.2], [46.5, 40.6, 1.0], [45.4, 41.5, 0.9], [47.4, -30, 1.3], [46.1, -31.2, 1.1], [45, -75, 1.2], [46.4, -74.4, 1.0], [45.7, -75, 0.8]]) put(M.wood, x, z, k, k, k, k < 0.85 ? 1.2 : 0);
  for (const z of [62, -100, 118]) for (let i = 0; i < 5; i++) put(M.wood, 47.2, z, 1.2, 0.14, 1.0, i * 0.15, 0.005);
}

export function riverBanks(b, M) {
  const rock = tint(M.wall, 0.5, 0.49, 0.46), grass = tint(M.sand, 0.36, 0.41, 0.24), kerb = tint(M.wall, 0.86, 0.85, 0.82);
  const mats = { rock, grass, kerb };
  for (const s of [-1, 1]) {
    for (const [z0, z1] of [[S.wing, S.run], [-S.run, -S.wing]]) steppedBank(b, M, mats, s, z0, z1);
    for (const zz of [-1, 1]) b.add(M.wall, place(boxGeo(S.top + 0.5 - 41, 15.4, 1.4, 0.04), s * (41 + S.top + 0.5) / 2, -7.77, zz * (S.wing - 0.7))); // wing walls of the embankment
    b.add(grass, farTerrain(60, 240, -260, 260, 5, 5, s));
    b.add(grass, farTerrain(240, 700, -700, 700, 25, 25, s)); // coarse far ground to the horizon
    b.add(grass, farTerrain(60, 240, 260, 700, 15, 22, s));
    b.add(grass, farTerrain(60, 240, -700, -260, 15, 22, s));
    b.add(grass, farTerrain(39, 60, 260, 700, 7, 22, s));     // the plain slope beyond the stepped banks
    b.add(grass, farTerrain(39, 60, -700, -260, 7, 22, s));
    // approach road and abutment
    b.add(tint(M.asphalt, 1.16, 1.15, 1.13), place(boxGeo(200, 0.3, 26), s * 132, -0.15, 0)); // the deck's own weathered asphalt, flush with the deck at x = 32
    b.add(M.wall, place(boxGeo(5, 15, 30, 0.1), s * 38.5, -7.6, 0));
    for (const zz of [-1, 1]) b.add(M.wall, place(boxGeo(27.5, 1.14, 0.5, 0.05), s * 46.25, 0.5, zz * 13.2)); // parapets, from the guard rail to x = 60
  }
  b.add(bridgeFull(rock, false), rockArmour([[S.wing + 0.5, S.rocks.reach], [-S.rocks.reach, -S.wing - 0.5]]));
  quayStores(b, M);
  quayBoats({ add: (mat, geo) => b.add(bridgeFull(mat, false), geo) }, M, S); // desktop tiers
  // woods on the far ground: leaf-card trees near the bridge on the desktop tiers, rounded crowns elsewhere
  const clump = (ax, z) => noise.fbm(ax / 90 + 7.3, z / 90 + 2.1, 32, 3) * 1.9;
  bankWoods(b, M, rock, (ax, z, side) => bankHeight(ax, side < 0 ? -z : z), clump, { lite: cardTree, liteLeaf: bridgeLite, liteBark: bridgeLite });
  bankFlora(b, { clump, groundAt: farGround, shoreHeight, shore: S });
}
