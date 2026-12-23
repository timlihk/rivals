// What structural destruction looks like beyond the cut itself (src/struct_cut.js):
//   holeRim     the broken masonry lining a hole through a wall (the wall is drawn as a hollow box);
//   blockRuin   the inner faces and tops of a collapsed block's wall stubs, and its rubble fill;
//   throwPieces the removed part of the real wall or building as a few rigid pieces that are blown out or fall,
//               tumble and sink away (they keep the wall's own material);
//   burst       loose chunks (the shared debris pool, src/fx.js addDebris) and hanging dust (the particle pool).
// One break material for every broken face (vertex colours per damage class, a grain from the world position),
// compiled with the other destruction materials in match preparation (src/fx.js warm). Counts come from
// STRUCT's per-tier tables. Nothing here collides.
import * as THREE from 'three';
import { STRUCT as S } from './config_struct.js';
import { withAO } from './materials.js';
import { tierCap } from './config_fx_tablet.js';
import { TILE } from './fx_atlas.js';
import { makeRnd, fanCount } from './struct_math.js';
import { lookOf, chunkColour } from './struct_plan.js';

const _p = new THREE.Vector3(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color(), _q = new THREE.Quaternion(), _ax = new THREE.Vector3();
const PUFF = { pos: _p, vel: _v, color: null, life: 0, size0: 0, size1: 0, alpha: 1, additive: false, gravity: 0, drag: 0.9, tile: TILE.billow, rot: 0, rotVel: 0, fadeIn: 0.12, wind: 0.6 };
const PIECES_MAX = 40;

export function breakMaterial() {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.96, metalness: 0, flatShading: true });
  mat.name = 'struct break';
  mat.envMapIntensity = 0; // broken masonry mirrors nothing
  withAO(mat, 'structbreak', (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', [
      '#include <color_fragment>',
      'vec3 sq = vWPosAO * 9.0;',
      'float sg = fract(sin(dot(floor(sq), vec3(12.99, 78.23, 37.72))) * 43758.55);',
      'float sf = fract(sin(dot(floor(sq * 3.7), vec3(26.65, 91.17, 53.31))) * 24634.63);',
      'diffuseColor.rgb *= 0.72 + 0.36 * sg + 0.16 * sf;',
    ].join('\n'));
  });
  return mat;
}

// flat-shaded triangles with a colour each: tris = [[p0, p1, p2, [r, g, b]], ...]; toward: a point the faces look at
function facets(tris, mat) {
  const n = tris.length, pos = new Float32Array(n * 9), col = new Float32Array(n * 9);
  tris.forEach((t, i) => {
    for (let k = 0; k < 3; k++) { pos.set(t[k], i * 9 + k * 3); col.set(t[3], i * 9 + k * 3); }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'struct break';
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = true;
  Object.assign(mesh.userData, { structOwn: true, noPropCull: true, _sliced: true });
  return mesh;
}
// a triangle wound so that it faces the point `to`
function facing(a, b, c, to, col) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  return (nx * (to[0] - a[0]) + ny * (to[1] - a[1]) + nz * (to[2] - a[2]) >= 0) ? [a, b, c, col] : [a, c, b, col];
}

// a broken lump: a squashed box of side `size`, turned at random, as triangles facing outwards
function lump(tris, at, size, rnd, col) {
  const yaw = rnd() * Math.PI, tilt = (rnd() - 0.5) * 0.9, cy = Math.cos(yaw), sy = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt);
  const h = [size * (0.5 + rnd() * 0.5), size * (0.18 + rnd() * 0.3), size * (0.35 + rnd() * 0.5)];
  const P = [];
  for (let k = 0; k < 8; k++) {
    const x = (k & 1 ? 1 : -1) * h[0] * (0.8 + rnd() * 0.2), y = (k & 2 ? 1 : -1) * h[1], z = (k & 4 ? 1 : -1) * h[2] * (0.8 + rnd() * 0.2);
    const y2 = y * ct - z * st, z2 = y * st + z * ct;
    P.push([at[0] + x * cy + z2 * sy, at[1] + y2, at[2] - x * sy + z2 * cy]);
  }
  const far = (i) => [at[0] + (P[i][0] - at[0]) * 50, at[1] + (P[i][1] - at[1]) * 50, at[2] + (P[i][2] - at[2]) * 50];
  for (const [a, b, c, d] of [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]]) {
    const to = far(a).map((v, k) => (v + far(c)[k]) / 2), shade = col.map((v) => v * (0.8 + rnd() * 0.3));
    tris.push(facing(P[a], P[b], P[c], to, shade), facing(P[a], P[c], P[d], to, shade));
  }
}

