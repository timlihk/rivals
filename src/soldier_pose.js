// Procedural layers applied after the animation mixer and the legs (soldier_legs.js) each frame: upper-body aim
// (spine, neck, head, with lean and breathing), weapon placement on the aim line (with the handling layer's
// lowered carry, cant and swings) and both hands on the weapon; also the slide pose of the legs.
import * as THREE from 'three';
import { CARRY, HANDLING, HAND_POSE, SOLDIER } from './soldier_config.js';
import { plantHand } from './soldier_traverse.js';
import { axisQuat, EU, eulerOrder, eulerQuat, SL, slideToReachScratch, SLERP_T, quatSlerp } from './soldier_math.js';
import { rotateWorld, setWorldQ, worldP, worldQ } from './soldier_rig.js';

const SIDES = ['l', 'r'], SIDES_RL = ['r', 'l'];
const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
const _rq = new THREE.Quaternion(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _gq = new THREE.Quaternion();
const _v = new THREE.Vector3(), _N = new THREE.Vector3(), _G = new THREE.Vector3(), _T = new THREE.Vector3();
const _F = new THREE.Vector3(), _Nn = new THREE.Vector3(), _ax = new THREE.Vector3(), _pole = new THREE.Vector3();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _S = new THREE.Vector3();
const _ankle = { l: new THREE.Vector3(), r: new THREE.Vector3() };

// Carry pose per weapon id (anything else is a shouldered long gun).
const CARRY_KIND = { knife: 'knife', revolver: 'revolver', bazooka: 'bazooka', minigun: 'heavy', sticky: 'gadget', grapple: 'revolver', drone: 'gadget', shrink: 'revolver' };

// Per-weapon carry data: which pose, where the stock ends, grip points and hand orientations (gun space).
export function carryFor(key, w) {
  const kind = CARRY_KIND[key] || 'long';
  const v3 = (a) => (a ? new THREE.Vector3(a[0], a[1], a[2]) : null);
  const lPose = kind === 'revolver' ? HAND_POSE.lRevolver : w.grip && w.grip.l === 'vgrip' && kind !== 'bazooka' ? HAND_POSE.lVgrip : HAND_POSE.l;
  const out = {
    kind, cfg: CARRY[kind], butt: null,
    hands: { r: v3(w.hands.r), l: kind === 'knife' ? null : v3(w.hands.l) },
    pose: { r: kind === 'knife' ? HAND_POSE.rKnife : HAND_POSE.r, l: lPose },
  };
  for (const s of SIDES_RL) {
    const p = out.pose[s];
    out.pose[s] = { f: v3(p.f).normalize(), n: v3(p.n).normalize() };
  }
  if (out.cfg.butt) out.butt = stockEnd(w.group);
  out.mag = magPoint(w, out.hands.r);
  return out;
}

// Where the support hand goes to change the magazine (gun space): the magazine part's centre when the model
// has one, else a point ahead of and below the trigger grip.
function magPoint(w, grip) {
  const m = w.parts && w.parts.mag, D = HANDLING.magDrop;
  if (m && m.isObject3D) {
    w.group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(m);
    if (!box.isEmpty()) {
      const c = box.getCenter(new THREE.Vector3());
      c.y = box.min.y + (box.max.y - box.min.y) * 0.35;
      return w.group.worldToLocal(c);
    }
  }
  return new THREE.Vector3(grip.x + D[0], grip.y + D[1], grip.z + D[2]);
}

// Rearmost point of the weapon (gun space): max z, mean height of the vertices near it.
function stockEnd(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  let maxZ = -Infinity;
  const pts = [];
  group.traverse((o) => {
    if (!o.isMesh) return;
    const pos = o.geometry.attributes.position, m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    for (let i = 0; i < pos.count; i++) {
      const p = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m);
      pts.push(p);
      if (p.z > maxZ) maxZ = p.z;
    }
  });
  let y = 0, n = 0;
  for (const p of pts) if (p.z > maxZ - 0.04) { y += p.y; n++; }
  return new THREE.Vector3(0, n ? y / n : 0, maxZ);
}

