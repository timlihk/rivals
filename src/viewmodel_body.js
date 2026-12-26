// The player's arms: the soldier's skeleton solves the shoulders and elbows (two-bone IK, no mesh drawn), the arm
// meshes of viewmodel_hand.js follow it from the wrist up and take the grip fits.
import * as THREE from 'three';
import { withSoldierAsset } from './soldier_asset.js';
import { MODEL_YAW } from './soldier_config.js';
import { Rig, rotateWorld, worldP, worldQ } from './soldier_rig.js';
import { axisQuat, EU, eulerOrder, eulerQuat, twistAngle } from './soldier_math.js';
import { TS } from './viewmodel_arms.js';
import { Glove } from './viewmodel_hand.js';
import { setOilskin } from './viewmodel_glove.js';
import { FP_BODY, FP_ELBOW, FP_FRAME, FP_HAND, FP_WRIST, FP_WRIST_STYLE } from './viewmodel_config.js';
import { ARM_RIG } from './viewmodel_arm_mesh.js';
import { underView, wristElbow } from './viewmodel_wrist.js';
import { fragFit, fragReach } from './viewmodel_frag.js';

const SIDES = ['r', 'l'];
const _G = new THREE.Vector3(), _T = new THREE.Vector3(), _E = new THREE.Vector3(), _S = new THREE.Vector3();
const _F = new THREE.Vector3(), _N = new THREE.Vector3(), _ax = new THREE.Vector3(), _v = new THREE.Vector3();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _A = new THREE.Vector3();
const _mi = new THREE.Matrix4(), _eu = new THREE.Euler(), ZERO3 = [0, 0, 0];
const _gq = new THREE.Quaternion(), _hq = new THREE.Quaternion(), _q = new THREE.Quaternion();
const FWD = new THREE.Vector3(0, 0, -1), DOWN = new THREE.Vector3(0, -1, 0);
const cfgCache = {};

// Per-weapon body config (base values overridden by FP_BODY.weapons[id]).
function cfgFor(id) {
  if (!cfgCache[id]) {
    const o = { ...FP_BODY.base, ...(FP_BODY.weapons[id] || {}) };
    if (!FP_BODY.weapons[id] || !FP_BODY.weapons[id].ads) o.ads = o.ads || FP_BODY.base.ads;
    const e = FP_ELBOW.weapons[id] || {};
    o.elbow = { r: e.r || FP_ELBOW.base.r, l: e.l || FP_ELBOW.base.l, adsR: e.adsR || e.r || FP_ELBOW.base.adsR, adsL: e.adsL || e.l || FP_ELBOW.base.adsL };
    cfgCache[id] = o;
  }
  return cfgCache[id];
}

export class FpBody {
  constructor(parent) {
    this.root = new THREE.Group();
    this.root.name = 'fp-body';
    this.root.userData.fpBody = this; // for the screenshot harness
    this.tune = { elbow: FP_ELBOW, wrist: FP_WRIST }; // ... which tries elbow rests and wrist ranges in place
    parent.add(this.root);
    this.parent = parent;
    this.gloves = {};
    this.cook = 0; // share of the grenade-holding pose (viewmodel_frag.js)
    this.life = null; // the fingers' own movement (viewmodel_fingers.js), set by viewmodel.js
    this.ready = false;
    this.hidden = { r: false, l: false };
    this.moveWeight = null;
    this._lastM = null;
    this._lastId = '';
    this._lastAds = 0;
    this._lastHide = true;
    this._lastPier = false;
    this._lastPress = 0;
    this._lastRelease = 0;
    this._lastBodyFx = null;
    withSoldierAsset(({ scene }) => this._init(scene));
  }

