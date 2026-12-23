// Statue Square (the east half of the play area) from its OpenStreetMap features: the weather shelters
// (building=roof with roof:shape=gabled), the pools (natural=water, some on the raised basins mapped as
// low buildings), the planting beds, and the station entrance pavilion (building=transportation). Benches
// under the shelters and the shrubs on the beds are not in the data: they are the square's usual furniture.
import { hkData, BF, extent, pointInPoly, polyArea } from './hk_data.js';
import { lookOf } from './hk_look.js';
import { addRoof } from './hk_roof.js';
import { centralMaterial, addCladding } from './hk_cladding.js';
import { FacadeBatch, STYLE } from './hk_facade.js';
import { flatPoly, flatPaint, hkTint as tint } from './hk_geo.js';
import { signFace } from './hk_signs.js';
import { bench } from './props_street.js';
import { HK_BOUNDS, HK_SQUARE, HK_FURNITURE } from './hk_config.js';
import * as THREE from 'three';
import { place, rodGeo, boxGeo, cylGeo } from './geo.js';
import { lumpy } from './hk_trees.js';
import { leafCards } from './hk_foliage.js';
import { centralBench, tentFixings, blockPlanter } from './hk_plaza.js';
import { addContactDisc, addContactEdge, spillTexture } from './hk_spill.js';

const centre = (pts) => { const e = extent(pts); return [(e.x0 + e.x1) / 2, (e.z0 + e.z1) / 2]; };
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

const tagExtra = (m) => { if (m.userData) m.userData.hkExtra = true; return m; }; // meshes a tier may hide (src/hk_frame.js)
export function squareMaterials(M) {
  return {
    steel: M.paint(0.34, 0.36, 0.37), rim: tint(M.stone, 0.86, 0.84, 0.8), grass: M.grassMat ? M.grassMat(0.15, 0.27, 0.1) : flatPaint(M, 0.16, 0.3, 0.12, 0.95),
    soil: flatPaint(M, 0.2, 0.15, 0.11, 1), shrub: M.leafMat ? M.leafMat(0.1, 0.2, 0.08) : flatPaint(M, 0.1, 0.22, 0.1, 0.9), frame: tagExtra(M.paint(0.341, 0.361, 0.371)), fabric: tagExtra(flatPaint(M, 0.78, 0.77, 0.72, 0.85)), shrubCard: M.cardMat ? M.cardMat(0.17, 0.33, 0.13, false) : null, shutter: M.paint(0.5, 0.52, 0.53),
    bed: tint(M.stone, 0.78, 0.77, 0.74), core: M.paint(0.16, 0.17, 0.18),
  };
}

// Cloth between the rafters: every roof slope is cut into a grid that hangs a little in each 1.5 m bay; its
// eave, ridge and hips stay where the frame holds them.
const SAG = { bay: 1.5, depth: 0.085, cuts: 4, rows: 3 };
export function sagging(fb) {
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  return {
    cap: (...a) => fb.cap(...a), capH: (...a) => fb.capH(...a),
    face(p, c, s, out) {
      const ys = p.map((q) => q[1]), rise = Math.max(...ys) - Math.min(...ys), run = Math.hypot(p[2][0] - p[1][0], p[2][2] - p[1][2]);
      if (rise < 0.2 || run < 0.5 || p.length !== 4 || p[0][1] !== p[1][1]) { fb.face(p, c, s, out); return; }  // gable ends and flats stay plain
      const q = p.length === 4 ? p : [p[0], p[1], p[2], p[2]], bays = Math.max(1, Math.round(Math.hypot(p[1][0] - p[0][0], p[1][2] - p[0][2]) / SAG.bay)), nu = bays * SAG.cuts;
      const at = (i, j) => {
        const u = i / nu, v = Math.min(1, Math.max(0, j / SAG.rows)), w = lerp(lerp(q[0], q[1], u), lerp(q[3], q[2], u), v);
        return [w[0], w[1] - SAG.depth * Math.abs(Math.sin(Math.PI * u * bays)) * Math.sin(Math.PI * v) ** 0.8, w[2]];
      };
      // smooth normals from the hanging surface itself, so the scallops shade as cloth and not as facets
      const up = out[1] >= 0 ? 1 : -1, base = fb.pos.length / 3;
      for (let j = 0; j <= SAG.rows; j++) for (let i = 0; i <= nu; i++) {
        const P = at(i, j), a = at(i + 0.25, j), b0 = at(i - 0.25, j), c1 = at(i, j + 0.25), c0 = at(i, j - 0.25);
        const ax = a[0] - b0[0], ay = a[1] - b0[1], az = a[2] - b0[2], bx = c1[0] - c0[0], by = c1[1] - c0[1], bz = c1[2] - c0[2];
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const L = Math.hypot(nx, ny, nz) || 1, f = (ny >= 0 ? 1 : -1) * up / L;
        fb._v(P[0], P[1], P[2], nx * f, ny * f, nz * f, c, s);
      }
      const flip = (() => { const A = at(0, 0), B = at(1, 0), C = at(0, 1); return ((B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2])) * up < 0; })();
      for (let j = 0; j < SAG.rows; j++) for (let i = 0; i < nu; i++) {
        const k = base + j * (nu + 1) + i, m = k + nu + 1;
        if (flip) fb.idx.push(k, m + 1, k + 1, k, m, m + 1); else fb.idx.push(k, k + 1, m + 1, k, m + 1, m);
      }
    },
  };
}

