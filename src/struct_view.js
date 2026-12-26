// What structural destruction looks like beyond the cut itself (src/struct_cut.js):
//   holeRims    the broken section lining every hole of a wall (coat, core, bars or splinters: src/struct_geo.js)
//               and the lumps lying at its foot;
//   blockRuin   the broken tops and inner faces of a collapsed block's wall stubs, and its rubble heap;
//   throwPieces the removed part of the real wall or building as a few rigid sheets that are blown out or fall
//               (they keep the wall's own material);
//   burst       chunks that fly, bounce and stay as rubble (src/struct_chunks.js), a blast of dust through the
//               opening, a skirt of dust along the ground, grit and dust that keep trickling from the break.
// One break material for every broken face (src/struct_mat.js), compiled with the other destruction materials
// in match preparation (src/fx.js warm). Counts come from STRUCT's per-tier tables. Nothing here collides.
import * as THREE from 'three';
import { STRUCT as S } from './config_struct.js';
import { tierCap } from './config_fx_tablet.js';
import { TILE } from './fx_atlas.js';
import { makeRnd, fanCount } from './struct_math.js';
import { lookOf } from './struct_plan.js';
import { breakMaterial } from './struct_mat.js';
import { patchDepth } from './struct_cut.js';
import { soup, lining, lumpOf, chunkOf, rock, plate, rod, KIND, madeOf } from './struct_geo.js';
import { WallTints } from './struct_tint.js';
import { heapHeights } from './struct_heap.js';
import { StructChunks } from './struct_chunks.js';
import { houseSoup, breachSoup } from './struct_house_view.js';

const _p = new THREE.Vector3(), _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _ax = new THREE.Vector3();
const PUFF = { pos: _p, vel: _v, color: null, life: 0, size0: 0, size1: 0, alpha: 1, additive: false, gravity: 0, drag: 0.9, tile: TILE.billow, rot: 0, rotVel: 0, fadeIn: 0.12, wind: 0.6, floor: undefined };
const PIECES_MAX = 40, TRICKLES_MAX = 8;

export { breakMaterial };

// a triangle soup (src/struct_geo.js) as a mesh
function meshOf(G, mat, out = null) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(G.pos), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(G.col), 3));
  geo.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(G.kind), 1));
  // where its light is read, relative to itself (src/struct_mat.js aOut): one offset for the whole mesh, towards
  // the viewer's side (a wall's section: w 1), or one per vertex as it is (a ruin: out(x, y, z), w 0)
  const n = G.kind.length, ao = new Float32Array(n * 4), each = typeof out === 'function';
  if (out) for (let i = 0; i < n; i++) {
    const o = each ? out(G.pos[i * 3], G.pos[i * 3 + 1], G.pos[i * 3 + 2]) : out;
    ao[i * 4] = o[0]; ao[i * 4 + 1] = o[1]; ao[i * 4 + 2] = o[2]; ao[i * 4 + 3] = each ? 0 : 1;
  }
  geo.setAttribute('aOut', new THREE.BufferAttribute(ao, 4));
  geo.setIndex(G.idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'struct break';
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.customDepthMaterial = patchDepth(); // (the shadow material of everything a break leaves: src/struct_cut.js)
  mesh.matrixAutoUpdate = true;
  Object.assign(mesh.userData, { structOwn: true, noPropCull: true, _sliced: true });
  return mesh;
}
// a flat four-cornered face of one colour and kind (its own vertices: a hard edge all round)
function quad(G, p, q, r, s, col, kind) {
  const at = G.kind.length;
  for (const v of [p, q, r, s]) { G.pos.push(v[0], v[1], v[2]); G.col.push(col[0], col[1], col[2]); G.kind.push(kind); }
  G.idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
}