  _init(scene) {
    const holder = new THREE.Group();
    holder.rotation.y = MODEL_YAW;
    holder.add(scene);
    this.root.add(holder);
    const drop = [];
    scene.traverse((o) => { if (o.isSkinnedMesh) drop.push(o); });
    for (const o of drop) o.parent.remove(o); // only the skeleton is used
    this.root.scale.setScalar(FP_BODY.scale);
    this.rig = new Rig(scene, this.root, { hits: false });
    const tier = globalThis.__game?.qualityLevel;
    this.neck0 = this.rig.bindP.get(this.rig.neck).clone();
    for (const s of SIDES) {
      const side = this.rig.side[s];
      side.foreAxis = side.hand.position.clone().normalize(); // forearm long axis (bone local)
      side.clav0 = side.clav.position.clone();
      const glove = new Glove(TS[s], tier === 'low' ? 'lite' : tier === 'tablet' ? 'tablet' : 'hd');
      this.parent.add(glove.group);
      this.gloves[s] = glove;
    }
    this.ready = true;
  }

  setMoveWeight(w) {
    this.moveWeight = w || null;
  }

  // m: current view model (after poseHolder / animateParts), id: weapon id, ads: 0..1, hide: scope overlay up
  update(m, id, ads, hide, pier = false, press = 0, release = 0, bodyFx = null) {
    this._lastM = m; this._lastId = id; this._lastAds = ads; this._lastHide = hide;
    this._lastPier = pier; this._lastPress = press; this._lastRelease = release; this._lastBodyFx = bodyFx;
    if (!this.ready) return;
    setOilskin(pier);
    this.root.visible = !hide;
    for (const s of SIDES) this.gloves[s].group.visible = !hide && !!m.arms[s];
    if (hide) return;
    const rig = this.rig, cfg = cfgFor(id);
    rig.restoreBind();
    this._placeRoot(m, cfg, ads, bodyFx, this.moveWeight);
    m.group.updateWorldMatrix(true, true);
    worldQ(m.group, _gq);
    const elbowY = bodyFx ? bodyFx.elbowY || 0 : 0;
    const elbowIn = this.moveWeight ? this.moveWeight.elbowIn || 0 : 0;
    for (const s of SIDES) {
      const a = m.arms[s];
      this._show(s, !!a);
      if (a) this._reach(s, a, m, press, release, elbowY, elbowIn, cfg, ads);
    }
  }

  // Re-seat arms and sleeves after draw-stage view-model holder transforms (zero allocation).
  repose() {
    if (!this.ready || !this._lastM || this._lastHide) return;
    const m = this._lastM, rig = this.rig, cfg = cfgFor(this._lastId);
    const bodyFx = this._lastBodyFx;
    rig.restoreBind();
    this._placeRoot(m, cfg, this._lastAds, bodyFx, this.moveWeight);
    m.group.updateWorldMatrix(true, true);
    worldQ(m.group, _gq);
    const elbowY = bodyFx ? bodyFx.elbowY || 0 : 0;
    const elbowIn = this.moveWeight ? this.moveWeight.elbowIn || 0 : 0;
    for (const s of SIDES) {
      const a = m.arms[s];
      this._show(s, !!a);
      if (a) this._reach(s, a, m, this._lastPress, this._lastRelease, elbowY, elbowIn, cfg, this._lastAds);
    }
  }

