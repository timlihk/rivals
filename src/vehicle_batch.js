// Draws every vehicle of a map with one BatchedMesh per vehicle material (vehicle_paint.js), so the
// draw-call count does not depend on how many vehicles a map has, and switches each vehicle between
// its detail levels per frame: `near` within LOD_DIST metres of the camera (scaled by the graphics
// preset; 14 m on low), the `far` shell beyond it. Shadow maps are drawn from the far
// shells (same silhouette, a fraction of the triangles); a kit vehicle casts from a copy of its shell
// drawn CAST_INSET inside it, because the coarse shell stands a few centimetres proud of the smooth
// near body wherever the body is concave and would otherwise shade it in facet-shaped patches. Two ways in:
//   addVehicle     - parts already in world space (identity instance matrix): the trucks;
//   addVehicleKit  - parts in vehicle space plus a placement matrix and a key. Vehicles with the same
//                    key share one copy of the geometry (the maps are point-mirrored, so every car has
//                    an identical twin), which halves what a map stores for them. `lite` vehicles (maps
//                    at their triangle limit) show a `mid` set at every distance and cast shadows from
//                    a crude `shadow` hull.
// The vehicle materials read the instance matrix for their world-space hooks (baked AO, weather, GI).
// Visual only: colliders are added by the callers.
import * as THREE from 'three';
import { mergeAll } from './vehicle_mesh.js';
import { vehicleMaterials, GLOW, glowFor } from './vehicle_paint.js';
import { SD_UNIFORMS } from './surface_detail.js';
import { makeDxTexture } from './vehicle_dx.js';

export const LOD_DIST = 35;               // m, high preset
const LOD_SCALE = [0.4, 0.85, 1, 1.3];    // per surface-detail quality (low .. ultra); low keeps the near set for the cars beside the player
export const CAST_INSET = 0.03;           // m
const KINDS = ['paint', 'trim', 'glass', 'plate', 'tyre'];
const CASTERS = ['paint', 'trim', 'tyre']; // glass and plates cast no shadow
const REG = new WeakMap();
const IDENT = new THREE.Matrix4();

function registry(b, M) {
  let r = REG.get(b);
  if (r) return r;
  r = { M, vehicles: [], tyreSrc: null, shared: new Map() };
  REG.set(b, r);
  const build = b.build;
  b.build = function () { const g = build.call(this); finish(r, g); return g; }; // this builder only
  return r;
}
function pack(parts) {
  if (!parts) return null;
  const out = {};
  for (const k of KINDS) { const g = mergeAll(parts[k] || []); if (g && g.index.count) out[k] = g; }
  return out;
}

// The shadow-casting copy of a packed set: every vertex moved `d` in along its normal.
export function insetSet(set, d = CAST_INSET) {
  const out = {};
  for (const k of CASTERS) {
    if (!set || !set[k]) continue;
    const g = set[k].clone(), p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) - n.getX(i) * d, p.getY(i) - n.getY(i) * d, p.getZ(i) - n.getZ(i) * d);
    out[k] = g;
  }
  return out;
}

// Adds a vehicle to builder b. near / far: { kind: [geometry...] } in world space (far may be null:
// the near set is then always drawn). cx, cz: its centre; tyreSrc: the scanned tyre's material.
export function addVehicle(b, M, near, far, cx, cz, tyreSrc = null) {
  const r = registry(b, M);
  if (tyreSrc) r.tyreSrc = tyreSrc;
  const sets = far ? { near: pack(near), far: pack(far) } : { always: pack(near) };
  r.vehicles.push({ sets, matrix: IDENT, x: cx, z: cz, ids: [], state: -1 });
}

// Adds a vehicle from the kit. o: { key, matrix, x, z, lite, build(lod) -> parts in vehicle space
// (may set parts.tyreSrc) }. build is called once per key and level: 'near' and 'far', or 'mid' and
// 'shadow' for lite vehicles. The shadow slot is the inset copy of the far shell (of the hull when lite).
export function addVehicleKit(b, M, o) {
  const r = registry(b, M), sets = {};
  for (const [slot, lod] of o.lite ? [['main', 'mid'], ['shadow', 'shadow']] : [['near', 'near'], ['shell', 'far'], ['shadow', 'far']]) {
    const k = o.key + '|' + lod, kc = k + '|cast';
    if (!r.shared.has(k)) { const parts = o.build(lod); if (parts.tyreSrc) r.tyreSrc = parts.tyreSrc; r.shared.set(k, pack(parts)); }
    if (slot === 'shadow' && !r.shared.has(kc)) r.shared.set(kc, insetSet(r.shared.get(k)));
    sets[slot] = r.shared.get(slot === 'shadow' ? kc : k);
  }
  r.vehicles.push({ sets, matrix: o.matrix, x: o.x, z: o.z, ids: [], state: -1, spec: o.spec || null, vr: o.vr || null, lodDist: o.lodDist || 0 });
}

