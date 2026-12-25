// Small geometry and material helpers shared by the Hong Kong Central street builders.
import * as THREE from 'three';
import { withAO } from './materials.js';
import { tint } from './material_tint.js';
import { isConvex } from './map_geo.js';

// Flat polygon (any winding) at height y, facing +y, with metre UVs.
export function flatPoly(pts, y) {
  const n = pts.length;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const [x, z] = pts[i];
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    nor[i * 3 + 1] = 1;
    uv[i * 2] = x; uv[i * 2 + 1] = -z;
  }
  const idx = [];
  if (isConvex(pts)) {
    const ny = (pts[1][1] - pts[0][1]) * (pts[2][0] - pts[0][0]) - (pts[1][0] - pts[0][0]) * (pts[2][1] - pts[0][1]);
    for (let i = 1; i + 1 < n; i++) {
      if (ny > 0) idx.push(0, i, i + 1); else idx.push(0, i + 1, i);
    }
  } else {
    const tris = THREE.ShapeUtils.triangulateShape(pts.map(([x, z]) => new THREE.Vector2(x, z)), []);
    for (const [a, b, c] of tris) {
      const ny = (pts[b][1] - pts[a][1]) * (pts[c][0] - pts[a][0]) - (pts[b][0] - pts[a][0]) * (pts[c][1] - pts[a][1]);
      if (ny > 0) idx.push(a, b, c); else idx.push(a, c, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// Flat layers lying on the road a few millimetres apart (track bed 6 mm, rail heads 9, paint 11, ground marks up
// to 16): the depth buffer tells them apart only close by (near plane 0.07 m: about 1 mm of depth at 35 m), so
// from the drone's height each one came and went from frame to frame. A layer of rank n is drawn n steps
// nearer in depth-buffer units, which holds the order at any distance; the heights stay as they are.
// Ranks: 1 track bed, 2 rail heads, 3 paint and road lettering, 4 marks blended over all of them.
export function groundLayer(mat, rank) {
  if (!mat) return mat;
  mat.polygonOffset = true; mat.polygonOffsetFactor = -rank; mat.polygonOffsetUnits = -4 * rank;
  return mat;
}

// Flat strip of width w from (ax, az) to (bx, bz) at height y (road markings, rails) — direct quad, no Earcut.
export function strip(ax, az, bx, bz, w, y) {
  const L = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / L * w / 2, nz = (bx - ax) / L * w / 2;
  const x0 = ax + nx, z0 = az + nz, x1 = ax - nx, z1 = az - nz, x2 = bx - nx, z2 = bz - nz, x3 = bx + nx, z3 = bz + nz;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([x0, y, z0, x1, y, z1, x2, y, z2, x3, y, z3], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([x0, -z0, x1, -z1, x2, -z2, x3, -z3], 2));
  g.setIndex([0, 2, 1, 0, 3, 2]);
  return g;
}

// Collects horizontal strip quads into one indexed BufferGeometry (eliminates hundreds of tiny merges).
// aEdge: (signed distance across the strip, half its width) in metres, so a shader can wear the edges of a line.
export class StripBatch {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.edge = []; this.idx = []; }
  strip(ax, az, bx, bz, w, y) {
    const L = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / L * w / 2, nz = (bx - ax) / L * w / 2;
    const base = this.pos.length / 3;
    const x0 = ax + nx, z0 = az + nz, x1 = ax - nx, z1 = az - nz, x2 = bx - nx, z2 = bz - nz, x3 = bx + nx, z3 = bz + nz;
    this.pos.push(x0, y, z0, x1, y, z1, x2, y, z2, x3, y, z3);
    this.nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    this.uv.push(x0, -z0, x1, -z1, x2, -z2, x3, -z3);
    this.edge.push(w / 2, w / 2, -w / 2, w / 2, -w / 2, w / 2, w / 2, w / 2);
    this.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  get empty() { return this.idx.length === 0; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aEdge', new THREE.Float32BufferAttribute(this.edge, 2));
    g.setIndex(this.idx);
    return g;
  }
}

// Lightweight geometry wrapper sharing cached typed arrays, so WorldBuilder / dispose() never invalidates cache.
export function shareGeo(src) {
  const g = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(src.attributes)) g.setAttribute(k, new THREE.BufferAttribute(a.array, a.itemSize, a.normalized));
  if (src.index) g.setIndex(new THREE.BufferAttribute(src.index.array, 1));
  return g;
}

// Preserves giHooked from the source material so gi_shader.js never double-hooks tinted copies into extra shaders.
export function hkTint(src, r, g, b) {
  const m = tint(src, r, g, b);
  if (src && src.userData && src.userData.giHooked) m.userData.giHooked = true;
  return m;
}

const paints = new WeakMap();
// Plain flat-coloured material (road paint, grass, foliage): one per colour and material library.
export function flatPaint(M, r, g, b, rough = 0.75) {
  if (!paints.has(M)) paints.set(M, new Map());
  const key = r + ',' + g + ',' + b + ',' + rough;
  const cache = paints.get(M);
  // Central's own library (src/hk_materials.js) adds its sun-shaft term to the plain paints as well
  if (!cache.has(key)) cache.set(key, withAO(new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace), roughness: rough, metalness: 0 }), M.hkCentral ? 'simple-hk' : 'simple', M.hkCentral ? M.airHook : undefined));
  return cache.get(key);
}