// Spine / neck carry the shoulders onto the aim (with the carry's twist); the head looks along the aim.
// m (optional): { leanP, leanR (body lean, rad), twist (extra spine twist), breath (chest pitch), low (0..1
// lowered carry: the shoulders square up and the cheek leaves the stock) }.
const NO_MOD = { leanP: 0, leanR: 0, twist: 0, breath: 0, low: 0 };
export function aimUpperBody(rig, carry, pitch, extraPitch, m = NO_MOD) {
  const cfg = carry.cfg, up = 1 - m.low;
  worldQ(rig.root, _rq);
  EU[0] = pitch * SOLDIER.chestPitch * (1 - 0.5 * m.low) + extraPitch + m.leanP + m.breath - (m.hunch ?? SOLDIER.hunch) * up;
  EU[1] = cfg.twist * (1 - 0.7 * m.low) + m.twist;
  EU[2] = m.leanR;
  eulerOrder(0); eulerQuat(_q2);
  _q.copy(_rq).multiply(_q2).multiply(rig.bindQ.get(rig.neck));
  rig.chainTo(rig.chest, _q, SOLDIER.animKeep);
  EU[0] = pitch - cfg.headDip * up + m.leanP * 0.3;
  EU[0] -= m.lookDown || 0;
  EU[0] += m.headPitch || 0;
  EU[1] = (m.gestureTwist ?? m.twist) * 0.3 + (m.headYaw || 0);
  EU[2] = -cfg.headTilt * up;
  eulerOrder(0); eulerQuat(_q2);
  _q.copy(_rq).multiply(_q2).multiply(rig.bindQ.get(rig.head));
  rig.chainTo([rig.head], _q, 0);
}

// Weapon on the exact aim line (root space), anchored to the base of the neck. h (optional): the handling
// layer (soldier_handling.js: low, pos, rot); jp / jy: extra pitch / yaw of the weapon (sway, hit jolt).
export function placeGun(rig, w, pitch, h = null, jp = 0, jy = 0, travel = null) {
  const c = w.carry, cfg = c.cfg, g = w.group, low = h && cfg.low ? h.low : 0;
  rig.root.worldToLocal(worldP(rig.neck, _N));
  EU[0] = pitch * (1 - low * (1 - (cfg.low ? cfg.low.keep : 1))) + jp; EU[1] = jy; EU[2] = 0;
  eulerOrder(1); eulerQuat(_gq);
  if (low > 0) {
    EU[0] = cfg.low.rot[0] * low; EU[1] = cfg.low.rot[1] * low; EU[2] = cfg.low.rot[2] * low;
    eulerOrder(1); eulerQuat(_q); _gq.multiply(_q);
  }
  if (h) {
    EU[0] = h.rot[0]; EU[1] = h.rot[1]; EU[2] = h.rot[2];
    eulerOrder(1); eulerQuat(_q); _gq.multiply(_q);
  }
  if (c.butt) {
    _v.fromArray(cfg.butt);
    if (low > 0) { _v.x += cfg.low.pos[0] * low; _v.y += cfg.low.pos[1] * low; _v.z += cfg.low.pos[2] * low; }
    if (h) { _v.x += h.pos[0]; _v.y += h.pos[1]; _v.z += h.pos[2]; }
    EU[0] = pitch; _v.applyQuaternion(axisQuat(_q, X));
    _G.copy(c.butt).applyQuaternion(_gq);
    g.position.copy(_N).add(_v).sub(_G);
    g.quaternion.copy(_gq);
  } else {
    _v.fromArray(cfg.grip);
    if (low > 0) { _v.x += cfg.low.pos[0] * low; _v.y += cfg.low.pos[1] * low; _v.z += cfg.low.pos[2] * low; }
    if (h) { _v.x += h.pos[0]; _v.y += h.pos[1]; _v.z += h.pos[2]; }
    EU[0] = pitch; g.position.copy(_N).add(_v.applyQuaternion(axisQuat(_q, X)));
    g.quaternion.copy(_gq);
    if (cfg.rot) {
      EU[0] = cfg.rot[0]; EU[1] = cfg.rot[1]; EU[2] = cfg.rot[2];
      eulerOrder(0); g.quaternion.multiply(eulerQuat(_q));
    }
  }
  if (travel) {
    const sling = SOLDIER.sling;
    rig.root.worldToLocal(worldP(rig.chest[0], _v));
    g.position.lerp(_v.add(_a.fromArray(sling.offset)), travel.plant);
    EU[0] = sling.rotation[0]; EU[1] = sling.rotation[1]; EU[2] = sling.rotation[2];
    eulerOrder(1); eulerQuat(_q);
    SLERP_T[0] = travel.plant;
    quatSlerp(g.quaternion, g.quaternion, _q);
  }
  g.updateMatrixWorld(true);
}

