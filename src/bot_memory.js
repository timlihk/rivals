// Pure memory record of the opponent (no THREE / DOM): where it was last sensed, when, how, and how
// sure the bot still is. Confidence decays exponentially with age (faster for things only heard).

import { length2 } from './bot_math.js';
export class Memory {
  constructor() { this.forget(); }

  forget() {
    this.valid = false;
    this.x = 0; this.y = 0; this.z = 0;
    this.vx = 0; this.vz = 0;
    this.t = -1e9;        // game time of the last sensing
    this.seen = false;    // last sensing was a sighting (else heard / felt)
    this.seenT = -1e9;    // game time of the last sighting
    this.conf0 = 0;       // confidence at time t
    this.err = 0;         // m, radius of the position error
    this.reached = false; // the bot has been to this position and found nothing
  }

  // Record a sensing. A vaguer report does not overwrite a clearer, fresher one.
  sense(x, y, z, now, seen, conf, err, A) {
    if (this.valid && !seen && this.confidence(now, A) > conf && length2(x - this.x, z - this.z) < this.err + err) {
      this.t = now;
      return false;
    }
    this.valid = true;
    this.x = x; this.y = y; this.z = z;
    this.t = now; this.seen = seen; this.conf0 = conf; this.err = err;
    if (seen) this.seenT = now;
    else { this.vx = 0; this.vz = 0; }
    this.reached = false;
    return true;
  }

  setVelocity(vx, vz) { this.vx = vx; this.vz = vz; }

  // Low-pass filtered perceived velocity (models human estimation lag when a target reverses strafe).
  updateVelocity(vx, vz, tau, dt) {
    const k = tau > 0 ? 1 - Math.exp(-dt / tau) : 1;
    this.vx += (vx - this.vx) * k;
    this.vz += (vz - this.vz) * k;
  }

  age(now) { return this.valid ? now - this.t : Infinity; }
  sinceSeen(now) { return now - this.seenT; }

  confidence(now, A) {
    if (!this.valid) return 0;
    const tau = this.seen ? A.memSeenTau : A.memHeardTau;
    return this.conf0 * Math.exp(-(now - this.t) / tau);
  }

  // drop memories that have faded away
  decay(now, A) {
    if (this.valid && this.confidence(now, A) < A.memForget) this.forget();
  }
}
