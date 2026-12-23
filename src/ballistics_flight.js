// Arcade flight. Drag slows progress along a parabola in the moving air frame.
// A projectile's pace starts at one and decays exponentially in world time.
const DEFAULT_GRAVITY = 12; // game tuning, m/s² at launch

function preset(muzzleVel, dragRate, coverPower) {
  return Object.freeze({ muzzleVel, dragRate, coverPower });
}

// Every numeric parameter below is game tuning for arena distances / readable tracers.
// The calibre names are loadout labels. The three light rifles share one balance profile.
// One entry per calibre a round fires (src/config_ballistics.js ROUNDS): a preset nobody can shoot is dead
// tuning that reads as if some weapon used it (test/ballistics_flight.test.mjs checks the two lists agree).
const lightRifle = preset(90, 0.35, 1.45);

/** Game class presets: muzzleVel (m/s), dragRate (1/s), coverPower (game units). */
export const FLIGHT_CLASSES = Object.freeze({
  pistol: preset(55, 0.6, 0.48),
  smg: preset(65, 0.55, 0.8),
  '5.56': lightRifle,
  '5.45': lightRifle,
  '5.8': lightRifle,
  '7.62': preset(85, 0.32, 1),
  '.338': preset(115, 0.25, 1.8),
  '.50 BMG': preset(110, 0.22, 2.8),
  '12-gauge pellet': preset(45, 0.9, 0.6),
});

function finite(value) {
  if (!Number.isFinite(value)) throw new RangeError('Expected a finite flight value');
  return value;
}

function nonnegative(value) {
  if (finite(value) < 0) throw new RangeError('Expected a nonnegative flight value');
  return value;
}

// Integral of the exponential pace over a time interval of length t.
function arcTime(t, rate, loss) {
  return loss === 0 ? t : loss / rate;
}

/** Sample world position, velocity and pace at t seconds into caller-owned out. */
export function sampleFlight(state, t, out) {
  nonnegative(t);
  const rate = nonnegative(state.dragRate === undefined ? 0 : state.dragRate);
  const gravity = nonnegative(state.gravity === undefined ? DEFAULT_GRAVITY : state.gravity);
  const pace = nonnegative(state.pace === undefined ? 1 : state.pace);
  if (pace > 1) throw new RangeError('Expected pace in [0, 1]');
  const windX = finite(state.windX === undefined ? 0 : state.windX);
  const windZ = finite(state.windZ === undefined ? 0 : state.windZ);
  const vx = finite(state.vx), vy = finite(state.vy), vz = finite(state.vz);
  const loss = -Math.expm1(-rate * t), decay = Math.exp(-rate * t);
  const u = arcTime(t, rate, loss), drift = t - u;
  const downward = gravity * pace * pace * u;
  const x = finite(finite(state.x) + vx * u + windX * drift);
  const y = finite(finite(state.y) + (vy - downward / 2) * u);
  const z = finite(finite(state.z) + vz * u + windZ * drift);
  const nextVx = finite(vx * decay + windX * loss);
  const nextVy = finite((vy - downward) * decay);
  const nextVz = finite(vz * decay + windZ * loss);
  out.x = x; out.y = y; out.z = z;
  out.vx = nextVx; out.vy = nextVy; out.vz = nextVz;
  out.pace = pace * decay;
  return out;
}

/** Advance pooled state by dt seconds and fill out with the chord (x0,y0,z0) to (x1,y1,z1). */
export function step(state, dt, out) {
  const x = state.x, y = state.y, z = state.z;
  sampleFlight(state, dt, state);
  out.x0 = x; out.y0 = y; out.z0 = z;
  out.x1 = state.x; out.y1 = state.y; out.z1 = state.z;
  return out;
}

// In zero downrange wind, range = initial forward speed * arc time.
function rangeTime(range, forwardSpeed) {
  nonnegative(range);
  if (finite(forwardSpeed) <= 0) throw new RangeError('Expected positive forward speed');
  return finite(range / forwardSpeed);
}

/** Seconds to a forward range in metres, or null if it cannot be reached (crosswind allowed). */
export function timeOfFlight(range, forwardSpeed, dragRate = 0) {
  const u = rangeTime(range, forwardSpeed), loss = nonnegative(dragRate) * u;
  if (loss >= 1) return null;
  return loss === 0 ? u : finite(-Math.log1p(-loss) / dragRate);
}

/** Metres below the initial launch line at range, or null for an unreachable range. */
export function dropAtRange(range, forwardSpeed, dragRate = 0, gravity = DEFAULT_GRAVITY) {
  const u = rangeTime(range, forwardSpeed);
  nonnegative(gravity);
  if (nonnegative(dragRate) * u >= 1) return null;
  return finite(gravity * u / 2 * u);
}

/** Drag-only energy fraction at a forward range. Returns zero beyond reach. */
export function energyFractionAtRange(range, forwardSpeed, dragRate = 0) {
  const u = rangeTime(range, forwardSpeed);
  return Math.max(0, 1 - nonnegative(dragRate) * u) ** 2;
}

/** Low elevation in radians crossing a horizontal sight line at range, or null beyond reach. */
export function zeroElevation(range, muzzleVel, dragRate = 0, gravity = DEFAULT_GRAVITY, sightHeight = 0) {
  const u = rangeTime(range, muzzleVel);
  nonnegative(dragRate); nonnegative(gravity); nonnegative(sightHeight);
  if (range === 0) return sightHeight === 0 ? 0 : null;
  const slope = finite(sightHeight / range);
  const bend = finite(gravity * u / muzzleVel);
  // Rationalized low root of slope = tan(angle) - bend * (1 + tan(angle)^2) / 2.
  const rise = finite(bend + 2 * slope), disc = 1 - bend * rise;
  if (disc < 0) return null;
  const angle = Math.atan(rise / (1 + Math.sqrt(disc)));
  return dragRate * u < Math.cos(angle) ? angle : null;
}