export class StructView {
  constructor(game, parent) {
    this.game = game;
    this.mat = breakMaterial();
    this.group = new THREE.Group();
    this.group.name = 'struct';
    (parent || game.scene).add(this.group);
    this.byKey = new Map();  // region key -> meshes (rims, ruins)
    this.pieces = [];        // rigid pieces in flight
    this.warm = facets([[[0, -1e4, 0], [0.01, -1e4, 0], [0, -1e4, 0.01], [0.3, 0.3, 0.3]]], this.mat);
    this.warm.visible = false; this.warm.frustumCulled = false; this.warm.castShadow = false;
    this.group.add(this.warm);
    this.stats = { pieces: 0, loose: 0, puffs: 0 };
  }
  setWarmVisible(on) { this.warm.visible = !!on; }
  _tier(table) { return tierCap(table, this.game.qualityLevel || 'high', table.tablet); }
  _colour(cls, rnd, dark = 1) {
    const [a, b] = lookOf(cls), t = rnd(), k = (0.8 + rnd() * 0.35) * dark;
    return [(a[0] + (b[0] - a[0]) * t) * k, (a[1] + (b[1] - a[1]) * t) * k, (a[2] + (b[2] - a[2]) * t) * k];
  }
  _set(key, mesh) {
    this.clear(key);
    if (!mesh) return;
    this.group.add(mesh);
    this.byKey.set(key, mesh);
  }
  clear(key) {
    const m = this.byKey.get(key);
    if (m) { this.group.remove(m); m.geometry.dispose(); this.byKey.delete(key); }
  }
  reset() {
    for (const key of [...this.byKey.keys()]) this.clear(key);
    for (const p of this.pieces) this._drop(p);
    this.pieces = [];
  }

