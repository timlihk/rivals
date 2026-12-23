// Backdrop of the Nam Wai village map: the terrain outside the ground raster (the wooded hillside, the
// shore, the bay and its far shore), the moored boats, the rest of the village and the temple. Scenery
// only: no colliders, nothing enterable, nothing with a name or a number on it.
import { buildBoats } from './namwai_boats.js';
import { buildTemple } from './namwai_temple.js';
import * as THREE from 'three';
import { tint } from './material_tint.js';
import { planeGeo } from './geo.js';
import { propMaterials } from './hk_props.js';
import { groundMaterials } from './namwai_ground.js';
import { namwaiWindowMat } from './namwai_materials.js';
import { nwFar, nwFarWall, nwFarRoad, nwHill, nwHull, nwWater } from './namwai_mats.js';
import { CLASSES, PLASTER, TILES, ROOFS } from './namwai_house_tune.js';
import { NW_GAME as G } from './namwai_config.js';
import { rng, extent, pointInPoly, distToPolyline } from './namwai_geo.js';
import { BD } from './namwai_backdrop_tune.js';
import { floraOf } from './namwai_flora.js';
import { NW_SUN } from './namwai_sky.js';

const K = { earth: 0, wood: 1, wet: 2, water: 3, yard: 4 };
const smooth = (t) => t * t * (3 - 2 * t);

// Collects triangles for one material: positions, normals, metre UVs and an index.
export class Tris {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.idx = []; }
  get empty() { return this.idx.length === 0; }
  // Four corners, one normal or four, optional UVs (metres) and optional vertex colours.
  quad(P, N, UV, C) {
    const i = this.pos.length / 3;
    for (let k = 0; k < 4; k++) {
      const p = P[k], n = N.length === 4 ? N[k] : N;
      this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]);
      if (UV) this.uv.push(UV[k][0], UV[k][1]); else this.uv.push(p[0], -p[2]);
      if (C) this.col.push(C[k][0], C[k][1], C[k][2]);
    }
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  // A quad given in any order, wound to face the normal n.
  face(P, n) {
    const [a, b, c] = P, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const d = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
    this.quad(d >= 0 ? P : [P[0], P[3], P[2], P[1]], n);
  }
  // One triangle with a flat normal, wound to face up (or down when up=false).
  tri(a, b, c, up = true) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const [p, q, r] = (uz * vx - ux * vz >= 0) === up ? [a, b, c] : [a, c, b];
    const wx = q[0] - p[0], wy = q[1] - p[1], wz = q[2] - p[2], sx = r[0] - p[0], sy = r[1] - p[1], sz = r[2] - p[2];
    const nx = wy * sz - wz * sy, ny = wz * sx - wx * sz, nz = wx * sy - wy * sx, l = Math.hypot(nx, ny, nz) || 1, i = this.pos.length / 3;
    for (const v of [p, q, r]) { this.pos.push(v[0], v[1], v[2]); this.nor.push(nx / l, ny / l, nz / l); this.uv.push(v[0], -v[2]); }
    this.idx.push(i, i + 1, i + 2);
  }
  // A copy of a prototype (see sphere / tube), scaled, turned about y by ry and moved; its normals
  // follow the scale.
  put(proto, sx, sy, sz, ry, x, y, z) {
    const P = proto.P, N = proto.N, I = proto.I;
    const c = Math.cos(ry), s = Math.sin(ry), i0 = this.pos.length / 3;
    for (let i = 0; i < P.length; i += 3) {
      const px = P[i] * sx, py = P[i + 1] * sy, pz = P[i + 2] * sz;
      this.pos.push(px * c + pz * s + x, py + y, -px * s + pz * c + z);
      const nx = N[i] / sx, ny = N[i + 1] / sy, nz = N[i + 2] / sz, l = Math.hypot(nx, ny, nz) || 1;
      this.nor.push((nx * c + nz * s) / l, ny / l, (-nx * s + nz * c) / l);
      this.uv.push(px + x, -(pz + z));
    }
    for (let i = 0; i < I.length; i++) this.idx.push(i0 + I[i]);
  }
  // The walls of a prism over a polygon, from y0 to y1; the UVs run round the perimeter in metres. The
  // points must run counter-clockwise seen from above with +z to the south (see ccw).
  prism(pts, y0, y1) {
    let u = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
      if (l < 1e-6) continue;
      this.quad([[b[0], y0, b[1]], [a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]]], [dz / l, 0, -dx / l], [[u + l, y0], [u, y0], [u, y1], [u + l, y1]]);
      u += l;
    }
  }
  // A convex polygon with one normal per corner, as a fan round its corner k (for a cell that carries
  // another mesh's vertices on an edge). Optional C gives one RGB colour per corner.
  fan(P, N, k, C) {
    const i = this.pos.length / 3, n = P.length;
    for (let c = 0; c < n; c++) {
      const p = P[c];
      this.pos.push(p[0], p[1], p[2]); this.nor.push(N[c][0], N[c][1], N[c][2]); this.uv.push(p[0], -p[2]);
      if (C) this.col.push(C[c][0], C[c][1], C[c][2]);
    }
    for (let c = 1; c < n - 1; c++) this.idx.push(i + k, i + (k + c) % n, i + (k + c + 1) % n);
  }
  // The flat top of a prism at height y.
  cap(pts, y) {
    const c = pts.slice();
    if (c.length > 2 && Math.hypot(c[0][0] - c[c.length - 1][0], c[0][1] - c[c.length - 1][1]) < 1e-6) c.pop();
    const at = (k) => [c[k][0], y, c[k][1]];
    let turn = 0, convex = true;
    for (let i = 0; i < c.length && convex; i++) {
      const p = c[i], q = c[(i + 1) % c.length], r = c[(i + 2) % c.length];
      const t = (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]);
      if (t !== 0) { if (turn === 0) turn = Math.sign(t); else if (Math.sign(t) !== turn) convex = false; }
    }
    if (convex) for (let i = 1; i + 1 < c.length; i++) this.tri(at(0), at(i), at(i + 1)); // a fan
    else for (const [a, b, d] of THREE.ShapeUtils.triangulateShape(c.map((p) => new THREE.Vector2(p[0], p[1])), [])) this.tri(at(a), at(b), at(d));
  }
  // An upright box centred on (cx, cz): w along its own x, d along its own z, turned by ry.
  box(cx, cz, w, d, y0, y1, ry = 0) {
    const c = Math.cos(ry), s = Math.sin(ry), hx = w / 2, hz = d / 2;
    const pts = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(([u, v]) => [cx + u * c + v * s, cz - u * s + v * c]);
    this.prism(pts, y0, y1);
    this.cap(pts, y1);
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    return g;
  }
}

