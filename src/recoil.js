import { HANDLING } from './config_handling.js';

// Pure recoil model (no THREE / DOM). A deterministic per-weapon spray pattern plus a little random
// jitter. Only part of the climb recovers by itself once you stop firing; the rest is yours to pull down.
// Pattern parameters live on WEAPONS[id].recoil (see src/config.js). Angles in degrees.

// The pattern's own kick for shot n (0-based), without jitter or modifiers. Fills out { pitch, yaw }.
export function patternKick(pat, n, out) {
  const ease = Math.max(1e-6, pat.ease);
  out.pitch = pat.upEnd + (pat.up - pat.upEnd) * Math.exp(-n / ease);
  const per = Math.max(1, pat.sidePeriod);
  out.yaw = pat.sideBias + pat.side * Math.sin((2 * Math.PI * n) / per + 0.6);
  return out;
}

export class RecoilState {
  // back: { share, rate } = RECOIL_RETURN for the standard rules, null = each weapon's own recover / rate
  constructor() { this.back = null; this.reset(); }

  reset() {
    this.index = 0;          // next shot in the pattern
    this.since = 99;         // s since the last shot
    this.owedPitch = 0;      // part of the climb that will still recover by itself
    this.owedYaw = 0;
    this.pat = null;
    this.tailPitch = this.tailYaw = this.tailElapsed = 0;
    this.tailRemaining = 0;
  }

  // At the actual equip event, finish the old return on its own clock. A cubic
  // starts at the outgoing rate and ends with zero velocity. No angle is lost.
  handoff() {
    if (!this.pat) return;
    this.tailPitch = this.tailPitch * this.tailRemaining + this.owedPitch;
    this.tailYaw = this.tailYaw * this.tailRemaining + this.owedYaw;
    this.tailSlope = this.since < RECOVER_DELAY ? 0 : this.pat.rate * HANDLING.handoffSeconds;
    this.tailElapsed = 0;
    this.tailRemaining = 1;
    this.owedPitch = this.owedYaw = this.index = 0;
    this.pat = null;
  }

  // One shot: returns the view kick in out { pitch, yaw } (deg). mul scales the whole kick (aim, stance),
  // rnd() in [0,1) feeds the jitter so tests can pass a fixed sequence.
  kick(pat, mul, rnd, out) {
    if (this.pat !== pat || this.since > pat.reset) this.index = 0;
    this.pat = pat;
    patternKick(pat, this.index, out);
    const j = pat.jitter;
    out.pitch = (out.pitch + (rnd() - 0.5) * j) * mul;
    out.yaw = (out.yaw + (rnd() - 0.5) * 2 * j) * mul;
    const share = this.back ? this.back.share : pat.recover;
    this.owedPitch += out.pitch * share;
    this.owedYaw += out.yaw * share;
    this.index++;
    this.since = 0;
    return out;
  }

  // The player moved the view by (pitch, yaw) deg: what they pulled back themselves is no longer owed, so the
  // return never drags the aim past where they were aiming.
  compensate(pitch, yaw) {
    if (!this.back) return;
    this.owedPitch = pay(this.owedPitch, pitch);
    this.owedYaw = pay(this.owedYaw, yaw);
  }

  // Per frame. Fills out { pitch, yaw } with the recovery to subtract from the view this frame (deg).
  update(dt, out) {
    this.since += dt;
    out.pitch = 0; out.yaw = 0;
    if (this.tailRemaining) {
      this.tailElapsed += dt;
      const t = Math.min(1, this.tailElapsed / HANDLING.handoffSeconds);
      const left = (1 - t) ** 2 * (1 + (2 - this.tailSlope) * t);
      const step = this.tailRemaining - left;
      out.pitch = this.tailPitch * step; out.yaw = this.tailYaw * step;
      this.tailRemaining = left;
    }
    const pat = this.pat;
    if (!pat) return out;
    if (this.since > pat.reset) this.index = 0;
    // recovery starts once the trigger has been released for a moment (longer than the fire interval)
    if (this.since < RECOVER_DELAY) return out;
    const k = 1 - Math.exp(-pat.rate * (this.back ? this.back.rate : 1) * dt);
    const pitch = this.owedPitch * k, yaw = this.owedYaw * k;
    out.pitch += pitch; out.yaw += yaw;
    this.owedPitch -= pitch; this.owedYaw -= yaw;
    return out;
  }
}

export const RECOVER_DELAY = 0.12; // s

// owed after the player turned by `moved`: only movement against the climb pays it off, never past zero
function pay(owed, moved) {
  if (!(owed * moved < 0)) return owed;
  return Math.abs(moved) >= Math.abs(owed) ? 0 : owed + moved;
}