function finish(r, group) {
  if (!r.vehicles.length) return;
  const mats = vehicleMaterials(r.M, r.tyreSrc);
  const meshes = {};
  for (const k of KINDS) {
    const geos = new Set();
    let count = 0;
    for (const v of r.vehicles) for (const s of Object.values(v.sets)) if (s && s[k]) { geos.add(s[k]); count++; }
    if (!geos.size || (k === 'tyre' && !mats.tyre)) continue;
    let nv = 0, ni = 0;
    for (const g of geos) { nv += g.attributes.position.count; ni += g.index.count; }
    const mesh = new THREE.BatchedMesh(count, nv, ni, mats[k]);
    mesh.castShadow = !mats[k].userData.noShadow;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    if (k === 'glass') mesh.userData.noAO = true; // see-through: kept out of the ambient-occlusion normals
    meshes[k] = mesh;
    const gid = new Map();
    for (const g of geos) gid.set(g, mesh.addGeometry(g));
    for (const v of r.vehicles) for (const [slot, s] of Object.entries(v.sets)) {
      if (!s || !s[k]) continue;
      const id = mesh.addInstance(gid.get(s[k]));
      if (v.matrix !== IDENT) mesh.setMatrixAt(id, v.matrix);
      v.ids.push({ mesh, id, slot });
    }
    for (const g of geos) g.userData.batched = (g.userData.batched || 0) + 1;
    if (k === 'glass' || k === 'trim' || k === 'paint') makeDxTexture(mesh, k); // per-instance broken windows / lamps, a wreck's char (destruct_cars.js)
    group.add(mesh);
  }
  group.userData.vehicles = r.vehicles;
  group.userData.vehicleMeshes = Object.values(meshes);
  for (const v of r.vehicles) for (const s of Object.values(v.sets)) if (s) for (const g of Object.values(s)) g.dispose();
  const lod = new LodSwitch(r.vehicles, r.M);
  group.userData.vehicleLod = lod;
  for (const mesh of Object.values(meshes)) {
    const base = mesh.onBeforeRender, baseShadow = mesh.onBeforeShadow;
    mesh.onBeforeRender = function (renderer, scene, camera, geometry, material, grp) {
      if (scene) lod.update(camera);
      base.call(this, renderer, scene, camera, geometry, material, grp);
    };
    mesh.onBeforeShadow = function (...args) { lod.shadow(); baseShadow.apply(this, args); }; // shells cast the shadows
    let disposed = false; // map reload disposes the world's geometries: free the batch textures too
    mesh.geometry.addEventListener('dispose', () => { if (!disposed) { disposed = true; mesh.dispose(); } });
  }
  lod.apply(null);
}

// Which slots are drawn in each state (0 far, 1 near, 2 shadow pass).
export const SLOT_ON = { near: [0, 1, 0], far: [1, 0, 1], shell: [1, 0, 0], always: [1, 1, 1], main: [1, 1, 0], shadow: [0, 0, 1] };

class LodSwitch {
  constructor(vehicles, M) { this.v = vehicles; this.M = M; this.cam = new THREE.Vector3(); this.inShadow = false; }
  shadow() {
    if (this.inShadow) return;
    this.inShadow = true;
    this.set(() => 2);
  }
  update(camera) {
    this.inShadow = false;
    if (this.M && this.M.lampOff) GLOW.value = glowFor(this.M.lampOff.emissiveIntensity); // nothing by day, faint at night
    camera.getWorldPosition(this.cam);
    this.apply(this.cam);
  }
  apply(cam) {
    const q = Math.round(SD_UNIFORMS.sdQ.value), s = LOD_SCALE[q] ?? 1;
    this.set((v) => { const d = (v.lodDist || LOD_DIST) * s; return !!cam && d > 0 && Math.hypot(v.x - cam.x, v.z - cam.z) < d ? 1 : 0; });
  }
  set(stateFn) {
    for (const v of this.v) {
      const st = stateFn(v);
      if (st === v.state) continue;
      v.state = st;
      for (const { mesh, id, slot } of v.ids) mesh.setVisibleAt(id, !!SLOT_ON[slot][st]);
    }
  }
}