// A unit sphere of w by h segments as plain arrays, for put(): rings of vertices round the y axis.
export const sphere = (w, h) => {
  const P = [], N = [], I = [];
  for (let j = 0; j <= h; j++) {
    const a = (j / h) * Math.PI, y = Math.cos(a), r = Math.sin(a);
    for (let i = 0; i <= w; i++) {
      const u = (i / w) * Math.PI * 2, x = Math.cos(u) * r, z = Math.sin(u) * r;
      P.push(x, y, z); N.push(x, y, z);
    }
  }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const a = j * (w + 1) + i, b = a + w + 1;
    if (j > 0) I.push(a, a + 1, b);
    if (j < h - 1) I.push(a + 1, b + 1, b);
  }
  return { P, N, I };
};

// A unit tube (height 1, centred on the origin, open at both ends) with radius rTop / rBot, for put().
export const tube = (rTop, rBot, seg) => {
  const P = [], N = [], I = [];
  for (let j = 0; j < 2; j++) for (let i = 0; i <= seg; i++) {
    const u = (i / seg) * Math.PI * 2, c = Math.cos(u), s = Math.sin(u), r = j ? rTop : rBot;
    P.push(c * r, j - 0.5, s * r); N.push(c, 0, s);
  }
  for (let i = 0; i < seg; i++) { const a = i, b = i + seg + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
  return { P, N, I };
};

// One geometry per material: every stage of the backdrop and of the edges adds its triangles here.
export class Batcher {
  constructor(b) { this.b = b; this.t = new Map(); }
  get(mat) { let t = this.t.get(mat); if (!t) { t = new Tris(); this.t.set(mat, t); } return t; }
  flush() { for (const [mat, t] of this.t) if (!t.empty) this.b.add(mat, t.geo()); }
}

// A footprint with its points in the order that makes prism walls face outwards.
const ccw = (pts) => {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a > 0 ? pts : pts.slice().reverse();
};

// The same outline pulled in by t m towards its centroid (negative t pushes it out). The scale comes
// from the area over the perimeter, which stays sane for a concave footprint whose centroid lies on an
// edge, and is clamped so that a sliver can never turn inside out.
const scaled = (pts, t) => {
  let cx = 0, cz = 0, area = 0, per = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    cx += p[0]; cz += p[1]; area += p[0] * q[1] - q[0] * p[1]; per += Math.hypot(q[0] - p[0], q[1] - p[1]);
  }
  cx /= pts.length; cz /= pts.length;
  const k = Math.min(1.15, Math.max(0.6, 1 - t * per / (Math.abs(area) || 1)));
  return pts.map((p) => [cx + (p[0] - cx) * k, cz + (p[1] - cz) * k]);
};