  _placeRoot(m, cfg, ads, bodyFx = null, moveWeight = null) {
    const k = cfg.scale ?? FP_BODY.scale;
    const n = cfg.neck, d = cfg.ads;
    const sc = this.root.scale;
    sc.x = k; sc.y = k; sc.z = k;
    const hp = m.holder.position, hip = m.hip;
    _A.x = n[0] + (d[0] - n[0]) * ads; _A.y = n[1] + (d[1] - n[1]) * ads; _A.z = n[2] + (d[2] - n[2]) * ads;
    _A.x += (hp.x - (hip[0] * (1 - ads))) * cfg.follow;
    _A.y += (hp.y - (hip[1] * (1 - ads) - m.sightY * ads)) * cfg.follow;
    _A.z += (hp.z - (hip[2] * (1 - ads) + m.adsZ * ads)) * cfg.follow;
    if (bodyFx) {
      _A.x += bodyFx.x || 0;
      _A.y += bodyFx.y || 0;
      _A.z += bodyFx.z || 0;
    }
    const mw = moveWeight || this.moveWeight;
    if (mw) {
      _A.x += mw.x || 0;
      _A.y += mw.y || 0;
      _A.z += mw.z || 0;
    }
    EU[0] = cfg.pitch * (1 - ads * 0.5) + (mw ? mw.pitch || 0 : 0);
    EU[1] = cfg.twist * (1 - ads * 0.3) + (mw ? mw.twist || 0 : 0);
    EU[2] = 0;
    eulerOrder(1); eulerQuat(this.root.quaternion);
    _v.copy(this.neck0).multiplyScalar(k).applyQuaternion(this.root.quaternion);
    this.root.position.copy(_A).sub(_v);
    this.root.updateMatrixWorld(true);
  }

  _show(s, on) {
    if (this.hidden[s] === !on) return;
    this.hidden[s] = !on;
    this.rig.side[s].upper.scale.setScalar(on ? 1 : 1e-4);
  }

