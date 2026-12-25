// Backdrop of Hillside School (outside the play area, built into the far builder: no shadow casting):
// the wooded hill rising north behind the top terrace, the slope falling south to the sea, the sea plane,
// a few islands on the horizon and invented neighbour blocks either side. The terrain meets the play rect
// at the height of the terrace beside it, so the edges read as more hillside, not a cliff.
import * as THREE from 'three';
import { FacadeBatch } from './hk_facade.js';
import { STYLE } from './hk_config.js';
import { SC_BACK, SC_PLAY, SC_BAND, SC_Y } from './school_config.js';
import { hillHouses, roadWall, hazeRidges } from './school_hillside.js';

const smooth = (t) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };
const easeOut = (t) => { const u = Math.min(1, Math.max(0, t)); return 1 - (1 - u) * (1 - u); };
const tmp = new THREE.Color();
// Vertex colours are linear: the config gives sRGB values.
const lin = (c) => { tmp.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace); return [tmp.r, tmp.g, tmp.b]; };

// Terrace height of the play area at z (the band that z falls in).
function terraceY(z) {
  if (z < SC_BAND.N[1]) return SC_Y.top;
  if (z < SC_BAND.M[1]) return SC_Y.mid;
  if (z < SC_BAND.S1[1]) return SC_Y.court;
  return SC_Y.low;
}

// Smooth value noise from a few sines (deterministic, no texture).
const ripple = (x, z) => Math.sin(x * 0.021 + z * 0.013) * 0.6 + Math.sin(x * 0.047 - z * 0.031 + 1.3) * 0.3 + Math.sin(z * 0.071 + 2.1) * 0.15;

// Terrain height at (x, z): hill to the north, slope to the sea in the south, play-edge height at the rect.
export function backdropHeight(x, z) {
  const B = SC_BACK, { minX, maxX, minZ, maxZ } = SC_PLAY;
  const dx = Math.max(minX - x, 0, x - maxX), dz = Math.max(minZ - z, 0, z - maxZ), d = Math.hypot(dx, dz);
  let base;
  if (z < minZ) base = SC_Y.top + (B.hillTop - SC_Y.top) * smooth(dz / B.hillR);
  else if (z > maxZ) base = SC_Y.low + (B.seaY - 6 - SC_Y.low) * easeOut(dz / B.shoreRun);
  else base = terraceY(z);
  if (z >= minZ && z <= maxZ) base += (z < 0 ? 1 : -1) * Math.min(dx * 0.12, 18);   // slope continues sideways
  return base + ripple(x, z) * (B.bump + B.bumpFar * smooth(d / 400)) * smooth(d / 24);
}

function terrainColour(h, slope, x, z) {
  const C = SC_BACK.colours, n = 0.5 + 0.5 * Math.sin(x * 0.09 + z * 0.07);
  if (h < SC_BACK.seaY + 3) return C.shore;
  // cut slopes: the steep ground just above the hill road and behind the houses is sprayed concrete
  const [px0, px1, zf, hw] = SC_BACK.paths[0], dz = zf(x) - z;
  if (slope > 0.42 && ((x > px0 && x < px1 && dz > hw && dz < hw + 16) || SC_BACK.houses.some(([hx, hz, w, d]) => Math.abs(x - hx) < w / 2 + 8 && hz - z > d / 2 - 2 && hz - z < d / 2 + 14))) return [0.66, 0.55, 0.48];
  const g = n > 0.5 ? C.grass : C.scrub;
  const k = smooth((slope - 0.55) / 0.5);
  return [g[0] + (C.rock[0] - g[0]) * k, g[1] + (C.rock[1] - g[1]) * k, g[2] + (C.rock[2] - g[2]) * k];
}