// ------------------------------------------------------------------ landuse and water grid
// One kind per cell, and the distance to the water's edge (+ on land, - in the water).
class Grid {
  constructor() {
    const n = Math.round(2 * BD.grid / BD.cell);
    this.x0 = this.z0 = -BD.grid; this.cell = BD.cell; this.nx = this.nz = n;
    this.k = new Uint8Array(n * n);
    this.d = new Float32Array(n * n).fill(60);
    this.rows = Array.from({ length: n }, () => []);
  }
  // Scanline fill of a polygon of any winding: each edge adds its crossings to the rows it spans.
  fill(pts, v) {
    const { x0, z0, cell, nx, nz, k } = this, rows = this.rows;
    for (let j = 0; j < nz; j++) rows[j].length = 0;
    for (let i = 0, m = pts.length - 1; i < pts.length; m = i++) {
      const a = pts[m], b = pts[i];
      if (a[1] === b[1]) continue;
      const zLo = Math.min(a[1], b[1]), zHi = Math.max(a[1], b[1]);
      const j0 = Math.max(0, Math.ceil((zLo - z0) / cell - 0.5)), j1 = Math.min(nz - 1, Math.floor((zHi - z0) / cell - 0.5));
      for (let j = j0; j <= j1; j++) {
        const z = z0 + (j + 0.5) * cell;
        if ((a[1] > z) !== (b[1] > z)) rows[j].push(a[0] + ((z - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
    }
    for (let j = 0; j < nz; j++) {
      const xs = rows[j];
      if (xs.length < 2) continue;
      xs.sort((p, q) => p - q);
      for (let q = 0; q + 1 < xs.length; q += 2) {
        const i0 = Math.max(0, Math.ceil((xs[q] - x0) / cell - 0.5)), i1 = Math.min(nx - 1, Math.floor((xs[q + 1] - x0) / cell - 0.5));
        for (let i = i0; i <= i1; i++) k[j * nx + i] = v;
      }
    }
  }
  // Exact signed distance to the source wetland/bay polygons (+ on land, - inside the bay/wetland).
  // Eliminates the 4 m raster staircase along the shoreline.
  setShorePolys(polys) {
    this.shore = polys.map((pts) => ({ pts, loop: [...pts, pts[0]], box: extent(pts) }));
  }
  // Signed distance to the water's edge from the source polygons (with fast AABB rejection).
  dist(x, z) {
    let inside = false, best = 120;
    for (const s of this.shore || []) {
      const b = s.box;
      const dx = x < b.x0 ? b.x0 - x : x > b.x1 ? x - b.x1 : 0;
      const dz = z < b.z0 ? b.z0 - z : z > b.z1 ? z - b.z1 : 0;
      if (dx === 0 && dz === 0 && pointInPoly(s.pts, x, z)) inside = true;
      if (Math.hypot(dx, dz) >= best) continue;
      const d = distToPolyline(s.loop, x, z);
      if (d < best) best = d;
    }
    return inside ? -best : best;
  }
  // Land-use class of the cell containing (x, z). Earth outside the grid. Same cells fill() writes.
  kind(x, z) {
    const i = Math.floor((x - this.x0) / this.cell);
    const j = Math.floor((z - this.z0) / this.cell);
    if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) return K.earth;
    return this.k[j * this.nx + i];
  }
}

const orientedRect = (o, pad) => {
  const c = Math.cos(o.ang), s = Math.sin(o.ang), hw = o.hw + pad, hd = o.hd + pad;
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([u, v]) => [o.cx + u * c - v * s, o.cz + u * s + v * c]);
};

// The mapped landuse round the play area, and the exact source polygons of the bay/wetlands for
// smooth shoreline distance queries.
function landuse(L) {
  const g = new Grid();
  const wetPolys = [];
  for (const a of L.data.areas) {
    if (a.kind === 'wood') g.fill(a.pts, K.wood);
    else if (a.kind === 'wetland') { g.fill(a.pts, K.wet); wetPolys.push(a.pts); }
  }
  for (const h of L.backdrop) g.fill(orientedRect(h.box, BD.yardPad), K.yard);
  for (const w of L.landmarks.worship) g.fill(orientedRect(w.box, BD.temple.clear), K.yard);
  for (const a of L.data.areas) if (a.kind === 'wetland') g.fill(a.pts, K.water);
  g.setShorePolys(wetPolys);
  return g;
}

// ------------------------------------------------------------------ terrain
// The height of the land outside the raster: the elevation model, cut by the shore profile. Seaward
// of the mapped coast the bed is a mangrove flat and then drops; landward the beach rises from the flat.
const natural = (L, grid, x, z) => {
  const d = grid.dist(x, z);
  if (d < 0) {
    const a = -d, top = BD.flatY + BD.flatRise * BD.flat;
    return a < BD.flat ? BD.flatY + BD.flatRise * a : Math.max(BD.seabed, top - BD.seaDrop * (a - BD.flat));
  }
  const t = Math.min(1, d / BD.beach);
  return Math.max(BD.flatY + BD.landMin * t, L.elev(x, z) * smooth(t));
};

// The terrain height at any point: the ground of the raster (the tucked ring sits just below it), the
// raster's own edge height on its edge, and beyond it the natural land blended in over BD.blend metres.
function terrainHeight(L, grid) {
  const g = L.ground, X0 = g.x0, X1 = g.x0 + g.nx * g.cell, Z0 = g.z0, Z1 = g.z0 + g.nz * g.cell;
  return (x, z) => {
    if (x > X0 && x < X1 && z > Z0 && z < Z1) return g.heightAt(x, z) - BD.tuckDrop;
    const cx = Math.min(X1, Math.max(X0, x)), cz = Math.min(Z1, Math.max(Z0, z)), edge = g.heightAt(cx, cz), d = Math.hypot(x - cx, z - cz);
    return d < 1e-6 ? edge : edge + (natural(L, grid, x, z) - edge) * smooth(Math.min(1, d / BD.blend));
  };
}

// Grid lines along one axis: the tuck line just inside the raster, the raster's own edge, every BD.fine
// m across it and out to the fine band, then cells that grow with distance out to the reach.
function axis(a0, a1, bandLo, bandHi) {
  const side = (from, dir, band) => {
    const list = [];
    let p = from, step = BD.fine;
    while (Math.abs(p - from) < band - 1e-6) { p += dir * step; list.push(p); }
    step = BD.coarse;
    while (Math.abs(p) < BD.reach - 1e-6) { p += dir * step; list.push(p); step *= BD.grow; }
    list[list.length - 1] = dir * BD.reach;
    return list;
  };
  const hi = [a0 + BD.tuck];
  for (let p = a0 + BD.fine; p < a1 - BD.tuck - 1e-6; p += BD.fine) hi.push(p);
  hi.push(a1 - BD.tuck, a1, ...side(a1, 1, bandHi));
  return [...side(a0, -1, bandLo).reverse(), a0, ...hi];
}

// Exact triangle height on a non-uniform rectilinear grid whose cells split along the (0,0)-(1,1) diagonal
// (matching Tris.quad and namwai_ground.js Mesh.quad).
function findSpan(arr, v) {
  let lo = 0, hi = arr.length - 2;
  if (v <= arr[0]) return 0;
  if (v >= arr[hi + 1]) return hi;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (arr[mid] <= v) lo = mid; else hi = mid - 1;
  }
  return lo;
}
function triGridY(xs, zs, h, nx, x, z) {
  const i = findSpan(xs, x), j = findSpan(zs, z);
  const u = Math.max(0, Math.min(1, (x - xs[i]) / (xs[i + 1] - xs[i])));
  const v = Math.max(0, Math.min(1, (z - zs[j]) / (zs[j + 1] - zs[j])));
  const h00 = h[j * nx + i], h10 = h[j * nx + i + 1], h01 = h[(j + 1) * nx + i], h11 = h[(j + 1) * nx + i + 1];
  return u <= v ? h00 + u * (h11 - h01) + v * (h01 - h00) : h00 + u * (h10 - h00) + v * (h11 - h10);
}
export function playSurfaceY(g, x, z) {
  if (!g.corners) return g.heightAt(x, z);
  const fx = (x - g.x0) / g.cell, fz = (z - g.z0) / g.cell;
  const i = Math.max(0, Math.min(g.nx - 1, Math.floor(fx))), j = Math.max(0, Math.min(g.nz - 1, Math.floor(fz)));
  const u = Math.max(0, Math.min(1, fx - i)), v = Math.max(0, Math.min(1, fz - j));
  const c = g.corners, n = g.cxn;
  const h00 = c[j * n + i], h10 = c[j * n + i + 1], h01 = c[(j + 1) * n + i], h11 = c[(j + 1) * n + i + 1];
  return u <= v ? h00 + u * (h11 - h01) + v * (h01 - h00) : h00 + u * (h10 - h00) + v * (h11 - h10);
}

// The terrain: the grid of axis() lines, and a finer mesh over the bay and its shores, where cells of the
// coarse grid are too big to draw the shoreline. The bay mesh's four sides lie on lines of the coarse grid;
// a cell on either side of such a line carries the other mesh's vertices on that edge, so the two meshes
// share one line there and meet without a crack.
function buildTerrain(B, L, grid, H, m) {
  const g = L.ground, X0 = g.x0, X1 = g.x0 + g.nx * g.cell, Z0 = g.z0, Z1 = g.z0 + g.nz * g.cell;
  const xs = axis(X0, X1, BD.fineX, BD.fineX), zs = axis(Z0, Z1, BD.fineN, BD.fineS), nx = xs.length, nz = zs.length;
  const h = new Float32Array(nx * nz), N = new Float32Array(nx * nz * 3);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = H(xs[i], zs[j]);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const i0 = Math.max(0, i - 1), i1 = Math.min(nx - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(nz - 1, j + 1);
    const sx = (h[j * nx + i1] - h[j * nx + i0]) / (xs[i1] - xs[i0]), sz = (h[j1 * nx + i] - h[j0 * nx + i]) / (zs[j1] - zs[j0]), l = Math.hypot(sx, 1, sz);
    N.set([-sx / l, 1 / l, -sz / l], (j * nx + i) * 3);
  }
  // Smooth vertex colour blending from exact shoreline distance + 4-tap landuse smoothing (zero pixel steps).
  const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const landRgb = (x, z) => {
    let r = 0, gg = 0, bb = 0;
    for (const [ox, oz] of [[-2.5, -2.5], [2.5, -2.5], [-2.5, 2.5], [2.5, 2.5]]) {
      const k = grid.kind(x + ox, z + oz), px = x + ox, pz = z + oz;
      // a steep bank that is not mapped as wood still grows over: the canopy colour (the far surface shades it as crowns)
      const bank = k === K.earth && Math.abs(H(px + 2, pz) - H(px - 2, pz)) + Math.abs(H(px, pz + 2) - H(px, pz - 2)) > BD.scrub.bank * 4;
      const c = k === K.wood || bank ? BD.wood : k === K.wet ? BD.wet : k === K.yard ? BD.yard : BD.earth;
      r += c[0]; gg += c[1]; bb += c[2];
    }
    return [r / 4, gg / 4, bb / 4];
  };
  const colAt = (x, z) => {
    const d = grid.dist(x, z);
    if (d <= -3) return BD.wet;
    if (d < 2) return mix3(BD.wet, BD.sand, smooth((d + 3) / 5));
    const land = landRgb(x, z);
    if (d < BD.beach + 6) return mix3(BD.sand, land, smooth((d - 2) / (BD.beach + 4)));
    return land;
  };
  const tGround = B.get(m.ground);
  // One cell: its corners P in the order (i,j) (i,j+1) (i+1,j+1) (i+1,j) with normals NN and colours CC.
  const cell = (P, NN, CC, E = {}) => {
    let es = Object.keys(E).map(Number).sort((p, q) => p - q);
    if (!es.length) { tGround.quad(P, NN, null, CC); return; }
    if (es.length === 2 && es[0] === 0 && es[1] === 3) es = [3, 0];
    const R = [], RN = [], RC = [];
    for (const e of es) {
      R.push(P[e]); RN.push(NN[e]); RC.push(CC[e]);
      for (const v of e >= 2 ? E[e].slice().reverse() : E[e]) { R.push(v.p); RN.push(v.n); RC.push(v.c); }
    }
    for (let c = es[es.length - 1] + 1; c <= es[0] + 3; c++) { R.push(P[c % 4]); RN.push(NN[c % 4]); RC.push(CC[c % 4]); }
    tGround.fan(R, RN, es.length === 1 ? R.length - 2 : R.length - 1, RC);
  };
  const between = (list, a, b) => list.map((v, k) => [v, k]).filter(([v]) => v > a + 1e-6 && v < b - 1e-6).map(([, k]) => k);
  const near = (arr, v) => { let b = 0; for (let i = 1; i < arr.length; i++) if (Math.abs(arr[i] - v) < Math.abs(arr[b] - v)) b = i; return b; };
  const ia = near(xs, BD.bay.x0), ib = near(xs, BD.bay.x1), ja = near(zs, BD.bay.z0), jb = near(zs, BD.bay.z1);
  const mx = Math.max(1, Math.round((xs[ib] - xs[ia]) / BD.bay.cell)), mz = Math.max(1, Math.round((zs[jb] - zs[ja]) / BD.bay.cell));
  const bx = Array.from({ length: mx + 1 }, (_, i) => xs[ia] + (xs[ib] - xs[ia]) * i / mx), bz = Array.from({ length: mz + 1 }, (_, j) => zs[ja] + (zs[jb] - zs[ja]) * j / mz);
  const bh = new Float32Array((mx + 1) * (mz + 1)), bN = new Float32Array((mx + 1) * (mz + 1) * 3);
  const gC = new Float32Array(nx * nz * 3), bC = new Float32Array((mx + 1) * (mz + 1) * 3);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) gC.set(colAt(xs[i], zs[j]), (j * nx + i) * 3);
  const along = (a, b, v, q0, q1) => {
    const t = (v - a) / (b - a), o = [h[q0] * (1 - t) + h[q1] * t];
    for (let k = 0; k < 3; k++) o.push(N[q0 * 3 + k] * (1 - t) + N[q1 * 3 + k] * t);
    for (let k = 0; k < 3; k++) o.push(gC[q0 * 3 + k] * (1 - t) + gC[q1 * 3 + k] * t);
    return o;
  };
  const rowAt = (jc, x) => { let i = ia; while (i < ib - 1 && xs[i + 1] < x) i++; return along(xs[i], xs[i + 1], x, jc * nx + i, jc * nx + i + 1); };
  const colAtEdge = (ic, z) => { let j = ja; while (j < jb - 1 && zs[j + 1] < z) j++; return along(zs[j], zs[j + 1], z, j * nx + ic, (j + 1) * nx + ic); };
  for (let j = 0; j <= mz; j++) for (let i = 0; i <= mx; i++) {
    const q = j * (mx + 1) + i;
    if (i > 0 && i < mx && j > 0 && j < mz) { bh[q] = H(bx[i], bz[j]); bC.set(colAt(bx[i], bz[j]), q * 3); continue; }
    const v = j === 0 ? rowAt(ja, bx[i]) : j === mz ? rowAt(jb, bx[i]) : i === 0 ? colAtEdge(ia, bz[j]) : colAtEdge(ib, bz[j]);
    bh[q] = v[0]; bN.set(v.slice(1, 4), q * 3); bC.set(v.slice(4, 7), q * 3);
  }
  for (let j = 1; j < mz; j++) for (let i = 1; i < mx; i++) {
    const q = j * (mx + 1) + i, sx = (bh[q + 1] - bh[q - 1]) / (bx[i + 1] - bx[i - 1]), sz = (bh[q + mx + 1] - bh[q - mx - 1]) / (bz[j + 1] - bz[j - 1]), l = Math.hypot(sx, 1, sz);
    bN.set([-sx / l, 1 / l, -sz / l], q * 3);
  }
  const gridV = (i, j) => { const q = j * nx + i; return { p: [xs[i], h[q], zs[j]], n: [N[q * 3], N[q * 3 + 1], N[q * 3 + 2]], c: [gC[q * 3], gC[q * 3 + 1], gC[q * 3 + 2]] }; };
  const bayV = (i, j) => { const q = j * (mx + 1) + i; return { p: [bx[i], bh[q], bz[j]], n: [bN[q * 3], bN[q * 3 + 1], bN[q * 3 + 2]], c: [bC[q * 3], bC[q * 3 + 1], bC[q * 3 + 2]] }; };
  const CORNERS = [[0, 0], [0, 1], [1, 1], [1, 0]];
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const xa = xs[i], xb = xs[i + 1], za = zs[j], zb = zs[j + 1];
    if (xa >= X0 + BD.tuck - 1e-6 && xb <= X1 - BD.tuck + 1e-6 && za >= Z0 + BD.tuck - 1e-6 && zb <= Z1 - BD.tuck + 1e-6) continue;
    if (i >= ia && i < ib && j >= ja && j < jb) continue;
    const P = [], NN = [], CC = [], E = {};
    for (const [a, b] of CORNERS) { const v = gridV(i + a, j + b); P.push(v.p); NN.push(v.n); CC.push(v.c); }
    if (i >= ia && i < ib) {
      if (j === jb) E[3] = between(bx, xa, xb).map((k) => bayV(k, mz));
      else if (j === ja - 1) E[1] = between(bx, xa, xb).map((k) => bayV(k, 0));
    } else if (j >= ja && j < jb) {
      if (i === ia - 1) E[2] = between(bz, za, zb).map((k) => bayV(0, k));
      else if (i === ib) E[0] = between(bz, za, zb).map((k) => bayV(mx, k));
    }
    cell(P, NN, CC, E);
  }
  for (let j = 0; j < mz; j++) for (let i = 0; i < mx; i++) {
    const P = [], NN = [], CC = [], E = {};
    for (const [a, b] of CORNERS) { const v = bayV(i + a, j + b); P.push(v.p); NN.push(v.n); CC.push(v.c); }
    if (j === mz - 1) E[1] = between(xs, bx[i], bx[i + 1]).map((k) => gridV(k, jb));
    if (j === 0) E[3] = between(xs, bx[i], bx[i + 1]).map((k) => gridV(k, ja));
    if (i === 0) E[0] = between(zs, bz[j], bz[j + 1]).map((k) => gridV(ia, k));
    if (i === mx - 1) E[2] = between(zs, bz[j], bz[j + 1]).map((k) => gridV(ib, k));
    cell(P, NN, CC, E);
  }
  const bx0 = bx[0], bx1 = bx[mx], bz0 = bz[0], bz1 = bz[mz];
  return Object.assign((x, z) => {
    if (x >= X0 && x <= X1 && z >= Z0 && z <= Z1) return playSurfaceY(g, x, z);
    if (x >= bx0 && x <= bx1 && z >= bz0 && z <= bz1) return triGridY(bx, bz, bh, mx + 1, x, z);
    return triGridY(xs, zs, h, nx, x, z);
  }, { col: colAt, inPlay: (x, z) => x >= X0 && x <= X1 && z >= Z0 && z <= Z1 });
}

