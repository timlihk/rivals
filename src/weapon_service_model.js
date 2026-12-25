import * as THREE from 'three';
import { SERVICE_BASE, SERVICE_IDS, SERVICE_DOT, SERVICE_ANIM, SERVICE_FRAMING, SERVICE_BOLT, SERVICE_GLINT, SERVICE_SURFACE, REAL_BUILTIN, REAL_KEEP, REAL_HANDS, REAL_HOLD, REAL_PIVOT, REAL_MAG, realAsset } from './config_service.js';
import { patchPose } from './viewmodel_grips.js';
import { boxMagazine } from './weapon_real_extras.js';
import { serviceSource } from './weapon_service_source.js';
import { gunHook } from './weapon_shader.js';
import { redDot } from './weapon_reddot.js';
import { rifleScope } from './weapon_scope.js';
import { compact } from './weapon_geo.js';
import { setDetail } from './weapon_kit.js';

// Until a pack model is available, reuse an already-built gun, hands and shaders.
// The alias is absent from warm-up and visibility walks, which enumerate actual models.
export function serviceFallbacks(models) {
  for (const id of SERVICE_IDS) Object.defineProperty(models, id, {
    value: models[SERVICE_BASE[id]], configurable: true, writable: true,
  });
}
// A real model that replaces a built-in weapon keeps the procedural one it replaced as standIn: the service
// weapons based on that built-in still take their hands' starting poses from it (builtinModel).
export function installServiceModel(models, id, model) {
  const old = models[id];
  if (Object.hasOwn(REAL_BUILTIN, id) && old && old !== model) model.standIn = old.standIn || old;
  Object.defineProperty(models, id, { value: model, configurable: true, writable: true, enumerable: true });
}
export const builtinModel = (models, id) => (models[id] ? models[id].standIn || models[id] : undefined);
const REPLACES = new Set(Object.values(REAL_BUILTIN));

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
  const { anchors: a, suggest, id } = asset.manifest, own = REAL_HANDS[id] || {};
  const hand = (s, at) => (own[s] ? patchPose(pose(at, sibling.hands[s]), own[s]) : pose(at, sibling.hands[s]));
  const keep = REPLACES.has(id) ? Object.fromEntries(REAL_KEEP.filter(k => sibling[k] !== undefined).map(k => [k, sibling[k]])) : null;
  const fit = (side) => (own[side] ? patchPose(sibling.hands[side], own[side]) : sibling.hands[side]);
  const held = REAL_HOLD.includes(id) ? { hands: own.r || own.l ? { ...sibling.hands, r: fit('r'), l: fit('l') } : sibling.hands, grip: sibling.grip, hip: sibling.hip, hipRot: sibling.hipRot, adsZ: sibling.adsZ } : null;
  return {
    ...keep,
    group: new THREE.Group(), parts: {}, muzzle: new THREE.Vector3().fromArray(a.muzzle),
    port: new THREE.Vector3().fromArray(a.port), hands: { r: hand('r', a.grip), l: hand('l', a.support) },
    grip: { r: 'pistol', l: id === 'mp7' ? 'vgrip' : 'fore' }, follow: {}, hip: suggest.hip,
    hipRot: sibling.hipRot, sightY: suggest.sightY, adsZ: suggest.adsZ, magDrop: SERVICE_ANIM.magDrop,
    glintAt: SERVICE_GLINT.includes(id) ? new THREE.Vector3().fromArray(a.sightFront) : a.objective ? new THREE.Vector3().fromArray(a.objective) : null,
    reticles: [], serviceId: id, magFront: asset.manifest.parts.mag ? asset.manifest.parts.mag.min[2] : undefined,
    ...held,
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
  const magSpec = REAL_MAG[asset.manifest.id];
  if (magSpec && !w.parts.mag) {
    w.parts.mag = boxMagazine(M, magSpec);
    w.group.add(w.parts.mag);
    const grip = magSpec.at.slice();
    grip[1] -= magSpec.h * 0.55;
    w.follow.l = { part: 'mag', pose: pose(grip, sibling.follow?.l?.pose || sibling.hands.l) };
    w.magFront = magSpec.at[2] - magSpec.d / 2;
  } else if (w.parts.mag) {
    const box = asset.manifest.parts.mag;
    const grip = anchors.magWell.slice();
    grip[1] = (box.min[1] + box.max[1]) / 2;
    w.follow.l = { part: 'mag', pose: pose(grip, sibling.follow?.l?.pose || sibling.hands.l) };
  }
  for (const [name, pivot] of Object.entries(REAL_PIVOT[asset.manifest.id] || {})) if (w.parts[name]) rePivot(w.parts[name], pivot);
  const boltAction = SERVICE_BOLT[asset.manifest.id];
  if (boltAction && w.parts.bolt) boltView(w, boltAction, anchors, sibling);
  else {
    // The existing carrier cycle applies a straight translation to the authored bolt.
    w.parts.carrier = w.parts.bolt;
    delete w.parts.bolt;
  }
  // the added red dot sits 10 cm from the eye when aimed: its round parts are built at the close-up segment count
  const detail = setDetail('hd');
  const dot = SERVICE_DOT[asset.manifest.id];
  if (dot) {
    const optic = new THREE.Group();
    w.sightY = redDot(optic, M, dot.rail, dot.axis, dot.z);
    compact(optic);
    w.group.add(optic);
    optic.traverse(o => { if (o.material === M.dot) w.reticles.push({ mesh: o, rest: o.position.clone() }); });
  }
  setDetail(detail);
  const framing = SERVICE_FRAMING;
  const glass = asset.manifest.id === 'qbz191' ? framing.prism : framing.scope[asset.manifest.id];
  if (glass) {
    // a scope added to a bare rail lies a hand's width from the eye at the hip: close-up segment counts
    const p = glass, optic = new THREE.Group(), was = glass === framing.prism ? null : setDetail('hd');
    const scope = rifleScope(optic, M, p.rail, p.axis, p.front, p.rear, p.rings);
    if (was !== null) setDetail(was);
    compact(optic);
    w.group.add(optic);
    w.sightY = scope.axisY;
    w.parts.ocular = scope.ocular;
    if (w.glintAt) w.glintAt.set(0, scope.axisY, scope.lensZ);
  }
  const g = framing.line[asset.manifest.id];
  if (g) { // iron sights whose line is not parallel to the bore: the gun is turned so that line runs to the screen centre
    const rear = new THREE.Vector3().fromArray(g.rear);
    const line = new THREE.Vector3().fromArray(g.front).sub(rear);
    w.sightTip = new THREE.Vector3().fromArray(g.front);
    if (g.bead) {
      // light-gathering front sight: a lit red fibre end in a blackened steel hood on a short ramp. The lit end
      // reads against a dark target, the dark hood against a bright one.
      const bead = new THREE.Mesh(new THREE.SphereGeometry(g.bead.r, 16, 12), beadMaterial());
      bead.position.fromArray(g.bead.at);
      const hood = new THREE.Mesh(new THREE.TorusGeometry(g.bead.r * 1.32, g.bead.r * 0.24, 8, 24), hoodMaterial());
      hood.position.fromArray(g.bead.at);
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(g.bead.r * 1.5, g.bead.r * 1.1, g.bead.r * 6), hood.material);
      ramp.position.set(g.bead.at[0], g.bead.at[1] - g.bead.r * 1.25, g.bead.at[2] + g.bead.r * 2.4);
      w.group.add(bead, hood, ramp);
    }
    w.sightY = g.eye ?? w.sightY;
    w.group.rotation.z = g.roll;
    line.applyQuaternion(w.group.quaternion);
    w.group.rotation.set(Math.atan2(-line.y, -line.z), Math.atan2(line.x, -line.z), g.roll, 'YXZ');
    rear.applyQuaternion(w.group.quaternion);
    w.group.position.set(-rear.x, w.sightY - rear.y, 0);
    w.adsZ = g.depth;
  }
  if (REAL_HOLD.includes(w.serviceId)) return w;
  w.hip = [...w.hip];
  w.hip[2] += w.serviceId === 'mp7' ? framing.compactDepth : framing.hipDepth;
  const hold = framing.hold[w.serviceId];
  if (hold) w.hip = w.hip.map((v, i) => v + hold.shift[i]);
  w.hipRot = hold ? [hold.pitch || 0, hold.yaw, 0] : [0, framing.hipYaw, 0];
  return w;
}

