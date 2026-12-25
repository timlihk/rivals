// Weight and life in the soldier's body, from nothing but the state every soldier already has (velocity,
// height, ground contact): leaning into acceleration and into a sprint, the dip of a landing, a push-off and
// tuck when jumping, breathing that deepens after running, and a slight idle sway of the weapon.
// Outputs are small offsets that soldier_legs.js (pelvis) and soldier_pose.js (chest, weapon) add on top.
import { BODY } from './soldier_config.js';
import { emitSoldier } from './soldier_events.js';
import { springStep, wrapAngle } from './soldier_math.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export class BodyMotion {
  constructor() {
    this.land = { x: 0, v: 0 };
    this.reset();
  }

  reset() {
    this.x = this.z = NaN; this.vx = 0; this.vz = 0; this.yaw = 0; this.twist = 0; this.turn = 0; this.af = 0; this.ar = 0; this.first = true;
    this.pitch = 0; this.roll = 0; this.sprint = 0; this.exert = 0; this.breathT = Math.random() * 6; this.breath = 0;
    this.y = 0; this.vy = 0; this.wasGround = true; this.land.x = 0; this.land.v = 0; this.drop = 0;
    this.swayT = Math.random() * 10; this.swayX = 0; this.swayY = 0;
  }

  // vx, vz: world velocity (m/s, already divided by the model scale), yaw: facing, y: root height.
  // root: for the 'land' event.
  update(dt, vx, vz, yaw, y, onGround, crouch, root) {
    const B = BODY, s = Math.sin(yaw), c = Math.cos(yaw);
    const vf = -vx * s - vz * c, vr = vx * c - vz * s; // forward / right speed
    if (this.first || dt <= 0) { this.vx = vx; this.vz = vz; this.yaw = yaw; this.y = y; this.first = false; if (dt <= 0) return; }
    const k = 1 - Math.exp(-B.accelRate * dt);
    // Differentiate in world space. Looking sideways at the same running speed
    // does not accelerate the centre of mass.
    const ax = (vx-this.vx)/dt, az = (vz-this.vz)/dt;
    this.af += (-ax*s - az*c - this.af)*k;
    this.ar += (ax*c - az*s - this.ar)*k;
    this.vx = vx; this.vz = vz;
    const turn = wrapAngle(yaw-this.yaw);
    this.yaw = yaw;
    const warped = root && (Math.abs(root.position.x-this.x)>B.warpDistance || Math.abs(root.position.z-this.z)>B.warpDistance);
    if (root) { this.x=root.position.x; this.z=root.position.z; }
    this.turn = warped || Math.abs(turn) > B.turnWarp ? 0 : turn; // this frame's turn, for the head
    this.twist = warped || Math.abs(turn) > B.turnWarp ? 0
      : clamp((this.twist-turn)*Math.exp(-B.shoulderFollow*dt), -B.maxTwist, B.maxTwist);
    const sp = Math.hypot(vf, vr);
    this.sprint += ((sp > B.sprintFrom && vf > sp * 0.7 && onGround && crouch < 0.3 ? 1 : 0) - this.sprint) * (1 - Math.exp(-B.sprintRate * dt));
    // lean: forward = negative pitch (pitch up is positive, like the aim); into the turn / the strafe
    const run = clamp(vf / B.runSpeed, -0.6, 1);
    const wantP = clamp(-this.af * B.accelLean, -B.maxLean, B.maxLean) - run * B.runLean - this.sprint * B.sprintLean;
    const wantR = clamp(-this.ar * B.accelLean, -B.maxLean, B.maxLean) - clamp(vr / B.runSpeed, -1, 1) * B.strafeLean;
    const kl = 1 - Math.exp(-B.leanRate * dt);
    this.pitch += (wantP - this.pitch) * kl; this.roll += (wantR - this.roll) * kl;
    // vertical: own estimate of the fall speed (remote soldiers send none)
    const vy = (y - this.y) / dt;
    this.y = y;
    if (onGround && !this.wasGround && this.vy < -B.landFrom) {
      const hit = Math.min(B.landMax, -this.vy);
      this.land.v -= hit * B.landKick;
      if (root) emitSoldier('land', root, root.position, hit);
    }
    if (!onGround) this.vy += (clamp(vy, -30, 30) - this.vy) * (1 - Math.exp(-20 * dt)); else if (this.wasGround) this.vy = 0;
    this.wasGround = onGround;
    springStep(this.land, B.landK, B.landC, dt);
    this.drop = clamp(-this.land.x, -0.03, B.landDrop);
    // breathing
    this.exert += ((this.sprint > 0.5 ? 1 : sp > B.runSpeed * 0.8 ? 0.45 : 0) - this.exert) * (1 - Math.exp(-(this.sprint > 0.5 ? B.exertUp : B.exertDown) * dt));
    this.breathT += dt * (B.breathHz + (B.breathHzHard - B.breathHz) * this.exert) * Math.PI * 2;
    this.breath = Math.sin(this.breathT) * (B.breathAmp + (B.breathAmpHard - B.breathAmp) * this.exert);
    // idle sway of the aim: slow, tiny, calmer when crouched
    this.swayT += dt;
    const sw = B.sway * (1 + this.exert * 1.5) * (1 - 0.4 * crouch);
    this.swayX = (Math.sin(this.swayT * 0.83) + 0.5 * Math.sin(this.swayT * 1.9 + 1.3)) * sw;
    this.swayY = (Math.sin(this.swayT * 0.61 + 2.1) + 0.5 * Math.sin(this.swayT * 1.47)) * sw;
  }
}