// ------------------------------------------------------------------ water, shore, roads
function buildWater(b, mat) {
  const g = planeGeo(2 * BD.reach, 2 * BD.reach, 0, 0);
  g.translate(0, BD.waterY, 0);
  b.add(mat, g);
}

// Rocks where the shore is nearest the village (the coast north of the middle of the play area).
function buildShore(B, L, H, mat) {
  const rnd = rng(BD.seed + 3), c = L.data.coast[0] || [], t = B.get(mat), rock = sphere(5, 3);
  for (let i = 1; i < c.length; i++) {
    const [ax, az] = c[i - 1], [bx, bz] = c[i];
    if (Math.max(ax, bx) < -45 || Math.min(ax, bx) > 60 || Math.max(az, bz) < -190 || Math.min(az, bz) > -30) continue;
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / BD.rock.step));
    for (let k = 0; k < n; k++) {
      const u = (k + rnd()) / n, x = ax + (bx - ax) * u + (rnd() - 0.5) * BD.rock.jitter, z = az + (bz - az) * u + (rnd() - 0.5) * BD.rock.jitter;
      const r = BD.rock.r[0] + rnd() * (BD.rock.r[1] - BD.rock.r[0]), y = H(x, z);
      if (y < BD.rock.min) continue; // the mapped coast and the mapped water do not agree everywhere: no rocks in the bay
      t.put(rock, r, r * 0.55, r * 0.8, rnd() * 6.28, x, y - r * BD.rock.sink, z);
    }
  }
}

