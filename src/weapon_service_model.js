import * as THREE from 'three';
import { SERVICE_BASE, SERVICE_IDS, SERVICE_DOT, SERVICE_ANIM, SERVICE_FRAMING, SERVICE_BOLT, SERVICE_GLINT, SERVICE_SURFACE } from './config_service.js';
import { serviceSource } from './weapon_service_source.js';
import { gunHook } from './weapon_shader.js';
import { redDot } from './weapon_reddot.js';
import { rifleScope } from './weapon_scope.js';
import { compact } from './weapon_geo.js';

// Until a pack model is available, reuse an already-built gun, hands and shaders.
// The alias is absent from warm-up and visibility walks, which enumerate actual models.
export function serviceFallbacks(models) {
  for (const id of SERVICE_IDS) Object.defineProperty(models, id, {
    value: models[SERVICE_BASE[id]], configurable: true, writable: true,
  });
}
export function installServiceModel(models, id, model) {
  Object.defineProperty(models, id, { value: model, configurable: true, writable: true, enumerable: true });
}

const viewMaterials = new WeakMap();
function viewMaterial(atlas, M) {
  if (!viewMaterials.has(atlas)) {
    const u = M.anod.userData.gun;
    const material = atlas.clone();
    gunHook(material, { smudge: u.uSmudge.value }, { atlas: true, smear: 0.14 });
    viewMaterials.set(atlas, material);
  }
  return viewMaterials.get(atlas);
}
// Untextured models name a surface class per material (SERVICE_SURFACE): one procedural gun material per class
// and material set, shared by every service model that uses the class.
const surfaceMaterials = new WeakMap();
function surfaceMaterial(name, M) {
  const spec = Object.hasOwn(SERVICE_SURFACE, name) ? SERVICE_SURFACE[name] : null;
  if (!spec) return null;
  if (spec.use) return M[spec.use] || null;
  let set = surfaceMaterials.get(M);
  if (!set) { set = new Map(); surfaceMaterials.set(M, set); }
  if (!set.has(name)) {
    const u = M.anod.userData.gun, color = new THREE.Color().setRGB(...spec.color, THREE.SRGBColorSpace);
    const material = new THREE.MeshPhysicalMaterial({ color, roughness: spec.rough, metalness: spec.metal });
    set.set(name, gunHook(material, { detail: u.uDetail.value, smudge: u.uSmudge.value }, spec.o));
  }
  return set.get(name);
}
// Gun data the procedural shader reads: no authored wear or finish pattern (x, y = 0), baked AO from _ao (z).
function gunData(geometry) {
  if (geometry.attributes.gd) return;
  const n = geometry.attributes.position.count, ao = geometry.attributes._ao, gd = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) gd[i * 3 + 2] = ao ? ao.getX(i) : 1;
  geometry.setAttribute('gd', new THREE.BufferAttribute(gd, 3));
  geometry.setAttribute('puv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
}
function viewSurface(mesh, M) {
  const surface = surfaceMaterial(mesh.material.name, M);
  if (!surface) { mesh.material = viewMaterial(mesh.material, M); return; }
  if (surface.userData.gun) gunData(mesh.geometry);
  mesh.material = surface;
}
const pose = (point, rest) => [...point, ...rest.slice(3)];
export function serviceRecord(asset, sibling) {
  const { anchors: a, suggest, id } = asset.manifest;
  return {
    group: new THREE.Group(), parts: {}, muzzle: new THREE.Vector3().fromArray(a.muzzle),
    port: new THREE.Vector3().fromArray(a.port), hands: { r: pose(a.grip, sibling.hands.r), l: pose(a.support, sibling.hands.l) },
    grip: { r: 'pistol', l: id === 'mp7' ? 'vgrip' : 'fore' }, follow: {}, hip: suggest.hip,
    hipRot: sibling.hipRot, sightY: suggest.sightY, adsZ: suggest.adsZ, magDrop: SERVICE_ANIM.magDrop,
    glintAt: SERVICE_GLINT.includes(id) ? new THREE.Vector3().fromArray(a.sightFront) : null,
    reticles: [], serviceId: id, magFront: asset.manifest.parts.mag ? asset.manifest.parts.mag.min[2] : undefined,
  };
}

