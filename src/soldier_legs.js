// The soldier's legs, solved after the animation mixer every frame:
//  - stride warping: the clip's feet swing along the hips' forward axis; here that swing is turned onto the
//    real direction of travel (strafing and backpedalling step sideways / backwards instead of sliding a
//    forward run across the ground), and scaled down when the body is not actually covering ground
//    (turning on the spot, stopping) so the feet step in place;
//  - foot planting: a foot that the clip has on the ground is held at a fixed world position until the clip
//    lifts it again, so planted feet do not slide; the correction blends out during the swing;
//  - the pelvis offsets of crouch, lean, landing and hit stumbles (the knees bend to keep the feet down), and
//    the airborne leg pose;
//  - a 'footstep' event when a foot comes down (soldier_events.js).
import * as THREE from 'three';
import { stairFoot, station, treadHeight } from './stair_motion.js';
import { LEGS, SOLDIER, TRAVERSE } from './soldier_config.js';
import { axisQuat, crouchStance, EU, footTargetScratch, FT, plantStepScratch, PL, wrapAngle, quatSlerp, SLERP_T } from './soldier_math.js';
import { rotateWorld, setWorldQ, worldP, worldQ } from './soldier_rig.js';
import { emitSoldier } from './soldier_events.js';
import { catchLift, settleStep, standWeight } from './soldier_weight.js';
import { ledgeFoot } from './soldier_traverse.js';

const SIDES = ['l', 'r'];
const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
const _rq = new THREE.Quaternion(), _ri = new THREE.Quaternion(), _q = new THREE.Quaternion(), _yq = new THREE.Quaternion(), _yw = new THREE.Quaternion(), _fq = new THREE.Quaternion();
const _p = new THREE.Vector3(), _t = new THREE.Vector3(), _pole = new THREE.Vector3(), _ax = new THREE.Vector3(), _fw = new THREE.Vector3();
const _out = { x: 0, y: 0, z: 0 };

export class Legs {
  constructor(rig) {
    this.rig = rig;
    const foot = () => ({ lock: false, L: new THREE.Vector3(), off: new THREE.Vector3(), q: new THREE.Quaternion(), T: new THREE.Vector3(), lift: 0,
      yaw: 0, yawOffset: 0, pivot: false, sampled: false, last: new THREE.Vector3(), velocity: new THREE.Vector3() });
    this.f = { l: foot(), r: foot() };
    this.restY = rig.bindP.get(rig.side.l.foot).y; // ankle height when standing (root space)
    this.toeY = rig.bindP.get(rig.side.l.toe).y;
    this.stand = 1; // weight of the standing combat stance (0 while moving)
    // set every frame by soldier.js: { hip, stride, scale, back, crouch, air, vy, drop, shiftX, shiftZ, pitch,
    // roll, speed, ground, kneeL, kneeR }
    this.in = { hip: 0, stride: 0, scale: 1, back: 0, crouch: 0, air: 0, vy: 0, drop: 0, shiftX: 0, shiftZ: 0, pitch: 0, roll: 0, fold: 0, speed: 0, ground: true, buckleL: 0, buckleR: 0 };
  }

  reset() { this.stand = 1; for (const s of SIDES) { this.f[s].lock = false; this.f[s].off.set(0, 0, 0); this.f[s].sampled = false; this.f[s].yawOffset = 0; this.f[s].pivot = false; } }