// The mapped roads beyond the ground raster, laid on the terrain as a ribbon with a kerb down each side.
function buildRoads(B, L, H, mat) {
  const g = L.ground, X0 = g.x0 - 1, X1 = g.x0 + g.nx * g.cell + 1, Z0 = g.z0 - 1, Z1 = g.z0 + g.nz * g.cell + 1;
  const t = B.get(mat), lift = 0.16, drop = 0.7;
  const seg = (ax, az, bx, bz, w) => {
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, nx = (-dz / l) * w / 2, nz = (dx / l) * w / 2;
    const A = [ax + nx, az + nz], Bq = [bx + nx, bz + nz], C = [bx - nx, bz - nz], D = [ax - nx, az - nz];
    const y = (p) => H(p[0], p[1]) + lift;
    t.quad([[A[0], y(A), A[1]], [Bq[0], y(Bq), Bq[1]], [C[0], y(C), C[1]], [D[0], y(D), D[1]]], [0, 1, 0], [[w / 2, 0], [w / 2, l], [-w / 2, l], [-w / 2, 0]]);
    for (const [p, q, s] of [[Bq, A, 1], [D, C, -1]]) {
      const n = [s * nx / (w / 2), 0, s * nz / (w / 2)];
      t.quad([[p[0], y(p), p[1]], [q[0], y(q), q[1]], [q[0], y(q) - drop, q[1]], [p[0], y(p) - drop, p[1]]], n);
    }
  };
  for (const r of L.data.roads) {
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i], len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 4));
      for (let k = 0; k < n; k++) {
        const p = [ax + (bx - ax) * k / n, az + (bz - az) * k / n], q = [ax + (bx - ax) * (k + 1) / n, az + (bz - az) * (k + 1) / n];
        const inR = (v) => v[0] > X0 && v[0] < X1 && v[1] > Z0 && v[1] < Z1;
        if (inR(p) || inR(q) || Math.abs(p[0]) > BD.grid || Math.abs(q[0]) > BD.grid || Math.abs(p[1]) > BD.grid || Math.abs(q[1]) > BD.grid) continue;
        // a mapped road the coarse relief cuts across (no cutting was modelled) would hang on the hillside like a patch
        const w = r.width || G.roadWidth, sx = -(q[1] - p[1]) / (len / n) * w / 2, sz = (q[0] - p[0]) / (len / n) * w / 2;
        if (Math.abs(H(p[0] + sx, p[1] + sz) - H(p[0] - sx, p[1] - sz)) > BD.roadTilt * w || Math.abs(H(q[0], q[1]) - H(p[0], p[1])) > BD.roadTilt * len / n) continue;
        seg(p[0], p[1], q[0], q[1], w);
      }
    }
  }
}

// The sun's shadow map covers the play area only, so a block on the hillside beyond it threw no shadow and
// read as hanging in front of the slope. Its shadow is laid on the terrain as a darker piece of the same
// ground: the footprint swept down-sun until the sun's ray from the roof edge clears the ground (or the play
// area starts, where the real shadow map takes over). S: the terrain surface; top: the roof edge.
function castShadow(t, S, pts, top) {
  const o = BD.shade, hl = Math.hypot(NW_SUN.x, NW_SUN.z), dx = -NW_SUN.x / hl, dz = -NW_SUN.z / hl, tan = NW_SUN.y / hl;
  let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity;
  for (const p of pts) { const s = p[0] * dx + p[1] * dz, w = p[1] * dx - p[0] * dz; s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, w); t1 = Math.max(t1, w); }
  const at = (s, w) => [s * dx - w * dz, s * dz + w * dx], sm = (s0 + s1) / 2, rows = [];
  for (let c = 0; c <= o.across; c++) {
    const w = t0 + (t1 - t0) * c / o.across;
    let e = s1;
    for (; e < s1 + o.max; e += 1) { const [x, z] = at(e + 1, w); if (S.inPlay(x, z) || S(x, z) + (e + 1 - s1) * tan >= top) break; }
    rows.push(Array.from({ length: o.along + 1 }, (_, k) => {
      const [x, z] = at(sm + (e - sm) * k / o.along, w), y = S(x, z), g = S.col(x, z);
      const nx = S(x - 1, z) - S(x + 1, z), nz = S(x, z - 1) - S(x, z + 1), l = Math.hypot(nx, 2, nz);
      return { p: [x, y + o.lift, z], n: [nx / l, 2 / l, nz / l], c: g.map((v) => v * o.dark) };
    }));
  }
  for (let c = 0; c < o.across; c++) for (let k = 0; k < o.along; k++) {
    const q = [rows[c][k], rows[c + 1][k], rows[c + 1][k + 1], rows[c][k + 1]];
    t.quad(q.map((v) => v.p), q.map((v) => v.n), null, q.map((v) => v.c));
  }
}

