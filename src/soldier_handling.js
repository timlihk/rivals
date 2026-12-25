// Weapon handling as others see it, layered on the aim pose (soldier_pose.js applies the result):
//   lowered carry   the weapon comes off the shoulder while sprinting (and back up the moment a shot is fired)
//   draw            a newly selected weapon comes up from the lowered position
//   reload          the weapon cants, the support hand goes to the magazine, down to the pouch and back
//                   (shell-fed guns: one trip per shell); driven by the reload's own progress
//   melee           a slash with the knife
//   throw           the support hand leaves the weapon for an overhand throw
// Everything is a blend weight or a small curve; nothing here touches the skeleton.
import { HANDLING } from './soldier_config.js';

const ramp = (x, a, b) => { const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a); return t * t * (3 - 2 * t); };

const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

export class Handling {
  constructor() {
    this.pos = [0, 0, 0]; this.rot = [0, 0, 0]; // weapon offset (aim frame, m) and rotation (rad, XYZ)
    this.body = [0, 0, 0]; // support-hand target in the soldier's frame (m at model scale) when wBody > 0
    this.reset();
  }

  reset() {
    this.low = 0; this.sprintLow = 0; this.drawT = 9; this.fireT = 9; this.swingT = 9; this.throwT = 9;
    this.cycle = HANDLING.recoil.settle; this.amp = 1; this.shot = false; // see fired()
    this.kick = 0; this.lean = 0; this.reloadF = -1; this.cant = 0; this.wMag = 0; this.wBody = 0; this.twist = 0; this.shell = false;
    this.pos[0] = this.pos[1] = this.pos[2] = 0; this.rot[0] = this.rot[1] = this.rot[2] = 0;
  }

  // A round leaves along the aim line, so the barrel has to be on that line in the frame it is fired: the kick
  // starts the frame after (shot), and in automatic fire it is over before the next round (cycle = the time
  // between the last two shots when that is shorter than the full settle; a shorter kick is also a smaller one).
  fired(melee) {
    const K = HANDLING.recoil;
    if (this.fireT < K.settle) this.cycle = Math.max(K.cycleMin, this.fireT * K.cycleShare);
    this.amp = Math.sqrt(Math.min(1, this.cycle / K.settle));
    this.fireT = 0; this.shot = true;
    if (melee) this.swingT = 0;
  }
  draw() { this.drawT = 0; this.cycle = HANDLING.recoil.settle; this.amp = 1; }
  throwNow() { this.throwT = HANDLING.throw.from * HANDLING.throw.time; }
  // f: reload progress 0..1, or -1 when not reloading; shell: one cycle per shell
  reload(f, shell) { this.reloadF = f; this.shell = !!shell; }

  // sprint: 0..1 (soldier_body.js); kind: carry kind (CARRY key)
  update(dt, sprint, kind) {
    const H = HANDLING;
    if (this.shot) this.shot = false; else this.fireT += dt;
    this.drawT += dt; this.swingT += dt; this.throwT += dt;
    const reloading = this.reloadF >= 0, throwing = this.throwT < H.throw.time, swinging = this.swingT < H.swing.time + H.swing.recover;
    const wantLow = sprint > 0.5 && this.fireT > H.lowAfterShot && !reloading && !throwing ? 1 : 0;
    this.sprintLow += (wantLow - this.sprintLow) * ease(wantLow ? H.lowRate : H.raiseRate, dt);
    const draw = 1 - ramp(this.drawT, 0, H.drawTime);
    this.low = Math.max(this.sprintLow, draw);
    // reload: cant of the weapon, hand to magazine (wMag) and to the pouch (wBody)
    let wantCant = 0, wm = 0, wb = 0;
    if (reloading && kind !== 'knife' && kind !== 'gadget') {
      const f = this.reloadF, R = H.reload;
      wantCant = 1;
      if (kind !== 'heavy') {
        if (this.shell) { wm = 1; wb = 0.5 + 0.5 * Math.cos(f * Math.PI * 2); }
        else { wm = ramp(f, R[0], R[1]) * (1 - ramp(f, R[5], 1)); wb = ramp(f, R[1], R[2]) * (1 - ramp(f, R[3], R[4])); wantCant = 1 - ramp(f, R[5], 1); }
        this.body[0] = H.pouch[0]; this.body[1] = H.pouch[1]; this.body[2] = H.pouch[2];
      }
    }
    this.cant += (wantCant - this.cant) * ease(H.cantRate, dt);
    if (reloading) { this.wMag = wm; this.wBody = wb; } else { this.wMag += -this.wMag * ease(H.cantRate, dt); this.wBody += -this.wBody * ease(H.cantRate, dt); }
    let tw = 0, lean = -H.reloadHunch * this.cant;
    const C = H.cant, c = this.cant, P = this.pos, Rr = this.rot;
    P[0] = C.pos[0] * c; P[1] = C.pos[1] * c; P[2] = C.pos[2] * c;
    Rr[0] = C.rot[0] * c; Rr[1] = C.rot[1] * c; Rr[2] = C.rot[2] * c;
    // The shoulder yields over a few frames as the stock moves back, then the
    // muzzle settles. The same curve drives the spine and both hands through IK.
    const K = H.recoil;
    const settle = Math.min(K.settle, this.cycle), attack = Math.min(K.attack, settle * K.attackShare);
    this.kick = kind === 'knife' || kind === 'gadget' || this.fireT >= settle ? 0
      : this.amp*ramp(this.fireT,0,attack)*(1-ramp(this.fireT,attack,settle));
    P[2] += K.stock*this.kick;
    Rr[0] += K.muzzle*this.kick;
    // throw: the support hand winds up behind the head and whips forward
    if (throwing) {
      const T = H.throw, u = this.throwT / T.time, a = ramp(u, 0, T.wind), b = ramp(u, T.wind, T.release), back = ramp(u, T.release + 0.08, 1);
      for (let i = 0; i < 3; i++) this.body[i] = T.back[i] + (T.fwd[i] - T.back[i]) * b;
      this.wBody = Math.max(this.wBody, a * (1 - back)); this.wMag = 0;
      tw += a * (1 - b) * T.twist - b * (1 - back) * T.twist;
      lean += a * (1 - b) * T.leanBack - b * (1 - back) * T.leanFwd;
      Rr[0] -= H.throwDip*a*(1-back);
      // the weapon comes off the shoulder into the other hand while the arm throws
      this.low = Math.max(this.low, a * (1 - back));
    }
    // knife slash: sweep across and forward, then recover
    if (swinging && kind === 'knife') {
      const S = H.swing, u = Math.min(1, this.swingT / S.time), e = ramp(u, 0, 1), arc = Math.sin(Math.PI * u);
      const out = 1 - ramp(this.swingT, S.time, S.time + S.recover);
      P[0] += (S.from[0] + (S.to[0] - S.from[0]) * e) * out; P[1] += S.lift * arc * out; P[2] += -S.reach * arc * out;
      Rr[1] += (S.yaw[0] + (S.yaw[1] - S.yaw[0]) * e) * out; Rr[0] += S.pitch * arc * out;
      tw += (S.twist[0] + (S.twist[1] - S.twist[0]) * e) * out;
    }
    this.twist = tw; this.lean = lean; // lean: body pitch of the gesture (rad, + = back)
  }

}