  solve(dt) {
    const rig = this.rig, I = this.in, root = rig.root, k = rig.scale(), rb = rig.rootBone, L = LEGS;
    // 1. the clip's feet in the soldier's frame (before the hips turn)
    for (let si = 0; si < 2; si++) {
      const s = SIDES[si], side = rig.side[s], f = this.f[s];
      root.worldToLocal(worldP(side.foot, f.T));
      worldQ(side.foot, f.q);
      root.worldToLocal(worldP(side.toe, _p));
      f.lift = Math.min(f.T.y - this.restY, _p.y - this.toeY); // how far the lower of heel / toe is off the ground
    }
    // 2. hips: turn toward the travel, then crouch / lean / landing / stumble offsets
    worldQ(root, _rq);
    _ri.copy(_rq).invert();
    EU[0] = I.hip; axisQuat(_yq, Y);
    _yw.copy(_rq).multiply(_yq).multiply(_ri); // the hips' yaw as a world rotation
    rotateWorld(rb, _yw);
    // standing: weight sunk into a staggered stance (support-side foot ahead, knees soft, hips back) instead of
    // heels together at attention; it gives way to the gait as he moves off, and to the crouch's own stance
    this.stand = standWeight(this.stand, I.speed, I.ground && !I.travel && !I.stair, dt);
    const stand = this.stand * (1 - I.air) * (1 - I.crouch);
    // crouched and moving: a little higher, so it is a duck walk and not a shuffle on one knee
    const drop = L.stand.drop * stand + SOLDIER.crouchDrop * I.crouch * (1 - L.crouchWalk * Math.min(1, I.speed / L.crouchWalkAt)) + I.drop;
    rb.position.y -= drop;
    rb.position.z -= 0.07 * I.crouch + L.stand.back * stand;
    rb.position.x -= I.shiftX; rb.position.z -= I.shiftZ; // the asset faces +z: its axes are the soldier's, mirrored
    _ax.copy(X).applyQuaternion(_rq);
    _fw.copy(Z).applyQuaternion(_rq);
    // I.fold: the trunk folded forward from the hips in a vault or a mantle, before the feet are placed, so the
    // legs hang or tuck under it instead of swinging up behind him
    const pitch = -0.32 * I.crouch - L.stand.lean * stand + I.pitch * L.pelvisLean - (I.fold || 0);
    if (pitch !== 0) { EU[0] = pitch; rotateWorld(rb, axisQuat(_q, _ax)); }
    if (I.roll !== 0) { EU[0] = I.roll * L.pelvisLean; rotateWorld(rb, axisQuat(_q, _fw)); }
    // 3. feet: warped, planted, then IK
    _pole.x = -Math.sin(I.hip); _pole.y = 0; _pole.z = -Math.cos(I.hip);
    _pole.applyQuaternion(_rq);
    const air = I.air, up = Math.max(-1, Math.min(1, I.vy / L.airVy));
    for (let si = 0; si < 2; si++) {
      const s = SIDES[si], side = rig.side[s], f = this.f[s], lead = s === 'l';
      FT[0] = f.T.x; FT[1] = f.T.y; FT[2] = f.T.z; FT[3] = this.restY;
      FT[4] = I.hip; FT[5] = I.stride; FT[6] = I.scale; FT[7] = 1 - I.back * (1 - L.backLift);
      footTargetScratch(_out);
      _t.x = _out.x; _t.y = _out.y; _t.z = _out.z;
      // In a sidestep the trailing foot gathers beside the loaded foot. Keep
      // both boots on their respective sides in the hip frame as the swing crosses.
      if (I.speed > L.stepSpeed && !I.stair) {
        const ch = Math.cos(I.hip), sh = Math.sin(I.hip);
        const sign = Math.sign(rig.bindP.get(side.foot).x);
        const lateral = (_t.x*ch-_t.z*sh)*sign;
        const widen = Math.max(0,L.bootGap-lateral)*sign;
        _t.x += ch*widen; _t.z -= sh*widen;
      }
      if (stand > 0.01) {
        crouchStance(_t, Math.sign(rig.bindP.get(side.foot).x), lead, I.hip, stand, L.stand);
        // the man's own stance: a little wider or narrower than the next man's
        const own = Math.sign(rig.bindP.get(side.foot).x) * (I.width || 0) * stand;
        _t.x += own * Math.cos(I.hip); _t.z -= own * Math.sin(I.hip);
      }
      if (I.crouch > 0.01 && !I.travel) crouchStance(_t, Math.sign(rig.bindP.get(side.foot).x), lead, I.hip, I.crouch * (1 - air), L.crouchStance);
      if (air > 0.01) {
        // airborne: the stride gives way to a jump pose: lead knee up and forward, the other leg trailing;
        // falling, both reach down for the ground
        const a = lead ? L.airUp.lead : L.airUp.trail, d = lead ? L.airDown.lead : L.airDown.trail, u = up * 0.5 + 0.5;
        const fa = d[0] + (a[0] - d[0]) * u, hy = d[1] + (a[1] - d[1]) * u;
        const w = side.sign * L.airWidth, ch = Math.cos(I.hip), sh = Math.sin(I.hip);
        _p.x = w * ch - Math.sin(I.stride) * fa; _p.y = this.restY + hy; _p.z = -w * sh - Math.cos(I.stride) * fa;
        _t.lerp(_p, air);
      }
      if (I.travel) {
        const t = I.travel, swing = TRAVERSE.legSweep * t.swing;
        if (t.kind === 'mantle') {
          // hanging from his arms beside the ledge, then the lead boot onto it and the hips over that boot
          const M = TRAVERSE.mantle;
          _p.x = -side.sign * L.airWidth; _p.y = this.restY - M.hangFoot; _p.z = M.hangBack - (t.shift || 0);
          _t.lerp(_p, lead ? t.hang : t.trail);
          if (lead && t.knee > 0) {
            if (!ledgeFoot(root, t.grip, -side.sign * L.airWidth * k, this.restY * k, _p)) { _p.x = -side.sign * L.airWidth; _p.y = this.restY + TRAVERSE.kneeLift; _p.z = -TRAVERSE.kneeForward; }
            _t.y += (_p.y - _t.y) * t.knee; _t.x += (_p.x - _t.x) * t.over; _t.z += (_p.z - _t.z) * t.over;
          }
        } else {
          _p.x = -side.sign * L.airWidth; _p.y = this.restY + TRAVERSE.ankleLift;
          _p.z = -(lead ? TRAVERSE.leadStep + swing : TRAVERSE.trailStep - swing);
          _t.lerp(_p, t.tuck * (1 - t.reach));
          _t.y -= TRAVERSE.vault.legReach * t.reach; // long legs under him as he leaves the ground and comes down
        }
      }
      root.localToWorld(_t);
      let contact = I.ground && air < L.landAir && f.lift < L.contact;
      if (I.stair) contact = stairFoot(I.stair, root.position, _t, si, I.vx, I.vz, this.restY*k, contact);
      const was = f.lock;
      // stopped: the boots step into the stance one after the other instead of staying where the run left them
      // (not while the shoulders are still turning: the turn has its own steps)
      if (was && contact && dt > 0 && !I.pivot && settleStep(stand, Math.hypot(f.L.x - _t.x, f.L.z - _t.z) / k, this.f[lead ? 'r' : 'l'].lock)) {
        f.lock = false;
        f.off.set(f.L.x - _t.x, 0, f.L.z - _t.z);
      }
      PL[0] = L.maxStretch * k; PL[1] = dt; PL[2] = L.release;
      plantStepScratch(f, _t, contact);
      // a foot catching up with the body (moving off, a planted foot left behind) steps over, it does not skate
      if (!f.lock && I.ground && air < L.landAir) _t.y += catchLift(f.off.x / k, f.off.z / k) * k;
      if (I.stair && f.lock) {
        _t.y = treadHeight(I.stair, station(I.stair, _t.x, _t.z)) + this.restY*k;
        f.L.y = _t.y;
      }
      if (f.lock && !was && I.speed > L.stepSpeed) { _p.copy(f.L); _p.y -= this.restY * k; emitSoldier('footstep', root, _p, s, I.speed); }
      const b = s === 'l' ? I.buckleL : I.buckleR;
      // crouched, the knees open over the wider feet (side.sign points the pole inward)
      _p.copy(_pole).addScaledVector(_ax, side.sign * (0.15 - L.crouchStance.knee * I.crouch) - b * side.sign * 0.5);
      rig.limb(side.leg, _t, _p);
      // backpedalling: the clip's toe-off / heel-strike pitch is the wrong way round, so the foot flattens
      _q.copy(_yw).multiply(f.q);
      if (I.stair) rig.bindW(side.foot, _q).premultiply(_yw);
      else if (I.back > 0.01) {
        rig.bindW(side.foot, _fq).premultiply(_yw);
        SLERP_T[0] = I.back * L.backFlat;
        quatSlerp(_q, _q, _fq);
      }
      // Keep the planted sole facing its touchdown heading until toe-off.
      // Preserve the clip's heel roll independently of this horizontal turn.
      if (!was) { f.yaw = I.legsYaw; f.pivot = false; }
      if (f.lock && I.pivot) f.pivot = true;
      if (f.lock && f.pivot) f.yawOffset = wrapAngle(f.yaw-I.legsYaw);
      else f.yawOffset *= Math.exp(-L.ankleRelease*dt);
      if (Math.abs(f.yawOffset) > .001) {
        EU[0] = f.yawOffset; _q.premultiply(axisQuat(_fq,Y));
      }
      setWorldQ(side.foot, _q);
      // Inherit swing momentum on death. Reject a warp or the first sample of
      // a new life, so repositioning a rig cannot kick its feet across the map.
      if (f.sampled && dt>0) f.velocity.subVectors(_t,f.last).multiplyScalar(1/dt).clampLength(0,L.swingSpeedCap*k);
      else f.velocity.set(0,0,0);
      f.last.copy(_t); f.sampled = dt>0;
    }
  }
}