// ------------------------------------------------------------------ the rest of the village
// Every mapped building beyond the play area as a plain block on its own footprint with a flat roof and
// a parapet, in the palette of the houses inside it (the same tinted materials, so no new draw call).
function buildVillage(B, L, S, m) {
  const classes = Object.values(CLASSES).sort((p, q) => q.min - p.min), w = BD.win;
  for (const h of L.backdrop) {
    if (Math.hypot(h.cx, h.cz) > BD.villageReach || BD.omit.includes(h.osm)) continue; // beyond this the haze leaves a block hanging with no ground to read under it
    const cls = classes.find((c) => h.area >= c.min), rnd = rng(h.osm), pts = ccw(h.pts);
    // The floor stands on the drawn terrain, not the elevation model: in the band where the terrain leaves the play
    // area's flattened relief the two differ by up to 4 m, which left a block hanging in the air. The walls reach
    // below the lowest ground under the footprint.
    const gy = pts.map((p) => S(p[0], p[1])), lo = Math.min(...gy), e = extent(pts);
    if (Math.max(...gy) - lo > BD.steep * Math.hypot(e.x1 - e.x0, e.z1 - e.z0)) continue; // on the made-up bank where the terrain leaves the play area's relief: no house stands on such a slope
    const base = Math.min(S(h.cx, h.cz), lo + BD.plinth) + 0.05, sh = cls.min === 0 ? BD.shedStorey : G.storey, top = base + cls.storeys * sh, y0 = lo - BD.foot;
    const pick = (list) => list[Math.floor(rnd() * list.length)];
    const wall = pick(m.plaster), inner = scaled(pts, BD.parapet), yt = top + cls.parapet;
    B.get(wall).prism(pts, y0, yt);
    B.get(pick(m.tile)).prism(scaled(pts, -BD.dado), y0, base + BD.tileBand);
    B.get(pick(m.roof)).cap(inner, top);
    B.get(wall).prism(inner.slice().reverse(), top, yt);
    if (cls.storeys > 1) { // roof tank on its stand and the stair hut
      const tx = h.cx + (rnd() - 0.5) * 1.5, tz = h.cz + (rnd() - 0.5) * 1.5, yaw = rnd() * 1.57;
      B.get(m.wall).box(tx, tz, 1.1, 1.1, top, top + 0.5, yaw);
      B.get(m.tank).box(tx, tz, 1.25, 1.0, top + 0.5, top + 1.5, yaw);
      B.get(wall).box(h.cx - 1.6, h.cz + 1.2, 2.0, 1.8, top, top + 2.1, yaw);
      B.get(pick(m.roof)).box(h.cx - 1.6, h.cz + 1.2, 2.4, 2.2, top + 2.1, top + 2.2, yaw);
    }
    castShadow(B.get(m.ground), S, pts, yt);
    const hasEave = cls.storeys > 1 && rnd() < 0.65;
    if (cls.storeys === 2 && rnd() < 0.25) {
      const mPt = [h.cx, yt + 1.15, h.cz];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length], dx0 = b[0] - a[0], dz0 = b[1] - a[1], l0 = Math.hypot(dx0, dz0) || 1;
        const ex = (dz0 / l0) * 0.45, ez = (-dx0 / l0) * 0.45;
        B.get(m.eave).tri([a[0] + ex, yt, a[1] + ez], [b[0] + ex, yt, b[1] + ez], mPt);
      }
    }
    for (let i = 0; i < pts.length; i++) {
      const j = (i + 1) % pts.length;
      B.get(wall).face([[pts[i][0], yt, pts[i][1]], [pts[j][0], yt, pts[j][1]], [inner[j][0], yt, inner[j][1]], [inner[i][0], yt, inner[i][1]]], [0, 1, 0]);
      if (hasEave) {
        const dx0 = pts[j][0] - pts[i][0], dz0 = pts[j][1] - pts[i][1], l0 = Math.hypot(dx0, dz0) || 1;
        const ex = (dz0 / l0) * 0.45, ez = (-dx0 / l0) * 0.45;
        B.get(m.eave).quad([[pts[i][0] + ex, yt - 0.62, pts[i][1] + ez], [pts[j][0] + ex, yt - 0.62, pts[j][1] + ez], [pts[j][0], yt + 0.04, pts[j][1]], [pts[i][0], yt + 0.04, pts[i][1]]], [dz0 / l0 * 0.6, 0.8, -dx0 / l0 * 0.6]);
      }
      const dx = pts[j][0] - pts[i][0], dz = pts[j][1] - pts[i][1], l = Math.hypot(dx, dz);
      const n = Math.floor((l - w.gap) / (w.w + w.gap));
      if (n < 1) continue;
      const ux = dx / l, uz = dz / l, ox = (dz / l) * w.out, oz = (-dx / l) * w.out, u0 = (l - (n * w.w + (n - 1) * w.gap)) / 2;
      for (let s = 0; s < cls.storeys; s++) for (let k = 0; k < n; k++) {
        const u = u0 + k * (w.w + w.gap), y = base + s * sh + w.sill;
        const P = (t, yy) => [pts[i][0] + ux * t + ox, yy, pts[i][1] + uz * t + oz];
        const wid = Math.floor(rnd() * 900) + 1;
        B.get(m.glass).quad([P(u + w.w, y), P(u, y), P(u, y + w.h), P(u + w.w, y + w.h)], [ox / w.out, 0, oz / w.out], [[wid + 1, 2], [wid, 2], [wid, 3], [wid + 1, 3]]);
        // sill, hood and now and then an air-conditioner, so the block has depth from across the stream
        const ry = Math.atan2(-uz, ux), c = P(u + w.w / 2, 0), nx = ox / w.out, nz = oz / w.out;
        B.get(m.wall).box(c[0] + nx * 0.05, c[2] + nz * 0.05, w.w + 0.16, 0.14, y - 0.1, y - 0.03, ry);
        if (wid % 3) B.get(m.wall).box(c[0] + nx * 0.1, c[2] + nz * 0.1, w.w + 0.2, 0.24, y + w.h + 0.05, y + w.h + 0.12, ry);
        if (wid % 5 === 0) B.get(m.white).box(c[0] + nx * 0.2 + ux * (w.w / 2 + 0.5), c[2] + nz * 0.2 + uz * (w.w / 2 + 0.5), 0.8, 0.34, y + 0.5, y + 1.05, ry);
      }
    }
  }
}