export function serviceView(asset, sibling, M) {
  const w = serviceRecord(asset, sibling), { anchors } = asset.manifest;
  for (const node of asset.scene.children) {
    const part = new THREE.Group(), copy = node.clone();
    copy.traverse(o => {
      o.updateMatrix();
      o.matrixAutoUpdate = false;
      if (o.isMesh) viewSurface(o, M);
    });
    part.add(copy);
    w.group.add(part);
    w.parts[node.name] = part;
  }
  if (w.parts.mag) {
    const box = asset.manifest.parts.mag;
    const grip = anchors.magWell.slice();
    grip[1] = (box.min[1] + box.max[1]) / 2;
    w.follow.l = { part: 'mag', pose: pose(grip, sibling.follow?.l?.pose || sibling.hands.l) };
  }
  const boltAction = SERVICE_BOLT[asset.manifest.id];
  if (boltAction && w.parts.bolt) boltView(w, boltAction, anchors, sibling);
  else {
    // The existing carrier cycle applies a straight translation to the authored bolt.
    w.parts.carrier = w.parts.bolt;
    delete w.parts.bolt;
  }
  const dot = SERVICE_DOT[asset.manifest.id];
  if (dot) {
    const optic = new THREE.Group();
    w.sightY = redDot(optic, M, dot.rail, dot.axis, dot.z);
    compact(optic);
    w.group.add(optic);
    optic.traverse(o => { if (o.material === M.dot) w.reticles.push({ mesh: o, rest: o.position.clone() }); });
  }
  const framing = SERVICE_FRAMING;
  if (asset.manifest.id === 'qbz191') {
    const p = framing.prism, optic = new THREE.Group();
    const scope = rifleScope(optic, M, p.rail, p.axis, p.front, p.rear, p.rings);
    compact(optic);
    w.group.add(optic);
    w.sightY = scope.axisY;
    w.parts.ocular = scope.ocular;
  }
  if (asset.manifest.id === 'benelli') {
    const g = framing.ghost, rear = new THREE.Vector3().fromArray(g.rear);
    const line = new THREE.Vector3().fromArray(g.front).sub(rear);
    w.group.rotation.z = g.roll;
    line.applyQuaternion(w.group.quaternion);
    w.group.rotation.set(Math.atan2(-line.y, -line.z), Math.atan2(line.x, -line.z), g.roll, 'YXZ');
    rear.applyQuaternion(w.group.quaternion);
    w.group.position.set(-rear.x, w.sightY - rear.y, 0);
    w.adsZ = g.depth;
  }
  w.hip = [...w.hip];
  w.hip[2] += w.serviceId === 'mp7' ? framing.compactDepth : framing.hipDepth;
  const hold = framing.hold[w.serviceId];
  if (hold) w.hip = w.hip.map((v, i) => v + hold.shift[i]);
  w.hipRot = hold ? [hold.pitch || 0, hold.yaw, 0] : [0, framing.hipYaw, 0];
  return w;
}

// A turn-bolt: the part pivots about the bolt axis and the right hand rides the knob (viewmodel.js bolt cycle).
function boltView(w, cfg, anchors, sibling) {
  const part = w.parts.bolt, pivot = cfg.pivot;
  part.position.fromArray(pivot);
  for (const c of part.children) { c.position.set(-pivot[0], -pivot[1], -pivot[2]); c.updateMatrix(); }
  w.boltTravel = cfg.travel;
  const knob = anchors.boltKnob.map((v, i) => v - pivot[i]);
  w.follow.r = { part: 'bolt', pose: pose(knob, sibling.follow?.r?.pose || sibling.hands.r) };
}

export function animateServiceCharge(w, st) {
  const p = w.parts.charge || w.parts.carrier;
  if (!p) return;
  const f = st.reloading ? st.reloadT / st.reloadDur : 0;
  const { chargeStart: start, chargeEnd: end, chargeTravel: travel } = SERVICE_ANIM;
  if (p !== w.parts.carrier || st.reloading) p.position.z = f > start && f < end ? travel * Math.sin(Math.PI * (f - start) / (end - start)) : 0;
}

// One pending request per owner and id/detail. A reader arriving late, or a tier change, gets a new request.
const requests = new WeakMap();
export function requestService(owner, id, lod, install) {
  const source = serviceSource();
  if (!source) return;
  let jobs = requests.get(owner);
  if (!jobs) { jobs = {}; requests.set(owner, jobs); }
  const prior = jobs[id];
  if (prior?.source === source && prior.lod === lod) return;
  const job = { lod, source };
  jobs[id] = job;
  source(id, lod).then(async asset => {
    if (asset && jobs[id] === job && source === serviceSource()) await install(owner, asset, lod);
  }).catch(() => { /* Keep the complete sibling model if this optional asset cannot be displayed. */ });
}
