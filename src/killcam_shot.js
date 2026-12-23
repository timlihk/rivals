// The long-shot close-up camera of the kill replay. Pure: the line test is passed in.
//   closeUpSpot(eye, chest, los, cfg, out)  true and the spot in out when the shot is longer than cfg.longShot
//     and a camera on the shot line cfg.closeDist from the victim (each distance in turn, each nudge sideways or
//     up in turn) sees the victim's chest and head past the colliders and is itself reachable from the eye;
//     false: keep the killer's eye.
//   los(ax, ay, az, bx, by, bz) is true when nothing solid lies between the two points (src/physics.js los).
import { KILLCAM } from './config_killcam.js';

export function closeUpSpot(eye, chest, los, cfg = KILLCAM, out = { x: 0, y: 0, z: 0 }) {
  const dx = chest.x - eye.x, dy = chest.y - eye.y, dz = chest.z - eye.z, L = Math.hypot(dx, dy, dz);
  if (!(L > cfg.longShot) || typeof los !== 'function') return false;
  const ux = dx / L, uy = dy / L, uz = dz / L, h = Math.hypot(ux, uz) || 1;
  const sx = -uz / h, sz = ux / h, hy = chest.y + cfg.headUp; // sideways: level and square to the shot
  for (const d of cfg.closeDist) {
    const s = L - d;
    if (s <= 0) continue;
    const bx = eye.x + ux * s, by = eye.y + uy * s, bz = eye.z + uz * s;
    for (const [a, up] of cfg.nudges) {
      const x = bx + sx * a, y = by + up, z = bz + sz * a;
      if (los(eye.x, eye.y, eye.z, x, y, z) && los(x, y, z, chest.x, chest.y, chest.z) && los(x, y, z, chest.x, hy, chest.z)) {
        out.x = x; out.y = y; out.z = z;
        return true;
      }
    }
  }
  return false;
}
