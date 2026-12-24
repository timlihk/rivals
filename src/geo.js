// Geometry helpers: chamfered boxes with metre-scaled planar UVs, plus a static world batcher.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Box centred at the origin. UVs are planar per face in metres, offset by (ox,oy,oz) so that
// neighbouring boxes share one continuous texture. A chamfer gives rounded-looking edges.
export function boxGeo(w, h, d, c = 0, ox = 0, oy = 0, oz = 0, bevelFaces = false) {
  const half = [w / 2, h / 2, d / 2];
  c = Math.max(0, Math.min(c, half[0] * 0.49, half[1] * 0.49, half[2] * 0.49));
  const pos = [], nor = [], uv = [], idx = [];
  const vmap = new Map();
  function vert(a, s) {
    const key = a * 27 + (s[0] + 1) * 9 + (s[1] + 1) * 3 + (s[2] + 1);
    let id = vmap.get(key);
    if (id !== undefined) return id;
    id = pos.length / 3;
    vmap.set(key, id);
    const p = [0, 0, 0];
    for (let k = 0; k < 3; k++) p[k] = s[k] * (half[k] - c);
    if (bevelFaces) p[a] += s[a] * c;
    pos.push(p[0], p[1], p[2]);
    const n = [0, 0, 0]; n[a] = s[a];
    nor.push(n[0], n[1], n[2]);
    const wx = p[0] + ox, wy = p[1] + oy, wz = p[2] + oz;
    let uu, vv;
    if (a === 0) { uu = -s[0] * wz; vv = wy; }
    else if (a === 1) { uu = wx; vv = -s[1] * wz; }
    else { uu = s[2] * wx; vv = wy; }
    uv.push(uu, vv);
    return id;
  }
  function tri(i, j, k) {
    const ax = pos[i * 3], ay = pos[i * 3 + 1], az = pos[i * 3 + 2];
    const e1x = pos[j * 3] - ax, e1y = pos[j * 3 + 1] - ay, e1z = pos[j * 3 + 2] - az;
    const e2x = pos[k * 3] - ax, e2y = pos[k * 3 + 1] - ay, e2z = pos[k * 3 + 2] - az;
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    const sx = nor[i * 3] + nor[j * 3] + nor[k * 3], sy = nor[i * 3 + 1] + nor[j * 3 + 1] + nor[k * 3 + 1], sz = nor[i * 3 + 2] + nor[j * 3 + 2] + nor[k * 3 + 2];
    if (nx * sx + ny * sy + nz * sz < 0) idx.push(i, k, j); else idx.push(i, j, k);
  }
  const S = [-1, 1];
  // faces
  for (let a = 0; a < 3; a++) for (const sa of S) {
    const b = (a + 1) % 3, cc = (a + 2) % 3;
    const q = [];
    for (const [s1, s2] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const s = [0, 0, 0]; s[a] = sa; s[b] = s1; s[cc] = s2; q.push(vert(a, s)); }
    tri(q[0], q[1], q[2]); tri(q[0], q[2], q[3]);
  }
  if (c > 0) {
    // edges
    for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++) {
      const t = 3 - a - b;
      for (const sa of S) for (const sb of S) {
        const s0 = [0, 0, 0], s1 = [0, 0, 0];
        s0[a] = sa; s0[b] = sb; s0[t] = -1; s1[a] = sa; s1[b] = sb; s1[t] = 1;
        const A0 = vert(a, s0), A1 = vert(a, s1), B0 = vert(b, s0), B1 = vert(b, s1);
        tri(A0, A1, B1); tri(A0, B1, B0);
      }
    }
    // corners
    for (const sx of S) for (const sy of S) for (const sz of S) {
      const s = [sx, sy, sz];
      tri(vert(0, s), vert(1, s), vert(2, s));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// Horizontal plane (facing +Y) with metre UVs.
export function planeGeo(w, d, ox = 0, oz = 0) {
  const g = new THREE.BufferGeometry();
  const hw = w / 2, hd = d / 2;
  g.setAttribute('position', new THREE.Float32BufferAttribute([-hw, 0, -hd, -hw, 0, hd, hw, 0, hd, hw, 0, -hd], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([ox - hw, -(oz - hd), ox - hw, -(oz + hd), ox + hw, -(oz + hd), ox + hw, -(oz - hd)], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

// Cylinder along Y with metre-scaled UVs.
export function cylGeo(rTop, rBot, h, seg = 20, open = false) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, open);
  const uv = g.attributes.uv;
  const circ = Math.PI * (rTop + rBot);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ, uv.getY(i) * h);
  return g;
}

export function place(geo, x, y, z, ry = 0, rx = 0, rz = 0) {
  if (rx || ry || rz) {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
    geo.applyMatrix4(m);
  }
  geo.translate(x, y, z);
  return geo;
}

// Large detail batches can opt into spatial grouping. Each piece belongs to
// exactly one group, whose merged bounds drive normal camera and shadow culling.
function nearbyPieces(pieces, cell, minTris = 10000) {
  let triangles = 0;
  for (const g of pieces) triangles += (g.index?.count || g.attributes.position.count) / 3;
  if (triangles < minTris) return [pieces];
  const bins = new Map();
  for (const g of pieces) {
    if (!g.boundingBox) g.computeBoundingBox();
    const { min, max } = g.boundingBox;
    const key = Math.floor((min.x + max.x) / (2*cell)) + ',' + Math.floor((min.z + max.z) / (2*cell));
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push(g);
  }
  return bins.values();
}

// Collects geometry per material and merges it into a handful of static meshes.
export class WorldBuilder {
  constructor() {
    this.batches = new Map();
    this.colliders = [];
    this.group = new THREE.Group();
  }
  add(mat, geo) {
    let arr = this.batches.get(mat);
    if (!arr) { arr = []; this.batches.set(mat, arr); }
    arr.push(geo);
    return geo;
  }
  // Solid box centred at (x,y,z). o: { c: chamfer, collide, surface, bulletPass, ry }
  box(mat, x, y, z, w, h, d, o = {}) {
    const g = boxGeo(w, h, d, o.c || 0, x, y, z);
    if (o.ry) g.rotateY(o.ry);
    g.translate(x, y, z);
    if (o.lightSkirt) g.userData.lightSkirt = true;
    this.add(mat, g);
    if (o.collide !== false) {
      const ry = o.ry ? Math.abs(Math.cos(o.ry)) : 1;
      const ex = (ry > 0.5 ? w : d) / 2, ez = (ry > 0.5 ? d : w) / 2;
      const solid = this.collider(x - ex, y - h / 2, z - ez, x + ex, y + h / 2, z + ez, o);
      if (mat.userData?.impactFinish) solid.impactFinish = mat.userData.impactFinish;
    }
    return g;
  }
  collider(minX, minY, minZ, maxX, maxY, maxZ, o = {}) {
    const c = {
      minX, minY, minZ, maxX, maxY, maxZ,
      bulletPass: !!o.bulletPass,
      surface: o.surface || 'concrete',
    };
    if (o.stair) c.stair = o.stair;
    if (o.cover) c.cover = o.cover;
    if (o.foot) c.foot = o.foot;
    if (o.footAt) c.footAt = o.footAt;
    this.colliders.push(c);
    return c;
  }
  build() {
    for (const [mat, pieces] of this.batches) {
      for (const geos of this._groups(mat, pieces)) this._mergePieces(mat, geos);
    }
    this.batches.clear();
    return this.group;
  }
  async buildAsync(onProgress, sliceMs = 30) {
    const entries = [...this.batches];
    const total = Math.max(1, entries.length);
    const yieldFrame = () => new Promise((r) => requestAnimationFrame(r));
    let sliceStart = performance.now();
    for (let i = 0; i < entries.length; i++) {
      const [mat, pieces] = entries[i];
      for (const geos of this._groups(mat, pieces)) this._mergePieces(mat, geos);
      onProgress?.((i + 1) / total);
      if (i + 1 < entries.length && performance.now() - sliceStart >= sliceMs) {
        await yieldFrame();
        sliceStart = performance.now();
      }
    }
    this.batches.clear();
    // Vehicles and other systems hook build() to finish the world (vehicle records, damage states). The
    // batches are merged already, so this runs those hooks without merging anything again.
    return this.build();
  }
  // The pieces of one material as the groups that become one mesh each: all of them, or by square of the map for
  // a material that asks for it (userData.cell m: small scattered models, src/scene_props.js) and for the large
  // detail batches of a builder with batchCell.
  _groups(mat, pieces) {
    if (mat.userData.cell > 0) return nearbyPieces(pieces, mat.userData.cell, 0);
    return this.batchCell && !mat.userData.dxTwin && pieces.length > 32 ? nearbyPieces(pieces, this.batchCell) : [pieces];
  }
  _mergePieces(mat, geos) {
    // keep indices when every piece has them (models, boxes, lathes), else de-index the batch
    const indexed = geos.every((g) => g.index);
    const list = indexed ? geos : geos.map((g) => (g.index ? g.toNonIndexed() : g));
    const merged = mergeGeometries(list, false);
    if (merged) {
      // Each source piece keeps the range of vertices / indices it occupies in the merged buffer, so a
      // registered object (a see-through pane) can hide and restore just its own triangles (destruct.js).
      let at = 0, iat = 0;
      for (let i = 0; i < geos.length; i++) {
        const src = list[i], vc = src.attributes.position.count, ic = indexed ? src.index.count : 0;
        geos[i].userData.dxPiece = { geo: merged, start: at, count: vc, iStart: iat, iCount: ic, indexed };
        at += vc; iat += ic;
      }
      for (const g of geos) g.dispose();
      this._addMesh(merged, mat);
    } else {
      // attribute mismatch: draw the pieces unmerged
      for (let i = 0; i < list.length; i++) {
        const g = list[i];
        geos[i].userData.dxPiece = { geo: g, start: 0, count: g.attributes.position.count, iStart: 0, iCount: g.index ? g.index.count : 0, indexed: !!g.index };
        this._addMesh(g, mat);
      }
    }
  }
  _addMesh(geo, mat) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = !mat.userData.noShadow;
    mesh.receiveShadow = !mat.userData.noReceive;
    // Install on the mesh so camera-dependent index ranges also apply to GTAO's override material.
    if (mat.userData.beforeDraw) mesh.onBeforeRender = mat.userData.beforeDraw;
    mesh.matrixAutoUpdate = false;
    this.group.add(mesh);
  }
}

// Box (w x h cross-section) or round rod (radius w) running between two points.
const _eye = new THREE.Vector3(), _tgt = new THREE.Vector3(), _up = new THREE.Vector3(), _lm = new THREE.Matrix4();
function alongSegment(g, x0, y0, z0, x1, y1, z1) {
  _eye.set(x0, y0, z0); _tgt.set(x1, y1, z1);
  const len = _eye.distanceTo(_tgt);
  const vertical = Math.abs(y1 - y0) > 0.999 * len;
  _up.set(vertical ? 1 : 0, vertical ? 0 : 1, 0);
  g.applyMatrix4(_lm.lookAt(_eye, _tgt, _up));
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}
export function beamGeo(x0, y0, z0, x1, y1, z1, w, h = w, c = 0) {
  const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
  return alongSegment(boxGeo(w, h, len, c), x0, y0, z0, x1, y1, z1);
}
export function rodGeo(x0, y0, z0, x1, y1, z1, r, seg = 8) {
  const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
  const g = cylGeo(r, r, len, seg, true);
  g.rotateX(Math.PI / 2);
  return alongSegment(g, x0, y0, z0, x1, y1, z1);
}
