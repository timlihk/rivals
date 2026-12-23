// Drives the soldier's animation mixer: idle / walk / run / sprint blended by ground speed with a shared,
// distance-driven stride phase (feet move at ground speed, so they do not skate), and decides how the lower
// body meets the direction of travel: the hips turn part of the way (hip), the feet travel along the real
// direction (stride; soldier_legs.js warps the clip's swing onto it, which is what makes a strafe a sidestep
// and a backpedal a backward run), and the stride shrinks to stepping in place when the body is not covering
// ground (scale: turning on the spot, stopping).
import { directionScale } from './step_cadence.js';
import { GAIT, SOLDIER } from './soldier_config.js';
import { ClipPlayer } from './soldier_clip.js';
import { gaitBlend, legDirection, wrapAngle } from './soldier_math.js';

const TURN_SPEED = 0.9; // virtual walking speed (m/s) while stepping round on the spot
const STRIDE_RATE = 12; // 1/s the stride direction follows a change of the velocity's direction
const START_PHASE = 0.12; // moving off from rest: the lead (left) foot is down just ahead, the other one lifts

export class Locomotion {
  constructor(root, clips) {
    this.player = new ClipPlayer(root, clips);
    this.durations = new Float64Array(GAIT.length);
    for (let i = 0; i < GAIT.length; i++) this.durations[i] = this.player.dur[i + 1];
    this.blend = { w: new Float64Array(GAIT.length + 1) };
    this.legOut = { dir: 1, yaw: 0 };
    this.detail = 0;
    this.phase = 0.1;
    this.reset(0);
  }

  reset(yaw) {
    this.phase = 0; this.dir = 1;
    this.hip = 0; this.stride = 0; this.scale = 1; this.back = 0; this.theta = 0;
    this.legsYaw = yaw; // world yaw the hips/feet face
    this.turning = false;
    this.speed = 0;
  }

  // Returns the hip yaw relative to the facing yaw (rad).
  update(dt, vx, vz, yaw, onGround, scale) {
    const sp = Math.hypot(vx, vz) / scale;
    let target = this.legsYaw, moveSp = sp;
    if (sp > 0.25) {
      const s = Math.sin(yaw), c = Math.cos(yaw);
      const fwd = -vx * s - vz * c, left = -vx * c + vz * s;
      if (this.speed < 0.15 && !this.turning) this.phase = START_PHASE;
      this.theta = Math.atan2(left, fwd);
      legDirection(this.theta, this.dir, SOLDIER.maxLegYaw, this.legOut);
      this.dir = this.legOut.dir;
      target = yaw + this.legOut.yaw;
      this.turning = false;
    } else {
      this.dir = 1;
      const off = wrapAngle(this.legsYaw - yaw);
      if (Math.abs(off) > SOLDIER.turnStep) this.turning = true;
      if (this.turning) {
        target = yaw;
        moveSp = Math.max(sp, TURN_SPEED * Math.min(1, Math.abs(off) / 0.35));
        if (Math.abs(off) < 0.06) this.turning = false;
      }
    }
    const k = 1 - Math.exp(-SOLDIER.legYawRate * dt);
    this.legsYaw = yaw + wrapAngle(this.legsYaw - yaw);
    this.legsYaw += wrapAngle(target - this.legsYaw) * (this.turning ? Math.min(1, dt * 7) : k);
    this.speed += (moveSp - this.speed) * (1 - Math.exp(-10 * dt));
    // stride direction: the velocity's while moving, the hips' own when standing
    const hip = wrapAngle(this.legsYaw - yaw), mw = Math.min(1, Math.max(0, (sp - 0.25) / 0.6));
    const want = hip + wrapAngle(this.theta - hip) * mw;
    this.stride += wrapAngle(want - this.stride) * (dt > 0 ? 1 - Math.exp(-STRIDE_RATE * dt) : 1);
    this.hip = hip;
    this.scale = this.speed > 0.05 ? Math.min(1.15, sp / this.speed) : 0;
    const off = Math.abs(wrapAngle(this.stride - hip));
    this.back = Math.min(1, Math.max(0, (off - 1.7) / 0.9));
    const factor = directionScale(vx, vz, yaw);
    this.scale *= factor;
    this._apply(dt, onGround, sp > 0 ? sp / factor : this.speed);
    return hip;
  }

  _apply(dt, onGround, travelSpeed) {
    const w = this.blend.w;
    const cycle = gaitBlend(this.speed, GAIT, this.durations, this.blend);
    if (onGround) this.phase += travelSpeed * dt / cycle;
    this.phase -= Math.floor(this.phase);
    const p = this.player;
    p.detail = this.detail;
    p.dt = dt;
    p.weights[0] = w[0];
    for (let i = 0; i < GAIT.length; i++) {
      p.weights[i + 1] = w[i + 1];
      const t = this.phase + GAIT[i].touch;
      p.times[i + 1] = (t - Math.floor(t)) * this.durations[i];
    }
    p.step();
  }
}
