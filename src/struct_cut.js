// Cuts convex regions out of the drawn static world (a hole through a wall, the upper part of a collapsing
// block). The world is merged batches and, per map, several copies of them for other passes (shadow casters,
// mirror and AO-normal proxies: src/render_static_batches.js, src/render_normal_cells.js, src/map_opt.js), so a
// cut works on vertex positions, which every index of a buffer shares:
// (a prism marked `sub` is a small part of a larger shape whose first prism carries the whole shape's box: only
// that box is searched for)
//   scan     every static mesh under the world group is searched for triangles inside the region's box that a
//            removal prism touches, plus the triangles that share a vertex with them (a quad's other half);
//   apply    the positions of those triangles' vertices are saved and set to zero (the triangles draw nothing
//            in any pass), and for each visible mesh a patch mesh with the same material gets the parts of them
//            outside the prisms, every vertex attribute interpolated, so the wall keeps its own surface;
//   restore  puts the saved positions back and removes the patches (a new round, or before a region is cut again).
// The scan is a generator: src/struct.js runs it a few milliseconds a frame, so a map costs nothing at load and
// a break never stalls a frame. Instanced objects whose origin lies in a prism are hidden with it.
import * as THREE from 'three';
import { carve, fanCount } from './struct_math.js';

const SLICE = 1024;        // triangles between two yields
const CARVE_MS = 3;        // carving work between two yields
const RING_PASSES = 4;     // rounds of "shares a vertex with a removed triangle"
const RING_MAX = 6000;     // a mesh whose ring grows past this is one smooth surface: left alone
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

const identity = (e) => e[0] === 1 && e[5] === 1 && e[10] === 1 && e[15] === 1 && e[1] === 0 && e[2] === 0 && e[3] === 0 && e[4] === 0 && e[6] === 0 && e[7] === 0
  && e[8] === 0 && e[9] === 0 && e[11] === 0 && e[12] === 0 && e[13] === 0 && e[14] === 0;
const boxesMeet = (a, b) => a.maxX >= b.minX && a.minX <= b.maxX && a.maxY >= b.minY && a.minY <= b.maxY && a.maxZ >= b.minZ && a.minZ <= b.maxZ;
const inPlanes = (planes, x, y, z) => planes.every((p) => p[0] * x + p[1] * y + p[2] * z <= p[3] + 1e-4);

// The static buffers under root, one entry per position attribute: { pos, index, real (the visible mesh a patch
// copies, or null for a copy other passes draw), skip }.
function targets(root) {
  const byAttr = new Map(), inst = [];
  root.traverse((o) => {
    const u = o.userData || {};
    if (u.structOwn || !o.isMesh || o.isSkinnedMesh || !o.geometry) return;
    if (o.isInstancedMesh) { if (o.visible && !u.passProxy && o.instanceMatrix) inst.push(o); return; }
    const g = o.geometry, pos = g.attributes.position, mat = o.material;
    if (!pos || pos.isInterleavedBufferAttribute || !(pos.array instanceof Float32Array) || pos.itemSize !== 3) return;
    if (mat && !Array.isArray(mat) && mat.userData && mat.userData.dxTwin) return; // breakable props and glass: src/destruct.js
    if (!identity(o.matrixWorld.elements)) return;
    const index = g.userData.cellSource || (u.cellBatch ? undefined : g.index ? g.index.array : null);
    if (index === undefined) return; // a cell batch whose full index is not kept (src/render_cells.js): cannot be read
    let t = byAttr.get(pos);
    if (!t) { t = { pos, index, real: null, skip: false, geo: g }; byAttr.set(pos, t); }
    const proxy = !o.visible || u.passProxy || u.prepassOf || u.shadowChunk;
    if (proxy) return;
    if (Array.isArray(mat) || !mat || mat.visible === false) { t.skip = true; return; }
    if (!t.real) { t.real = o; t.index = index; t.geo = g; }
  });
  return { list: [...byAttr.values()].filter((t) => !t.skip), inst };
}