export class StructView {
  constructor(game, parent) {
    this.game = game;
    this.mat = breakMaterial();
    this.group = new THREE.Group();
    this.group.name = 'struct';
    (parent || game.scene).add(this.group);
    this.byKey = new Map();  // region key -> mesh (linings, ruins)
    this.pieces = [];        // rigid sheets in flight
    this.trickles = [];      // breaks still shedding dust: { pts, left, next, col, floor, rnd }
    this.tints = new WallTints(game); // what colour each wall is drawn in
    this.chunks = new StructChunks(game, this.group, (table) => tierCap(table, 'ultra', table.tablet));
    const W = soup();
    quad(W, [0, -1e4, 0], [0.01, -1e4, 0], [0.01, -1e4, 0.01], [0, -1e4, 0.01], [0.3, 0.3, 0.3], 0);
    this.warm = meshOf(W, this.mat);
    this.warm.visible = false; this.warm.frustumCulled = false; this.warm.castShadow = false;
    this.group.add(this.warm);
    this.stats = { pieces: 0, loose: 0, puffs: 0 };
  }
  // (the warm frame also draws the sun's shadow pass with the warm mesh in it: its depth material, which the
  // patches of a cut share (src/struct_cut.js patchDepth), has its one program linked there and not at the
  // first hole or collapse of the match; the chunk pools' likewise, src/struct_chunks.js)
  setWarmVisible(on) {
    this.warm.visible = !!on; this.warm.castShadow = !!on; this.chunks.setWarmVisible(!!on);
    const sm = this.game.renderer && this.game.renderer.shadowMap;
    if (on && sm) sm.needsUpdate = true;
  }
  _tier(table) { return tierCap(table, this.game.qualityLevel || 'high', table.tablet); }
  // a broken colour of class cls: its core (a rendered wall's is brick), or `of` 'coat' / 'brick'. tint: the
  // colour the wall itself is drawn in (src/struct_tint.js): its coat has that colour, split timber a paler one
  _colour(cls, rnd, dark = 1, of = null, tint = null) {
    let [a, b] = of === 'coat' ? (S.coat[cls] || S.coat.concrete) : of === 'brick' || cls === 'render' ? S.look.brick : lookOf(cls);
    if (tint && of === 'coat') { a = tint; b = [tint[0] * 0.8, tint[1] * 0.8, tint[2] * 0.8]; }
    else if (tint && cls === 'wood') { const m = (q) => q.map((v, i) => v * 0.5 + Math.min(0.7, tint[i] * 1.5) * 0.5); a = m(a); b = m(b); }
    // (the fine rubble of a heap is half mortar and dust, whatever the wall was made of)
    if (of === 'dust') { const g = S.look.dust, m = (q) => q.map((v, i) => v * 0.45 + g[i] * 0.55); a = m(a); b = m(b); }
    const t = rnd(), k = (0.8 + rnd() * 0.35) * dark;
    const c = [(a[0] + (b[0] - a[0]) * t) * k, (a[1] + (b[1] - a[1]) * t) * k, (a[2] + (b[2] - a[2]) * t) * k];
    // nothing broken is white: a coat that came off a white wall is dusty and shows its underside
    const top = Math.max(c[0], c[1], c[2]), cap = S.look.brightest;
    return top > cap ? c.map((v) => v * cap / top) : c;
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
    this.pieces = []; this.trickles = [];
    this.chunks.reset();
  }