// Both hands onto the weapon's grip points: shoulder shrug, slide back if out of reach, two-bone IK,
// hand orientation and finger curl. h (optional): the handling layer; its support-hand weights take the left
// hand to the magazine (wMag) and to a point on the body (wBody: pouch, throw).
export function gripGun(rig, w, h0 = null, travel = null) {
  const c = w.carry, g = w.group, k = rig.scale();
  worldQ(g, _gq);
  worldQ(rig.root, _rq);
  for (let si = 0; si < 2; si++) {
    const s = SIDES_RL[si], side = rig.side[s], h = c.hands[s];
    const free = s === 'l' && h0 && h0.wBody > 0.01;
    if (!h && !free && !travel) { rig.setFingers(side, 'relaxed'); continue; }
    const pose = c.pose[s];
    _F.copy(pose.f).applyQuaternion(_gq);
    _Nn.copy(pose.n).applyQuaternion(_gq);
    if (h) {
      _T.copy(h);
      if (s === 'l' && h0 && h0.wMag > 0.001) _T.lerp(c.mag, h0.wMag);
      g.localToWorld(_T);
      _T.addScaledVector(_F, -0.075 * k).addScaledVector(_Nn, -0.028 * k);
      if (s === 'l' && c.butt && !(h0 && h0.wMag > 0.001)) _T.addScaledVector(_ax.set(0, 0, 1).applyQuaternion(_gq), SOLDIER.supportBack * k);
    } else worldP(side.hand, _T);
    if (free) _T.lerp(rig.root.localToWorld(_b.fromArray(h0.body)), h0.wBody);
    if (travel) plantHand(rig, side, travel, _T);
    shrug(side, _T, s === 'l' ? 0.35 : 0.2);
    worldP(side.upper, _S);
    _ax.set(0, 0, 1).applyQuaternion(_gq);
    if (!travel) {
      SL[0] = (side.arm.l1 + side.arm.l2) * k * SOLDIER.reachSlack; SL[1] = 0.2 * k;
      slideToReachScratch(_T, _ax, _S, _T);
    }
    _pole.x = s === 'r' ? 0.5 : -0.35; _pole.y = -1; _pole.z = 0.15;
    _pole.applyQuaternion(_rq);
    rig.limb(side.arm, _T, _pole);
    if (free) {
      // The loose hand turns palm-in as it reaches the belt or passes the head.
      // Leave the trigger hand and the returning support grip on the weapon.
      _F.lerp(_ax.set(0, h0.cant > .5 ? -1 : .2, -1).applyQuaternion(_rq).normalize(), h0.wBody).normalize();
      _Nn.lerp(_ax.set(1,0,0).applyQuaternion(_rq), h0.wBody).normalize();
    }
    if (travel) {
      _F.lerp(_ax.set(0, 0, -1).applyQuaternion(_rq), travel.plant).normalize();
      _Nn.lerp(_ax.set(0, -1, 0), travel.plant).normalize();
    }
    rig.orientHand(side, _F, _Nn);
    rig.setFingers(side, travel || (free && h0.wBody > .6) ? 'relaxed' : s === 'r' && c.kind !== 'knife' ? 'trigger' : 'grip');
  }
}

// Turn the clavicle part of the way toward the hand target so the shoulder follows a forward reach.
function shrug(side, T, share) {
  worldP(side.clav, _a);
  worldP(side.upper, _b).sub(_a);
  _v.subVectors(T, _a);
  const ang = _b.angleTo(_v);
  _ax.crossVectors(_b, _v);
  if (_ax.lengthSq() < 1e-10) return;
  _ax.normalize();
  EU[0] = ang * share; if (EU[0] > 0.4) EU[0] = 0.4;
  axisQuat(_q, _ax);
  rotateWorld(side.clav, _q);
}

// Slide (k 0..1): hips drop low and lean back, the lead (left) leg reaches forward along the floor and the
// right leg folds under; blended from the animated legs. legYaw: hip yaw from the locomotion layer.
export function slideLegs(rig, legYaw, k) {
  if (k < 0.01) return;
  const root = rig.root, s = rig.scale(), S = SOLDIER.slide;
  worldQ(root, _rq);
  for (const sd of SIDES) worldP(rig.side[sd].foot, _ankle[sd]);
  const rb = rig.rootBone;
  rb.position.y -= S.drop * k;
  _ax.copy(X).applyQuaternion(_rq);
  EU[0] = S.lean * k; rotateWorld(rb, axisQuat(_q, _ax));
  _F.x = -Math.sin(legYaw); _F.y = 0; _F.z = -Math.cos(legYaw);
  _F.applyQuaternion(_rq); // leg forward (world)
  root.getWorldPosition(_G);
  for (const sd of SIDES) {
    const side = rig.side[sd], lead = sd === 'l';
    _T.copy(_G).addScaledVector(_F, (lead ? S.lead : S.tuck) * s).addScaledVector(_ax, side.sign * -S.width * s);
    _T.y += S.ankle * s;
    _T.lerp(_ankle[sd], 1 - k);
    _pole.copy(lead ? Y : _F).addScaledVector(lead ? _F : Y, lead ? 0.6 : 0.5);
    rig.limb(side.leg, _T, _pole);
  }
}