// Weather shelter: the mapped roof on steel posts, with a bench under it.
function shelter(b, M, mat, r, fb, D) {
  const look = lookOf(r), y = r.h - (look.roof.h || 0), rs = [STYLE.roof, 77, 3, 0];
  const e = extent(r.pts), c = centre(r.pts);
  const basin = D.buildings.find((x) => x.h < 2 && pointInPoly(x.pts, c[0], c[1]));
  const y0 = basin ? basin.h : 0;
  fb.prism(r.pts, y - 0.16, y, look.roof.colour, rs, null); // fascia and soffit
  addRoof(M.hkCentral ? sagging(fb) : fb, r.pts, y, { ...look, s: [look.s[0], 77, look.s[2], look.s[3]] }, look.roof.colour); // 77: stretched fabric (src/hk_cladding.js)
  const inset = (p) => {
    const dx = c[0] - p[0], dz = c[1] - p[1], d = Math.hypot(dx, dz) || 1;
    return [p[0] + (dx / d) * 0.22, p[1] + (dz / d) * 0.22];
  };
  const posts = [];
  for (let i = 0; i < r.pts.length; i++) {
    const p = inset(r.pts[i]), q = inset(r.pts[(i + 1) % r.pts.length]), L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    posts.push(p);
    const n = Math.floor(L / HK_SQUARE.postStep);
    for (let k = 1; k <= n; k++) posts.push([p[0] + (q[0] - p[0]) * k / (n + 1), p[1] + (q[1] - p[1]) * k / (n + 1)]);
  }
  const ph = Math.max(0.5, y - 0.16 - y0);
  for (const [x, z] of posts) {
    b.box(mat.steel, x, y0 + ph / 2, z, 0.14, ph, 0.14, { surface: 'metal' });
    if (M.hkCentral && y0 < 0.2) addContactDisc(x, z, 0.72, 0.52);
  }
  if (M.hkCentral) { // the frame a tent like this stands on: eave and ridge tubes, knee braces, base plates, a valance
    const ye = y - 0.22, T = 0.035;
    for (let i = 0; i < r.pts.length; i++) {
      const [ax, az] = inset(r.pts[i]), [bx, bz] = inset(r.pts[(i + 1) % r.pts.length]), len = Math.hypot(bx - ax, bz - az);
      b.add(mat.frame, rodGeo(ax, ye, az, bx, ye, bz, T, 6));
      b.add(mat.fabric, place(boxGeo(len, 0.32, 0.015), (ax + bx) / 2, ye - 0.14, (az + bz) / 2, Math.atan2(-(bz - az), bx - ax)));   // valance
      for (let k = 1; k < len / 1.5; k++) { // rafters under the cloth
        const t = k * 1.5 / len, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        const mx = (x + c[0]) / 2, mz = (z + c[1]) / 2; // not where a mapped lamp post comes up through the cloth
        if (HK_FURNITURE.lamps.some(([lx, lz]) => lx > Math.min(x, mx) - 0.3 && lx < Math.max(x, mx) + 0.3 && lz > Math.min(z, mz) - 0.3 && lz < Math.max(z, mz) + 0.3)) continue;
        b.add(mat.frame, rodGeo(x, ye, z, mx, y + (look.roof.h || 0) * 0.5 - 0.05, mz, T * 0.7, 5));
      }
    }
    for (const [px, pz] of posts) {
      const dx = Math.sign(c[0] - px) || 1, dz = Math.sign(c[1] - pz) || 1;
      b.add(mat.frame, place(boxGeo(0.24, 0.02, 0.24), px, y0 + 0.012, pz));                                            // base plate
      for (const [ox, oz] of [[0.09, 0.09], [-0.09, 0.09], [0.09, -0.09], [-0.09, -0.09]]) b.add(mat.frame, place(cylGeo(0.016, 0.016, 0.035, 6), px + ox, y0 + 0.035, pz + oz)); // anchor bolts
      b.add(mat.frame, rodGeo(px, y0 + ph - 0.7, pz, px + dx * 0.6, y0 + ph - 0.05, pz, T * 0.8, 5));                      // knee braces
      b.add(mat.frame, rodGeo(px, y0 + ph - 0.7, pz, px, y0 + ph - 0.05, pz + dz * 0.6, T * 0.8, 5));
    }
  }
  if (M.hkCentral) { tentFixings(b, M, posts, y0, ph, c[0], c[1], e); centralBench(b, M, c[0], c[1], e.x1 - e.x0 >= e.z1 - e.z0 ? 'x' : 'z', y0); }
  else bench(b, M, c[0], c[1], e.x1 - e.x0 >= e.z1 - e.z0 ? 'x' : 'z', y0);
}