// The lit end of the fibre: drawn at its own brightness whatever the light, like a real light-gathering rod.
let bead, hood;
function beadMaterial() {
  bead ||= new THREE.MeshBasicMaterial({ name: 'bead', color: new THREE.Color(1.9, 0.16, 0.05), toneMapped: false, fog: false });
  return bead;
}
function hoodMaterial() {
  hood ||= new THREE.MeshStandardMaterial({ name: 'beadHood', color: 0x101112, metalness: 0.6, roughness: 0.55 });
  return hood;
}

// Moves a part's origin to pivot (gun space) without moving what it shows. The node keeps its own place (a
// quantized model's node carries the offset and scale of its coordinates).
function rePivot(part, pivot) {
  part.position.fromArray(pivot);
  for (const c of part.children) { c.position.set(c.position.x - pivot[0], c.position.y - pivot[1], c.position.z - pivot[2]); c.updateMatrix(); }
}

// A turn-bolt: the part pivots about the bolt axis and the right hand rides the knob (viewmodel.js bolt cycle).
function boltView(w, cfg, anchors, sibling) {
  rePivot(w.parts.bolt, cfg.pivot);
  w.boltTravel = cfg.travel;
  const knob = anchors.boltKnob.map((v, i) => v - cfg.pivot[i]);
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
  const source = serviceSource(), assetId = realAsset(id);
  if (!source || !assetId) return;
  let jobs = requests.get(owner);
  if (!jobs) { jobs = {}; requests.set(owner, jobs); }
  const prior = jobs[id];
  if (prior?.source === source && prior.lod === lod) return;
  const job = { lod, source };
  jobs[id] = job;
  source(assetId, lod).then(async asset => {
    if (asset && jobs[id] === job && source === serviceSource()) await install(owner, asset, lod, id);
  }).catch(() => { /* Keep the complete sibling model if this optional asset cannot be displayed. */ });
}