// every attribute of geometry g for vertex i, after its world position (identity transform: the same numbers)
function recordOf(g, names, stride, i, P) {
  const r = new Float32Array(3 + stride);
  r[0] = P[i * 3]; r[1] = P[i * 3 + 1]; r[2] = P[i * 3 + 2];
  let o = 3;
  for (const name of names) {
    const a = g.attributes[name], n = a.itemSize;
    if (name === 'position') { r[o] = r[0]; r[o + 1] = r[1]; r[o + 2] = r[2]; }
    else if (a.array instanceof Float32Array && !a.isInterleavedBufferAttribute) { const q = i * n; for (let k = 0; k < n; k++) r[o + k] = a.array[q + k]; }
    else for (let k = 0; k < n; k++) r[o + k] = a.getComponent(i, k);
    o += n;
  }
  return r;
}

// the changed stretch of a saved entry's positions goes to the GPU again
function upload(s) {
  if (s.ids.length) { s.pos.addUpdateRange(s.lo, s.hi - s.lo + 3); s.pos.needsUpdate = true; }
}

// The sun-shadow material of the patches and of the broken faces (src/struct_view.js). three draws a caster
// without one in its shared depth material, whose program it picks again whenever the kind of object changes
// (batched, instanced, plain), from whatever map and side that caster's own material happens to have: the first
// patch of a match then linked a new program in play (72 to 124 ms measured). One material used by nothing but
// plain meshes keeps one program, and the structure view draws it once behind the loading veil.
let depth = null;
export function patchDepth() {
  if (!depth) { depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); depth.name = 'struct patch depth'; }
  return depth;
}
// a material whose shadow three has to draw from the material itself (a cut-out, a displaced or a clipped surface)
export const ownShadow = (m) => !!m && ((m.alphaTest > 0 && !!(m.map || m.alphaMap)) || (!!m.displacementMap && m.displacementScale !== 0) || m.clipShadows === true);

function patchMesh(real, names, stride, polys) {
  const src = real.geometry, tris = fanCount(polys), arrays = names.map((n) => new Float32Array(tris * 3 * src.attributes[n].itemSize));
  let v = 0;
  const put = (rec) => {
    let o = 3;
    for (let a = 0; a < names.length; a++) { const n = src.attributes[names[a]].itemSize; arrays[a].set(rec.subarray(o, o + n), v * n); o += n; }
    v++;
  };
  for (const p of polys) for (let k = 1; k + 1 < p.length; k++) { put(p[0]); put(p[k]); put(p[k + 1]); }
  const geo = new THREE.BufferGeometry();
  names.forEach((n, a) => geo.setAttribute(n, new THREE.BufferAttribute(arrays[a], src.attributes[n].itemSize)));
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, real.material);
  mesh.name = 'struct patch';
  mesh.castShadow = !(real.material.userData && real.material.userData.noShadow);
  mesh.receiveShadow = real.receiveShadow;
  mesh.layers.mask = real.layers.mask;
  if (real.customDepthMaterial) mesh.customDepthMaterial = real.customDepthMaterial;
  else if (mesh.castShadow && !ownShadow(real.material)) mesh.customDepthMaterial = patchDepth();
  // An ordinary moving-object mesh as far as the render passes go: matrixAutoUpdate keeps it out of the static
  // batches and the AO-normal cells, _sliced out of the shadow-caster chunks, noPropCull out of the distance cull.
  mesh.matrixAutoUpdate = true;
  Object.assign(mesh.userData, { structOwn: true, structPatch: true, noPropCull: true, _sliced: true });
  return mesh;
}

export class CutWorld {
  constructor(game) { this.game = game; this.regions = new Map(); this.stats = { scans: 0, tris: 0, ms: 0, maxSlice: 0 }; }