// Pool: on a mapped raised basin the water sits on its top inside a stone rim; otherwise it is a flush
// reflecting pool with a low border (walkable, so no collider).
function pool(b, M, mat, a, D) {
  const c = centre(a.pts), basin = D.buildings.find((x) => x.h < 2 && pointInPoly(x.pts, c[0], c[1]));
  const y = basin ? basin.h : -0.02, rimH = basin ? 0.28 : 0.14, rimW = basin ? 0.32 : 0.4;
  b.add(M.poolWater || M.water, flatPoly(a.pts, basin ? y + 0.03 : 0.08));
  for (let i = 0; i < a.pts.length; i++) {
    const p = a.pts[i], q = a.pts[(i + 1) % a.pts.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (L < 0.2) continue;
    b.box(mat.rim, (p[0] + q[0]) / 2, y + rimH / 2, (p[1] + q[1]) / 2, L + rimW, rimH, rimW, { collide: false, ry: Math.atan2(-(q[1] - p[1]), q[0] - p[0]), c: 0.02 });
    if (M.hkCentral && !basin) addContactEdge(p[0], p[1], q[0], q[1], 0.75, 0.45);
  }
}

// Grass blades: one bent sliver each (both faces), a few to a tuft, normals up so they shade like the lawn.
function blades(at, y, seed) {
  const pos = [], nor = [], uv = [], idx = [];
  at.forEach(([x, z, k], n) => {
    for (let i = 0; i < 5; i++) {
      const s = seed + n * 3.1 + i * 7.7, a = hash(s) * 6.283, hgt = (0.07 + 0.11 * hash(s + 1)) * k, lean = 0.02 + 0.07 * hash(s + 2);
      const bx = x + (hash(s + 3) - 0.5) * 0.1, bz = z + (hash(s + 4) - 0.5) * 0.1, cx = Math.cos(a), sz = Math.sin(a), o = pos.length / 3;
      pos.push(bx - sz * 0.012, y, bz + cx * 0.012, bx + sz * 0.012, y, bz - cx * 0.012, bx + cx * lean, y + hgt, bz + sz * lean);
      nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0); uv.push(0, 0, 1, 0, 0.5, 1);
      idx.push(o, o + 1, o + 2, o + 1, o, o + 2);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}

// Planting bed: a raised stone box with soil, grass and a few clipped shrubs.
function bed(b, M, mat, a, seed, D) {
  const e = extent(a.pts), cx0 = (e.x0 + e.x1) / 2, cz0 = (e.z0 + e.z1) / 2;
  // Skip beds completely submerged inside a taller raised concrete basin (invisible & redundant collider).
  if (D.buildings.some((x) => x.h < 2 && pointInPoly(x.pts, cx0, cz0))) return;
  // Trim the AABB edges clear of adjacent station walls & shelter posts (OSM polygons are slightly tilted).
  let x0 = e.x0, x1 = e.x1, z0 = e.z0, z1 = e.z1;
  const H = HK_SQUARE.bedH, pad = 0.05;
  for (const c of b.colliders) {
    if (c.maxY <= 0.2 || c.minY >= H) continue;
    if (x1 <= c.minX || x0 >= c.maxX || z1 <= c.minZ || z0 >= c.maxZ) continue;
    const dl = c.maxX - x0, dr = x1 - c.minX, dt = c.maxZ - z0, db = z1 - c.minZ;
    const m = Math.min(dl, dr, dt, db);
    if (m >= 1.2) continue;
    if (m === dl) x0 = Math.max(x0, c.maxX + pad);
    else if (m === dr) x1 = Math.min(x1, c.minX - pad);
    else if (m === dt) z0 = Math.max(z0, c.maxZ + pad);
    else z1 = Math.min(z1, c.minZ - pad);
  }
  const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  if (w < 0.6 || d < 0.6) return;
  b.box(mat.bed, cx, H / 2, cz, w, H, d, { surface: 'stone', c: 0.03 });
  if (M.hkCentral) for (const [ax, az, bx, bz] of [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]]) addContactEdge(ax, az, bx, bz, 0.8, 0.5);
  b.box(mat.soil, cx, H + 0.01, cz, w - 0.3, 0.03, d - 0.3, { collide: false });
  b.add(mat.grass, flatPoly([[x0 + 0.15, z0 + 0.15], [x1 - 0.15, z0 + 0.15], [x1 - 0.15, z1 - 0.15], [x0 + 0.15, z1 - 0.15]], H + 0.03));
  const blocked = (x, z, r) => b.colliders.some((c) => c.maxY > H + 0.05 && x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ);
  const n = Math.min(HK_SQUARE.maxShrubs, Math.max(1, Math.round(Math.max(w, d) / 2.2)));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, along = w >= d;
    const x = along ? x0 + 0.6 + (w - 1.2) * t : cx + (hash(seed + i) - 0.5) * Math.max(0, w - 1.4);
    const z = along ? cz + (hash(seed + i) - 0.5) * Math.max(0, d - 1.4) : z0 + 0.6 + (d - 1.2) * t;
    const r = 0.55 + 0.25 * hash(seed + i * 3.3);
    if (!pointInPoly(a.pts, x, z) || blocked(x, z, r)) continue;
    const g = M.leafMat ? lumpy(new THREE.SphereGeometry(r * (M.cardMat ? 0.5 : 0.72), 8, 6), seed + i, 0.12) : new THREE.SphereGeometry(r, 8, 6);
    g.scale(1, 0.7, 1);
    b.add(mat.shrub, place(g, x, H + r * 0.45, z));
    if (M.cardMat) b.add(mat.shrubCard, leafCards(x, H + r * 0.5, z, r * 1.5, r * 1.15, r * 1.5, Math.round(90 * r), seed + i * 2.3, 0.4, { shell: 0.7, droop: 0.2 }));
  }
  const rim = [[x0 + 0.2, z0 + 0.2], [x1 - 0.2, z0 + 0.2], [x1 - 0.2, z1 - 0.2], [x0 + 0.2, z1 - 0.2]];
  if (M.hkCentral) { // uncut grass along the stone edge and in clumps on the lawn
    const at = [];
    for (let i = 0; i < 4; i++) {
      const p = rim[i], q = rim[(i + 1) % 4], len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      for (let k = 0; k < len / 0.16; k++) { const t = (k + hash(seed + i * 7 + k)) * 0.16 / len; if (t < 1) at.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, 1]); }
    }
    for (let k = 0; k < w * d * 1.2; k++) at.push([x0 + 0.3 + hash(seed + k * 1.7) * (w - 0.6), z0 + 0.3 + hash(seed + k * 2.9 + 5) * (d - 0.6), 0.6]);
    at.forEach((t, n) => { // tuft by tuft, clear of the lamp post that stands in one bed
      if (!HK_FURNITURE.lamps.some(([lx, lz]) => Math.hypot(lx - t[0], lz - t[1]) < 0.6)) b.add(mat.shrub, blades([t], H + 0.03, seed + n * 3.1));
    });
  }
}