  // The lining of every hole of one wall. holes: [{ outline ([u, v] ring), flat, seed }]; depth [w0, w1]: where
  // the wall's two faces are drawn along its thin axis.
  holeRims(key, w, holes, depth) {
    const tris = [], c = w.c, at = (u, v, d) => (w.ax === 0 ? [d, c.minY + v, w.lo + u] : [w.lo + u, c.minY + v, d]);
    const [w0, w1] = depth, wm = (w0 + w1) / 2, e = 1e-3;
    for (const h of holes) {
      const rnd = makeRnd(h.seed * 40503 + 7), ring = h.outline.map(([u, v]) => [Math.max(0, Math.min(w.L, u)), Math.max(0, Math.min(w.H, v))]);
      const cu = ring.reduce((s, p) => s + p[0], 0) / ring.length, cv = ring.reduce((s, p) => s + p[1], 0) / ring.length, mid = at(cu, cv, wm);
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length];
        // an edge along the wall's own edge or along a floor threshold has no lining
        const onEdge = (k, lim) => Math.abs(a[k] - lim) < e && Math.abs(b[k] - lim) < e;
        if (onEdge(0, 0) || onEdge(0, w.L) || onEdge(1, w.H) || onEdge(1, 0) || (h.flat && Math.abs(a[1] - b[1]) < e && a[1] <= h.v0 + e)) continue;
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.01) continue;
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], out = [m[0] - cu, m[1] - cv], ol = Math.hypot(out[0], out[1]) || 1;
        const push = (p, k) => [p[0] + out[0] / ol * k, p[1] + out[1] / ol * k];
        // two bands front to back with a ragged middle line pushed into the wall
        const ma = push(a, 0.01 + rnd() * 0.05), mb = push(b, 0.01 + rnd() * 0.05), mm = push(m, rnd() * 0.07);
        const A0 = at(a[0], a[1], w0), B0 = at(b[0], b[1], w0), A1 = at(a[0], a[1], w1), B1 = at(b[0], b[1], w1);
        const AM = at(ma[0], ma[1], wm + (rnd() - 0.5) * (w1 - w0) * 0.3), BM = at(mb[0], mb[1], wm + (rnd() - 0.5) * (w1 - w0) * 0.3), MM = at(mm[0], mm[1], wm);
        const M0 = at(m[0], m[1], w0), M1 = at(m[0], m[1], w1);
        for (const [p, q, r] of [[A0, M0, AM], [M0, MM, AM], [M0, B0, MM], [B0, BM, MM], [AM, MM, A1], [MM, M1, A1], [MM, BM, M1], [BM, B1, M1]]) tris.push(facing(p, q, r, mid, this._colour(w.cls, rnd)));
      }
    }
    // what fell out lies at the foot of a hole that reaches the floor, on both sides
    for (const h of holes) {
      if (!h.flat && h.v0 > 0.02) continue;
      const rnd = makeRnd(h.seed * 9973 + 11), us = h.outline.map((p) => p[0]), u0 = Math.max(0, Math.min(...us)), u1 = Math.min(w.L, Math.max(...us));
      // the wall's footing shows across the threshold: broken, dusty, a little proud of the floor
      if (h.flat) {
        const k = 4, y = h.v0 + 0.012;
        for (let i = 0; i < k; i++) {
          const a = u0 + (u1 - u0) * i / k, b2 = u0 + (u1 - u0) * (i + 1) / k, m = (w0 + w1) / 2 + (rnd() - 0.5) * (w1 - w0) * 0.4;
          const A0 = at(a, y, w0 - 0.03), B0 = at(b2, y, w0 - 0.03), A1 = at(a, y, w1 + 0.03), B1 = at(b2, y, w1 + 0.03), M = at((a + b2) / 2, y + 0.02 + rnd() * 0.04, m);
          for (const [p, q] of [[A0, B0], [B0, B1], [B1, A1], [A1, A0]]) tris.push(facing(p, q, M, [M[0], 1e3, M[2]], this._colour(w.cls, rnd, 0.7 + rnd() * 0.3)));
        }
      }
      const n = Math.min(S.holeLumps.max, Math.round((u1 - u0) * S.holeLumps.perM));
      for (let i = 0; i < n; i++) {
        const size = S.holeLumps.size[0] + (S.holeLumps.size[1] - S.holeLumps.size[0]) * rnd() * rnd(), far = rnd() * rnd() * S.holeLumps.spill;
        const d = rnd() < 0.5 ? w0 - far : w1 + far, p = at(u0 - 0.2 + (u1 - u0 + 0.4) * rnd(), h.v0 + size * 0.16, d);
        lump(tris, p, size, rnd, this._colour(w.cls, rnd, 0.75 + rnd() * 0.45));
      }
    }
    this._set(key, tris.length ? facets(tris, this.mat) : null);
  }

  // The broken faces of a collapsed block: stub tops, inner faces and ends, and the rubble fill.
  blockRuin(key, b, layout, seed) {
    const c = b.c, y0 = c.minY, tris = [], rnd = makeRnd(seed * 31 + 5), up = [(c.minX + c.maxX) / 2, y0 + 50, (c.minZ + c.maxZ) / 2];
    const quad = (p, q, r, s, to, dark = 1) => { const col = this._colour(b.cls, rnd, dark); tris.push(facing(p, q, r, to, col), facing(p, r, s, to, col)); };
    for (const col of layout.cols) {
      if (col.h <= 0.02) continue;
      const f = col.face, y1 = y0 + col.h, yb = y0;
      // a ragged top: two facets per stub with a raised middle
      const mx = (f.minX + f.maxX) / 2, mz = (f.minZ + f.maxZ) / 2, peak = [mx, y1 + rnd() * 0.07, mz];
      const P = [[f.minX, y1, f.minZ], [f.maxX, y1, f.minZ], [f.maxX, y1, f.maxZ], [f.minX, y1, f.maxZ]];
      for (let k = 0; k < 4; k++) tris.push(facing(P[k], P[(k + 1) % 4], peak, up, this._colour(b.cls, rnd)));
      // the inner face and the two ends (the outer face is the real wall, cut off at the stub's height)
      const ym = (y1 + yb) / 2;
      if (col.n[0]) {
        const inner = col.n[0] > 0 ? f.minX : f.maxX;
        quad([inner, yb, f.minZ], [inner, y1, f.minZ], [inner, y1, f.maxZ], [inner, yb, f.maxZ], [inner - col.n[0] * 9, ym, mz], 0.85);
        quad([f.minX, yb, f.minZ], [f.maxX, yb, f.minZ], [f.maxX, y1, f.minZ], [f.minX, y1, f.minZ], [mx, ym, f.minZ - 9], 0.9);
        quad([f.minX, yb, f.maxZ], [f.maxX, yb, f.maxZ], [f.maxX, y1, f.maxZ], [f.minX, y1, f.maxZ], [mx, ym, f.maxZ + 9], 0.9);
      } else {
        const inner = col.n[1] > 0 ? f.minZ : f.maxZ;
        quad([f.minX, yb, inner], [f.minX, y1, inner], [f.maxX, y1, inner], [f.maxX, yb, inner], [mx, ym, inner - col.n[1] * 9], 0.85);
        quad([f.minX, yb, f.minZ], [f.minX, yb, f.maxZ], [f.minX, y1, f.maxZ], [f.minX, y1, f.minZ], [f.minX - 9, ym, mz], 0.9);
        quad([f.maxX, yb, f.minZ], [f.maxX, yb, f.maxZ], [f.maxX, y1, f.maxZ], [f.maxX, y1, f.minZ], [f.maxX + 9, ym, mz], 0.9);
      }
    }
    // the rubble fill: a rough heightfield over the footprint, sloping to the ground at the edge when low
    const cell = S.rubbleCell, nx = Math.max(2, Math.round((c.maxX - c.minX) / cell)), nz = Math.max(2, Math.round((c.maxZ - c.minZ) / cell));
    const low = layout.fill < 0.6, H = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const edge = Math.min(i, nx - i, j, nz - j) * cell;
      const k = low ? Math.min(1, 0.12 + edge / 0.7) : 1;
      H.push(y0 + layout.fill * k + (rnd() - 0.5) * 2 * S.rubbleNoise * (low ? k : 1) + (rnd() < 0.12 ? rnd() * 0.22 : 0));
    }
    const pt = (i, j) => [c.minX + (c.maxX - c.minX) * i / nx, H[j * (nx + 1) + i], c.minZ + (c.maxZ - c.minZ) * j / nz];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = pt(i, j), d = pt(i + 1, j), e = pt(i + 1, j + 1), g = pt(i, j + 1);
      const flip = rnd() < 0.5;
      tris.push(facing(a, flip ? d : e, g, up, this._colour(b.cls, rnd, 0.75 + rnd() * 0.3)));
      tris.push(facing(flip ? d : a, flip ? e : d, flip ? g : e, up, this._colour(b.cls, rnd, 0.75 + rnd() * 0.3)));
    }
    // broken lumps and slabs lying on the heap and spilled round it (drawn only: the fill's collider is the heap)
    const spill = Math.min(b.margin, S.lumps.spill), n = Math.min(S.lumps.max, Math.round((c.maxX - c.minX) * (c.maxZ - c.minZ) * S.lumps.perM2));
    for (let i = 0; i < n; i++) {
      const out = low && rnd() < S.lumps.outside;
      const x = c.minX + (c.maxX - c.minX) * rnd() + (out ? (rnd() - 0.5) * 2 * spill : 0), z = c.minZ + (c.maxZ - c.minZ) * rnd() + (out ? (rnd() - 0.5) * 2 * spill : 0);
      const inside = x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ;
      const gi = Math.min(nx, Math.max(0, Math.round((x - c.minX) / (c.maxX - c.minX) * nx))), gj = Math.min(nz, Math.max(0, Math.round((z - c.minZ) / (c.maxZ - c.minZ) * nz)));
      const size = S.lumps.size[0] + (S.lumps.size[1] - S.lumps.size[0]) * rnd() * rnd();
      lump(tris, [x, (inside ? H[gj * (nx + 1) + gi] : y0) + size * 0.2, z], size, rnd, this._colour(b.cls, rnd, 0.7 + rnd() * 0.5));
    }
    this._set(key, facets(tris, this.mat));
  }

  // The removed part of the world as rigid pieces. removed: [{ mesh, polys }] (src/struct_cut.js); from: where the
  // force comes from ({x, y, z}) or null for a plain fall; n: how many pieces; floor: world y they sink through.
  throwPieces(removed, from, n, floor, seed) {
    if (!(n > 0)) return;
    const rnd = makeRnd(seed * 7 + 3), groups = new Map();
    let cx = 0, cy = 0, cz = 0, count = 0;
    for (const r of removed) for (const p of r.polys) { for (const v of p) { cx += v[0]; cy += v[1]; cz += v[2]; count++; } }
    if (!count) return;
    cx /= count; cy /= count; cz /= count;
    for (const r of removed) for (const p of r.polys) {
      const mx = p.reduce((s, v) => s + v[0], 0) / p.length, my = p.reduce((s, v) => s + v[1], 0) / p.length, mz = p.reduce((s, v) => s + v[2], 0) / p.length;
      // pieces by direction from the middle (and by height for a tall block)
      const sector = Math.floor(((Math.atan2(mz - cz + (my - cy) * 0.6, mx - cx + (my - cy) * 0.3) / (Math.PI * 2)) + 1) * n + (my > cy ? 0.5 : 0)) % n;
      const key = sector + ':' + r.mesh.id;
      let g = groups.get(key);
      if (!g) { g = { mesh: r.mesh, polys: [], sector }; groups.set(key, g); }
      g.polys.push(p);
    }
    const F = S.fall, motion = new Map();
    for (const g of groups.values()) {
      if (this.pieces.length >= PIECES_MAX) this._drop(this.pieces.shift());
      const piece = this._piece(g.mesh, g.polys);
      if (!piece) continue;
      let m = motion.get(g.sector);
      if (!m) {
        const o = piece.position, dx = from ? o.x - from.x : (rnd() - 0.5), dy = from ? o.y - from.y : 0, dz = from ? o.z - from.z : (rnd() - 0.5), l = Math.hypot(dx, dy, dz) || 1;
        const sp = from ? F.push * (0.6 + rnd() * 0.8) : 0.5 + rnd() * 0.8;
        m = { v: [dx / l * sp, from ? 1.2 + rnd() * 1.6 : -rnd() * 0.6, dz / l * sp], axis: [rnd() - 0.5, (rnd() - 0.5) * 0.4, rnd() - 0.5], w: F.spin * (0.4 + rnd()) * (from ? 1 : 0.45), delay: from ? 0 : rnd() * 0.35 };
        motion.set(g.sector, m);
      }
      this.group.add(piece);
      this.pieces.push({ mesh: piece, v: new THREE.Vector3(...m.v), axis: new THREE.Vector3(...m.axis).normalize(), w: m.w, t: -m.delay, floor, rest: false });
      this.stats.pieces++;
    }
  }
  // one rigid piece: the polygons of one source mesh about their centre, with its material
  _piece(real, polys) {
    const src = real.geometry, names = Object.keys(src.attributes).filter((k) => !src.attributes[k].isInstancedBufferAttribute);
    const tris = fanCount(polys);
    if (!tris) return null;
    const arrays = names.map((k) => new Float32Array(tris * 3 * src.attributes[k].itemSize));
    let cx = 0, cy = 0, cz = 0, cn = 0;
    for (const p of polys) for (const v of p) { cx += v[0]; cy += v[1]; cz += v[2]; cn++; }
    cx /= cn; cy /= cn; cz /= cn;
    let v = 0;
    const put = (rec) => {
      let o = 3;
      for (let a = 0; a < names.length; a++) {
        const size = src.attributes[names[a]].itemSize;
        if (names[a] === 'position') { arrays[a][v * 3] = rec[0] - cx; arrays[a][v * 3 + 1] = rec[1] - cy; arrays[a][v * 3 + 2] = rec[2] - cz; }
        else arrays[a].set(rec.subarray(o, o + size), v * size);
        o += size;
      }
      v++;
    };
    for (const p of polys) for (let k = 1; k + 1 < p.length; k++) { put(p[0]); put(p[k]); put(p[k + 1]); }
    const geo = new THREE.BufferGeometry();
    names.forEach((k, a) => geo.setAttribute(k, new THREE.BufferAttribute(arrays[a], src.attributes[k].itemSize)));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, real.material);
    mesh.name = 'struct piece';
    mesh.position.set(cx, cy, cz);
    mesh.castShadow = false; mesh.receiveShadow = real.receiveShadow;
    mesh.layers.mask = real.layers.mask;
    Object.assign(mesh.userData, { structOwn: true, noPropCull: true, _sliced: true, noAO: true });
    return mesh;
  }
  _drop(p) { if (!p) return; this.group.remove(p.mesh); p.mesh.geometry.dispose(); }

  // loose chunks and dust at pos, thrown along n ({x, y, z}, may be null: all round). scale: 1 a hole.
  burst(pos, n, cls, scale, seed, floor) {
    const fx = this.game.fx;
    if (!fx) return;
    const rnd = makeRnd(seed * 97 + 11), col = chunkColour(cls), spin = makeRnd(seed ^ 0x51ed);
    const loose = Math.round(this._tier(S.debris) * scale), puffs = Math.round(this._tier(S.dust) * Math.min(2.5, scale));
    if (fx.addDebris) for (let i = 0; i < loose; i++) {
      const side = n ? (rnd() < 0.7 ? 1 : -1) : 0, sp = 1.5 + rnd() * 5;
      _p.set(pos.x + (rnd() - 0.5) * 0.9 * scale, pos.y + (rnd() - 0.3) * 0.9 * scale, pos.z + (rnd() - 0.5) * 0.9 * scale);
      _v.set((n ? n.x * side * sp : 0) + (rnd() - 0.5) * 3.5, 0.5 + rnd() * 3.8, (n ? n.z * side * sp : 0) + (rnd() - 0.5) * 3.5);
      const k = 0.05 + Math.pow(rnd(), 1.8) * 0.2, d = 0.75 + rnd() * 0.5;
      _c.setRGB(col[0] * d, col[1] * d, col[2] * d);
      fx.addDebris(_p, _v, _s.set(k, k * (0.5 + rnd() * 0.5), k * (0.6 + rnd() * 0.6)), _c, 4 + rnd() * 4, floor, spin, true, cls === 'wood' ? 'wood' : 'concrete');
      this.stats.loose++;
    }
    if (!fx.particles) return;
    const dc = new THREE.Color(0.34 + col[0] * 0.55, 0.32 + col[1] * 0.55, 0.3 + col[2] * 0.55);
    for (let i = 0; i < puffs; i++) {
      _p.set(pos.x + (rnd() - 0.5) * 1.6 * scale, pos.y + (rnd() - 0.2) * 1.2 * scale, pos.z + (rnd() - 0.5) * 1.6 * scale);
      _v.set((rnd() - 0.5) * 1.1 + (n ? n.x * (rnd() - 0.3) * 1.4 : 0), 0.15 + rnd() * 0.5, (rnd() - 0.5) * 1.1 + (n ? n.z * (rnd() - 0.3) * 1.4 : 0));
      PUFF.color = dc; PUFF.life = 3 + rnd() * 3.5; PUFF.size0 = 0.7 * Math.min(1.6, scale); PUFF.size1 = (2.2 + rnd() * 1.6) * Math.min(1.8, scale);
      PUFF.alpha = 0.34 + rnd() * 0.2; PUFF.rot = rnd() * 6.28; PUFF.rotVel = (rnd() - 0.5) * 0.3; PUFF.tile = i % 2 ? TILE.billow : TILE.smoke; PUFF.floor = undefined;
      fx.particles.spawn(PUFF);
      this.stats.puffs++;
    }
  }

  update(dt) {
    if (!this.pieces.length) return;
    const F = S.fall;
    let gone = false;
    for (const p of this.pieces) {
      p.t += dt;
      if (p.t <= 0) continue;
      const m = p.mesh, left = F.time - p.t;
      if (!p.rest) {
        p.v.y -= F.gravity * dt;
        m.position.addScaledVector(p.v, dt);
        m.quaternion.premultiply(_q.setFromAxisAngle(_ax.copy(p.axis), p.w * dt));
        const r = m.geometry.boundingSphere ? m.geometry.boundingSphere.radius * 0.35 : 0.2;
        if (m.position.y - r <= p.floor) { m.position.y = p.floor + r; p.rest = true; }
      }
      if (left < F.sink) { const k = Math.max(0, left / F.sink); m.scale.setScalar(k); m.position.y -= dt * 0.25; }
      if (left <= 0) { this._drop(p); p.dead = true; gone = true; }
    }
    if (gone) this.pieces = this.pieces.filter((p) => !p.dead);
  }
}