  // Cut region `key`: box bounds what may be touched ({minX..maxZ}: only triangles wholly inside it), prisms
  // [{ planes, box, fresh }] are removed from it. A generator (yields while scanning); returns
  // { tris, removed: [{ mesh, polys, all }] (per visible mesh: what the fresh prisms took, and every triangle
  // touched), hidden, rejected }. accept(result): called before anything changes; false leaves the world as it was.
  // loose ({ box, pick, ready }, optional): sets of joined triangles lying wholly in loose.box are handed to
  // loose.pick (a generator), which returns those to remove whole; loose.ready(result) is called once the cut is
  // accepted, one slice before it is applied.
  // A region cut before is cut afresh from the whole wall (its earlier state stays on screen until the new one
  // is ready: the arrays are put back for the scan, the GPU copy is only replaced at the end).
  *cut(key, box, prisms, accept = null, loose = null) {
    const root = this.game.world, t0 = performance.now();
    if (!root || typeof root.traverse !== 'function') return { tris: 0, removed: [], hidden: 0, scanned: 0, none: true };
    const old = this.regions.get(key);
    this.stats.phase = 'targets';
    if (old) this._arrays(old, true);
    const { list, inst } = targets(root);
    yield;
    this.stats.phase = 'scan';
    const found = [];
    let scanned = 0;
    // loose pieces (loose: { box, pick }): every triangle with a corner in loose.box is joined to those it shares
    // a corner's place with (to the centimetre, across meshes and their copies for other passes)
    const W = loose && loose.box, parent = [], open = [], nodes = new Map();
    const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
    const node = (x, y, z) => {
      if (x < W.minX || x > W.maxX || y > W.maxY || z < W.minZ || z > W.maxZ) return -1;
      if (y < W.minY) y = W.minY; // (what runs on into the ground is still one piece: a post, a door frame)
      const k = (Math.round((x - W.minX) * 100) * 131072 + Math.round((y - W.minY) * 100)) * 131072 + Math.round((z - W.minZ) * 100);
      let i = nodes.get(k);
      if (i === undefined) { i = parent.length; parent.push(i); open.push(0); nodes.set(k, i); }
      return i;
    };
    // a mesh is searched when its bounds meet what the prisms can reach inside the box
    const lim = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
    for (const p of prisms) if (!p.sub) for (const k of ['X', 'Y', 'Z']) { lim['min' + k] = Math.min(lim['min' + k], Math.max(box['min' + k], p.box['min' + k])); lim['max' + k] = Math.max(lim['max' + k], Math.min(box['max' + k], p.box['max' + k])); }
    for (const t of list) {
      const g = t.geo;
      if (!g.boundingBox) { g.computeBoundingBox(); yield; }
      const bb = g.boundingBox;
      const far = bb.max.x < lim.minX || bb.min.x > lim.maxX || bb.max.y < lim.minY || bb.min.y > lim.maxY || bb.max.z < lim.minZ || bb.min.z > lim.maxZ;
      if (far && !(W && bb.max.x >= W.minX && bb.min.x <= W.maxX && bb.max.y >= W.minY && bb.min.y <= W.maxY && bb.max.z >= W.minZ && bb.min.z <= W.maxZ)) continue;
      const P = t.pos.array, I = t.index, n = I ? I.length : t.pos.count;
      const hit = [], near = [];
      let mark = null;
      for (let i = 0; i + 2 < n; i += 3) {
        if ((i / 3) % SLICE === SLICE - 1) { scanned += SLICE; yield; }
        const a = I ? I[i] : i, b = I ? I[i + 1] : i + 1, c = I ? I[i + 2] : i + 2;
        const ax = P[a * 3], bx = P[b * 3], cx = P[c * 3];
        if (W && !(ax < W.minX && bx < W.minX && cx < W.minX) && !(ax > W.maxX && bx > W.maxX && cx > W.maxX)) {
          const ay = P[a * 3 + 1], by = P[b * 3 + 1], cy = P[c * 3 + 1], az = P[a * 3 + 2], bz = P[b * 3 + 2], cz = P[c * 3 + 2];
          if (!(ax === bx && ax === cx && ay === by && ay === cy && az === bz && az === cz)) {
            const na = node(ax, ay, az), nb = node(bx, by, bz), nc = node(cx, cy, cz), first = na >= 0 ? na : nb >= 0 ? nb : nc;
            if (first >= 0) {
              const r = find(first);
              for (const q of [na, nb, nc]) if (q >= 0) parent[find(q)] = r; else open[r] = 1; // (it runs on out of the box: no loose piece)
              near.push(i, first);
            }
          }
        }
        if (far) continue;
        if (ax < box.minX || ax > box.maxX || bx < box.minX || bx > box.maxX || cx < box.minX || cx > box.maxX) continue;
        const az = P[a * 3 + 2], bz = P[b * 3 + 2], cz = P[c * 3 + 2];
        if (az < box.minZ || az > box.maxZ || bz < box.minZ || bz > box.maxZ || cz < box.minZ || cz > box.maxZ) continue;
        const ay = P[a * 3 + 1], by = P[b * 3 + 1], cy = P[c * 3 + 1];
        if (ay < box.minY || ay > box.maxY || by < box.minY || by > box.maxY || cy < box.minY || cy > box.maxY) continue;
        if (ax === bx && ax === cx && ay === by && ay === cy && az === bz && az === cz) continue; // already removed
        const tb = { minX: Math.min(ax, bx, cx), maxX: Math.max(ax, bx, cx), minY: Math.min(ay, by, cy), maxY: Math.max(ay, by, cy), minZ: Math.min(az, bz, cz), maxZ: Math.max(az, bz, cz) };
        if (!prisms.some((p) => !p.sub && boxesMeet(tb, p.box))) continue;
        hit.push(i);
        if (I) { mark ||= new Uint8Array(t.pos.count); mark[a] = mark[b] = mark[c] = 1; }
      }
      if (!hit.length) { if (near.length) found.push({ t, hit, ring: [], near }); continue; }
      this.stats.phase = 'ring';
      // the triangles that share a vertex with them (indexed buffers only)
      const ring = [];
      let bad = false;
      if (I) {
        const taken = new Set(hit);
        for (let pass = 0, grew = true; pass < RING_PASSES && grew && !bad; pass++) {
          grew = false;
          for (let i = 0; i + 2 < n; i += 3) {
            if ((i / 3) % SLICE === SLICE - 1) { scanned += SLICE; yield; }
            const a = I[i], b = I[i + 1], c = I[i + 2];
            if (!(mark[a] || mark[b] || mark[c]) || taken.has(i)) continue;
            if (P[a * 3] === P[b * 3] && P[a * 3] === P[c * 3] && P[a * 3 + 1] === P[b * 3 + 1] && P[a * 3 + 1] === P[c * 3 + 1] && P[a * 3 + 2] === P[b * 3 + 2] && P[a * 3 + 2] === P[c * 3 + 2]) continue;
            taken.add(i); ring.push(i); grew = true;
            mark[a] = mark[b] = mark[c] = 1;
            if (ring.length > RING_MAX) { bad = true; break; }
          }
          if (pass === RING_PASSES - 1 && grew) bad = true;
        }
      }
      if (!bad) found.push({ t, hit, ring, near });
      this.stats.phase = 'scan';
    }
    // the loose pieces: each set of joined triangles that lies wholly in the box, with its bounds; loose.pick
    // says which of them go whole (their hold is in the removed part: src/struct_house.js looseOf)
    if (W) {
      yield;
      this.stats.phase = 'loose';
      const comps = new Map();
      let count = 0;
      for (const f of found) {
        const P = f.t.pos.array, I = f.t.index;
        for (let q = 0; q < f.near.length; q += 2) {
          if (++count % (SLICE * 4) === 0) yield;
          const r = find(f.near[q + 1]);
          let c = comps.get(r);
          if (!c) comps.set(r, c = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity], tris: 0, open: false, of: [] });
          c.open ||= !!open[r] || !!open[f.near[q + 1]];
          c.of.push(f, f.near[q]);
          if (!f.t.real) continue; // (a copy for another pass: the same triangles again)
          c.tris++;
          for (let k = 0; k < 3; k++) { const v = (I ? I[f.near[q] + k] : f.near[q] + k) * 3; for (let e = 0; e < 3; e++) { if (P[v + e] < c.lo[e]) c.lo[e] = P[v + e]; if (P[v + e] > c.hi[e]) c.hi[e] = P[v + e]; } }
        }
      }
      // (an open mark may sit on a corner that was joined to another root afterwards)
      for (let i = 0; i < open.length; i++) if (open[i]) { const c = comps.get(find(i)); if (c) c.open = true; }
      const list = [...comps.values()].filter((c) => !c.open && c.tris > 0);
      for (const c of list) c.each = (fn) => { for (let q = 0; q < c.of.length; q += 2) { const f = c.of[q], P = f.t.pos.array, I = f.t.index; if (!f.t.real) continue; for (let k = 0; k < 3; k++) { const v = (I ? I[c.of[q + 1] + k] : c.of[q + 1] + k) * 3; fn(P[v], P[v + 1], P[v + 2]); } } };
      yield;
      const gone = (yield* loose.pick(list)) || [];
      for (const c of gone) for (let q = 0; q < c.of.length; q += 2) (c.of[q].whole ||= new Set()).add(c.of[q + 1]);
    }
    // pieces: what is removed and what stays, for the visible meshes (a slice per mesh)
    const removed = [], plans = [];
    let tris = 0;
    for (const f of found) {
      if (!f.hit.length && !f.whole) continue;
      yield;
      this.stats.phase = 'carve';
      const { t, ring } = f, P = t.pos.array, I = t.index, whole = f.whole ? [...f.whole] : [];
      const hit = f.whole ? f.hit.filter((i) => !f.whole.has(i)) : f.hit;
      const plan = { t, verts: new Set(), keep: null, names: null, stride: 0 };
      for (const tl of [hit, ring, whole]) for (const i of tl) for (let k = 0; k < 3; k++) plan.verts.add(I ? I[i + k] : i + k);
      if (t.real) {
        tris += hit.length + whole.length;
        const g = t.real.geometry, names = Object.keys(g.attributes).filter((n) => !g.attributes[n].isInstancedBufferAttribute);
        const stride = names.reduce((s, n) => s + g.attributes[n].itemSize, 0);
        const tri = (i) => [0, 1, 2].map((k) => recordOf(g, names, stride, I ? I[i + k] : i + k, P));
        const kept = hit.map(tri), gone = whole.map(tri), all = kept.concat(gone);
        let rest = kept;
        let tC = performance.now();
        for (const p of prisms) {
          if (performance.now() - tC > CARVE_MS) { yield; tC = performance.now(); } // (nothing on screen has changed yet)
          const r = carve(rest, p.planes, p.box);
          if (p.fresh) for (const q of r.inside) gone.push(q);
          rest = r.outside;
        }
        plan.keep = rest.concat((f.whole ? ring.filter((i) => !f.whole.has(i)) : ring).map(tri)); plan.names = names; plan.stride = stride;
        removed.push({ mesh: t.real, polys: gone, all });
      }
      plans.push(plan);
    }
    yield;
    this.stats.phase = 'inst';
    const hidden = [];
    for (const m of inst) {
      const arr = m.instanceMatrix.array;
      if (!identity(m.matrixWorld.elements)) continue;
      for (let i = 0; i < m.count; i++) {
        const x = arr[i * 16 + 12], y = arr[i * 16 + 13], z = arr[i * 16 + 14];
        if (x < box.minX || x > box.maxX || y < box.minY || y > box.maxY || z < box.minZ || z > box.maxZ) continue;
        if (arr[i * 16] === 0 && arr[i * 16 + 5] === 0 && arr[i * 16 + 10] === 0) continue;
        if (prisms.some((p) => inPlanes(p.planes, x, y, z))) hidden.push([m, i]);
      }
    }
    const S = this.stats;
    S.scans++; S.tris += scanned; S.ms += performance.now() - t0;
    const out = { tris, removed, hidden: hidden.length, scanned };
    if (accept && !accept(out)) { if (old) this._arrays(old, false); return { ...out, rejected: true }; }
    // (what the caller builds from the result is made here, a slice before the picture changes)
    if (loose && loose.ready) { this.stats.phase = 'ready'; loose.ready(out); }
    yield;
    this.stats.phase = 'apply';
    const tA = performance.now();
    // apply (one slice: the picture changes in one frame): the old state's buffers go back for good, then the new set is removed
    if (old) {
      for (const s of old.saved) upload(s);
      for (const mesh of old.patches) { mesh.parent?.remove(mesh); mesh.geometry.dispose(); }
      for (const h of old.inst) h.m.instanceMatrix.needsUpdate = true;
      this.regions.delete(key);
    }
    const reg = { saved: [], patches: [], inst: [] };
    for (const plan of plans) {
      const P = plan.t.pos.array, ids = Uint32Array.from(plan.verts).sort(), keep = new Float32Array(ids.length * 3);
      let lo = Infinity, hi = -1;
      for (let k = 0; k < ids.length; k++) {
        const v = ids[k] * 3;
        keep[k * 3] = P[v]; keep[k * 3 + 1] = P[v + 1]; keep[k * 3 + 2] = P[v + 2];
        P[v] = P[v + 1] = P[v + 2] = 0;
        if (v < lo) lo = v; if (v > hi) hi = v;
      }
      const saved = { pos: plan.t.pos, ids, keep, lo, hi };
      upload(saved);
      reg.saved.push(saved);
      if (plan.keep && plan.keep.length) {
        const mesh = patchMesh(plan.t.real, plan.names, plan.stride, plan.keep);
        root.add(mesh);
        reg.patches.push(mesh);
      }
    }
    for (const [m, i] of hidden) {
      reg.inst.push({ m, i, keep: m.instanceMatrix.array.slice(i * 16, i * 16 + 16) });
      m.setMatrixAt(i, ZERO); m.instanceMatrix.needsUpdate = true;
    }
    this.regions.set(key, reg);
    S.applyMs = performance.now() - tA;
    return out;
  }

  // run a cut to its end in one go (tests, tools)
  cutNow(key, box, prisms, accept = null) { const g = this.cut(key, box, prisms, accept); let r = g.next(); while (!r.done) r = g.next(); return r.value; }

  // a region's saved positions and instances into the arrays (back: true) or zeroed again, without an upload
  _arrays(reg, back) {
    for (const s of reg.saved) {
      const P = s.pos.array;
      for (let k = 0; k < s.ids.length; k++) {
        const v = s.ids[k] * 3;
        if (back) { P[v] = s.keep[k * 3]; P[v + 1] = s.keep[k * 3 + 1]; P[v + 2] = s.keep[k * 3 + 2]; } else P[v] = P[v + 1] = P[v + 2] = 0;
      }
    }
    for (const h of reg.inst) h.m.instanceMatrix.array.set(back ? h.keep : ZERO.elements, h.i * 16);
  }
  restore(key) {
    const reg = this.regions.get(key);
    if (!reg) return;
    this._arrays(reg, true);
    for (const s of reg.saved) upload(s);
    for (const mesh of reg.patches) { mesh.parent?.remove(mesh); mesh.geometry.dispose(); }
    for (const h of reg.inst) h.m.instanceMatrix.needsUpdate = true;
    this.regions.delete(key);
  }
  reset() { for (const key of [...this.regions.keys()]) this.restore(key); }
  // the map is being rebuilt: its buffers are gone, nothing to put back
  drop() { this.regions.clear(); }
}

// area of polygons (vertex records) whose normal runs along axis ax (0 x, 1 y, 2 z) within `tol` (cos)
export function facingArea(polys, ax, tol = 0.9) {
  let sum = 0;
  for (const p of polys) for (let k = 1; k + 1 < p.length; k++) {
    const a = p[0], b = p[k], c = p[k + 1];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(n[0], n[1], n[2]);
    if (l > 0 && Math.abs(n[ax]) >= tol * l) sum += l / 2;
  }
  return sum;
}

// the same, split by the side of the plane `mid` (along ax) each polygon lies on: [low side, high side]; a sheet
// drawn on the plane itself (within eps) counts for both
export function facingSides(polys, ax, mid, eps = 0.02) {
  const lo = [], hi = [];
  for (const p of polys) {
    const d = p.reduce((s, v) => s + v[ax], 0) / p.length - mid;
    if (d < eps) lo.push(p);
    if (d > -eps) hi.push(p);
  }
  return [facingArea(lo, ax), facingArea(hi, ax)];
}