  // One arm onto its grip: wrist target from the fitted hand pose, clavicle shrug, IK (the shoulder gives
  // way if the grip is out of reach), wrist twist shared with the forearm, then the arm mesh on the wrist.
  _reach(s, a, m, press, release, elbowY = 0, elbowIn = 0, cfg = cfgFor(''), ads = 0) {
    const rig = this.rig, side = rig.side[s], hs = FP_HAND.scale;
    const hand = a.arm.userData.hand, fit = a.arm.userData.fit;
    if (!fit) return;
    _G.copy(a.arm.position).applyMatrix4(m.group.matrixWorld);
    _hq.copy(_gq).multiply(hand.quaternion);
    _F.copy(FWD).applyQuaternion(_hq); // wrist -> knuckles
    _N.copy(DOWN).applyQuaternion(_hq); // palm normal, toward the gripped part
    _T.copy(_G).addScaledVector(_F, -fit.back * hs).addScaledVector(_N, -fit.seat * hs);
    // the throwing hand leaves the weapon for the grenade it holds, and goes forward with the throw
    const frag = s === 'l' && (this.cook > 0 || release > 0);
    if (frag) fragReach(this.parent.matrixWorld, _T, _F, _N, this.cook, release);
    _E.copy(a.arm.userData.elbow).applyMatrix4(m.group.matrixWorld);
    _E.y += elbowY;
    if (elbowIn) _E.x += (s === 'r' ? -elbowIn : elbowIn);
    side.clav.position.copy(side.clav0);
    shrug(side, _T, s === 'l' ? FP_BODY.shrugL : FP_BODY.shrugR);
    worldP(side.upper, _S);
    _E.sub(_S);
    rig.limb(side.arm, _T, _E);
    // out of reach: carry the whole arm the rest of the way from the collarbone
    worldP(side.hand, _v);
    _a.subVectors(_T, _v);
    if (_a.lengthSq() > 1e-8) {
      worldQ(side.clav.parent, _q);
      side.clav.position.add(_a.applyQuaternion(_q.invert()).divideScalar(this.root.scale.x));
      side.clav.updateMatrixWorld(true);
    }
    rig.orientHand(side, _F, _N);
    const tw = twistAngle(side.hand.quaternion, side.foreAxis);
    EU[0] = tw * FP_BODY.twistShare;
    side.fore.quaternion.multiply(axisQuat(_q, side.foreAxis));
    side.fore.updateMatrixWorld(true);
    rig.orientHand(side, _F, _N);
    const gl = this.gloves[s];
    // the elbow the mesh uses: where this weapon rests it (camera space), as far as the wrist's range lets it go
    const e0 = s === 'r' ? cfg.elbow.r : cfg.elbow.l, e1 = s === 'r' ? cfg.elbow.adsR : cfg.elbow.adsL;
    _E.x = e0[0] + (e1[0] - e0[0]) * ads + (elbowIn ? (s === 'r' ? -elbowIn : elbowIn) : 0);
    _E.y = e0[1] + (e1[1] - e0[1]) * ads + elbowY; _E.z = e0[2] + (e1[2] - e0[2]) * ads;
    // ... and it goes with the wrist when the hand leaves its hip place (reloads, the throw, a raised hand)
    _mi.copy(this.parent.matrixWorld).invert();
    if (m.hip && a.rest) {
      const k = FP_ELBOW.follow * (1 - ads), r = m.hipRot || ZERO3;
      // where the wrist rests at the hip (camera space): the hold on the weapon, carried as the weapon is
      _b.copy(FWD).applyQuaternion(a.rest.q); _v.copy(DOWN).applyQuaternion(a.rest.q);
      _b.multiplyScalar(-fit.back * hs).addScaledVector(_v, -fit.seat * hs).add(a.rest.pos).applyMatrix4(m.group.matrix);
      _b.applyQuaternion(_q.setFromEuler(_eu.set(r[0], r[1], r[2], 'YXZ')));
      _a.copy(_T).applyMatrix4(_mi);
      _E.x += (_a.x - _b.x - m.hip[0]) * k; _E.y += (_a.y - _b.y - m.hip[1]) * k; _E.z += (_a.z - _b.z - m.hip[2]) * k;
    }
    underView(_E, FP_FRAME.tan, FP_FRAME.elbow); // an elbow wants to be under the picture, the forearm coming up into it
    _E.applyMatrix4(this.parent.matrixWorld);
    _b.copy(_N).negate().addScaledVector(_F, _N.dot(_F)).normalize(); // out of the back of the hand
    _a.crossVectors(_F, _b).multiplyScalar(gl.ts);                    // toward the thumb
    const L = ARM_RIG.fore * hs;
    _v.copy(_E);
    wristElbow(_T, _F, _b, _a, _E, L, FP_WRIST_STYLE[a.style] || FP_WRIST, _E);
    // the wrist gives a little past its easy range when the arm is pulled further (a reload turns the weapon in the
    // hand), and the elbow never rides up beside the eye
    _v.sub(_T).setLength(L).add(_T);
    _E.lerp(_v, FP_WRIST.give).sub(_T).setLength(L).add(_T);
    _v.copy(_E).applyMatrix4(_mi);
    if (_v.y > FP_ELBOW.top) {
      _a.copy(_T).applyMatrix4(_mi);
      _v.y = FP_ELBOW.top; _v.sub(_a);
      if (_v.lengthSq() > 1e-8) _E.copy(_v.setLength(L).add(_a)).applyMatrix4(this.parent.matrixWorld);
    }
    // the shoulder is never in the picture: one carried forward to a hand out of reach is kept under the lower edge
    underView(worldP(side.upper, _S).applyMatrix4(_mi), FP_FRAME.tan, FP_FRAME.shoulder).applyMatrix4(this.parent.matrixWorld);
    gl.place(this.parent, _T, _F, _N, hs, _E, _S);
    gl.pose(frag ? fragFit(fit, this.cook, gl.ts) : fit, s === 'r' && (a.style === 'pistol' || a.style === 'handgun') ? press : 0, s === 'l' ? release : 0,
      frag || !this.life ? null : this.life[s]);
  }
}

// Turn the clavicle part of the way toward the hand target so the shoulder follows the reach.
function shrug(side, T, share) {
  worldP(side.clav, _a);
  worldP(side.upper, _b).sub(_a);
  _v.subVectors(T, _a);
  const ang = _b.angleTo(_v);
  _ax.crossVectors(_b, _v);
  if (_ax.lengthSq() < 1e-10) return;
  _ax.normalize();
  EU[0] = ang * share; if (EU[0] > 0.45) EU[0] = 0.45;
  axisQuat(_q, _ax);
  rotateWorld(side.clav, _q);
}
