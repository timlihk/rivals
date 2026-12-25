// Planting of Headland Park: palms with real pinnate fronds, broad evergreen park trees, planter shrubs and
// the hillside wood, as instanced meshes of leaf cards (src/oceanpark_leaves.js paints the leaves) on modelled
// trunks and limbs. Same interface as the batch the School map uses (src/oceanpark_foliage.js), which stays
// as it was. Two shapes of palm and of tree so a row of them is not one plant repeated.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { castsIntoPlay } from './oceanpark_far.js';
import { ATLAS } from './oceanpark_leaves.js';
import { plantMaterials } from './oceanpark_planting_mat.js';
import { impostorMap, impostorPlanes } from './tree_impostor.js';
import { treeQueue } from './tree_models.js';

const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

// A growing list of triangles with every attribute the planting material reads.
class Soup {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.l = []; this.i = []; }
  v(p, n, uv, c, leaf) { this.p.push(...p); this.n.push(...n); this.uv.push(...uv); this.c.push(...c); this.l.push(...leaf); return this.p.length / 3 - 1; }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(this.l, 4));
    g.setIndex(this.i);
    return g;
  }
}
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// A tapering stem through `pts` [[x, y, z, radius], ...]; kind 1 palm, 2 tree bark. `w0`..`w1` wind weights.
function stem(s, pts, sides, kind, w0, w1, shade = 1) {
  const rings = [];
  let run = 0;
  for (let k = 0; k < pts.length; k++) {
    const p = pts[k], q = pts[Math.min(k + 1, pts.length - 1)], o = pts[Math.max(k - 1, 0)];
    const t = norm([q[0] - o[0], q[1] - o[1], q[2] - o[2]]);
    const a = norm(cross(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), b = cross(t, a);
    if (k) run += Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]);
    const ring = [], w = w0 + (w1 - w0) * (k / (pts.length - 1));
    for (let j = 0; j <= sides; j++) {
      const an = (j / sides) * Math.PI * 2, cs = Math.cos(an), sn = Math.sin(an);
      const n = [a[0] * cs + b[0] * sn, a[1] * cs + b[1] * sn, a[2] * cs + b[2] * sn];
      const sh = shade * (0.8 + 0.2 * Math.min(1, p[1] / 2));
      ring.push(s.v([p[0] + n[0] * p[3], p[1] + n[1] * p[3], p[2] + n[2] * p[3]], n, ATLAS.solid, [sh, sh, sh], [w, kind, (j / sides) * Math.max(1, Math.round(p[3] * 12)), run]));
    }
    rings.push(ring);
  }
  for (let k = 0; k + 1 < rings.length; k++) for (let j = 0; j < sides; j++) s.quad(rings[k][j], rings[k][j + 1], rings[k + 1][j + 1], rings[k + 1][j]);
}

// One frond: a strip of the atlas frond bent along its arc, folded in a V about the rachis and twisted.
function frond(s, o, az, len, rise, droop, twist, wBase, shade) {
  const segs = 7, [u0, v0, u1, v1] = ATLAS.frond, half = len * 0.25, dir = [Math.cos(az), 0, Math.sin(az)], side = [-dir[2], 0, dir[0]];
  const rows = [];
  for (let k = 0; k <= segs; k++) {
    const t = k / segs, d = t * len, y = rise * t - (rise + droop) * t * t, slope = rise - 2 * (rise + droop) * t;
    const fall = Math.min(0.9, 0.42 + 0.3 * t), roll = twist * t;
    const tan = norm([dir[0] * len, slope, dir[2] * len]), up = norm(cross(side, tan));
    const c = [o[0] + dir[0] * d, o[1] + y, o[2] + dir[2] * d];
    const row = [];
    for (const e of [-1, 0, 1]) {
      const a = e * (Math.PI / 2 - fall) + roll * 0 + (e ? roll * e : 0), w = Math.abs(e) * half;
      const off = [side[0] * Math.cos(fall) * e + up[0] * -Math.sin(fall) * Math.abs(e), up[1] * -Math.sin(fall) * Math.abs(e), side[2] * Math.cos(fall) * e + up[2] * -Math.sin(fall) * Math.abs(e)];
      const rr = Math.sin(roll) * e;
      const p = [c[0] + off[0] * w + up[0] * rr * w * 0.6, c[1] + off[1] * w + up[1] * rr * w * 0.6, c[2] + off[2] * w + up[2] * rr * w * 0.6];
      const n = norm([up[0] + side[0] * e * 0.55, up[1] + 0.25, up[2] + side[2] * e * 0.55]);
      const sh = shade * (0.62 + 0.38 * t) * (a === 0 ? 1 : 1);
      row.push(s.v(p, n, [u0 + (u1 - u0) * t, (v0 + v1) / 2 + e * (v1 - v0) / 2 * 0.98], [sh, sh, sh], [wBase + (1 - wBase) * t * t, 0, 0, 0]));
    }
    rows.push(row);
  }
  for (let k = 0; k < segs; k++) for (const j of [0, 1]) s.quad(rows[k][j], rows[k][j + 1], rows[k + 1][j + 1], rows[k + 1][j]);
}