// Continuous Pak Sha Wan / Marina Cove white waterfront villa strip beneath the far hills of Hebe Haven.
function buildFarVillas(B, grid, S, m) {
  const rnd = rng(BD.seed + 31);
  for (let x = -255; x <= 125; x += 10) {
    let shoreZ = null;
    for (let z = -190; z >= -340; z -= 4) {
      const d = grid.dist(x, z);
      if (d >= 4 && d < 26) { shoreZ = z; break; }
    }
    if (shoreZ === null) continue;
    const z = shoreZ - (5 + rnd() * 14), y = Math.max(BD.waterY + 0.5, S(x, z));
    const w = 4.2 + rnd() * 2.2, d = 3.8 + rnd() * 1.4, h = 4.0 + rnd() * 2.6, ry = (rnd() - 0.5) * 0.35;
    B.get(m.wall).box(x, shoreZ, 10.2, 1.8, BD.waterY - 0.8, BD.waterY + 0.8, 0);
    B.get(m.plaster[Math.floor(rnd() * Math.min(3, m.plaster.length))]).box(x, z, w, d, y - 1.4, y + h, ry);
    for (const fy of [0.35, 0.68]) B.get(m.dark).box(x, z + d * 0.505, w * 0.68, 0.10, y + h * fy, y + h * fy + 0.55, ry);
    B.get(rnd() < 0.45 ? m.eave : m.roof[0]).box(x, z, w + 0.4, d + 0.4, y + h, y + h + 0.34, ry);
    if (rnd() < 0.6) {
      const x2 = x + (rnd() - 0.5) * 4.0, z2 = z - 8 - rnd() * 11, y2 = S(x2, z2), h2 = 4.4 + rnd() * 2.4;
      B.get(m.plaster[0]).box(x2, z2, w * 0.9, d * 0.9, y2 - 1.4, y2 + h2, ry * 0.6);
      B.get(m.eave).box(x2, z2, w * 0.94, d * 0.94, y2 + h2, y2 + h2 + 0.30, ry * 0.6);
    }
  }
}

// ------------------------------------------------------------------ trees
// Clumps on the mapped wood: a trunk and a crown close to the play area, grounded blobs on the far hillside.
// Uses the terrain mesh's own triangle height query so trunks and hillside crowns never float or sink on slopes.
function buildTrees(B, M, L, grid, surfaceY) {
  const g = L.ground, o = BD.tree, rnd = rng(BD.seed), fr = rng(BD.seed + 5), t = [floraOf(L).trunks(0.11), floraOf(L).crowns('broad', fr, 1, 1.0), floraOf(L).crowns('broad', fr, 0.76, 1.0)];
  const near = sphere(8, 5), mid = sphere(5, 3), far = sphere(4, 2), trunk = tube(0.16, 0.24, 5);
  const X1 = g.x0 + g.nx * g.cell, Z1 = g.z0 + g.nz * g.cell;
  const sink = 0.35; // embeds the downhill side of a trunk on steep hillside slopes
  for (let z = -o.reach; z <= o.reach; z += o.step) for (let x = -o.reach; x <= o.reach; x += o.step) {
    const px = x + (rnd() - 0.5) * o.step, pz = z + (rnd() - 0.5) * o.step, r = rnd(), pick = rnd(), spin = rnd() * 6.28;
    const d = Math.hypot(Math.max(g.x0 - px, 0, px - X1), Math.max(g.z0 - pz, 0, pz - Z1));
    if (d < o.clear || d > o.reach || r > o.near / d || grid.kind(px, pz) !== K.wood) continue;
    const y = surfaceY(px, pz), R = o.r + d / o.grow + rnd() * o.jitter, leaf = t[pick < 1 - o.conifer ? 1 : 2], close = d < o.trunk, n = close ? 3 : d < o.mid ? 2 : 1;
    const blob = close ? near : d < o.mid ? mid : far;
    if (close) t[0].put(trunk, 1, o.trunkH + sink, 1, 0, px, y + (o.trunkH - sink) / 2, pz);
    for (let i = 0; i < n; i++) { // one crown blob and, near the play area, two smaller ones round it
      const a = spin + i * 2.1, off = i ? R * 0.55 : 0, rr = R * (i ? 0.7 : 1);
      const cx = px + Math.cos(a) * off, cz = pz + Math.sin(a) * off;
      const cy = close ? y + o.trunkH + rr * 0.3 + (i ? R * 0.15 : 0) : surfaceY(cx, cz) + rr * 0.42;
      leaf.put(blob, rr, rr * 0.72, rr, spin, cx, cy, cz);
    }
  }
  // The open slopes behind the south and side fences are not mapped as wood, and stood as bare green ramps:
  // scrub, young trees, bamboo canes and wild banana, thinning with distance.
  const s = BD.scrub, F = floraOf(L), sr = rng(BD.seed + 9), bush = F.crowns('shrub', sr, 0.9, 1.4);
  for (let z = g.z0 + s.north; z <= Z1 + s.reach; z += s.step) for (let x = g.x0 - s.reach; x <= X1 + s.reach; x += s.step) {
    const px = x + (sr() - 0.5) * s.step, pz = z + (sr() - 0.5) * s.step, r = sr(), pick = sr(), size = sr();
    const d = Math.hypot(Math.max(g.x0 - px, 0, px - X1), Math.max(g.z0 - pz, 0, pz - Z1));
    if (d < s.clear || d > s.reach || grid.kind(px, pz) !== K.earth) continue;
    const y = surfaceY(px, pz), steep = Math.abs(surfaceY(px + 1.5, pz) - surfaceY(px - 1.5, pz)) + Math.abs(surfaceY(px, pz + 1.5) - surfaceY(px, pz - 1.5)) > s.bank * 3;
    if (y < s.minY || (!steep && (r > s.share * (1 - 0.6 * d / s.reach) || L.data.roads.some((rd) => distToPolyline(rd.pts, px, pz) < s.road)))) continue;
    if (pick < (steep ? 0.68 : 0.48)) {
      const R = 1.8 + size * 1.6, h = 2.0 + size * 1.8;
      t[0].put(trunk, 0.7, h + sink, 0.7, 0, px, y + (h - sink) / 2, pz);
      t[1].put(mid, R * 1.2, R * 0.85, R * 1.2, pick * 40, px, y + h + R * 0.3, pz);
    } else if (pick < 0.84) bush.put(mid, 1.0 + size * 1.1, 0.7 + size * 0.6, 1.0 + size * 1.1, 0, px, y + 0.5 + size * 0.3, pz);
    else if (pick < 0.92) for (let i = 0; i < 3; i++) F.cane(px + (sr() - 0.5) * 1.2, surfaceY(px, pz), pz + (sr() - 0.5) * 1.2, 4 + sr() * 3, sr);
    else F.banana(px, y - 0.3, pz, sr);   // set into the slope
  }
  // Dense trees pressed closely behind and flanking Tin Hau Temple (62.66, -169.49) and northeast slopes
  const extraTrees = [
    [68, -182, 3.6], [76, -176, 3.8], [74, -162, 3.5], [58, -184, 3.4], [52, -179, 3.2],
    [62, -186, 3.9], [72, -188, 3.7], [80, -169, 3.5], [70, -155, 3.0], [50, -172, 2.8],
    [36, -34, 3.2], [48, -42, 3.5], [62, -32, 3.1], [76, -46, 3.4], [54, -64, 3.3], [70, -72, 3.5],
  ];
  for (let x = -104; x <= 104; x += 16) for (const z of [74, 92]) {
    extraTrees.push([x + (sr() - 0.5) * 6, z + (sr() - 0.5) * 6, 3.8 + sr() * 1.7]);
  }
  for (const [px, pz, R] of extraTrees) {
    const y = surfaceY(px, pz), h = 2.6;
    t[0].put(trunk, 0.8, h + sink, 0.8, 0, px, y + (h - sink) / 2, pz);
    t[1].put(mid, R, R * 0.78, R, px * 0.3, px, y + h + R * 0.32, pz);
  }
}

