// Hit reactions: every hit starts spring-driven jolts that are added on top of whatever the soldier is doing
// and die away by themselves. They depend on where the round landed and which way it was travelling:
//   torso  the body is shoved along the shot (folds back when hit from the front, pitches forward when hit
//          from behind, leans away from a side hit) and twists about the spine when hit off-centre
//   arm    that shoulder is thrown back (or forward), the torso twists after it
//   head   the head snaps along the shot, the torso follows a little
//   leg    that knee gives way: the hips drop and tip over the hit leg, a short stumble
// plus a stagger of the hips along the shot, a jolt of the weapon, and a flinch whatever was hit: the trunk curls
// forward, the head ducks and the knees give a little, slower to come back than the jolts. Strength scales with the damage.
// The hit volumes are attached to the bones, so they move with what is drawn.
import * as THREE from 'three';
import { HIT_REACT } from './soldier_config.js';
import { springStep } from './soldier_math.js';
import { rotateWorld, worldQ } from './soldier_rig.js';

const _q = new THREE.Quaternion(), _rq = new THREE.Quaternion(), _ri = new THREE.Quaternion(), _e = new THREE.Euler();
const Y = new THREE.Vector3(0, 1, 0), _ax = new THREE.Vector3();
const NAMES = ['p', 'y', 'r', 'hp', 'hy', 'shL', 'shR', 'drop', 'bL', 'bR', 'sx', 'sz', 'f'];
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

// Which part a hit landed on, from its zone and its position in the soldier's frame (x right, y up from the
// feet, metres at model scale; null when unknown).
export function hitPart(zone, x, y) {
  if (zone === 'head') return 'head';
  if (zone !== 'limb' || x === null) return 'torso';
  const H = HIT_REACT;
  if (y < H.legBelow) return x < 0 ? 'legL' : 'legR';
  return x < 0 ? 'armL' : 'armR';
}

export class HitReact {
  constructor() {
    for (const n of NAMES) this[n] = { x: 0, v: 0 };
    this.active = false;
  }

  reset() { for (const n of NAMES) { this[n].x = 0; this[n].v = 0; } this.active = false; }

  // part: see hitPart. dx, dz: unit direction the round travels in the soldier's frame (x right, z back).
  // side: -1 (far left) .. 1 (far right) where it landed across the body. amount: damage.
  kick(part, dx, dz, side, amount, blast) {
    const H = HIT_REACT, s = clamp(amount / H.refDamage, H.min, H.max) * (blast ? H.blast : 1);
    const jit = 0.85 + Math.random() * 0.3;
    this.active = true;
    this.sx.v += dx * H.staggerV * s; this.sz.v += dz * H.staggerV * s;
    this.f.v += H.flinchV * s;
    if (part === 'head') {
      this.hp.v += dz * H.headV * s * jit; this.hy.v -= dx * H.headV * s * jit;
      this.p.v += dz * H.pitchV * 0.35 * s; this.r.v -= dx * H.rollV * 0.35 * s;
      return;
    }
    if (part === 'legL' || part === 'legR') {
      const sg = part === 'legL' ? -1 : 1;
      this[part === 'legL' ? 'bL' : 'bR'].v += H.buckleV * s * jit;
      this.drop.v += H.dropV * s;
      this.r.v -= sg * H.rollV * 0.7 * s; this.p.v -= H.pitchV * 0.3 * s;
      return;
    }
    if (part === 'armL' || part === 'armR') {
      const sg = part === 'armL' ? -1 : 1, back = dz >= 0 ? 1 : -1;
      this[part === 'armL' ? 'shL' : 'shR'].v += back * H.shoulderV * s * jit;
      this.y.v -= sg * back * H.twistV * 1.5 * s;
      this.p.v += dz * H.pitchV * 0.4 * s; this.r.v -= dx * H.rollV * 0.6 * s;
      return;
    }
    this.p.v += dz * H.pitchV * s * jit;
    this.r.v -= dx * H.rollV * s * jit;
    this.y.v -= side * dz * H.twistV * s + (side === 0 ? (Math.random() - 0.5) * H.twistV * 0.4 * s : 0);
  }

  step(dt) {
    if (!this.active) return;
    const H = HIT_REACT;
    let e = 0;
    for (const n of NAMES) {
      const sp = this[n], slow = n === 'drop' || n === 'bL' || n === 'bR' || n === 'sx' || n === 'sz' || n === 'f', head = n === 'hp' || n === 'hy';
      springStep(sp, slow ? H.kSlow : head ? H.kHead : H.k, slow ? H.cSlow : head ? H.cHead : H.c, dt);
      const lim = slow ? H.maxSlow : H.maxAngle;
      if (sp.x > lim) { sp.x = lim; if (sp.v > 0) sp.v = 0; } else if (sp.x < -lim) { sp.x = -lim; if (sp.v < 0) sp.v = 0; }
      e += Math.abs(sp.x) + Math.abs(sp.v) * 0.05;
    }
    if (e < 1e-4) this.reset();
  }

  // pelvis part, before the legs are solved: I = Legs.in (drop, shift, knee buckle)
  legs(I) {
    if (!this.active) return;
    I.drop += Math.max(0, this.drop.x) + Math.max(0, this.f.x) * HIT_REACT.flinchDrop;
    I.shiftX += this.sx.x; I.shiftZ += this.sz.x;
    I.buckleL = Math.max(0, this.bL.x); I.buckleR = Math.max(0, this.bR.x);
    I.drop += (I.buckleL + I.buckleR) * HIT_REACT.buckleDrop;
  }

  // upper body, after the aim pose. Rotations are authored in the soldier's frame and applied in world space.
  upper(rig) {
    if (!this.active) return;
    const H = HIT_REACT, n = rig.chest.length;
    worldQ(rig.root, _rq);
    _ri.copy(_rq).invert();
    const f = Math.max(0, this.f.x);
    _e.set((this.p.x - f * H.flinchChest) / n, this.y.x / n, this.r.x / n, 'XYZ');
    _q.setFromEuler(_e).premultiply(_rq).multiply(_ri);
    for (const b of rig.chest) rotateWorld(b, _q);
    _e.set(this.p.x * H.head + this.hp.x - f * H.flinchHead, this.y.x * H.head + this.hy.x, this.r.x * H.head, 'XYZ');
    _q.setFromEuler(_e).premultiply(_rq).multiply(_ri);
    rotateWorld(rig.head, _q);
    _ax.copy(Y).applyQuaternion(_rq);
    if (Math.abs(this.shL.x) > 1e-4) rotateWorld(rig.side.l.clav, _q.setFromAxisAngle(_ax, this.shL.x));
    if (Math.abs(this.shR.x) > 1e-4) rotateWorld(rig.side.r.clav, _q.setFromAxisAngle(_ax, -this.shR.x));
  }

  // jolt of the weapon (rad): pitch, yaw
  gunPitch() { return this.active ? (this.p.x + this.shR.x * 0.5 - Math.max(0, this.f.x) * HIT_REACT.flinchGun) * HIT_REACT.gun : 0; }
  gunYaw() { return this.active ? (this.y.x + this.shL.x - this.shR.x) * HIT_REACT.gun : 0; }
}