  // The section of every hole of one wall. holes: [{ outline ([u, v] ring), flat, seed, v0 }]; depth [w0, w1]:
  // where the wall's two faces are drawn along its thin axis.
  holeRims(key, w, holes, depth) {
    const G = soup(), c = w.c, at = (u, v, d) => (w.ax === 0 ? [d, c.minY + v, w.lo + u] : [w.lo + u, c.minY + v, d]);
    const [w0, w1] = depth;
    for (const h of holes) {
      const rnd = makeRnd(h.seed * 40503 + 7);
      lining(G, h.outline, { at, L: w.L, H: w.H, v0: h.v0, flat: h.flat, w0, w1, cls: w.cls, rnd, yaw: w.ax === 0 ? Math.PI / 2 : 0, colour: (dark, of) => this._colour(w.cls, rnd, dark, of, w.tint) });
    }
    // what fell out lies at the foot of a hole that reaches the floor, on both sides, thickest by the wall
    for (const h of holes) {
      if (!h.flat && h.v0 > 0.02) continue;
      const rnd = makeRnd(h.seed * 9973 + 11), us = h.outline.map((p) => p[0]), u0 = Math.max(0, Math.min(...us)), u1 = Math.min(w.L, Math.max(...us));
      const colour = (dark, of) => this._colour(w.cls, rnd, dark, of, w.tint), HL = S.holeLumps;
      // the wall's footing shows across the threshold: its core, broken off a little proud of the floor
      if (h.flat) {
        const k = 6, y = h.v0 + 0.012, core = madeOf(w.cls)[0];
        for (let i = 0; i < k; i++) {
          const a = u0 + (u1 - u0) * i / k, b = u0 + (u1 - u0) * (i + 1) / k, up = 0.01 + rnd() * 0.04;
          quad(G, at(a, y + up, w0 - 0.01), at(b, y + up * (0.5 + rnd()), w0 - 0.01), at(b, y + up * (0.5 + rnd()), w1 + 0.01), at(a, y + up, w1 + 0.01), colour(0.6 + rnd() * 0.3), core);
        }
      }
      const n = Math.min(HL.max, Math.round((u1 - u0) * HL.perM));
      for (let i = 0; i < n; i++) {
        const size = HL.size[0] + (HL.size[1] - HL.size[0]) * rnd() * rnd(), far = rnd() * rnd() * HL.spill;
        const d = rnd() < 0.5 ? w0 - far : w1 + far;
        lumpOf(G, w.cls, at(u0 - 0.25 + (u1 - u0 + 0.5) * rnd(), h.v0, d), size, rnd, colour);
      }
      // torn reinforcing bars lie bent among the pieces of a concrete wall
      if (madeOf(w.cls)[0] === KIND.concrete && n > 4) for (let i = 0; i < HL.bars; i++) {
        const far = 0.1 + rnd() * HL.spill * 0.6, a0 = at(u0 + (u1 - u0) * rnd(), h.v0 + 0.012, rnd() < 0.5 ? w0 - far : w1 + far), ang = rnd() * 6.283, len = 0.25 + rnd() * 0.45;
        const mid = [a0[0] + Math.cos(ang) * len, a0[1] + 0.02 + rnd() * 0.1, a0[2] + Math.sin(ang) * len], rust = S.lining.rust.map((v) => v * (0.7 + rnd() * 0.6)), bend = ang + (rnd() - 0.5) * 1.6;
        rod(G, a0, mid, S.lining.bar, rust); rod(G, mid, [mid[0] + Math.cos(bend) * len * 0.7, a0[1] + rnd() * 0.05, mid[2] + Math.sin(bend) * len * 0.7], S.lining.bar, rust);
      }
    }
    const reach = Math.abs(w1 - w0) + 0.15;
    this._set(key, G.idx.length ? meshOf(G, this.mat, w.ax === 0 ? [reach, 0, 0] : [0, 0, reach]) : null);
  }

