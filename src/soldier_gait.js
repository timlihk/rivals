// What makes one soldier move unlike the next, and what his head does besides staring down the sights.
// Pure rules (no scene graph): soldier.js feeds them and soldier_pose.js applies the results.
//   manGait(face)   the man's own carriage, from his face number (the same on every page of a match): how far
//                   he leans into a run, how much his shoulders swing, how hunched he stands over the weapon,
//                   how wide he plants his boots, how busy his head is
//   HeadLook        the head leads a turn of the body (the eyes go first, the shoulders follow), and a man who
//                   has not fired for a while looks about him instead of holding one stare
import { GAIT_MAN, HEAD_LOOK } from './soldier_config.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

function hash(n, salt) {
  let h = Math.imul((n | 0) ^ (salt * 0x9e3779b9), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967295;
}
const span = (r, u) => r[0] + (r[1] - r[0]) * u;

// face: 0 .. FACE_COUNT - 1. Every value is a factor or an offset around the common pose (G: GAIT_MAN).
export function manGait(face, G = GAIT_MAN) {
  return {
    lean: span(G.lean, hash(face, 1)), swing: span(G.swing, hash(face, 2)), hunch: span(G.hunch, hash(face, 3)),
    width: span(G.width, hash(face, 4)), head: span(G.head, hash(face, 5)), drop: span(G.drop, hash(face, 6)),
    seed: 1 + Math.floor(hash(face, 7) * 1e6),
  };
}

export class HeadLook {
  constructor() { this.seed = 1; this.reset(); }

  reset() { this.yaw = 0; this.pitch = 0; this.rate = 0; this.glanceYaw = 0; this.glancePitch = 0; this.wait = 1; this.calm = 0; }

  _rand() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }

  // turn: change of the facing this frame (rad, 0 after a warp), busy: 0..1 how much the weapon has his eyes
  // (aiming after a shot, reloading, throwing), speed: ground speed (m/s, model scale), k: the man's own factor.
  // Writes this.yaw (+ = left) and this.pitch (+ = up), both relative to the aim.
  update(dt, turn, busy, speed, k = 1, H = HEAD_LOOK) {
    if (!(dt > 0)) return;
    this.rate += (clamp(turn / dt, -H.maxRate, H.maxRate) - this.rate) * (1 - Math.exp(-H.rateFollow * dt));
    const lead = clamp(this.rate * H.lead, -H.maxLead, H.maxLead);
    // looking about: only once the weapon has been quiet for a while, less on the move
    this.calm = busy > 0.5 ? 0 : this.calm + dt;
    const free = clamp((this.calm - H.calmAfter) / H.calmRamp, 0, 1) * (1 - 0.5 * clamp(speed / H.runSpeed, 0, 1));
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = H.hold[0] + (H.hold[1] - H.hold[0]) * this._rand();
      const r = this._rand();
      this.glanceYaw = r < H.front ? 0 : (this._rand() * 2 - 1) * H.glance;
      this.glancePitch = (this._rand() * 2 - 1) * H.glanceUp;
    }
    const e = 1 - Math.exp(-H.glanceRate * dt);
    this.yaw += (lead + this.glanceYaw * free * k - this.yaw) * (1 - Math.exp(-H.follow * dt));
    this.pitch += (this.glancePitch * free * k - this.pitch) * e;
  }
}
