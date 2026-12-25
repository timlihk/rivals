// Third-person weapons for any number of soldiers: every weapon is built ONCE per material set (the
// prototype) and each soldier gets a light clone that shares its geometry and materials. Parts the game
// animates per gun keep working on the clone (the parts map is rebuilt for it), and the few materials a gun
// owns (emissive glow, lock screen, blinker) are cloned per soldier so one soldier's glow does not light
// another's. LOD: past SOLDIER_LOD.gunNear the whole gun swaps to one merged, vertex-coloured mesh (moving
// parts frozen at rest); the detailed meshes move to a camera layer nothing renders, so the per-frame part
// animation can keep toggling their visibility without bringing them back.
import * as THREE from 'three';
import { updateVisibleGroup } from './visible_group.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PROCEDURAL_BUILDERS } from './models.js';
import { carryFor } from './soldier_pose.js';
import { SOLDIER_LOD } from './soldier_config.js';
import { realAsset, realBase } from './config_service.js';
import { serviceFallbacks, installServiceModel, builtinModel, requestService, serviceRecord } from './weapon_service_model.js';
import { energy } from './weapon_materials.js';

const protos = new WeakMap(); // material set -> { id: prototype }
const OWNED = ['glow', 'screen', 'light'];
let liteMat = null;

const HIDDEN_LAYER = 31;

function meshesOf(group) {
  const out = [];
  group.traverse((o) => { if (o.isMesh) out.push(o); });
  return out;
}

// Remove triangles smaller than minArea (m²): bevel strips, rail teeth facets, rivets. Non-indexed input.
function dropTiny(g, minArea) {
  const p = g.attributes.position, n = g.attributes.normal, keep = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    if (b.sub(a).cross(c.sub(a)).length() * 0.5 >= minArea) keep.push(i);
  }
  const P = new Float32Array(keep.length * 9), N = new Float32Array(keep.length * 9);
  keep.forEach((i, k) => { for (let j = 0; j < 9; j++) { P[k * 9 + j] = p.array[i * 3 + j]; N[k * 9 + j] = n.array[i * 3 + j]; } });
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
}

// One merged mesh for the whole gun, coloured per vertex from each part's material.
function buildLite(w) {
  w.group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(w.group.matrixWorld).invert(), m = new THREE.Matrix4(), geos = [];
  for (const o of meshesOf(w.group)) {
    if (!o.visible) continue;
    const src = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', src.attributes.position.clone());
    if (src.attributes.normal) g.setAttribute('normal', src.attributes.normal.clone()); else g.computeVertexNormals();
    g.applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld));
    dropTiny(g, SOLDIER_LOD.liteMinArea);
    const mat = o.material, c = new THREE.Color(0.1, 0.1, 0.1);
    if (mat.color) c.copy(mat.color);
    if (mat.emissive && mat.emissiveIntensity) { const k = Math.min(1, mat.emissiveIntensity * 0.3); c.r += mat.emissive.r * k; c.g += mat.emissive.g * k; c.b += mat.emissive.b * k; }
    const n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geos.push(g);
  }
  if (!geos.length) return null;
  const merged = mergeGeometries(geos, false);
  if (!merged) throw new Error('Weapon model: could not build the distance version');
  merged.computeBoundingSphere();
  liteMat = liteMat || new THREE.MeshStandardMaterial({ name: 'gun_lite', vertexColors: true, roughness: 0.55, metalness: 0.3 });
  return merged;
}

function buildProtos(M) {
  const out = {};
  for (const key of Object.keys(PROCEDURAL_BUILDERS)) {
    const w = PROCEDURAL_BUILDERS[key](M);
    w.group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    w.carry = carryFor(key, w);
    w.liteGeo = buildLite(w);
    out[key] = w;
  }
  return out;
}

export function gunPrototypes(M) {
  let p = protos.get(M);
  if (!p) { p = buildProtos(M); protos.set(M, p); }
  return p;
}

// Object3D -> its counterpart in a clone made by group.clone() (same traversal order).
function pairMap(a, b) {
  const map = new Map(), la = [], lb = [];
  a.traverse((o) => la.push(o));
  b.traverse((o) => lb.push(o));
  for (let i = 0; i < la.length; i++) map.set(la[i], lb[i]);
  return map;
}

function remapParts(parts, map) {
  const out = {};
  for (const k of Object.keys(parts)) {
    const v = parts[k];
    out[k] = Array.isArray(v) ? v.map((x) => map.get(x) || x) : (v && v.isObject3D ? map.get(v) || v : v);
  }
  return out;
}

// One soldier's set of guns, parented to holder; all hidden until setGun.
export function cloneGuns(M, holder) {
  const P = gunPrototypes(M), guns = {};
  for (const key of Object.keys(P)) {
    const p = P[key], group = p.group.clone();
    const parts = remapParts(p.parts, pairMap(p.group, group));
    for (const k of OWNED) {
      const o = parts[k];
      if (o && o.isMesh) o.material = o.material.userData.energy ? energy(o.material.clone()) : o.material.clone();
    }
    let lite = null;
    if (p.liteGeo) {
      lite = new THREE.Mesh(p.liteGeo, liteMat);
      lite.castShadow = true; lite.receiveShadow = true;
      lite.layers.set(HIDDEN_LAYER);
      group.add(lite);
    }
    group.visible = false;
    group.updateMatrixWorld = updateVisibleGroup;
    holder.add(group);
    guns[key] = { ...p, group, parts, meshes: meshesOf(group).filter((o) => o !== lite), lite, lodFar: false };
  }
  serviceFallbacks(guns);
  return guns;
}

// The authored LOD is already one shared draw at both distances.
// id: the weapon the model is for (a service weapon, or a built-in one that a real model replaces).
function installWorld(soldier, asset, lod, id = asset.manifest.id) {
  const guns = soldier.guns, sibling = builtinModel(guns, realBase(id)), old = guns[id];
  const w = serviceRecord(asset, sibling);
  w.group.add(asset.world.clone());
  w.carry = carryFor(id, w);
  const a = asset.manifest.anchors, mag = a.magWell || a.loadingPort; // a handgun has neither stock nor well: its carry points stay
  if (a.stockButt) w.carry.butt?.fromArray(a.stockButt);
  if (mag) w.carry.mag?.fromArray(mag);
  w.lite = null;
  w.lodFar = false;
  w.group.visible = soldier.state.gun === id;
  if (w.group.visible) old.group.visible = false;
  sibling.group.parent.add(w.group);
  installServiceModel(guns, id, w);
}

export function ensureWorldGun(soldier, id) {
  if (realAsset(id) && !soldier.guns[id].serviceId) requestService(soldier, id, 'lod', installWorld);
}

// Distance LOD for the visible gun: the merged version beyond SOLDIER_LOD.gunNear.
export function gunLod(w, dist) {
  const far = !!w.lite && dist > SOLDIER_LOD.gunNear;
  if (far === w.lodFar) return;
  w.lodFar = far;
  for (const o of w.meshes) o.layers.set(far ? HIDDEN_LAYER : 0);
  w.lite.layers.set(far ? 0 : HIDDEN_LAYER);
}
