// Cosmetic feet height. The critically damped spring has an exact solution over dt
// for a stationary target. Use the same response for first person and soldier roots.
import { GROUND, MV } from './config_move.js';

export function followHeight(state, feet, following, dt, target = feet) {
  state.feet = feet; state.dt = dt; state.target = target;
  return followHeightInto(state, following);
}

// followHeight for the per-frame callers (physics.move per substep, the bot pose): feet, dt and the target
// are already on state (state.feet / state.dt / state.target) and the height is read back from state.y, so
// the call neither passes nor returns a double.
export function followHeightInto(state, following) {
  const feet = state.feet;
  if (!following || state.y === undefined) {
    state.y = feet; state.v = 0; state.stair = null;
  } else {
    const target = state.target === undefined ? feet : state.target;
    const w = GROUND.eyeOmega, decay = Math.exp(-w * state.dt);
    const offset = state.y - target, rate = state.v + w * offset;
    state.y = target + (offset + rate * state.dt) * decay;
    state.v = (state.v - w * rate * state.dt) * decay;
    // On stairs the uphill edge of the capsule bears weight before its centre crosses
    // the riser. Clamp against the continuous surface beneath the eyes there.
    const anchor = state.stair ? target : feet;
    state.y = Math.max(anchor - GROUND.eyeLag, Math.min(anchor + GROUND.eyeLag, state.y));
  }
  return state.y;
}

// A single kerb has no incline. Matching adjacent parallel treads define a grade;
// use their centres so the deliberate seam overlap does not change the angle.
export function treadGrade(solids, support, mv, body) {
  body.gradeX = body.gradeZ = 0;
  if (!support) return;
  const maxRise = mv[MV.STEP];
  for (let i = 0; i < solids.length; i++) {
    const c = solids[i], rise = c.maxY - support.maxY;
    if (!rise || Math.abs(rise) > maxRise + 1e-6) continue;
    if (c.minZ === support.minZ && c.maxZ === support.maxZ) {
      const run = adjacentRun(support.minX, support.maxX, c.minX, c.maxX);
      if (run) { body.gradeX = rise / run; return; }
    }
    if (c.minX === support.minX && c.maxX === support.maxX) {
      const run = adjacentRun(support.minZ, support.maxZ, c.minZ, c.maxZ);
      if (run) { body.gradeZ = rise / run; return; }
    }
  }
}

function adjacentRun(a, b, c, d) {
  if (Math.abs((b-a) - (d-c)) > GROUND.treadSeam) return 0;
  if (Math.min(Math.abs(b-c), Math.abs(a-d)) > GROUND.treadSeam) return 0;
  return (c+d-a-b) / 2;
}

// Recover the continuous surface between tread centres. The uphill edge of the
// footprint touches the next tread first. A short velocity lead compensates the
// spring's tracking delay on a steady grade without feeding steps into velocity.
export function treadTarget(b, contact = b) {
  const c = contact.support, gx = contact.gradeX, gz = contact.gradeZ;
  if (!c || !(gx || gz)) return b.y;
  const x = b.x + Math.sign(gx) * b.r - (c.minX + c.maxX) / 2;
  const z = b.z + Math.sign(gz) * b.r - (c.minZ + c.maxZ) / 2;
  const elevation = x * gx + z * gz;
  const v = b.vx * gx + b.vz * gz;
  return c.maxY + elevation + v / GROUND.eyeOmega;
}

export function groundSpeed(body, dx, dz) {
  const grade = (body.gradeX || 0) * dx + (body.gradeZ || 0) * dz;
  return 1 / (1 + GROUND.uphillDrag * Math.max(0, grade));
}

// On a steep flight keep lateral steering, replace the up-slope component
// with downhill slip. Slip builds with elapsed time even when input opposes it.
export function slideSteep(body, mv) {
  const gx = body.gradeX || 0, gz = body.gradeZ || 0;
  if (!body.onGround || body.vy > 0 || Math.max(Math.abs(gx), Math.abs(gz)) <= GROUND.maxGrade) {
    body.groundSlip = 0; return;
  }
  const dt = mv[MV.DT], x = Math.sign(gx), z = Math.sign(gz);
  body.groundSlip = Math.min(GROUND.slideLimit, (body.groundSlip || 0) + GROUND.slideAccel * dt);
  const change = Math.max(0, body.vx * x + body.vz * z + body.groundSlip);
  body.vx -= change * x; body.vz -= change * z;
}
