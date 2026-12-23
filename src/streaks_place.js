// Where a reward may go, from the world's collision (Physics). Used by the local preview, by the host's check of a
// request and by the bots, so all three agree.
//   sentrySpot(physics, body, yaw)  -> { x, y, z, ok } the ground STRIKE.place m ahead, ok when the tripod fits
//   callSpot(physics, eye, dir)     -> { x, y, z, ok } the first surface along the aim within STRIKE.range
//   floorAt(physics, x, y, z)       -> the floor height under a point (or y)
import { SENTRY, STRIKE } from './config_streaks.js';

const hit = {};
const FOOT = 0.33, CLEAR_R = 0.3, CLEAR_H = 1.0, LOOK_UP = 1.2, LOOK_DOWN = 3.5;

export function floorAt(physics, x, y, z, up = LOOK_UP, down = LOOK_DOWN) {
  return physics && physics.raycast(x, y + up, z, 0, -1, 0, up + down, hit) ? y + up - hit.t : null;
}

export function sentrySpot(physics, body, yaw) {
  const x = body.x - Math.sin(yaw) * SENTRY.place, z = body.z - Math.cos(yaw) * SENTRY.place;
  const y = floorAt(physics, x, body.y, z);
  if (y === null) return { x, y: body.y, z, ok: false };
  let ok = Math.abs(y - body.y) < 1.2;
  for (let i = 0; i < 3 && ok; i++) {
    const a = i * Math.PI * 2 / 3, fy = floorAt(physics, x + Math.sin(a) * FOOT, y, z + Math.cos(a) * FOOT, 0.6, 1);
    ok = fy !== null && Math.abs(fy - y) <= SENTRY.maxSlope;
  }
  if (ok && physics.boxFree) ok = physics.boxFree(x, y + 0.12, z, CLEAR_R, CLEAR_H);
  if (ok && physics.los) ok = physics.los(body.x, body.y + 1.2, body.z, x, y + 0.6, z);
  return { x, y, z, ok };
}

export function callSpot(physics, eye, dir) {
  if (!physics || !physics.raycast(eye.x, eye.y, eye.z, dir.x, dir.y, dir.z, STRIKE.range, hit)) {
    return { x: eye.x + dir.x * STRIKE.range, y: eye.y + dir.y * STRIKE.range, z: eye.z + dir.z * STRIKE.range, ok: false };
  }
  return { x: eye.x + dir.x * hit.t, y: eye.y + dir.y * hit.t, z: eye.z + dir.z * hit.t, ok: true };
}

// can a caller at eye see the point (a little short of it, so the surface itself does not block)?
export function seesSpot(physics, eye, p, back = 0.4) {
  const dx = p.x - eye.x, dy = p.y - eye.y, dz = p.z - eye.z, d = Math.hypot(dx, dy, dz) || 1, k = Math.max(0, (d - back) / d);
  return !physics || !physics.los || physics.los(eye.x, eye.y, eye.z, eye.x + dx * k, eye.y + dy * k, eye.z + dz * k);
}
