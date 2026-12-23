// First-person eye height over kerbs, terrace edges, jumps and falls (the local player only; soldier roots and
// bots keep ground_follow.js followHeightInto unchanged, so their hit volumes do not move).
//
// The collider's feet land on a step in one substep. The eye used to follow them through a critically damped
// spring and a hard clamp to GROUND.eyeLag of the feet; at a riser taller than the clamp (School's 0.4 m
// terrace edges) the clamp moved the camera 6-9 cm in one frame, and the spring alone moved it 3 cm in one
// frame at a 12 cm kerb. Here the same spring is limited to GROUND.eyeRate m/s beyond the smooth part of its
// target's motion (a flight's incline, adjacent graded treads, the lead-in ramp below, or the body in the
// air), so the eye never jumps, at any frame rate. To keep the eye near the body's own height, an isolated
// riser is met halfway: the target eases half of the rise in over GROUND.leadTime before the edge
// (leadTarget), the other half is caught up after it. The state lives on player.groundView:
//   y (eye feet height), v (spring rate), lead (true: this mode), lastTarget, lastFeet, lastSupport.
import { GROUND, MV } from './config_move.js';

// One step of the eye toward `target`. smooth: the target moved continuously since the last call (same
// flight, adjacent graded treads); body: in the air or vaulting, the body itself is the target.
// slack: how far a smooth surface may move the target since the last call beyond the rate cap (the rise the
// grade gives along the distance moved, surfaceSmooth), so a riser crossed beside a grade still eases.
export function eyeStep(state, target, feet, dt, smooth, body = false, slack = Infinity) {
  if (state.y === undefined || !(dt > 0)) {
    state.y = target; state.v = 0; state.lastTarget = target; state.lastFeet = feet;
    return state.y;
  }
  const ref = body ? feet - state.lastFeet : smooth ? Math.max(-slack, Math.min(slack, target - state.lastTarget)) : 0;
  state.lastTarget = target; state.lastFeet = feet;
  const w = GROUND.eyeOmega, decay = Math.exp(-w * dt), cap = GROUND.eyeRate;
  // in the air the eye is carried with the body and the spring only settles what is left; on the ground the
  // spring keeps its stationary-target form (on a flight its lag is the posed torso height, stair_motion.js)
  const offset = state.y + (body ? ref : 0) - target, rate = state.v + w * offset;
  let y = target + (offset + rate * dt) * decay, v = (state.v - w * rate * dt) * decay;
  const move = y - state.y - ref, lim = cap * dt; // beyond the target's own smooth motion
  if (move > lim) { y = state.y + ref + lim; v = Math.min(v, cap); }
  else if (move < -lim) { y = state.y + ref - lim; v = Math.max(v, -cap); }
  state.v = Math.max(-cap, Math.min(cap, v));
  // last resort only (never reached by a step the legs can take): the eye stays near the body
  const anchor = state.stair ? target : feet;
  state.y = Math.max(anchor - GROUND.eyeLagMax, Math.min(anchor + GROUND.eyeLagMax, y));
  return state.y;
}

// Whether the surface target moved continuously since the previous substep, and remember this one.
export function surfaceSmooth(state, b) {
  const dx = state.lastX === undefined ? 0 : b.x - state.lastX, dz = state.lastZ === undefined ? 0 : b.z - state.lastZ;
  state.lastX = b.x; state.lastZ = b.z;
  // a flight rises at most eyeGrade per metre; graded treads by their grade along the move (plus the velocity lead)
  state.slack = b.stair ? GROUND.eyeGrade * Math.hypot(dx, dz)
    : Math.abs((b.gradeX || 0) * dx + (b.gradeZ || 0) * dz) * GROUND.eyeGrade;
  const graded = !!(b.gradeX || b.gradeZ);
  // a flight's incline and adjacent graded treads are continuous surfaces; a flat support's target only moves
  // by the lead-in ramp, which the eye rate covers like any other catch-up
  const smooth = (b.stair && b.stair === state.lastStair) || (graded && state.lastGraded);
  state.lastSupport = b.support; state.lastStair = b.stair; state.lastGraded = graded;
  return !!smooth;
}

// The eye's surface target with a lead-in to an isolated riser (up or down): over the last GROUND.leadTime
// before the edge the target eases to half the rise, so the eye travels half before and half after it.
// Flights and graded treads keep their own continuous targets (physics.viewTargetAt).
export function leadTarget(phys, b) {
  if (b.stair || b.gradeX || b.gradeZ || !b.support || !(b.vx || b.vz)) return phys.viewTargetAt(b, b);
  const mv = phys.mv, stepHeight = mv[MV.STEP], t = GROUND.leadTime;
  const dx = b.vx * t, dz = b.vz * t, x = b.x + dx, z = b.z + dz;
  mv[MV.SB_DEPTH] = stepHeight; mv[MV.SB_RISE] = stepHeight; mv[MV.SB_X] = x; mv[MV.SB_Z] = z;
  const next = phys._supportBelow(b);
  if (!next || next.stair) return b.y;
  const rise = next.maxY - b.support.maxY;
  if (Math.abs(rise) <= GROUND.leadFrom) return b.y;
  mv[MV.OV_X] = x; mv[MV.OV_Y] = next.maxY + 0.001; mv[MV.OV_Z] = z; mv[MV.OV_R] = b.r; mv[MV.OV_H] = b.h;
  if (phys._overlapAt()) return b.y;
  const high = rise > 0 ? next : b.support;
  const tx = edgeFraction(high.minX - b.r, high.maxX + b.r, b.x, dx, rise > 0);
  const tz = edgeFraction(high.minZ - b.r, high.maxZ + b.r, b.z, dz, rise > 0);
  const fraction = rise > 0 ? Math.max(tx, tz) : Math.min(tx, tz);
  return b.y + rise * (1 - Math.max(0, Math.min(1, fraction))) * GROUND.leadShare;
}

function edgeFraction(lo, hi, start, delta, entering) {
  if (!delta) return entering ? -Infinity : Infinity;
  const edge = (delta > 0) === entering ? lo : hi;
  return (edge - start) / delta;
}

// Landing / vault / slide-into-wall dip: callers raise p.landDipGoal (the old instant landDip); the goal
// decays as landDip used to, and landDip follows it through the same rate-limited spring as the eye.
export function landDipStep(p, dt) {
  const s = p.landDipState || (p.landDipState = { y: 0, v: 0 });
  p.landDipGoal = (p.landDipGoal || 0) * Math.exp(-GROUND.dipDecay * dt);
  if (!s.y && !s.v && p.landDipGoal < 1e-5) { p.landDipGoal = 0; return (p.landDip = 0); }
  const w = GROUND.eyeOmega, decay = Math.exp(-w * dt), cap = GROUND.eyeRate, target = p.landDipGoal;
  const offset = s.y - target, rate = s.v + w * offset;
  let y = target + (offset + rate * dt) * decay;
  const lim = cap * dt;
  y = Math.max(s.y - lim, Math.min(s.y + lim, y));
  s.v = Math.max(-cap, Math.min(cap, (s.v - w * rate * dt) * decay));
  s.y = Math.max(0, y);
  if (s.y < 1e-5 && target < 1e-5) { s.y = 0; s.v = 0; }
  return (p.landDip = s.y);
}