// Forested hills surrounding the village and across Hebe Haven: near/mid ring shows lumpy tree-crown crests
// and shaded gullies; far ranges step back into humid coastal haze.
function buildRidges(b) {
  const rnd = rng(BD.seed + 21);
  for (const [dist, hgt, haze, a0, a1, nearRing] of BD.ridges) {
    const pos = [], nor = [], idx = [], n = nearRing ? 320 : 180, ph = [rnd() * 6.3, rnd() * 6.3, rnd() * 6.3];
    const crownAmp = nearRing ? 8.0 : haze < 0.5 ? 4.5 : 1.5;
    const radAt = (a) => nearRing ? dist - 310 * Math.pow(Math.max(0, Math.sin(a)), 0.75) : dist;
    const hAt = (u, a) => {
      const end = nearRing ? 1 : Math.min(1, Math.min(u, 1 - u) * 8);
      const back = nearRing ? 1 + 0.55 * Math.max(0, Math.sin(a)) : 1;
      const ridge = 0.56 + 0.17 * Math.sin(a * 2.1 + ph[0]) + 0.14 * Math.cos(a * 3.7 + ph[1]) + 0.09 * Math.sin(a * 6.3 + ph[2]) + 0.05 * Math.sin(a * 13.0 + ph[0]);
      const crowns = crownAmp * (0.5 + 0.5 * Math.sin(a * 58 + ph[0]) * Math.cos(a * 29 + ph[1]) + 0.45 * Math.abs(Math.sin(a * 103 + ph[2])) + 0.25 * Math.sin(a * 167));
      return hgt * back * end * Math.max(0.22, ridge) + crowns;
    };
    for (let i = 0; i <= n; i++) {
      const u = i / n, a = a0 + (a1 - a0) * u, r0 = radAt(a), top = hAt(u, a), slope = (hAt(u + 0.004, a + 0.012) - top) * 3.2;
      const cx = Math.cos(a), cz = Math.sin(a), tx = -cz, tz = cx, span = nearRing ? 115 : hgt * 1.1;
      for (const [r, y, ny] of [[r0, -10, 0.48], [r0 + span * 0.5, Math.max(4, top * 0.58), 0.68], [r0 + span, Math.max(8, top), 0.84]]) {
        pos.push(cx * r, y, cz * r); const k = Math.sqrt(1 - ny * ny);
        const nx = -cx * k + tx * slope * 0.08, nz = -cz * k + tz * slope * 0.08, l = Math.hypot(nx, ny, nz) || 1;
        nor.push(nx / l, ny / l, nz / l);
      }
      if (i) { const q = (i - 1) * 3; idx.push(q, q + 3, q + 1, q + 1, q + 3, q + 4, q + 1, q + 4, q + 2, q + 2, q + 4, q + 5); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
    g.setIndex(idx);
    b.add(nwHill(haze, dist), g);
  }
}

// ------------------------------------------------------------------ the whole backdrop
// L: the layout of src/namwai_layout.js. Adds the surroundings to WorldBuilder b. -> { colliders }
export function buildBackdrop(b, M, L) {
  const gm = groundMaterials(M), R = propMaterials(M), B = new Batcher(b), grid = landuse(L), H = terrainHeight(L, grid);
  const m = {
    ground: nwFar(BD.waterY),
    water: nwWater(1, 0.3),
    wall: nwFarWall('conc', [0.64, 0.63, 0.60]),
    road: nwFarRoad(G.roadWidth / 2),
    white: R.white, dark: R.dark, red: R.red, glass: namwaiWindowMat(M),
    hall: nwFarWall('tile', [0.78, 0.24, 0.16]),
    eave: nwFarWall('roof', [0.34, 0.07, 0.07]),
    plaster: BD.village.plaster.map((i) => nwFarWall('plaster', PLASTER[i].rgb)),
    tile: BD.village.tile.map((i) => nwFarWall('tile', TILES[i].rgb)),
    roof: BD.village.roof.map((i) => nwFarWall('roof', ROOFS[i].rgb)),
    tank: nwFarWall('plaster', [0.22, 0.36, 0.56]),
    hull: [nwHull([0.60, 0.60, 0.57], 0, BD.waterY), nwHull([0.16, 0.30, 0.40], 0, BD.waterY)], hullWood: nwHull([0.22, 0.14, 0.08], 1, BD.waterY),
    deck: nwFarWall('conc', [0.56, 0.52, 0.44]), canopy: nwFarWall('roof', [0.42, 0.45, 0.36]), buoy: nwFarWall('plaster', [0.85, 0.42, 0.12]),
    templeRoof: (() => { const tm = tint(M.roof, 0.06, 0.46, 0.22); tm.roughness = 0.28; return tm; })(),
  };
  const surfaceY = buildTerrain(B, L, grid, H, m);
  L.surfaceY = surfaceY;
  m.ground.userData.seabed = true;
  const { x0, z0, nx, nz, cell } = L.ground;
  m.water.userData.sea = { minX:x0, maxX:x0+nx*cell, minZ:z0, maxZ:z0+nz*cell, y:BD.waterY };
  buildWater(b, m.water);
  buildShore(B, L, H, m.wall);
  buildRoads(B, L, surfaceY, m.road);
  buildBoats(B, grid, m);
  buildVillage(B, L, surfaceY, m);
  buildFarVillas(B, grid, surfaceY, m);
  buildTemple(B, L, surfaceY, m);
  buildTrees(B, M, L, grid, surfaceY);
  buildRidges(b);
  B.flush();
  return { colliders: 0 };
}
