// Shared description of a flight, including the flat landings at either end.
// The original tread AABBs remain authoritative for collision, nav, rays and network position.
import { GROUND, STAIR } from './config_move.js';

export function stairFlight(x, z, y, dx, dz, width, count, going, rise) {
  return { x, z, y, dx, dz, halfWidth: width / 2, length: count * going, going, rise, grade: rise / going };
}

export function station(f, x, z) { return (x - f.x) * f.dx + (z - f.z) * f.dz; }

export function treadHeight(f, s) {
  return f.y + Math.max(0, Math.min(f.length / f.going, Math.floor(s / f.going) + 1)) * f.rise;
}

// Round the bottom and top of the incline over one tread so the head changes vertical
// velocity gradually as a foot takes the first riser or transfers to the landing.
function toeCurve(s, going) {
  if (s <= -going / 2) return 0;
  if (s >= going / 2) return s;
  return (s + going / 2) ** 2 / (2 * going);
}
export function stairHeight(f, s) {
  const centre = s + f.going / 2;
  return f.y + (toeCurve(centre, f.going) - toeCurve(centre - f.length, f.going)) * f.grade;
}

export function flightAt(flights, b, support) {
  if (support?.stair) return support.stair;
  if (!support) return null;
  // Include the approach so a runner can brake before the first nosing. Height
  // and width checks exclude a floor below a suspended flight or beside its rail.
  for (const f of flights) {
    const cross = (b.x-f.x)*f.dz - (b.z-f.z)*f.dx;
    if (Math.abs(cross) > f.halfWidth) continue;
    const s = station(f,b.x,b.z);
    if (s < -STAIR.approach || s > f.length + STAIR.approach) continue;
    // Only the two actual floors can extend a flight. A crate or an overlapping
    // floor at another height must carry its rider at its own surface.
    const atBottom = s <= b.r && Math.abs(support.maxY - f.y) <= GROUND.treadSeam;
    const atTop = s >= f.length - b.r - f.going &&
      Math.abs(support.maxY - (f.y + f.grade * f.length)) <= GROUND.treadSeam;
    if (atBottom || atTop) return f;
  }
  return null;
}

// Aiming and hit queries use the height of the posed torso on a flight.
export function posedBase(entity) {
  const b = entity.body;
  return b.onGround && b.stair ? entity.groundView.y : b.y;
}

export function onFlight(f, x, z) {
  if (!f) return false;
  const s = station(f, x, z);
  return s >= 0 && s < f.length;
}

// Fade across the landing with zero slope at each end, in either direction.
export function stairBlend(f, x, z) {
  if (!f) return 0;
  const s = station(f, x, z);
  const t = 1 - Math.min(1, Math.max(0, -s, s-f.length) / STAIR.approach);
  return t*t*(3-2*t);
}

// The ellipse retains full speed parallel to the tread edges. The multiplier
// applies to the caller's desired speed, including stick throw and loadout.
export function stairPace(b, dx, dz, sprint, flat) {
  const f = b.stair, along = dx*f.dx + dz*f.dz;
  if (!along || !flat) return 1;
  const cap = sprint ? (along > 0 ? STAIR.runUp : STAIR.runDown) : (along > 0 ? STAIR.walkUp : STAIR.walkDown);
  const target = Math.min(cap, flat*(along > 0 ? STAIR.upShare : STAIR.downShare));
  const limit = 1 / Math.hypot(dx*f.dz-dz*f.dx, along*flat/target);
  return 1 + (limit-1)*stairBlend(f,b.x,b.z);
}

function stepGoing(f, alongSpeed) {
  return f.going * (Math.abs(alongSpeed) > STAIR.doubleHz*f.going ? 2 : 1);
}

// Bend the knees to reach the extra riser as cadence approaches a double step.
// On descent the smoothed soldier root can also sit above the incline.
export function stairHipDrop(f, body, heightLag, scale) {
  const along = body.vx*f.dx + body.vz*f.dz;
  const load = Math.min(1, Math.abs(along)/(STAIR.doubleHz*f.going));
  const clearance = f.rise*load*load + Math.max(0, heightLag);
  return stairBlend(f,body.x,body.z) * (STAIR.pelvisDrop + clearance/scale);
}

// Blend steps per metre so a footfall in progress keeps its phase at a landing.
export function stairStride(f, vx, vz, speed, ordinary, blend) {
  if (!blend || !speed) return ordinary;
  const along = vx*f.dx + vz*f.dz, across = vx*f.dz - vz*f.dx;
  const rate = Math.hypot(along / stepGoing(f,along), across / ordinary) / speed;
  return 1 / ((1-blend)/ordinary + blend*rate);
}

// Visible soldiers infer the sound of a run from their horizontal velocity.
// A purposeful walk can also cover two treads per contact.
export function stairRunSound(f, vx, vz, flatThreshold) {
  const along = vx*f.dx + vz*f.dz, across = vx*f.dz - vz*f.dx;
  const threshold = along > 0 ? (STAIR.walkUp+STAIR.runUp)/2 : (STAIR.walkDown+STAIR.runDown)/2;
  return Math.hypot(along/threshold, across/flatThreshold) > 1;
}

// For a foot in stance, the target is the centre of one particular tread, fixed
// in world space. The other foot swings to its next tread; travelling backwards
// simply traverses the same curve in reverse. The ankle height is in world units.
export function stairFoot(f, centre, foot, side, vx, vz, ankle, clipContact) {
  const s = station(f, centre.x, centre.z);
  const along = vx*f.dx + vz*f.dz;
  if (Math.abs(along) < STAIR.plantSpeed || Math.abs(along) < Math.abs(vx*f.dz-vz*f.dx)) {
    const floor = treadHeight(f, station(f, foot.x, foot.z));
    foot.y = floor + ankle + (clipContact ? 0 : Math.max(0, foot.y-centre.y-ankle));
    return clipContact;
  }
  const d = stepGoing(f, along);
  const origin = f.going / 2 + side*d;
  const cycle = (s-origin+d/2) / (2*d);
  const base = Math.floor(cycle);
  const swing = Math.max(0, 2*(cycle-base)-1);
  const ease = swing*swing*(3-2*swing);
  const a = origin + 2*d*base, b = a+2*d;
  const delta = a+(b-a)*ease - station(f,foot.x,foot.z);
  foot.x += f.dx*delta; foot.z += f.dz*delta;
  const floor = treadHeight(f,a), next = treadHeight(f,b);
  foot.y = floor + (next-floor)*ease + ankle + (STAIR.swingLift + f.rise)*Math.sin(Math.PI*swing);
  return swing === 0;
}