function terrain() {
  const G = SC_BACK.grid, { minX, maxX, minZ, maxZ } = SC_PLAY, pos = [], col = [], idx = [];
  for (let j = 0; j <= G.nz; j++) for (let i = 0; i <= G.nx; i++) {
    const x = G.x0 + i * G.step, z = G.z0 + j * G.step, h = backdropHeight(x, z);
    const sl = Math.hypot(backdropHeight(x + 2, z) - h, backdropHeight(x, z + 2) - h) / 2;
    pos.push(x, h, z); col.push(...lin(terrainColour(h, sl, x, z)));
  }
  const W = G.nx + 1;
  for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) {
    const cx = G.x0 + (i + 0.5) * G.step, cz = G.z0 + (j + 0.5) * G.step;
    if (cx > minX && cx < maxX && cz > minZ && cz < maxZ) continue;
    const a = j * W + i, b2 = a + 1, c = a + W, d = c + 1;
    idx.push(a, c, b2, b2, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// A low island: a squashed dome of rings with a pale shore band.
function island([x, z, rx, rz, h, rot]) {
  const rings = 5, seg = 18, pos = [], col = [], idx = [], C = SC_BACK.colours, y0 = SC_BACK.seaY - 4;
  const cr = Math.cos(rot), sr = Math.sin(rot);
  pos.push(x, y0 + h, z); col.push(...lin(C.scrub));
  for (let r = 1; r <= rings; r++) {
    const t = r / rings, hh = y0 + h * (1 - t * t) * (1 + 0.08 * Math.sin(r * 2.3));
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * Math.PI * 2, w = 1 + 0.12 * Math.sin(a * 3 + r), u = Math.cos(a) * rx * t * w, v = Math.sin(a) * rz * t * w;
      pos.push(x + u * cr - v * sr, hh, z + u * sr + v * cr);
      col.push(...lin(r === rings ? C.shore : r === rings - 1 ? C.rock : C.grass));
    }
  }
  for (let k = 0; k < seg; k++) idx.push(0, 1 + ((k + 1) % seg), 1 + k);
  for (let r = 1; r < rings; r++) for (let k = 0; k < seg; k++) {
    const a = 1 + (r - 1) * seg + k, b2 = 1 + (r - 1) * seg + ((k + 1) % seg), c = a + seg, d = b2 + seg;
    idx.push(a, b2, c, b2, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Neighbour residential blocks: a slab with a taller core projecting on two faces, a podium, a roof tank;
// and lower houses stepping up the hill behind the school, each a pair of offset boxes.
// Relief of a neighbour block: where its bays stand (share of the width from the middle), their width (share)
// and depth, the end wings, a storey, and how far the parapet stands out.
export const SC_TOWER = Object.freeze({ bayAt: 0.34, bayW: 0.2, bayOut: 1.8, wingOut: 2.2, wingD: 0.5, floor: 2.9, parapet: 0.7 });
function towers(far, P) {
  const fb = new FacadeBatch(), B = SC_BACK;
  const box = (x, z, w, d, y0, y1, c, style, seed, fh = 2.9) => {
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, pts = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    for (let k = 0; k < 4; k++) { const p = pts[k], q = pts[(k + 1) % 4]; fb.wall(p[0], p[1], q[0], q[1], y0, y1, c, [style, seed, fh, y0]); }
    fb.cap(pts, y1, true, [c[0] * 0.7, c[1] * 0.7, c[2] * 0.7], [STYLE.roof, seed, fh, y0]);
  };
  const foot = (x, z, w, d) => Math.min(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => backdropHeight(x + (u * w) / 2, z + (v * d) / 2))) - 1;
  B.towers.forEach(([x, z, w, d, h], i) => {
    const y0 = foot(x, z, w + 8, d + 8), c = B.towerColours[i % B.towerColours.length], k = [c[0] * 0.82, c[1] * 0.82, c[2] * 0.84];
    box(x, z, w + 8, d + 8, y0, y0 + 7, k, STYLE.stone, i * 3.1, 3.5);
    box(x, z, w, d, y0 + 7, y0 + h, c, STYLE.punched, i * 7.3);
    box(x, z, w * 0.36, d + 3.2, y0 + 7, y0 + h + 4.5, k, STYLE.ribbon, i * 5.7);
    box(x + w * 0.22, z, 4.5, 4.5, y0 + h, y0 + h + 7.5, k, STYLE.stone, i);
    // round 4 props pass: the slab was one flat face of windows. Bays step out of both long faces either side of
    // the core (one a floor shorter), a wing closes each end, and a parapet runs round the roof.
    const T = SC_TOWER, lit = [c[0] * 0.93, c[1] * 0.93, c[2] * 0.94];
    for (const u of [-1, 1]) for (const v of [-1, 1]) {
      box(x + u * w * T.bayAt, z + v * (d / 2 + T.bayOut / 2), w * T.bayW, T.bayOut, y0 + 7, y0 + h - (u * v > 0 ? T.floor : 0), lit, STYLE.punched, i * 7.3 + u + 2 * v);
    }
    for (const u of [-1, 1]) box(x + u * (w / 2 + T.wingOut / 2), z, T.wingOut, d * T.wingD, y0 + 7, y0 + h - 2 * T.floor, k, STYLE.ribbon, i * 2.3 + u);
    box(x, z, w + T.parapet, d + T.parapet, y0 + h - 0.05, y0 + h + 1.1, k, STYLE.stone, i * 1.9);
  });
  B.houses.forEach(([x, z, w, d, n], i) => {
    const y0 = foot(x, z, w, d), c = B.towerColours[(i + 1) % B.towerColours.length];
    box(x, z, w, d, y0, y0 + 1 + n * 3.1, c, STYLE.ribbon, i * 4.3, 3.1);
    box(x + w * 0.2, z - d * 0.3, w * 0.6, d * 0.6, y0, y0 + 4.1 + n * 3.1, [c[0] * 0.9, c[1] * 0.9, c[2] * 0.9], STYLE.punched, i * 2.9, 3.1);
  });
  if (!fb.empty) far.add(P.facade, fb.build());
}

// The road that climbs the hill behind the school and the footpath off it: ribbons laid on the terrain.
function paths(far, P) {
  const pos = [], col = [], idx = [], C = lin([0.50, 0.47, 0.42]);
  for (const [x0, x1, zf, w] of SC_BACK.paths) {
    const base = pos.length / 3;
    let n = 0;
    for (let x = x0; x <= x1; x += 6, n++) {
      const z = zf(x), dz = (zf(x + 1) - z), l = Math.hypot(1, dz), ox = (-dz / l) * w, oz = (1 / l) * w;
      for (const s of [-1, 1]) { const px = x + s * ox, pz = z + s * oz; pos.push(px, backdropHeight(px, pz) + 0.5, pz); col.push(...C); }
    }
    for (let i = 0; i < n - 1; i++) { const a = base + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  far.add(P.hill, g);
}

function hillTrees(foliage) {
  const st = SC_BACK.slopeTreeStep, { minX, maxX, minZ, maxZ } = SC_PLAY, rnd = foliage.rnd;
  const out = (x, z, m) => Math.max(minX - x, x - maxX, minZ - z, z - maxZ) > m;
  const clear = (x, z) => !SC_BACK.towers.concat(SC_BACK.houses).some(([tx, tz, w, d]) => Math.abs(x - tx) < w / 2 + 8 && Math.abs(z - tz) < d / 2 + 8)
    && !SC_BACK.paths.some(([x0, x1, zf, w]) => x > x0 && x < x1 && Math.abs(z - zf(x)) < w + 3);
  for (let z = -300; z <= 260; z += st) for (let x = -320; x <= 320; x += st) {
    const jx = x + 5 * Math.sin(z * 1.7 + x), jz = z + 5 * Math.cos(x * 1.3 - z);
    if (!out(jx, jz, 5)) continue;
    const h = backdropHeight(jx, jz);
    if (h < SC_BACK.seaY + 4 || !clear(jx, jz) || (jx > 22 && jx < 70 && jz > 44 && jz < 58)) continue;   // a gap in the shore trees past the east end of the pool deck: a figure at the rail stands against the hazed far shore, not a dark crown
    foliage.add(out(jx, jz, 30) ? 'hill' : 'broad', jx, h - 0.3, jz, 0.9 + 0.5 * ((Math.abs(jx * 13 + jz * 7) % 10) / 10), jx * 0.37);
  }
  // the slope just beyond the boundary: scrub, long grass and a second, denser rank of crowns
  for (let i = 0; i < 2600; i++) {
    const x = minX - 34 + rnd() * (maxX - minX + 68), z = minZ - 34 + rnd() * (maxZ - minZ + 68), r = rnd();
    if (!out(x, z, 0.6) || !clear(x, z)) continue;
    const y = backdropHeight(x, z);
    if (r < 0.1) foliage.add('shrub', x, y, z, 1 + rnd(), 0);
    else if (r < 0.16 && out(x, z, 4)) { const sz = 0.5 * rnd(); if (!(x > 20 && x < 70 && z > 44 && z < 60)) foliage.add('hill', x, y, z, sz, 0); }   // the same gap past the pool deck
    else foliage.F.grass(x, y, z, 0.4 + rnd() * 0.7, 0.9 + rnd() * 0.5, rnd, 0.85);
  }
}

export function buildBackdrop(far, P, M, foliage) {
  const B = SC_BACK;
  P.hill.userData.seabed = true;
  far.add(P.hill, terrain());
  for (const isl of B.islands) far.add(P.hill, island(isl));
  const sea = new THREE.PlaneGeometry(B.seaSize, B.seaSize);
  sea.rotateX(-Math.PI / 2);
  sea.translate(0, B.seaY, B.seaSize / 2 - 200);
  P.sea.userData.sea = { ...SC_PLAY, y: SC_Y.low };
  far.add(P.sea, sea);
  towers(far, P);
  paths(far, P);
  hillHouses(far, P, backdropHeight);
  roadWall(far, P, backdropHeight);
  hazeRidges(far, P, lin);
  hillTrees(foliage);
}
