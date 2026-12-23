// Desktop-only geometric detail of Headland Park: a writer over a WorldBuilder that sends
// every piece to one trim material, the park's vertex-tinted op-paint (src/map_opt.js opPaintTint) as a trim copy
// (src/oceanpark_tier.js parkTrim: drawn on the medium, high and ultra tiers only, never casts a shadow, no
// collider). Each piece keeps its material's colour on its vertices (the steel's colour, the kerb's or concrete's
// mirror tint), so all the detail of the map is one draw call and one visible mesh, on the op-paint shader
// program that already exists (no new program).
// Thousands of small pieces would cost the map build time in WorldBuilder's per-piece merge, so the writer
// appends them straight into one vertex / index list, and flushDetail(b) hands it to the builder as a single
// geometry. Boxes are written from a unit template (no chamfer: trim is small).
import * as THREE from 'three';
import { opPaintTint } from './map_opt.js';
import { parkTrim } from './oceanpark_tier.js';
import { OP_TRIM_TINT } from './oceanpark_geo_config.js';

// The trim copy of the vertex-tinted op-paint material: every park paint shares the op-paint shader, so the
// first one seen is the template for all the detail.
let tinted = null;
const paintTrim = (mat) => {
  if (tinted) return tinted;
  tinted = parkTrim(opPaintTint(mat));
  // too small to show in the lagoon's low-resolution reflection, and left out of the screen-space AO normal pass
  // (High draws every mesh a second time there; src/render_passes.js ScaledGTAOPass)
  tinted.userData.noMirror = true;
  tinted.userData.noAOMesh = true;
  return tinted;
};

// The colour a material's pieces carry: textured park materials (kerb, concrete) give their mirror tint, lifted
// back to the surface's brightness; the rest their colour.
function tintOf(mat) {
  const t = mat.userData?.mirrorTint;
  if (!t) return mat.color;
  const k = OP_TRIM_TINT.mirrorLift;
  return { r: Math.min(1, t[0] * k), g: Math.min(1, t[1] * k), b: Math.min(1, t[2] * k) };
}

class Lists {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.idx = []; this.col = []; }
  get count() { return this.pos.length / 3; }
}

// Unit box faces: [axis, sign], corners in the face's (u, v) order, counter-clockwise seen from outside.
const FACES = [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]];
// Face bits for box(): only the faces that can be seen are written (a strip on the ground needs its top only).
export const FACE = Object.freeze({ px: 1, nx: 2, py: 4, ny: 8, pz: 16, nz: 32, all: 63 });
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

const writers = new WeakMap();

// detail(b) -> { add(mat, geo), box(mat, x, y, z, w, h, d, ry = 0, faces = FACE.all) }: decoration only, no collider. One writer
// per builder; flushDetail(b) must run before the builder merges.
export function parkDetail(b) {
  let D = writers.get(b);
  if (D) return D;
  const L = new Lists();
  let trim = null;
  const target = (mat) => {
    if (!trim && (tinted || mat.userData?.aoKey === 'op-paint')) trim = paintTrim(mat);
    return { L, c: tintOf(mat) };
  };
  const add = (mat, geo) => {
    const { L, c } = target(mat), base = L.count, p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      L.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      L.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      if (uv) L.uv.push(uv.getX(i), uv.getY(i)); else L.uv.push(0, 0);
      L.col.push(c.r, c.g, c.b);
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) L.idx.push(base + geo.index.getX(i));
    else for (let i = 0; i < p.count; i++) L.idx.push(base + i);
    geo.dispose();
    return geo;
  };
  const box = (mat, x, y, z, w, h, d, ry = 0, faces = FACE.all) => {
    const { L, c } = target(mat), half = [w / 2, h / 2, d / 2], cs = Math.cos(ry), sn = Math.sin(ry);
    for (let f = 0; f < 6; f++) {
      if (!(faces & (1 << f))) continue;
      const [a, s] = FACES[f];
      const base = L.count, ua = (a + 1) % 3, va = (a + 2) % 3;
      const nl = [0, 0, 0]; nl[a] = s;
      const nx = nl[0] * cs + nl[2] * sn, nz = -nl[0] * sn + nl[2] * cs;
      for (const [cu, cv] of CORNERS) {
        const q = [0, 0, 0]; q[a] = s * half[a]; q[ua] = cu * s * half[ua]; q[va] = cv * half[va];
        L.pos.push(x + q[0] * cs + q[2] * sn, y + q[1], z - q[0] * sn + q[2] * cs);
        L.nor.push(nx, nl[1], nz);
        L.uv.push(q[ua], q[va]);
        L.col.push(c.r, c.g, c.b);
      }
      L.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  };
  const flush = () => {
    writers.delete(b);
    if (!L.idx.length) return;
    if (!trim) throw new Error('park detail: no op-paint material seen to tint the detail with');
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(L.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(L.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(L.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(L.col, 3));
    g.setIndex(L.idx);
    b.add(trim, g);
  };
  D = { add, box, flush, base: b };
  writers.set(b, D);
  return D;
}

// Hands the detail written for builder b to it (one geometry). Call before b merges.
export function flushDetail(b) {
  writers.get(b)?.flush();
}