// A card of the atlas (cluster or blade) centred at c, facing `face`, `size` across, rolled about its normal.
function card(s, c, face, size, roll, region, nrm, shade, wind) {
  const f = norm(face), a0 = norm(cross(f, Math.abs(f[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), b0 = cross(f, a0);
  const cs = Math.cos(roll), sn = Math.sin(roll), h = size / 2;
  const a = [a0[0] * cs + b0[0] * sn, a0[1] * cs + b0[1] * sn, a0[2] * cs + b0[2] * sn], b = [b0[0] * cs - a0[0] * sn, b0[1] * cs - a0[1] * sn, b0[2] * cs - a0[2] * sn];
  const [u0, v0, u1, v1] = region, ids = [];
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const p = [c[0] + (a[0] * x + b[0] * y) * h, c[1] + (a[1] * x + b[1] * y) * h, c[2] + (a[2] * x + b[2] * y) * h];
    ids.push(s.v(p, nrm, [x < 0 ? u0 : u1, y < 0 ? v0 : v1], [shade, shade, shade], [wind * (y < 0 ? 0.75 : 1), 0, 0, 0]));
  }
  s.quad(ids[0], ids[1], ids[2], ids[3]);
}

function palm(seed) {
  const r = rng(seed), s = new Soup(), h = 6.2 + 1.2 * r(), lean = 0.35 + 0.5 * r(), la = r() * 6.28, pts = [];
  for (let k = 0; k <= 9; k++) {
    const t = k / 9, bend = lean * t * t;
    pts.push([Math.cos(la) * bend, h * t, Math.sin(la) * bend, 0.215 - 0.085 * t + 0.07 * Math.exp(-t * 9)]);
  }
  stem(s, pts, 8, 1, 0, 0.11);
  const top = pts[9], crown = [top[0], top[1] + 0.25, top[2]];
  stem(s, [[top[0], top[1], top[2], 0.15], [crown[0], crown[1] + 0.55, crown[2], 0.07]], 6, 2, 0.11, 0.12, 0.9);
  const n = 17 + Math.floor(r() * 4);
  for (let i = 0; i < n; i++) {
    const tier = i / (n - 1), az = i * 2.39996 + r() * 0.4;                 // golden angle round the crown
    const len = 3.1 + 0.9 * r() - 0.5 * tier, rise = 2.3 * (tier - 0.28) + 0.4 * r(), droop = 1.5 + 1.2 * (1 - tier) + 0.5 * r();
    frond(s, [crown[0], crown[1] + 0.25 * tier, crown[2]], az, len, Math.max(-0.3, rise), droop, (r() - 0.5) * 1.1, 0.12, 0.74 + 0.26 * tier);
  }
  return s.geometry();
}

function tree(seed, o = {}) {
  const r = rng(seed), s = new Soup(), k = o.cards ?? 1, H = 3.0 + 0.6 * r();
  stem(s, [[0, -0.2, 0, 0.36], [0.03, 0.5, 0.02, 0.27], [0.08, 1.6, -0.04, 0.23], [0.02, H, 0.05, 0.20]], o.lod ? 5 : 8, 2, 0, 0.03);
  const lobes = [];
  const limbs = o.lod ? 3 : 5;
  for (let i = 0; i < limbs; i++) {
    const a = i * (6.283 / limbs) + r() * 0.7, out = 1.5 + 1.2 * r(), up = 1.2 + 1.3 * r();
    const tip = [Math.cos(a) * out, H + up, Math.sin(a) * out];
    stem(s, [[0.02, H - 0.5, 0.05, 0.15], [tip[0] * 0.45, H + up * 0.4, tip[2] * 0.45, 0.10], [tip[0], tip[1], tip[2], 0.045]], o.lod ? 4 : 5, 2, 0.03, 0.14);
    lobes.push([tip[0], tip[1] + 0.3, tip[2], 1.35 + 0.5 * r(), 0.95 + 0.3 * r()]);
  }
  lobes.push([0, H + 2.5 + 0.5 * r(), 0, 1.7, 1.2]);
  const mid = [0, H + 1.6, 0];
  for (const [lx, ly, lz, rx, ry] of lobes) {
    const count = Math.round((o.lod ? 7 : 26) * k);
    for (let i = 0; i < count; i++) {
      const u = r() * 2 - 0.35, th = r() * 6.283, cy = Math.min(1, Math.max(-0.55, u)), rad = Math.sqrt(Math.max(0, 1 - cy * cy));
      const d = [Math.cos(th) * rad, cy, Math.sin(th) * rad], depth = 0.30 + 0.74 * Math.sqrt(r());
      const c = [lx + d[0] * rx * depth, ly + d[1] * ry * depth, lz + d[2] * rx * depth];
      const out = norm([c[0] - mid[0], (c[1] - mid[1]) * 1.2 + 0.4, c[2] - mid[2]]);
      const face = norm([d[0] + (r() - 0.5) * 0.9, d[1] + (r() - 0.5) * 0.9 + 0.2, d[2] + (r() - 0.5) * 0.9]);
      const shade = (0.30 + 0.72 * depth * depth) * (0.66 + 0.34 * Math.max(0, out[1] + 0.3));
      card(s, c, face, (o.lod ? 2.5 : 1.15) + 0.55 * r(), r() * 6.283, ATLAS.cluster, out, Math.min(1.05, shade), 0.14 + 0.2 * depth);
    }
  }
  return s.geometry();
}

function shrub(seed) {
  const r = rng(seed), s = new Soup();
  for (let i = 0; i < 9; i++) {
    const a = i * 2.39996, tilt = 0.25 + 0.55 * r(), size = 0.95 + 0.4 * r();
    const out = [Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt)];
    const c = [out[0] * size * 0.42, 0.05 + out[1] * size * 0.46, out[2] * size * 0.42];
    const face = norm(cross(out, [Math.sin(a), 0, -Math.cos(a)]));
    // the fan grows along `out`: roll the card so its bottom edge sits at the root
    const f = norm(face), a0 = norm(cross(f, Math.abs(f[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), b0 = cross(f, a0);
    const roll = Math.atan2(-(out[0] * a0[0] + out[1] * a0[1] + out[2] * a0[2]), out[0] * b0[0] + out[1] * b0[1] + out[2] * b0[2]);
    card(s, c, face, size, roll, ATLAS.blade, norm([out[0], out[1] + 0.8, out[2]]), 0.7 + 0.3 * r(), 0.10);
  }
  for (let i = 0; i < 5; i++) {
    const a = r() * 6.283, c = [Math.cos(a) * 0.22, 0.3 + 0.2 * r(), Math.sin(a) * 0.22];
    card(s, c, [Math.cos(a), 0.5, Math.sin(a)], 0.7, r() * 6.283, ATLAS.cluster, norm([c[0], 0.9, c[2]]), 0.62, 0.06);
  }
  return s.geometry();
}

// One crown of the closed hillside wood, seen from the park: a dome of leaf cards with no trunk (the canopy
// hides it). 3.4 units across before the instance scale.
function canopy(seed) {
  const r = rng(seed), s = new Soup(), n = 6;
  for (let i = 0; i < n; i++) {
    const az = i * 2.39996 + r() * 0.5, tilt = 0.25 + 1.15 * (i / (n - 1));
    const d = [Math.cos(az) * Math.sin(tilt), Math.cos(tilt), Math.sin(az) * Math.sin(tilt)];
    const c = [d[0] * 1.25, 0.55 + d[1] * 1.35, d[2] * 1.25];
    const face = norm([d[0] + (r() - 0.5) * 0.7, d[1] * 0.6 + 0.25 + (r() - 0.5) * 0.5, d[2] + (r() - 0.5) * 0.7]);
    card(s, c, face, 2.9 + 0.7 * r(), r() * 6.283, ATLAS.cluster, norm([d[0], d[1] + 0.55, d[2]]), 0.5 + 0.5 * Math.max(0, d[1]), 0.08 + 0.1 * d[1]);
  }
  return s.geometry();
}

// A broad tree as the scanned tree's photographs on crossed planes (src/tree_impostor.js), in the planting
// material's attributes: kind 0 (leaf), wind rising with height.
export const PARK_SCAN = Object.freeze({ height: 7.6, base: -0.2, tone: 1.25, sway: 0.22 });
function scanTree() {
  const S = PARK_SCAN, p = impostorPlanes(S.height, S.base), s = new Soup();
  for (let i = 0; i < p.lift.length; i++) {
    s.v([p.position[i * 3], p.position[i * 3 + 1], p.position[i * 3 + 2]], [p.normal[i * 3], p.normal[i * 3 + 1], p.normal[i * 3 + 2]],
      [p.uv[i * 2], p.uv[i * 2 + 1]], [S.tone, S.tone, S.tone], [S.sway * p.lift[i] * p.lift[i], 0, 0, 0]);
  }
  s.i.push(...p.index);
  return s.geometry();
}
const SCAN_KINDS = Object.freeze(['broad', 'hill']);
// model trees (src/tree_models.js): height in metres at plant scale 1, and the most the park places
export const PARK_MODELS = Object.freeze({ palm: 7.4, broad: 7.6, reach: 4.2, budget: { palm: 24000, broad: 40000 } });

const PROTOS = {};
const MAKE = {
  palm: () => palm(5), palm2: () => palm(91), broad: () => tree(3), broad2: () => tree(47), shrub: () => shrub(13),
  hill: () => mergeGeometries([tree(29, { lod: true, cards: 1 })], false),
  canopy: () => canopy(71),
};
const proto = (kind) => (PROTOS[kind] ||= MAKE[kind]());
const VARIANT = { palm: ['palm', 'palm2'], broad: ['broad', 'broad2'], shrub: ['shrub'], hill: ['hill'], canopy: ['canopy'] };

export class PlantingBatch {
  constructor() { this.lists = { palm: [], broad: [], shrub: [], hill: [], canopy: [] }; }
  add(kind, x, y, z, scale = 1, rotY = 0, tintRgb = [1, 1, 1]) { this.lists[kind].push({ x, y, z, s: scale, ry: rotY, c: tintRgb }); }
  // Adds every collected plant to WorldBuilder b; returns how many.
  // The colour pass draws one instanced mesh per prototype variant (all plants of that shape);
  // only the near, shadow-casting plants get instanced shadow chunks, shown around the sun pass
  // through world.userData.passProxies (src/post.js), so they are never drawn into the colour pass.
  flush(b) {
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0), col = new THREE.Color(), painted = plantMaterials();
    const strip = impostorMap(), scanned = strip ? plantMaterials(strip) : null;
    let total = 0;
    // palms and the broad trees that stand by the play area as models, when their pack is loaded
    const lists = { ...this.lists };
    for (const kind of ['palm', 'broad']) {
      const near = treeQueue(PARK_MODELS.budget[kind]);
      lists[kind] = this.lists[kind].filter((it) => !(castsIntoPlay(it.x, it.z) && near.want(kind, it.x, it.y - 0.05, it.z, PARK_MODELS[kind] * it.s, it.ry, PARK_MODELS.reach * it.s)));
      total += near.flush(b);
    }
    const fill = (mesh, list, kind) => {
      let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      for (let i = 0; i < list.length; i++) {
        const it = list[i], grow = kind === 'hill' ? 1.25 : 1;
        const sy = it.s * grow * (0.92 + 0.16 * hash(it.x, it.z));
        pos.set(it.x, it.y, it.z);
        q.setFromAxisAngle(up, it.ry);
        scl.set(it.s * grow, sy, it.s * grow);
        mesh.setMatrixAt(i, m4.compose(pos, q, scl));
        mesh.setColorAt(i, col.setRGB(it.c[0], it.c[1], it.c[2]));
        if (it.x < minX) minX = it.x; if (it.x > maxX) maxX = it.x;
        if (it.y < minY) minY = it.y; if (it.y + 8 * sy > maxY) maxY = it.y + 8 * sy;
        if (it.z < minZ) minZ = it.z; if (it.z > maxZ) maxZ = it.z;
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      return { minX, minY, minZ, maxX, maxY, maxZ };
    };
    for (const kind of Object.keys(lists)) {
      const shapes = VARIANT[kind];
      for (let v = 0; v < shapes.length; v++) {
        const all = lists[kind].filter((it) => Math.floor(hash(it.z, it.x) * shapes.length) % shapes.length === v);
        if (!all.length) continue;
        total += all.length;
        const scan = scanned && SCAN_KINDS.includes(kind);
        const geo = scan ? (PROTOS.scan ||= scanTree()) : proto(shapes[v]), { leaf, depth } = scan ? scanned : painted;
        // colour mesh: every plant of this shape in one instanced draw, culled as a whole
        const colour = new THREE.InstancedMesh(geo, leaf, all.length);
        fill(colour, all, kind);
        colour.castShadow = false; colour.receiveShadow = true;
        colour.customDepthMaterial = depth;
        colour.computeBoundingSphere();
        colour.frustumCulled = true; colour.matrixAutoUpdate = false;
        colour.userData.noAO = true;
        b.group.add(colour);
        // shadow chunks: only palms and broad trees near play cast, chunked into 48 m cells
        if (kind === 'hill' || kind === 'shrub' || kind === 'canopy') continue;
        const near = all.filter((it) => castsIntoPlay(it.x, it.z));
        if (!near.length) continue;
        const buckets = new Map(), CELL = 48;
        for (const it of near) {
          const key = `${Math.floor(it.x / CELL)},${Math.floor(it.z / CELL)}`;
          if (!buckets.has(key)) buckets.set(key, []);
          buckets.get(key).push(it);
        }
        for (const chunk of buckets.values()) {
          const mesh = new THREE.InstancedMesh(geo, leaf, chunk.length);
          const bb = fill(mesh, chunk, kind);
          mesh.castShadow = true; mesh.receiveShadow = false;
          mesh.customDepthMaterial = depth;
          const cx = (bb.minX + bb.maxX) / 2, cy = (bb.minY + bb.maxY) / 2, cz = (bb.minZ + bb.maxZ) / 2;
          const rad = Math.hypot((bb.maxX - bb.minX) / 2, (bb.maxY - bb.minY) / 2, (bb.maxZ - bb.minZ) / 2) + 9;
          mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), rad);
          mesh.frustumCulled = true; mesh.matrixAutoUpdate = false;
          mesh.visible = false;
          mesh.userData = { passProxy: true, noPropCull: true, noMirror: true, noAO: true };
          (b.group.userData.passProxies ||= []).push(mesh);
          colour.add(mesh); // child of the colour mesh: same world coords, not a second root draw
        }
      }
    }
    return total;
  }
}