// Station entrance pavilion: a glazed box under a roof slab with a closed shutter and a generic sign.
function station(b, M, mat, st, D) {
  const e = extent(st.pts);
  let x0 = e.x0, x1 = e.x1, z0 = e.z0, z1 = e.z1;
  // Leave a clean seam where a neighbouring flat-roofed shelter abuts the north edge.
  for (const r of D.buildings) {
    if (!(r.flags & BF.roof)) continue;
    const re = extent(r.pts);
    if (re.x1 > x0 && re.x0 < x1 && re.z0 < z0 && re.z1 >= z0 - 0.16 && re.z1 < z0 + 0.5) z0 = Math.max(z0, re.z1 + 0.05);
  }
  const H = st.h, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const w = x1 - x0, d = z1 - z0, top = H - 0.3;
  b.box(mat.steel, cx, H - 0.15, cz, w + 0.08, 0.3, d + 0.04, { collide: false, c: 0.03 });     // roof slab (clears adjoining shelter)
  b.box(M.paint(0.16, 0.17, 0.18), cx, 0.08, cz, w, 0.16, d, { collide: false });             // plinth
  // Solid opaque concrete core directly behind the glazing and shutter so the non-enterable pavilion never reads hollow (even if glass breaks).
  b.box(mat.core, cx, 0.16 + (top - 0.16) / 2, cz, Math.max(0.2, w - 0.24), top - 0.16, Math.max(0.2, d - 0.24), { collide: false });
  for (const [ax, az, bx, bz] of [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]]) {
    const L = Math.hypot(bx - ax, bz - az), ry = Math.atan2(-(bz - az), bx - ax), n = Math.max(1, Math.round(L / 2.2));
    b.box(M.glass, (ax + bx) / 2, 0.16 + (top - 0.16) / 2, (az + bz) / 2, L, top - 0.16, 0.06, { collide: false, ry });
    if (M.hkCentral) addContactEdge(ax, az, bx, bz, 0.85, 0.52);
    for (let i = 0; i <= n; i++) b.box(mat.steel, ax + (bx - ax) * i / n, 0.16 + (top - 0.16) / 2, az + (bz - az) * i / n, 0.1, top - 0.16, 0.12, { collide: false, ry });
  }
  // the entrance on the south side: roller shutter and a sign band above it
  b.box(mat.shutter, cx, 1.35, z1 + 0.05, Math.min(4, w - 1), 2.4, 0.08, { collide: false });
  b.box(M.paint(0.14, 0.15, 0.16), cx, top - 0.25, z1 + 0.07, Math.min(5, w - 0.6), 0.55, 0.08, { collide: false });
  signFace(b, M, 'station', cx, top - 0.25, z1 + 0.12, 2.4, 0.5, 0);
  b.collider(x0, 0, z0, x1, H, z1, { surface: 'concrete' });
}

export function buildSquare(b, M) {
  const D = hkData(), B = HK_BOUNDS, mat = squareMaterials(M), fb = new FacadeBatch();
  const inPlay = (pts) => { const c = centre(pts); return c[0] > B.minX && c[0] < B.maxX && c[1] > B.minZ && c[1] < B.maxZ; };
  for (const r of D.buildings) {
    if (!inPlay(r.pts)) continue;
    if (r.flags & BF.roof) shelter(b, M, mat, r, fb, D);
    else if (r.look.type === 'transportation' && r.h <= 4.5) station(b, M, mat, r, D);
    else if (M.hkCentral && r.h > 2 && r.h < 5 && Math.abs(polyArea(r.pts)) < 40) blockPlanter(b, M, extent(r.pts), r.h);
  }
  for (const a of D.areas) {
    if (!inPlay(a.pts)) continue;
    if (a.kind === 'water') pool(b, M, mat, a, D);
    else if (a.kind === 'green' && Math.abs(polyArea(a.pts)) < HK_SQUARE.maxBed) bed(b, M, mat, a, a.pts.length * 13.7 + a.pts[0][0], D);
  }
  if (!fb.empty) addCladding(b, M, fb.build());
  if (M.hkCentral) spillTexture();
}