  // The broken faces of a collapsed block: stub tops, inner faces and ends, and the rubble heap.
  blockRuin(key, b, layout, seed) {
    const c = b.c, y0 = c.minY, G = soup(), rnd = makeRnd(seed * 31 + 5), [core, coat] = madeOf(b.cls), LU = S.lumps;
    const colour = (dark, of) => this._colour(b.cls, rnd, dark, of, b.tint);
    for (const col of layout.cols) {
      if (col.h <= 0.02) continue;
      const f = col.face, y1 = y0 + col.h, x = col.n[0] !== 0;
      // the broken top: level with the wall outside, lower and uneven towards the inside
      const along = x ? [f.minZ, f.maxZ] : [f.minX, f.maxX], out = x ? (col.n[0] > 0 ? f.maxX : f.minX) : (col.n[1] > 0 ? f.maxZ : f.minZ), inn = x ? (col.n[0] > 0 ? f.minX : f.maxX) : (col.n[1] > 0 ? f.minZ : f.maxZ);
      const P = (a, d, y) => (x ? [d, y, a] : [a, y, d]), k = 3, drop = [];
      for (let i = 0; i <= k; i++) drop.push(0.02 + rnd() * 0.12);
      for (let i = 0; i < k; i++) {
        const a0 = along[0] + (along[1] - along[0]) * i / k, a1 = along[0] + (along[1] - along[0]) * (i + 1) / k;
        quad(G, P(a0, out, y1), P(a1, out, y1), P(a1, inn, y1 - drop[i + 1]), P(a0, inn, y1 - drop[i]), colour(0.8 + rnd() * 0.3), core);
        // the inner face under it (the outer face is the real wall, cut off at the stub's height)
        if (!b.hollow) quad(G, P(a0, inn, y1 - drop[i]), P(a1, inn, y1 - drop[i + 1]), P(a1, inn, y0), P(a0, inn, y0), colour(0.7 + rnd() * 0.2), core); // (a hut's wall has its own inside, still drawn)
        // split boards stand up out of a timber stub
        if (core === KIND.wood && rnd() < 0.3) {
          const a = a0 + (a1 - a0) * rnd(), wd = 0.03 + rnd() * 0.06, d = out + (inn - out) * rnd(), up = 0.05 + rnd() * rnd() * 0.26, c1 = colour(0.8 + rnd() * 0.4);
          quad(G, P(a - wd, d, y1 - 0.12), P(a + wd, d, y1 - 0.12), P(a + wd * 0.3, d, y1 + up), P(a - wd * 0.2, d, y1 + up * 0.8), c1, core);
        }
      }
      for (const [a, d] of [[along[0], drop[0]], [along[1], drop[k]]]) quad(G, P(a, out, y1), P(a, inn, y1 - d), P(a, inn, y0), P(a, out, y0), colour(0.75), core);
      // loose stones along the top break its straight line
      if (core !== KIND.wood) for (let i = 0; i < LU.crown; i++) {
        const size = 0.07 + rnd() * 0.13, a = along[0] + (along[1] - along[0]) * rnd(), d = out + (inn - out) * (0.25 + rnd() * 0.6);
        rock(G, P(a, d, y1 + size * 0.15), [size, size * (0.5 + rnd() * 0.5), size * (0.6 + rnd() * 0.4)], rnd, colour(0.75 + rnd() * 0.4), core === KIND.concrete ? core : KIND.lump);
      }
    }
    // the heap: fine rubble as an uneven mound (src/struct_heap.js), spilling past the footprint when the walls are down
    const low = layout.fill < 0.6, heap = heapHeights(c, layout, low ? Math.min(Math.max(b.margin, 0.3), LU.spill) : 0, S.rubbleCell, S.rubbleNoise, rnd);
    const base = G.kind.length, { nx, nz, x0, z0, dx, dz, h, jx, jz } = heap, THIN = 0.03;
    // (a hut leaves no heap: boards and its roof lie on its floor)
    if (!b.hollow) for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      // (dust is darker than the pieces lying on it, darkest where it thins out)
      const k = j * (nx + 1) + i, col = colour(0.5 + 0.3 * Math.min(1, h[k] / 0.25) + rnd() * 0.12, 'dust');
      // (where nothing lies the surface goes under the ground: the heap ends where it meets it, in a smooth line)
      G.pos.push(x0 + dx * i + jx[k], y0 + (h[k] < THIN ? -0.07 : h[k]), z0 + dz * j + jz[k]); G.col.push(col[0], col[1], col[2]); G.kind.push(KIND.rubble);
    }
    if (!b.hollow) for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, d = a + 1, e = a + nx + 2, g = a + nx + 1;
      if (Math.max(h[a], h[d], h[e], h[g]) < THIN) continue; // nothing lies there
      if ((i + j) & 1) G.idx.push(base + a, base + g, base + d, base + d, base + g, base + e); else G.idx.push(base + a, base + g, base + e, base + a, base + e, base + d);
    }
    const at = (x, z) => { const i = Math.round((x - x0) / dx), j = Math.round((z - z0) / dz); return b.hollow || i < 0 || j < 0 || i > nx || j > nz ? 0.01 : h[j * (nx + 1) + i]; };
    const W = c.maxX - c.minX, D = c.maxZ - c.minZ, area = W * D;
    // pieces of the walls and the roof lying on it: flat plates with the wall's own face on them, tilted, half buried
    const PL = S.plates, plates = Math.min(PL.max, Math.round(area * PL.perM2) + PL.min);
    for (let i = 0; i < plates; i++) {
      const x = c.minX + W * (0.15 + 0.7 * (rnd() + rnd()) / 2), z = c.minZ + D * (0.15 + 0.7 * (rnd() + rnd()) / 2);
      const len = Math.min(PL.size[0] + (PL.size[1] - PL.size[0]) * rnd(), Math.min(W, D) * 0.42), tilt = (rnd() < 0.5 ? -1 : 1) * (PL.tilt[0] + (PL.tilt[1] - PL.tilt[0]) * rnd()) * (b.hollow ? 0.35 : 1);
      const half = [len, PL.thick[0] + (PL.thick[1] - PL.thick[0]) * rnd(), len * (0.45 + rnd() * 0.4)];
      plate(G, [x, y0 + at(x, z) + Math.abs(Math.sin(tilt)) * half[2] * 0.55 + half[1] * 0.4, z], half, rnd, colour(0.75 + rnd() * 0.3), core, rnd() * 6.283, tilt, coat >= 0 || b.tint ? colour(0.9 + rnd() * 0.25, 'coat') : null, KIND.coat);
    }
    // bars standing bent out of broken concrete
    if (core === KIND.concrete && low) for (let i = 0; i < PL.bars; i++) {
      const x = c.minX + W * (0.2 + 0.6 * rnd()), z = c.minZ + D * (0.2 + 0.6 * rnd()), y = y0 + at(x, z) - 0.05, up = 0.18 + rnd() * 0.3;
      const mid = [x + (rnd() - 0.5) * 0.15, y + up, z + (rnd() - 0.5) * 0.15], rust = S.lining.rust.map((v) => v * (0.7 + rnd() * 0.6));
      rod(G, [x, y, z], mid, S.lining.bar, rust); rod(G, mid, [mid[0] + (rnd() - 0.5) * 0.4, mid[1] + (rnd() - 0.3) * 0.2, mid[2] + (rnd() - 0.5) * 0.4], S.lining.bar, rust);
    }
    // broken lumps, bricks and slabs lying on the heap and spilled round it (drawn only: the heap is the collider)
    const spill = Math.min(b.margin, LU.spill), n = Math.min(LU.max, Math.round(area * LU.perM2));
    for (let i = 0; i < n; i++) {
      const out = low && rnd() < LU.outside;
      const x = c.minX + W * rnd() + (out ? (rnd() - 0.5) * 2 * spill : 0), z = c.minZ + D * rnd() + (out ? (rnd() - 0.5) * 2 * spill : 0);
      lumpOf(G, b.cls, [x, y0 + at(x, z), z], LU.size[0] + (LU.size[1] - LU.size[0]) * rnd() * rnd(), rnd, colour, 0.2);
    }
    // the ruin lies where the baked light volume holds the block's solid inside (no sky, no bounce): its light
    // is read just outside the nearest side of the block, a little above the ground
    const LO = S.ruinLight, outOf = (x, y, z) => {
      const d = [x - c.minX, c.maxX - x, z - c.minZ, c.maxZ - z], k = d.indexOf(Math.min(...d));
      if (d[k] < -LO.out) return [0, LO.up, 0]; // (already outside)
      const m = d[k] + LO.out;
      return k === 0 ? [-m, LO.up, 0] : k === 1 ? [m, LO.up, 0] : k === 2 ? [0, LO.up, -m] : [0, LO.up, m];
    };
    this._set(key, meshOf(G, this.mat, outOf));
  }

  // a collapsed house: src/struct_house_view.js
  // (in two steps: the mesh can be made a slice before the cut is applied, src/struct.js _stageJob)
  houseRuinMesh(b, layout, seed) {
    const { G, out } = houseSoup(b, layout, seed, (rnd, dark, of) => this._colour(b.cls, rnd, dark, of, b.tint));
    return G.idx.length ? meshOf(G, this.mat, out) : null;
  }
  houseRuin(key, b, layout, seed, mesh = undefined) { this._set(key, mesh === undefined ? this.houseRuinMesh(b, layout, seed) : mesh); }

  houseHoles(key, b, list) {
    if (!list.length) { this.clear(key); return; }
    const { G, out } = breachSoup(b, list, (rnd, dark, of) => this._colour(b.cls, rnd, dark, of, b.tint));
    this._set(key, G.idx.length ? meshOf(G, this.mat, out) : null);
  }

  // The removed part of the world as rigid pieces. removed: [{ mesh, polys }] (src/struct_cut.js); from: where the
  // force comes from ({x, y, z}) or null for a plain fall; n: how many pieces; floor: world y they sink through;
  // life: s they last.
  throwPieces(removed, from, n, floor, seed, life = S.fall.time) {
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
      this.pieces.push({ mesh: piece, v: new THREE.Vector3(...m.v), axis: new THREE.Vector3(...m.axis).normalize(), w: m.w, t: -m.delay, floor, rest: false, life, sink: Math.min(F.sink, life * 0.6) });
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

  // A break at pos: chunks and dust thrown along n ({x, y, z}: the way the blast pushes; null: all round).
  // scale: 1 a hole. o: { span ([x, y, z] half size of the opening the chunks start in), top (world y of its
  // upper edge: what crumbles afterwards falls from there) }.
  burst(pos, n, cls, scale, seed, floor, o = {}) {
    const g = this.game, fx = g.fx, rnd = makeRnd(seed * 97 + 11), C = S.chunk, span = o.span || [0.45 * scale, 0.45 * scale, 0.45 * scale];
    const count = Math.round(this._tier(S.thrown) * scale), top = o.top ?? pos.y + span[1];
    this.chunks.tier((t) => this._tier(t));
    for (let i = 0; i < count; i++) {
      const late = rnd() < C.late, back = n && rnd() < C.back ? -1 : 1, size = C.size[0] + (C.size[1] - C.size[0]) * Math.pow(rnd(), 1.6) * Math.min(1.5, scale);
      const [kind, half, of] = chunkOf(cls, size, rnd), col = this._colour(cls, rnd, 0.8 + rnd() * 0.4, of, o.tint);
      const sp = late ? 0.3 : (C.speed[0] + (C.speed[1] - C.speed[0]) * rnd() * rnd()) * (back < 0 ? 0.5 : 1);
      _p.set(pos.x + (rnd() - 0.5) * 2 * span[0], late ? top - rnd() * 0.15 : pos.y + (rnd() - 0.5) * 2 * span[1], pos.z + (rnd() - 0.5) * 2 * span[2]);
      if (n) _v.set(n.x * back * sp + (rnd() - 0.5) * C.side, 0, n.z * back * sp + (rnd() - 0.5) * C.side);
      else { const a = rnd() * 6.283; _v.set(Math.cos(a) * sp * 0.6, 0, Math.sin(a) * sp * 0.6); }
      _v.y = late ? 0 : C.up[0] + (C.up[1] - C.up[0]) * rnd() * (n ? 1 : 0.5);
      this.chunks.throw(kind, _p, _v, half, col, floor, late ? C.lateFor * rnd() : 0, rnd);
      this.stats.loose++;
    }
    // a few larger slabs of the wall among them: they leave slowly and lie where the wall stood
    const big = scale >= 0.9 ? Math.round(this._tier(S.slabs) * Math.min(1.6, scale)) : 0, SL = S.slab2;
    for (let i = 0; i < big; i++) {
      const len = SL.size[0] + (SL.size[1] - SL.size[0]) * rnd(), wood = cls === 'wood', back = n && rnd() < 0.4 ? -1 : 1, sp = SL.speed[0] + (SL.speed[1] - SL.speed[0]) * rnd();
      const half = wood ? [len * 1.6, 0.012 + rnd() * 0.01, 0.05 + rnd() * 0.05] : [len, SL.thick[0] + (SL.thick[1] - SL.thick[0]) * rnd(), len * (0.5 + rnd() * 0.4)];
      _p.set(pos.x + (rnd() - 0.5) * 2 * span[0], pos.y + (rnd() - 0.2) * span[1], pos.z + (rnd() - 0.5) * 2 * span[2]);
      if (n) _v.set(n.x * back * sp + (rnd() - 0.5) * 0.8, 0.3 + rnd() * 1.2, n.z * back * sp + (rnd() - 0.5) * 0.8);
      else { const a = rnd() * 6.283; _v.set(Math.cos(a) * sp * 0.6, 0.2 + rnd(), Math.sin(a) * sp * 0.6); }
      this.chunks.throw(wood ? 1 : 2, _p, _v, half, this._colour(cls, rnd, 0.75 + rnd() * 0.3, null, o.tint), floor, rnd() * 0.25, rnd);
      this.stats.loose++;
    }
    if (!fx || !fx.particles) return;
    const look = this._colour(cls, () => 0.5, 1, madeOf(cls)[1] >= 0 ? 'coat' : null, o.tint), dc = new THREE.Color(0.3 + look[0] * 0.6, 0.29 + look[1] * 0.6, 0.27 + look[2] * 0.6);
    const puffs = Math.round(this._tier(S.dust) * Math.min(2.5, scale)), k = Math.min(1.8, scale);
    for (let i = 0; i < puffs; i++) {
      // a third is blown through the opening, a third rolls out along the ground, the rest hangs where the wall was
      const mode = i % 3, side = n ? (rnd() < 0.72 ? 1 : -1) : 0;
      _p.set(pos.x + (rnd() - 0.5) * 2 * span[0], mode === 1 ? floor + 0.25 + rnd() * 0.3 : pos.y + (rnd() - 0.3) * 1.6 * span[1], pos.z + (rnd() - 0.5) * 2 * span[2]);
      const out = mode === 0 ? 2.5 + rnd() * 4 : mode === 1 ? 1 + rnd() * 2 : rnd() * 0.8, a = rnd() * 6.283, sw = mode === 1 ? 1.4 : 0.6;
      _v.set((n ? n.x * side * out : Math.cos(a) * out * 0.6) + (rnd() - 0.5) * sw, mode === 1 ? 0.05 : 0.15 + rnd() * 0.5, (n ? n.z * side * out : Math.sin(a) * out * 0.6) + (rnd() - 0.5) * sw);
      PUFF.color = dc; PUFF.life = (mode === 1 ? 4.5 : 3) + rnd() * 3.5; PUFF.size0 = (mode === 0 ? 0.5 : 0.8) * k; PUFF.size1 = (mode === 1 ? 3 : 2.2) * k * (0.8 + rnd() * 0.6);
      PUFF.alpha = (mode === 1 ? 0.24 : 0.36) + rnd() * 0.18; PUFF.drag = mode === 0 ? 2.2 : 1.1; PUFF.gravity = 0; PUFF.wind = mode === 1 ? 0.3 : 0.6; PUFF.fadeIn = 0.1;
      PUFF.rot = rnd() * 6.28; PUFF.rotVel = (rnd() - 0.5) * 0.3; PUFF.tile = i % 2 ? TILE.billow : TILE.smoke; PUFF.floor = undefined;
      fx.particles.spawn(PUFF);
      this.stats.puffs++;
    }
    // grit thrown with the chunks, then dust and grit that keep falling from the broken edge
    const gc = new THREE.Color(look[0] * 0.9, look[1] * 0.9, look[2] * 0.9), grit = Math.round(this._tier(S.grit) * Math.min(2, scale));
    for (let i = 0; i < grit; i++) {
      const side = n ? (rnd() < 0.7 ? 1 : -1) : 0, sp = 1 + rnd() * 6, a = rnd() * 6.283;
      _p.set(pos.x + (rnd() - 0.5) * 2 * span[0], pos.y + (rnd() - 0.5) * 2 * span[1], pos.z + (rnd() - 0.5) * 2 * span[2]);
      _v.set((n ? n.x * side * sp : Math.cos(a) * sp * 0.5) + (rnd() - 0.5) * 2, 0.5 + rnd() * 4, (n ? n.z * side * sp : Math.sin(a) * sp * 0.5) + (rnd() - 0.5) * 2);
      this._grit(gc, 0.9 + rnd() * 0.9, floor, rnd);
    }
    if (this._tier(S.grit) > 0) {
      if (this.trickles.length >= TRICKLES_MAX) this.trickles.shift();
      this.trickles.push({ at: [pos.x, top, pos.z], span, left: S.trickle.time, next: 0, dust: dc, grit: gc, floor, rnd, k });
    }
  }
  // one grain at _p moving at _v
  _grit(col, life, floor, rnd) {
    PUFF.color = col; PUFF.life = life; PUFF.size0 = 0.03 + rnd() * 0.05; PUFF.size1 = PUFF.size0 * 0.7; PUFF.alpha = 0.9; PUFF.drag = 0.3; PUFF.gravity = 9.8;
    PUFF.wind = 0; PUFF.fadeIn = 0; PUFF.rot = rnd() * 6.28; PUFF.rotVel = (rnd() - 0.5) * 8; PUFF.tile = TILE.chip; PUFF.floor = floor;
    this.game.fx.particles.spawn(PUFF);
  }

  update(dt) {
    this.chunks.update(dt);
    if (this.trickles.length) this._trickle(dt);
    if (!this.pieces.length) return;
    const F = S.fall;
    let gone = false;
    for (const p of this.pieces) {
      p.t += dt;
      if (p.t <= 0) continue;
      const m = p.mesh, left = p.life - p.t;
      if (!p.rest) {
        p.v.y -= F.gravity * dt;
        m.position.addScaledVector(p.v, dt);
        m.quaternion.premultiply(_q.setFromAxisAngle(_ax.copy(p.axis), p.w * dt));
        const r = m.geometry.boundingSphere ? m.geometry.boundingSphere.radius * 0.35 : 0.2;
        if (m.position.y - r <= p.floor) { m.position.y = p.floor + r; p.rest = true; }
      }
      if (left < p.sink) { const k = Math.max(0, left / p.sink); m.scale.setScalar(k); m.position.y -= dt * 0.25; }
      if (left <= 0) { this._drop(p); p.dead = true; gone = true; }
    }
    if (gone) this.pieces = this.pieces.filter((p) => !p.dead);
  }
  // breaks still settling: thin dust sifting down from the broken edge, a grain now and then
  _trickle(dt) {
    const fx = this.game.fx, T = S.trickle;
    for (const t of this.trickles) {
      t.left -= dt; t.next -= dt;
      if (t.next > 0 || !fx || !fx.particles) continue;
      t.next = T.every * (1 + (1 - t.left / T.time) * 3); // thinning out
      const rnd = t.rnd;
      _p.set(t.at[0] + (rnd() - 0.5) * 2 * t.span[0], t.at[1] - rnd() * 0.1, t.at[2] + (rnd() - 0.5) * 2 * t.span[2]);
      _v.set((rnd() - 0.5) * 0.3, -0.2, (rnd() - 0.5) * 0.3);
      if (rnd() < 0.6) this._grit(t.grit, 0.7 + rnd() * 0.6, t.floor, rnd);
      else {
        PUFF.color = t.dust; PUFF.life = 1.2 + rnd(); PUFF.size0 = 0.12; PUFF.size1 = 0.5 + rnd() * 0.4; PUFF.alpha = 0.22; PUFF.drag = 0.6; PUFF.gravity = 1.6;
        PUFF.wind = 0.3; PUFF.fadeIn = 0.1; PUFF.rot = rnd() * 6.28; PUFF.rotVel = 0; PUFF.tile = TILE.smoke; PUFF.floor = undefined;
        fx.particles.spawn(PUFF);
      }
    }
    this.trickles = this.trickles.filter((t) => t.left > 0);
  }
}
